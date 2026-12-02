/**
 * Checkout を作る。価格はサーバーが決める。
 * 公開フラグが 1 で、環境が一致し、Price の検証を通ったときだけ売る。
 */
import 'server-only';

import { randomUUID } from 'node:crypto';
import { admin, db } from '@/lib/firebase';
import { ACCOUNT_DELETIONS_COLLECTION } from '@/lib/activeSession';
import { readUserAccountKind } from '@/lib/accountKind';
import { BILLING_COLLECTION, readStripeId } from '@/lib/proBilling';
import { BILLING_CUSTOMER_COLLECTION, readFirebaseUid, readMetadataUid } from '@/lib/proWebhook';
import {
  acceptedProPrice,
  buildCheckoutSessionParams,
  checkoutGate,
  checkoutLockDecision,
  proBillingEnvFrom,
  proBillingOperationalPlace,
  checkoutLockUntil,
  checkoutReturnUrls,
  checkoutUsesPrice,
  expectedProUnitAmount,
  isPaidProCheckout,
  parseCheckoutOffer,
  proCheckoutOpenForViewer,
  planCheckoutSubscriptions,
  proPriceIds,
  purchaseEligibility,
  resolveStripeCustomer,
  type OpenCheckout,
  type ProPriceShape,
} from '@/lib/proCheckout';
import { chooseIntroCheckout, attachIntroCheckoutSession, lookupCheckoutPayment, releaseOpenIntroHold } from '@/lib/proIntroServer';
import { getStripe } from '@/lib/stripeClient';

const PRIVATE_ERROR = '決済を開始できません';

export type CheckoutResult = { status: number; url?: string; error?: string };

