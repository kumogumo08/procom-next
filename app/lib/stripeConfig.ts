/** 鍵の有無だけを見る。未設定でも例外にしない。値はログに出さない。 */

export function readStripeSecret(raw: string | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** 鍵の先頭でテストと本番を分ける。判別できない鍵は unknown。 */
export function stripeSecretMode(secret: string): 'test' | 'live' | 'unknown' {
  if (secret.startsWith('sk_test_') || secret.startsWith('rk_test_')) return 'test';
  if (secret.startsWith('sk_live_') || secret.startsWith('rk_live_')) return 'live';
  return 'unknown';
}

/** expected と一致する鍵だけクライアントを作る。未指定はテスト鍵。 */
export function stripeClientForKey<T>(
  key: string | null,
  factory: (key: string) => T,
  expected: 'test' | 'live' = 'test',
): T | null {
  if (!key || stripeSecretMode(key) !== expected) return null;
  return factory(key);
}
