/**
 * 画面用の料金と契約を読む。文書は作らないし、更新しない。
 * 金額は Stripe の Price から取る。クライアントの指定は見ない。
 */
import 'server-only';

import { db } from '@/lib/firebase-admin';
import { readProBillingRecord } from '@/lib/proBillingServer';
import type { ProSubscriptionStatus } from '@/lib/proBilling';
import {
  acceptedProPrice,
  expectedProUnitAmount,
  parseCheckoutEnabled,
  parseCheckoutOffer,
  proBillingEnvFrom,
  proBillingOperationalPlace,
  proBillingTargetAllowed,
  proPriceIds,
} from '@/lib/proCheckout';
import { INTRO_BOOK_COLLECTION, INTRO_BOOK_DOC, INTRO_SLOT_LIMIT, introUsedCount, readIntroBook } from '@/lib/proIntro';
import {
  emptyProContract,
  publicProOffer,
  type ProContractLoad,
  type ProContractView,
  type PublicProOffer,
} from '@/lib/proOffer';
import { getStripe } from '@/lib/stripeClient';

const CURRENT_STATUSES = new Set<ProSubscriptionStatus>(['active', 'past_due', 'trialing', 'unpaid', 'paused']);

const amountCache = new Map<string, number | null>();

async function readYenAmount(priceId: string): Promise<number | null> {
  if (amountCache.has(priceId)) return amountCache.get(priceId) ?? null;
  const place = proBillingOperationalPlace(proBillingEnvFrom(process.env));
  const ids = proPriceIds({
    intro: process.env.STRIPE_PRICE_PRO_INTRO,
    standard: process.env.STRIPE_PRICE_PRO_STANDARD,
  });
  const expected = expectedProUnitAmount(priceId, ids);
  const stripe = getStripe();
  if (place === 'closed' || expected == null || !stripe) {
    amountCache.set(priceId, null);
    return null;
  }
  try {
    const price = await stripe.prices.retrieve(priceId);
    const amount = acceptedProPrice(price, { livemode: place === 'production', unitAmount: expected }) ? expected : null;
    amountCache.set(priceId, amount);
    return amount;
  } catch {
    amountCache.set(priceId, null);
    return null;
  }
}

async function readIntroUsed(): Promise<number | null> {
  try {
    const snap = await db.collection(INTRO_BOOK_COLLECTION).doc(INTRO_BOOK_DOC).get();
    return introUsedCount(readIntroBook(snap.exists ? snap.data() : null));
  } catch {
    return null;
  }
}

export async function loadProOffer(): Promise<PublicProOffer> {
  const ids = proPriceIds({
    intro: process.env.STRIPE_PRICE_PRO_INTRO,
    standard: process.env.STRIPE_PRICE_PRO_STANDARD,
  });
  const checkoutOpen =
    parseCheckoutEnabled(process.env.STRIPE_PRO_CHECKOUT_ENABLED) &&
    proBillingTargetAllowed(proBillingEnvFrom(process.env));
  const [introAmount, standardAmount, introUsed] = await Promise.all([
    checkoutOpen && ids.intro ? readYenAmount(ids.intro) : Promise.resolve(null),
    checkoutOpen && ids.standard ? readYenAmount(ids.standard) : Promise.resolve(null),
    checkoutOpen ? readIntroUsed() : Promise.resolve(null),
  ]);
  return publicProOffer({
    checkoutOpen,
    offer: parseCheckoutOffer(process.env.STRIPE_PRO_OFFER),
    introAmount,
    standardAmount,
    slotsKnown: introUsed != null,
    introUsed: introUsed ?? 0,
    introLimit: INTRO_SLOT_LIMIT,
  });
}

export async function loadProContract(uid: string): Promise<ProContractLoad> {
  try {
    const billing = await readProBillingRecord(uid);
    if (!billing) return { ok: true, contract: emptyProContract() };
    if (billing.status === 'incomplete') {
      const pending: ProContractView = {
        state: 'pending',
        amount: null,
        cancelAtPeriodEnd: false,
        periodEnd: billing.currentPeriodEnd,
        attention: null,
      };
      return { ok: true, contract: pending };
    }
    if (!CURRENT_STATUSES.has(billing.status)) return { ok: true, contract: emptyProContract() };
    const amount = await readYenAmount(billing.priceId);
    return {
      ok: true,
      contract: {
        state: 'current',
        amount,
        cancelAtPeriodEnd: billing.cancelAtPeriodEnd === true,
        periodEnd: billing.currentPeriodEnd,
        attention: billing.status === 'past_due' ? 'payment' : null,
      },
    };
  } catch {
    return { ok: false };
  }
}
