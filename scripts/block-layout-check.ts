/**
 * ブロック配置の純関数検査。Firestore には接続しない。
 * 実行: npx tsx scripts/block-layout-check.ts
 */
import {
  availableBlocksInCategory,
  BLOCK_ADD_CATEGORIES,
  blockAddCategoryCoverage,
} from '@/lib/blockAddCategories';
import { activeSnsLinks, SNS_LINK_SERVICES, validateSnsLinks } from '@/lib/snsLinks';
import { canReadBannerLinks } from '@/lib/bannerVisibility';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bioDraftFromEdit,
  parseTenQuestions,
  serializeTenQuestions,
  TEN_QUESTIONS,
} from '@/lib/bioQuestions';
import {
  activateBlockLayout,
  addBlock,
  availableBlocks,
  blockLayoutMode,
  BLOCK_LABELS,
  BLOCK_LAYOUT_VERSION,
  BLOCK_TYPES,
  comparableLayoutFields,
  DEFAULT_SECTION_ORDER,
  editBlockPlacement,
  filterSectionOrderByAccess,
  FREE_BLOCK_LIMIT,
  isBlockPlaced,
  layoutFieldsForSave,
  legacyPlacementOverride,
  mergeProfileSettings,
  moveBlock,
  placedBlocks,
  placementRequiresPro,
  removeBlock,
  resolveSectionOrder,
  resolveVisibleSectionOrder,
  sectionOrderDraftFromReorder,
  showsFixedCalendar,
} from '@/lib/blockLayout';
import { meaningfulProfileChanged, nextContentStamp } from '@/lib/profileContent';
import { initialNewUserProfile } from '@/lib/registration';
import {
  buildProfileDocumentTitle,
  buildProfileMetaDescription,
  isProfilePublic,
  visibleProfileBio,
} from '@/lib/userSeo';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function same(actual: unknown, expected: unknown, message: string): void {
  assert(JSON.stringify(actual) === JSON.stringify(expected), message);
}

const HISTORICAL_DEFAULT = [
  'YouTube',
  'X',
  'Instagram',
  'TikTok',
  'Facebook',
  'BannerLinks',
  'AppProjects',
  'SNSButtons',
];

const content = {
  manualYouTubeUrls: ['https://youtu.be/abcdefghijk'],
  tiktokUrls: ['https://www.tiktok.com/@name/video/1'],
  xUsername: 'name',
};
const contentBefore = JSON.stringify(content);

same([...DEFAULT_SECTION_ORDER], HISTORICAL_DEFAULT, '既定順は従来の8セクション');

assert(FREE_BLOCK_LIMIT === 8, '無料会員の上限は8個');
const initial = initialNewUserProfile('テスト').settings;
same(placedBlocks(initial), ['Bio'], '登録時の自己紹介は1個');
same(placedBlocks({ ...initial, sectionOrder: [] }), ['Bio'], '自動補完した自己紹介も1個');
const detached = editBlockPlacement(initial, { op: 'remove', block: 'Bio' });
const afterRemoval = mergeProfileSettings(initial, detached);
same(placedBlocks(afterRemoval), [], '自己紹介を外して保存したら補完せず0個');
const reattached = editBlockPlacement(afterRemoval, { op: 'add', block: 'Bio' });
same(placedBlocks(mergeProfileSettings(afterRemoval, reattached)), ['Bio'], '自己紹介を再追加して保存したら1個');

const eight = placedBlocks({ blockLayoutVersion: 1, calendarLayout: 'section', sectionOrder: ['Bio', ...HISTORICAL_DEFAULT.slice(0, 7)] });
const seven = eight.slice(0, 7);
const nine = placedBlocks({ calendarLayout: 'section' }); // 旧形式の既定順と補完された自己紹介
assert(nine.length === 9 && eight.length === 8, '補完された配置も総数に含める');
assert(!placementRequiresPro(seven, eight), '7→8個は無料で追加可能');
assert(placementRequiresPro(eight, nine), '9個目はPROのみ');
assert(!placementRequiresPro(nine, [...nine].reverse()), '超過中も既存の編集・並べ替えは可能');
assert(!placementRequiresPro([...nine, 'FAQ'], nine), '超過中も削除可能');
assert(placementRequiresPro(nine, [...eight, 'Calendar']), '超過したままの入れ替えは禁止');
assert(placementRequiresPro(nine, [...eight, 'X']), '旧形式での複製による入れ替えは禁止');
assert(!placementRequiresPro(nine, [...seven, 'Calendar']), '7個まで外した後は同じ保存で再追加可能');
const freeAccess = { photoBoardVisible: false, calendarProVisible: true };
const retained = { blockLayoutVersion: 1, calendarLayout: 'section', sectionOrder: ['PhotoBoard'], bioDismissed: true };
const freeBlocks = (order: string[]) =>
  filterSectionOrderByAccess(placedBlocks({ ...retained, sectionOrder: order }), freeAccess);
same(freeBlocks(retained.sectionOrder), [], '自己紹介を外し、非表示のPHOTO BOARDだけが残る場合は0個');
same(filterSectionOrderByAccess(placedBlocks(retained), { ...freeAccess, photoBoardVisible: true }),
  ['PhotoBoard'], '権限が戻れば保持した配置が表示される');
same(freeBlocks(['PhotoBoard', 'FAQ', 'Countdown', 'GalleryPro', 'MusicPro', 'ServiceMenu', 'CalendarPro', 'Bio']),
  ['CalendarPro', 'Bio'], '表示可能なLIVE CALENDARと自己紹介は数える');
const freeEight = freeBlocks(['PhotoBoard', ...HISTORICAL_DEFAULT]);
same(freeEight, HISTORICAL_DEFAULT, '非表示の有料配置があっても8枠使える');
assert(!placementRequiresPro(freeBlocks(['PhotoBoard', ...seven]), freeBlocks(['PhotoBoard', ...eight])), '表示中の8個目は追加可能');
assert(placementRequiresPro(freeEight, freeBlocks([...freeEight, 'Calendar', 'PhotoBoard'])), '表示中の9個目は拒否');

