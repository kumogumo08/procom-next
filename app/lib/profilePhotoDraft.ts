import type { Photo } from '@/components/PhotoSliderBlock';
import { clampPhotoPositionY, clampPhotoView } from '@/lib/photoPosition';

export const MAX_PROFILE_PHOTOS = 5;

export function photosChanged(saved: Photo[], draft: Photo[]) {
  return saved.length !== draft.length || draft.some((photo, i) => {
    const before = saved[i];
    return photo.url !== before.url || photo.position !== before.position ||
      photo.view?.zoom !== before.view?.zoom || photo.view?.x !== before.view?.x ||
      photo.view?.y !== before.view?.y;
  });
}

/** 新規分の応答順を、並べ替え後の写真一覧に戻す。部分成功時はプロフィールを更新しない。 */
export async function prepareProfilePhotos(photos: Photo[]): Promise<Photo[]> {
  const base64Images = photos.filter(photo => photo.pending).map(photo => photo.url);
  let urls: string[] = [];
  if (base64Images.length) {
    const res = await fetch('/api/uploadPhotos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ base64Images }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '写真のアップロードに失敗しました。');
    if (!Array.isArray(data.urls) || data.urls.length !== base64Images.length ||
        !data.urls.every((url: unknown) => typeof url === 'string' && url.startsWith('https://'))) {
      throw new Error('すべての写真をアップロードできませんでした。もう一度保存してください。');
    }
    urls = data.urls;
  }

  let index = 0;
  return photos.map(photo => ({
    url: photo.pending ? urls[index++] : photo.url,
    position: clampPhotoPositionY(photo.position),
    ...(photo.view ? { view: clampPhotoView(photo.view) } : {}),
  }));
}
