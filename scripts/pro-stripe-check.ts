/**
 * Stripe 決済基盤の判断。通信も Firestore も使わない。
 * 実行: npx tsx scripts/pro-stripe-check.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import Stripe from 'stripe';

import { paidBlockAccess } from '@/lib/proAccess';
import type { ProBillingRecord } from '@/lib/proBilling';
import {
  acceptedProPrice,
  allowsAppOrigin,
  buildCheckoutSessionParams,
  checkoutGate,
  checkoutLockDecision,
  checkoutReturnUrls,
  checkoutUsesPrice,
  CHECKOUT_TTL_SECONDS,
  expectedProUnitAmount,
  isPaidProCheckout,
  parseCheckoutEnabled,
  parseCheckoutOffer,
  proBillingPlace,
  proBillingOperationalPlace,
  proBillingEnvFrom,
  proBillingTargetAllowed,
  proCheckoutOpenForViewer,
  proReleaseAllowed,
  planCheckoutSubscriptions,
  proPriceIds,
  PRO_INTRO_UNIT_AMOUNT,
  PRO_STANDARD_UNIT_AMOUNT,
  purchaseEligibility,
  resolveStripeCustomer,
  type ProPriceShape,
} from '@/lib/proCheckout';
import { portalBodyAllowed, portalConfigurationPlan, portalConfigurationUsable, portalFeatureParams, portalReturnUrl } from '@/lib/proPortal';
import { readStripeSecret, stripeClientForKey, stripeSecretMode } from '@/lib/stripeConfig';
import {
  decideSubscriptionSync,
  handleProWebhook,
  normalizeStripeSubscription,
  webhookLockAction,
  type WebhookStore,
} from '@/lib/proWebhook';
import { stopWithdrawalBilling, WithdrawalBillingError, type WithdrawalStripe } from '@/lib/proWithdrawal';
import { findInitialPaidInvoice, type StripePaymentEvidence } from '@/lib/proPaymentProof';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

const start = 1_767_225_600;
const end = 1_769_904_000;
const mid = start + 86_400;
const uid = 'user_1';
const approvedPriceIds = new Set(['price_intro', 'price_standard']);
const paidProof = { subscriptionId: 'sub_test', priceId: 'price_intro', initialPaidInvoiceId: 'in_first_paid' };

function subscription(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sub_test',
    created: start,
    customer: 'cus_test',
    status: 'active',
    cancel_at_period_end: false,
    metadata: { firebaseUid: uid },
    items: {
      data: [
        {
          current_period_start: start,
          current_period_end: end,
          price: { id: 'price_intro' },
        },
      ],
    },
    ...overrides,
  };
}

assert(readStripeSecret(undefined) === null, '秘密鍵が無い');
assert(readStripeSecret('  ') === null, '空白の秘密鍵は無い');
assert(stripeSecretMode('sk_test_example') === 'test', 'テスト鍵を判別する');
assert(stripeSecretMode('sk_live_example') === 'live', '本番鍵を判別する');
assert(stripeClientForKey(null, () => {
  throw new Error('called');
}) === null, '鍵が無いときクライアントを作らない');
assert(stripeClientForKey('sk_live_example', () => {
  throw new Error('called');
}) === null, 'テスト指定では本番鍵を使わない');
assert(stripeClientForKey('sk_test_example', () => {
  throw new Error('called');
}, 'live') === null, '本番指定ではテスト鍵を使わない');
assert(stripeClientForKey('sk_live_example', () => 'live', 'live') === 'live', '本番指定では本番鍵でクライアントを作る');
assert(stripeClientForKey('sk_test_example', () => 'client') === 'client', 'テスト鍵ではクライアントを作る');
assert(parseCheckoutEnabled(undefined) === false, 'Checkout は未設定では非公開');
assert(proBillingTargetAllowed({ emulator: undefined, projectId: 'procom-fea80' }) === false, '本番鍵が無い本番は閉じる');
const productionEnv = proBillingEnvFrom({
  NODE_ENV: 'production',
  FIREBASE_PROJECT_ID: 'procom-fea80',
  STRIPE_SECRET_KEY: 'sk_live_example',
});
assert(proBillingOperationalPlace(productionEnv) === 'closed', '本番鍵があっても課金基盤は既定で停止');
const checkoutEnv: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  FIREBASE_PROJECT_ID: 'procom-fea80',
  STRIPE_SECRET_KEY: 'sk_live_example',
  STRIPE_PRO_BILLING_ENABLED: '1',
  STRIPE_PRO_CHECKOUT_ENABLED: '1',
};
const limitedCheckout = {
  ...checkoutEnv,
  STRIPE_PRO_CHECKOUT_MODE: 'limited',
  STRIPE_PRO_CHECKOUT_ALLOWED_UIDS: ' pilot-1, ,pilot-2 ',
};
assert(proCheckoutOpenForViewer('pilot-1', limitedCheckout), '限定は許可UIDを通す');
assert(proCheckoutOpenForViewer('pilot-2', limitedCheckout), '限定はカンマ区切りの複数UIDを通す');
assert(!proCheckoutOpenForViewer('pilot', limitedCheckout), '限定は部分一致を拒否する');
assert(!proCheckoutOpenForViewer('other', limitedCheckout), '限定は対象外UIDを拒否する');
assert(!proCheckoutOpenForViewer(null, limitedCheckout), '限定は未ログインに案内しない');
assert(!proCheckoutOpenForViewer('pilot-1', { ...limitedCheckout, STRIPE_PRO_CHECKOUT_ALLOWED_UIDS: undefined }), '限定はUIDリスト未設定で閉じる');
assert(!proCheckoutOpenForViewer('pilot-1', { ...limitedCheckout, STRIPE_PRO_CHECKOUT_ALLOWED_UIDS: ' , ' }), '限定はUIDリストが空なら閉じる');
assert(!proCheckoutOpenForViewer('pilot-1', checkoutEnv), 'モード未設定は閉じる');
assert(!proCheckoutOpenForViewer('pilot-1', { ...limitedCheckout, STRIPE_PRO_CHECKOUT_MODE: 'invalid' }), '不正なモードは閉じる');
const publicCheckout = { ...checkoutEnv, STRIPE_PRO_CHECKOUT_MODE: 'public' };
assert(proCheckoutOpenForViewer('other', publicCheckout), '公開ではUIDリストは不要');
assert(proCheckoutOpenForViewer(null, publicCheckout), '公開では未ログインにも料金を案内する');
for (const env of [limitedCheckout, publicCheckout]) {
  assert(!proCheckoutOpenForViewer('pilot-1', { ...env, STRIPE_PRO_BILLING_ENABLED: '0' }), '課金基盤OFFは受付停止');
  assert(!proCheckoutOpenForViewer('pilot-1', { ...env, STRIPE_PRO_CHECKOUT_ENABLED: '0' }), 'Checkout OFFは受付停止');
}
const emulatorCheckout = {
  ...limitedCheckout,
  PROCOM_EMULATOR: '1',
  FIREBASE_PROJECT_ID: 'demo-procom-local',
  STRIPE_SECRET_KEY: 'sk_test_example',
};
assert(proCheckoutOpenForViewer('pilot-1', emulatorCheckout), 'Emulatorでも有効な限定Checkoutを通す');
assert(!proCheckoutOpenForViewer('pilot-1', { ...emulatorCheckout, STRIPE_PRO_BILLING_ENABLED: '0' }), 'Emulatorでも課金基盤OFFは受付停止');
assert(!proBillingTargetAllowed({ ...productionEnv, productionBillingEnabled: 'true' }), '課金基盤の有効値は厳密に1');
assert(proReleaseAllowed(productionEnv), '有効な本番環境では課金基盤の停止中もPHOTO BOARDの会員フラグを適用できる');
assert(!proReleaseAllowed({ ...productionEnv, secret: 'sk_test_example' }), '本番とテスト鍵の混在ではPHOTO BOARDの会員利用を拒否');
assert(proReleaseAllowed({ emulator: '1', projectId: 'demo-procom-local', secret: 'sk_test_example' }), 'Emulator のテスト公開は維持');
assert(proBillingPlace({ projectId: 'procom-fea80', secret: 'sk_test_example' }) === 'closed', '本番プロジェクトとテスト鍵は拒否する');
assert(proBillingPlace({ emulator: '1', projectId: 'demo-procom-local', secret: 'sk_live_example' }) === 'closed', 'Emulator と本番鍵は拒否する');
assert(proBillingPlace({ emulator: '1', projectId: 'procom-fea80', secret: 'sk_test_example' }) === 'closed', '本番プロジェクトを Emulator として開かない');
assert(
  proBillingPlace({ projectId: 'procom-fea80', secret: 'sk_live_example', firestoreEmulatorHost: '127.0.0.1:8282' }) === 'closed',
  '本番では Emulator ホストを拒否する',
);
assert(proBillingPlace({ projectId: 'procom-fea80', secret: 'sk_live_example' }) === 'production', '本番鍵と本番プロジェクトだけ開く');
assert(
  proBillingTargetAllowed({ emulator: '1', projectId: 'demo-procom-local', secret: 'sk_test_example' }) === true,
  'Emulator はテスト鍵だけで開く',
);
assert(
  checkoutGate({ enabled: false, offer: 'standard', introPriceId: 'price_intro', standardPriceId: 'price_standard', body: null }).ok === false,
  'Checkout 停止中は新規受付を拒否する',
);
assert(
  proBillingOperationalPlace({ ...productionEnv, productionBillingEnabled: '1' }) === 'production',
  'Checkout 停止中でも既存契約の環境は開く',
);
const monthly = (overrides: Partial<ProPriceShape> = {}): ProPriceShape => ({
  livemode: false,
  active: true,
  currency: 'jpy',
  type: 'recurring',
  tax_behavior: 'unspecified',
  unit_amount: PRO_STANDARD_UNIT_AMOUNT,
  recurring: { interval: 'month', interval_count: 1 },
  ...overrides,
});
assert(acceptedProPrice(monthly(), { livemode: false, unitAmount: PRO_STANDARD_UNIT_AMOUNT }), 'テスト Price の月額980円を認める');
assert(acceptedProPrice(monthly({ livemode: false, unit_amount: PRO_INTRO_UNIT_AMOUNT }), { livemode: false, unitAmount: PRO_INTRO_UNIT_AMOUNT }), 'テスト Price の月額680円を認める');
assert(!acceptedProPrice(monthly(), { livemode: true, unitAmount: PRO_STANDARD_UNIT_AMOUNT }), '本番鍵とテスト Price の混在を拒否する');
assert(!acceptedProPrice(monthly({ livemode: true }), { livemode: false, unitAmount: PRO_STANDARD_UNIT_AMOUNT }), 'テスト鍵と本番 Price の混在を拒否する');
assert(!acceptedProPrice(monthly({ currency: 'usd' }), { livemode: false, unitAmount: PRO_STANDARD_UNIT_AMOUNT }), '日本円以外を拒否する');
assert(!acceptedProPrice(monthly({ recurring: { interval: 'year', interval_count: 1 } }), { livemode: false, unitAmount: PRO_STANDARD_UNIT_AMOUNT }), '月額以外を拒否する');
assert(!acceptedProPrice(monthly({ unit_amount: 1280 }), { livemode: false, unitAmount: PRO_STANDARD_UNIT_AMOUNT }), '金額の不一致を拒否する');
assert(expectedProUnitAmount('price_intro', { intro: 'price_intro', standard: 'price_standard' }) === PRO_INTRO_UNIT_AMOUNT, '初期 Price は680円');
assert(expectedProUnitAmount('price_standard', { intro: 'price_intro', standard: 'price_standard' }) === PRO_STANDARD_UNIT_AMOUNT, '通常 Price は980円');
assert(expectedProUnitAmount('price_same', { intro: 'price_same', standard: 'price_same' }) === null, '同じ Price ID は拒否する');
assert(portalConfigurationPlan('production', null) === 'refuse', '本番 Portal は設定 ID が無いと作らない');
assert(portalConfigurationPlan('production', 'bpc_example') === 'use', '本番 Portal は設定 ID を使う');
assert(portalConfigurationPlan('emulator', null) === 'create', 'Emulator の Portal は未設定のときだけ作る');
assert(parseCheckoutOffer(undefined) === 'standard', '未設定の販売は通常価格');
assert(parseCheckoutOffer('intro') === 'intro', '初期価格の指定は読める');

const prices = proPriceIds({ intro: 'price_intro', standard: 'price_standard' });
assert(prices.intro === 'price_intro' && prices.standard === 'price_standard', '二つの Price ID を読む');
assert(
  checkoutGate({ enabled: false, offer: 'intro', introPriceId: prices.intro, standardPriceId: prices.standard, body: null }).ok === false,
  '非公開の Checkout は止める'
);
const priced = checkoutGate({
  enabled: true,
  offer: 'standard',
  introPriceId: prices.intro,
  standardPriceId: prices.standard,
  body: {},
});
assert(priced.ok && priced.standardPriceId === 'price_standard', 'サーバーが通常価格を選べる');
const spoof = checkoutGate({
  enabled: true,
  offer: 'standard',
  introPriceId: prices.intro,
  standardPriceId: prices.standard,
  body: { priceId: 'price_intro' },
});
assert(!spoof.ok && spoof.reason === 'rejected-body', 'クライアントの価格は拒む');

assert(purchaseEligibility({ accountKind: 'fan' }) === 'fan', 'ファンは購入不可');
assert(purchaseEligibility({ accountKind: 'creator' }) === 'ok', 'クリエイターは購入可');
assert(purchaseEligibility({ email: 'a@example.com' }) === 'ok', '種別の無い既存会員は購入可');
assert(purchaseEligibility({ accountKind: 'creator', deletionPending: true }) === 'deleting', '退会処理中は購入不可');
assert(purchaseEligibility({ accountKind: 'creator', moderation: { suspended: true } }) === 'suspended', '停止中は購入不可');

assert(checkoutLockDecision(mid + 10, mid) === 'busy', '進行中の Checkout は二重に始めない');
assert(checkoutLockDecision(mid - 1, mid) === 'acquire', '期限切れのロックは取り直せる');
assert(
  planCheckoutSubscriptions({
    subscriptions: [{ id: 'sub_live', status: 'active' }],
    openSessions: [],
    uid,
    now: mid,
  }).action === 'already-subscribed',
  '有効な契約があるときは新しい Checkout を作らない'
);
assert(
  planCheckoutSubscriptions({
    subscriptions: [{ id: 'sub_due', status: 'past_due' }],
    openSessions: [],
    uid,
    now: mid,
  }).action === 'already-subscribed',
  '再請求中も二重契約にしない'
);
const reuse = planCheckoutSubscriptions({
  subscriptions: [{ id: 'sub_open', status: 'incomplete' }],
  openSessions: [{ url: 'https://checkout.stripe.test/c', expiresAt: mid + 60, status: 'open', mode: 'subscription', uid }],
  uid,
  now: mid,
});
assert(reuse.action === 'reuse' && reuse.url === 'https://checkout.stripe.test/c', '未完了の Checkout を使い回す');
const replace = planCheckoutSubscriptions({
  subscriptions: [{ id: 'sub_old', status: 'incomplete' }],
  openSessions: [{ url: 'https://checkout.stripe.test/old', expiresAt: mid - 1, status: 'open', mode: 'subscription', uid }],
  uid,
  now: mid,
});
assert(replace.action === 'replace-incomplete' && replace.cancelIds[0] === 'sub_old', '期限切れの未完了契約は置き換える');
assert(
  planCheckoutSubscriptions({
    subscriptions: [{ id: 'sub_old', status: 'canceled' }],
    openSessions: [],
    uid,
    now: mid,
  }).action === 'create',
  '終了した契約のあとは新規 Checkout を作れる'
);

const pastCheckout = (amount: number) => ({
  status: 'complete',
  payment_status: 'paid',
  mode: 'subscription',
  subscription: 'sub_canceled',
  client_reference_id: uid,
  metadata: { firebaseUid: uid },
  line_items: { has_more: false, data: [{
    price: { id: 'price_history', currency: 'jpy', unit_amount: amount, recurring: { interval: 'month', interval_count: 1 } },
  }] },
});
for (const amount of [PRO_INTRO_UNIT_AMOUNT, PRO_STANDARD_UNIT_AMOUNT]) {
  assert(isPaidProCheckout(pastCheckout(amount), uid), '680円・980円の決済成立履歴は再加入扱い');
}
assert(!isPaidProCheckout({ ...pastCheckout(980), payment_status: 'unpaid' }, uid), '完了画面に進んだ未払い契約は再加入扱いにしない');
assert(!isPaidProCheckout({ ...pastCheckout(680), status: 'expired' }, uid), '離脱・期限切れは再加入扱いにしない');
assert(!isPaidProCheckout(pastCheckout(680), 'different_uid'), '別UIDの決済を数えない');
assert(!checkoutUsesPrice(pastCheckout(680), 'price_standard'), '旧初期価格のCheckoutを通常価格として再利用しない');

const params = buildCheckoutSessionParams({
  uid,
  customerId: 'cus_test',
  priceId: 'price_standard',
  successUrl: 'https://procom.jp/mypage',
  cancelUrl: 'https://procom.jp/mypage',
  now: mid,
});
assert(params.expires_at === mid + CHECKOUT_TTL_SECONDS, 'Checkout の期限は30分');
assert(params.line_items[0]?.price === 'price_standard', 'セッションの価格はサーバーの Price ID');
assert(params.custom_text.submit.message.includes('毎月自動で更新'), '購入ボタンの横に自動更新を出す');
assert(!JSON.stringify(params).includes('trial'), '無料トライアルを付けない');
assert(resolveStripeCustomer({ storedCustomerId: 'cus_a', metadataUid: uid, uid, deleted: false }).action === 'use', '同じ Customer を使う');
assert(resolveStripeCustomer({ storedCustomerId: 'cus_a', metadataUid: 'other', uid, deleted: false }).action === 'conflict', '他人の Customer は使わない');
assert(resolveStripeCustomer({ storedCustomerId: null, metadataUid: null, uid, deleted: false }).action === 'create', 'Customer が無ければ作る');

assert(portalBodyAllowed(null) === true, '空の Portal 要求は受け付ける');
assert(portalBodyAllowed({ returnUrl: 'https://evil.example' }) === false, 'リダイレクト先の指定は拒む');
assert(portalReturnUrl('https://procom.jp', false) === 'https://procom.jp/account', '戻り先はアカウント設定');
assert(allowsAppOrigin('http://127.0.0.1:3100', true) && portalReturnUrl('http://127.0.0.1:3100', true) === 'http://127.0.0.1:3100/account', 'Emulatorの3100は戻り先にできる');
assert(checkoutReturnUrls('https://procom.jp', false)?.successUrl === 'https://procom.jp/pro/complete', '決済後は完了画面へ戻る');
assert(checkoutReturnUrls('https://procom.jp', false)?.cancelUrl === 'https://procom.jp/pro', '決済をやめたらPRO紹介へ戻る');
assert(checkoutReturnUrls('http://127.0.0.1:3100', true)?.successUrl === 'http://127.0.0.1:3100/pro/complete', 'Emulatorの完了画面も同じ');
assert(allowsAppOrigin('http://127.0.0.1:3100', false) === false, '本番では3100を許可しない');
assert(portalReturnUrl('https://evil.example', false) === null, '許可していない Origin では開かない');
const features = portalFeatureParams();
assert(features.subscription_update.enabled === false, 'Portal で価格変更できない');
assert(features.subscription_cancel.mode === 'at_period_end', '解約は期間末');
assert(features.payment_method_update.enabled === true, '支払い方法は変更できる');
assert(portalConfigurationUsable(features), 'この機能設定は使える');
assert(portalConfigurationUsable({ ...features, subscription_update: { enabled: true } }) === false, '価格変更が開いている設定は使わない');

const normalized = normalizeStripeSubscription(
  subscription({
    current_period_end: end,
    items: { data: [{ current_period_start: start, current_period_end: end - 3600, price: { id: 'price_intro' } }] },
  })
);
assert(normalized?.currentPeriodEnd === end - 3600, '期間が食い違うときは早い終了を保存する');
assert(normalizeStripeSubscription(subscription({ items: { data: [] } })) === null, '項目の無い契約は保存しない');
assert(
  normalizeStripeSubscription(subscription({ cancel_at_period_end: true }))?.cancelAtPeriodEnd === true,
  '従来の解約予約も維持する',
);
assert(
  normalizeStripeSubscription(subscription({ cancel_at_period_end: false, cancel_at: end }))?.cancelAtPeriodEnd === true,
  '終了日だけの解約予約を保存する',
);
assert(
  normalizeStripeSubscription(subscription({ cancel_at_period_end: false, cancel_at: null }))?.cancelAtPeriodEnd === false,
  '終了日が無ければ通常契約',
);
assert(
  normalizeStripeSubscription(subscription({ cancel_at_period_end: false, cancel_at: end + 86_400 }))?.cancelAtPeriodEnd === false,
  '今回の期間より先の終了日は今回の解約予約にしない',
);
assert(normalizeStripeSubscription(subscription({ cancel_at_period_end: 'true' })) === null, '文字列の解約予約は保存しない');

const baseSync = {
  eventCreated: mid,
  lastEventCreated: null as number | null,
  metadataUid: uid,
  retrievedUid: uid,
  referenceUid: uid,
  indexUid: uid,
  storedCustomerId: 'cus_test' as string | null,
  storedSubscriptionId: null as string | null,
  storedPriceId: null as string | null,
};
const first = decideSubscriptionSync({ ...baseSync, subscription: subscription() });
assert(first.action === 'write' && first.record.priceId === 'price_intro' && first.record.status === 'active', '初回は加入時の価格を保存する');
const stale = decideSubscriptionSync({
  ...baseSync,
  eventCreated: mid - 10,
  lastEventCreated: mid,
  subscription: subscription({ status: 'canceled' }),
});
assert(stale.action === 'ignore', '古いイベントでは契約を戻さない');
const kept = decideSubscriptionSync({
  ...baseSync,
  eventCreated: mid + 10,
  lastEventCreated: mid,
  storedSubscriptionId: 'sub_test',
  storedPriceId: 'price_intro',
  subscription: subscription({
    status: 'active',
    cancel_at_period_end: false,
    items: { data: [{ current_period_start: start, current_period_end: end, price: { id: 'price_standard' } }] },
  }),
});
assert(
  kept.action === 'write' && kept.record.priceId === 'price_intro' && kept.record.cancelAtPeriodEnd === false,
  '解約予約を取り消しても加入時の価格を維持する'
);
const reservedByDate = decideSubscriptionSync({
  ...baseSync,
  eventCreated: mid + 11,
  lastEventCreated: mid,
  storedSubscriptionId: 'sub_test',
  storedPriceId: 'price_intro',
  subscription: subscription({
    status: 'active',
    cancel_at_period_end: false,
    cancel_at: end,
    items: { data: [{ current_period_start: start, current_period_end: end, price: { id: 'price_standard' } }] },
  }),
});
assert(
  reservedByDate.action === 'write' &&
    reservedByDate.record.cancelAtPeriodEnd === true &&
    reservedByDate.record.priceId === 'price_intro' &&
    reservedByDate.record.status === 'active',
  '終了日の解約予約でも加入時の価格と利用中を維持する',
);
const rejoined = decideSubscriptionSync({
  ...baseSync,
  eventCreated: mid + 12,
  lastEventCreated: mid + 10,
  storedSubscriptionId: 'sub_old',
  storedPriceId: 'price_intro',
  subscription: subscription({
    id: 'sub_new',
    status: 'active',
    items: { data: [{ current_period_start: start, current_period_end: end, price: { id: 'price_standard' } }] },
  }),
});
assert(rejoined.action === 'write' && rejoined.record.priceId === 'price_standard', '契約終了後の再加入は新しい価格');
assert(
  decideSubscriptionSync({
    ...baseSync,
    storedSubscriptionId: 'sub_new',
    storedPriceId: 'price_standard',
    subscription: subscription({ id: 'sub_old', status: 'canceled' }),
  }).action === 'ignore',
  '終了した古い契約では再加入後の価格を消さない'
);
assert(
  decideSubscriptionSync({
    ...baseSync,
    storedSubscriptionId: 'sub_new',
    storedPriceId: 'price_standard',
    subscription: subscription({ id: 'sub_old', status: 'past_due' }),
  }).action === 'ignore',
  '古い契約の支払い失敗では再加入後の契約を上書きしない'
);
const failedPay = decideSubscriptionSync({
  ...baseSync,
  eventCreated: mid + 20,
  lastEventCreated: mid + 10,
  storedSubscriptionId: 'sub_test',
  storedPriceId: 'price_intro',
  subscription: subscription({ status: 'past_due' }),
});
assert(failedPay.action === 'write' && failedPay.record.status === 'past_due', '支払い失敗を保存する');
assert(
  paidBlockAccess({
    uid,
    billing: failedPay.action === 'write' ? { ...failedPay.record, entitlement: paidProof } : null,
    approvedPriceIds,
    now: end + 15 * 86_400,
    suspended: false,
    deletionPending: false,
  }).edit === false,
  '猶予を超えた past_due は利用できない'
);
const recovered = decideSubscriptionSync({
  ...baseSync,
  eventCreated: mid + 30,
  lastEventCreated: mid + 20,
  storedSubscriptionId: 'sub_test',
  storedPriceId: 'price_intro',
  subscription: subscription({ status: 'active' }),
});
assert(recovered.action === 'write' && recovered.record.status === 'active', '支払い復旧で active に戻す');
assert(
  paidBlockAccess({
    uid,
    billing: recovered.action === 'write' ? { ...recovered.record, entitlement: paidProof } : null,
    approvedPriceIds, now: mid, suspended: false, deletionPending: false,
  }).edit,
  '復旧後の期間内は利用できる'
);
assert(
  decideSubscriptionSync({ ...baseSync, metadataUid: 'other_user', subscription: subscription() }).action === 'unlink',
  'UID が食い違うイベントは保存しない'
);
assert(
  decideSubscriptionSync({
    ...baseSync,
    subscription: { id: 'sub_test', customer: 'cus_test', status: 'active', cancel_at_period_end: false, metadata: { firebaseUid: uid }, items: { data: [{ price: { id: 'price_intro' } }] } },
  }).action === 'retry',
  '期間の無い有効契約は書き込まず再試行する'
);
const cleared = decideSubscriptionSync({
  ...baseSync,
  subscription: { id: 'sub_test', customer: 'cus_test', status: 'canceled', cancel_at_period_end: false, metadata: { firebaseUid: uid }, items: { data: [{ price: { id: 'price_intro' } }] } },
});
assert(cleared.action === 'clear', '期間の無い終了契約は権限を消す');
assert(
  decideSubscriptionSync({
    ...baseSync,
    subscription: { id: 'sub_test', customer: 'cus_test', status: 'gold', cancel_at_period_end: false, metadata: { firebaseUid: uid }, items: { data: [{ price: { id: 'price_intro' } }] } },
  }).action === 'retry',
  '未知の状態では契約を消さない'
);

type MemoryEvent = { status: 'processing' | 'done'; startedAt: number };
type MemoryBilling = {
  lastEventCreated: number;
  storedCustomerId: string;
  storedSubscriptionId: string | null;
  storedPriceId: string | null;
  subscriptionCreated: number;
  record: ProBillingRecord | null;
};

function testWebhook(input: Omit<Parameters<typeof handleProWebhook>[0], 'approvedPriceIds'>) {
  return handleProWebhook({ ...input, approvedPriceIds });
}

function memoryStore() {
  const events = new Map<string, MemoryEvent>();
  const index = new Map<string, string>();
  const billing = new Map<string, MemoryBilling>();
  let writes = 0;
  let failCommit = false;
  const store: WebhookStore = {
    async begin(eventId, now) {
      const current = events.get(eventId);
      const action = webhookLockAction({
        status: current ? current.status : 'missing',
        startedAt: current?.startedAt,
        now,
      });
      if (action === 'run') events.set(eventId, { status: 'processing', startedAt: now });
      return action;
    },
    async readIndex(customerId) {
      return index.get(customerId) ?? null;
    },
    async readBilling(userId) {
      const saved = billing.get(userId);
      if (!saved) return null;
      return {
        lastEventCreated: saved.lastEventCreated,
        storedCustomerId: saved.storedCustomerId,
        storedSubscriptionId: saved.storedSubscriptionId,
        storedPriceId: saved.storedPriceId,
        storedEntitlement: saved.record?.entitlement,
        subscriptionCreated: saved.subscriptionCreated,
      };
    },
    async commit(input) {
      if (failCommit) throw new Error('firestore');
      const saved = billing.get(input.uid);
      if (saved && input.eventCreated < saved.lastEventCreated) {
        events.set(input.eventId, { status: 'done', startedAt: events.get(input.eventId)?.startedAt ?? 0 });
        return 'stale';
      }
      const indexed = index.get(input.customerId);
      if (indexed && indexed !== input.uid) return 'conflict';
      writes += 1;
      index.set(input.customerId, input.uid);
      billing.set(input.uid, {
        lastEventCreated: input.eventCreated,
        storedCustomerId: input.customerId,
        storedSubscriptionId: input.record?.subscriptionId ?? null,
        storedPriceId: input.record?.priceId ?? null,
        subscriptionCreated: input.subscriptionCreated,
        record: input.mode === 'write' ? input.record : null,
      });
      events.set(input.eventId, { status: 'done', startedAt: events.get(input.eventId)?.startedAt ?? 0 });
      return 'applied';
    },
    async markDone(eventId) {
      events.set(eventId, { status: 'done', startedAt: events.get(eventId)?.startedAt ?? 0 });
      return true;
    },
    async release(eventId) {
      const current = events.get(eventId);
      if (current?.status === 'processing') events.delete(eventId);
    },
  };
  return {
    store,
    writes: () => writes,
    record: () => billing.get(uid)?.record ?? null,
    fail(next: boolean) {
      failCommit = next;
    },
  };
}

const stripe = new Stripe('sk_test_dummy', { apiVersion: '2026-11-18.endive' });
const secret = 'whsec_test_secret';

function signed(event: Record<string, unknown>, hookSecret = secret): { payload: string; header: string } {
  const payload = JSON.stringify(event);
  return { payload, header: stripe.webhooks.generateTestHeaderString({ payload, secret: hookSecret }) };
}

function paidEvent(id: string, created: number, subscriptionId = 'sub_test') {
  return {
    id,
    object: 'event',
    type: 'invoice.paid',
    created,
    data: {
      object: {
        object: 'invoice',
        parent: { subscription_details: { subscription: subscriptionId, metadata: { firebaseUid: uid } } },
      },
    },
  };
}

const memory = memoryStore();
let retrieves = 0;
const stripePort = {
  constructEvent: (body: string, signature: string, hookSecret: string) => stripe.webhooks.constructEvent(body, signature, hookSecret),
  retrieveSubscription: async () => {
    retrieves += 1;
    return subscription();
  },
  findInitialPaidInvoice: async () => 'in_first_paid',
};

const missing = await testWebhook({
  rawBody: '{}',
  signature: 't=1,v1=bad',
  webhookSecret: null,
  now: Date.now(),
  stripe: stripePort,
  store: memory.store,
});
assert(missing.status === 503, 'Webhook 秘密が無いときは処理しない');
assert(retrieves === 0, '設定が無いときは Stripe を呼ばない');

const badPayload = signed(paidEvent('evt_bad', mid));
const bad = await testWebhook({
  rawBody: badPayload.payload,
  signature: 't=1,v1=bad',
  webhookSecret: secret,
  now: Date.now(),
  stripe: stripePort,
  store: memory.store,
});
assert(bad.status === 400, '不正な署名は拒否する');
assert(memory.writes() === 0 && retrieves === 0, '不正な署名では保存しない');

const firstPayload = signed(paidEvent('evt_one', mid));
memory.fail(true);
const failedWrite = await testWebhook({
  rawBody: firstPayload.payload,
  signature: firstPayload.header,
  webhookSecret: secret,
  now: Date.now(),
  stripe: stripePort,
  store: memory.store,
});
assert(failedWrite.status === 500, '保存失敗は成功応答にしない');
assert(memory.writes() === 0, '失敗した保存は契約を残さない');

memory.fail(false);
const saved = await testWebhook({
  rawBody: firstPayload.payload,
  signature: firstPayload.header,
  webhookSecret: secret,
  now: Date.now(),
  stripe: stripePort,
  store: memory.store,
});
assert(saved.status === 200 && memory.writes() === 1, '再試行で契約を保存する');
assert(memory.record()?.status === 'active', '保存した契約は active');
assert(memory.record()?.entitlement?.initialPaidInvoiceId === 'in_first_paid', '決済確認を契約と同時に記録する');

const duplicate = await testWebhook({
  rawBody: firstPayload.payload,
  signature: firstPayload.header,
  webhookSecret: secret,
  now: Date.now(),
  stripe: stripePort,
  store: memory.store,
});
assert(duplicate.status === 200 && memory.writes() === 1, '同じイベントは二度書かない');

const older = signed(paidEvent('evt_old', mid - 50));
const stripeOlder = {
  ...stripePort,
  retrieveSubscription: async () => subscription({ status: 'canceled' }),
};
const olderResult = await testWebhook({
  rawBody: older.payload,
  signature: older.header,
  webhookSecret: secret,
  now: Date.now(),
  stripe: stripeOlder,
  store: memory.store,
});
assert(olderResult.status === 200 && memory.record()?.status === 'active', '後から届いた古いイベントでは active を消さない');

const newContract = signed(paidEvent('evt_new_contract', mid + 80, 'sub_new'));
const switched = await testWebhook({
  rawBody: newContract.payload, signature: newContract.header, webhookSecret: secret, now: Date.now(),
  store: memory.store,
  stripe: {
    ...stripePort,
    retrieveSubscription: async () => subscription({ id: 'sub_new', created: mid }),
    findInitialPaidInvoice: async (id) => {
      assert(id === 'sub_new', '新しい契約の決済だけを調べる');
      return null;
    },
  },
});
assert(switched.status === 200 && memory.record()?.subscriptionId === 'sub_new' &&
  !memory.record()?.entitlement, '契約切替で旧契約の決済実績を消す');

const unapproved = signed(paidEvent('evt_unapproved', mid + 90, 'sub_new'));
const outside = await testWebhook({
  rawBody: unapproved.payload, signature: unapproved.header, webhookSecret: secret, now: Date.now(),
  store: memory.store,
  stripe: {
    ...stripePort,
    retrieveSubscription: async () => subscription({
      id: 'sub_new',
      created: mid,
      items: { data: [{ current_period_start: mid, current_period_end: end, price: { id: 'price_other' } }] },
    }),
    findInitialPaidInvoice: async () => { throw new Error('対象外価格では決済を照会しない'); },
  },
});
assert(outside.status === 200 && !memory.record()?.entitlement, '対象外の現在価格は付与しない');

type StreamItem<T> = T extends AsyncIterable<infer Item> ? Item : never;
type MockInvoice = StreamItem<ReturnType<StripePaymentEvidence['invoices']['list']>>;
type MockPayment = StreamItem<ReturnType<StripePaymentEvidence['invoicePayments']['list']>>;
const invoice: MockInvoice = {
  id: 'in_initial', status: 'paid', billing_reason: 'subscription_create', amount_paid: 980, customer: 'cus_test',
  parent: { type: 'subscription_details', quote_details: null, subscription_details: { subscription: 'sub_test', metadata: null } },
};
const payment: MockPayment = {
  status: 'paid', amount_paid: 980, invoice: 'in_initial',
  payment: { type: 'payment_intent', payment_intent: 'pi_initial' },
};
const lookupPayment = (candidate: MockInvoice, result: MockPayment) => findInitialPaidInvoice({
  invoices: { async *list(params) {
    assert(params.subscription === 'sub_test' && params.status === 'paid', 'Stripeの照会を契約に限定');
    yield candidate;
  } },
  invoicePayments: { async *list(params) {
    assert(params.invoice === candidate.id && params.status === 'paid', '決済を初回請求書に限定');
    yield result;
  } },
}, 'sub_test', 'cus_test');
assert(await lookupPayment(invoice, payment) === invoice.id, '正規の初回決済を確認');
assert(await lookupPayment({ ...invoice, billing_reason: 'subscription_cycle' }, payment) === null, '継続請求だけでは初回実績にしない');
assert(await lookupPayment({ ...invoice, status: 'open' }, payment) === null, '初回請求が未決済なら付与しない');
assert(await lookupPayment({ ...invoice, customer: 'cus_other' }, payment) === null, '別顧客の決済を使わない');
assert(await lookupPayment(invoice, { ...payment, status: 'open' }) === null, '支払い失敗は初回実績にしない');
assert(await lookupPayment(invoice, { ...payment, invoice: 'in_other' }) === null, '別請求書の決済を使わない');
assert(await lookupPayment(invoice, { ...payment, amount_paid: 1 }) === null, 'Stripeで確認できた金額が一部だけなら付与しない');
assert(await lookupPayment(invoice, { ...payment, payment: { type: 'payment_record', payment_record: 'pr_manual' } }) === null, '外部で入金扱いにした記録は対象外');

const clientSource = read('app/lib/stripeClient.ts');
const webhookRoute = read('app/api/stripe/webhook/route.ts');
const checkoutRoute = read('app/api/stripe/checkout/route.ts');
const photoAccess = read('app/lib/photoBoardAccess.ts');
const middleware = read('middleware.ts');
assert(clientSource.includes("import 'server-only'"), 'Stripe クライアントはサーバー専用');
assert(clientSource.includes('2026-11-18.endive'), 'API バージョンを固定する');
assert(clientSource.includes('new Stripe(secret'), '鍵があるときだけクライアントを作る');
assert(clientSource.includes('proBillingOperationalPlace'), '無効な本番ではSDKクライアントを生成しない');
assert(
  webhookRoute.indexOf("if (!proBillingTargetAllowed(") >= 0 &&
    webhookRoute.indexOf("if (!proBillingTargetAllowed(") < webhookRoute.indexOf('store: createProWebhookStore()'),
  'Webhookは公開停止時にFirestoreストアへ進まない',
);
assert(webhookRoute.includes('req.text()'), 'Webhook は raw body を検証する');
assert(!webhookRoute.includes('req.json'), 'Webhook を先に JSON へしない');
assert(checkoutRoute.includes('resolveVerifiedSession'), 'Checkout はログイン必須');
assert(photoAccess.includes('photoBoardUsesContract'), 'PHOTO BOARD の会員利用は独立した関数');
assert(!read('app/lib/photoBoardAccessServer.ts').includes('STRIPE_PRO_CHECKOUT_ENABLED'), 'PHOTO BOARD は Checkout 公開フラグを見ない');
assert(!webhookRoute.includes('STRIPE_PRO_CHECKOUT_ENABLED'), 'Webhook は Checkout 公開フラグを見ない');
assert(!read('app/lib/proPortalServer.ts').includes('STRIPE_PRO_CHECKOUT_ENABLED'), 'Portal は Checkout 公開フラグを見ない');
assert(!read('app/lib/proWithdrawalServer.ts').includes('STRIPE_PRO_CHECKOUT_ENABLED'), '退会の解約は Checkout 公開フラグを見ない');
const deletion = read('app/lib/accountDeletion.ts');
assert(
  deletion.indexOf('await ports.stopBilling(uid)') >= 0 &&
    deletion.indexOf('await ports.stopBilling(uid)') < deletion.indexOf('await ports.deleteAuth(uid)'),
  'Stripe 解約の前にアカウントを消さない',
);
const withdrawUid = 'user_withdraw';
const failingCancel: WithdrawalStripe = {
  async retrieveCustomer() {
    return { deleted: false, metadataUid: withdrawUid };
  },
  async listSubscriptions() {
    return [{ id: 'sub_test', status: 'active', customerId: 'cus_test', metadataUid: withdrawUid, cancelAtPeriodEnd: false }];
  },
  async retrieveSubscription() {
    return { id: 'sub_test', status: 'active', customerId: 'cus_test', metadataUid: withdrawUid, cancelAtPeriodEnd: false };
  },
  async cancelSubscription() {
    throw new Error('stripe-down');
  },
};
let accountDeleted = false;
try {
  await stopWithdrawalBilling({
    uid: withdrawUid,
    billingTargetAllowed: true,
    storedCustomerId: 'cus_test',
    storedSubscriptionId: 'sub_test',
    firestoreStatus: 'active',
    indexUid: withdrawUid,
    stripe: failingCancel,
  });
  accountDeleted = true;
} catch (err: unknown) {
  accountDeleted = false;
  assert(err instanceof Error && err.message === 'stripe-down', 'Stripe 解約の失敗は例外になる');
}
assert(!accountDeleted, 'Stripe 解約の失敗ではアカウントを削除しない');
let closedWithdrawal = false;
try {
  await stopWithdrawalBilling({
    uid: withdrawUid,
    billingTargetAllowed: false,
    storedCustomerId: 'cus_test',
    storedSubscriptionId: 'sub_test',
    firestoreStatus: 'active',
    indexUid: withdrawUid,
    stripe: null,
  });
} catch (err: unknown) {
  closedWithdrawal = err instanceof WithdrawalBillingError;
}
assert(closedWithdrawal, '決済環境が閉じた継続契約は退会で消さない');
assert(middleware.includes("'/api/stripe/webhook'"), 'Webhook はホスト転送から外す');
assert(webhookLockAction({ status: 'done', now: 1 }) === 'ack', '処理済みイベントは再実行しない');
assert(webhookLockAction({ status: 'processing', startedAt: 0, now: 120_000 }) === 'run', '止まった処理は取り直せる');

console.log('pro-stripe-check ok');
