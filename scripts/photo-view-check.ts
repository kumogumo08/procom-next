/**
 * プロフィール写真 view の純関数検査。Firestore には接続しない。
 * 実行: npx tsx scripts/photo-view-check.ts
 */
import {
  clampPhotoView,
  layoutPhotoView,
  photoForClient,
  photoViewAfterDrag,
  readPhotoView,
} from '@/lib/photoPosition';
import { movePhotoToFront, swapPhotoWithNext } from '@/lib/photoOrder';

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

function sourceWindow(
  frameW: number,
  frameH: number,
  imgW: number,
  imgH: number,
  view: { zoom: number; x: number; y: number }
) {
  const layout = layoutPhotoView({ frameW, frameH, imgW, imgH }, view);
  if (!layout) throw new Error('layout');
  const scale = layout.image.width / imgW;
  return {
    x: -layout.image.left / scale / imgW,
    y: -layout.image.top / scale / imgH,
    w: layout.clip.width / scale / imgW,
    h: layout.clip.height / scale / imgH,
    clipInside:
      layout.clip.left >= -1e-6 &&
      layout.clip.top >= -1e-6 &&
      layout.clip.left + layout.clip.width <= frameW + 1e-6 &&
      layout.clip.top + layout.clip.height <= frameH + 1e-6,
  };
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

const absent = readPhotoView(undefined);
assert(absent.ok && absent.view == null, 'undefined は view なし');
const empty = readPhotoView(null);
assert(empty.ok && empty.view == null, 'null は view なし');

assert(readPhotoView({ zoom: 1, x: 0.5, y: 0.5 }).ok, 'zoom 1 を許可');
assert(readPhotoView({ zoom: 3, x: 0, y: 1 }).ok, '端の有限値を許可');
assert(!readPhotoView({ zoom: 0.5, x: 0.5, y: 0.5 }).ok, 'zoom 1 未満を拒否');
assert(!readPhotoView({ zoom: 3.1, x: 0.5, y: 0.5 }).ok, 'zoom 3 超を拒否');
assert(!readPhotoView({ zoom: Number.NaN, x: 0.5, y: 0.5 }).ok, 'NaN を拒否');
assert(!readPhotoView({ zoom: Number.POSITIVE_INFINITY, x: 0.5, y: 0.5 }).ok, 'Infinity を拒否');
assert(!readPhotoView({ zoom: '2', x: 0.5, y: 0.5 }).ok, '文字列を拒否');
assert(!readPhotoView({ zoom: 2, x: -0.01, y: 0.5 }).ok, 'x 範囲外を拒否');
assert(!readPhotoView([]).ok, '配列を拒否');

const legacy = photoForClient({ url: 'https://example.com/a.jpg', position: 20 });
assert(legacy?.position === 20 && legacy.view == null, 'view なしは position だけ');
const broken = photoForClient({ url: 'https://example.com/a.jpg', position: 20, view: { zoom: 9, x: 0.5, y: 0.5 } });
assert(broken?.position === 20 && broken.view == null, '壊れた view は従来表示に戻す');
const fitted = photoForClient({ url: 'https://example.com/a.jpg', view: { zoom: 3, x: 0, y: 1 } });
assert(fitted?.view != null && near(fitted.view.x, 0.5 / 3) && near(fitted.view.y, 1 - 0.5 / 3), '読み込み時に窓内へ寄せる');

const phone = sourceWindow(240, 220, 800, 1200, { zoom: 2, x: 0.4, y: 0.7 });
const desktop = sourceWindow(790, 460, 800, 1200, { zoom: 2, x: 0.4, y: 0.7 });
const side = sourceWindow(420, 460, 800, 1200, { zoom: 2, x: 0.4, y: 0.7 });
assert(phone.clipInside && desktop.clipInside && side.clipInside, '窓は枠の中');
assert(near(phone.x, desktop.x) && near(phone.y, desktop.y) && near(phone.w, desktop.w) && near(phone.h, desktop.h), 'スマホとPCで同じ範囲');
assert(near(phone.x, side.x) && near(phone.w, side.w) && near(phone.h, side.h), '中央と左右で同じ範囲');
assert(near(phone.w, 0.5) && near(phone.h, 0.5), 'zoom 2 は画像の半分');

const full = sourceWindow(790, 460, 800, 1200, { zoom: 1, x: 0.2, y: 0.8 });
assert(near(full.x, 0) && near(full.y, 0) && near(full.w, 1) && near(full.h, 1), 'zoom 1 は全体');
const fullLayout = layoutPhotoView({ frameW: 790, frameH: 460, imgW: 800, imgH: 1200 }, { zoom: 1, x: 0.5, y: 0.5 });
assert(fullLayout != null && (fullLayout.clip.left > 1 || fullLayout.clip.top > 1), '全体表示では余白が出る');

const panned = photoViewAfterDrag(
  { frameW: 400, frameH: 300, imgW: 800, imgH: 1200 },
  { zoom: 2, x: 0.5, y: 0.5 },
  40,
  -20
);
assert(panned.zoom === 2 && panned.x < 0.5 && panned.y > 0.5, 'ドラッグで注視点が動く');
const stuck = photoViewAfterDrag(
  { frameW: 400, frameH: 300, imgW: 800, imgH: 1200 },
  { zoom: 1, x: 0.5, y: 0.5 },
  80,
  80
);
assert(near(stuck.x, 0.5) && near(stuck.y, 0.5), '全体表示ではドラッグしても範囲は全体');
assert(clampPhotoView({ zoom: 9, x: 2, y: -1 }).zoom === 3, '操作側の zoom 上限は 3');

const ordered = movePhotoToFront(
  [
    { url: 'a', position: 10 },
    { url: 'b', position: 20, view: { zoom: 2, x: 0.4, y: 0.6 } },
  ],
  1
);
assert(ordered[0].url === 'b' && ordered[0].view?.zoom === 2 && ordered[1].position === 10, '並べ替えは view ごと移動');
const swapped = swapPhotoWithNext(ordered, 0);
assert(swapped[1].view?.x === 0.4 && swapped[0].url === 'a', '隣との入れ替えも view を維持');

console.log('photo-view-check ok');
