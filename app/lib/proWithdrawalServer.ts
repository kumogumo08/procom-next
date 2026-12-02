/**
 * 退会 UID の継続請求を止める。文書は消さない。
 * 請求記録は billing に残す。会員情報の削除は退会処理が行う。
 */
import 'server-only';

import type Stripe from 'stripe';
import { db } from '@/lib/firebase-admin';
import { BILLING_COLLECTION, readStripeId } from '@/lib/proBilling';
import { checkoutLockDecision, proBillingEnvFrom, proBillingTargetAllowed } from '@/lib/proCheckout';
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
  if (checkoutLockDecision(snap.get('checkoutLockUntil'), Math.floor(Date.now() / 1000)) === 'busy') {
    throw new WithdrawalBillingError();
  }
  const rawCustomerId = snap.get('stripeCustomerId');
  const rawSubscriptionId = snap.get('subscriptionId');
  let storedCustomerId = readStripeId(rawCustomerId);
  const storedSubscriptionId = readStripeId(rawSubscriptionId);
  if ((rawCustomerId != null && !storedCustomerId) || (rawSubscriptionId != null && !storedSubscriptionId)) {
    throw new WithdrawalBillingError();
  }
  const rawStatus = snap.exists ? snap.get('status') : null;
  const firestoreStatus = typeof rawStatus === 'string' ? rawStatus : null;
  const billingTargetAllowed = proBillingTargetAllowed(proBillingEnvFrom(process.env));
  const stripe = billingTargetAllowed ? getStripe() : null;
  try {
    if (!storedCustomerId && storedSubscriptionId) {
      if (!stripe) throw new WithdrawalBillingError();
      const subscription = await stripe.subscriptions.retrieve(storedSubscriptionId);
      if (readMetadataUid(subscription.metadata) !== uid) throw new WithdrawalBillingError();
      storedCustomerId = customerIdOf(subscription.customer);
      if (!storedCustomerId) throw new WithdrawalBillingError();
    }
    const index = storedCustomerId
      ? await db.collection(BILLING_CUSTOMER_COLLECTION).doc(storedCustomerId).get()
      : null;
    const indexUid = readFirebaseUid(index?.get('uid'));
    const completedSubscriptions = storedCustomerId
      ? await closeWithdrawalCheckouts(stripe, uid, storedCustomerId, indexUid)
      : [];
    await stopWithdrawalBilling({
      uid,
      billingTargetAllowed,
      storedCustomerId,
      storedSubscriptionId,
      firestoreStatus,
      indexUid,
      stripe: stripe ? stripeAdapter(stripe, completedSubscriptions) : null,
    });
    if (stripe && storedCustomerId) {
      await confirmNoPendingInvoicePayments(stripe, storedCustomerId);
    }
  } catch (err: unknown) {
    if (!(err instanceof WithdrawalBillingError)) {
      console.error('退会の契約停止に失敗:', err instanceof Error ? err.name : 'error');
    }
    throw new WithdrawalBillingError();
  }
}

async function confirmNoPendingInvoicePayments(stripe: Stripe, customerId: string) {
  for await (const invoice of stripe.invoices.list({ customer: customerId, status: 'open', limit: 100 })) {
    if (invoice.parent?.type !== 'subscription_details') continue;
    if (invoice.auto_advance !== false) throw new WithdrawalBillingError();
    for await (const payment of stripe.invoicePayments.list({
      invoice: invoice.id,
      status: 'open',
      expand: ['data.payment.payment_intent'],
    })) {
      const intent = payment.payment.payment_intent;
      if (!intent || typeof intent === 'string' || intent.status === 'processing' ||
          intent.status === 'requires_capture' || intent.status === 'succeeded') throw new WithdrawalBillingError();
    }
  }
}

async function closeWithdrawalCheckouts(
  stripe: Stripe | null,
  uid: string,
  customerId: string,
  indexUid: string | null
): Promise<string[]> {
  if (!stripe || (indexUid && indexUid !== uid)) throw new WithdrawalBillingError();
  const customer = await stripe.customers.retrieve(customerId);
  if (customer.deleted) return [];
  const metadataUid = readMetadataUid(customer.metadata);
  if (metadataUid !== uid && (metadataUid !== null || indexUid !== uid)) throw new WithdrawalBillingError();

  const completedSubscriptions: string[] = [];
  // Collect before expiring so removing results cannot interfere with pagination.
  const sessions = await stripe.checkout.sessions.list({ customer: customerId, status: 'open', limit: 100 })
    .autoPagingToArray({ limit: 1000 });
  if (sessions.length === 1000) throw new WithdrawalBillingError();
  for (const session of sessions) {
    if (session.mode !== 'subscription') continue;
    if (customerIdOf(session.customer) !== customerId || session.client_reference_id !== uid ||
        readMetadataUid(session.metadata) !== uid) throw new WithdrawalBillingError();
    const closed = await stripe.checkout.sessions.expire(session.id).catch(() =>
      stripe.checkout.sessions.retrieve(session.id));
    if (closed.status === 'expired') continue;
    const subscriptionId = customerIdOf(closed.subscription);
    if (closed.status !== 'complete' || !subscriptionId) throw new WithdrawalBillingError();
    completedSubscriptions.push(subscriptionId);
  }
  return completedSubscriptions;
}

function stripeAdapter(stripe: Stripe, completedSubscriptions: string[]): WithdrawalStripe {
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
      const subscriptions = page.data.map(mapSubscription);
      for (const id of completedSubscriptions) {
        if (!subscriptions.some((subscription) => subscription.id === id)) {
          subscriptions.push(mapSubscription(await stripe.subscriptions.retrieve(id)));
        }
      }
      return subscriptions;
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
      const canceled = await stripe.subscriptions.cancel(
        subscriptionId,
        { invoice_now: false, prorate: false },
        { idempotencyKey }
      );
      if (canceled.status !== 'canceled') throw new WithdrawalBillingError();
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
