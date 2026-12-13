export const CALENDAR_EVENT_LIMIT = 100;

export const CALENDAR_CATEGORIES = {
  concert: 'ライブ・コンサート',
  dance: 'ダンス',
  stage: '舞台・公演',
  event: 'イベント',
  exhibition: '展示会',
  fanMeeting: 'ファンミーティング',
  release: '作品公開',
  other: 'その他',
} as const;

export type CalendarCategory = keyof typeof CALENDAR_CATEGORIES;

export const CALENDAR_LINK_LABELS = ['チケット購入', 'イベント詳細', '参加予約', '公式サイト', '作品を見る'] as const;
export type CalendarEvent = {
  id: string;
  date: string;
  title: string;
  start?: string;
  end?: string;
  endDate?: string;
  category?: CalendarCategory;
  venue?: string;
  description?: string;
  url?: string;
  linkLabel?: string;
};

export function calendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function calendarLink(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2048) return;
  try {
    const url = new URL(value.trim());
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && url.href.length <= 2048) return url.href;
  } catch {}
}

export function calendarText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function manualCalendarEvent(value: unknown, id: string): CalendarEvent | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (!validCalendarText(row.title, 160) || !validCalendarText(row.venue, 200) ||
      !validCalendarText(row.description, 1500) || !validCalendarText(row.linkLabel, 40) ||
      (row.url != null && typeof row.url !== 'string')) return null;
  const title = calendarText(row.title, 160);
  if (!title || !calendarDate(row.date)) return null;
  const event: CalendarEvent = { id, title, date: row.date };
  if (row.category != null && row.category !== '') {
    if (typeof row.category !== 'string' || !Object.hasOwn(CALENDAR_CATEGORIES, row.category)) return null;
    event.category = row.category as CalendarCategory;
  }
  for (const key of ['start', 'end'] as const) {
    if (row[key] == null || row[key] === '') continue;
    if (typeof row[key] !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(row[key])) return null;
    event[key] = row[key];
  }
  if (row.endDate != null && row.endDate !== '') {
    if (!calendarDate(row.endDate) || row.endDate < event.date) return null;
    if (row.endDate !== event.date) event.endDate = row.endDate;
  }
  if (!event.endDate && event.start && event.end && event.end < event.start) return null;
  for (const [key, max] of [['venue', 200], ['description', 1500], ['linkLabel', 40]] as const) {
    const text = calendarText(row[key], max);
    if (text) event[key] = text;
  }
  if (row.url) {
    const url = calendarLink(row.url);
    if (!url) return null;
    event.url = url;
  }
  return event;
}

export function legacyCalendarRows(value: unknown): { date: string; events: string[] }[] {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.entries(value).flatMap(([date, events]) =>
      Array.isArray(events) ? [{ date, events: events.map(String) }] :
        typeof events === 'string' ? [{ date, events: [events] }] : []);
  }
  return Array.isArray(value) ? value.flatMap((row) =>
    row && typeof row.date === 'string' && Array.isArray(row.events)
      ? [{ date: row.date, events: row.events.map(String) }] : []) : [];
}

export function calendarDay(date: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function validCalendarText(value: unknown, max: number): boolean {
  return value == null || (typeof value === 'string' && value.length <= max);
}