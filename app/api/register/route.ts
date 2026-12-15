import { NextRequest, NextResponse } from 'next/server';
import { randomInt } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import bcrypt from 'bcryptjs';
import { allowRequest, clientKey } from '@/lib/rateLimit';
import { allowDistributed } from '@/lib/rateLimitStore';
import {
  ACCOUNT_KIND_CLAIM,
  parseRegistrationAccountKind,
  readFanName,
  type AccountKind,
} from '@/lib/accountKind';
import { AUTH_UNAVAILABLE_MESSAGE, noteEmulatorAuthFault } from '@/lib/activeSession';
import { admin } from '@/lib/firebase';
import { noteUserListing } from '@/lib/listing/firestoreListing';
import {
  PENDING_REGISTRATION,
  authCleanupDecision,
  isFirestoreAlreadyExists,
  newUserRecord,
} from '@/lib/registration';

function isValidPassword(password: string): boolean {
  const lengthOK = password.length >= 8 && password.length <= 32;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  return lengthOK && hasUpper && hasLower && hasNumber && !hasSymbol;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new NextResponse('入力内容が不正です', { status: 400 });
  }
  if (!body || typeof body !== 'object') {
    return new NextResponse('入力内容が不正です', { status: 400 });
  }
  const kindResult = parseRegistrationAccountKind(body);
  if (!kindResult.ok) {
    return new NextResponse(kindResult.error, { status: 400 });
  }
  const accountKind: AccountKind = kindResult.kind;
  const record = body as { username?: unknown; email?: unknown; password?: unknown };
  const username = typeof record.username === 'string' ? record.username.trim() : '';
  const email = typeof record.email === 'string' ? record.email.trim() : '';
  const password = typeof record.password === 'string' ? record.password : '';

  if (!email || !password || (accountKind === 'creator' && !username)) {
    return new NextResponse('すべての項目を入力してください', { status: 400 });
  }
  const fanName = accountKind === 'fan' ? readFanName(record.username) : null;
  if (fanName && !fanName.ok) {
    return new NextResponse(fanName.error, { status: 400 });
  }

  if (!isValidEmail(email)) {
    return new NextResponse('メールアドレスの形式が正しくありません', { status: 400 });
  }

  if (!isValidPassword(password)) {
    return new NextResponse('パスワードは8〜32文字で、大文字・小文字・数字を含み、記号は使えません', { status: 400 });
  }

  const ip = clientKey(req.headers);
  try {
    if (!allowRequest('register:instance', 60, 60_000) ||
        !(await allowDistributed(`register:${ip}`, 20, 3_600_000))) {
      return new NextResponse('時間をおいてから再試行してください', { status: 429 });
    }
  } catch {
    return new NextResponse(AUTH_UNAVAILABLE_MESSAGE, { status: 503 });
  }

  const acceptedAt = performance.now() + randomInt(1000, 1201);
  const accepted = async () => {
    // Reduce obvious response-time differences between duplicate and new registrations.
    const wait = acceptedAt - performance.now();
    if (wait > 0) await delay(wait);
    const redirectTo = accountKind === 'fan' ? '/mypage' : '/profile/setup';
    return NextResponse.json({ success: true, redirectTo }, { headers: { 'Cache-Control': 'no-store' } });
  };
  const db = admin.firestore();
  const normalizedEmail = email.trim().toLowerCase();

  // 公開プロフィール名だけ一意。ファン表示名は重複できる。
  if (accountKind === 'creator') {
    const usernameSnapshot = await db.collection('users').where('profile.name', '==', username).limit(1).get();
    if (!usernameSnapshot.empty) {
      return new NextResponse('ユーザー名は既に使用されています', { status: 409 });
    }
  }

  // メールアドレスの重複チェック（Firestore 上）
  const emailSnapshot = await db.collection('users').where('email', '==', normalizedEmail).limit(1).get();
  if (!emailSnapshot.empty) return accepted();
  const displayName = accountKind === 'fan' && fanName && fanName.ok ? fanName.value : username;
  const hashed = await bcrypt.hash(password, 10);

  const newDocument = (uid: string) => ({
    ...newUserRecord({
      uid,
      email: normalizedEmail,
      password: hashed,
      kind: accountKind,
      name: displayName,
    }),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  let uid = '';
  try {
    noteEmulatorAuthFault();
    const userRecord = await admin.auth().createUser({
      email: normalizedEmail,
      password,
      displayName: displayName,
    });
    uid = userRecord.uid;
    await admin.auth().setCustomUserClaims(uid, {
      procomRegistration: PENDING_REGISTRATION,
      [ACCOUNT_KIND_CLAIM]: accountKind,
    });
  } catch (err: unknown) {
    if (uid && authCleanupDecision({ createdUid: uid, failedUid: uid, documentCreated: false }) === 'delete-created-user') {
      await admin.auth().deleteUser(uid).catch((deleteErr) => {
        console.error('作成直後の Auth ユーザー削除に失敗:', deleteErr);
      });
    }
    const code = (err as { code?: string }).code;
    if (code === 'auth/email-already-exists') {
      return accepted();
    }
    if (code === 'auth/invalid-email') {
      return new NextResponse('メールアドレスの形式が正しくありません', { status: 400 });
    }
    if (code === 'auth/operation-not-allowed') {
      return new NextResponse('現在、この操作は許可されていません', { status: 500 });
    }
    console.error('registration Auth unavailable:', code ?? 'unknown');
    return new NextResponse(AUTH_UNAVAILABLE_MESSAGE, { status: 503 });
  }

  const userRef = db.collection('users').doc(uid);
  try {
    await userRef.create(newDocument(uid));
  } catch (saveErr: unknown) {
    const code = (saveErr as { code?: unknown }).code;
    if (isFirestoreAlreadyExists(code)) {
      return accepted();
    }
    console.error('Firestore 登録エラー:', saveErr);
    if (authCleanupDecision({ createdUid: uid, failedUid: uid, documentCreated: false }) === 'delete-created-user') {
      await admin.auth().deleteUser(uid).catch((deleteErr) => {
        console.error('Firestore 失敗後の Auth ユーザー削除に失敗:', deleteErr);
      });
    }
    return new NextResponse('登録に失敗しました', { status: 500 });
  }

  await admin.auth().setCustomUserClaims(uid, null).catch((claimErr) => {
    console.error('登録完了の claim 削除に失敗:', claimErr);
  });
  await noteUserListing(uid);
  return accepted();
}
