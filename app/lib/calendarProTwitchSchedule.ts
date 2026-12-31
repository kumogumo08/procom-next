import { streamDayEnd } from '@/lib/calendarPro';
import { twitchChannelUrl, twitchIsFresh, type CalendarTwitchEvent } from '@/lib/calendarProTwitch';

export const TWITCH_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

type SchedulePage = {
  data?: { broadcaster_id?: unknown; broadcaster_login?: unknown; vacation?: unknown; segments?: unknown };
  pagination?: { cursor?: unknown };
};
type Period = { start: number; end: number };
type ScheduleSegment = { id?: unknown; start_time?: unknown; end_time?: unknown; title?: unknown; canceled_until?: unknown };

function date(value: unknown): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) throw new Error('Invalid Twitch time');
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw new Error('Invalid Twitch time');
  return time;
}

export function parseTwitchSchedule(page: SchedulePage | null, id: string) {
  const data = page?.data;
  if (!data || data.broadcaster_id !== id || typeof data.broadcaster_login !== 'string' ||
      !/^[a-z0-9_]{1,25}$/i.test(data.broadcaster_login) || !Array.isArray(data.segments) ||
      !page?.pagination || typeof page.pagination !== 'object') throw new Error('Invalid Twitch schedule');
  let vacation: Period | null = null;
  if (data.vacation !== null) {
    const period = data.vacation as { start_time?: unknown; end_time?: unknown } | undefined;
    vacation = { start: date(period?.start_time), end: date(period?.end_time) };
    if (vacation.end <= vacation.start) throw new Error('Invalid Twitch vacation');
  }
  const segments = (data.segments as (ScheduleSegment | null)[]).map((item) => {
    if (typeof item?.id !== 'string' || !item.id || item.id.length > 500 || typeof item.title !== 'string') {
      throw new Error('Invalid Twitch segment');
    }
    const start = date(item.start_time);
    const end = item.end_time === null ? start : date(item.end_time);
    if (end < start) throw new Error('Invalid Twitch segment duration');
    if (item.canceled_until !== null) date(item.canceled_until);
    return { id: item.id, title: item.title, start, end, canceled: item.canceled_until !== null };
  });
  const cursor = page.pagination.cursor;
  if (cursor !== undefined && (typeof cursor !== 'string' || cursor.length > 4096)) throw new Error('Invalid Twitch cursor');
  return { login: data.broadcaster_login, vacation, segments, cursor: cursor || undefined };
}

export function mergeTwitchSchedule(
  pages: ReturnType<typeof parseTwitchSchedule>[], previous: CalendarTwitchEvent[], now: number,
): CalendarTwitchEvent[] {
  const last = pages.at(-1);
  if (!last) return [];
  const { login, vacation, cursor } = last;
  const seen = new Map(pages.flatMap((page) => page.segments).map((segment) => [segment.id, segment]));
  const available = (start: number, end: number) =>
    (end === start ? streamDayEnd(start) : end) > now && start < now + TWITCH_WINDOW_MS &&
    !(vacation && start < vacation.end && Math.max(start + 1, end) > vacation.start);
  // A truncated fetch only authoritatively describes the segments it returned.
  // Retained entries keep their original observation time and expire independently.
  const result = cursor ? previous.filter((event) => !seen.has(event.id) && twitchIsFresh(event, now) &&
    available(Date.parse(event.start), Date.parse(event.end ?? event.start))) : [];
  for (const item of seen.values()) {
    if (item.canceled || !available(item.start, item.end)) continue;
    result.push({
      id: item.id, source: 'twitch', observedAt: now, title: item.title.trim().slice(0, 200) || 'Twitch配信',
      start: new Date(item.start).toISOString(), ...(item.end > item.start ? { end: new Date(item.end).toISOString() } : {}),
      allDay: false, category: 'live', description: '', url: twitchChannelUrl(login),
    });
  }
  if (result.length > 200) throw new Error('Twitch schedule cache limit exceeded');
  return result.sort((a, b) => a.start.localeCompare(b.start));
}
