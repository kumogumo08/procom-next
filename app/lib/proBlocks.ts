/**
 * 有料ブロックの追加画面。
 * 置けるかどうかはサーバーの権限が決める。この一覧は説明の表示に使う。
 */
import type { BlockType } from '@/lib/blockLayout';

import { COUNTDOWN_IDS } from './countdown';

const summary = 'イベント開始までの日・時・分・秒を表示します。最大3件まで設置できます。';
export const PRO_BLOCKS = ['PhotoBoard', 'GalleryPro', 'MusicPro', 'FAQ', ...COUNTDOWN_IDS, 'ServiceMenu'] as const satisfies readonly BlockType[];

export const PRO_BLOCK_SUMMARY: Record<(typeof PRO_BLOCKS)[number], string> = {
  FAQ: 'よくある質問と回答を最大10問まで掲載できます。',
  ServiceMenu: 'サービス内容や料金、受付状況をまとめて、依頼先へ案内できます。',
  Countdown: summary, Countdown2: summary, Countdown3: summary,
  MusicPro: '楽曲・アルバムなど最大20件にジャケット、紹介文、YouTube動画と配信・購入リンクを掲載できます。',
  GalleryPro: '作品を最大20枚まで掲載し、グリッド・縦横比を生かした配置・スライド・カードの4形式で紹介できます。',
  PhotoBoard: '写真を最大10枚、7種類のテーマで並べるボードです。PROで最初に提供する機能です。',
};

export function isProBlock(block: string): block is (typeof PRO_BLOCKS)[number] {
  return (PRO_BLOCKS as readonly string[]).includes(block);
}

/** すべて追加済みと、PROのため追加できない状態を分ける。 */
export function addCategoryAvailability(
  blocks: readonly string[],
  available: readonly string[],
  locked: readonly string[]
): 'placed' | 'addable' | 'locked' {
  const availableSet = new Set(available);
  const lockedSet = new Set(locked);
  let addable = false;
  let lockedOnly = false;
  for (const block of blocks) {
    if (availableSet.has(block)) addable = true;
    else if (lockedSet.has(block)) lockedOnly = true;
  }
  if (addable) return 'addable';
  if (lockedOnly) return 'locked';
  return 'placed';
}