assert(blockLayoutMode(undefined) === 'legacy', 'version 未設定は旧形式');
assert(blockLayoutMode(1) === 'v1', 'version 1 は新形式');
assert(blockLayoutMode(null) === 'unsupported', 'null は未設定と区別する');
assert(blockLayoutMode('1') === 'unsupported', '文字列の 1 は新形式にしない');
assert(blockLayoutMode(2) === 'unsupported', '未知バージョンは変換しない');

same(resolveSectionOrder(undefined, undefined), HISTORICAL_DEFAULT, '旧形式で sectionOrder 未設定は既定順');
same(resolveSectionOrder([], undefined), HISTORICAL_DEFAULT, '旧形式の空配列は未設定と同じ既定順');
same(
  resolveSectionOrder(['SNSButtons', 'YouTube', 'AppProjects'], undefined),
  ['SNSButtons', 'YouTube', 'AppProjects'],
  '旧形式で AppProjects がある並びはそのまま'
);
same(
  resolveSectionOrder(
    ['YouTube', 'X', 'Instagram', 'TikTok', 'Facebook', 'BannerLinks', 'SNSButtons'],
    undefined
  ),
  HISTORICAL_DEFAULT,
  '旧形式で AppProjects が無いときは SNSButtons の直前'
);
same(resolveSectionOrder(['YouTube', 'X'], undefined), ['YouTube', 'X', 'AppProjects'], 'SNSButtons が無ければ末尾に補完');
same(
  resolveSectionOrder(['YouTube', 'YouTube', 'X'], undefined),
  ['YouTube', 'YouTube', 'X', 'AppProjects'],
  '旧形式は重複キーを残す'
);

same(resolveSectionOrder(HISTORICAL_DEFAULT, 1), HISTORICAL_DEFAULT, '新形式の全8セクション');
const three = ['TikTok', 'BannerLinks', 'X'];
same(resolveSectionOrder(three, 1), three, '新形式は指定した3件だけ');
same(resolveSectionOrder([], 1), [], '新形式の空配列は全削除');
same(resolveSectionOrder(undefined, 1), [], '新形式で sectionOrder が無くても既定順を足さない');
same(
  resolveSectionOrder(['YouTube', 'SNSButtons'], 1),
  ['YouTube', 'SNSButtons'],
  '新形式は削除済み AppProjects を補完しない'
);
same(
  resolveSectionOrder(['YouTube', 'YouTube', 'X', 'Nope'], 1),
  ['YouTube', 'X'],
  '新形式は重複と不明キーを落とす'
);

same(resolveSectionOrder(['YouTube', 'Foo', 'SNSButtons'], 2), ['YouTube', 'SNSButtons'], '未対応バージョンは既知キーだけを表示する');
same(resolveSectionOrder([], 2), [], '未対応バージョンの空配列を既定順に戻さない');
same(resolveSectionOrder(undefined, 2), [], '未対応バージョンに既定順を補完しない');
assert(activateBlockLayout(['YouTube'], 2) === null, '未対応バージョンは新形式へ変換しない');
assert(sectionOrderDraftFromReorder(['X', 'YouTube'], 2) === null, '未対応バージョンの並び替えは保存しない');

const legacyVisible = resolveSectionOrder(['YouTube', 'SNSButtons'], undefined);
const activated = activateBlockLayout(['YouTube', 'SNSButtons'], undefined);
assert(activated?.blockLayoutVersion === 1, '明示的な有効化だけが version 1 を作る');
same(activated?.sectionOrder, legacyVisible, '有効化しても旧形式の表示順は変わらない');
same(resolveSectionOrder(activated?.sectionOrder, 1), legacyVisible, '有効化後も同じ順で読める');
assert(
  JSON.stringify(resolveSectionOrder(['YouTube', 'SNSButtons'], undefined)) !==
    JSON.stringify(resolveSectionOrder(['YouTube', 'SNSButtons'], 1)),
  '読み取り時に version を足すと旧表示が変わる'
);

const removed = removeBlock(['YouTube', 'X', 'TikTok'], 'YouTube');
same(removed, ['X', 'TikTok'], 'YouTube を配置から外す');
assert(JSON.stringify(content) === contentBefore, '削除しても動画 URL などのデータ関数は内容を受け取らない');
const restored = addBlock(removed, 'YouTube', 0);
same(restored, ['YouTube', 'X', 'TikTok'], '再追加で同じ種類を戻せる');
same(addBlock(restored, 'YouTube'), restored, '同じブロックは重複追加しない');
same(addBlock(['X'], 'Twitch'), ['X'], '不明なキーは追加しない');
same(addBlock(['X'], 'YouTube', 0), ['YouTube', 'X'], '追加位置を指定できる');
same(
  editBlockPlacement(
    { blockLayoutVersion: 1, sectionOrder: ['Instagram', 'TikTok'] },
    { op: 'add', block: 'YouTube', index: 1 }
  )?.sectionOrder,
  ['Instagram', 'YouTube', 'TikTok'],
  '追加と挿入位置を1回で反映する'
);
same(
  editBlockPlacement(
    { sectionOrder: ['TikTok', 'Instagram'] },
    { op: 'add', block: 'YouTube', index: 1 }
  )?.sectionOrder,
  ['TikTok', 'YouTube', 'Instagram', 'AppProjects'],
  '旧形式への挿入は表示順を固定してから指定位置へ入れる'
);
assert(
  editBlockPlacement(
    { sectionOrder: ['TikTok', 'Instagram'] },
    { op: 'add', block: 'YouTube', index: 0 }
  )?.blockLayoutVersion === 1,
  '挿入追加でも旧形式は明示操作のときだけ version 1 になる'
);
assert(
  editBlockPlacement({ blockLayoutVersion: 2, sectionOrder: ['TikTok'] }, { op: 'add', block: 'YouTube', index: 0 }) ===
    null,
  '未対応バージョンでは挿入追加しない'
);
same(addBlock(['X'], 'YouTube', 99), ['X', 'YouTube'], '範囲外の追加位置は末尾');

