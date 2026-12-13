/**
 * Stripe テスト準備の確認。秘密の値は出さない。契約も課金も作らない。
 * 実行: npx tsx scripts/pro-stripe-preflight.ts
 */
import { developmentEnv } from './development/env.mjs';

import {
  acceptedProPrice,
  parseCheckoutEnabled,
  parseCheckoutOffer,
  proBillingEnvFrom,
  proBillingOperationalPlace,
  proBillingPlace,
  PRO_INTRO_UNIT_AMOUNT,
  PRO_STANDARD_UNIT_AMOUNT,
  readConfiguredPriceId,
} from '@/lib/proCheckout';
import { readStripeSecret, stripeSecretMode } from '@/lib/stripeConfig';

const NAMES = [
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_PRICE_PRO_INTRO',
  'STRIPE_PRICE_PRO_STANDARD',
  'STRIPE_PRO_OFFER',
  'STRIPE_PRO_CHECKOUT_ENABLED',
  'STRIPE_PRO_BILLING_ENABLED',
  'STRIPE_PORTAL_CONFIGURATION_ID',
] as const;

const env = developmentEnv();

const secret = readStripeSecret(env.STRIPE_SECRET_KEY);
const webhook = readStripeSecret(env.STRIPE_WEBHOOK_SECRET);
const intro = readConfiguredPriceId(env.STRIPE_PRICE_PRO_INTRO);
const standard = readConfiguredPriceId(env.STRIPE_PRICE_PRO_STANDARD);
const offer = env.STRIPE_PRO_OFFER;
const enabled = env.STRIPE_PRO_CHECKOUT_ENABLED;

const report: Record<string, string> = {};
for (const name of NAMES) {
  const raw = env[name];
  report[name] = raw && raw.trim() ? 'set' : 'missing';
}
report.secretMode = secret ? stripeSecretMode(secret) : 'missing';
report.webhookSecret = webhook ? (webhook.startsWith('whsec_') ? 'set' : 'unrecognized') : 'missing';
report.introPriceId = intro ? 'set' : 'missing';
report.standardPriceId = standard ? 'set' : 'missing';
report.priceIdsDistinct = intro && standard ? String(intro !== standard) : 'unknown';
report.offer = parseCheckoutOffer(offer);
report.checkoutEnabled = String(parseCheckoutEnabled(enabled));
const billingEnv = proBillingEnvFrom(env);
report.billingTarget = proBillingPlace(billingEnv);
report.billingOperationalPlace = proBillingOperationalPlace(billingEnv);
report.productionContracts = 'not-verified';

let priceCheck = 'skipped';
if (process.argv.includes('--check-prices')) {
  if (report.billingTarget !== 'development' || !secret || !intro || !standard || intro === standard) {
    throw new Error('価格照会には開発用Stripeのテスト鍵と異なる2つのPrice IDが必要です。');
  }
  const Stripe = (await import('stripe')).default;
  const stripe = new Stripe(secret, { apiVersion: '2026-11-18.endive' });
  try {
    const [introPrice, standardPrice] = await Promise.all([
      stripe.prices.retrieve(intro),
      stripe.prices.retrieve(standard),
    ]);
    const describe = (price: {
      unit_amount: number | null;
      currency: string;
      active: boolean;
      type: string;
      recurring: { interval: string; interval_count: number } | null;
    }) =>
      `${price.unit_amount ?? 'none'}:${price.currency}:${price.type}:${price.recurring?.interval ?? 'none'}:${price.recurring?.interval_count ?? 0}:active=${price.active}`;
    const introOk = acceptedProPrice(introPrice, { livemode: false, unitAmount: PRO_INTRO_UNIT_AMOUNT });
    const standardOk = acceptedProPrice(standardPrice, { livemode: false, unitAmount: PRO_STANDARD_UNIT_AMOUNT });
    priceCheck = introOk && standardOk ? `accepted intro=${describe(introPrice)} standard=${describe(standardPrice)}` : 'rejected';
  } catch {
    priceCheck = 'request-failed';
  }
}

console.log(JSON.stringify({ ...report, priceCheck }));
