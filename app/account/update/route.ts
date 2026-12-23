import { NextRequest, NextResponse } from 'next/server';
import { readFanName, readUserAccountKind, sessionDisplayName } from '@/lib/accountKind';
import { admin } from '@/lib/firebase';
import { canUnlinkProvider } from '@/lib/authProviders';
import { noteUserListing } from '@/lib/listing/firestoreListing';
import { nextContentStamp } from '@/lib/profileContent';
import { rejectIfSuspended, updateActiveUser } from '@/lib/accountSuspensionGuard';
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

    if (action === 'authorizeCredentials' || action === 'authorizeUnlink') {
      let token;
      try {
        if (typeof idToken === 'string') token = await admin.auth().verifyIdToken(idToken, true);
      } catch (err: unknown) {
        const code = (err as { code?: string }).code;
        if (code === 'auth/internal-error' || code === 'app/network-error') throw err;
      }
      const now = Math.floor(Date.now() / 1000);
      if (!token || token.uid !== uid || !Number.isInteger(token.auth_time) ||
          token.auth_time < now - RECENT_AUTH_SECONDS || token.auth_time > now) {
        return NextResponse.json({ error: '再ログインしてから、もう一度お試しください' }, { status: 403 });
      }

      if (action === 'authorizeUnlink') {
        const { providerId, providerUid } = input;
        if (typeof providerId !== 'string' || typeof providerUid !== 'string' || !providerUid) {
          return NextResponse.json({ error: '連携先を確認してください。' }, { status: 400 });
        }
        // 別タブで連携先が変わった場合も、確認したアカウント以外は解除しない。
        const current = await admin.auth().getUser(uid);
        const providers = current.providerData.map(p => p.providerId);
        if (current.disabled || !current.providerData.some(p => p.providerId === providerId && p.uid === providerUid) ||
            !canUnlinkProvider(providers, providerId, token.firebase.sign_in_provider)) {
          return NextResponse.json({ error: '連携状態と、解除後に使えるログイン方法を確認してください。' }, { status: 403 });
        }
        return NextResponse.json({ ok: true });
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

    const authUser = await admin.auth().getUser(uid);
    if (authUser.disabled) {
      return NextResponse.json({ error: 'このアカウントでは操作できません' }, { status: 403 });
    }
    const result = await updateActiveUser(uid, (tx, user) => {
      const currentData = user.data();
      const currentProfile = currentData?.profile;
      const isFan = readUserAccountKind(currentData) === 'fan';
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
      if (Object.keys(updates).length > 0) tx.update(user.ref, updates);
      return { username, isFan };
    });
    if (result instanceof NextResponse) return result;
    const { username, isFan } = result;

    const res = NextResponse.json({ ok: true, username });
    await setSessionCookie(req, res, { uid, authTime, username, user: { name: username, email: authUser.email } });
    if (action === 'displayName' && !isFan) await noteUserListing(uid);
    return res;
  } catch {
    console.error('アカウント設定: 更新または同期に失敗');
    return NextResponse.json({ error: 'アカウント情報を同期できませんでした。時間をおいて再ログインしてください。' }, { status: 503 });
  }
}
