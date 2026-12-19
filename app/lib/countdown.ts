export const COUNTDOWN_IDS = ['Countdown', 'Countdown2', 'Countdown3'] as const;
export type CountdownId = typeof COUNTDOWN_IDS[number];
export const COUNTDOWN_THEMES = ['modern', 'neon', 'pop', 'elegant'] as const;
export type Countdown = {
  theme?: typeof COUNTDOWN_THEMES[number];
  title: string;
  startsAt: string;
  description?: string;
  url?: string;
  button?: string;
  message?: string;
};
export type Countdowns = Partial<Record<CountdownId, Countdown>>;

export function isCountdown(id: unknown): id is CountdownId {
  return COUNTDOWN_IDS.some(key => key === id);
}

export function toJst(utc: string) {
  const ms = Date.parse(utc);
  const local = new Date(ms + 9 * 3600000);
  return Number.isFinite(local.getTime()) ? local.toISOString().slice(0, 16) : '';
}

export function toUtc(jst: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(jst)) return '';
  const date = new Date(jst + ':00+09:00');
  return Number.isFinite(date.getTime()) && toJst(date.toISOString()) === jst ? date.toISOString() : '';
}

export function countdownUrl(value = '') {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

export function validateCountdowns(raw: unknown, order: unknown): string | null {
  const entries = raw === undefined ? {} : raw;
  if (!entries || typeof entries !== 'object' || Array.isArray(entries) || !Object.keys(entries).every(isCountdown))
    return 'COUNTDOWNは最大3件です。';
  const items = entries as Countdowns;
  for (const id of COUNTDOWN_IDS) {
    const item = items[id];
    if (item === undefined && !(Array.isArray(order) && order.includes(id))) continue;
    if (!item || typeof item.title !== 'string' || !item.title.trim() || item.title.length > 50)
      return 'COUNTDOWNのタイトルを50文字以内で入力してください。';
    if (typeof item.startsAt !== 'string' || !item.startsAt || toUtc(toJst(item.startsAt)) !== item.startsAt)
      return 'COUNTDOWNの開催日時を入力してください。';
    if (Object.entries(item).some(([key, value]) =>
      !['title','startsAt','description','url','button','message','theme'].includes(key) || typeof value !== 'string'))
      return 'COUNTDOWNの入力内容を確認してください。';
    if (item.theme !== undefined && !COUNTDOWN_THEMES.includes(item.theme))
      return 'COUNTDOWNのデザインを選択してください。';
    if ((item.description?.length ?? 0) > 150) return '紹介文は150文字以内で入力してください。';
    if (item.url && !countdownUrl(item.url)) return 'リンクURLはhttps:// またはhttp://で入力してください。';
  }
  return null;
}

export function remainingSeconds(target: number, now: number) {
  return Math.max(0, Math.ceil((target - now) / 1000));
}
