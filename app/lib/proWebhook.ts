/**
 * Webhook の判断。署名検証のあと、契約の最新状態だけを billing/{uid} に書く。
 * 古いイベントは捨てる。書き込み前に成功扱いにしない。
 */
import {
  PRO_SUBSCRIPTION_STATUSES,
  readProBilling,
  readProEntitlement,
  readStripeId,
  readStripeSubscriptionPeriod,
  readUnixSeconds,
  type ProBillingRecord,
  type ProEntitlement,
  type ProSubscriptionStatus,
} from '@/lib/proBilling';

export const BILLING_WEBHOOK_COLLECTION = 'billingWebhookEvents';
export const BILLING_CUSTOMER_COLLECTION = 'billingCustomer';
const LOCK_STALE_MS = 120_000;
const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function readFirebaseUid(value: unknown): string | null {
  if (typeof value !== 'string' || !UID_PATTERN.test(value)) return null;
  return value;
}

export function readMetadataUid(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  return readFirebaseUid((metadata as { firebaseUid?: unknown }).firebaseUid);
}

export function agreeUid(values: readonly (string | null)[]): string | null | 'conflict' {
  const present = values.filter((value): value is string => typeof value === 'string' && value.length > 0);
  if (present.length === 0) return null;
  if (present.some((value) => value !== present[0])) return 'conflict';
  return present[0];
}

export type WebhookLock = 'run' | 'ack' | 'retry';

export function webhookLockAction(input: {
  status: 'missing' | 'processing' | 'done';
  startedAt?: number;
  now: number;
}): WebhookLock {
  if (input.status === 'missing') return 'run';
  if (input.status === 'done') return 'ack';
  if (typeof input.startedAt === 'number' && input.now - input.startedAt >= LOCK_STALE_MS) return 'run';
  return 'retry';
}

export type SignedStripeEvent = {
  id: string;
  type: string;
  created: number;
  data: { object: Record<string, unknown> };
};

export function readSignedEvent(value: unknown): SignedStripeEvent | null {
  if (!value || typeof value !== 'object') return null;
  const event = value as { id?: unknown; type?: unknown; created?: unknown; data?: unknown };
  const id = readStripeId(event.id);
  const created = readUnixSeconds(event.created);
  if (!id || typeof event.type !== 'string' || created == null) return null;
  if (!event.data || typeof event.data !== 'object') return null;
  const object = (event.data as { object?: unknown }).object;
  if (!object || typeof object !== 'object' || Array.isArray(object)) return null;
  return { id, type: event.type, created, data: { object: object as Record<string, unknown> } };
}

function readCustomerId(value: unknown): string | null {
  if (typeof value === 'string') return readStripeId(value);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return readStripeId((value as { id?: unknown }).id);
}

function singleItem(subscription: Record<string, unknown>): Record<string, unknown> | null {
  const items = subscription.items;
  if (!items || typeof items !== 'object' || Array.isArray(items)) return null;
  const data = (items as { data?: unknown }).data;
  if (!Array.isArray(data) || data.length !== 1) return null;
  const item = data[0];
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  return item as Record<string, unknown>;
}

function readItemPriceId(item: Record<string, unknown>): string | null {
  const price = item.price;
  if (typeof price === 'string') return readStripeId(price);
  if (!price || typeof price !== 'object' || Array.isArray(price)) return null;
  return readStripeId((price as { id?: unknown }).id);
}

/**
 * 期間末の解約予約。従来の真偽値に加え、Portal が終了日だけを入れる形も予約にする。
 * 終了日が今回の期間より先なら、今回は更新されるので予約にしない。
 */
export function scheduledPeriodEndCancel(input: {
  cancelAtPeriodEnd: unknown;
  cancelAt: unknown;
  periodEnd: number;
}): boolean | null {
  if (typeof input.cancelAtPeriodEnd !== 'boolean') return null;
  if (input.cancelAtPeriodEnd) return true;
  if (input.cancelAt == null) return false;
  const cancelAt = readUnixSeconds(input.cancelAt);
  if (cancelAt == null) return false;
  return cancelAt <= input.periodEnd;
}

