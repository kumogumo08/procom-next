/**
 * 初期30人の枠。Stripe にも Firestore にも接続しない。
 * 実行: npx tsx scripts/pro-intro-check.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { decideSubscriptionSync } from '@/lib/proWebhook';
import { CHECKOUT_TTL_SECONDS } from '@/lib/proCheckout';
import {
  INTRO_SLOT_LIMIT,
  applyIntroEffect,
  attachIntroSession,
  confirmIntroSeat,
  emptyIntroBook,
  introConfirmedCount,
  introUsedCount,
  paymentFromCheckoutSession,
  readIntroBook,
  releaseUnattachedHold,
  reserveIntroCheckout,
  settleIntroBook,
  type IntroBook,
} from '@/lib/proIntro';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

const intro = 'price_intro';
const standard = 'price_standard';
const now = 1_767_300_000;
const unpaid = () => 'unpaid' as const;

function reserve(book: IntroBook, uid: string, offer: 'intro' | 'standard' = 'intro', at = now) {
  return reserveIntroCheckout({
    book,
    uid,
    now: at,
    offer,
    introPriceId: intro,
    standardPriceId: standard,
    paymentOf: unpaid,
  });
}

let book = emptyIntroBook();
const prices: string[] = [];
for (let index = 1; index <= 31; index += 1) {
  const next = reserve(book, `user_${index}`);
  book = next.book;
  prices.push(next.priceId);
}
assert(prices.slice(0, 30).every((price) => price === intro), '1〜30人目は680円のPrice');
assert(prices[30] === standard, '31人目は980円のPrice');
assert(introUsedCount(book) === INTRO_SLOT_LIMIT, '予約を含めて30を超えない');

const again = reserve(book, 'user_1');
assert(again.reason === 'reused' && introUsedCount(again.book) === INTRO_SLOT_LIMIT, '同じUIDの予約は増えない');

let almost = emptyIntroBook();
for (let index = 1; index <= 29; index += 1) almost = reserve(almost, `race_${index}`).book;
const sameSnapshotLeft = reserve(almost, 'race_left');
const sameSnapshotRight = reserve(almost, 'race_right');
assert(sameSnapshotLeft.priceId === intro && sameSnapshotRight.priceId === intro, '同じ時点ではどちらも枠内に見える');
const serialized = reserve(sameSnapshotLeft.book, 'race_right');
assert(serialized.priceId === standard && introUsedCount(serialized.book) === INTRO_SLOT_LIMIT, 'トランザクション後の同時申込は30を超えない');

let held = reserve(emptyIntroBook(), 'hold_user');
assert(held.held && held.book.holds.hold_user?.expiresAt === now + CHECKOUT_TTL_SECONDS, '予約期限は30分');
held = { ...held, book: releaseUnattachedHold(held.book, 'hold_user') };
assert(!held.book.holds.hold_user, 'Checkout失敗で未接続の予約を外す');

const expiring = reserve(emptyIntroBook(), 'expire_user', 'intro', now - CHECKOUT_TTL_SECONDS);
const sessionBook = attachIntroSession(expiring.book, 'expire_user', 'cs_expired');
const freed = settleIntroBook(sessionBook, now, () => 'unpaid');
assert(!freed.holds.expire_user && introConfirmedCount(freed) === 0, '未決済の期限切れは枠を戻す');
const paidRace = settleIntroBook(sessionBook, now, () => 'paid');
assert(introConfirmedCount(paidRace) === 1 && !paidRace.holds.expire_user, '期限切れでも決済済みは確定する');
const unknownRace = settleIntroBook(sessionBook, now, () => 'unknown');
assert(unknownRace.holds.expire_user?.sessionId === 'cs_expired', '状態不明の期限切れは解放しない');
assert(paymentFromCheckoutSession({ status: 'expired', payment_status: 'unpaid' }) === 'unpaid', '期限切れセッションは未決済');
assert(paymentFromCheckoutSession({ status: 'complete', payment_status: 'paid' }) === 'paid', '完了セッションは決済済み');
assert(paymentFromCheckoutSession({ status: 'complete', payment_status: 'unpaid' }) === 'unknown', '決済結果待ちを初期枠に確定しない');
assert(paymentFromCheckoutSession({ status: 'complete', payment_status: 'unpaid', subscription: { status: 'canceled' } }) === 'unpaid', '未払いで終了した契約は初期枠を解放する');
assert(paymentFromCheckoutSession({ status: 'open', payment_status: 'unpaid' }) === 'unknown', '未完了の開いている決済は残す');

let confirmed = confirmIntroSeat(sessionBook, 'expire_user', intro, intro);
confirmed = confirmIntroSeat(confirmed, 'expire_user', intro, intro);
assert(introConfirmedCount(confirmed) === 1, 'Webhook再送でも初期人数は増えない');
const failed = confirmIntroSeat(sessionBook, 'expire_user', standard, intro);
assert(introConfirmedCount(failed) === 0 && !failed.holds.expire_user, '標準価格の決済では初期人数を増やさない');

const canceled = applyIntroEffect(confirmed, { uid: 'expire_user', action: 'release', stripePriceId: intro, introPriceId: intro });
assert(introConfirmedCount(canceled) === 1, '予約を解放しても確定済み初期枠は減らない');
const rejoin = reserve(canceled, 'expire_user');
assert(rejoin.reason === 'already-confirmed' && rejoin.priceId === standard, '再加入は現在の通常価格');

const kept = decideSubscriptionSync({
  eventCreated: now,
  lastEventCreated: now - 10,
  subscription: {
    id: 'sub_test',
    customer: 'cus_test',
    status: 'active',
    cancel_at_period_end: false,
    metadata: { firebaseUid: 'user_1' },
    items: { data: [{ current_period_start: now - 100, current_period_end: now + 1000, price: { id: standard } }] },
  },
  metadataUid: 'user_1',
  retrievedUid: 'user_1',
  referenceUid: 'user_1',
  indexUid: 'user_1',
  storedCustomerId: 'cus_test',
  storedSubscriptionId: 'sub_test',
  storedPriceId: intro,
});
assert(kept.action === 'write' && kept.record.priceId === intro && kept.stripePriceId === standard, '同じ契約のPrice IDは変えない');
const rejoined = decideSubscriptionSync({
  eventCreated: now + 20,
  lastEventCreated: now,
  subscription: {
    id: 'sub_next',
    customer: 'cus_test',
    status: 'active',
    cancel_at_period_end: false,
    metadata: { firebaseUid: 'user_1' },
    items: { data: [{ current_period_start: now - 100, current_period_end: now + 1000, price: { id: standard } }] },
  },
  metadataUid: 'user_1',
  retrievedUid: 'user_1',
  referenceUid: 'user_1',
  indexUid: 'user_1',
  storedCustomerId: 'cus_test',
  storedSubscriptionId: 'sub_test',
  storedPriceId: intro,
});
assert(rejoined.action === 'write' && rejoined.record.priceId === standard, '終了後の再加入は現在のPrice ID');

assert(readIntroBook({ confirmed: { user_1: true, bad: true }, count: 999, isPro: true }).confirmed.user_1 === true, '人数フラグは読まない');
assert(introConfirmedCount(readIntroBook({ confirmed: { user_1: true }, count: 0 })) === 1, '文書の人数表示では確定数を変えない');

const photo = read('app/lib/photoBoardAccess.ts');
assert(photo.includes("memberAccess === '1' && billingTargetAllowed"), 'PHOTO BOARDの会員利用はフラグと決済環境が揃ったときだけ');
assert(!photo.includes('reserveIntroCheckout'), 'PHOTO BOARDは初期枠を見ない');

console.log('pro-intro-check ok');
