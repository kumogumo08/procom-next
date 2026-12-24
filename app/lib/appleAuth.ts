import { OAuthProvider } from 'firebase/auth';

// 連携と再認証は Firebase のホスト済み OAuth ハンドラーに委ねる。
export function appleProvider() {
  const provider = new OAuthProvider('apple.com');
  provider.addScope('email');
  provider.addScope('name');
  return provider;
}

type AppleAuth = {
  init(options: { clientId: string; redirectURI: string; scope: string; usePopup: boolean; state: string; nonce: string }): void;
  signIn(): Promise<{
    authorization: { state: string; id_token: string };
    user?: { name?: { firstName?: string; lastName?: string } };
  }>;
};

function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

// クリックからポップアップを開くまでに非同期処理を挟まない。試行ごとに使い捨てる。
export async function prepareAppleChallenge() {
  const state = hex(crypto.getRandomValues(new Uint8Array(32)));
  const rawNonce = hex(crypto.getRandomValues(new Uint8Array(32)));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawNonce));
  return { state, rawNonce, nonce: hex(new Uint8Array(hash)) };
}

export type AppleChallenge = Awaited<ReturnType<typeof prepareAppleChallenge>>;

// ログイン時だけ、Firebase がアカウントを作る前に /api/register で照合する。
export async function requestAppleCredential({ state, rawNonce, nonce }: AppleChallenge, signal: AbortSignal) {
  const auth = (window as Window & { AppleID?: { auth: AppleAuth } }).AppleID?.auth;
  const clientId = process.env.NEXT_PUBLIC_APPLE_CLIENT_ID;
  if (!auth || !clientId || location.protocol !== 'https:') throw new Error('apple-unavailable');
  auth.init({
    clientId, redirectURI: `${location.origin}/login`, scope: 'name email',
    usePopup: true, state, nonce,
  });
  const attempt = auth.signIn();
  // SDK は別画面からの通知を無期限に待つ。終了後に届いた結果では登録を開始しない。
  let timeout: number | undefined;
  let cancel: () => void;
  const stopped = new Promise<never>((_, reject) => {
    cancel = () => reject(new DOMException('Apple sign-in cancelled', 'AbortError'));
    signal.addEventListener('abort', cancel, { once: true });
    timeout = window.setTimeout(() => reject(new DOMException('Apple sign-in timed out', 'TimeoutError')), 180_000);
  });
  const { authorization, user } = await Promise.race([attempt, stopped]).finally(() => {
    window.clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  });
  if (authorization?.state !== state || !authorization.id_token) throw new Error('apple-invalid-response');
  // 初回の氏名は本人が選んだ場合のみ表示名に使う。永続化・自動公開しない。
  const name = [user?.name?.lastName, user?.name?.firstName]
    .filter(part => typeof part === 'string').join(' ').trim().slice(0, 48);
  return { appleCredential: authorization.id_token, rawNonce, name };
}
