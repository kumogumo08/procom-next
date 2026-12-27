import { pendingConsent } from '@/lib/terms';
import { readFileSync } from 'node:fs';
import { NextResponse } from 'next/server';
import { admin, db } from '@/lib/firebase';
import { registrationResumeAction } from '@/lib/registration';

export const ACCOUNT_DELETIONS_COLLECTION = 'accountDeletions';

export const AUTH_UNAVAILABLE_MESSAGE =
  '認証サービスが一時的に利用できません。時間をおいて再度お試しください。';

export const AUTH_REJECTED_MESSAGE = 'このアカウントでは操作できません';

/** getUser() の一時障害。ユーザー不存在とは区別する。Cookie は消さない。 */
export class AuthUnavailableError extends Error {
  constructor() {
    super('auth-unavailable');
    this.name = 'AuthUnavailableError';
  }
}

/** 無効化されたアカウント。認証済みにはしない。 */
export class AuthRejectedError extends Error {
  constructor() {
    super('auth-rejected');
    this.name = 'AuthRejectedError';
  }
}

export function isAuthUnavailable(err: unknown): boolean {
  return err instanceof AuthUnavailableError || (err instanceof Error && err.name === 'AuthUnavailableError');
}

export function isAuthRejected(err: unknown): boolean {
  return err instanceof AuthRejectedError || (err instanceof Error && err.name === 'AuthRejectedError');
}

function authErrorCode(err: unknown): string {
  if (!err || typeof err !== 'object') return '';
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' ? code : '';
}

/** user-not-found だけ不存在。無効化は拒否。それ以外の getUser() 失敗は一時障害。 */
export function classifyGetUserError(err: unknown): 'missing' | 'rejected' | 'unavailable' {
  const code = authErrorCode(err);
  if (code === 'auth/user-not-found') return 'missing';
  if (code === 'auth/user-disabled') return 'rejected';
  return 'unavailable';
}

/**
 * Emulator のテストだけが障害を注入する。
 * 本番では PROCOM_EMULATOR が立たないため、追加の Auth 呼び出しにはならない。
 */
function throwEmulatorAuthFault(): void {
  if (process.env.PROCOM_EMULATOR !== '1') return;
  if (process.env.FIREBASE_PROJECT_ID !== 'demo-procom-local') return;
  const file = process.env.PROCOM_AUTH_FAULT_FILE;
  if (!file) return;
  let text = '';
  try {
    text = readFileSync(file, 'utf8').trim();
  } catch {
    return;
  }
  if (!text || text === 'off') return;
  const code =
    text === 'timeout' ? 'DEADLINE_EXCEEDED' : text === 'network' ? 'ECONNREFUSED' : text === 'unknown' ? 'auth/unknown-code' : 'auth/internal-error';
  const err = new Error('auth fault');
  (err as { code?: string }).code = code;
  throw err;
}

export async function loadAuthUser(uid: string) {
  throwEmulatorAuthFault();
  return admin.auth().getUser(uid);
}

export function noteEmulatorAuthFault(): void {
  throwEmulatorAuthFault();
}

/** Login may recreate a document only for a pending registration. */
export async function requireActiveAccount(
  user: Awaited<ReturnType<typeof loadAuthUser>>,
  transaction?: FirebaseFirestore.Transaction
) {
  if (user.disabled) throw new AuthRejectedError();
  const userRef = db.collection('users').doc(user.uid);
  const markerRef = db.collection(ACCOUNT_DELETIONS_COLLECTION).doc(user.uid);
  let snapshots;
  try {
    snapshots = await (transaction ?? db).getAll(userRef, markerRef);
  } catch {
    console.error('アカウント状態を取得できません');
    throw new AuthUnavailableError();
  }
  const [document, marker] = snapshots;
  if (marker.get('status') === 'in_progress' || document.get('deletionPending') === true) {
    throw new AuthRejectedError();
  }
  const canResumeRegistration = registrationResumeAction({
    documentExists: document.exists,
    claim: user.customClaims?.procomRegistration,
  }) === 'create-missing-document';
  if (!document.exists && !canResumeRegistration) throw new AuthRejectedError();
  return { document, canResumeRegistration };
}

/** Firebaseの認証時刻を検証する。旧形式Cookieには信頼できる認証時刻がない。 */
export function assertSessionAuthTime(
  authTime: unknown,
  user: { tokensValidAfterTime?: string }
): asserts authTime is number {
  if (typeof authTime !== 'number' || !Number.isSafeInteger(authTime) || authTime <= 0) {
    throw new AuthRejectedError();
  }
  if (user.tokensValidAfterTime !== undefined) {
    const validAfterMs = Date.parse(user.tokensValidAfterTime);
    if (!Number.isFinite(validAfterMs) || authTime * 1000 < validAfterMs) throw new AuthRejectedError();
  }
}

/** 有効な Auth ユーザーのときだけ UID を返す。無効化は拒否、一時障害は例外。Cookie は消さない。 */
export async function confirmActiveUid(uid: string | null | undefined, authTime: unknown, requireTerms: boolean | 'proCheckout' = false) {
  const document = await confirmActiveDocument(uid, authTime);
  if (document && requireTerms) {
    const terms = pendingConsent(document);
    if (terms && requireTerms === 'proCheckout' && terms.version === 'v2') {
      throw new TermsRequiredError({ uid: document.id, terms });
    }
    if (terms?.required) throw new TermsRequiredError();
  }
  return document?.id ?? null;
}

class TermsRequiredError extends AuthRejectedError {
  constructor(readonly checkout?: { uid: string; terms: NonNullable<ReturnType<typeof pendingConsent>> }) {
    super();
  }
}

export async function confirmActiveDocument(uid: string | null | undefined, authTime: unknown) {
  if (!uid) return null;
  assertSessionAuthTime(authTime, {});
  try {
    const user = await loadAuthUser(uid);
    assertSessionAuthTime(authTime, user);
    return (await requireActiveAccount(user)).document;
  } catch (err: unknown) {
    if (isAuthRejected(err) || classifyGetUserError(err) === 'rejected') throw new AuthRejectedError();
    if (isAuthUnavailable(err)) throw err;
    if (classifyGetUserError(err) === 'missing') return null;
    console.error('Authユーザー確認に失敗:', authErrorCode(err) || 'unknown');
    throw new AuthUnavailableError();
  }
}

export function authUnavailableResponse(err: unknown): NextResponse | null {
  if (!isAuthUnavailable(err)) return null;
  return NextResponse.json(
    { error: AUTH_UNAVAILABLE_MESSAGE },
    { status: 503, headers: { 'Cache-Control': 'private, no-store' } }
  );
}

export function authRejectedResponse(err: unknown): NextResponse | null {
  if (err instanceof TermsRequiredError) {
    return NextResponse.json({ code: 'TERMS_REQUIRED', error: '利用規約への同意が必要です。', checkout: err.checkout }, { status: 403 });
  }
  if (!isAuthRejected(err)) return null;
  return NextResponse.json(
    { error: AUTH_REJECTED_MESSAGE },
    { status: 403, headers: { 'Cache-Control': 'private, no-store' } }
  );
}
