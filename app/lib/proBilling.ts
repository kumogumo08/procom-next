/**
 * PRO契約の保存形。権限判定は proAccess。
 * サーバーが Admin SDK で読む。クライアントの項目では契約を作らない。
 */

export const BILLING_COLLECTION = 'billing';

/** 2000-01-01。これより前は秒ではない。 */
const PERIOD_MIN_SECONDS = 946_684_800;
/** 2100-01-01。ミリ秒を秒と誤読しない上限。 */
const PERIOD_MAX_SECONDS = 4_102_444_800;

export const PRO_SUBSCRIPTION_STATUSES = [
  'incomplete',
  'incomplete_expired',
  'trialing',
  'active',
  'past_due',
  'canceled',
  'unpaid',
  'paused',
] as const;

export type ProSubscriptionStatus = (typeof PRO_SUBSCRIPTION_STATUSES)[number];

/**
 * billing/{uid} の中身。金額は持たない。加入時の Price ID を維持する。
 * 期間は Unix 秒。古い Subscription の current_period_* も、
 * Basil 以降の items.data[0] も、保存前にこの形へ揃える。
 */
export type ProBillingRecord = {
  stripeCustomerId: string;
  subscriptionId: string;
  status: ProSubscriptionStatus;
  priceId: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodStart: number;
  currentPeriodEnd: number;
  entitlement?: ProEntitlement;
};

export type ProEntitlement = {
  subscriptionId: string;
  priceId: string;
  initialPaidInvoiceId: string;
};

const STATUS_SET = new Set<string>(PRO_SUBSCRIPTION_STATUSES);

export function readStripeId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 255) return null;
  if (!/^[A-Za-z0-9_]+$/.test(trimmed)) return null;
  return trimmed;
}

export function readProEntitlement(value: unknown, subscriptionId: string): ProEntitlement | undefined {
  if (!value || typeof value !== 'object') return;
  const proof = value as Partial<ProEntitlement>;
  const priceId = readStripeId(proof.priceId);
  const initialPaidInvoiceId = readStripeId(proof.initialPaidInvoiceId);
  if (proof.subscriptionId !== subscriptionId || !priceId?.startsWith('price_') ||
      !initialPaidInvoiceId?.startsWith('in_')) return;
  return { subscriptionId, priceId, initialPaidInvoiceId };
}

/** Checkoutの現行価格と、管理者が指定した既存契約用の価格だけを許可する。 */
export function proEntitlementPriceIds(env: NodeJS.ProcessEnv): ReadonlySet<string> {
  const prices = [
    env.STRIPE_PRICE_PRO_STANDARD,
    env.STRIPE_PRICE_PRO_INTRO,
    ...(env.STRIPE_PRICE_PRO_LEGACY_IDS ?? '').split(','),
  ];
  return new Set(prices.map(readStripeId).filter((id): id is string => !!id?.startsWith('price_')));
}

function readStatus(value: unknown): ProSubscriptionStatus | null {
  if (typeof value !== 'string' || !STATUS_SET.has(value)) return null;
  return value as ProSubscriptionStatus;
}

/** Unix 秒。ミリ秒と Firestore Timestamp は秒へ揃える。範囲外は捨てる。 */
export function readUnixSeconds(value: unknown): number | null {
  let seconds: number | null = null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    seconds = value > 10_000_000_000 ? Math.floor(value / 1000) : Math.floor(value);
  } else if (value && typeof value === 'object') {
    const record = value as { seconds?: unknown; toMillis?: unknown };
    if (typeof record.toMillis === 'function') {
      const millis = (record.toMillis as () => unknown)();
      if (typeof millis === 'number' && Number.isFinite(millis)) seconds = Math.floor(millis / 1000);
    } else if (typeof record.seconds === 'number' && Number.isFinite(record.seconds)) {
      seconds = Math.floor(record.seconds);
    }
  }
  if (seconds == null || seconds < PERIOD_MIN_SECONDS || seconds > PERIOD_MAX_SECONDS) return null;
  return seconds;
}

/**
 * Stripe Subscription の期間。権限は判定しない。
 * 古い API は直下、Basil 以降は items.data[0]。両方あり値が違えば早い方を使う。
 */
export function readStripeSubscriptionPeriod(subscription: unknown): { start: number | null; end: number | null } | null {
  if (!subscription || typeof subscription !== 'object' || Array.isArray(subscription)) return null;
  const record = subscription as Record<string, unknown>;
  const item = firstSubscriptionItem(record.items);
  const start = earlierUnix(readUnixSeconds(record.current_period_start), item ? readUnixSeconds(item.current_period_start) : null);
  const end = earlierUnix(readUnixSeconds(record.current_period_end), item ? readUnixSeconds(item.current_period_end) : null);
  if (start == null && end == null) return null;
  return { start, end };
}

function firstSubscriptionItem(items: unknown): Record<string, unknown> | null {
  if (!items || typeof items !== 'object' || Array.isArray(items)) return null;
  const data = (items as { data?: unknown }).data;
  if (!Array.isArray(data) || data.length === 0) return null;
  const first = data[0];
  if (!first || typeof first !== 'object' || Array.isArray(first)) return null;
  return first as Record<string, unknown>;
}

function earlierUnix(left: number | null, right: number | null): number | null {
  if (left == null) return right;
  if (right == null) return left;
  return Math.min(left, right);
}

/** 形が揃わない文書は契約なし。isPro などの別項目は見ない。 */
export function readProBilling(data: unknown): ProBillingRecord | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  const stripeCustomerId = readStripeId(record.stripeCustomerId);
  const subscriptionId = readStripeId(record.subscriptionId);
  const priceId = readStripeId(record.priceId);
  const status = readStatus(record.status);
  if (!stripeCustomerId || !subscriptionId || !priceId || !status) return null;
  if (typeof record.cancelAtPeriodEnd !== 'boolean') return null;
  const currentPeriodStart = readUnixSeconds(record.currentPeriodStart);
  const currentPeriodEnd = readUnixSeconds(record.currentPeriodEnd);
  if (currentPeriodStart == null || currentPeriodEnd == null) return null;
  if (currentPeriodEnd < currentPeriodStart) return null;
  const entitlement = readProEntitlement(record.entitlement, subscriptionId);
  return {
    stripeCustomerId,
    subscriptionId,
    status,
    priceId,
    cancelAtPeriodEnd: record.cancelAtPeriodEnd,
    currentPeriodStart,
    currentPeriodEnd,
    ...(entitlement ? { entitlement } : {}),
  };
}
