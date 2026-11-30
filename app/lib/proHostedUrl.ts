/** Checkout と Portal の戻り先だけを開く。それ以外の URL へは移動しない。 */

export function hostedStripeUrl(kind: 'checkout' | 'portal', value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const host = kind === 'checkout' ? 'checkout.stripe.com' : 'billing.stripe.com';
  if (url.hostname !== host) return null;
  return url.toString();
}
