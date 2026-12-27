import { assertClientEmulator } from '@/lib/firebaseEmulator';
import { PRODUCT_IMAGE_MAX_BYTES } from '@/lib/productGallery';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_EDGE = 1600;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('画像を読み込めませんでした'));
    };
    image.src = url;
  });
}

async function renderImage(image: HTMLImageElement, edge: number, type: string, quality: number): Promise<Blob> {
  const scale = Math.min(1, edge / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('画像を処理できませんでした');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  if (!blob) throw new Error('画像を処理できませんでした');
  return blob;
}

/** 長い辺が1600pxを超える画像、または3MBを超える画像を縮小する。 */
async function preparePhoto(file: File): Promise<File> {
  if (!IMAGE_TYPES.includes(file.type)) {
    throw new Error('画像はJPEG、PNG、WebPにしてください');
  }
  const image = await loadImage(file);
  const tooWide = Math.max(image.width, image.height) > MAX_EDGE;
  if (!tooWide && file.size <= PRODUCT_IMAGE_MAX_BYTES) return file;

  const outputType = file.type === 'image/png' ? 'image/png' : file.type;
  let edge = MAX_EDGE;
  let quality = 0.85;
  let blob = await renderImage(image, edge, outputType, quality);
  while (blob.size > PRODUCT_IMAGE_MAX_BYTES && edge > 480) {
    if (outputType !== 'image/png' && quality > 0.55) quality -= 0.1;
    else edge = Math.round(edge * 0.8);
    blob = await renderImage(image, edge, outputType, quality);
  }
  if (blob.size > PRODUCT_IMAGE_MAX_BYTES) {
    throw new Error('ファイルサイズが大きすぎます（3MB以下にしてください）');
  }
  const ext = outputType === 'image/png' ? 'png' : outputType === 'image/webp' ? 'webp' : 'jpg';
  return new File([blob], `photo.${ext}`, { type: blob.type || outputType });
}

// 保存・所有者確認には正規URLを使い、Emulatorでの表示だけローカルStorageに向ける。
export function blockImageSrc(url: string): string {
  if (process.env.NEXT_PUBLIC_PROCOM_EMULATOR !== '1') return url;
  const { storageHost, storageBucket } = assertClientEmulator();
  const prefix = `https://firebasestorage.googleapis.com/v0/b/${storageBucket}/`;
  return url.startsWith(prefix) ? url.replace(prefix, `http://${storageHost}/v0/b/${storageBucket}/`) : url;
}

export type ImageEndpoint = '/api/photo-board/image' | '/api/music/image';

export const releaseIfOrphan = async (url: string | undefined, nextItems: readonly { imageUrl: string }[],
  endpoint: ImageEndpoint = '/api/photo-board/image') => {
  if (!url || nextItems.some((item) => item.imageUrl === url)) return;
  await fetch(endpoint, {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageUrl: url }),
  }).catch(() => undefined);
};

export async function uploadBoardPhoto(file: File, endpoint: ImageEndpoint = '/api/photo-board/image'): Promise<string> {
  const prepared = await preparePhoto(file);
  const body = new FormData();
  body.append('file', prepared);
  const res = await fetch(endpoint, {
    method: 'POST',
    credentials: 'include',
    body,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; imageUrl?: string };
  if (!res.ok || typeof data.imageUrl !== 'string') throw new Error(data.error || '画像をアップロードできませんでした');
  return data.imageUrl;
}
