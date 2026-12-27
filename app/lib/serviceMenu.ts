import { canonicalPhotoBoardImageUrl } from './photoBoard';
import { isSafeProductUrl } from './productGallery';

export const SERVICE_LIMIT = 10;
export const SERVICE_THEMES = ['SIMPLE', 'PREMIUM', 'POP', 'CATALOG'] as const;
export const SERVICE_STATUS = { open: '受付中', consult: '要相談', paused: '休止中' } as const;
export const SERVICE_PRICES = { fixed: '固定価格', from: '○円〜', consult: '要相談', hidden: '非表示' } as const;
export const SERVICE_LENGTH = { name: 50, description: 200, delivery: 50, button: 40, url: 2000, amount: 12 };

export type ServiceItem = {
  name: string;
  imageUrl: string;
  price: keyof typeof SERVICE_PRICES;
  amount: string;
  description: string;
  delivery: string;
  status: keyof typeof SERVICE_STATUS;
  url: string;
  button: string;
};

export type ServiceMenu = { theme: typeof SERVICE_THEMES[number]; items: ServiceItem[] };

export function newService(): ServiceItem {
  return { name: '', imageUrl: '', price: 'consult', amount: '', description: '', delivery: '', status: 'open', url: '', button: '' };
}

const providers = [
  ['coconala.com', 'ココナラ'],
  ['crowdworks.jp', 'クラウドワークス'],
  ['lancers.jp', 'ランサーズ'],
  ['skima.jp', 'SKIMA'],
  ['skeb.jp', 'Skeb'],
];

export function isServiceUrl(input: string) {
  const url = input.trim();
  return /^https:\/\/[^/\\\s]/i.test(url) && !/[\\\s]/.test(url) && isSafeProductUrl(url);
}

// 手入力のボタン名と区別し、未入力のときだけ現在の依頼先を使う。
export function suggestedServiceButton(url: string) {
  if (!isServiceUrl(url)) return '依頼する';
  const host = new URL(url.trim()).hostname;
  const provider = providers.find(([domain]) => host === domain || host.endsWith('.' + domain));
  return provider ? `${provider[1]}で依頼する` : '依頼する';
}

export function servicePrice(item: ServiceItem) {
  if (item.price === 'hidden') return '';
  if (item.price === 'consult') return '要相談';
  if (!item.amount) return '';
  return `${Number(item.amount).toLocaleString('ja-JP')}円${item.price === 'from' ? '〜' : ''}`;
}

export function validText(value: unknown, limit: number, multiline = false): value is string {
  return typeof value === 'string' && value.length <= limit && !value.includes('\0') &&
    (multiline || !/[\r\n]/.test(value));
}

export function serviceItemError(item: ServiceItem): string | null {
  if (!validText(item.name, SERVICE_LENGTH.name) || !item.name.trim()) return 'サービス名を50文字以内で入力してください。';
  if (!validText(item.description, SERVICE_LENGTH.description, true)) return '説明文は200文字以内で入力してください。';
  if (!validText(item.delivery, SERVICE_LENGTH.delivery)) return '納期目安は50文字以内で入力してください。';
  if (!validText(item.button, SERVICE_LENGTH.button)) return 'ボタン名は40文字以内で入力してください。';
  if (!validText(item.url, SERVICE_LENGTH.url) || (item.url.trim() && !isServiceUrl(item.url))) return '依頼先にはhttpsのURLを入力してください。';
  if (typeof item.status !== 'string' || !Object.hasOwn(SERVICE_STATUS, item.status)) return '受付状況を選択してください。';
  if (typeof item.price !== 'string' || !Object.hasOwn(SERVICE_PRICES, item.price)) return '料金の種類を選択してください。';
  if (!validText(item.amount, SERVICE_LENGTH.amount) ||
      ((item.price === 'fixed' || item.price === 'from') ? !/^\d+$/.test(item.amount) : item.amount !== '')) {
    return '料金を12桁以内の半角数字で入力してください。';
  }
  return null;
}

export function validateServiceMenu(menu: ServiceMenu): string | null {
  if (!SERVICE_THEMES.includes(menu.theme)) return 'SERVICE MENUのテーマを選択してください。';
  if (!menu.items.length || menu.items.length > SERVICE_LIMIT) return 'サービスを1〜10件登録してください。';
  for (const [i, item] of menu.items.entries()) {
    const error = serviceItemError(item);
    if (error) return `メニュー${i + 1}：${error}`;
  }
  return null;
}

export function sanitizeServiceMenu(raw: unknown, uid: string, bucket: string):
  { ok: true; value: ServiceMenu } | { ok: false; error: string } {
  const invalid = { ok: false, error: 'SERVICE MENUの入力内容を確認してください。' } as const;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid;
  const { theme, items } = raw as ServiceMenu;
  if (!Array.isArray(items) || items.length > SERVICE_LIMIT ||
      items.some(row => !row || typeof row !== 'object' || Array.isArray(row))) return invalid;
  const menu = { theme, items: items.map(row => ({ ...newService(), ...row })) };
  const error = validateServiceMenu(menu);
  if (error) return { ok: false, error };
  const clean: ServiceItem[] = [];
  for (const item of menu.items) {
    const imageUrl = item.imageUrl === '' ? '' : canonicalPhotoBoardImageUrl(item.imageUrl, uid, bucket);
    if (imageUrl === null) return { ok: false, error: 'サービスの画像を確認してください。' };
    clean.push({
      name: item.name.trim(), imageUrl, price: item.price, amount: item.amount,
      description: item.description.trim(), delivery: item.delivery.trim(), status: item.status,
      url: item.url.trim(), button: item.button.trim(),
    });
  }
  return { ok: true, value: { theme, items: clean } };
}
