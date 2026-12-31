import { canonicalPhotoBoardImageUrl } from './photoBoard';
import { SERVICE_THEMES, SERVICE_LENGTH, isServiceUrl, validText } from './serviceMenu';

export const MUSIC_TRACK_LIMIT = 5;
const LEGACY_LINK_LIMIT = 6;
export const MUSIC_THEMES = SERVICE_THEMES;
export const MUSIC_LENGTH = {
  artist: 50, description: 200, title: 100, label: SERVICE_LENGTH.button, url: SERVICE_LENGTH.url,
};

// 既存の links を引き継ぎ、旧形式の保存済みリンクだけは曲名なしで残せる。
export type MusicLink = { title?: string; url: string; label: string };
export type Music = {
  theme: typeof MUSIC_THEMES[number];
  artist: string;
  description: string;
  imageUrl: string;
  links: MusicLink[];
};

export function newMusic(): Music {
  return { theme: 'SIMPLE', artist: '', description: '', imageUrl: '', links: [] };
}

const services = [
  { name: 'Spotify', domains: ['spotify.com', 'spotify.link', 'spotify.app.link', 'spoti.fi'] },
  { name: 'Apple Music', domains: ['music.apple.com', 'applemusic.com'] },
  { name: 'iTunes Store', domains: ['itunes.apple.com'] },
  { name: 'YouTube Music', domains: ['music.youtube.com'] },
  { name: 'Amazon Music', domains: [
    'music.amazon.co.jp', 'music.amazon.com', 'music.amazon.co.uk', 'music.amazon.de',
    'music.amazon.ca', 'music.amazon.fr', 'music.amazon.it', 'music.amazon.es',
    'music.amazon.com.au', 'music.amazon.in', 'music.amazon.com.br', 'music.amazon.com.mx',
    'music.amazon.co', 'amazonmusic.com',
  ] },
  { name: 'SoundCloud', domains: ['soundcloud.com', 'snd.sc'] },
];

export function musicService(url: string) {
  if (!isServiceUrl(url)) return null;
  const { hostname: host, pathname, searchParams } = new URL(url.trim());
  const service = services.find(service => service.domains.some(domain => host === domain || host.endsWith('.' + domain)));
  if (service?.name === 'Apple Music' || service?.name === 'iTunes Store') {
    // Appleの共有URLは同じホストでも遷移先が異なる。短縮URLや指定が曖昧な場合は購入を案内しない。
    const apps = searchParams.getAll('app');
    if (apps.length === 1 && apps[0].toLowerCase() === 'music') return 'Apple Music';
    if (apps.length === 1 && apps[0].toLowerCase() === 'itunes') return 'iTunes Store';
    if (apps.length || (service.name === 'iTunes Store' && !/\/(album|song)\//i.test(pathname))) return host;
  }
  return service?.name ?? host.replace(/^www\./, '');
}

// 読み上げ時はボタンだけでも配信先が分かるようにする。
export function suggestedMusicLabel(service: string, compact = false): string {
  if (service === 'iTunes Store') return compact ? '購入する' : 'iTunesで購入する';
  if (services.some(item => item.name === service)) return compact ? '聴く' : `${service}で聴く`;
  return compact ? 'details' : `${service}の詳細を見る`;
}

// 旧形式の自由入力名は曲名として扱う。表示だけでは保存済みのリンクを書き換えない。
export function musicTrackFields(link: MusicLink): MusicLink {
  if (link.title !== undefined) return link;
  const name = link.label.trim();
  const service = musicService(link.url);
  if (!name || name === service || (service && name === suggestedMusicLabel(service)) ||
      ['聴く', '購入する', 'チェックする', '楽曲をチェックする', '詳細を見る'].includes(name)) {
    return { ...link, label: '' };
  }
  if (name === '試聴する') return link;
  return { ...link, title: name, label: '' };
}

export function validateMusic(value: Music, saved?: unknown): string | null {
  if (!MUSIC_THEMES.includes(value.theme)) return 'MUSICのテーマを選択してください。';
  if (!validText(value.artist, MUSIC_LENGTH.artist) || !value.artist.trim()) return 'アーティスト名を50文字以内で入力してください。';
  if (!validText(value.description, MUSIC_LENGTH.description, true)) return '紹介文は200文字以内で入力してください。';
  const savedLinks = (saved as Music | undefined)?.links;
  const legacy = Array.isArray(savedLinks) ? savedLinks.filter(row => row && row.title === undefined) : [];
  if (!Array.isArray(value.links)) return '楽曲一覧を確認してください。';
  if (value.links.length > MUSIC_TRACK_LIMIT) {
    const keepLegacy = value.links.length === LEGACY_LINK_LIMIT && legacy.length === LEGACY_LINK_LIMIT &&
      value.links.every(row => row?.title === undefined);
    if (!keepLegacy) return `楽曲は${MUSIC_TRACK_LIMIT}曲までです。`;
  }
  for (const [i, link] of value.links.entries()) {
    if (!validText(link?.url, MUSIC_LENGTH.url) || !isServiceUrl(link.url)) {
      return `${i + 1}曲目の配信先にhttpsのURLを入力してください。`;
    }
    if (!validText(link.label, MUSIC_LENGTH.label)) return `${i + 1}曲目の表示名は40文字以内で入力してください。`;
    if (link.title === undefined) {
      // 他ブロックの保存と並べ替えを妨げず、旧形式での新規登録や複製は拒否する。
      const index = legacy.findIndex(row => row.url === link.url && row.label === link.label);
      if (index >= 0) {
        legacy.splice(index, 1);
        continue;
      }
    }
    if (!validText(link.title, MUSIC_LENGTH.title) || !link.title.trim()) {
      return `${i + 1}曲目の曲名を${MUSIC_LENGTH.title}文字以内で入力してください。`;
    }
  }
  return null;
}

export function sanitizeMusic(raw: unknown, uid: string, bucket: string, saved?: unknown):
  { ok: true; value: Music } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'MUSICの入力内容を確認してください。' };
  }
  const music = raw as Music;
  const error = validateMusic(music, saved);
  if (error) return { ok: false, error };
  const imageUrl = music.imageUrl === '' ? '' : canonicalPhotoBoardImageUrl(music.imageUrl, uid, bucket);
  if (imageUrl === null) return { ok: false, error: 'MUSICの画像を確認してください。' };
  return { ok: true, value: {
    theme: music.theme, artist: music.artist.trim(), description: music.description.trim(), imageUrl,
    links: music.links.map(link => ({
      ...(link.title !== undefined ? { title: link.title.trim() } : {}),
      url: link.url.trim(), label: link.label.trim(),
    })),
  } };
}
