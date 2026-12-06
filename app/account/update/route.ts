import { NextRequest, NextResponse } from 'next/server';
import { readFanName, readUserAccountKind, sessionDisplayName } from '@/lib/accountKind';
import { admin, db } from '@/lib/firebase';
import { noteUserListing } from '@/lib/listing/firestoreListing';
import { nextContentStamp } from '@/lib/profileContent';
import { rejectIfSuspended } from '@/lib/accountSuspensionGuard';
import { resolveVerifiedSession, setSessionCookie } from '@/lib/session';

const RECENT_AUTH_SECONDS = 5 * 60;

export async function POST(req: NextRequest) {
  const session = await resolveVerifiedSession(req);
  if (session instanceof NextResponse) return session;

  if (!session?.uid || session.authTime === undefined) {
    return NextResponse.json({ error: 'ログインしていません' }, { status: 401 });
  }
  const { uid, authTime } = session;
  try {
    const suspended = await rejectIfSuspended(uid);
    if (suspended) return suspended;

    const body: unknown = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: '入力内容を確認してください' }, { status: 400 });
    }
    const input = body as Record<string, unknown>;
    const { action, idToken } = input;
    const name = typeof input.newUsername === 'string' ? input.newUsername.trim() : '';

    if (action === 'authorizeCredentials') {
      let token;
      try {
        if (typeof idToken === 'string') token = await admin.auth().verifyIdToken(idToken, true);
      } catch (err: unknown) {
        const code = (err as { code?: string }).code;
        if (code === 'auth/internal-error' || code === 'app/network-error') throw err;
      }
      const now = Math.floor(Date.now() / 1000);
      if (!token || token.uid !== uid || token.auth_time < now - RECENT_AUTH_SECONDS) {
        return NextResponse.json({ error: '再ログインしてから、もう一度お試しください' }, { status: 403 });
      }

      if (input.newEmail !== undefined) {
        const email = typeof input.newEmail === 'string' ? input.newEmail.trim().toLowerCase() : '';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return NextResponse.json({ error: '正しいメールアドレス形式で入力してください' }, { status: 400 });
        }
        try {
          const existing = await admin.auth().getUserByEmail(email);
          return existing.uid === uid
            ? NextResponse.json({ error: '現在と異なるメールアドレスを入力してください' }, { status: 400 })
            : NextResponse.json({ error: 'このメールアドレスは既に使用されています' }, { status: 409 });
        } catch (err: unknown) {
          if ((err as { code?: string }).code !== 'auth/user-not-found') throw err;
        }
      }
      return NextResponse.json({ ok: true });
    }

    if ((action !== 'displayName' && action !== 'sync') || (action === 'displayName' && !name) ||
        input.newEmail !== undefined || input.newPassword !== undefined) {
      return NextResponse.json({ error: '入力内容を確認してください' }, { status: 400 });
    }

    const userDocRef = db.collection('users').doc(uid);
    const [userDoc, authUser] = await Promise.all([userDocRef.get(), admin.auth().getUser(uid)]);

    if (!userDoc.exists) {
      return NextResponse.json({ error: 'ユーザーが見つかりませんでした' }, { status: 404 });
    }

    const currentData = userDoc.data();
    const currentProfile = currentData?.profile;
    const isFan = readUserAccountKind(currentData) === 'fan';
    if (authUser.disabled || currentData?.deletionPending === true) {
      return NextResponse.json({ error: 'このアカウントでは操作できません' }, { status: 403 });
    }
    const updates: Record<string, string | number> = {};
    if (authUser.email && authUser.email !== currentData?.email) updates.email = authUser.email;
    let username = sessionDisplayName(currentProfile, currentData?.fanName);
    if (action === 'displayName') {
      if (isFan) {
        const fanName = readFanName(name);
        if (!fanName.ok) return NextResponse.json({ error: fanName.error }, { status: 400 });
        updates.fanName = fanName.value;
        username = fanName.value;
      } else {
        const stamp = nextContentStamp(currentProfile, { ...currentProfile, name });
        if (stamp != null) updates['profile.contentUpdatedAtMs'] = stamp;
        updates['profile.name'] = name;
        username = name;
      }
    }

    const res = NextResponse.json({ ok: true, username });
    await setSessionCookie(req, res, { uid, authTime, username, user: { name: username, email: authUser.email } });
    if (Object.keys(updates).length > 0) await userDocRef.update(updates);
    if (action === 'displayName' && !isFan) await noteUserListing(uid);
    return res;
  } catch {
    console.error('アカウント設定: 更新または同期に失敗');
    return NextResponse.json({ error: 'アカウント情報を同期できませんでした。時間をおいて再ログインしてください。' }, { status: 503 });
  }
}
