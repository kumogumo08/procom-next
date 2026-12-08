import type { CalendarProEvent } from '@/lib/calendarPro';

export const TWITCASTING_FRESH_MS = 24 * 60 * 60 * 1000;

export type CalendarTwitcastingEvent = Omit<CalendarProEvent, 'source'> & { source: 'twitcasting' };
export type CalendarTwitcastingView = {
  screenId: string;
  checkedAt?: number;
  events: CalendarTwitcastingEvent[];
};

export function twitcastingIsFresh(checkedAt: number | undefined, now: number): boolean {
  return typeof checkedAt === 'number' && now - checkedAt < TWITCASTING_FRESH_MS;
}

export function twitcastingScreenId(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[a-z]+:)?[a-z0-9_][a-z0-9_.-]{0,99}$/i.test(value);
}

export function twitcastingScreenIdFromUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 400 || /[\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !['twitcasting.tv', 'www.twitcasting.tv', 'ja.twitcasting.tv'].includes(url.hostname)) return null;
    const path = url.pathname.match(/^\/([^/]+)\/?$/)?.[1];
    if (!path) return null;
    const screenId = decodeURIComponent(path);
    return twitcastingScreenId(screenId) ? screenId : null;
  } catch {
    return null;
  }
}

export function twitcastingPageUrl(screenId: string): string {
  return `https://twitcasting.tv/${encodeURIComponent(screenId).replace('%3A', ':')}`;
}
