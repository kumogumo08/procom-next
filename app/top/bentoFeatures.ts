import type { StaticImageData } from 'next/image';
import wideImage from '../../public/images/top/bento/01-feature.png';
import videoPhotoImage from '../../public/images/top/bento/02-feature.png';
import searchImage from '../../public/images/top/bento/03-feature.png';
import mobileProfileImage from '../../public/images/top/bento/04-feature.png';

/**
 * トップ「できること」セクションの機能一覧（表示順＝配列順で固定）
 * 画像差し替えは素材ファイルを置き換える。静的 import が内容に応じて配信URLを更新する。
 */
export type BentoFeatureItem = {
  title: string;
  description: string;
  /** null なら画像ブロックを出さない。 */
  imageSrc: StaticImageData | null;
};

export const BENTO_FEATURES: readonly BentoFeatureItem[] = [
  {
    title: 'SNSも実績も、1ページで伝わる',
    description: 'リンクが増えても、公式の入口はこれひとつ。見せたい順に並べられます。',
    imageSrc: wideImage,
  },
  {
    title: '動画や写真で、活動を見せられる',
    description: '埋め込みやスライドで、静止画だけでは足りない魅力も補います。',
    imageSrc: videoPhotoImage,
  },
  {
    title: '検索から、新しい出会いが生まれる',
    description: '名前や肩書きで見つけてもらい、ファンやクライアントにつながります。',
    imageSrc: searchImage,
  },
  {
    title: 'スマホでも、読みやすいプロフィール',
    description: '発信に追いつく表示設計。外出先からも更新しやすい体験です。',
    imageSrc: mobileProfileImage,
  },
];