same(moveBlock(['YouTube', 'X', 'Instagram'], 'YouTube', 2), ['X', 'Instagram', 'YouTube'], '指定位置へ移動する');
same(moveBlock(['YouTube', 'X'], 'YouTube', 99), ['X', 'YouTube'], '範囲外の移動は端に収める');
same(moveBlock(['YouTube', 'X'], 'YouTube', -5), ['YouTube', 'X'], '負の位置で先頭にあるキーは動かさない');
same(moveBlock(['YouTube', 'X'], 'YouTube', Number.NaN), ['YouTube', 'X'], '不正な位置では動かさない');
same(moveBlock(['YouTube'], 'Nope', 0), ['YouTube'], '不明なキーは移動しない');
same(moveBlock(['YouTube', 'X'], 'TikTok', 0), ['YouTube', 'X'], '未配置のキーは挿入しない');

assert(isBlockPlaced(['YouTube', 'X'], 'YouTube'), '配置済みを判定できる');
assert(!isBlockPlaced(['YouTube'], 'X'), '未配置を判定できる');
assert(!isBlockPlaced(['YouTube', 'Foo'], 'Foo'), '不明なキーは配置済みにしない');
same(
  availableBlocks(['YouTube', 'X']),
  ['Instagram', 'TikTok', 'Facebook', 'SNSLinks', 'Bio', 'BannerLinks', 'AppProjects', 'SNSButtons', 'Calendar', 'CalendarPro', 'Countdown', 'Countdown2', 'Countdown3', 'ProductGallery', 'BaseProducts', 'StoresProducts', 'ServiceMenu', 'FAQ', 'WORKS', 'PhotoBoard', 'GalleryPro', 'Music', 'MusicPro'],
  '未配置の種類だけを返す'
);
same(
  availableBlocks(HISTORICAL_DEFAULT),
  ['SNSLinks', 'Bio', 'Calendar', 'CalendarPro', 'Countdown', 'Countdown2', 'Countdown3', 'ProductGallery', 'BaseProducts', 'StoresProducts', 'ServiceMenu', 'FAQ', 'WORKS', 'PhotoBoard', 'GalleryPro', 'Music', 'MusicPro'],
  '従来の8件が配置済みでも自己紹介とカレンダーと商品系は明示追加できる'
);

same(addBlock(['SNSLinks'], 'SNSLinks'), ['SNSLinks'], 'SNS LINKSは1件まで');
assert(!!validateSnsLinks({}, ['SNSLinks', 'SNSLinks']), 'SNS LINKSの重複保存を拒否');
assert(!validateSnsLinks({ x: '' }, ['SNSLinks']), 'SNS LINKSの未入力は許可');
same(
  SNS_LINK_SERVICES.map(service => service.id),
  ['x', 'threads', 'instagram', 'youtube', 'line', 'note', 'facebook'],
  'SNS LINKSの対応サービスと表示順'
);
const previousLinks = { x: 'https://x.com/example', tiktok: '', twitch: '', bluesky: '' };
same(activeSnsLinks(previousLinks), { x: previousLinks.x }, '旧データから対応中のURLだけを引き継ぐ');
for (const id of ['discord', 'pinterest', 'twitcasting', 'tiktok', 'twitch', 'bluesky']) {
  assert(!!validateSnsLinks({ [id]: '' }, ['SNSLinks']), '対象外のSNSは受け付けない ' + id);
}
for (const service of SNS_LINK_SERVICES) {
  const url = 'https://' + service.hosts[0] + '/example';
  assert(!validateSnsLinks({ [service.id]: url }, ['SNSLinks']), service.name);
}
for (const note of ['http://note.com/user', 'https://note.com.evil.test', 'https://note.com@evil.test',
  'https://evil.test@note.com', 'https://note.jp/user', 'https://note.com:8443/user']) {
  assert(!!validateSnsLinks({ note }, ['SNSLinks']), '不正なnote URLを拒否 ' + note);
}
for (const x of ['http://x.com', 'https://x.com.evil.test', 'https://x.com@evil.test',
  'https://evil.test@x.com', 'https://instagram.com', 'javascript:alert(1)', 'https://x.com:8443', 1]) {
  assert(!!validateSnsLinks({ x }, ['SNSLinks']), '不正なSNS URLを拒否 ' + x);
}

const categoryCoverage = blockAddCategoryCoverage();
same(categoryCoverage.missing, [], '全ブロックがいずれかの追加カテゴリに属する');
same(categoryCoverage.duplicate, [], '同じブロックを複数カテゴリに入れない');
assert(
  new Set(BLOCK_ADD_CATEGORIES.map((category) => category.id)).size === BLOCK_ADD_CATEGORIES.length,
  'カテゴリIDは重複しない'
);
same(
  BLOCK_ADD_CATEGORIES.map((category) => category.label),
  ['SNS', 'リンク・紹介', 'イベント', 'SHOP', '画像・作品', 'MUSIC・VOICE'],
  '追加画面のカテゴリ順'
);
assert(
  BLOCK_ADD_CATEGORIES.every((category) => category.description.length > 0),
  'カテゴリに説明がある'
);
same(
  BLOCK_ADD_CATEGORIES.flatMap((category) => [...category.blocks]),
  [...BLOCK_TYPES.filter(id => id !== 'WORKS' && id !== 'FAQ')].flatMap(id =>
    id === 'SNSButtons' ? [id, 'WORKS', 'FAQ'] : [id]),
  '活動実績とFAQはリンク・紹介に並べ、他のブロックは定義順'
);
same(
  availableBlocksInCategory(BLOCK_ADD_CATEGORIES[0].blocks, availableBlocks(['YouTube', 'X'])),
  ['Instagram', 'TikTok', 'Facebook', 'SNSLinks'],
  '追加済みのSNSはカテゴリ内に出さない'
);
same(
  availableBlocksInCategory(BLOCK_ADD_CATEGORIES[2].blocks, ['Calendar']),
  ['Calendar'],
  'LIVE CALENDARを追加できない場合もEVENT CALENDARを追加できる'
);
same(
  availableBlocksInCategory(BLOCK_ADD_CATEGORIES[2].blocks, availableBlocks(['Calendar'])),
  ['CalendarPro', 'Countdown', 'Countdown2', 'Countdown3'],
  '配置済みの旧カレンダーを維持し、追加候補に LIVE CALENDAR を表示する'
);

