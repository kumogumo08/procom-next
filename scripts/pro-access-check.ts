/**
 * PRO契約の読み取りと有料ブロック判定。Firestore も Stripe も触らない。
 * 実行: npx tsx scripts/pro-access-check.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  canPurchasePro,
  DEFAULT_PAST_DUE_GRACE_SECONDS,
  MAX_PAST_DUE_GRACE_SECONDS,
  paidBlockAccess,
  readPastDueGraceSeconds,
  type PaidBlockAccessInput,
} from '@/lib/proAccess';
import { hidePhotoBoard, photoBoardAccess, photoBoardBilling, photoBoardUsesContract, photoBoardViewerAccess, sectionOrderForPhotoBoardSave, type PhotoBoardAccessInput } from '@/lib/photoBoardAccess';
import { readProBilling, readStripeSubscriptionPeriod, type ProBillingRecord } from '@/lib/proBilling';
import { proReleaseAllowed } from '@/lib/proCheckout';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

const start = 1_767_225_600;
const end = 1_769_904_000;
const mid = start + 86_400;
const approvedPriceIds = new Set(['price_test']);

function billing(overrides: Partial<ProBillingRecord> = {}): ProBillingRecord {
  return {
    stripeCustomerId: 'cus_test',
    subscriptionId: 'sub_test',
    status: 'active',
    priceId: 'price_test',
    cancelAtPeriodEnd: false,
    currentPeriodStart: start,
    currentPeriodEnd: end,
    entitlement: { subscriptionId: 'sub_test', priceId: 'price_test', initialPaidInvoiceId: 'in_paid' },
    ...overrides,
  };
}

function access(overrides: Partial<PaidBlockAccessInput> = {}) {
  return paidBlockAccess({
    uid: 'user-1',
    billing: billing(),
    approvedPriceIds,
    now: mid,
    suspended: false,
    deletionPending: false,
    ...overrides,
  });
}

const raw = {
  stripeCustomerId: 'cus_test',
  subscriptionId: 'sub_test',
  status: 'active',
  priceId: 'price_test',
  cancelAtPeriodEnd: false,
  currentPeriodStart: start,
  currentPeriodEnd: end,
};

assert(readProBilling(undefined) === null, '文書なしは契約なし');
assert(readProBilling({ isPro: true }) === null, 'isPro だけでは契約にしない');
assert(readProBilling({ pro: true, status: 'active' }) === null, 'status 以外の権限フラグは捨てる');
assert(readProBilling({ ...raw, status: 'ACTIVE' }) === null, '大文字の状態は捨てる');
assert(readProBilling({ ...raw, cancelAtPeriodEnd: 'true' }) === null, '文字列の解約予約は捨てる');
assert(readProBilling({ ...raw, currentPeriodEnd: start - 1 }) === null, '終了が開始より前は捨てる');
assert(readProBilling({ ...raw, stripeCustomerId: 'cus test' }) === null, '空白入りIDは捨てる');

const parsed = readProBilling({ ...raw, isPro: true, currentPeriodEnd: end * 1000 });
assert(parsed?.status === 'active', '正規の契約は読める');
assert(parsed?.currentPeriodEnd === end, 'ミリ秒の期間は秒へ揃える');
assert(parsed != null && !Object.prototype.hasOwnProperty.call(parsed, 'isPro'), 'isPro は契約へコピーしない');
assert(
  readProBilling({ ...billing(), currentPeriodStart: { seconds: start, nanoseconds: 0 } })?.currentPeriodStart === start,
  'Timestamp の秒を読む'
);

const oldApi = readStripeSubscriptionPeriod({ current_period_start: start, current_period_end: end });
assert(oldApi?.start === start && oldApi.end === end, '古い Subscription の期間を読む');
const basil = readStripeSubscriptionPeriod({
  items: { data: [{ current_period_start: start, current_period_end: end }] },
});
assert(basil?.start === start && basil.end === end, 'Basil の item 期間を読む');
const earlier = readStripeSubscriptionPeriod({
  current_period_start: start,
  current_period_end: end,
  items: { data: [{ current_period_start: start, current_period_end: end - 3600 }] },
});
assert(earlier?.end === end - 3600, '期間が食い違うときは早い終了を使う');
assert(readStripeSubscriptionPeriod({ status: 'active' }) === null, '期間の無い Subscription は期間なし');

assert(access({ billing: null }).edit === false && access({ billing: null }).show === false, '契約なしは無料');
assert(access().edit && access().show, '期間内の active は編集も公開も可');
const sampleUid = 'iDDqrFLRPMOpeHOUuFaFGtjMQtR2';
const sample = { uid: sampleUid, billing: null, sampleAccessEnabled: true };
assert(access(sample).edit && access(sample).show, '指定サンプルは決済なしでも利用可');
const vtuberSample = { ...sample, uid: 'iyxnODECexagLyE3Fzejuqkejzj1' };
assert(access(vtuberSample).edit && access(vtuberSample).show, 'VTuberサンプルも決済なしで利用可');
assert(!access({ ...vtuberSample, suspended: true }).edit && !access({ ...vtuberSample, deletionPending: true }).show, 'VTuberサンプルでも停止・退会時は不可');
assert(!access({ ...sample, sampleAccessEnabled: false }).edit, '機能の停止中はサンプルも利用不可');
assert(!access({ ...sample, uid: 'Lnw47xgE39Sy7pTYuPZSmmdch212' }).edit, '別サンプルへは付与しない');
assert(!access({ ...sample, uid: 'unrelated-user' }).show, '一般会員は無料のまま');
assert(!access({ ...sample, suspended: true }).edit, 'サンプルでも停止中は不可');
assert(!access({ ...sample, deletionPending: true }).show, 'サンプルでも退会処理中は不可');
assert(!access({ ...sample, now: NaN }).show, '不正な時刻は拒否する');
assert(!access({ ...sample, sampleAccessEnabled: undefined }).edit, 'サーバーフラグなしは不可');
assert(
  access({ billing: billing({ cancelAtPeriodEnd: true }) }).edit,
  '解約予約中でも期間内は利用可'
);
assert(!access({ now: end }).edit && !access({ now: end }).show, '期間終了の active は停止');
assert(!access({ now: start - 1 }).edit, '期間開始前は利用不可');
assert(access({ billing: billing({ status: 'past_due' }), now: end + 86_400 }).edit, 'past_due は期間後も猶予');
assert(
  !access({ billing: billing({ status: 'past_due' }), now: end + DEFAULT_PAST_DUE_GRACE_SECONDS }).edit,
  '猶予の終端では past_due を止める'
);
assert(
  !access({
    billing: billing({ status: 'past_due' }),
    now: end + 2 * 86_400,
    pastDueGraceSeconds: 86_400,
  }).edit,
  '猶予は指定した秒数まで'
);
assert(readPastDueGraceSeconds(undefined) === DEFAULT_PAST_DUE_GRACE_SECONDS, '猶予の未設定は14日');
assert(readPastDueGraceSeconds('0') === 0, '猶予0は再請求の上乗せなし');
assert(readPastDueGraceSeconds('999999999') === MAX_PAST_DUE_GRACE_SECONDS, '猶予は21日で打ち切る');
assert(readPastDueGraceSeconds('nope') === DEFAULT_PAST_DUE_GRACE_SECONDS, '不正な猶予は既定に戻す');
assert(!access({ billing: billing({ status: 'past_due' }), suspended: true }).edit, '停止中の猶予は不可');
assert(!access({ billing: billing({ status: 'past_due' }), deletionPending: true }).show, '退会処理中は公開不可');
for (const status of ['canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'trialing', 'paused'] as const) {
  assert(!access({ billing: billing({ status }) }).edit, `${status} は利用不可`);
}
assert(access({ billing: billing({ priceId: 'price_intro' }) }).edit, '表示用の加入価格ではなく確認済みの現在価格を見る');
assert(!access({ approvedPriceIds: new Set(['price_other']) }).edit, '対象外価格は拒否する');
assert(!access({ billing: readProBilling(raw) }).edit, '旧文書は決済確認情報の移行前には付与しない');
assert(access({ billing: readProBilling({ ...raw, entitlement: billing().entitlement }) }).edit, '旧文書は確認情報の追記で復旧する');
assert(!access({ billing: billing({ status: 'past_due', entitlement: undefined }) }).edit, '初回未決済の past_due に猶予を与えない');
assert(!access({ billing: billing({ subscriptionId: 'sub_new' }) }).edit, '旧契約の決済実績を引き継がない');

assert(!canPurchasePro('fan'), 'ファンは購入不可');
assert(canPurchasePro('creator'), 'クリエイターは購入可');
assert(canPurchasePro(undefined), '種別の無い既存会員は購入可');

const previousAdminUids = process.env.ADMIN_UIDS;
process.env.ADMIN_UIDS = 'pro-check-admin';
try {
  const adminAccess = access({ uid: 'pro-check-admin', billing: null, suspended: true, deletionPending: true });
  assert(adminAccess.edit && adminAccess.show, '管理者は契約なしでも利用可');
  assert(!access({ uid: 'pro-check-user', billing: null }).edit, '無料会員は利用不可');
  const board = (overrides: Partial<PhotoBoardAccessInput> = {}) =>
    photoBoardAccess({
      uid: 'pro-check-user',
      billing: billing(),
      approvedPriceIds,
      now: mid,
      suspended: false,
      deletionPending: false,
      accountKind: 'creator',
      ...overrides,
    });
  assert(photoBoardAccess({ uid: 'pro-check-admin', billing: null, now: mid, suspended: true, deletionPending: true }).edit, 'PHOTO BOARDは管理者が使える');
  assert(board().edit && board().show, '有効なPRO会員はPHOTO BOARDを使える');
  assert(board(sample).edit && board(sample).show, '指定サンプルは有料ブロックを利用可');
  assert(!board({ ...sample, accountKind: 'fan' }).edit, 'サンプルでもファン種別は不可');
  assert(!board({ ...sample, sampleAccessEnabled: false }).show, 'サンプルの機能停止時は非表示');
  assert(!board({ billing: null }).edit && !board({ billing: null }).show, '無料会員はPHOTO BOARDを使えない');
  assert(!board({ uid: null }).show, '未ログインの所有者は公開しない');
  assert(!board({ billing: billing({ status: 'canceled' }) }).show, '解約後の期間終了は非表示');
  assert(board({ billing: billing({ status: 'active', cancelAtPeriodEnd: true }) }).show, '解約予約中の期間内は表示する');
  assert(board({ billing: billing({ status: 'active' }), now: end }).show === false, '期間終了の active は非表示');
  assert(board({ billing: billing({ status: 'active' }), now: end }).edit === false, '期間終了後は編集不可');
  assert(board({ accountKind: 'fan' }).edit === false && board({ accountKind: 'fan' }).show === false, 'ファンは公開プロフィールまで追加不可');
  assert(!board({ suspended: true }).edit, '停止中はPHOTO BOARDを使えない');
  assert(!board({ deletionPending: true }).show, '退会処理中はPHOTO BOARDを出さない');
  assert(
    photoBoardAccess({ uid: 'pro-check-admin', billing: null, now: mid, suspended: false, deletionPending: false, accountKind: 'fan' }).edit,
    '管理者はファン種別でも使える'
  );
  const kept = sectionOrderForPhotoBoardSave(['Bio', 'PhotoBoard'], ['Bio'], false);
  assert(Array.isArray(kept) && kept.includes('PhotoBoard') && kept.includes('Bio'), '契約終了でも配置を残す');
  const blocked = sectionOrderForPhotoBoardSave(['Bio'], ['Bio', 'PhotoBoard'], false);
  assert(Array.isArray(blocked) && !blocked.includes('PhotoBoard') && blocked.includes('Bio'), '無権限ではPHOTO BOARDを並びへ足さない');
  const restored = sectionOrderForPhotoBoardSave(['Bio', 'PhotoBoard'], ['Bio', 'PhotoBoard'], true);
  assert(Array.isArray(restored) && restored.includes('PhotoBoard'), '再加入の編集では配置をそのまま保存できる');
  assert(photoBoardBilling(billing(), false) === null, '実決済のない環境では契約を見ない');
  assert(photoBoardBilling(billing(), true)?.status === 'active', '実決済のある環境では契約を使う');
  assert(photoBoardUsesContract(undefined, true) === false, 'フラグ未設定ではPHOTO BOARDの契約を見ない');
  assert(photoBoardUsesContract('1', false) === false, '決済環境が閉じているときはPHOTO BOARDの契約を見ない');
  assert(photoBoardUsesContract('1', true) === true, 'フラグと決済環境が揃うとPHOTO BOARDの契約を使う');
  const production = proReleaseAllowed({ projectId: 'procom-fea80', secret: 'sk_live_example' });
  const off = photoBoardUsesContract('0', production);
  const on = photoBoardUsesContract('1', production);
  assert(!off && on, '本番では会員フラグ0・1でPHOTO BOARDの契約利用を切り替える');
  const profile = {
    isPublic: true,
    settings: { sectionOrder: ['Bio', 'PhotoBoard', 'Calendar'], blockLayoutVersion: 1 },
    photoBoard: { items: [{ imageUrl: 'https://example.com/board-private.jpg', memo: 'board-private-memo', x: 123 }] },
  };
  const adminUid = 'pro-check-admin';
  assert(photoBoardViewerAccess(adminUid, adminUid, adminAccess, false, profile).edit, 'OFF: 管理者本人だけ編集できる');
  assert(photoBoardViewerAccess(adminUid, adminUid, adminAccess, false, profile).show, 'OFF: 管理者本人には表示する');
  assert(!photoBoardViewerAccess(adminUid, null, adminAccess, false, profile).show, 'OFF: 匿名には表示しない');
  assert(!photoBoardViewerAccess(adminUid, 'other', adminAccess, false, profile).show, 'OFF: 別ユーザーには表示しない');
  const disabledAccess = board({ billing: photoBoardBilling(billing(), off) });
  assert(!photoBoardViewerAccess('owner', 'owner', disabledAccess, off, profile).show, 'OFF: PRO本人も使えない');
  assert(!photoBoardViewerAccess('owner', 'owner', board({ billing: null }), false, profile).edit, 'OFF: 無料本人も使えない');
  const enabledAccess = board({ billing: photoBoardBilling(billing(), on) });
  assert(photoBoardViewerAccess(adminUid, adminUid, adminAccess, on, profile).edit, 'ON: 管理者本人は編集できる');
  assert(photoBoardViewerAccess('owner', 'owner', enabledAccess, on, profile).edit, 'ON: PRO本人は編集できる');
  assert(photoBoardViewerAccess(sampleUid, null, board(sample), on, profile).show, 'サンプルの公開ブロックを匿名閲覧可');
  assert(!photoBoardViewerAccess(sampleUid, null, board(sample), off, profile).show, '公開停止スイッチは維持');
  assert(!photoBoardViewerAccess(sampleUid, null, board(sample), on, { ...profile, isPublic: false }).show, '非公開設定を維持');
  const visitor = photoBoardViewerAccess('owner', null, enabledAccess, on, profile);
  assert(visitor.show && !visitor.edit, 'ON: 匿名は公開ボードを表示できる');
  const other = photoBoardViewerAccess('owner', 'other', enabledAccess, on, profile);
  assert(other.show && !other.edit, 'ON: 別ユーザーは公開ボードを閲覧のみできる');
  assert(!photoBoardViewerAccess('owner', null, board({ billing: null }), on, profile).show, 'ON: 無料の所有者のボードは表示しない');
  assert(!photoBoardViewerAccess('owner', null, board(), true, { ...profile, isPublic: false }).show, 'ON: 非公開プロフィールは表示しない');
  assert(!photoBoardViewerAccess('owner', null, board({ now: end }), true, profile).show, 'ON: 契約終了後は表示しない');
  assert(!photoBoardViewerAccess('owner', null, board({ suspended: true }), true, profile).show, 'ON: 停止中は表示しない');
  const hidden = JSON.stringify(hidePhotoBoard(profile));
  assert(!hidden.includes('board-private') && !hidden.includes('PhotoBoard') && !hidden.includes('"x":123'), '非表示のペイロードに写真・メモ・配置を含まない');
  assert(hidden.includes('Bio') && hidden.includes('Calendar'), '他のブロックの配置を保持する');
  assert(profile.photoBoard.items.length === 1 && profile.settings.sectionOrder[1] === 'PhotoBoard', 'サニタイズは保存元のデータを変更しない');
} finally {
  if (previousAdminUids === undefined) delete process.env.ADMIN_UIDS;
  else process.env.ADMIN_UIDS = previousAdminUids;
}

const photoAccess = read('app/lib/photoBoardAccess.ts');
const server = read('app/lib/proBillingServer.ts');
const imageRoute = read('app/lib/blockImageServer.ts');
assert(read('app/api/photo-board/image/route.ts').includes("blockImageHandlers('PhotoBoard')"), 'PHOTO BOARD用の権限を指定する');
const userRoute = read('app/api/user/[uid]/route.ts');
const page = read('app/user/[uid]/page.tsx');
const pkg = read('package.json');

assert(photoAccess.includes('paidBlockAccess('), 'PHOTO BOARDは共通権限を使う');
assert(!photoAccess.includes('isAdmin:') && !photoAccess.includes('body.isAdmin'), 'クライアントの管理者フラグは見ない');
assert(read('app/lib/photoBoardAccessServer.ts').includes('sampleAccessEnabled: useContract && user.exists'), 'サンプル特例は既存フラグと実在アカウントに限定');
assert(read('app/lib/photoBoardAccessServer.ts').includes('photoBoardBilling'), '実決済のない環境では契約を渡さない');
assert(imageRoute.includes('readPhotoBoardAccess'), '画像APIはサーバー側の権限を見る');
assert(imageRoute.includes('status: 403'), '画像APIは無権限を403にする');
assert(userRoute.includes('readPhotoBoardAccess'), '保存APIはサーバー側の権限を見る');
assert(userRoute.includes('sectionOrderForPhotoBoardSave'), '保存APIは無権限の並び追加を止める');
assert(page.includes('photoBoardProfileForViewer') && userRoute.includes('photoBoardProfileForViewer'), 'ページとAPIは同じ公開判定とサニタイズを使う');
assert(server.includes("import 'server-only'"), '契約の読み取りはサーバー専用');
assert(!server.includes('.set(') && !server.includes('.update(') && !server.includes('.create('), '契約文書は書かない');
assert(pkg.includes('"stripe"'), 'Stripe SDKを依存に入れる');
assert(!imageRoute.includes('stripe') && !userRoute.includes('stripe'), '画像と保存APIはStripeを使わない');

console.log('pro-access-check ok');