/** 期間が欠ける、項目が複数、価格が読めない契約は保存しない。 */
export function normalizeStripeSubscription(subscription: unknown): ProBillingRecord | null {
  if (!subscription || typeof subscription !== 'object' || Array.isArray(subscription)) return null;
  const record = subscription as Record<string, unknown>;
  const item = singleItem(record);
  if (!item) return null;
  const period = readStripeSubscriptionPeriod(subscription);
  if (!period?.start || !period.end) return null;
  const cancelAtPeriodEnd = scheduledPeriodEndCancel({
    cancelAtPeriodEnd: record.cancel_at_period_end,
    cancelAt: record.cancel_at,
    periodEnd: period.end,
  });
  if (cancelAtPeriodEnd == null) return null;
  return readProBilling({
    stripeCustomerId: readCustomerId(record.customer),
    subscriptionId: record.id,
    status: record.status,
    priceId: readItemPriceId(item),
    cancelAtPeriodEnd,
    currentPeriodStart: period.start,
    currentPeriodEnd: period.end,
  });
}

export type SubscriptionRef = {
  subscriptionId: string;
  metadataUid: string | null;
  referenceUid: string | null;
};

const HANDLED = new Set([
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'checkout.session.completed',
  'invoice.paid',
  'invoice.payment_failed',
]);

export function subscriptionRefFromEvent(event: SignedStripeEvent): SubscriptionRef | { ignore: true } | null {
  if (!HANDLED.has(event.type)) return { ignore: true };
  const object = event.data.object;
  if (event.type.startsWith('customer.subscription.')) {
    const subscriptionId = readStripeId(object.id);
    if (!subscriptionId) return null;
    return {
      subscriptionId,
      metadataUid: readMetadataUid(object.metadata),
      referenceUid: null,
    };
  }
  if (event.type === 'checkout.session.completed') {
    if (object.mode !== 'subscription') return { ignore: true };
    const subscriptionId = readCustomerId(object.subscription);
    if (!subscriptionId) return null;
    return {
      subscriptionId,
      metadataUid: readMetadataUid(object.metadata),
      referenceUid: readFirebaseUid(object.client_reference_id),
    };
  }
  const direct = readStripeId(object.subscription);
  const parent = object.parent;
  let nested: string | null = null;
  if (parent && typeof parent === 'object' && !Array.isArray(parent)) {
    const details = (parent as { subscription_details?: unknown }).subscription_details;
    if (details && typeof details === 'object' && !Array.isArray(details)) {
      nested = readCustomerId((details as { subscription?: unknown }).subscription);
    }
  }
  const subscriptionId = direct ?? nested;
  if (!subscriptionId) return { ignore: true };
  const details =
    parent && typeof parent === 'object' && !Array.isArray(parent)
      ? (parent as { subscription_details?: unknown }).subscription_details
      : null;
  const snapshotUid =
    details && typeof details === 'object' && !Array.isArray(details)
      ? readMetadataUid((details as { metadata?: unknown }).metadata)
      : null;
  return { subscriptionId, metadataUid: snapshotUid, referenceUid: null };
}

const GRANTING = new Set<ProSubscriptionStatus>(['active', 'past_due']);
const KNOWN_STATUSES = new Set<string>(PRO_SUBSCRIPTION_STATUSES);

function isKnownStatus(status: unknown): status is ProSubscriptionStatus {
  return typeof status === 'string' && KNOWN_STATUSES.has(status);
}

export type SyncDecision =
  | { action: 'ignore' }
  | { action: 'retry' }
  | { action: 'unlink' }
  | { action: 'write'; uid: string; record: ProBillingRecord; stripePriceId: string }
  | { action: 'clear'; uid: string; customerId: string };

export function decideSubscriptionSync(input: {
  eventCreated: number;
  lastEventCreated: number | null;
  subscription: unknown;
  metadataUid: string | null;
  retrievedUid: string | null;
  referenceUid: string | null;
  indexUid: string | null;
  storedCustomerId: string | null;
  storedSubscriptionId: string | null;
  storedPriceId: string | null;
}): SyncDecision {
  const incomingId = readStripeId((input.subscription as { id?: unknown } | null)?.id);
  if ((!input.storedSubscriptionId || input.storedSubscriptionId === incomingId) &&
      input.lastEventCreated != null && input.eventCreated < input.lastEventCreated) return { action: 'ignore' };
  const uid = agreeUid([input.metadataUid, input.retrievedUid, input.referenceUid, input.indexUid]);
  if (uid === 'conflict' || uid == null) return { action: 'unlink' };
  if (!input.subscription || typeof input.subscription !== 'object' || Array.isArray(input.subscription)) {
    return { action: 'retry' };
  }
  const customerId = readCustomerId((input.subscription as { customer?: unknown }).customer);
  if (!customerId) return { action: 'retry' };
  if (input.storedCustomerId && input.storedCustomerId !== customerId) return { action: 'unlink' };
  const normalized = normalizeStripeSubscription(input.subscription);
  const status = (input.subscription as { status?: unknown }).status;
  if (!normalized) {
    if (!isKnownStatus(status) || GRANTING.has(status)) return { action: 'retry' };
    if (input.storedSubscriptionId && incomingId && input.storedSubscriptionId !== incomingId) return { action: 'ignore' };
    return { action: 'clear', uid, customerId };
  }
  if (normalized.stripeCustomerId !== customerId) return { action: 'unlink' };
  if (input.storedSubscriptionId && input.storedSubscriptionId !== normalized.subscriptionId && normalized.status !== 'active') {
    return { action: 'ignore' };
  }
  const priceId = priceForSubscriptionWrite({
    storedSubscriptionId: input.storedSubscriptionId,
    storedPriceId: input.storedPriceId,
    nextSubscriptionId: normalized.subscriptionId,
    nextPriceId: normalized.priceId,
  });
  return {
    action: 'write',
    uid,
    record: { ...normalized, priceId },
    stripePriceId: normalized.priceId,
  };
}

