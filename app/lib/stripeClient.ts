/**
 * Stripe クライアント。環境と一致する鍵のときだけ作る。
 * ページの読み込みでは呼ばない。本番への接続確認はここではしない。
 */
import 'server-only';

import Stripe from 'stripe';

import { proBillingEnvFrom, proBillingOperationalPlace } from '@/lib/proCheckout';
import { readStripeSecret, stripeClientForKey } from '@/lib/stripeConfig';

/** この版では契約期間は SubscriptionItem.current_period_end。 */
export const STRIPE_API_VERSION: Stripe.LatestApiVersion = '2026-11-18.endive';

let cachedKey = '';
let cached: Stripe | null = null;

export function getStripe(): Stripe | null {
  const place = proBillingOperationalPlace(proBillingEnvFrom(process.env));
  if (place === 'closed') return null;
  const key = readStripeSecret(process.env.STRIPE_SECRET_KEY);
  return stripeClientForKey(
    key,
    (secret) => {
      if (cached && cachedKey === secret) return cached;
      cachedKey = secret;
      cached = new Stripe(secret, { apiVersion: STRIPE_API_VERSION });
      return cached;
    },
    place === 'production' ? 'live' : 'test',
  );
}

export function readWebhookSecret(): string | null {
  return readStripeSecret(process.env.STRIPE_WEBHOOK_SECRET);
}
