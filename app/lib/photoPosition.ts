/** Firestore photos[].position（縦方向 0=上 100=下）→ object-position: center Y% */

export function clampPhotoPositionY(p: unknown): number {
  if (typeof p === 'number' && !Number.isNaN(p)) {
    return Math.min(100, Math.max(0, p));
  }
  return 50;
}

export function cssObjectPositionFromPhotoY(position?: unknown): { objectPosition: string } {
  return { objectPosition: `center ${clampPhotoPositionY(position)}%` };
}

/** zoom=1 は画像全体。x/y は画像内の注視点（0–1）。未設定の写真には付けない。 */
export type PhotoView = {
  zoom: number;
  x: number;
  y: number;
};

export const PHOTO_VIEW_ZOOM_MIN = 1;
export const PHOTO_VIEW_ZOOM_MAX = 3;

export type ClientPhoto = {
  url: string;
  position: number;
  view?: PhotoView;
};

export type PhotoFrameBox = {
  frameW: number;
  frameH: number;
  imgW: number;
  imgH: number;
};

export type PhotoViewLayout = {
  clip: { left: number; top: number; width: number; height: number };
  image: { left: number; top: number; width: number; height: number };
};

function finiteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function clampFinite(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** 窓が画像内に収まる注視点へ寄せる。zoom は 1–3。 */
export function clampPhotoView(view: PhotoView): PhotoView {
  const zoom = clampFinite(view.zoom, PHOTO_VIEW_ZOOM_MIN, PHOTO_VIEW_ZOOM_MAX);
  const half = 0.5 / zoom;
  return {
    zoom,
    x: clampFinite(view.x, half, 1 - half),
    y: clampFinite(view.y, half, 1 - half),
  };
}

export function zoomPhotoView(view: PhotoView, zoom: number): PhotoView {
  return clampPhotoView({ zoom, x: view.x, y: view.y });
}

/**
 * 保存値の検証。未設定は view なし。範囲外・非数は拒否。
 * 通った値だけ zoom/x/y に絞って返す。
 */
export function readPhotoView(value: unknown): { ok: true; view?: PhotoView } | { ok: false } {
  if (value == null) return { ok: true };
  if (typeof value !== 'object' || Array.isArray(value)) return { ok: false };
  const record = value as { zoom?: unknown; x?: unknown; y?: unknown };
  if (
    !finiteInRange(record.zoom, PHOTO_VIEW_ZOOM_MIN, PHOTO_VIEW_ZOOM_MAX) ||
    !finiteInRange(record.x, 0, 1) ||
    !finiteInRange(record.y, 0, 1)
  ) {
    return { ok: false };
  }
  return { ok: true, view: { zoom: record.zoom, x: record.x, y: record.y } };
}

/** 読み込み用。壊れた view は落とさず、従来表示に戻す。 */
export function photoForClient(item: unknown): ClientPhoto | null {
  if (typeof item === 'string') {
    const url = item.trim();
    if (!url) return null;
    return { url, position: clampPhotoPositionY(undefined) };
  }
  if (!item || typeof item !== 'object') return null;
  const record = item as { url?: unknown; position?: unknown; view?: unknown };
  if (typeof record.url !== 'string' || record.url.length === 0) return null;
  const photo: ClientPhoto = { url: record.url, position: clampPhotoPositionY(record.position) };
  const parsed = readPhotoView(record.view);
  if (parsed.ok && parsed.view) photo.view = clampPhotoView(parsed.view);
  return photo;
}

/**
 * 画像基準の窓（画像の 1/zoom）を枠へ contain する。
 * 枠の縦横比が違っても見える画像範囲は同じで、余った部分は枠の背景のまま。
 * image の left/top は clip 内の座標。
 */
export function layoutPhotoView(box: PhotoFrameBox, view: PhotoView): PhotoViewLayout | null {
  const { frameW, frameH, imgW, imgH } = box;
  if (!(frameW > 0 && frameH > 0 && imgW > 0 && imgH > 0)) return null;
  const fitted = clampPhotoView(view);
  const winW = imgW / fitted.zoom;
  const winH = imgH / fitted.zoom;
  const scale = Math.min(frameW / winW, frameH / winH);
  const clipW = winW * scale;
  const clipH = winH * scale;
  const cx = fitted.x * imgW;
  const cy = fitted.y * imgH;
  return {
    clip: {
      left: (frameW - clipW) / 2,
      top: (frameH - clipH) / 2,
      width: clipW,
      height: clipH,
    },
    image: {
      left: (winW / 2 - cx) * scale,
      top: (winH / 2 - cy) * scale,
      width: imgW * scale,
      height: imgH * scale,
    },
  };
}

/** 枠内のドラッグ量（レイアウト px）から注視点を動かす。 */
export function photoViewAfterDrag(
  box: PhotoFrameBox,
  view: PhotoView,
  dxLayout: number,
  dyLayout: number,
): PhotoView {
  const fitted = clampPhotoView(view);
  const layout = layoutPhotoView(box, fitted);
  if (!layout || !(layout.image.width > 0) || !(box.imgW > 0) || !(box.imgH > 0)) return fitted;
  const scale = layout.image.width / box.imgW;
  if (!(scale > 0)) return fitted;
  return clampPhotoView({
    zoom: fitted.zoom,
    x: fitted.x - dxLayout / scale / box.imgW,
    y: fitted.y - dyLayout / scale / box.imgH,
  });
}
