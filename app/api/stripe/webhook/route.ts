import { NextRequest, NextResponse } from 'next/server';

import { proBillingEnvFrom, proBillingTargetAllowed, readConfiguredPriceId } from '@/lib/proCheckout';
import { handleProWebhook } from '@/lib/proWebhook';
import { createProWebhookStore } from '@/lib/proWebhookServer';
import { proEntitlementPriceIds } from '@/lib/proBilling';
import { findInitialPaidInvoice } from '@/lib/proPaymentProof';
import { getStripe, readWebhookSecret } from '@/lib/stripeClient';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Checkout の公開フラグは見ない。環境が開いているときだけ署名を検証して既存契約を更新する。 */
export async function POST(req: NextRequest) {
  if (!proBillingTargetAllowed(proBillingEnvFrom(process.env))) {
    return new NextResponse(null, { status: 503 });
  }
  const stripe = getStripe();
  const result = await handleProWebhook({
    rawBody: await req.text(),
    signature: req.headers.get('stripe-signature'),
    webhookSecret: readWebhookSecret(),
    now: Date.now(),
    introPriceId: readConfiguredPriceId(process.env.STRIPE_PRICE_PRO_INTRO),
    approvedPriceIds: proEntitlementPriceIds(process.env),
    stripe: stripe
      ? {
          constructEvent: (body, signature, secret) => stripe.webhooks.constructEvent(body, signature, secret),
          retrieveSubscription: (subscriptionId) => stripe.subscriptions.retrieve(subscriptionId),
          findInitialPaidInvoice: (subscriptionId, customerId) => findInitialPaidInvoice(stripe, subscriptionId, customerId),
        }
      : null,
    store: createProWebhookStore(),
  });
  if (result.status === 200) return NextResponse.json({ received: true });
  return new NextResponse(null, { status: result.status });
}
