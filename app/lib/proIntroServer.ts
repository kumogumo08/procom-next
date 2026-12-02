/**
 * 初期枠の文書。トランザクションの外では確定しない。
 */
import 'server-only';

import type Stripe from 'stripe';

import { db } from '@/lib/firebase';
import type { CheckoutOffer } from '@/lib/proCheckout';
import {
  INTRO_BOOK_COLLECTION,
  INTRO_BOOK_DOC,
  attachIntroSession,
  introBookData,
  paymentFromCheckoutSession,
  readIntroBook,
  releaseUnattachedHold,
  reserveIntroCheckout,
  type SessionPayment,
} from '@/lib/proIntro';

function introRef() {
  return db.collection(INTRO_BOOK_COLLECTION).doc(INTRO_BOOK_DOC);
}

export async function chooseIntroCheckout(input: {
  uid: string;
  now: number;
  offer: CheckoutOffer;
  introPriceId: string | null;
  standardPriceId: string;
  lookupPayment: (sessionId: string) => Promise<SessionPayment>;
}): Promise<{ priceId: string; held: boolean }> {
  const current = readIntroBook((await introRef().get()).data());
  const payments: Record<string, SessionPayment> = {};
  for (const hold of Object.values(current.holds)) {
    if (hold.sessionId && hold.expiresAt <= input.now && !payments[hold.sessionId]) {
      try {
        payments[hold.sessionId] = await input.lookupPayment(hold.sessionId);
      } catch {
        payments[hold.sessionId] = 'unknown';
      }
    }
  }
  let chosen = { priceId: input.standardPriceId, held: false };
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(introRef());
    const reserved = reserveIntroCheckout({
      book: readIntroBook(snap.data()),
      uid: input.uid,
      now: input.now,
      offer: input.offer,
      introPriceId: input.introPriceId ?? input.standardPriceId,
      standardPriceId: input.standardPriceId,
      paymentOf: (sessionId) => payments[sessionId] ?? 'unknown',
    });
    tx.set(introRef(), introBookData(reserved.book));
    chosen = { priceId: reserved.priceId, held: reserved.held };
  });
  return chosen;
}

export async function attachIntroCheckoutSession(uid: string, sessionId: string): Promise<void> {
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(introRef());
    tx.set(introRef(), introBookData(attachIntroSession(readIntroBook(snap.data()), uid, sessionId)));
  });
}

export async function releaseOpenIntroHold(uid: string): Promise<void> {
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(introRef());
    tx.set(introRef(), introBookData(releaseUnattachedHold(readIntroBook(snap.data()), uid)));
  });
}

export async function lookupCheckoutPayment(stripe: Stripe, sessionId: string): Promise<SessionPayment> {
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['subscription'] });
  return paymentFromCheckoutSession(session);
}
