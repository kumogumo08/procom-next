/**
 * 退会 UID の継続請求を止める。文書は消さない。
 * 請求記録は billing に残す。会員情報の削除は退会処理が行う。
 */
import 'server-only';

import { db } from '@/lib/firebase-admin';
import { BILLING_COLLECTION, readStripeId } from '@/lib/proBilling';
import { proBillingEnvFrom, proBillingTargetAllowed } from '@/lib/proCheckout';
import { BILLING_CUSTOMER_COLLECTION, readFirebaseUid, readMetadataUid } from '@/lib/proWebhook';
import {
  stopWithdrawalBilling,
  WithdrawalBillingError,
  type WithdrawalStripe,
  type WithdrawalSubscription,
} from '@/lib/proWithdrawal';
import { getStripe } from '@/lib/stripeClient';

function customerIdOf(value: unknown): string | null {
  if (typeof value === 'string') return readStripeId(value);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return readStripeId((value as { id?: unknown }).id);
}

export async function stopProBillingForWithdrawal(uid: string): Promise<void> {
  const snap = await db.collection(BILLING_COLLECTION).doc(uid).get();
  const storedCustomerId = snap.exists ? readStripeId(snap.get('stripeCustomerId')) : null;
  const storedSubscriptionId = snap.exists ? readStripeId(snap.get('subscriptionId')) : null;
  const rawStatus = snap.exists ? snap.get('status') : null;
  const firestoreStatus = typeof rawStatus === 'string' ? rawStatus : null;
  let indexUid: string | null = null;
  if (storedCustomerId) {
    const index = await db.collection(BILLING_CUSTOMER_COLLECTION).doc(storedCustomerId).get();
    indexUid = index.exists ? readFirebaseUid(index.get('uid')) : null;
  }
  const billingTargetAllowed = proBillingTargetAllowed(proBillingEnvFrom(process.env));
  const stripe = billingTargetAllowed ? getStripe() : null;
  try {
    await stopWithdrawalBilling({
      uid,
      billingTargetAllowed,
      storedCustomerId,
      storedSubscriptionId,
      firestoreStatus,
      indexUid,
      stripe: stripe ? stripeAdapter(stripe) : null,
    });
  } catch (err: unknown) {
    if (!(err instanceof WithdrawalBillingError)) {
      console.error('退会の契約停止に失敗:', err instanceof Error ? err.name : 'error');
    }
    throw new WithdrawalBillingError();
  }
}

function stripeAdapter(stripe: NonNullable<ReturnType<typeof getStripe>>): WithdrawalStripe {
  return {
    async retrieveCustomer(customerId) {
      try {
        const customer = await stripe.customers.retrieve(customerId);
        if (customer.deleted) return { deleted: true, metadataUid: null };
        return { deleted: false, metadataUid: readMetadataUid(customer.metadata) };
      } catch (err: unknown) {
        if (missingResource(err)) return 'missing';
        throw err;
      }
    },
    async listSubscriptions(customerId) {
      const page = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100 });
      if (page.has_more) throw new WithdrawalBillingError();
      return page.data.map(mapSubscription);
    },
    async retrieveSubscription(subscriptionId) {
      try {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        return mapSubscription(subscription);
      } catch (err: unknown) {
        if (missingResource(err)) return 'missing';
        throw err;
      }
    },
    async cancelSubscription(subscriptionId, idempotencyKey) {
      await stripe.subscriptions.cancel(
        subscriptionId,
        { invoice_now: false, prorate: false },
        { idempotencyKey }
      );
    },
  };
}

function mapSubscription(subscription: {
  id: string;
  status: string;
  customer: unknown;
  metadata: unknown;
  cancel_at_period_end: boolean;
}): WithdrawalSubscription {
  const id = readStripeId(subscription.id);
  const customerId = customerIdOf(subscription.customer);
  if (!id || !customerId) throw new WithdrawalBillingError();
  return {
    id,
    status: subscription.status,
    customerId,
    metadataUid: readMetadataUid(subscription.metadata),
    cancelAtPeriodEnd: subscription.cancel_at_period_end === true,
  };
}

function missingResource(err: unknown): boolean {
  return !!err && typeof err === 'object' && (err as { code?: unknown }).code === 'resource_missing';
}