const settings = {
  showYouTube: false,
  showX: true,
  blockLayoutVersion: 1,
  sectionOrder: ['YouTube', 'X'],
};
const withoutYouTube = { ...settings, sectionOrder: removeBlock(settings.sectionOrder, 'YouTube') };
assert(withoutYouTube.showYouTube === false, '削除しても showYouTube は残る');
assert(withoutYouTube.showX === true, '削除しても他の表示フラグは残る');
assert(withoutYouTube.blockLayoutVersion === 1, '削除しても version は残る');
assert(JSON.stringify(content) === contentBefore, '追加と削除のあとでもコンテンツオブジェクトは同じ');

const legacySave = layoutFieldsForSave(
  { sectionOrder: ['X', 'YouTube'], showYouTube: false },
  HISTORICAL_DEFAULT
);
assert(!('blockLayoutVersion' in legacySave), '旧形式の保存で version を足さない');
same(legacySave.sectionOrder, ['X', 'YouTube'], '旧形式の保存は渡された並びを維持する');
const legacyMerged = mergeProfileSettings(
  { showYouTube: false, showX: true },
  { showYouTube: false, showX: true, ...legacySave }
);
assert(!('blockLayoutVersion' in legacyMerged), 'マージ後も旧形式のまま');
assert(legacyMerged.showYouTube === false && legacyMerged.showX === true, '通常保存で表示フラグを消さない');

const emptySave = layoutFieldsForSave({ sectionOrder: [], blockLayoutVersion: 1 }, HISTORICAL_DEFAULT);
same(emptySave.sectionOrder, [], '空配列を有効な保存値にする');
assert(emptySave.blockLayoutVersion === 1, 'version 1 を保存できる');
const emptyMerged = mergeProfileSettings(
  { sectionOrder: HISTORICAL_DEFAULT, showYouTube: false, blockLayoutVersion: 1 },
  emptySave
);
same(emptyMerged.sectionOrder, [], '再マージ後も空配列');
assert(emptyMerged.showYouTube === false, '空配列の保存で表示フラグは残る');
same(resolveSectionOrder(emptyMerged.sectionOrder, emptyMerged.blockLayoutVersion), [], '再取得後も全削除のまま');

const movedSettings = mergeProfileSettings(settings, {
  ...layoutFieldsForSave(
    { ...settings, sectionOrder: moveBlock(settings.sectionOrder, 'YouTube', 1) },
    HISTORICAL_DEFAULT
  ),
  showYouTube: false,
  showX: true,
});
same(movedSettings.sectionOrder, ['X', 'YouTube'], '保存と再マージのあとでも移動後の順');
assert(movedSettings.blockLayoutVersion === 1, '再マージ後も version 1');

const photoSave = mergeProfileSettings(
  { blockLayoutVersion: 1, sectionOrder: [], showYouTube: false },
  undefined
);
assert(photoSave.blockLayoutVersion === 1, 'settings を送らない保存でも version は残る');
same(photoSave.sectionOrder, [], 'settings を送らない保存でも空の配置は残る');
assert(photoSave.showYouTube === false, 'settings を送らない保存でも表示フラグは残る');

const rejected = mergeProfileSettings(
  { showYouTube: false, sectionOrder: ['X'] },
  { showYouTube: false, sectionOrder: ['X'], blockLayoutVersion: '1' }
);
assert(!('blockLayoutVersion' in rejected), '不正な version では新形式にしない');
const keptVersion = mergeProfileSettings(
  { blockLayoutVersion: 1, sectionOrder: ['X'], showYouTube: false },
  { blockLayoutVersion: null, sectionOrder: ['X'] }
);
assert(keptVersion.blockLayoutVersion === 1, '不正な version で既存の 1 を消さない');
assert(!('isPublic' in mergeProfileSettings({ showX: true }, { sectionOrder: ['X'] })), 'settings マージは isPublic を作らない');

function layoutKey(value: object | undefined, fallback: readonly string[]) {
  return JSON.stringify(comparableLayoutFields(layoutFieldsForSave(value, fallback)));
}

assert(
  layoutKey({ sectionOrder: ['YouTube'] }, HISTORICAL_DEFAULT) !==
    layoutKey({ sectionOrder: ['X'] }, HISTORICAL_DEFAULT),
  '並びの変更は未保存になる'
);
assert(
  layoutKey({ sectionOrder: ['YouTube'], blockLayoutVersion: 1 }, HISTORICAL_DEFAULT) !==
    layoutKey({ sectionOrder: ['YouTube'] }, HISTORICAL_DEFAULT),
  'version の違いも未保存になる'
);
assert(
  layoutKey({ sectionOrder: ['YouTube'], showYouTube: false }, HISTORICAL_DEFAULT) ===
    layoutKey({ sectionOrder: ['YouTube'], showYouTube: true }, HISTORICAL_DEFAULT),
  'レイアウト比較は表示フラグでは汚れない'
);
assert(
  layoutKey({ sectionOrder: ['YouTube'] }, HISTORICAL_DEFAULT) ===
    layoutKey({ sectionOrder: ['YouTube'] }, HISTORICAL_DEFAULT),
  '同じ並びは未保存にしない'
);

const profile = {
  name: '花',
  title: '歌手',
  bio: '紹介',
  isPublic: true,
  photos: [{ url: 'https://example.com/a.jpg' }],
  manualYouTubeUrls: content.manualYouTubeUrls,
  tiktokUrls: content.tiktokUrls,
  settings: { showYouTube: false, sectionOrder: ['YouTube', 'TikTok'] },
};
const layoutOnly = {
  ...profile,
  settings: { showYouTube: false, sectionOrder: [] as string[], blockLayoutVersion: 1 },
};
assert(!meaningfulProfileChanged(profile, layoutOnly), '配置だけの変更は内容の指紋を変えない');
assert(nextContentStamp(profile, layoutOnly, 1_700_000_000_000) === undefined, '配置だけでは更新時刻を進めない');
assert(
  meaningfulProfileChanged(profile, { ...profile, manualYouTubeUrls: [] }),
  '動画 URL を消した場合は内容の変更になる'
);
assert(
  buildProfileDocumentTitle(profile.name, profile.title) === buildProfileDocumentTitle(layoutOnly.name, layoutOnly.title),
  '配置を変えても title 用の名前と肩書きは同じ'
);
assert(isProfilePublic(profile) === isProfilePublic(layoutOnly), '配置を変えても公開判定は同じ');

