/**
 * Webhook の Firestore 書き込み。成功応答の前に、契約と処理済みイベントを同じトランザクションで確定する。
 */
import 'server-only';

import { randomUUID } from 'node:crypto';
import { admin, db } from '@/lib/firebase';
import { BILLING_COLLECTION, readProEntitlement, readStripeId, readUnixSeconds } from '@/lib/proBilling';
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

function changedSinceClaim(billing: FirebaseFirestore.DocumentSnapshot, claim: FirebaseFirestore.DocumentSnapshot): boolean {
  const observedAfter = claim.get('observedAfter');
  const updated = billing.updateTime;
  if (!(observedAfter instanceof admin.firestore.Timestamp)) return true;
  if (!updated) return false;
  return updated.seconds > observedAfter.seconds ||
    (updated.seconds === observedAfter.seconds && updated.nanoseconds > observedAfter.nanoseconds);
}

/** Webhookの配信ごとに1インスタンスを作り、所有者を共有しない。 */
export function createProWebhookStore(clock: () => number = Date.now): WebhookStore {
  const owner = randomUUID();
  function owns(snap: FirebaseFirestore.DocumentSnapshot) {
    const startedAt = snap.get('startedAtMs');
    return snap.get('status') === 'processing' && snap.get('owner') === owner &&
      typeof startedAt === 'number' && webhookLockAction({ status: 'processing', startedAt, now: clock() }) === 'retry';
  }

  return {
    async begin(eventId) {
      const ref = db.collection(BILLING_WEBHOOK_COLLECTION).doc(eventId);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const status = !snap.exists ? 'missing' : snap.get('status') === 'done' ? 'done' : 'processing';
        const startedAt = snap.get('startedAtMs');
        const now = clock();
        const action = webhookLockAction({ status, startedAt, now });
        if (action === 'run') {
          tx.set(ref, { status: 'processing', owner, startedAtMs: now, observedAfter: snap.readTime });
        }
        return action;
      });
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
      const subscriptionId = readStripeId(snap.get('subscriptionId'));
      return {
        lastEventCreated: typeof last === 'number' && Number.isFinite(last) ? last : null,
        storedCustomerId: readStripeId(snap.get('stripeCustomerId')),
        storedSubscriptionId: subscriptionId,
        storedPriceId: readStripeId(snap.get('priceId')),
        storedEntitlement: subscriptionId ? readProEntitlement(snap.get('entitlement'), subscriptionId) : undefined,
        lastSubscriptionId: readStripeId(snap.get('lastSubscriptionId')),
        subscriptionCreated: readUnixSeconds(snap.get('subscriptionCreated')),
      };
    },

    async commit(input) {
      return db.runTransaction(async (tx) => {
        const eventRef = db.collection(BILLING_WEBHOOK_COLLECTION).doc(input.eventId);
        const eventSnap = await tx.get(eventRef);
        if (eventSnap.get('status') === 'done') return 'stale';
        if (!owns(eventSnap)) return 'retry';
        const billingRef = db.collection(BILLING_COLLECTION).doc(input.uid);
        const customerRef = db.collection(BILLING_CUSTOMER_COLLECTION).doc(input.customerId);
        const introRef = db.collection(INTRO_BOOK_COLLECTION).doc(INTRO_BOOK_DOC);
        const billingSnap = await tx.get(billingRef);
        const customerSnap = await tx.get(customerRef);
        const introSnap = await tx.get(introRef);
        const indexed = customerSnap.exists ? readFirebaseUid(customerSnap.get('uid')) : null;
        if (!owns(eventSnap)) return 'retry';
        if (indexed && indexed !== input.uid) return 'conflict';
        const finish = () => { tx.set(eventRef, { status: 'done', uid: input.uid }); };
        const currentId = readStripeId(billingSnap.get('subscriptionId')) ?? readStripeId(billingSnap.get('lastSubscriptionId'));
        const last = billingSnap.get('lastEventCreated');
        if ((!currentId || currentId === input.subscriptionId) &&
            typeof last === 'number' && input.eventCreated < last) {
          finish();
          return 'stale';
        }
        // 同秒でも、Stripe を読む前に取得した時点より後の Firestore 更新を上書きしない。
        if (changedSinceClaim(billingSnap, eventSnap)) return 'retry';
        const storedCustomer = readStripeId(billingSnap.get('stripeCustomerId'));
        if (storedCustomer && storedCustomer !== input.customerId) return 'conflict';
        if (input.mode === 'write' && input.record?.subscriptionId !== input.subscriptionId) return 'conflict';
        if (currentId && currentId !== input.subscriptionId) {
          if (input.mode === 'clear' || input.record?.status !== 'active') {
            finish();
            return 'stale';
          }
          const currentCreated = readUnixSeconds(billingSnap.get('subscriptionCreated')) ??
            (input.legacySubscription?.id === currentId ? input.legacySubscription.created : null);
          if (currentCreated == null || input.subscriptionCreated === currentCreated) return 'retry';
          if (input.subscriptionCreated < currentCreated) {
            finish();
            return 'stale';
          }
        }
        const subscriptionOrder = { lastSubscriptionId: input.subscriptionId, subscriptionCreated: input.subscriptionCreated };
        if (input.mode === 'write' && input.record) {
          const priceId = priceForSubscriptionWrite({
            storedSubscriptionId: readStripeId(billingSnap.get('subscriptionId')),
            storedPriceId: readStripeId(billingSnap.get('priceId')),
            nextSubscriptionId: input.record.subscriptionId,
            nextPriceId: input.record.priceId,
          });
          tx.set(billingRef, {
            ...input.record,
            priceId,
            entitlement: input.record.entitlement ?? FieldValue.delete(),
            lastEventCreated: input.eventCreated,
            ...subscriptionOrder,
          }, { merge: true });
        } else {
          tx.set(
            billingRef,
            {
              stripeCustomerId: input.customerId,
              lastEventCreated: input.eventCreated,
              ...subscriptionOrder,
              subscriptionId: FieldValue.delete(),
              status: FieldValue.delete(),
              priceId: FieldValue.delete(),
              cancelAtPeriodEnd: FieldValue.delete(),
              currentPeriodStart: FieldValue.delete(),
              currentPeriodEnd: FieldValue.delete(),
              entitlement: FieldValue.delete(),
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
        finish();
        return 'applied';
      });
    },

    async markDone(eventId, uid) {
      const ref = db.collection(BILLING_WEBHOOK_COLLECTION).doc(eventId);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (snap.get('status') === 'done') return true;
        if (!owns(snap)) return false;
        if (uid && changedSinceClaim(await tx.get(db.collection(BILLING_COLLECTION).doc(uid)), snap)) return false;
        if (!owns(snap)) return false;
        tx.set(ref, { status: 'done' });
        return true;
      });
    },

    async release(eventId) {
      const ref = db.collection(BILLING_WEBHOOK_COLLECTION).doc(eventId);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (owns(snap)) tx.delete(ref);
      });
    },
  };
}
