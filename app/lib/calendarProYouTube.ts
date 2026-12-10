import type { CalendarProEvent } from '@/lib/calendarPro';
export const YOUTUBE_CALENDAR_FRESH_MS = 24 * 60 * 60 * 1000;

export type CalendarYouTubeEvent = Omit<CalendarProEvent, 'source'> & { source: 'youtube' };
export type CalendarYouTubeView = {
  channelId: string;
  checkedAt?: number;
  events: CalendarYouTubeEvent[];
};

export function calendarYouTubeVideoId(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 400 || /[\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const hosts = ['youtube.com', 'www.youtube.com', 'm.youtube.com'];
    const id = url.hostname === 'youtu.be' ? url.pathname.slice(1) :
      hosts.includes(url.hostname) ? (url.pathname === '/watch' ? url.searchParams.get('v') :
        url.pathname.match(/^\/(?:live|shorts)\/([\w-]+)\/?$/)?.[1]) : null;
    return isCalendarYouTubeVideoId(id) ? id : null;
  } catch {
    return null;
  }
}

export function isCalendarYouTubeVideoId(id: unknown): id is string {
  return typeof id === 'string' && /^[\w-]{11}$/.test(id);
}

export function calendarYouTubeIsFresh(checkedAt: number | undefined, now: number): boolean {
  return typeof checkedAt === 'number' && now - checkedAt < YOUTUBE_CALENDAR_FRESH_MS;
}
