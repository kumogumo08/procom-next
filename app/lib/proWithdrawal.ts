/**
 * 退会時に継続請求を止める判断。Stripe には接続しない。
 * 契約 ID はサーバーが読んだものだけを受け取る。
 */
import { readFirebaseUid } from '@/lib/proWebhook';

const STOP_STATUSES = new Set(['active', 'past_due', 'trialing', 'unpaid', 'paused', 'incomplete']);

export class WithdrawalBillingError extends Error {
  constructor() {
    super('withdrawal-billing');
    this.name = 'WithdrawalBillingError';
  }
}

export type WithdrawalSubscription = {
  id: string;
  status: string;
  customerId: string;
  metadataUid: string | null;
  cancelAtPeriodEnd: boolean;
};

export type WithdrawalCancelPlan = { action: 'none' } | { action: 'cancel'; subscriptionIds: string[] } | { action: 'refuse' };

/** まだ請求が続き得る状態。解約予約中の active もここへ入る。 */
export function subscriptionStopsOnWithdrawal(status: string): boolean {
  return STOP_STATUSES.has(status);
}

/**
 * 本人の契約だけを即時停止する。
 * 別 UID の契約が混ざっていれば何も止めない。
 * すでに停止済み、または契約が無いときは何もしない。
 */
export function planWithdrawalCancellation(input: {
  uid: string;
  storedCustomerId: string | null;
  storedSubscriptionId: string | null;
  indexUid: string | null;
  customerDeleted: boolean;
  customerMetadataUid: string | null;
  storedSubscriptionMissing: boolean;
  subscriptions: readonly WithdrawalSubscription[];
}): WithdrawalCancelPlan {
  if (!readFirebaseUid(input.uid)) return { action: 'refuse' };
  if (input.indexUid && input.indexUid !== input.uid) return { action: 'refuse' };
  if (input.customerMetadataUid && input.customerMetadataUid !== input.uid) return { action: 'refuse' };

  const seen = new Set<string>();
  const cancelIds: string[] = [];
  for (const sub of input.subscriptions) {
    if (!sub.id || seen.has(sub.id)) continue;
    seen.add(sub.id);
    if (sub.metadataUid && sub.metadataUid !== input.uid) return { action: 'refuse' };
    if (input.storedCustomerId && sub.customerId !== input.storedCustomerId) return { action: 'refuse' };
    const linked =
      sub.metadataUid === input.uid ||
      (sub.metadataUid == null &&
        (input.customerMetadataUid === input.uid || input.indexUid === input.uid) &&
        (!input.storedCustomerId || sub.customerId === input.storedCustomerId));
    if (!linked) return { action: 'refuse' };
    if (subscriptionStopsOnWithdrawal(sub.status)) cancelIds.push(sub.id);
  }

  if (
    input.storedSubscriptionId &&
    !input.storedSubscriptionMissing &&
    !input.subscriptions.some((sub) => sub.id === input.storedSubscriptionId)
  ) {
    return { action: 'refuse' };
  }
  if (cancelIds.length === 0) return { action: 'none' };
  return { action: 'cancel', subscriptionIds: cancelIds };
}

export type WithdrawalStripe = {
  retrieveCustomer(customerId: string): Promise<{ deleted: boolean; metadataUid: string | null } | 'missing'>;
  listSubscriptions(customerId: string): Promise<WithdrawalSubscription[]>;
  retrieveSubscription(subscriptionId: string): Promise<WithdrawalSubscription | 'missing'>;
  cancelSubscription(subscriptionId: string, idempotencyKey: string): Promise<void>;
};

/**
 * 実決済のない環境では Stripe を呼ばない。
 * 止められない継続請求が残っていれば失敗にし、退会を完了させない。
 */
export async function stopWithdrawalBilling(input: {
  uid: string;
  billingTargetAllowed: boolean;
  storedCustomerId: string | null;
  storedSubscriptionId: string | null;
  firestoreStatus: string | null;
  indexUid: string | null;
  stripe: WithdrawalStripe | null;
}): Promise<'stopped' | 'none'> {
  const hasContract = !!input.storedCustomerId || !!input.storedSubscriptionId;
  const firestoreLive = !!input.firestoreStatus && subscriptionStopsOnWithdrawal(input.firestoreStatus);
  if (!hasContract) {
    if (firestoreLive) throw new WithdrawalBillingError();
    return 'none';
  }
  if (input.indexUid && input.indexUid !== input.uid) throw new WithdrawalBillingError();
  if (!input.billingTargetAllowed || !input.stripe) {
    if (firestoreLive || input.firestoreStatus == null) throw new WithdrawalBillingError();
    return 'none';
  }

  const stripe = input.stripe;
  let customerDeleted = false;
  let customerMetadataUid: string | null = null;
  if (input.storedCustomerId) {
    const customer = await stripe.retrieveCustomer(input.storedCustomerId);
    if (customer === 'missing') {
      customerDeleted = true;
    } else {
      customerDeleted = customer.deleted;
      customerMetadataUid = customer.metadataUid;
    }
  }

  const subscriptions: WithdrawalSubscription[] = input.storedCustomerId && !customerDeleted
    ? await stripe.listSubscriptions(input.storedCustomerId)
    : [];
  let storedSubscriptionMissing = false;
  if (input.storedSubscriptionId && !subscriptions.some((sub) => sub.id === input.storedSubscriptionId)) {
    const stored = await stripe.retrieveSubscription(input.storedSubscriptionId);
    if (stored === 'missing') storedSubscriptionMissing = true;
    else subscriptions.push(stored);
  }

  const plan = planWithdrawalCancellation({
    uid: input.uid,
    storedCustomerId: input.storedCustomerId,
    storedSubscriptionId: input.storedSubscriptionId,
    indexUid: input.indexUid,
    customerDeleted,
    customerMetadataUid,
    storedSubscriptionMissing,
    subscriptions,
  });
  if (plan.action === 'refuse') throw new WithdrawalBillingError();
  if (plan.action === 'none') return 'none';
  for (const subscriptionId of plan.subscriptionIds) {
    await stripe.cancelSubscription(subscriptionId, `pro_withdraw_${input.uid}_${subscriptionId}`);
  }
  return 'stopped';
}