same(
  sectionOrderDraftFromReorder(['SNSButtons', 'YouTube'], undefined),
  ['AppProjects', 'SNSButtons', 'YouTube'],
  '旧形式の並び替え結果には従来どおり SNSButtons の直前へ AppProjects を補完する'
);
same(
  sectionOrderDraftFromReorder(['SNSButtons', 'YouTube'], 1),
  ['SNSButtons', 'YouTube'],
  '新形式の並び替え結果は補完しない'
);

const legacySettings = { showYouTube: false, sectionOrder: ['YouTube', 'X'] as string[] };
assert(editBlockPlacement(undefined, { op: 'remove', block: 'YouTube' })?.blockLayoutVersion === 1, '未設定のプロフィールは追加・削除のときだけ version 1 になる');
assert(resolveSectionOrder(undefined, undefined).includes('YouTube'), '読み込みだけでは YouTube を外さない');
const removedYouTube = editBlockPlacement(legacySettings, { op: 'remove', block: 'YouTube' });
assert(removedYouTube?.blockLayoutVersion === 1, 'ブロックを外すと version 1 になる');
same(removedYouTube?.sectionOrder, ['X', 'AppProjects'], '外したキーは補完されない');
assert(legacySettings.showYouTube === false, '取り外し関数は表示フラグを変えない');
assert(JSON.stringify(content) === contentBefore, '取り外し関数は動画 URL を受け取らない');
const discarded = legacySettings;
assert(discarded.sectionOrder.includes('YouTube') && !('blockLayoutVersion' in discarded), '結果を採用しなければ旧形式のまま');

let added = editBlockPlacement({ blockLayoutVersion: 1, sectionOrder: [] }, { op: 'add', block: 'YouTube' });
for (const block of HISTORICAL_DEFAULT) {
  if (block === 'YouTube') continue;
  added = editBlockPlacement(added ?? undefined, { op: 'add', block });
}
same(added?.sectionOrder, [...HISTORICAL_DEFAULT], '空の新形式から従来の8種類を追加できる');
same(
  editBlockPlacement(added ?? undefined, { op: 'add', block: 'YouTube' })?.sectionOrder,
  [...HISTORICAL_DEFAULT],
  '同じ種類は2個にならない'
);
assert(!resolveSectionOrder(undefined, undefined).includes('Calendar'), '旧形式の既定順にカレンダーを足さない');
assert(!resolveSectionOrder([...HISTORICAL_DEFAULT], 1).includes('Calendar'), '新形式の既存順にカレンダーを足さない');
assert(showsFixedCalendar(undefined, HISTORICAL_DEFAULT), '配置フラグが無い旧表示は先頭補完のカレンダー');
assert(showsFixedCalendar(undefined, []), '配置フラグが無い空の新形式も先頭補完のカレンダー');
assert(!showsFixedCalendar('section', HISTORICAL_DEFAULT), '独立化後に外したカレンダーはカード内へ戻さない');
assert(!showsFixedCalendar('section', ['YouTube', 'Calendar']), '独立ブロックとカード内を同時に出さない');
assert(!showsFixedCalendar(undefined, ['YouTube', 'Calendar']), '並びにあるカレンダーはカード内に出さない');
same(
  editBlockPlacement({ blockLayoutVersion: 1, sectionOrder: [...HISTORICAL_DEFAULT] }, { op: 'add', block: 'Calendar', index: 1 })
    ?.sectionOrder,
  ['YouTube', 'Calendar', 'X', 'Instagram', 'TikTok', 'Facebook', 'BannerLinks', 'AppProjects', 'SNSButtons'],
  'カレンダーを指定位置へ追加できる'
);
same(
  editBlockPlacement({ blockLayoutVersion: 1, sectionOrder: ['YouTube', 'Calendar'] }, { op: 'remove', block: 'Calendar' })
    ?.sectionOrder,
  ['YouTube'],
  'カレンダーを外しても他の並びと予定用フィールドは関数が触らない'
);
const placedAgain = editBlockPlacement(removedYouTube ?? undefined, { op: 'add', block: 'YouTube' });
assert(placedAgain?.sectionOrder.includes('YouTube') === true, '外したブロックを再追加できる');
assert(placedAgain?.blockLayoutVersion === 1, '再追加後も version 1');

let cleared = editBlockPlacement({ blockLayoutVersion: 1, sectionOrder: [...BLOCK_TYPES] }, { op: 'remove', block: BLOCK_TYPES[0] });
for (const block of BLOCK_TYPES.slice(1)) {
  cleared = editBlockPlacement(cleared ?? undefined, { op: 'remove', block });
}
same(cleared?.sectionOrder, [], 'すべてのブロックを外せる');
same(resolveSectionOrder(cleared?.sectionOrder, 1), [], '保存後の再読込でも外したブロックは戻らない');
assert(editBlockPlacement({ blockLayoutVersion: 2, sectionOrder: ['YouTube'] }, { op: 'remove', block: 'YouTube' }) === null, '未対応バージョンでは追加・削除しない');
assert(
  sectionOrderDraftFromReorder(['X', 'YouTube'], undefined) !== null &&
    !('blockLayoutVersion' in (legacySettings as object)),
  '並び替えだけでは version を作らない'
);

const noisy = mergeProfileSettings(
  { blockLayoutVersion: 1, sectionOrder: ['YouTube', 'Nope', 'YouTube'], showYouTube: false },
  { blockLayoutVersion: 1, sectionOrder: ['YouTube', 'Nope', 'YouTube'], showYouTube: false }
);
same(noisy.sectionOrder, ['YouTube'], '新形式の保存では重複と不明キーを落とす');
assert(noisy.showYouTube === false, '検証後も表示フラグは残る');
const legacyNoisy = mergeProfileSettings(
  { sectionOrder: ['YouTube', 'YouTube'], showX: true },
  { sectionOrder: ['YouTube', 'YouTube'], showX: true }
);
same(legacyNoisy.sectionOrder, ['YouTube', 'YouTube'], '旧形式の保存では重複を落とさない');
assert(!('blockLayoutVersion' in legacyNoisy), '旧形式の保存検証で version を足さない');

