import { manualCalendarEvent } from '@/lib/calendar';
import { coerceBaseProducts, coerceBaseProductsSettings } from '@/lib/baseProducts';
import { coerceStoresProducts, coerceStoresProductsSettings } from '@/lib/storesProducts';
import { MAX_SHOP_DESCRIPTION } from '@/lib/productGallery';
import { clampPhotoPositionY, clampPhotoView, readPhotoView, type PhotoView } from '@/lib/photoPosition';
import { normalizeInstagramUrl } from '@/lib/sns';
import { createdAtToMillis } from '@/lib/publicUserDirectory';

/**
 * スポットライトの「最近の更新」に使う時刻。
 * 閲覧数・推し数・内部同期では更新しない。未設定は null。
 */

export function positiveMillis(value: unknown): number | null {
  const ms = createdAtToMillis(value);
  if (ms == null || ms <= 0) return null;
  return ms;
}

export function readContentUpdatedAtMs(profile: unknown): number | null {
  if (!profile || typeof profile !== 'object') return null;
  return positiveMillis((profile as { contentUpdatedAtMs?: unknown }).contentUpdatedAtMs);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => text(item)).filter((item) => item.length > 0);
}

function youtubeMode(value: unknown): string {
  const mode = text(value);
  return mode === '' || mode === 'latest' ? 'latest' : mode;
}

function photosOf(value: unknown): Array<{ url: string; position: number; view?: PhotoView }> {
  if (!Array.isArray(value)) return [];
  const photos: Array<{ url: string; position: number; view?: PhotoView }> = [];
  for (const item of value) {
    const url = typeof item === 'string' ? item.trim() : text(item && typeof item === 'object' ? (item as { url?: unknown }).url : '');
    if (!url) continue;
    const rawPosition = item && typeof item === 'object' ? (item as { position?: unknown }).position : undefined;
    const photo: { url: string; position: number; view?: PhotoView } = {
      url,
      position: clampPhotoPositionY(rawPosition),
    };
    const parsed = readPhotoView(item && typeof item === 'object' ? (item as { view?: unknown }).view : undefined);
    if (parsed.ok && parsed.view) photo.view = clampPhotoView(parsed.view);
    photos.push(photo);
  }
  return photos;
}

function linkList(value: unknown): Array<Record<string, string>> {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const record = item as Record<string, unknown>;
      const normalized: Record<string, string> = {};
      for (const key of Object.keys(record).sort()) {
        const field = record[key];
        if (typeof field === 'string' && field.trim()) normalized[key] = field.trim();
        else if (typeof field === 'number' && Number.isFinite(field)) normalized[key] = String(field);
      }
      return Object.keys(normalized).length > 0 ? normalized : null;
    })
    .filter((item): item is Record<string, string> => item != null);
}

function calendarOf(value: unknown): Array<{ date: string; events: string[] }> {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const record = item as { date?: unknown; events?: unknown };
      const date = text(record.date);
      if (!date) return null;
      const events = Array.isArray(record.events) ? record.events.map((event) => text(event)).filter(Boolean) : [];
      return { date, events };
    })
    .filter((item): item is { date: string; events: string[] } => item != null)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

function baseProductsSettingsOf(value: unknown): { description: string; shopUrl: string } {
  const settings = coerceBaseProductsSettings(value);
  return {
    description: settings?.description ?? '',
    shopUrl: settings?.shopUrl ?? '',
  };
}

function storesProductsSettingsOf(value: unknown): { description: string; shopUrl: string } {
  const settings = coerceStoresProductsSettings(value);
  return {
    description: settings?.description ?? '',
    shopUrl: settings?.shopUrl ?? '',
  };
}

function productGallerySettingsOf(value: unknown): { description: string; shopUrl: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { description: '', shopUrl: '' };
  const record = value as Record<string, unknown>;
  const description = text(record.description).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  return {
    description: Array.from(description).slice(0, MAX_SHOP_DESCRIPTION).join(''),
    shopUrl: text(record.shopUrl),
  };
}

function productGalleryOf(value: unknown): Array<Record<string, string | number>> {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 5).map((item, index) => {
    const record = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const price = text(record.price);
    return {
      id: text(record.id),
      name: text(record.name),
      productUrl: text(record.productUrl),
      imageUrl: text(record.imageUrl),
      price,
      displayOrder:
        typeof record.displayOrder === 'number' && Number.isFinite(record.displayOrder)
          ? record.displayOrder
          : index,
    };
  });
}

function appsOf(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    const record = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const release = record.releaseStatus;
    return {
      id: text(record.id),
      title: text(record.title),
      shortDescription: text(record.shortDescription),
      appStoreUrl: text(record.appStoreUrl),
      googlePlayUrl: text(record.googlePlayUrl),
      websiteUrl: text(record.websiteUrl),
      screenshotUrls: textList(record.screenshotUrls),
      showQrCode: record.showQrCode !== false,
      displayOrder: typeof record.displayOrder === 'number' && Number.isFinite(record.displayOrder) ? record.displayOrder : index,
      releaseStatus: release === 'review' || release === 'coming_soon' ? release : 'published',
    };
  });
}

/** 表示内容が同じ保存や、設定・推し数だけを変えても一致する。 */
export function profileContentFingerprint(profile: unknown): string {
  const record = profile && typeof profile === 'object' ? (profile as Record<string, unknown>) : {};
  const snapshot = {
    name: text(record.name),
    title: text(record.title),
    bio: text(record.bio),
    emailForContact: text(record.emailForContact),
    youtubeChannelId: text(record.youtubeChannelId),
    instagramPostUrl: normalizeInstagramUrl(text(record.instagramPostUrl)),
    xUsername: text(record.xUsername),
    facebookUrl: text(record.facebookUrl),
    facebookUsername: text(record.facebookUsername),
    youtubeMode: youtubeMode(record.youtubeMode),
    youtubeDescription: text(record.youtubeDescription),
    tiktokUrls: textList(record.tiktokUrls),
    manualYouTubeUrls: textList(record.manualYouTubeUrls),
    photos: photosOf(record.photos),
    customLinks: linkList(record.customLinks),
    bannerLinks: linkList(record.bannerLinks),
    calendarEvents: calendarOf(record.calendarEvents),
    ...(Array.isArray(record.calendarPerformances) && record.calendarPerformances.length > 0
      ? { calendarPerformances: record.calendarPerformances.flatMap((item) => {
          const event = manualCalendarEvent(item, typeof item?.id === 'string' ? item.id : '');
          return event ? [event] : [];
        }) }
      : {}),
    apps: appsOf(record.apps),
    productGallery: productGalleryOf(record.productGallery),
    productGallerySettings: productGallerySettingsOf(record.productGallerySettings),
    baseProducts: coerceBaseProducts(record.baseProducts),
    baseProductsSettings: baseProductsSettingsOf(record.baseProductsSettings),
    storesProducts: coerceStoresProducts(record.storesProducts),
    storesProductsSettings: storesProductsSettingsOf(record.storesProductsSettings),
  };
  return JSON.stringify(snapshot);
}

export function meaningfulProfileChanged(before: unknown, after: unknown): boolean {
  return profileContentFingerprint(before) !== profileContentFingerprint(after);
}

/** 実質的な変更のときだけ現在時刻。変化がなければ undefined（既存の時刻を残す）。 */
export function nextContentStamp(before: unknown, after: unknown, now = Date.now()): number | undefined {
  if (!meaningfulProfileChanged(before, after)) return undefined;
  return now;
}
