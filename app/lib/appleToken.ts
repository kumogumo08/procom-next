import { createHash, createPublicKey, verify, type JsonWebKey } from 'node:crypto';

type AppleKey = JsonWebKey & { kid: string };
let cached: { keys: AppleKey[]; fetched: number } | undefined;
let pending: Promise<AppleKey[]> | undefined;

async function signingKeys(kid: string) {
  const age = Date.now() - (cached?.fetched ?? 0);
  // 鍵のローテーションに追従しつつ、未知の kid ごとの再取得を防ぐ。
  if (cached && age < 3_600_000 && (age < 60_000 || cached.keys.some(key => key.kid === kid))) {
    return cached.keys;
  }
  pending ??= fetch('https://appleid.apple.com/auth/keys', {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
  }).then(async response => {
    if (!response.ok) throw new Error('apple-keys-unavailable');
    const { keys } = await response.json();
    if (!Array.isArray(keys) || !keys.length) throw new Error('apple-keys-invalid');
    cached = { keys, fetched: Date.now() };
    return keys as AppleKey[];
  }).finally(() => { pending = undefined; });
  return pending;
}

// Firebase でのサインインより前に、既存 UID と衝突しないか調べるための検証。
export async function verifyAppleToken(token: string, rawNonce: unknown, audience: string) {
  if (typeof rawNonce !== 'string' || !/^[a-f0-9]{64}$/.test(rawNonce) ||
      !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  const [header, payload, signature] = token.split('.');
  let meta, claims;
  try {
    meta = JSON.parse(Buffer.from(header, 'base64url').toString());
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
  } catch {
    return null;
  }
  if (meta?.alg !== 'RS256' || typeof meta.kid !== 'string' || !meta.kid || !claims) return null;
  const key = (await signingKeys(meta.kid)).find(k => k.kid === meta.kid && k.kty === 'RSA' &&
    k.alg === 'RS256' && k.use === 'sig');
  if (!key || !verify('RSA-SHA256', Buffer.from(`${header}.${payload}`),
    createPublicKey({ key, format: 'jwk' }), Buffer.from(signature, 'base64url'))) return null;

  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== 'https://appleid.apple.com' || claims.aud !== audience ||
      !Number.isInteger(claims.iat) || claims.iat > now + 60 ||
      !Number.isInteger(claims.exp) || claims.exp <= now || claims.exp <= claims.iat ||
      claims.nonce !== createHash('sha256').update(rawNonce).digest('hex') ||
      typeof claims.sub !== 'string' || !claims.sub) return null;

  const verified = claims.email_verified === true || claims.email_verified === 'true';
  return {
    sub: claims.sub as string,
    email: verified && typeof claims.email === 'string' ? claims.email as string : '',
  };
}