const fixed = {
  sectionOrder: ['X', 'YouTube', 'X', 'SNSButtons'], showYouTube: false,
};
const fixedBefore = JSON.stringify(fixed);
const fixedOrder = placedBlocks(fixed);
same(fixedOrder, ['Calendar', 'Bio', 'X', 'AppProjects', 'SNSButtons'], '旧固定枠を自己紹介の前に置き、旧OFFと重複を除外');
assert(!availableBlocks(fixedOrder).includes('Calendar'), '固定枠は追加候補に出さない');
same(placedBlocks({ blockLayoutVersion: 1, sectionOrder: [], bioDismissed: true }), ['Calendar'], '固定枠だけの既存ユーザー');
same(placedBlocks({ sectionOrder: ['X', 'Calendar', 'Bio', 'Calendar'] }), ['X', 'Calendar', 'Bio', 'AppProjects'], '旧形式でも明示位置は維持');
same(placedBlocks({ blockLayoutVersion: 1, sectionOrder: ['X', 'Calendar'], calendarLayout: 'section' }),
  ['Bio', 'X', 'Calendar'], '現行形式の位置は維持');
const movedFixed = mergeProfileSettings(fixed, {
  sectionOrder: sectionOrderDraftFromReorder(['Bio', 'X', 'Calendar', 'AppProjects', 'SNSButtons'], undefined),
  blockLayoutVersion: 1, calendarLayout: 'section',
});
same(placedBlocks(movedFixed), ['Bio', 'X', 'Calendar', 'AppProjects', 'SNSButtons'], '移動保存後の順番');
const detachedFixed = mergeProfileSettings(movedFixed,
  editBlockPlacement(movedFixed, { op: 'remove', block: 'Calendar' }));
same(placedBlocks(detachedFixed), ['Bio', 'X', 'AppProjects', 'SNSButtons'], '削除後は固定枠を補完しない');
const addedFixed = mergeProfileSettings(detachedFixed,
  editBlockPlacement(detachedFixed, { op: 'add', block: 'Calendar', index: 1 }));
same(placedBlocks(addedFixed), ['Bio', 'Calendar', 'X', 'AppProjects', 'SNSButtons'], '再追加した位置を維持');
assert(JSON.stringify(fixed) === fixedBefore, '旧データは読み取りで変更しない');
assert(!placementRequiresPro(placedBlocks({}), placedBlocks({}).reverse()), '旧固定枠込みの上限超過でも並び替えできる');

const freshLayout = { blockLayoutVersion: 1, sectionOrder: [] as string[], calendarLayout: 'section' as const };
same(resolveSectionOrder(freshLayout.sectionOrder, freshLayout.blockLayoutVersion), [], '新規の空配列は既定順にしない');
assert(!showsFixedCalendar(freshLayout.calendarLayout, freshLayout.sectionOrder), '新規の空配置では先頭補完のカレンダーを出さない');
assert(showsFixedCalendar(undefined, []), '配置フラグが無い既存の空配置は先頭補完のカレンダーのまま');
let freshAdded = editBlockPlacement(freshLayout, { op: 'add', block: 'YouTube' });
same(freshAdded?.sectionOrder, ['YouTube'], '空の新規配置へ1件だけ追加する');
freshAdded = editBlockPlacement(freshAdded ?? undefined, { op: 'add', block: 'X', index: 0 });
same(freshAdded?.sectionOrder, ['X', 'YouTube'], '2件目は指定位置へ追加する');
freshAdded = editBlockPlacement(freshAdded ?? undefined, { op: 'add', block: 'Calendar', index: 1 });
same(freshAdded?.sectionOrder, ['X', 'Calendar', 'YouTube'], 'Calendarは追加したときだけ入る');
const freshMoved = freshAdded
  ? { ...freshAdded, sectionOrder: moveBlock(freshAdded.sectionOrder, 'YouTube', 0) }
  : null;
same(freshMoved?.sectionOrder, ['YouTube', 'X', 'Calendar'], '追加後の並びを移動できる');
const freshRemoved = editBlockPlacement(freshMoved ?? undefined, { op: 'remove', block: 'X' });
same(freshRemoved?.sectionOrder, ['YouTube', 'Calendar'], '外したブロックは既定順で戻らない');
const freshCalendarOff = editBlockPlacement(freshRemoved ?? undefined, { op: 'remove', block: 'Calendar' });
same(freshCalendarOff?.sectionOrder, ['YouTube'], 'Calendarを外しても他のブロックは残る');
assert(
  !showsFixedCalendar('section', freshCalendarOff?.sectionOrder ?? []),
  'Calendarを外した新規配置ではカード内へ戻さない'
);
const freshSaved = mergeProfileSettings(
  freshLayout,
  layoutFieldsForSave(freshCalendarOff ?? undefined, HISTORICAL_DEFAULT)
);
same(freshSaved.sectionOrder, ['YouTube'], '保存と再マージ後も追加分だけ');
assert(freshSaved.blockLayoutVersion === 1, '保存後もversion 1');
assert(freshSaved.calendarLayout === 'section', '保存後も新規のカレンダーフラグを維持');
same(
  resolveSectionOrder(freshSaved.sectionOrder, freshSaved.blockLayoutVersion),
  ['YouTube'],
  '再読込でも既定ブロックを補完しない'
);

const legacyOrder = ['YouTube', 'X'];
same(
  resolveSectionOrder(legacyOrder, undefined),
  ['YouTube', 'X', 'AppProjects'],
  '保存用の並びには自己紹介を足さない'
);
same(
  resolveVisibleSectionOrder(legacyOrder, undefined, undefined),
  ['Bio', 'YouTube', 'X', 'AppProjects'],
  '解除記録が無い既存並びは表示時だけ自己紹介を先頭に補う'
);
same(
  resolveVisibleSectionOrder(legacyOrder, undefined, true),
  ['YouTube', 'X', 'AppProjects'],
  '解除済みの自己紹介は表示補完しない'
);
same(
  resolveVisibleSectionOrder(['TikTok', 'Bio', 'X'], 1, false),
  ['TikTok', 'Bio', 'X'],
  '配置済みの自己紹介は先頭へ重ねない'
);
same(resolveVisibleSectionOrder([], 1, undefined), ['Bio'], '空の新形式でも解除前は自己紹介を表示する');
same(resolveVisibleSectionOrder(['YouTube'], 1, true), ['YouTube'], '解除後の再読込では自己紹介を戻さない');
assert(!DEFAULT_SECTION_ORDER.includes('Bio'), '既定の保存順には自己紹介を入れない');
assert(BLOCK_LAYOUT_VERSION === 1, 'blockLayoutVersion は 1 のまま');

