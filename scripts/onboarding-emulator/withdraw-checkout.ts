/** Run under Firebase emulators:exec with a Stripe test-mode key. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import nextEnv from '@next/env';
import { applyIsolatedEnv, EMULATOR } from './isolate';

async function main() {
  assert.equal(process.env.GCLOUD_PROJECT, EMULATOR.projectId);
  const hosts = {
    FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST,
    FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST,
    FIREBASE_STORAGE_EMULATOR_HOST: process.env.FIREBASE_STORAGE_EMULATOR_HOST,
  };
  for (const host of Object.values(hosts)) assert.match(host ?? '', /^127\.0\.0\.1:\d+$/);
  nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
  applyIsolatedEnv();
  assert.match(process.env.STRIPE_SECRET_KEY ?? '', /^(sk|rk)_test_/);
  const price = process.env.STRIPE_PRICE_PRO_STANDARD;
  assert.ok(price);
  Object.assign(process.env, {
    ...hosts,
    STRIPE_PRO_BILLING_ENABLED: '1',
    STRIPE_PRO_CHECKOUT_ENABLED: '1',
    STRIPE_PRO_CHECKOUT_MODE: 'public',
    STRIPE_PRO_OFFER: 'standard',
    STRIPE_PRICE_PRO_INTRO: '',
  });

  const { admin, db } = await import('../../app/lib/firebase');
  assert.equal(admin.app().options.projectId, EMULATOR.projectId);
  const { startProCheckout } = await import('../../app/lib/proCheckoutServer');
  const { runAccountDeletion, firebaseDeletionPorts } = await import('../../app/lib/accountDeletion');
  const { getStripe } = await import('../../app/lib/stripeClient');
  const stripe = getStripe();
  assert.ok(stripe);
  assert.equal((await stripe.prices.retrieve(price)).livemode, false);

  const uid = `checkout-withdraw-${randomUUID()}`;
  const user = db.collection('users').doc(uid);
  const billing = db.collection('billing').doc(uid);
  const marker = db.collection('accountDeletions').doc(uid);
  const checkout = () => startProCheckout({
    uid, origin: 'http://127.0.0.1:3100', dev: true, body: {}, now: Math.floor(Date.now() / 1000),
  });
  const withdraw = () => runAccountDeletion(uid, firebaseDeletionPorts());
  let customerId: string | undefined;
  let openSessionId: string | undefined;
  let releaseCreation!: () => void;
  let reachedCreation!: () => void;
  const pause = new Promise<void>((resolve) => { releaseCreation = resolve; });
  const entered = new Promise<void>((resolve) => { reachedCreation = resolve; });
  const create = stripe.checkout.sessions.create.bind(stripe.checkout.sessions);
  const expire = stripe.checkout.sessions.expire.bind(stripe.checkout.sessions);
  try {
    await admin.auth().createUser({ uid });
    await user.set({ accountKind: 'creator' });
    stripe.checkout.sessions.create = async (...args) => {
      reachedCreation();
      await pause;
      const session = await create(...args);
      openSessionId = session.id;
      return session;
    };
    const creating = checkout();
    try {
      await Promise.race([entered, creating.then(({ status }) => {
        assert.fail(`Checkout returned HTTP ${status} before calling Stripe`);
      })]);
      customerId = String((await billing.get()).get('stripeCustomerId'));
      await assert.rejects(withdraw(), { name: 'WithdrawalBillingError' });
      assert.equal((await marker.get()).get('status'), 'in_progress');
      assert.equal((await admin.auth().getUser(uid)).uid, uid);
      assert.equal((await checkout()).status, 403);
      console.log('PASS withdrawal waits for checkout creation and blocks a new checkout');
    } finally {
      releaseCreation();
      assert.equal((await creating).status, 409);
      stripe.checkout.sessions.create = create;
    }
    assert.ok(customerId && openSessionId);

    stripe.checkout.sessions.expire = async () => { throw new Error('injected-expire-error'); };
    await assert.rejects(withdraw(), { name: 'WithdrawalBillingError' });
    assert.equal((await stripe.checkout.sessions.retrieve(openSessionId)).status, 'open');
    assert.equal((await marker.get()).get('status'), 'in_progress');
    assert.equal((await admin.auth().getUser(uid)).uid, uid);
    stripe.checkout.sessions.expire = expire;
    console.log('PASS unconfirmed session expiration keeps withdrawal pending');

    // A subscription that finished as withdrawal began must be found after closing open sessions.
    let subscriptionId: string | undefined;
    stripe.checkout.sessions.expire = async (...args) => {
      const closed = await expire(...args);
      const payment = await stripe.paymentMethods.create({ type: 'card', card: { token: 'tok_visa' } });
      await stripe.paymentMethods.attach(payment.id, { customer: customerId });
      const subscription = await stripe.subscriptions.create({
        customer: customerId,
        default_payment_method: payment.id,
        items: [{ price }],
        metadata: { firebaseUid: uid },
      });
      assert.equal(subscription.status, 'active');
      subscriptionId = subscription.id;
      return closed;
    };
    assert.deepEqual(await withdraw(), { ok: true });
    assert.equal((await stripe.checkout.sessions.retrieve(openSessionId)).status, 'expired');
    assert.ok(subscriptionId);
    assert.equal((await stripe.subscriptions.retrieve(subscriptionId)).status, 'canceled');
    await assert.rejects(admin.auth().getUser(uid), { code: 'auth/user-not-found' });
    assert.equal((await marker.get()).exists, false);
    console.log('PASS retry expires the Sandbox session and stops a competing subscription before deleting Auth');
  } finally {
    if (openSessionId) {
      const session = await stripe.checkout.sessions.retrieve(openSessionId);
      if (session.status === 'open') await expire(openSessionId);
    }
    if (!customerId) customerId = (await billing.get()).get('stripeCustomerId');
    if (customerId) await stripe.customers.del(customerId);
  }
}

main().catch((err: unknown) => {
  const code = (err as { code?: unknown })?.code;
  console.error('withdraw-checkout failed', err instanceof Error ? err.name : 'error',
    typeof code === 'string' && /^[A-Za-z_]+$/.test(code) ? code : '',
    err instanceof Error ? err.stack?.split('\n').slice(1, 4).join(' ') : '');
  process.exitCode = 1;
});
