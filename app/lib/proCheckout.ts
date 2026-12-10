/**
 * Checkout の判断。Stripe には接続しない。
 * 公開フラグが無い間は売らない。金額と Price ID はクライアントから受け取らない。
 */
import { readUserAccountKind } from '@/lib/accountKind';
import { readUserSuspended } from '@/lib/accountSuspension';
import { canPurchasePro } from '@/lib/proAccess';
import { readStripeId } from '@/lib/proBilling';
import { isTrustedOrigin } from '@/lib/spotlightModeration';
import { stripeSecretMode } from '@/lib/stripeConfig';

export const CHECKOUT_TTL_SECONDS = 30 * 60;
const CHECKOUT_LOCK_SECONDS = 60;

const BLOCKING_STATUSES = new Set(['active', 'trialing', 'past_due', 'unpaid', 'paused']);

export type CheckoutOffer = 'intro' | 'standard';

export function parseCheckoutEnabled(raw: string | undefined): boolean {
  return raw === '1';
}

const PRODUCTION_PROJECT = 'procom-fea80';
const DEVELOPMENT_PROJECT = /^procom-dev(?:-[a-z0-9][a-z0-9-]*)?$/;

export const PRO_INTRO_UNIT_AMOUNT = 680;
export const PRO_STANDARD_UNIT_AMOUNT = 980;

export type ProBillingPlace = 'emulator' | 'development' | 'production' | 'closed';

export type ProBillingEnv = {
  emulator?: string;
  development?: string;
  projectId?: string;
  secret?: string | null;
  productionBillingEnabled?: string;
  firestoreEmulatorHost?: string;
  authEmulatorHost?: string;
  storageEmulatorHost?: string;
};

