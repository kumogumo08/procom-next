import { isSafeProductUrl } from './productGallery';

export const WORKS_THEMES = ['modern', 'neon', 'pop', 'elegant'] as const;
export const WORKS_LIMIT = 10;
export const FIRST_WORK_YEAR = 1900;
export function currentWorkYear() {
  return Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Tokyo', year: 'numeric' }).format(new Date()));
}

// 保存形式は従来の文字列を維持し、選択式で生成できる値だけを分解する。
export function parseWorkPeriod(period: string, currentYear = currentWorkYear()) {
  const match = /^(\d{4})年(?:頃|([1-9]|1[0-2])月)$/.exec(period);
  if (!match || Number(match[1]) < FIRST_WORK_YEAR || Number(match[1]) > currentYear) return null;
  return { year: match[1], month: match[2] ?? '' };
}

export function formatWorkPeriod(year: string, month: string) {
  return year ? `${year}年${month ? month + '月' : '頃'}` : '';
}
export const TITLE_LIMIT = 60;
export const DESCRIPTION_LIMIT = 150;
export type WorkItem = { id: number; period?: string; title: string; description?: string; url?: string };
export type Works = { theme: typeof WORKS_THEMES[number]; items: WorkItem[] };

export function validateWorks(raw: unknown, order: unknown, saved?: Works): string | null {
  const count = Array.isArray(order) ? order.filter(id => id === 'WORKS').length : 0;
  if (!count && raw === undefined) return null;
  if (count > 1) return 'WORKSは1ブロックまで設置できます。';
  const works = raw as Works | undefined;
  if (!works || !Array.isArray(works.items) || (count && !works.items.length))
    return 'WORKSに活動実績を追加してください。';
  if (!WORKS_THEMES.includes(works.theme) || Object.keys(works).some(k => !['theme', 'items'].includes(k)))
    return 'WORKSのデザインを確認してください。';
  if (works.items.length > WORKS_LIMIT) return '活動実績は10件までです。';
  const ids = new Set<number>();
  for (const [index, item] of works.items.entries()) {
    if (!item || !Number.isSafeInteger(item.id) || ids.has(item.id) ||
        Object.keys(item).some(k => !['id', 'period', 'title', 'description', 'url'].includes(k)))
      return 'WORKSの項目を確認してください。';
    ids.add(item.id);
    const prefix = 'WORKSの' + (index + 1) + '件目の';
    const { period = '', title, description = '', url = '' } = item;
    // 旧形式の自由入力は保存済みの同一項目で変更されていない場合のみ許可する。
    if (typeof period !== 'string' || /[\r\n]/.test(period) || period.length > 20 ||
        (period && !parseWorkPeriod(period) &&
          !saved?.items?.some(row => row.id === item.id && row.period === period)))
      return prefix + '活動時期を年・月の選択肢から選んでください。';
    if (typeof title !== 'string' || !title.trim() || /[\r\n]/.test(title) || title.length > TITLE_LIMIT)
      return prefix + 'タイトルを60文字以内で入力してください。';
    if (typeof description !== 'string' || description.length > DESCRIPTION_LIMIT)
      return prefix + '説明文は150文字以内で入力してください。';
    if (typeof url !== 'string' || (url.trim() && !isSafeProductUrl(url)))
      return prefix + '外部リンクに有効なHTTPS URLを入力してください。';
  }
  return null;
}