const removedBio = editBlockPlacement(
  { blockLayoutVersion: 1, sectionOrder: ['Bio', 'YouTube'] },
  { op: 'remove', block: 'Bio' }
);
same(removedBio?.sectionOrder, ['YouTube'], '自己紹介を外しても他の並びは残る');
assert(removedBio?.bioDismissed === true, '自己紹介の解除を記録する');
assert(removedBio?.blockLayoutVersion === 1, '自己紹介を外しても version 1');
const restoredBio = editBlockPlacement(removedBio ?? undefined, { op: 'add', block: 'Bio', index: 0 });
same(restoredBio?.sectionOrder, ['Bio', 'YouTube'], '自己紹介を再追加できる');
assert(restoredBio?.bioDismissed === false, '再追加で解除記録を消す');
assert(
  !meaningfulProfileChanged({ name: '花', title: '歌手', bio: '残す自己紹介' }, { name: '花', title: '歌手', bio: '残す自己紹介' }),
  '解除の前後で同じ自己紹介文は内容変更にならない'
);
assert(
  meaningfulProfileChanged({ bio: '残す自己紹介' }, { bio: '' }),
  '自己紹介文そのものを消した場合だけ内容変更になる'
);
same(moveBlock(['Bio', 'YouTube', 'X'], 'Bio', 2), ['YouTube', 'X', 'Bio'], '自己紹介を並び替えできる');
same(moveBlock(['YouTube', 'X'], 'YouTube', 1), ['X', 'YouTube'], '他のブロックの移動結果は変わらない');
same(
  sectionOrderDraftFromReorder(['Bio', 'X', 'YouTube'], 1),
  ['Bio', 'X', 'YouTube'],
  '自己紹介を含む並び替え結果を維持する'
);
const untouchedBio = layoutFieldsForSave(
  { sectionOrder: ['YouTube'], blockLayoutVersion: 1 },
  ['Bio', 'YouTube']
);
same(untouchedBio.sectionOrder, ['YouTube'], '補完した自己紹介を通常保存で書き戻さない');
assert(untouchedBio.blockLayoutVersion === 1, '通常保存でも version 1');
const dismissedSave = mergeProfileSettings(
  { blockLayoutVersion: 1, sectionOrder: ['YouTube'], showYouTube: false },
  { bioDismissed: true, sectionOrder: ['YouTube'] }
);
assert(dismissedSave.bioDismissed === true, '解除記録を保存できる');
same(dismissedSave.sectionOrder, ['YouTube'], '解除記録の保存で他の並びを変えない');
assert(dismissedSave.showYouTube === false, '解除記録の保存で表示フラグは残る');
const restoredSave = mergeProfileSettings(dismissedSave, { bioDismissed: false, sectionOrder: ['Bio', 'YouTube'] });
assert(restoredSave.bioDismissed === false, '再追加で保存済みの解除記録を消す');
same(restoredSave.sectionOrder, ['Bio', 'YouTube'], '再追加した自己紹介を並びへ戻す');
const rejectedDismiss = mergeProfileSettings(
  { blockLayoutVersion: 1, sectionOrder: ['YouTube'], bioDismissed: true },
  { bioDismissed: 'yes' }
);
assert(rejectedDismiss.bioDismissed === true, '不正な解除記録では既存の記録を残す');

assert(buildProfileDocumentTitle('花', '') === '花｜Procom', '肩書が空の title は従来どおり');
assert(buildProfileDocumentTitle('花', '歌手') === '花｜歌手｜Procom', '肩書ありの title は従来どおり');
assert(buildProfileDocumentTitle('花', '   ') === '花｜Procom', '空白だけの肩書は title に出さない');
assert(
  buildProfileMetaDescription('花', '', '紹介') === '花。紹介',
  '肩書が空でも説明に名前を含める'
);
assert(
  buildProfileMetaDescription('花', '   ', '') === '花のプロフィール',
  '肩書も自己紹介も空なら名前を含む説明にする'
);
assert(
  buildProfileMetaDescription('花', '歌手', '紹介') === '花（歌手）。紹介',
  '肩書がある説明は名前と肩書と自己紹介'
);
assert(
  buildProfileMetaDescription('花', '歌手', '') === '花（歌手）のプロフィール',
  '自己紹介が空でも名前と肩書を説明に残す'
);
assert(
  buildProfileMetaDescription('花', '歌手', '花（歌手）。紹介') === '花（歌手）。紹介',
  '既に名前と肩書で始まる自己紹介は重ねない'
);
assert(
  buildProfileMetaDescription('花', '歌手', '歌手の花です') === '歌手の花です',
  '本文へ名前と肩書が含まれるときは自己紹介文を維持する'
);
assert(
  buildProfileMetaDescription('花', '歌手', '花です') === '歌手。花です',
  '名前だけの自己紹介には肩書だけを足す'
);
assert(
  buildProfileMetaDescription('花', '', '花です') === '花です',
  '名前を含む自己紹介は重ねない'
);
assert(visibleProfileBio({ bio: '紹介' }) === '紹介', '旧形式は自己紹介を説明に使える');
assert(
  visibleProfileBio({
    bio: '非表示',
    settings: { blockLayoutVersion: 1, sectionOrder: ['YouTube'], bioDismissed: true },
  }) === '',
  '解除済みの自己紹介は説明に使わない'
);
assert(
  visibleProfileBio({
    bio: '表示',
    settings: { blockLayoutVersion: 1, sectionOrder: ['Bio', 'YouTube'], bioDismissed: true },
  }) === '表示',
  '並びにある自己紹介は解除記録があっても説明に使う'
);

