export const themes = {
  classic: ['スタンダード', '#f7f7f7', '#f7f7f7', '#ffffff'],
  sky: ['青空', '#dbeafe', '#eff6ff', '#ffffff'],
  mint: ['ミント', '#ccfbeb', '#f0fdfa', '#fafffd'],
  rose: ['さくら', '#ffe4eb', '#fff1f2', '#fffafb'],
  sand: ['ミルクティー', '#f5e3ca', '#fff7ed', '#fffdf8'],
  lilac: ['ライラック', '#e9ddff', '#f5f3ff', '#fefaff'],
  gold: ['LUXURY GOLD', '#101014', '#302618', '#fffcf2'],
  starry: ['STARRY NIGHT', '#090e31', '#493f86', '#f6f6ff'],
  sakura: ['SAKURA', '#fff5ed', '#f4b6cd', '#fffafb'],
  cyber: ['CYBER NEON', '#06091f', '#30144c', '#effcff'],
  botanical: ['BOTANICAL', '#e8efd5', '#8fb9a1', '#fbfff4'],
  deco: ['ART DECO', '#062829', '#115254', '#fff8df'],
  glass: ['CRYSTAL GLASS', '#adbef8', '#8ee3ea', '#f6fdff'],
  diamond: ['BLACK DIAMOND', '#030406', '#353b46', '#f6f8fc'],
  rouge: ['ROUGE NOIR', '#050104', '#650c24', '#fff7f8'],
  // 旧テーマは選択一覧から外しても保存済みデータの表示と編集に対応する。
  vintage: ['VINTAGE PAPER', '#ead4ad', '#bc966d', '#fff6df'],
  dusk: ['夕暮れ', '#704391', '#ff9980', '#fff7ee'],
  sea: ['深海', '#102449', '#008787', '#ecfeff'],
  dawn: ['オーロラ', '#6464d7', '#68ecd4', '#f5f5ff'],
} as const;

export type Theme = keyof typeof themes;
export const freeThemes: readonly Theme[] = ['classic', 'sky', 'mint', 'rose', 'sand', 'lilac'];
export const proThemes: readonly Theme[] = ['gold', 'starry', 'sakura', 'cyber', 'botanical', 'deco', 'glass', 'diamond', 'rouge'];
export const decoratedThemes: readonly Theme[] = [...proThemes, 'vintage'];
export const backgroundLimit = 1600;
export const backgroundBytes = 1024 * 1024;
export type Design = {
  theme: Theme;
  background: 'theme' | 'solid' | 'gradient' | 'image';
  start: string;
  end: string;
  opacity: number;
  radius: number;
  image: string;
};
export type SavedDesign = { free: Theme; pro: Design | null };

export function preset(theme: Theme): Design {
  const [, start, end] = themes[theme];
  return { theme, background: 'theme', start, end, opacity: 100, radius: 16, image: '' };
}

export function needsPro(d: Design) {
  return !freeThemes.includes(d.theme) || d.background !== 'theme' || d.opacity !== 100 ||
    d.radius !== 16 || !!d.image;
}

export function validDesign(value: unknown): value is Design {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const d = value as Design;
  const color = (x: unknown) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
  return Object.keys(d).length === 7 && typeof d.theme === 'string' && Object.hasOwn(themes, d.theme) &&
    ['theme', 'solid', 'gradient', 'image'].includes(d.background) && color(d.start) && color(d.end) &&
    Number.isInteger(d.opacity) && d.opacity >= 0 && d.opacity <= 100 &&
    Number.isInteger(d.radius) && d.radius >= 0 && d.radius <= 32 &&
    typeof d.image === 'string' && (d.background === 'image' ? !!d.image : !d.image);
}

export function visibleDesign(saved: SavedDesign | undefined, allowed: boolean): Design {
  if (allowed && validDesign(saved?.pro)) return saved.pro;
  return preset(saved && freeThemes.includes(saved.free) ? saved.free : 'classic');
}

export function mergeDesign(saved: SavedDesign | undefined, design: Design, allowed: boolean): SavedDesign {
  const free = freeThemes.includes(design.theme) ? design.theme : visibleDesign(saved, false).theme;
  return { free, pro: allowed ? (needsPro(design) ? design : null) : saved?.pro ?? null };
}

export function designBackground(d: Design) {
  if (d.background === 'image') return `url("${d.image}") center top / 100% auto repeat-y`;
  if (d.background === 'solid') return d.start;
  const [, a, b] = themes[d.theme];
  const [from, to] = d.background === 'gradient' ? [d.start, d.end] : [a, b];
  return `linear-gradient(150deg, ${from}, ${to})`;
}
