import { streamDayEnd, type CalendarProEvent } from '@/lib/calendarPro';

export const TWITCH_FRESH_MS = 23 * 60 * 60 * 1000;
export type CalendarTwitchEvent = Omit<CalendarProEvent, 'source'> & { source: 'twitch'; observedAt: number };
export type CalendarTwitchView = { channelId: string; login: string; events: CalendarTwitchEvent[] };

const loginPattern = /^[a-z0-9_]{1,25}$/i;
const reserved = new Set(['directory', 'videos', 'downloads', 'settings', 'login', 'signup', 'search', 'p', 'subscriptions']);

export function twitchLogin(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 400 || /[\u0000-\u001f\u007f\\]/.test(value)) return null;
  let login = value.trim();
  if (!loginPattern.test(login)) {
    try {
      const url = new URL(login);
      if (url.protocol !== 'https:' || url.username || url.password || url.port ||
          !['twitch.tv', 'www.twitch.tv', 'm.twitch.tv'].includes(url.hostname)) return null;
      login = /^\/([a-z0-9_]{1,25})(?:\/schedule)?\/?$/i.exec(url.pathname)?.[1] ?? '';
    } catch {
      return null;
    }
  }
  login = login.toLowerCase();
  return loginPattern.test(login) && !reserved.has(login) ? login : null;
}

export function twitchChannelUrl(login: string): string {
  return `https://www.twitch.tv/${encodeURIComponent(login)}/schedule`;
}

export function twitchIsFresh(event: CalendarTwitchEvent, now: number): boolean {
  return event.observedAt + TWITCH_FRESH_MS > now &&
    (event.end ? Date.parse(event.end) : streamDayEnd(Date.parse(event.start))) > now;
}
