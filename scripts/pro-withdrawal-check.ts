/**
 * 退会時の継続請求停止。Firestore には書かない。
 * 実行: npx tsx scripts/pro-withdrawal-check.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Stripe from 'stripe';
import { developmentEnv } from './development/env.mjs';

import { readStripeId } from '@/lib/proBilling';
import { decideSubscriptionSync, readMetadataUid } from '@/lib/proWebhook';
import { stripeClientForKey } from '@/lib/stripeConfig';
import {
  planWithdrawalCancellation,
  stopWithdrawalBilling,
  subscriptionStopsOnWithdrawal,
  WithdrawalBillingError,
  type WithdrawalStripe,
  type WithdrawalSubscription,
} from '@/lib/proWithdrawal';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

const uid = 'user_withdraw';

function sub(overrides: Partial<WithdrawalSubscription> = {}): WithdrawalSubscription {
  return {
    id: 'sub_test',
    status: 'active',
    customerId: 'cus_test',
    metadataUid: uid,
    cancelAtPeriodEnd: false,
    ...overrides,
  };
}

function plan(overrides: Partial<Parameters<typeof planWithdrawalCancellation>[0]> = {}) {
  return planWithdrawalCancellation({
    uid,
    storedCustomerId: 'cus_test',
    storedSubscriptionId: 'sub_test',
    indexUid: uid,
    customerDeleted: false,
    customerMetadataUid: uid,
    storedSubscriptionMissing: false,
    subscriptions: [sub()],
    ...overrides,
  });
}

assert(plan({ storedCustomerId: null, storedSubscriptionId: null, subscriptions: [] }).action === 'none', '契約なしは何もしない');
const activePlan = plan();
assert(activePlan.action === 'cancel' && activePlan.subscriptionIds[0] === 'sub_test', 'active は即時停止');
const reserved = plan({ subscriptions: [sub({ cancelAtPeriodEnd: true })] });
assert(reserved.action === 'cancel', '解約予約中でも即時停止する');
assert(plan({ subscriptions: [sub({ status: 'past_due' })] }).action === 'cancel', 'past_due も停止する');
assert(plan({ subscriptions: [sub({ status: 'canceled', cancelAtPeriodEnd: false })] }).action === 'none', '停止済みは再停止しない');
assert(plan({ subscriptions: [sub({ status: 'incomplete_expired' })] }).action === 'none', '期限切れの未完了は停止しない');
assert(
  plan({ subscriptions: [sub({ metadataUid: 'other_user' })] }).action === 'refuse',
  '本人以外の契約は止める対象にしない'
);
assert(plan({ indexUid: 'other_user' }).action === 'refuse', 'Customer の紐付けが他人なら拒否する');
assert(plan({ customerMetadataUid: 'other_user' }).action === 'refuse', 'Customer の UID が違えば拒否する');
assert(
  plan({ subscriptions: [sub({ customerId: 'cus_other' })] }).action === 'refuse',
  '保存済み Customer と違う契約は拒否する'
);
assert(
  plan({ subscriptions: [sub({ status: 'canceled' })], storedSubscriptionMissing: false }).action === 'none',
  'Stripe が停止済みなら Firestore が古くても再停止しない'
);
assert(subscriptionStopsOnWithdrawal('active') && subscriptionStopsOnWithdrawal('past_due'), '有効と猶予中は対象');
assert(!subscriptionStopsOnWithdrawal('canceled'), '停止済みは対象外');

class FakeStripe implements WithdrawalStripe {
  canceled: string[] = [];
  keys: string[] = [];
  subscriptions: WithdrawalSubscription[];
  constructor(subscriptions: WithdrawalSubscription[]) {
    this.subscriptions = subscriptions;
  }
  async retrieveCustomer() {
    return { deleted: false, metadataUid: uid };
  }
  async listSubscriptions() {
    return this.subscriptions;
  }
  async retrieveSubscription(id: string) {
    return this.subscriptions.find((item) => item.id === id) ?? 'missing';
  }
  async cancelSubscription(id: string, idempotencyKey: string) {
    this.canceled.push(id);
    this.keys.push(idempotencyKey);
    this.subscriptions = this.subscriptions.map((item) => (item.id === id ? { ...item, status: 'canceled' } : item));
  }
}

const baseStop = {
  uid,
  billingTargetAllowed: true,
  storedCustomerId: 'cus_test',
  storedSubscriptionId: 'sub_test',
  firestoreStatus: 'active' as string | null,
  indexUid: uid,
};

const activeStripe = new FakeStripe([sub()]);
assert((await stopWithdrawalBilling({ ...baseStop, stripe: activeStripe })) === 'stopped', 'active を停止する');
assert(activeStripe.canceled.length === 1, '停止 API を1回呼ぶ');
assert(activeStripe.keys[0] === `pro_withdraw_${uid}_sub_test`, '同じ契約の再実行は同じキーになる');
assert((await stopWithdrawalBilling({ ...baseStop, firestoreStatus: 'canceled', stripe: activeStripe })) === 'none', '再実行では止めた契約を再度止めない');
assert(activeStripe.canceled.length === 1, '二重実行で解約 API を重ねない');

const reservedStripe = new FakeStripe([sub({ cancelAtPeriodEnd: true })]);
assert((await stopWithdrawalBilling({ ...baseStop, firestoreStatus: 'active', stripe: reservedStripe })) === 'stopped', '解約予約を即時停止する');
const pastDueStripe = new FakeStripe([sub({ status: 'past_due' })]);
assert((await stopWithdrawalBilling({ ...baseStop, firestoreStatus: 'past_due', stripe: pastDueStripe })) === 'stopped', 'past_due を停止する');

const foreign = new FakeStripe([sub({ metadataUid: 'other_user' })]);
let refused = false;
try {
  await stopWithdrawalBilling({ ...baseStop, stripe: foreign });
} catch (err: unknown) {
  refused = err instanceof WithdrawalBillingError;
}
assert(refused && foreign.canceled.length === 0, '他人の契約は API を呼ばない');

assert(
  (await stopWithdrawalBilling({
    ...baseStop,
    storedCustomerId: null,
    storedSubscriptionId: null,
    firestoreStatus: null,
    indexUid: null,
    stripe: null,
  })) === 'none',
  '管理者の契約なし退会は止めない'
);
assert(
  (await stopWithdrawalBilling({
    ...baseStop,
    billingTargetAllowed: false,
    firestoreStatus: 'canceled',
    stripe: null,
  })) === 'none',
  '停止済みの記録だけなら実決済のない環境でも退会を続ける'
);
const alreadyStopped = new FakeStripe([sub({ status: 'canceled' })]);
assert(
  (await stopWithdrawalBilling({ ...baseStop, firestoreStatus: 'active', stripe: alreadyStopped })) === 'none',
  'Firestore が有効でも Stripe が停止済みなら退会を続ける'
);
assert(alreadyStopped.canceled.length === 0, '停止済みの契約へ解約 API を送らない');
const stillLive = new FakeStripe([sub()]);
assert(
  (await stopWithdrawalBilling({ ...baseStop, firestoreStatus: 'canceled', stripe: stillLive })) === 'stopped',
  'Firestore が停止済みでも Stripe が有効なら止める'
);
const missingStored = new FakeStripe([]);
assert(
  (await stopWithdrawalBilling({ ...baseStop, stripe: missingStored })) === 'none',
  'Stripe に契約が無ければ退会を続ける'
);

const start = 1_767_225_600;
const end = 1_769_904_000;
const subscription = (status: string) => ({
  id: 'sub_test',
  customer: 'cus_test',
  status,
  cancel_at_period_end: false,
  metadata: { firebaseUid: uid },
  items: { data: [{ current_period_start: start, current_period_end: end, price: { id: 'price_test' } }] },
});
const delayed = decideSubscriptionSync({
  eventCreated: 10,
  lastEventCreated: 20,
  subscription: subscription('active'),
  metadataUid: uid,
  retrievedUid: uid,
  referenceUid: null,
  indexUid: uid,
  storedCustomerId: 'cus_test',
  storedSubscriptionId: 'sub_test',
  storedPriceId: 'price_test',
});
assert(delayed.action === 'ignore', '遅れた Webhook は退会後の状態を戻さない');
const canceledSync = decideSubscriptionSync({
  eventCreated: 30,
  lastEventCreated: 20,
  subscription: subscription('canceled'),
  metadataUid: uid,
  retrievedUid: uid,
  referenceUid: null,
  indexUid: uid,
  storedCustomerId: 'cus_test',
  storedSubscriptionId: 'sub_test',
  storedPriceId: 'price_test',
});
assert(canceledSync.action === 'write' && canceledSync.record.status === 'canceled', '停止後の Webhook は停止済みとして保存する');

const deletion = read('app/lib/accountDeletion.ts');
const unpublishAt = deletion.indexOf('await ports.unpublish(uid)');
const stopAt = deletion.indexOf('await ports.stopBilling(uid)');
const authAt = deletion.indexOf('await ports.deleteAuth(uid)');
const userAt = deletion.indexOf('await ports.deleteUserDoc(uid)');
assert(unpublishAt >= 0 && stopAt > unpublishAt && authAt > stopAt && userAt > authAt, '公開停止のあと契約を止め、そのあと Auth と会員情報を消す');
assert(deletion.includes("['stopBilling', () => ports.stopBilling(uid)]"), '再開時も契約停止を先に確認する');
assert(deletion.includes("deleteOwnedStoragePrefix(uid, 'photo-board')"), 'PHOTO BOARD の削除は退会処理のまま');
assert(!deletion.includes("collection('billing')") && !deletion.includes('billingWebhookEvents'), '退会処理は請求記録を消さない');
const server = read('app/lib/proWithdrawalServer.ts');
assert(server.includes('invoice_now: false') && server.includes('prorate: false'), '日割り請求を作らずに停止する');
assert(!server.includes('.delete('), '請求記録の文書は消さない');
assert(!server.includes('customers.del'), 'Stripe Customer は退会で消さない');
const route = read('app/api/account/delete/route.ts');
const failAt = route.indexOf('status: 500');
const clearAt = route.lastIndexOf('await clearSessionCookie');
assert(failAt >= 0 && clearAt > failAt, '契約停止の失敗ではセッションを消さない');

const between = deletion.slice(unpublishAt, userAt);
assert(
  between.includes('await ports.stopBilling(uid)') &&
    between.includes('await ports.deleteAuth(uid)') &&
    !between.includes('try'),
  '契約停止の失敗では Auth と会員情報へ進まない'
);

if (process.argv.includes('--sandbox')) await assertDisposableTestCancel();

console.log('pro-withdrawal-check ok');

function liveFailure(err: unknown): Error {
  if (err instanceof Error && err.message.startsWith('live-')) return err;
  const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  const type = err && typeof err === 'object' && 'type' in err ? String((err as { type?: unknown }).type) : 'error';
  return new Error(`live ${type}${code ? ` ${code}` : ''}`);
}

async function assertDisposableTestCancel(): Promise<void> {
  const env = developmentEnv();
  const secret = env.STRIPE_SECRET_KEY ?? null;
  const priceId = readStripeId(env.STRIPE_PRICE_PRO_STANDARD);
  const stripe = stripeClientForKey(secret, (key) => new Stripe(key, { apiVersion: '2026-11-18.endive' }));
  if (!stripe || !priceId) {
    throw new Error('Sandbox検証には開発用Stripeのテスト鍵と通常価格のPrice IDが必要です。');
  }
  const liveUid = `wd${Date.now().toString(36)}`;
  const created: Array<{ customerId: string; subscriptionId: string }> = [];
  try {
    const active = await createDisposable(stripe, liveUid, priceId);
    created.push(active);
    const counts = { cancel: 0 };
    const adapter = liveAdapter(stripe, counts);
    const stopped = await stopWithdrawalBilling({
      uid: liveUid,
      billingTargetAllowed: true,
      storedCustomerId: active.customerId,
      storedSubscriptionId: active.subscriptionId,
      firestoreStatus: 'canceled',
      indexUid: liveUid,
      stripe: adapter,
    });
    assert(stopped === 'stopped' && counts.cancel === 1, 'live-active');
    const after = await stripe.subscriptions.retrieve(active.subscriptionId);
    assert(after.status === 'canceled', 'live-active-status');
    const again = await stopWithdrawalBilling({
      uid: liveUid,
      billingTargetAllowed: true,
      storedCustomerId: active.customerId,
      storedSubscriptionId: active.subscriptionId,
      firestoreStatus: 'active',
      indexUid: liveUid,
      stripe: adapter,
    });
    assert(again === 'none' && counts.cancel === 1, 'live-retry');

    const reserved = await createDisposable(stripe, liveUid, priceId);
    created.push(reserved);
    await stripe.subscriptions.update(reserved.subscriptionId, { cancel_at_period_end: true });
    const reservedStop = await stopWithdrawalBilling({
      uid: liveUid,
      billingTargetAllowed: true,
      storedCustomerId: reserved.customerId,
      storedSubscriptionId: reserved.subscriptionId,
      firestoreStatus: 'active',
      indexUid: liveUid,
      stripe: adapter,
    });
    const reservedAfter = await stripe.subscriptions.retrieve(reserved.subscriptionId);
    assert(reservedStop === 'stopped' && reservedAfter.status === 'canceled', 'live-reserved');
    console.log('live test-mode cancel ok');
  } catch (err: unknown) {
    throw liveFailure(err);
  } finally {
    for (const item of created) {
      await releaseDisposable(stripe, item.subscriptionId, item.customerId);
    }
  }
}

async function createDisposable(
  stripe: Stripe,
  liveUid: string,
  priceId: string
): Promise<{ customerId: string; subscriptionId: string }> {
  const customer = await stripe.customers.create({ metadata: { firebaseUid: liveUid } });
  const paymentMethod = await stripe.paymentMethods.create({ type: 'card', card: { token: 'tok_visa' } });
  await stripe.paymentMethods.attach(paymentMethod.id, { customer: customer.id });
  await stripe.customers.update(customer.id, {
    invoice_settings: { default_payment_method: paymentMethod.id },
  });
  const subscription = await stripe.subscriptions.create({
    customer: customer.id,
    items: [{ price: priceId }],
    metadata: { firebaseUid: liveUid },
  });
  return { customerId: customer.id, subscriptionId: subscription.id };
}

function liveAdapter(stripe: Stripe, counts: { cancel: number }): WithdrawalStripe {
  return {
    async retrieveCustomer(customerId) {
      const customer = await stripe.customers.retrieve(customerId);
      if (customer.deleted) return { deleted: true, metadataUid: null };
      return { deleted: false, metadataUid: readMetadataUid(customer.metadata) };
    },
    async listSubscriptions(customerId) {
      const page = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100 });
      if (page.has_more) throw new Error('live-has-more');
      return page.data.map(mapLive);
    },
    async retrieveSubscription(subscriptionId) {
      try {
        return mapLive(await stripe.subscriptions.retrieve(subscriptionId));
      } catch (err: unknown) {
        if (err && typeof err === 'object' && (err as { code?: unknown }).code === 'resource_missing') return 'missing';
        throw err;
      }
    },
    async cancelSubscription(subscriptionId, idempotencyKey) {
      counts.cancel += 1;
      await stripe.subscriptions.cancel(subscriptionId, { invoice_now: false, prorate: false }, { idempotencyKey });
    },
  };
}

function mapLive(subscription: Stripe.Subscription): WithdrawalSubscription {
  const customerId = typeof subscription.customer === 'string' ? subscription.customer : subscription.customer?.id;
  if (!customerId) throw new Error('live-customer');
  return {
    id: subscription.id,
    status: subscription.status,
    customerId,
    metadataUid: readMetadataUid(subscription.metadata),
    cancelAtPeriodEnd: subscription.cancel_at_period_end === true,
  };
}

async function releaseDisposable(stripe: Stripe, subscriptionId: string, customerId: string): Promise<void> {
  try {
    const current = await stripe.subscriptions.retrieve(subscriptionId);
    if (current.status !== 'canceled' && current.status !== 'incomplete_expired') {
      await stripe.subscriptions.cancel(subscriptionId, { invoice_now: false, prorate: false });
    }
  } catch (err: unknown) {
    const code = err && typeof err === 'object' ? String((err as { code?: unknown }).code ?? '') : '';
    if (code !== 'resource_missing') console.error('live cleanup subscription', code || 'error');
  }
  try {
    await stripe.customers.del(customerId);
  } catch (err: unknown) {
    const code = err && typeof err === 'object' ? String((err as { code?: unknown }).code ?? '') : '';
    if (code !== 'resource_missing') console.error('live cleanup customer', code || 'error');
  }
}
