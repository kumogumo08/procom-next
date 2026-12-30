import { NextRequest, NextResponse } from 'next/server';
import { acceptsTerms, consentTerms } from '@/lib/terms';
import { randomInt } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import bcrypt from 'bcryptjs';
import { verifyAppleToken } from '@/lib/appleToken';
import { providerNames, type SocialProvider } from '@/lib/authProviders';
import { OAuth2Client } from 'google-auth-library';
import { allowRequest, clientKey } from '@/lib/rateLimit';
import { allowDistributed } from '@/lib/rateLimitStore';
import { verifyRegistrationToken } from '@/lib/registrationTurnstile';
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

const googleClient = new OAuth2Client();

function providerConflict(providerId: SocialProvider) {
  return new NextResponse(`以前の方法でログインし、アカウント設定から${providerNames[providerId]}アカウントを連携してください。`, { status: 409 });
}

async function verifyGoogle(credential: string, audience: string) {
  const ticket = await googleClient.verifyIdToken({ idToken: credential, audience }).catch(() => null);
  const claims = ticket?.getPayload();
  if (!claims?.sub || !claims.email || claims.email_verified !== true || claims.exp * 1000 <= Date.now()) return null;
  return { sub: claims.sub, email: claims.email };
}

// 未確認パスワードの上書きを防ぐため、Firebase サインイン前に署名検証済みの sub で照合する。
async function checkProvider(providerId: SocialProvider, credential: unknown, rawNonce?: unknown) {
  const apple = providerId === 'apple.com';
  const name = providerNames[providerId];
  const audience = apple ? process.env.NEXT_PUBLIC_APPLE_CLIENT_ID : process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (!audience) return new NextResponse(AUTH_UNAVAILABLE_MESSAGE, { status: 503 });
  if (typeof credential !== 'string' || !credential || credential.length > 8192) {
    return new NextResponse(`${name}で再度ログインしてください。`, { status: 400 });
  }
  if (!allowRequest(`${name.toLowerCase()}:instance`, 300, 60_000)) {
    return new NextResponse('時間をおいてから再試行してください', { status: 429 });
  }
  try {
    const claims = apple ? await verifyAppleToken(credential, rawNonce, audience) : await verifyGoogle(credential, audience);
    if (!claims) return new NextResponse(`確認済みの${name}アカウントで再度ログインしてください。`, { status: 401 });
    const email = claims.email.trim().toLowerCase();
    const { users } = await admin.auth().getUsers([{ providerId, providerUid: claims.sub }, ...(email ? [{ email }] : [])]);
    const linked = users.find(user => user.providerData.some(p => p.providerId === providerId && p.uid === claims.sub));
    if (linked) {
      if (linked.disabled) return new NextResponse('このアカウントでは操作できません。', { status: 403 });
      return NextResponse.json({ uid: linked.uid }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (users.length) return providerConflict(providerId);
    if (!email) return new NextResponse('確認済みのメールアドレスを取得できません。Appleのメール共有設定をご確認ください。', { status: 401 });
    return { providerId, uid: claims.sub, email };
  } catch {
    return new NextResponse(AUTH_UNAVAILABLE_MESSAGE, { status: 503 });
  }
}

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
  if ('appleCredential' in body && 'googleCredential' in body) {
    return new NextResponse('ログイン方法を1つ選択してください。', { status: 400 });
  }
  const social = 'appleCredential' in body
    ? await checkProvider('apple.com', body.appleCredential, 'rawNonce' in body ? body.rawNonce : null)
    : 'googleCredential' in body ? await checkProvider('google.com', body.googleCredential) : null;
  if (social instanceof NextResponse) return social;
  if (social && !('accountKind' in body)) {
    return NextResponse.json({ registrationRequired: true, email: social.email }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const terms = consentTerms();
  if (terms ? !('consent' in body && acceptsTerms(body.consent, terms)) : 'consent' in body) {
    return new NextResponse('同意対象の利用規約をご確認ください。ページを再読み込みしてご確認ください。', { status: 400 });
  }
  const kindResult = parseRegistrationAccountKind(body);
  if (!kindResult.ok) {
    return new NextResponse(kindResult.error, { status: 400 });
  }
  const accountKind: AccountKind = kindResult.kind;
  const record = body as { username?: unknown; email?: unknown; password?: unknown };
  const username = typeof record.username === 'string' ? record.username.trim() : '';
  const email = social?.email ?? (typeof record.email === 'string' ? record.email.trim() : '');
  const password = typeof record.password === 'string' ? record.password : '';

  if (!email || (!social && !password) || (accountKind === 'creator' && !username)) {
    return new NextResponse('すべての項目を入力してください', { status: 400 });
  }
  const fanName = accountKind === 'fan' ? readFanName(record.username) : null;
  if (fanName && !fanName.ok) {
    return new NextResponse(fanName.error, { status: 400 });
  }

  if (!isValidEmail(email)) {
    return new NextResponse('メールアドレスの形式が正しくありません', { status: 400 });
  }

  if (!social && !isValidPassword(password)) {
    return new NextResponse('パスワードは8〜32文字で、大文字・小文字・数字を含み、記号は使えません', { status: 400 });
  }

  const ip = clientKey(req.headers);
  try {
    if (!allowRequest('register:instance', 60, 60_000)) {
      return new NextResponse('時間をおいてから再試行してください', { status: 429 });
    }
    // 既存の外部ログインは照合済み。ここからは全登録方式で共通の検証を行う。
    if (!(await verifyRegistrationToken('turnstileToken' in body ? body.turnstileToken : null))) {
      return new NextResponse('セキュリティ確認をやり直してください', { status: 400 });
    }
    if (!(await allowDistributed(`register:${ip}`, 5, 3_600_000))) {
      return new NextResponse('時間をおいてから再試行してください', { status: 429 });
    }
  } catch {
    return new NextResponse(AUTH_UNAVAILABLE_MESSAGE, { status: 503 });
  }

  const acceptedAt = performance.now() + randomInt(1000, 1201);
  const accepted = async (uid?: string) => {
    if (social) return uid ? NextResponse.json({ uid }, { headers: { 'Cache-Control': 'no-store' } }) : providerConflict(social.providerId);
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
  const hashed = social ? '' : await bcrypt.hash(password, 10);

  const newDocument = (uid: string) => ({
    ...newUserRecord({
      uid,
      email: normalizedEmail,
      password: hashed,
      kind: accountKind,
      name: displayName,
    }),
    ...(terms && { termsConsents: { [terms.version]: admin.firestore.FieldValue.serverTimestamp() } }),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  let uid = '';
  try {
    noteEmulatorAuthFault();
    const userRecord = await admin.auth().createUser({
      email: normalizedEmail,
      ...(social ? { emailVerified: true } : { password }),
      displayName: displayName,
    });
    uid = userRecord.uid;
    await admin.auth().setCustomUserClaims(uid, {
      procomRegistration: PENDING_REGISTRATION,
      [ACCOUNT_KIND_CLAIM]: accountKind,
    });
    if (social) await admin.auth().updateUser(uid, { providerToLink: social });
  } catch (err: unknown) {
    if (uid && authCleanupDecision({ createdUid: uid, failedUid: uid, documentCreated: false }) === 'delete-created-user') {
      await admin.auth().deleteUser(uid).catch((deleteErr) => {
        console.error('作成直後の Auth ユーザー削除に失敗:', deleteErr);
      });
    }
    const code = (err as { code?: string }).code;
    if (code === 'auth/email-already-exists') {
      if (social) return new NextResponse(`登録が重複しました。${providerNames[social.providerId]}で再度ログインしてください。`, { status: 409 });
      return accepted();
    }
    if (social && code === 'auth/uid-already-exists') return providerConflict(social.providerId);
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
      return accepted(uid);
    }
    console.error('Firestore 登録エラー:', saveErr);
    // 外部プロバイダは認証済み。書き込み結果が不明でも pending から同じ UID で再開できる。
    if (social) return new NextResponse(`登録を再開するには${providerNames[social.providerId]}で再度ログインしてください。`, { status: 503 });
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
  return accepted(uid);
}
