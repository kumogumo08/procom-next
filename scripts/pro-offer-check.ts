/**
 * PRO画面の料金表示と、有料ブロックの追加可否。通信はしない。
 * 実行: npx tsx scripts/pro-offer-check.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { addCategoryAvailability, isProBlock } from '@/lib/proBlocks';
import { hostedStripeUrl } from '@/lib/proHostedUrl';
import { publicProOffer, readContractView } from '@/lib/proOffer';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

const intro = publicProOffer({
  checkoutOpen: true,
  offer: 'intro',
  introAmount: 680,
  standardAmount: 980,
  slotsKnown: true,
  introUsed: 1,
  introLimit: 30,
});
assert(intro.canPurchase && intro.phase === 'intro' && intro.currentAmount === 680 && intro.introRemaining === 29, '初期枠が残っていれば初期価格');

const full = publicProOffer({
  checkoutOpen: true,
  offer: 'intro',
  introAmount: 680,
  standardAmount: 980,
  slotsKnown: true,
  introUsed: 30,
  introLimit: 30,
});
assert(full.canPurchase && full.phase === 'standard' && full.currentAmount === 980 && full.introFull, '初期枠が終われば通常価格');

const unknownSlots = publicProOffer({
  checkoutOpen: true,
  offer: 'intro',
  introAmount: 680,
  standardAmount: 980,
  slotsKnown: false,
  introUsed: 0,
  introLimit: 30,
});
assert(!unknownSlots.canPurchase && unknownSlots.currentAmount == null, '残枠が取れなければ購入を止める');

const missingPrice = publicProOffer({
  checkoutOpen: true,
  offer: 'intro',
  introAmount: null,
  standardAmount: 980,
  slotsKnown: true,
  introUsed: 0,
  introLimit: 30,
});
assert(!missingPrice.canPurchase && missingPrice.currentAmount == null, '初期価格が取れなければ購入を止める');

const closed = publicProOffer({
  checkoutOpen: false,
  offer: 'standard',
  introAmount: 680,
  standardAmount: 980,
  slotsKnown: true,
  introUsed: 0,
  introLimit: 30,
});
assert(!closed.canPurchase && closed.closed && closed.currentAmount === 980, '受付停止中でも通常価格は表示できる');

assert(addCategoryAvailability(['PhotoBoard'], [], ['PhotoBoard']) === 'locked', 'PROロックはすべて追加済みと違う');
assert(addCategoryAvailability(['PhotoBoard'], [], []) === 'placed', '配置済みはすべて追加済み');
assert(addCategoryAvailability(['YouTube'], ['YouTube'], []) === 'addable', '無料ブロックは追加できる');
assert(addCategoryAvailability(['YouTube', 'PhotoBoard'], ['YouTube'], ['PhotoBoard']) === 'addable', '無料ブロックが残っていればカテゴリは開ける');

assert(hostedStripeUrl('checkout', 'https://checkout.stripe.com/c/pay/cs_test') === 'https://checkout.stripe.com/c/pay/cs_test', 'CheckoutのURLだけ開く');
assert(hostedStripeUrl('checkout', 'https://billing.stripe.com/p/session') === null, 'CheckoutにPortalのURLは使わない');
assert(hostedStripeUrl('portal', 'https://evil.example/checkout.stripe.com') === null, '別ホストは開かない');
assert(readContractView({ state: 'current', amount: 680, cancelAtPeriodEnd: true, periodEnd: 1_800_000_000, attention: null })?.cancelAtPeriodEnd === true, '契約表示を読める');
assert(readContractView({ state: 'current', amount: 680, cancelAtPeriodEnd: false, periodEnd: null, attention: null, priceId: 'price_secret' })?.amount === 680, 'Price IDは表示データに残さない');

const page = read('app/pro/page.tsx');
const card = read('app/mypage/ProMembershipCard.tsx');
const actions = read('app/components/ProBillingActions.tsx');
const blocks = read('app/components/UserPageSectionsClient.tsx');
const access = read('app/lib/photoBoardAccess.ts');
for (const source of [page, card, actions]) {
  assert(!source.includes('680') && !source.includes('980'), '画面に金額を固定しない');
  assert(!source.includes('price_') && !source.includes('cus_') && !source.includes('sk_'), '秘密やIDを画面に置かない');
}
assert(actions.includes("body: '{}'") && actions.includes('/api/stripe/checkout'), '購入は空のCheckout API');
assert(actions.includes('/api/stripe/portal'), '契約管理はPortal API');
assert(!read('app/pro/complete/CompleteStatus.tsx').includes('/api/stripe/checkout'), '完了画面からCheckoutを作らない');
assert(isProBlock('PhotoBoard') && blocks.includes("!photoBoardEnabled && edit.op === 'add' && isProBlock(edit.block)"), 'PHOTO BOARDの追加拒否は残す');
assert(access.includes('paidBlockAccess('), 'PHOTO BOARDは共通権限を使う');
assert(!access.includes('body.isAdmin'), 'クライアントの管理者フラグは見ない');

console.log('pro-offer-check ok');
