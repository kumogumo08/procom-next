/**
 * 本人の Customer だけを Portal へ渡す。価格を変えられる設定では開かない。
 */
import 'server-only';

import { db } from '@/lib/firebase';
import { BILLING_COLLECTION, readStripeId } from '@/lib/proBilling';
import { proBillingEnvFrom, proBillingOperationalPlace, type ProBillingPlace } from '@/lib/proCheckout';
import { portalBodyAllowed, portalConfigurationPlan, portalConfigurationUsable, portalFeatureParams, portalReturnUrl } from '@/lib/proPortal';
import { BILLING_CUSTOMER_COLLECTION, readFirebaseUid, readMetadataUid } from '@/lib/proWebhook';
import { getStripe } from '@/lib/stripeClient';

let cachedConfigurationId: string | null = null;

export type PortalResult = { status: number; url?: string; error?: string };

export async function startProPortal(input: {
  uid: string;
  origin: string | null;
  dev: boolean;
  body: unknown;
}): Promise<PortalResult> {
  if (!portalBodyAllowed(input.body)) return { status: 400, error: 'リダイレクト先は指定できません' };
  const place = proBillingOperationalPlace(proBillingEnvFrom(process.env));
  if (place === 'closed') return { status: 503, error: 'ポータルを開けません' };
  const returnUrl = portalReturnUrl(input.origin, input.dev);
  if (!returnUrl) return { status: 403, error: 'ポータルを開けません' };

  const billing = await db.collection(BILLING_COLLECTION).doc(input.uid).get();
  const customerId = readStripeId(billing.get('stripeCustomerId'));
  if (!customerId) return { status: 404, error: '契約が見つかりません' };
  const index = await db.collection(BILLING_CUSTOMER_COLLECTION).doc(customerId).get();
  const indexed = index.exists ? readFirebaseUid(index.get('uid')) : null;
  if (indexed && indexed !== input.uid) return { status: 403, error: 'ポータルを開けません' };

  const stripe = getStripe();
  if (!stripe) return { status: 503, error: 'ポータルを開けません' };
  try {
    const customer = await stripe.customers.retrieve(customerId);
    if ((customer as { deleted?: unknown }).deleted === true) return { status: 403, error: 'ポータルを開けません' };
    if (readMetadataUid((customer as { metadata?: unknown }).metadata) !== input.uid) {
      return { status: 403, error: 'ポータルを開けません' };
    }
    const configuration = await portalConfiguration(stripe, place);
    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
      configuration,
    });
    if (!session.url) return { status: 503, error: 'ポータルを開けません' };
    return { status: 200, url: session.url };
  } catch (err: unknown) {
    console.error('pro portal', err instanceof Error ? err.name : 'error');
    return { status: 503, error: 'ポータルを開けません' };
  }
}

async function portalConfiguration(
  stripe: NonNullable<ReturnType<typeof getStripe>>,
  place: Exclude<ProBillingPlace, 'closed'>,
): Promise<string> {
  const configured = readStripeId(process.env.STRIPE_PORTAL_CONFIGURATION_ID?.trim());
  const plan = portalConfigurationPlan(place, configured);
  if (plan === 'refuse') throw new Error('portal-features');
  if (plan === 'use') {
    if (!configured) throw new Error('portal-features');
    const current = await stripe.billingPortal.configurations.retrieve(configured);
    if (!portalConfigurationUsable(current.features)) throw new Error('portal-features');
    return configured;
  }
  if (cachedConfigurationId) return cachedConfigurationId;
  const created = await stripe.billingPortal.configurations.create({
    features: portalFeatureParams(),
    metadata: { procom: 'pro' },
  });
  cachedConfigurationId = created.id;
  return created.id;
}
