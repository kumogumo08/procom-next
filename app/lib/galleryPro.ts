import { canonicalPhotoBoardImageUrl } from './photoBoard';
import { isSafeProductUrl } from './productGallery';

export const GALLERY_THEMES = ['WHITE', 'BLACK', 'NATURAL', 'POP'] as const;
export const GALLERY_COVERS = ['COVER', 'COLLAGE'] as const;
export const GALLERY_LAYOUTS = ['GRID', 'MASONRY', 'SLIDE', 'CARD'] as const;
export const GALLERY_LIMIT = 20;
export const GALLERY_LENGTH = { title: 80, description: 500, button: 40, url: 2000 };
export type CoverPosition = { x: number; y: number };
export type GalleryItem = { position?: CoverPosition; main?: boolean; imageUrl: string; title: string; description: string };
export type GalleryPro = {
  cover: (typeof GALLERY_COVERS)[number];
  theme: (typeof GALLERY_THEMES)[number];
  layout: (typeof GALLERY_LAYOUTS)[number];
  title: string;
  description: string;
  items: GalleryItem[];
  url: string;
  button: string;
};

export const EMPTY_GALLERY: GalleryPro = {
  cover: 'COVER', theme: 'WHITE', layout: 'GRID', title: '', description: '', items: [], url: '', button: '',
};

function field(value: unknown, max: number, multiline = false) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) return null;
  if (!multiline && /[\r\n]/.test(value)) return null;
  return value.trim();
}

function caption(record: Record<string, unknown>) {
  const title = field(record.title, GALLERY_LENGTH.title);
  const description = field(record.description, GALLERY_LENGTH.description, true);
  return title === null || description === null ? null : { title, description };
}

export function sanitizeGalleryPro(raw: unknown, uid: string, bucket: string):
  { ok: true; value: GalleryPro } | { ok: false; error: string } {
  const invalid = { ok: false, error: 'GALLERY PROの入力内容を確認してください。' } as const;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid;
  const record = raw as Record<string, unknown>;
  const layout = GALLERY_LAYOUTS.find(option => option === record.layout);
  const cover = record.cover === undefined ? EMPTY_GALLERY.cover : GALLERY_COVERS.find(c => c === record.cover);
  const theme = record.theme === undefined ? EMPTY_GALLERY.theme : GALLERY_THEMES.find(t => t === record.theme);
  if (!cover || !theme) return invalid;
  const text = caption(record);
  const button = field(record.button, GALLERY_LENGTH.button);
  const url = field(record.url, GALLERY_LENGTH.url);
  if (!layout || !text || button === null || !Array.isArray(record.items)) return invalid;
  if (url === null || (url && !isSafeProductUrl(url))) {
    return { ok: false, error: 'GALLERY PROのリンクにはhttpsのURLを入力してください。' };
  }
  if (record.items.length > GALLERY_LIMIT) {
    return { ok: false, error: 'GALLERY PROの画像は最大20枚です。' };
  }
  const items: GalleryItem[] = [];
  const seen = new Set<string>();
  for (const row of record.items) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return invalid;
    const info = caption(row);
    const imageUrl = canonicalPhotoBoardImageUrl(row.imageUrl, uid, bucket);
    if (!info || !imageUrl || seen.has(imageUrl)) return invalid;
    seen.add(imageUrl);
    if (row.main !== undefined && typeof row.main !== 'boolean') return invalid;
    if (row.main && items.some(item => item.main)) return invalid;
    const position = row.position;
    if (position !== undefined && (
      !position || typeof position !== 'object' || ![position.x, position.y].every(
        n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100
      )
    )) return invalid;
    items.push({
      imageUrl, ...info, ...(row.main ? { main: true } : {}),
      ...(position && (row.main || items.length === 0) ? { position: { x: position.x, y: position.y } } : {}),
    });
  }
  return { ok: true, value: { layout, cover, theme, ...text, button, url, items } };
}
