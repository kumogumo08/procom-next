/**
 * ブロック追加画面のカテゴリ。表示専用で、sectionOrder や Firestore には書かない。
 * 分類を増やすときはこの配列に1件足す。ブロックキーは blockLayout の BlockType を使う。
 */
import { COUNTDOWN_IDS } from './countdown';
import { BLOCK_TYPES, type BlockType } from '@/lib/blockLayout';

const countdownDescription = '指定日時までの残り時間を表示し、配信開始や発売が近づく様子を伝えられます。';

export const BLOCK_DESCRIPTIONS: Record<BlockType, string> = {
  SNSLinks: '複数のSNSをアイコンでまとめて表示できます。URLを入力したSNSのみ表示されます。',
  YouTube: '動画を埋め込み、ページを離れずに活動の様子を見てもらえます。',
  X: 'Xのアカウントへのリンクを掲載できます。',
  Instagram: 'Instagramのアカウントへのリンクを掲載できます。',
  TikTok: 'ショート動画を掲載し、短い時間で見どころを伝えられます。',
  Facebook: 'Facebookのアカウントへのリンクを掲載できます。',
  Bio: 'プロフィールを文章で紹介し、初めて訪れた人に活動内容や人柄を伝えられます。',
  BannerLinks: '画像付きのリンクで、告知や予約ページを目立たせられます。',
  AppProjects: 'アプリの特徴を紹介し、興味を持った人をダウンロード先へ案内できます。',
  SNSButtons: '各SNSへのリンクをボタンにまとめ、好きなサービスでフォローしてもらえます。',
  Calendar: 'イベントの予定をカレンダーにまとめ、参加できる日を探しやすくします。',
  CalendarPro: 'YouTube・ツイキャス・Twitchの配信予定を自動連携し、1つのカレンダーにまとめて表示できます。ファンが次の配信予定を簡単に確認できます。',
  ProductGallery: '商品を画像で一覧表示し、気になる商品を見つけやすくします。',
  BaseProducts: 'BASEの商品を紹介し、購入ページへスムーズに案内できます。',
  StoresProducts: 'STORESの商品を紹介し、気になる商品をショップで確認してもらえます。',
  MusicPro: '楽曲・アルバムを最大20件紹介できます。YouTubeの動画情報を自動表示し、試聴や5サービスの配信・購入先へ案内できます。',
  Music: '自分の楽曲やお気に入りの音楽を、配信・購入先へのリンクとともに紹介できます。',
  ServiceMenu: '料金や納期、受付状況をまとめて掲載し、サービスごとに依頼先へ案内できます。',
  WORKS: 'これまでの活動実績をまとめ、仕事を依頼したい人に得意分野を伝えられます。',
  FAQ: 'よくある質問と回答を掲載し、同じ内容の問い合わせを減らせます。',
  Countdown: countdownDescription,
  Countdown2: countdownDescription,
  Countdown3: countdownDescription,
  GalleryPro: '最大20枚の作品を4種類のレイアウトで紹介でき、タップで細部まで見てもらえます。',
  PhotoBoard: '写真をテーマに合わせて並べ、作品や思い出を一つのボードで見せられます。',
};

export const BLOCK_ADD_CATEGORIES = [
  {
    id: 'sns',
    label: 'SNS',
    description: '動画やSNSアカウントへのリンクを掲載',
    blocks: ['YouTube', 'X', 'Instagram', 'TikTok', 'Facebook', 'SNSLinks'],
  },
  {
    id: 'links',
    label: 'リンク・紹介',
    description: '自己紹介、バナー、アプリ、SNSボタン',
    blocks: ['Bio', 'BannerLinks', 'AppProjects', 'SNSButtons', 'WORKS', 'FAQ'],
  },
  {
    id: 'events',
    label: 'イベント',
    description: '配信やイベントの予定',
    blocks: ['Calendar', 'CalendarPro', ...COUNTDOWN_IDS],
  },
  {
    id: 'shop',
    label: 'SHOP',
    description: '商品の購入・サービスの依頼',
    // Shopify は実装したときにこの配列へ足す。未実装の間は選択画面に出さない。
    blocks: ['ProductGallery', 'BaseProducts', 'StoresProducts', 'ServiceMenu'],
  },
  {
    id: 'works',
    label: '画像・作品',
    description: '写真や作品をボードやギャラリーで紹介',
    blocks: ['PhotoBoard', 'GalleryPro'],
  },
  {
    id: 'music-voice',
    label: 'MUSIC・VOICE',
    description: 'アーティストと楽曲の紹介・配信先へのリンク',
    blocks: ['Music', 'MusicPro'],
  },
] as const satisfies readonly {
  id: string;
  label: string;
  description: string;
  blocks: readonly BlockType[];
}[];

export type BlockAddCategory = (typeof BLOCK_ADD_CATEGORIES)[number];
export type BlockAddCategoryId = BlockAddCategory['id'];

type ListedBlock = BlockAddCategory['blocks'][number];
type Assert<T extends true> = T;
type _EveryBlockHasCategory = Assert<[BlockType] extends [ListedBlock] ? true : false>;

/** カテゴリ定義順のうち、まだ置いていないブロックだけを返す。 */
export function availableBlocksInCategory(
  blocks: readonly BlockType[],
  available: readonly BlockType[]
): BlockType[] {
  const remaining = new Set<BlockType>(available);
  return blocks.filter((block) => remaining.has(block));
}

/** 未分類と、複数カテゴリに入っているブロック。追加画面の定義チェック用。 */
export function blockAddCategoryCoverage(): { missing: BlockType[]; duplicate: BlockType[] } {
  const counts = new Map<BlockType, number>();
  for (const category of BLOCK_ADD_CATEGORIES) {
    for (const block of category.blocks) {
      counts.set(block, (counts.get(block) ?? 0) + 1);
    }
  }
  return {
    missing: BLOCK_TYPES.filter((block) => !counts.has(block)),
    duplicate: BLOCK_TYPES.filter((block) => (counts.get(block) ?? 0) > 1),
  };
}
