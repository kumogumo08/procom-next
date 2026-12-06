import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { applyIsolatedEnv, EMULATOR } from './isolate';
import type { WebhookStore } from '@/lib/proWebhook';

applyIsolatedEnv();
const hub = await fetch(`http://${EMULATOR.hubHost}/emulators`);
assert.ok(hub.ok);
const { firestore } = await hub.json();
assert.equal(`${firestore.host}:${firestore.port}`, EMULATOR.firestoreHost);
const hook = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === 'server-only' ? 'next/dist/compiled/server-only/empty.js' : specifier, context);
  },
});
const { admin, db } = await import('../../app/lib/firebase');
const { createProWebhookStore } = await import('../../app/lib/proWebhookServer');
hook.deregister();
assert.equal(admin.app().options.projectId, EMULATOR.projectId);

const suffix = randomUUID().replaceAll('-', '');
const uid = `webhook-${suffix}`;
const customerId = `cus_${suffix}`;
const billing = db.collection('billing').doc(uid);
const index = db.collection('billingCustomer').doc(customerId);
const events = db.collection('billingWebhookEvents');
const ids = new Set<string>();
let now = Date.now();
const store = () => createProWebhookStore(() => now);
const event = (name: string) => {
  const id = `evt_${name}_${suffix}`;
  ids.add(id);
  return id;
};
const epoch = 1_769_000_000;
const write = (
  eventId: string, subscriptionId: string, subscriptionCreated: number,
  eventCreated = epoch, status: 'active' | 'canceled' = 'active',
): Parameters<WebhookStore['commit']>[0] => ({
  mode: 'write', uid, customerId, eventId, eventCreated, subscriptionId, subscriptionCreated,
  record: {
    stripeCustomerId: customerId, subscriptionId, priceId: 'price_pro', status,
    cancelAtPeriodEnd: false, currentPeriodStart: epoch, currentPeriodEnd: epoch + 2_592_000,
    ...(status === 'active'
      ? { entitlement: { subscriptionId, priceId: 'price_pro', initialPaidInvoiceId: `in_paid_${subscriptionId}` } }
      : {}),
  },
});
async function claimed(eventId: string) {
  const instance = store();
  assert.equal(await instance.begin(eventId, now), 'run');
  return instance;
}

try {
  const delivery = event('delivery');
  const contenders = [store(), store()];
  const attempts = await Promise.all(contenders.map((s) => s.begin(delivery, now)));
  assert.deepEqual([...attempts].sort(), ['retry', 'run']);
  const original = contenders[attempts.indexOf('run')];
  const other = contenders[attempts.indexOf('retry')];
  assert.equal(await other.markDone(delivery), false);
  await other.release(delivery);
  assert.equal(await store().begin(delivery, now), 'retry');

  now += 120_000;
  assert.equal(await original.commit(write(delivery, 'sub_original', epoch - 100)), 'retry');
  assert.equal(await original.markDone(delivery), false);
  const next = await claimed(delivery);
  const newOwner = (await events.doc(delivery).get()).get('owner');
  await original.release(delivery);
  assert.equal((await events.doc(delivery).get()).get('owner'), newOwner);
  assert.equal(await original.commit(write(delivery, 'sub_original', epoch - 100)), 'retry');
  assert.equal(await next.commit(write(delivery, 'sub_original', epoch - 100)), 'applied');
  assert.equal(await store().begin(delivery, now), 'ack');
  assert.equal(await next.commit(write(delivery, 'sub_original', epoch - 100, epoch + 1, 'canceled')), 'stale');
  assert.equal((await billing.get()).get('status'), 'active');
  console.log('PASS: concurrent claim, lease expiry, stale owner, duplicate finalization');

  const earlyId = event('early');
  const lateId = event('late');
  const early = await claimed(earlyId);
  const late = await claimed(lateId);
  assert.equal(await late.commit(write(lateId, 'sub_original', epoch - 100, epoch + 10)), 'applied');
  assert.equal(await early.commit(write(earlyId, 'sub_original', epoch - 100, epoch + 10, 'canceled')), 'retry');
  assert.equal(await early.markDone(earlyId, uid), false);
  await early.release(earlyId);
  assert.equal(await (await claimed(earlyId)).commit(write(earlyId, 'sub_original', epoch - 100, epoch + 10)), 'applied');
  const olderId = event('older');
  assert.equal(await (await claimed(olderId)).commit(write(olderId, 'sub_original', epoch - 100, epoch + 5, 'canceled')), 'stale');
  assert.equal((await billing.get()).get('entitlement.initialPaidInvoiceId'), 'in_paid_sub_original');
  console.log('PASS: same-second race, fresh retry, reversed delivery preserves entitlement');

  // Stripe契約の作成順はイベントの到着順・作成時刻と独立。
  const switchId = event('switch');
  const switchTo = write(switchId, 'sub_new', epoch - 5, epoch + 8);
  switchTo.record!.entitlement = undefined;
  assert.equal(await (await claimed(switchId)).commit(switchTo), 'applied');
  assert.equal((await billing.get()).get('entitlement'), undefined);
  const oldContractId = event('old_contract');
  assert.equal(await (await claimed(oldContractId)).commit(write(oldContractId, 'sub_original', epoch - 100, epoch + 30)), 'stale');
  const tieId = event('tie');
  assert.equal(await (await claimed(tieId)).commit(write(tieId, 'sub_tie', epoch - 5, epoch + 40)), 'retry');
  assert.equal((await billing.get()).get('subscriptionId'), 'sub_new');
  const clearId = event('clear');
  const clear = { ...write(clearId, 'sub_new', epoch - 5, epoch + 50), mode: 'clear' as const, record: null };
  assert.equal(await (await claimed(clearId)).commit(clear), 'applied');
  const delayedId = event('delayed');
  assert.equal(await (await claimed(delayedId)).commit(write(delayedId, 'sub_original', epoch - 100, epoch + 60)), 'stale');
  assert.equal((await billing.get()).get('subscriptionId'), undefined);
  console.log('PASS: contract switch, old/new same-second ambiguity, cleared contract fence');
} finally {
  await Promise.all([billing.delete(), index.delete(), ...[...ids].map((id) => events.doc(id).delete())]);
  await db.terminate();
}