/** 同じ契約は加入時の価格を維持する。終了後の別契約は、その契約の Price ID を使う。 */
export function priceForSubscriptionWrite(input: {
  storedSubscriptionId: string | null;
  storedPriceId: string | null;
  nextSubscriptionId: string;
  nextPriceId: string;
}): string {
  if (input.storedSubscriptionId && input.storedSubscriptionId === input.nextSubscriptionId && input.storedPriceId) {
    return input.storedPriceId;
  }
  return input.nextPriceId;
}

export async function resolveProEntitlement(input: {
  record: ProBillingRecord;
  currentPriceId: string;
  approvedPriceIds: ReadonlySet<string>;
  previousProof?: ProEntitlement;
  findInitialPaidInvoice(subscriptionId: string, customerId: string): Promise<string | null>;
}): Promise<ProEntitlement | undefined> {
  const { record, currentPriceId } = input;
  if (!input.approvedPriceIds.has(currentPriceId)) return;
  const previous = readProEntitlement(input.previousProof, record.subscriptionId);
  if (previous) return { ...previous, priceId: currentPriceId };
  if (!GRANTING.has(record.status)) return;
  const invoiceId = await input.findInitialPaidInvoice(record.subscriptionId, record.stripeCustomerId);
  return readProEntitlement({
    subscriptionId: record.subscriptionId, priceId: currentPriceId, initialPaidInvoiceId: invoiceId,
  }, record.subscriptionId);
}

export type WebhookStore = {
  begin(eventId: string, now: number): Promise<WebhookLock>;
  readIndex(customerId: string): Promise<string | null>;
  readBilling(uid: string): Promise<{
    lastEventCreated: number | null;
    storedCustomerId: string | null;
    storedSubscriptionId: string | null;
    storedPriceId: string | null;
    storedEntitlement?: ProEntitlement;
    lastSubscriptionId?: string | null;
    subscriptionCreated?: number | null;
  } | null>;
  commit(input: {
    eventId: string;
    eventCreated: number;
    subscriptionId: string;
    subscriptionCreated: number;
    legacySubscription?: { id: string; created: number };
    mode: 'write' | 'clear';
    uid: string;
    customerId: string;
    record: ProBillingRecord | null;
    stripePriceId?: string | null;
    introPriceId?: string | null;
  }): Promise<'applied' | 'stale' | 'conflict' | 'retry'>;
  markDone(eventId: string, uid?: string | null): Promise<boolean>;
  release(eventId: string): Promise<void>;
};

export type WebhookStripe = {
  constructEvent(rawBody: string, signature: string, secret: string): unknown;
  retrieveSubscription(subscriptionId: string): Promise<unknown>;
  findInitialPaidInvoice(subscriptionId: string, customerId: string): Promise<string | null>;
};