function listedSubscriptions(value: unknown): { id: string; status: string }[] {
  if (!value || typeof value !== 'object') return [];
  const data = (value as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  const items: { id: string; status: string }[] = [];
  for (const entry of data) {
    if (!entry || typeof entry !== 'object') continue;
    const id = readStripeId((entry as { id?: unknown }).id);
    const status = (entry as { status?: unknown }).status;
    if (id && typeof status === 'string') items.push({ id, status });
  }
  return items;
}

function listedSessions(value: unknown): OpenCheckout[] {
  if (!value || typeof value !== 'object') return [];
  const data = (value as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  const sessions: OpenCheckout[] = [];
  for (const entry of data) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as {
      url?: unknown;
      expires_at?: unknown;
      status?: unknown;
      mode?: unknown;
      metadata?: unknown;
      client_reference_id?: unknown;
    };
    sessions.push({
      url: typeof record.url === 'string' ? record.url : null,
      expiresAt: typeof record.expires_at === 'number' ? record.expires_at : null,
      status: typeof record.status === 'string' ? record.status : '',
      mode: typeof record.mode === 'string' ? record.mode : '',
      uid: readMetadataUid(record.metadata) ?? readFirebaseUid(record.client_reference_id),
    });
  }
  return sessions;
}

async function accountEmail(uid: string): Promise<{ ok: true; email?: string } | { ok: false; status: number; error: string }> {
  try {
    const user = await admin.auth().getUser(uid);
    const email = typeof user.email === 'string' && user.email.includes('@') ? user.email : undefined;
    return { ok: true, email };
  } catch (err: unknown) {
    const code = (err as { code?: string }).code;
    if (code === 'auth/user-not-found') return { ok: false, status: 404, error: 'アカウントが見つかりません' };
    return { ok: false, status: 503, error: 'アカウントを確認できません' };
  }
}

export async function startProCheckout(input: {
  uid: string;
  origin: string | null;
  dev: boolean;
  body: unknown;
  now: number;
}): Promise<CheckoutResult> {
  const prices = proPriceIds({
    intro: process.env.STRIPE_PRICE_PRO_INTRO,
    standard: process.env.STRIPE_PRICE_PRO_STANDARD,
  });
  const place = proBillingOperationalPlace(proBillingEnvFrom(process.env));
  const gate = checkoutGate({
    enabled: proCheckoutOpenForViewer(input.uid, process.env),
    offer: parseCheckoutOffer(process.env.STRIPE_PRO_OFFER),
    introPriceId: prices.intro,
    standardPriceId: prices.standard,
    body: input.body,
  });
  if (!gate.ok) {
    if (gate.reason === 'disabled') return { status: 404, error: 'この操作はまだ公開されていません' };
    if (gate.reason === 'rejected-body') return { status: 400, error: '価格は指定できません' };
    return { status: 503, error: PRIVATE_ERROR };
  }
  const urls = checkoutReturnUrls(input.origin, input.dev);
  if (!urls) return { status: 403, error: '購入を開始できません' };

  const userRef = db.collection('users').doc(input.uid);
  const deletionRef = db.collection(ACCOUNT_DELETIONS_COLLECTION).doc(input.uid);
  async function checkoutUrl(url: string): Promise<CheckoutResult> {
    if ((await deletionRef.get()).get('status') === 'in_progress') {
      return { status: 409, error: 'このアカウントでは購入できません' };
    }
    return { status: 200, url };
  }
  const user = await userRef.get();
  const eligibility = purchaseEligibility(user.exists ? user.data() : null);
  if (eligibility === 'missing') return { status: 404, error: 'アカウントが見つかりません' };
  if (eligibility === 'fan') return { status: 403, error: 'クリエイター登録のあと購入できます' };
  if (eligibility !== 'ok') return { status: 403, error: 'このアカウントでは購入できません' };
  if (readUserAccountKind(user.data()) == null && user.get('accountKind') != null) {
    return { status: 403, error: 'このアカウントでは購入できません' };
  }

  const stripe = getStripe();
  if (!stripe) return { status: 503, error: PRIVATE_ERROR };
  if (!(await configuredPricesAccepted(stripe, { intro: gate.introPriceId, standard: gate.standardPriceId }, place === 'production'))) {
    return { status: 503, error: PRIVATE_ERROR };
  }
  const account = await accountEmail(input.uid);
  if (!account.ok) return account;

  const billingRef = db.collection(BILLING_COLLECTION).doc(input.uid);
  const locked = await db.runTransaction(async (tx) => {
    const [snap, currentUser, deletion] = await tx.getAll(billingRef, userRef, deletionRef);
    const now = Math.floor(Date.now() / 1000);
    if (purchaseEligibility(currentUser.data()) !== 'ok' || deletion.get('status') === 'in_progress') return null;
    if (checkoutLockDecision(snap.get('checkoutLockUntil'), now) === 'busy') return null;
    const until = checkoutLockUntil(now);
    tx.set(billingRef, { checkoutLockUntil: until }, { merge: true });
    return until;
  });
  if (!locked) return { status: 409, error: '購入手続きが進行中です' };

  let heldUntil = locked;
  let creationUnconfirmed = false;
  try {
    const stored = await billingRef.get();
    const storedCustomerId = readStripeId(stored.get('stripeCustomerId'));
    let customerId = storedCustomerId;
    if (!customerId) {
      const created = await stripe.customers.create(
        {
          ...(account.email ? { email: account.email } : {}),
          metadata: { firebaseUid: input.uid },
        },
        { idempotencyKey: `pro_customer_${input.uid}` }
      );
      customerId = created.id;
    }
    const customer = await stripe.customers.retrieve(customerId);
    const resolved = resolveStripeCustomer({
      storedCustomerId: customerId,
      metadataUid: readMetadataUid((customer as { metadata?: unknown }).metadata),
      uid: input.uid,
      deleted: (customer as { deleted?: unknown }).deleted === true,
    });
    if (resolved.action !== 'use') return { status: 409, error: PRIVATE_ERROR };

    const customerRef = db.collection(BILLING_CUSTOMER_COLLECTION).doc(resolved.customerId);
    await db.runTransaction(async (tx) => {
      const billing = await tx.get(billingRef);
      const index = await tx.get(customerRef);
      const indexed = index.exists ? readFirebaseUid(index.get('uid')) : null;
      const savedCustomer = readStripeId(billing.get('stripeCustomerId'));
      if ((indexed && indexed !== input.uid) || (savedCustomer && savedCustomer !== resolved.customerId)) {
        throw new Error('pro-customer-conflict');
      }
      tx.set(billingRef, { stripeCustomerId: resolved.customerId }, { merge: true });
      tx.set(customerRef, { uid: input.uid }, { merge: true });
    });

    const [subscriptionList, sessionList] = await Promise.all([
      stripe.subscriptions.list({ customer: resolved.customerId, status: 'all', limit: 100 }),
      stripe.checkout.sessions.list({ customer: resolved.customerId, status: 'open', limit: 10, expand: ['data.line_items'] }),
    ]);
    const plan = planCheckoutSubscriptions({
      subscriptions: listedSubscriptions(subscriptionList),
      openSessions: listedSessions(sessionList),
      uid: input.uid,
      now: input.now,
    });
    if (plan.action === 'already-subscribed') return { status: 409, error: 'すでに契約があります' };

    let offer = gate.offer;
    if (offer === 'intro') {
      const completed = stripe.checkout.sessions.list({
        customer: resolved.customerId,
        status: 'complete',
        limit: 100,
        expand: ['data.line_items'],
      });
      for await (const session of completed) {
        if (isPaidProCheckout(session, input.uid)) {
          offer = 'standard';
          break;
        }
      }
    }
    if (plan.action === 'reuse') {
      const session = sessionList.data.find((item) => item.url === plan.url);
      if (offer === 'standard' && (!session || !checkoutUsesPrice(session, gate.standardPriceId))) {
        return { status: 409, error: '以前の決済手続きの有効期限が切れてから、もう一度お試しください' };
      }
      return await checkoutUrl(plan.url);
    }
    if (plan.action === 'replace-incomplete') {
      for (const subscriptionId of plan.cancelIds) {
        await stripe.subscriptions.cancel(subscriptionId);
      }
    }

    const chosen = await chooseIntroCheckout({
      uid: input.uid,
      now: input.now,
      offer,
      introPriceId: gate.introPriceId,
      standardPriceId: gate.standardPriceId,
      lookupPayment: (sessionId) => lookupCheckoutPayment(stripe, sessionId),
    });
    let session: { id: string; url: string | null };
    try {
      const params = buildCheckoutSessionParams({
        uid: input.uid,
        customerId: resolved.customerId,
        priceId: chosen.priceId,
        successUrl: urls.successUrl,
        cancelUrl: urls.cancelUrl,
        now: Math.floor(Date.now() / 1000) + 5,
      });
      const canCreate = await db.runTransaction(async (tx) => {
        const [billing, currentUser, deletion] = await tx.getAll(billingRef, userRef, deletionRef);
        if (billing.get('checkoutLockUntil') !== heldUntil || heldUntil <= Date.now() / 1000 ||
            purchaseEligibility(currentUser.data()) !== 'ok' || deletion.get('status') === 'in_progress') return false;
        tx.update(billingRef, { checkoutLockUntil: params.expires_at });
        return true;
      });
      if (!canCreate) throw new Error('checkout-no-longer-allowed');
      heldUntil = params.expires_at;
      // An ambiguous Stripe response must keep withdrawal blocked until this URL could no longer be used.
      creationUnconfirmed = true;
      session = await stripe.checkout.sessions.create(
        params,
        { idempotencyKey: `pro_checkout_${randomUUID()}` }
      );
      creationUnconfirmed = false;
    } catch (createErr: unknown) {
      if (chosen.held) await releaseOpenIntroHold(input.uid).catch(() => undefined);
      throw createErr;
    }
    if (!session.url) {
      if (chosen.held) await releaseOpenIntroHold(input.uid).catch(() => undefined);
      return { status: 503, error: PRIVATE_ERROR };
    }
    if (chosen.held) await attachIntroCheckoutSession(input.uid, session.id).catch(() => undefined);
    return await checkoutUrl(session.url);
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'pro-customer-conflict') {
      return { status: 409, error: PRIVATE_ERROR };
    }
    console.error('pro checkout', err instanceof Error ? err.name : 'error');
    return { status: 503, error: PRIVATE_ERROR };
  } finally {
    if (!creationUnconfirmed) await db
      .runTransaction(async (tx) => {
        const snap = await tx.get(billingRef);
        if (snap.get('checkoutLockUntil') !== heldUntil) return;
        tx.set(billingRef, { checkoutLockUntil: admin.firestore.FieldValue.delete() }, { merge: true });
      })
      .catch(() => undefined);
  }
}

async function configuredPricesAccepted(
  stripe: NonNullable<ReturnType<typeof getStripe>>,
  priceIds: { intro: string | null; standard: string },
  livemode: boolean,
): Promise<boolean> {
  const ids = [priceIds.standard, priceIds.intro].filter((id): id is string => !!id);
  for (const priceId of ids) {
    const expected = expectedProUnitAmount(priceId, priceIds);
    if (expected == null) return false;
    const price: ProPriceShape = await stripe.prices.retrieve(priceId);
    if (!acceptedProPrice(price, { livemode, unitAmount: expected })) return false;
  }
  return ids.length > 0;
}
