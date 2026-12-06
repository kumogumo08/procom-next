/**
 * 既存契約を1件ずつ検証する。既定は読み取りのみ。運用手順は pro-entitlement-rollout.md。
 * Stripe・Firebaseの接続設定は対象環境から注入する。
 */
import { BILLING_COLLECTION, proEntitlementPriceIds, readProBilling } from '@/lib/proBilling';
import { agreeUid, BILLING_CUSTOMER_COLLECTION, normalizeStripeSubscription, readFirebaseUid, readMetadataUid, resolveProEntitlement } from '@/lib/proWebhook';
import { findInitialPaidInvoice } from '@/lib/proPaymentProof';

async function main() {
  const [rawUid, mode, ...extra] = process.argv.slice(2);
  const uid = readFirebaseUid(rawUid);
  if (!uid || extra.length || (mode !== undefined && mode !== '--apply')) {
    throw new Error('usage: pro-entitlement-backfill.ts <uid> [--apply]');
  }
  const { getStripe } = await import('@/lib/stripeClient');
  const stripe = getStripe();
  if (!stripe) throw new Error('stripe-environment-closed');
  const { db } = await import('@/lib/firebase-admin');
  const approvedPriceIds = proEntitlementPriceIds(process.env);
  if (approvedPriceIds.size === 0) throw new Error('no-approved-prices');

  const ref = db.collection(BILLING_COLLECTION).doc(uid);
  const snapshot = await ref.get();
  const billing = readProBilling(snapshot.data());
  if (!billing || !snapshot.updateTime) throw new Error('billing-record-missing');
  const subscription = await stripe.subscriptions.retrieve(billing.subscriptionId);
  const current = normalizeStripeSubscription(subscription);
  if (!current || current.subscriptionId !== billing.subscriptionId ||
      current.stripeCustomerId !== billing.stripeCustomerId ||
      current.status !== billing.status || current.currentPeriodStart !== billing.currentPeriodStart ||
      current.currentPeriodEnd !== billing.currentPeriodEnd) {
    throw new Error('billing-record-out-of-sync');
  }
  const index = await db.collection(BILLING_CUSTOMER_COLLECTION).doc(billing.stripeCustomerId).get();
  if (agreeUid([readFirebaseUid(index.get('uid')), readMetadataUid(subscription.metadata)]) !== uid) {
    throw new Error('billing-owner-mismatch');
  }
  const entitlement = await resolveProEntitlement({
    record: current,
    currentPriceId: current.priceId,
    approvedPriceIds,
    findInitialPaidInvoice: (subscriptionId, customerId) => findInitialPaidInvoice(stripe, subscriptionId, customerId),
  });
  if (!entitlement) throw new Error('verified-initial-payment-not-found');
  if (mode === '--apply') {
    await ref.update({ entitlement }, { lastUpdateTime: snapshot.updateTime });
    console.log('verified and applied');
  } else {
    console.log('verified; dry run');
  }
}

main().catch((error: unknown) => {
  const code = error instanceof Error ? error.message : '';
  // SDKの詳細や認証情報は出力しない。
  console.error(/^[a-z-]+$/.test(code) ? code : 'backfill-failed');
  process.exitCode = 1;
});