export async function handleProWebhook(input: {
  rawBody: string;
  signature: string | null;
  webhookSecret: string | null;
  now: number;
  introPriceId?: string | null;
  approvedPriceIds: ReadonlySet<string>;
  stripe: WebhookStripe | null;
  store: WebhookStore;
}): Promise<{ status: 200 | 400 | 500 | 503 }> {
  const { stripe } = input;
  if (!input.webhookSecret || !stripe) return { status: 503 };
  if (!input.signature) return { status: 400 };
  let constructed: unknown;
  try {
    constructed = stripe.constructEvent(input.rawBody, input.signature, input.webhookSecret);
  } catch {
    return { status: 400 };
  }
  const event = readSignedEvent(constructed);
  if (!event) return { status: 400 };

  let lock: WebhookLock;
  try {
    lock = await input.store.begin(event.id, input.now);
  } catch {
    return { status: 500 };
  }
  if (lock === 'ack') return { status: 200 };
  if (lock === 'retry') return { status: 500 };

  try {
    const ref = subscriptionRefFromEvent(event);
    if (ref && 'ignore' in ref) {
      return { status: (await input.store.markDone(event.id)) ? 200 : 500 };
    }
    if (!ref) {
      await input.store.release(event.id);
      return { status: 500 };
    }
    const subscription = await stripe.retrieveSubscription(ref.subscriptionId);
    const stripeSubscription = subscription as { id?: unknown; created?: unknown } | null;
    const subscriptionCreated = readUnixSeconds(stripeSubscription?.created);
    if (stripeSubscription?.id !== ref.subscriptionId || subscriptionCreated == null) {
      await input.store.release(event.id);
      return { status: 500 };
    }
    const retrievedUid =
      subscription && typeof subscription === 'object'
        ? readMetadataUid((subscription as { metadata?: unknown }).metadata)
        : null;
    const customerId =
      subscription && typeof subscription === 'object'
        ? readCustomerId((subscription as { customer?: unknown }).customer)
        : null;
    if (!customerId) {
      await input.store.release(event.id);
      return { status: 500 };
    }
    const indexUid = await input.store.readIndex(customerId);
    const agreed = agreeUid([ref.metadataUid, retrievedUid, ref.referenceUid, indexUid]);
    const billing = agreed !== 'conflict' && agreed ? await input.store.readBilling(agreed) : null;
    const decision = decideSubscriptionSync({
      eventCreated: event.created,
      lastEventCreated: billing?.lastEventCreated ?? null,
      subscription,
      metadataUid: ref.metadataUid,
      retrievedUid,
      referenceUid: ref.referenceUid,
      indexUid,
      storedCustomerId: billing?.storedCustomerId ?? null,
      storedSubscriptionId: billing?.storedSubscriptionId ?? billing?.lastSubscriptionId ?? null,
      storedPriceId: billing?.storedPriceId ?? null,
    });
    if (decision.action === 'ignore') {
      if (await input.store.markDone(event.id, agreed === 'conflict' ? null : agreed)) return { status: 200 };
      await input.store.release(event.id);
      return { status: 500 };
    }
    if (decision.action === 'retry') {
      await input.store.release(event.id);
      return { status: 500 };
    }
    if (decision.action === 'unlink') {
      await input.store.release(event.id);
      return { status: 400 };
    }
    let legacySubscription: { id: string; created: number } | undefined;
    const previousId = billing?.storedSubscriptionId ?? billing?.lastSubscriptionId;
    if (decision.action === 'write' && previousId && previousId !== ref.subscriptionId &&
        billing?.subscriptionCreated == null) {
      // 旧文書に作成時刻が無いときだけ、切替前の契約をStripeで確認する。
      const previous = await stripe.retrieveSubscription(previousId) as { id?: unknown; created?: unknown; customer?: unknown } | null;
      const created = readUnixSeconds(previous?.created);
      if (previous?.id !== previousId || readCustomerId(previous?.customer) !== customerId || created == null) {
        await input.store.release(event.id);
        return { status: 500 };
      }
      legacySubscription = { id: previousId, created };
    }
    const entitlement = decision.action === 'write' ? await resolveProEntitlement({
      record: decision.record,
      currentPriceId: decision.stripePriceId,
      approvedPriceIds: input.approvedPriceIds,
      previousProof: billing?.storedEntitlement,
      findInitialPaidInvoice: (subscriptionId, customerId) => stripe.findInitialPaidInvoice(subscriptionId, customerId),
    }) : undefined;
    const outcome = await input.store.commit({
      eventId: event.id,
      eventCreated: event.created,
      subscriptionId: ref.subscriptionId,
      subscriptionCreated,
      legacySubscription,
      mode: decision.action === 'write' ? 'write' : 'clear',
      uid: decision.uid,
      customerId: decision.action === 'write' ? decision.record.stripeCustomerId : decision.customerId,
      record: decision.action === 'write' ? { ...decision.record, entitlement } : null,
      stripePriceId: decision.action === 'write' ? decision.stripePriceId : null,
      introPriceId: input.introPriceId ?? null,
    });
    if (outcome === 'conflict') {
      await input.store.release(event.id);
      return { status: 400 };
    }
    if (outcome === 'retry') {
      await input.store.release(event.id);
      return { status: 500 };
    }
    return { status: 200 };
  } catch {
    try {
      await input.store.release(event.id);
    } catch {
      return { status: 500 };
    }
    return { status: 500 };
  }
}
