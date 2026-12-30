/** 手入力のリンク専用。API取得先や埋め込み元の許可判定には使わない。 */
export function isProcomSampleUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2000) return false;
  if (!/^https:\/\/procom\.jp(?::443)?(?:[/?#]|$)/i.test(value)) return false;
  if (/[\s\\\p{Cc}]/u.test(value) || /%(?![\da-f]{2})|%0[ad]/i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.origin === 'https://procom.jp' && !url.username && !url.password;
  } catch {
    return false;
  }
}
