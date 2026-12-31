export const CALENDAR_PRO_LIMIT = 100;
export const CALENDAR_PRO_PLACEMENT_VERSION = 1;
export const CALENDAR_PRO_TIME_ZONE = 'Asia/Tokyo';
export const CALENDAR_PRO_CATEGORIES = {
  live: 'ライブ配信',
  event: 'イベント・出演',
  release: '動画・作品公開',
  shop: 'グッズ・商品販売',
  notice: 'お知らせ',
  other: 'その他',
} as const;

export type CalendarProCategory = keyof typeof CALENDAR_PRO_CATEGORIES;
export type CalendarProEvent = {
  id: string;
  source: 'manual';
  title: string;
  description: string;
  category: CalendarProCategory;
  allDay: boolean;
  start: string;
  end?: string;
  url?: string;
};

export const EMPTY_CALENDAR_PRO_EVENTS: readonly CalendarProEvent[] = [];

function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

function validUtc(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function httpsUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\//i.test(value)) return;
  try {
    const url = new URL(value);
    if (!url.username && !url.password) return value;
  } catch {
    return;
  }
}

export function validateCalendarProEvents(raw: unknown):
  { events: CalendarProEvent[] } | { error: string } {
  if (!Array.isArray(raw) || raw.length > CALENDAR_PRO_LIMIT) {
    return { error: '予定は100件まで登録できます。' };
  }
  const events: CalendarProEvent[] = [];
  const ids = new Set<string>();
  for (const [index, value] of raw.entries()) {
    const error = (message: string) => ({ error: `${index + 1}件目の予定：${message}` });
    if (!value || typeof value !== 'object' || Array.isArray(value)) return error('形式が正しくありません。');
    const { id, source, allDay, category, start, end } = value;
    const title = typeof value.title === 'string' ? value.title.trim() : '';
    const description = typeof value.description === 'string' ? value.description.trim() : '';
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id) || source !== 'manual') {
      return error('IDまたは登録元が正しくありません。');
    }
    if (!title || [...title].length > 50) return error('タイトルは1〜50文字で入力してください。');
    if (typeof value.description !== 'string' || [...description].length > 200) {
      return error('説明は200文字以内で入力してください。');
    }
    if (typeof category !== 'string' || !Object.hasOwn(CALENDAR_PRO_CATEGORIES, category)) {
      return error('カテゴリを選択してください。');
    }
    if (typeof allDay !== 'boolean') return error('終日の指定が正しくありません。');
    const validTime = allDay ? validDate : validUtc;
    if (typeof start !== 'string' || !validTime(start)) return error('開始日時が正しくありません。');
    if (end !== undefined && (typeof end !== 'string' || !validTime(end) || end < start)) {
      return error('終了日時には開始日時以降を指定してください。');
    }
    const url = value.url === undefined ? undefined : httpsUrl(value.url);
    if (value.url !== undefined && !url) return error('HTTPSのリンクを入力してください。');
    ids.add(id);
    events.push({
      id, source, title, description, category: category as CalendarProCategory, allDay, start,
      ...(end !== undefined ? { end } : {}),
      ...(url ? { url } : {}),
    });
  }
  return { events };
}

const tokyoFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: CALENDAR_PRO_TIME_ZONE,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function tokyoDateTime(date: Date): string {
  return tokyoFormatter.format(date).replace(' ', 'T');
}

export function tokyoInputToUtc(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !validDate(value.slice(0, 10))) return '';
  const date = new Date(`${value}:00+09:00`);
  return Number.isFinite(date.getTime()) && tokyoDateTime(date) === value ? date.toISOString() : '';
}

export function calendarProDate(value: string, allDay: boolean): string {
  return allDay ? value : tokyoDateTime(new Date(value)).slice(0, 10);
}

// 終了時刻のない配信は、開始日の日本時間の翌日0時まで表示する。
export function streamDayEnd(start: number): number {
  const day = tokyoDateTime(new Date(start)).slice(0, 10);
  return Date.parse(day + 'T00:00:00+09:00') + 86_400_000;
}

type CalendarProTiming = Pick<CalendarProEvent, 'start' | 'end' | 'allDay'>;

export function calendarProDateRange(event: CalendarProTiming): [start: string, end: string] {
  const start = calendarProDate(event.start, event.allDay);
  // 終日は終了日を含む。時刻付きは終了時刻の直前までを表示する。
  const end = event.end && event.end > event.start && !event.allDay
    ? calendarProDate(new Date(Date.parse(event.end) - 1).toISOString(), false)
    : calendarProDate(event.end ?? event.start, event.allDay);
  return [start, end];
}

export function calendarProStartKey(event: Pick<CalendarProTiming, 'start' | 'allDay'>): string {
  return event.allDay ? `${event.start}T00:00` : tokyoDateTime(new Date(event.start));
}

export function calendarProMonthDays(month: string): (string | null)[] {
  const first = new Date(`${month}-01T00:00:00Z`);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const days = Array.from({ length: last.getUTCDate() }, (_, index) =>
    `${month}-${String(index + 1).padStart(2, '0')}`);
  const leading = Array<null>(first.getUTCDay()).fill(null);
  const trailing = Array<null>((7 - (leading.length + days.length) % 7) % 7).fill(null);
  return [...leading, ...days, ...trailing];
}
