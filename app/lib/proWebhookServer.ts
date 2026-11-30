/**
 * Webhook の Firestore 書き込み。成功応答の前に、契約と処理済みイベントを同じトランザクションで確定する。
 */
import 'server-only';

import { admin, db } from '@/lib/firebase';
import { isFirestoreAlreadyExists } from '@/lib/registration';
import { BILLING_COLLECTION, readStripeId } from '@/lib/proBilling';
import { INTRO_BOOK_COLLECTION, INTRO_BOOK_DOC, applyIntroEffect, introBookData, readIntroBook } from '@/lib/proIntro';
import {
  BILLING_CUSTOMER_COLLECTION,
  BILLING_WEBHOOK_COLLECTION,
  readFirebaseUid,
  priceForSubscriptionWrite,
  webhookLockAction,
  type WebhookStore,
} from '@/lib/proWebhook';

const FieldValue = admin.firestore.FieldValue;

export function createProWebhookStore(): WebhookStore {
  return {
    async begin(eventId, now) {
      const ref = db.collection(BILLING_WEBHOOK_COLLECTION).doc(eventId);
      const snap = await ref.get();
      const status = !snap.exists ? 'missing' : snap.get('status') === 'done' ? 'done' : 'processing';
      const startedAt = typeof snap.get('startedAtMs') === 'number' ? snap.get('startedAtMs') : undefined;
      const action = webhookLockAction({ status, startedAt, now });
      if (action !== 'run') return action;
      if (!snap.exists) {
        try {
          await ref.create({ status: 'processing', startedAtMs: now });
          return 'run';
        } catch (err: unknown) {
          const code = (err as { code?: unknown }).code;
          if (!isFirestoreAlreadyExists(code)) throw err;
          const again = await ref.get();
          return again.get('status') === 'done' ? 'ack' : 'retry';
        }
      }
      await ref.set({ status: 'processing', startedAtMs: now }, { merge: true });
      return 'run';
    },

    async readIndex(customerId) {
      const snap = await db.collection(BILLING_CUSTOMER_COLLECTION).doc(customerId).get();
      if (!snap.exists) return null;
      return readFirebaseUid(snap.get('uid'));
    },

    async readBilling(uid) {
      const snap = await db.collection(BILLING_COLLECTION).doc(uid).get();
      if (!snap.exists) return null;
      const last = snap.get('lastEventCreated');
      return {
        lastEventCreated: typeof last === 'number' && Number.isFinite(last) ? last : null,
        storedCustomerId: readStripeId(snap.get('stripeCustomerId')),
        storedSubscriptionId: readStripeId(snap.get('subscriptionId')),
        storedPriceId: readStripeId(snap.get('priceId')),
      };
    },

    async commit(input) {
      let outcome: 'applied' | 'stale' | 'conflict' = 'applied';
      await db.runTransaction(async (tx) => {
        const eventRef = db.collection(BILLING_WEBHOOK_COLLECTION).doc(input.eventId);
        const billingRef = db.collection(BILLING_COLLECTION).doc(input.uid);
        const customerRef = db.collection(BILLING_CUSTOMER_COLLECTION).doc(input.customerId);
        const introRef = db.collection(INTRO_BOOK_COLLECTION).doc(INTRO_BOOK_DOC);
        const billingSnap = await tx.get(billingRef);
        const customerSnap = await tx.get(customerRef);
        const introSnap = await tx.get(introRef);
        const indexed = customerSnap.exists ? readFirebaseUid(customerSnap.get('uid')) : null;
        if (indexed && indexed !== input.uid) {
          outcome = 'conflict';
          return;
        }
        const last = billingSnap.get('lastEventCreated');
        if (typeof last === 'number' && input.eventCreated < last) {
          tx.set(eventRef, { status: 'done' }, { merge: true });
          outcome = 'stale';
          return;
        }
        const storedCustomer = readStripeId(billingSnap.get('stripeCustomerId'));
        if (storedCustomer && storedCustomer !== input.customerId) {
          outcome = 'conflict';
          return;
        }
        if (input.mode === 'write' && input.record) {
          const priceId = priceForSubscriptionWrite({
            storedSubscriptionId: readStripeId(billingSnap.get('subscriptionId')),
            storedPriceId: readStripeId(billingSnap.get('priceId')),
            nextSubscriptionId: input.record.subscriptionId,
            nextPriceId: input.record.priceId,
          });
          tx.set(billingRef, { ...input.record, priceId, lastEventCreated: input.eventCreated }, { merge: true });
        } else {
          tx.set(
            billingRef,
            {
              stripeCustomerId: input.customerId,
              lastEventCreated: input.eventCreated,
              subscriptionId: FieldValue.delete(),
              status: FieldValue.delete(),
              priceId: FieldValue.delete(),
              cancelAtPeriodEnd: FieldValue.delete(),
              currentPeriodStart: FieldValue.delete(),
              currentPeriodEnd: FieldValue.delete(),
            },
            { merge: true }
          );
        }
        tx.set(customerRef, { uid: input.uid }, { merge: true });
        if (input.mode === 'write' && input.record?.status === 'active' && input.introPriceId && input.stripePriceId) {
          tx.set(
            introRef,
            introBookData(
              applyIntroEffect(readIntroBook(introSnap.data()), {
                uid: input.uid,
                action: input.stripePriceId === input.introPriceId ? 'confirm' : 'release',
                stripePriceId: input.stripePriceId,
                introPriceId: input.introPriceId,
              })
            )
          );
        }
        tx.set(eventRef, { status: 'done', uid: input.uid }, { merge: true });
        outcome = 'applied';
      });
      return outcome;
    },

    async markDone(eventId) {
      await db.collection(BILLING_WEBHOOK_COLLECTION).doc(eventId).set({ status: 'done' }, { merge: true });
    },

    async release(eventId) {
      const ref = db.collection(BILLING_WEBHOOK_COLLECTION).doc(eventId);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (snap.exists && snap.get('status') === 'processing') tx.delete(ref);
      });
    },
  };
}