const savedQuestions = `前置き

＼＼ 10の質問 ／／

1. 活動ジャンルは？
絵を描く

2. 一番好きな作品・活動は？
3. 得意なことは？
4. 苦手なことは？
5. 黒歴史は…ある？
6. 好きな時間の過ごし方は？
7. 無人島に1つだけ持ってくなら？
8. 最近ハマって？いることは？
9. これからの目標は？
10. 最後に一言！
ありがとう`;
const parsedQuestions = parseTenQuestions(savedQuestions);
assert(parsedQuestions.prose === '前置き', '10の質問の前の文章を残す');
assert(parsedQuestions.answers?.[0] === '絵を描く', '1問目の回答を読む');
assert(parsedQuestions.answers?.[9] === 'ありがとう', '10問目の回答を読む');
assert(parsedQuestions.answers?.[1] === '', '未回答は空のまま');
assert(parsedQuestions.answers?.length === TEN_QUESTIONS.length, '10問の順を維持する');
assert(
  bioDraftFromEdit(savedQuestions, parsedQuestions.prose, parsedQuestions.answers) === savedQuestions,
  '編集前の10の質問は本文を書き換えない'
);
const editedAnswers = [...(parsedQuestions.answers ?? [])];
editedAnswers[1] = '新しい回答\n続き';
assert(
  parseTenQuestions(serializeTenQuestions(parsedQuestions.prose, editedAnswers)).answers?.[1] === '新しい回答\n続き',
  '回答の改行を保存して戻せる'
);
assert(parseTenQuestions('自己紹介だけ').answers === null, '10の質問が無い本文は質問に分けない');
assert(BLOCK_LABELS.Bio === '自己紹介（テキスト）', '追加画面の自己紹介名');

const checkRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const headerSource = readFileSync(join(checkRoot, 'app/components/ProfileHeader.tsx'), 'utf8');
const bioSource = readFileSync(join(checkRoot, 'app/components/BioBlock.tsx'), 'utf8');
const sectionSource = readFileSync(join(checkRoot, 'app/components/UserPageSectionsClient.tsx'), 'utf8');
const pageSource = readFileSync(join(checkRoot, 'app/user/[uid]/page.tsx'), 'utf8');
assert((headerSource.match(/<h1\b/g) ?? []).length === 1, 'プロフィールヘッダーのH1は名前の1つ');
assert(headerSource.includes('profile-page-heading__title'), '肩書は名前の直下に出す');
assert(headerSource.includes('名前と肩書を編集'), '所有者はヘッダーから名前と肩書を編集する');
assert(!headerSource.includes('プロフィールページ'), 'プロフィールページの見出しは出さない');
assert(!bioSource.includes('<h1') && !bioSource.includes('editFormOverlay'), '自己紹介はブロック内で編集する');
assert(bioSource.includes('PROFILE'), '自己紹介ブロックの見出しはPROFILE');
assert(!sectionSource.includes('プロフィールを編集'), '名前編集だけのカードボタンは残さない');
assert(sectionSource.includes('Calendar: <CalendarBlock') && !sectionSource.includes('<UserProfileSection'), 'カレンダーは配置一覧だけで描画する');
assert(
  pageSource.includes('buildProfileMetaDescription(profile?.name, profile?.title, visibleProfileBio(profile))'),
  'SEOの説明は名前・肩書と、表示中の自己紹介だけから作る'
);
assert(pageSource.includes('canonical: `/user/${uid}`'), 'canonical は変えない');
assert(pageSource.includes('index: isPublic'), 'インデックス判定は変えない');


const oldFlags = {
  YouTube: 'showYouTube', X: 'showX', Instagram: 'showInstagram', TikTok: 'showTikTok',
  Facebook: 'showFacebook', BannerLinks: 'showBanners', AppProjects: 'showApps',
};
for (const block of Object.keys(oldFlags) as (keyof typeof oldFlags)[]) {
  const flag = oldFlags[block];
  const implicit = legacyPlacementOverride({ [flag]: false });
  assert(!!implicit && !placedBlocks(implicit).includes(block), block + ' 旧非表示を自動補完しない');
  const legacy = { calendarLayout: 'section', sectionOrder: [block, 'AppProjects'], [flag]: false, showApps: false };
  const filtered = legacyPlacementOverride(legacy);
  assert(filtered?.sectionOrder.length === 0, block + ' 旧配置にあってもOFFは除外');
  same(placedBlocks(legacy), ['Bio'], block + ' 旧OFFを配置数に含めない');
  const normal = mergeProfileSettings(legacy, layoutFieldsForSave(filtered, []));
  same(placedBlocks(normal), ['Bio'], block + ' 通常保存で空の配置を再補完しない');
  const unrelated = editBlockPlacement(legacy, { op: 'add', block: 'SNSButtons' })!;
  same(unrelated.sectionOrder, ['SNSButtons'], block + ' 他ブロックの追加で旧OFFを公開しない');
  const added = editBlockPlacement(legacy, { op: 'add', block })!;
  const saved = mergeProfileSettings(legacy, layoutFieldsForSave(added, []));
  assert(saved[flag] === false && !legacyPlacementOverride(saved), block + ' 再追加後は旧OFFを無視');
  same(placedBlocks(saved), ['Bio', block], block + ' 再追加したものだけ表示');
  assert(!legacyPlacementOverride({ ...legacy, blockLayoutVersion: null }), '未対応形式は旧形式に変換しない');
  const removed = editBlockPlacement(added, { op: 'remove', block: block })!;
  assert(!placedBlocks(mergeProfileSettings(saved, removed)).includes(block), block + ' 削除後は非表示');
}
const hiddenBanner = { sectionOrder: ['BannerLinks'], showBanners: false };
assert(!canReadBannerLinks(hiddenBanner) && canReadBannerLinks(hiddenBanner, true), '旧OFFバナーは本人のみ取得可');
assert(canReadBannerLinks({ ...hiddenBanner, blockLayoutVersion: 1 }), '再追加したバナーを公開');
assert(!canReadBannerLinks({ blockLayoutVersion: 1, sectionOrder: [], showBanners: true }), '未配置バナーは非公開');
assert(canReadBannerLinks({ blockLayoutVersion: 1, sectionOrder: [] }, true), '本人は未配置バナーを編集可能');
console.log('block-layout-check ok');