function hostSet(value: string | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Emulator は demo プロジェクトとテスト鍵だけ。
 * 本番は procom-fea80 と本番鍵だけで、Emulator のホストが一つも無いときだけ開く。
 * 鍵と Price の混在、設定不足、ホストの不一致は閉じる。
 * Checkout の公開フラグはここでは見ない。
 */
export function proBillingPlace(env: ProBillingEnv): ProBillingPlace {
  const secret = typeof env.secret === 'string' ? env.secret.trim() : '';
  const mode = secret ? stripeSecretMode(secret) : 'unknown';
  const hosts = hostSet(env.firestoreEmulatorHost) || hostSet(env.authEmulatorHost) || hostSet(env.storageEmulatorHost);
  const projectId = env.projectId?.trim() ?? '';
  const demo = projectId.startsWith('demo-') && projectId !== PRODUCTION_PROJECT;
  if (env.emulator === '1') {
    if (!demo || mode !== 'test') return 'closed';
    return 'emulator';
  }
  if (env.development === '1') {
    return !hosts && DEVELOPMENT_PROJECT.test(projectId) && mode === 'test' ? 'development' : 'closed';
  }
  if (hosts || projectId !== PRODUCTION_PROJECT || mode !== 'live') return 'closed';
  return 'production';
}

export function proBillingEnvFrom(env: NodeJS.ProcessEnv): ProBillingEnv {
  return {
    emulator: env.PROCOM_EMULATOR,
    development: env.NODE_ENV === 'development' ? env.PROCOM_DEVELOPMENT : undefined,
    projectId: env.FIREBASE_PROJECT_ID,
    secret: env.STRIPE_SECRET_KEY,
    productionBillingEnabled: env.STRIPE_PRO_BILLING_ENABLED,
    firestoreEmulatorHost: env.FIRESTORE_EMULATOR_HOST,
    authEmulatorHost: env.FIREBASE_AUTH_EMULATOR_HOST,
    storageEmulatorHost: env.FIREBASE_STORAGE_EMULATOR_HOST,
  };
}

/** 本番の既存契約が未確認なら、無効設定でのデプロイは行わない。 */
export function proBillingOperationalPlace(env: ProBillingEnv): ProBillingPlace {
  const place = proBillingPlace(env);
  if (place === 'production' && env.productionBillingEnabled !== '1') return 'closed';
  return place;
}

/** 新規受付・既存契約処理が利用できる決済環境か。Checkout の公開設定は見ない。 */
export function proBillingTargetAllowed(env: ProBillingEnv): boolean {
  return proBillingOperationalPlace(env) !== 'closed';
}

/** 公開モードではゲストにも料金を案内する。Checkout API は認証済み UID のみ通す。 */
export function proCheckoutOpenForViewer(uid: string | null, env: NodeJS.ProcessEnv): boolean {
  if (
    env.STRIPE_PRO_BILLING_ENABLED !== '1' ||
    !parseCheckoutEnabled(env.STRIPE_PRO_CHECKOUT_ENABLED) ||
    !proBillingTargetAllowed(proBillingEnvFrom(env))
  ) {
    return false;
  }
  if (env.STRIPE_PRO_CHECKOUT_MODE === 'public') return true;
  return (
    env.STRIPE_PRO_CHECKOUT_MODE === 'limited' &&
    !!uid &&
    (env.STRIPE_PRO_CHECKOUT_ALLOWED_UIDS ?? '').split(',').some((allowed) => allowed.trim() === uid)
  );
}

/** PHOTO BOARD の会員フラグを適用できる環境か。課金基盤・新規受付の切り替えとは独立。 */
export function proReleaseAllowed(env: ProBillingEnv): boolean {
  if (env.development === '1' && DEVELOPMENT_PROJECT.test(env.projectId ?? '')) return true;
  return proBillingPlace(env) !== 'closed';
}

export type ProPriceShape = {
  livemode?: boolean;
  active?: boolean;
  currency?: string | null;
  type?: string | null;
  tax_behavior?: string | null;
  unit_amount?: number | null;
  recurring?: { interval?: string | null; interval_count?: number | null } | null;
};

/** Price の livemode、通貨、月額、金額が期待と一致するときだけ使う。 */
export function acceptedProPrice(price: ProPriceShape, expected: { livemode: boolean; unitAmount: number }): boolean {
  const recurring = price.recurring;
  return (
    price.livemode === expected.livemode &&
    price.active !== false &&
    price.currency === 'jpy' &&
    price.type === 'recurring' &&
    price.tax_behavior !== 'exclusive' &&
    recurring?.interval === 'month' &&
    recurring.interval_count === 1 &&
    price.unit_amount === expected.unitAmount
  );
}

/** 初期価格は680円、通常価格は980円。同じ ID や知らない ID は拒否する。 */
export function expectedProUnitAmount(
  priceId: string,
  ids: { intro: string | null; standard: string | null },
): number | null {
  if (!priceId || (ids.intro && ids.standard && ids.intro === ids.standard)) return null;
  if (ids.intro && priceId === ids.intro) return PRO_INTRO_UNIT_AMOUNT;
  if (ids.standard && priceId === ids.standard) return PRO_STANDARD_UNIT_AMOUNT;
  return null;
}

/** 未設定は通常価格。intro のときは初期枠が残っている新規だけ680円。 */
export function parseCheckoutOffer(raw: string | undefined): CheckoutOffer {
  return raw === 'intro' ? 'intro' : 'standard';
}

export function readConfiguredPriceId(raw: string | undefined): string | null {
  return readStripeId(raw?.trim());
}

export function proPriceIds(env: { intro?: string; standard?: string }): { intro: string | null; standard: string | null } {
  return {
    intro: readConfiguredPriceId(env.intro),
    standard: readConfiguredPriceId(env.standard),
  };
}

export function checkoutBodyAllowed(body: unknown): boolean {
  if (body == null) return true;
  if (typeof body !== 'object' || Array.isArray(body)) return false;
  return Object.keys(body as object).length === 0;
}

export type CheckoutGate =
  | { ok: true; offer: CheckoutOffer; introPriceId: string | null; standardPriceId: string }
  | { ok: false; reason: 'disabled' | 'rejected-body' | 'unconfigured' };

export function checkoutGate(input: {
  enabled: boolean;
  offer: CheckoutOffer;
  introPriceId: string | null;
  standardPriceId: string | null;
  body: unknown;
}): CheckoutGate {
  if (!input.enabled) return { ok: false, reason: 'disabled' };
  if (!checkoutBodyAllowed(input.body)) return { ok: false, reason: 'rejected-body' };
  if (!input.standardPriceId) return { ok: false, reason: 'unconfigured' };
  if (input.offer === 'intro' && !input.introPriceId) return { ok: false, reason: 'unconfigured' };
  return {
    ok: true,
    offer: input.offer,
    introPriceId: input.introPriceId,
    standardPriceId: input.standardPriceId,
  };
}

export type PurchaseEligibility = 'ok' | 'missing' | 'suspended' | 'deleting' | 'fan';

export function purchaseEligibility(data: unknown): PurchaseEligibility {
  if (!data || typeof data !== 'object') return 'missing';
  if ((data as { deletionPending?: unknown }).deletionPending === true) return 'deleting';
  if (readUserSuspended(data)) return 'suspended';
  if (!canPurchasePro(readUserAccountKind(data))) return 'fan';
  return 'ok';
}

export function checkoutLockDecision(lockUntil: unknown, now: number): 'busy' | 'acquire' {
  if (typeof lockUntil === 'number' && Number.isFinite(lockUntil) && lockUntil > now) return 'busy';
  return 'acquire';
}

export function checkoutLockUntil(now: number): number {
  return now + CHECKOUT_LOCK_SECONDS;
}

export type ListedSubscription = { id: string; status: string };

type CheckoutLineItems = {
  line_items?: {
    data: readonly {
      price: {
        id: string;
        currency: string;
        unit_amount: number | null;
        recurring: { interval: string; interval_count: number } | null;
      } | null;
    }[];
    has_more: boolean;
  };
};

export function checkoutUsesPrice(session: CheckoutLineItems, priceId: string): boolean {
  const lines = session.line_items;
  return !!lines && !lines.has_more && lines.data.length === 1 && lines.data[0].price?.id === priceId;
}

export function isPaidProCheckout(session: CheckoutLineItems & {
  status: string | null;
  mode: string;
  payment_status: string;
  subscription: unknown;
  client_reference_id: string | null;
  metadata: Record<string, string> | null;
}, uid: string): boolean {
  if (
    session.status !== 'complete' || session.mode !== 'subscription' || session.payment_status !== 'paid' ||
    !session.subscription || session.client_reference_id !== uid || session.metadata?.firebaseUid !== uid
  ) return false;

  const lines = session.line_items;
  if (!lines || lines.has_more || lines.data.length !== 1) return false;
  const price = lines.data[0].price;
  return !!price && price.currency === 'jpy' && price.recurring?.interval === 'month' &&
    price.recurring.interval_count === 1 &&
    (price.unit_amount === PRO_INTRO_UNIT_AMOUNT || price.unit_amount === PRO_STANDARD_UNIT_AMOUNT);
}

export type OpenCheckout = {
  url: string | null;
  expiresAt: number | null;
  status: string;
  mode: string;
  uid: string | null;
};

export type CheckoutSubscriptionPlan =
  | { action: 'already-subscribed' }
  | { action: 'reuse'; url: string }
  | { action: 'replace-incomplete'; cancelIds: string[] }
  | { action: 'create' };

export function planCheckoutSubscriptions(input: {
  subscriptions: readonly ListedSubscription[];
  openSessions: readonly OpenCheckout[];
  uid: string;
  now: number;
}): CheckoutSubscriptionPlan {
  if (input.subscriptions.some((item) => BLOCKING_STATUSES.has(item.status))) {
    return { action: 'already-subscribed' };
  }
  const incomplete = input.subscriptions.filter((item) => item.status === 'incomplete');
  const reusable = input.openSessions.find(
    (session) =>
      session.mode === 'subscription' &&
      session.status === 'open' &&
      session.uid === input.uid &&
      typeof session.url === 'string' &&
      session.url.length > 0 &&
      typeof session.expiresAt === 'number' &&
      session.expiresAt > input.now
  );
  if (reusable?.url) return { action: 'reuse', url: reusable.url };
  if (incomplete.length > 0) {
    return { action: 'replace-incomplete', cancelIds: incomplete.map((item) => item.id) };
  }
  return { action: 'create' };
}

const EMULATOR_DEV_ORIGINS = new Set(['http://127.0.0.1:3100', 'http://localhost:3100']);

/** 本番の許可リストに加え、開発中の Emulator 画面だけ 3100 番を許可する。 */
export function allowsAppOrigin(origin: string | null, dev: boolean): boolean {
  if (isTrustedOrigin(origin, dev)) return true;
  return dev && !!origin && EMULATOR_DEV_ORIGINS.has(origin);
}

export function checkoutReturnUrls(
  origin: string | null,
  dev: boolean
): { successUrl: string; cancelUrl: string } | null {
  if (!allowsAppOrigin(origin, dev)) return null;
  return { successUrl: `${origin}/pro/complete`, cancelUrl: `${origin}/pro` };
}

/** 購入ボタンの横。金額の内訳は Price が出し、ここは更新と解約だけを足す。 */
export const CHECKOUT_SUBMIT_MESSAGE =
  '表示中の金額が毎月の税込総額です。申し込み時に決済され、その後は毎月自動で更新されます。解約はアカウント設定の「PRO契約管理」から、次の更新前に期間末での解約を予約できます。利用者都合の解約では日割り返金を行いません。誤請求、二重請求、重大なサービス障害は状況に応じて返金等で対応し、法令上必要な返金は法令に従います。';

export function buildCheckoutSessionParams(input: {
  uid: string;
  customerId: string;
  priceId: string;
  successUrl: string;
  cancelUrl: string;
  now: number;
}): {
  mode: 'subscription';
  customer: string;
  client_reference_id: string;
  line_items: { price: string; quantity: 1 }[];
  success_url: string;
  cancel_url: string;
  expires_at: number;
  locale: 'ja';
  allow_promotion_codes: false;
  custom_text: { submit: { message: string } };
  metadata: { firebaseUid: string };
  subscription_data: { metadata: { firebaseUid: string } };
} {
  return {
    mode: 'subscription',
    customer: input.customerId,
    client_reference_id: input.uid,
    line_items: [{ price: input.priceId, quantity: 1 }],
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    expires_at: input.now + CHECKOUT_TTL_SECONDS,
    locale: 'ja',
    allow_promotion_codes: false,
    custom_text: { submit: { message: CHECKOUT_SUBMIT_MESSAGE } },
    metadata: { firebaseUid: input.uid },
    subscription_data: { metadata: { firebaseUid: input.uid } },
  };
}

export function resolveStripeCustomer(input: {
  storedCustomerId: string | null;
  metadataUid: string | null;
  uid: string;
  deleted: boolean;
}): { action: 'use'; customerId: string } | { action: 'create' } | { action: 'conflict' } {
  if (!input.storedCustomerId) return { action: 'create' };
  if (input.deleted || input.metadataUid !== input.uid) return { action: 'conflict' };
  return { action: 'use', customerId: input.storedCustomerId };
}
