// lib/session.ts
import { cookies } from 'next/headers';
import { getIronSession, IronSession } from 'iron-session';
import type { SessionOptions } from 'iron-session';
import type { SessionData } from './session-types';
import { NextResponse, NextRequest } from 'next/server';
import { authRejectedResponse, authUnavailableResponse, confirmActiveUid, isAuthUnavailable } from '@/lib/activeSession';

export async function getSessionServer() {
  // cookies() を await で解決
  const cookieStore = await cookies();
  const session = await getIronSession<SessionData>(cookieStore, sessionOptions);
  return session;
}

/**
 * /api/session GET の `uid` / `loggedIn` と同じ基準で UID を返す（RSC から利用）
 */
export async function getLoggedInUid(): Promise<string | null> {
  try {
    const session = await getSessionServer();
    const uid = session?.uid ?? null;
    if (typeof uid !== 'string' || uid.length === 0) return null;
    return await confirmActiveUid(uid, session.authTime);
  } catch (err: unknown) {
    if (isAuthUnavailable(err)) throw err;
    return null;
  }
}

// ✅ セッションオプション
export const sessionOptions: SessionOptions = {
  cookieName: 'procom_session',
  password: process.env.SESSION_PASSWORD!,
  cookieOptions: {
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 30, // ✅ 30日間ログイン状態を保持
  },
};

// ✅ App Router互換: リクエスト風オブジェクトを手動構成
async function createRequestLikeFromCookies(): Promise<{ headers: { get(name: string): string | null } }> {
  const cookieStore = await cookies();
  const cookieString = cookieStore.getAll().map((c) => `${c.name}=${c.value}`).join('; ');
  return {
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'cookie' ? cookieString : null,
    },
  };
}

// ✅ セッション取得（サーバー側）
export async function verifySession(): Promise<IronSession<SessionData> | null> {
  try {
    // createRequestLikeFromCookies() が不要になったので削除
    throw new Error('verifySession() は App Router では非推奨です。verifySessionFromRequest(req) を使用してください。');
  } catch (err) {
    console.error('❌ verifySession 失敗:', err);
    return null;
  }
}

// ✅ API Route 内で使用（NextRequest 経由）
async function readIronSession(req: NextRequest): Promise<IronSession<SessionData> | null> {
  try {
    const session = await getIronSession<SessionData>(req, new NextResponse(), sessionOptions);
    return session?.uid ? session : null;
  } catch (err) {
    console.error('❌ verifySessionFromRequest 失敗:', err);
    return null;
  }
}

/** 未検証の Cookie UID。認証には使わず、検証失敗と Cookie 不在の区別や退会再試行に使う。 */
export async function readSessionUid(req: NextRequest): Promise<string | null> {
  return (await readSessionIdentity(req))?.uid ?? null;
}

export async function readSessionIdentity(req: NextRequest): Promise<Pick<SessionData, 'uid' | 'authTime'> | null> {
  const session = await readIronSession(req);
  return session ? { uid: session.uid, authTime: session.authTime } : null;
}

export async function verifySessionFromRequest(
  req: NextRequest
): Promise<IronSession<SessionData> | null> {
  const session = await readIronSession(req);
  if (!session?.uid) return null;
  const live = await confirmActiveUid(session.uid, session.authTime);
  return live ? session : null;
}

// ✅ UIDだけを返す簡易関数。Auth から消えたユーザーは null。
export async function getSessionUID(
  req: NextRequest
): Promise<string | null> {
  const session = await verifySessionFromRequest(req);
  return session?.uid ?? null;
}

function sessionFailureResponse(err: unknown): NextResponse | null {
  return authUnavailableResponse(err) ?? authRejectedResponse(err);
}

/** 一時障害は 503、無効化は 403。未ログインは null。呼び出し側の 401 や 403 は変えない。 */
export async function resolveSessionUid(req: NextRequest): Promise<string | null | NextResponse> {
  try {
    return await getSessionUID(req);
  } catch (err: unknown) {
    const failure = sessionFailureResponse(err);
    if (failure) return failure;
    throw err;
  }
}

export async function resolveVerifiedSession(
  req: NextRequest
): Promise<IronSession<SessionData> | null | NextResponse> {
  try {
    return await verifySessionFromRequest(req);
  } catch (err: unknown) {
    const failure = sessionFailureResponse(err);
    if (failure) return failure;
    throw err;
  }
}

// ✅ セッションをレスポンスに保存（ログイン時など）
export async function setSessionCookie(
  req: NextRequest,
  res: NextResponse,
  data: SessionData & { authTime: number }
): Promise<NextResponse> {
  const session = await getIronSession<SessionData>(req, res, sessionOptions);
  session.uid = data.uid;
  session.authTime = data.authTime;
  session.username = data.username;
  
  // ✅ ユーザー名をセッションに保存する！
  session.user = {
    name: data.user?.name ?? data.username, // ← 安全に fallback
    email: data.user?.email, // ← あるならこれもOK
  };

  await session.save();
  return res;
}

export async function clearSessionCookie(req: NextRequest, res: NextResponse): Promise<NextResponse> {
  const session = await getIronSession<SessionData>(req, res, sessionOptions);
  session.destroy();
  return res;
}

// ✅ エクスポートエイリアス（必要なら）
export { verifySession as verifySessionFromCookies };
