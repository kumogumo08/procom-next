import { MUSIC_LENGTH, MUSIC_THEMES, musicService, newMusic, type Music } from './music';
import { validText, isServiceUrl } from './serviceMenu';
import { canonicalPhotoBoardImageUrl } from './photoBoard';
import { calendarYouTubeVideoId } from './calendarProYouTube';

export const TRACK_LIMIT = 20;
export const LINK_LIMIT = 6; // 旧形式のリンクも含めた保存上限
export const MUSIC_SERVICES = [
  { name: 'YouTube', example: 'https://youtu.be/…' },
  { name: 'Apple Music', example: 'https://music.apple.com/jp/album/…' },
  { name: 'Spotify', example: 'https://open.spotify.com/track/…' },
  { name: 'iTunes Store', example: 'https://itunes.apple.com/jp/album/…' },
  { name: 'Amazon Music', example: 'https://music.amazon.co.jp/albums/…' },
] as const;
export type ServiceSlot = typeof MUSIC_SERVICES[number]['name'];
export const RELEASE_TYPES = { single: '単曲', album: 'アルバム', video: '動画', playlist: 'プレイリスト' } as const;
export type ReleaseType = keyof typeof RELEASE_TYPES;
export type VideoInfo = {
  title: string; channel: string; thumbnail: string; embeddable: boolean; expiresAt: number;
};
export type VideoMap = Record<string, VideoInfo>;

export type Track = {
  kind?: ReleaseType;
  artist?: string;
  title: string;
  description: string;
  imageUrl: string;
  links: { url: string; label: string; preview?: boolean; slot?: ServiceSlot }[];
};
export type MusicPro = Omit<Music, 'links'> & { tracks: Track[] };

export function newMusicPro(): MusicPro {
  const { theme, artist, description, imageUrl } = newMusic();
  return { theme, artist, description, imageUrl, tracks: [] };
}

export function musicProImages(value?: MusicPro) {
  return value ? [value, ...(Array.isArray(value.tracks) ? value.tracks : [])] : [];
}

export function videoId(url: string) {
  if (!isServiceUrl(url)) return null;
  return calendarYouTubeVideoId(url.trim().replace(/^https:\/\/music\.youtube\.com\//i, 'https://www.youtube.com/'));
}

export function youtubePlaylist(url: string) {
  if (!isServiceUrl(url)) return false;
  const { hostname, pathname, searchParams } = new URL(url);
  return ['youtube.com', 'www.youtube.com', 'music.youtube.com', 'm.youtube.com'].includes(hostname) &&
    pathname === '/playlist' && !!searchParams.get('list');
}

export function serviceSlot(url: string): ServiceSlot | undefined {
  const service = musicService(url);
  if (!service) return;
  const host = new URL(url.trim()).hostname;
  if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)) return 'YouTube';
  return MUSIC_SERVICES.find(item => item.name === service)?.name;
}

// 入力途中のURLは欄を移動させない。保存時はslotを除外し、従来のlinksだけを残す。
export function serviceFields(links: Track['links']) {
  const fields = new Map<ServiceSlot, number>();
  const extra: number[] = [];
  links.forEach((link, index) => {
    const name = link.slot ?? serviceSlot(link.url);
    if (name && !fields.has(name)) fields.set(name, index);
    else extra.push(index);
  });
  return { fields, extra };
}

export function updateService(links: Track['links'], slot: ServiceSlot, url: string, enablePreview: boolean) {
  const index = serviceFields(links).fields.get(slot);
  if (!url.trim()) return links.filter((_, i) => i !== index);
  const previous = index === undefined ? undefined : links[index];
  const id = slot === 'YouTube' && videoId(url);
  const preview = !!id && (previous && videoId(previous.url) === id ? !!previous.preview :
    enablePreview && !links.some((row, i) => i !== index && row.preview));
  const link = { url, label: previous?.label ?? '', slot, preview };
  return index === undefined ? [...links, link] : links.map((row, i) => i === index ? link : row);
}

// 配信先のURLは種別の初期値だけに使い、ページやOGPは取得しない。
export function releaseType(url: string): ReleaseType {
  if (videoId(url)) return 'video';
  if (youtubePlaylist(url)) return 'playlist';
  if (isServiceUrl(url)) {
    const { hostname, pathname, searchParams } = new URL(url);
    if (serviceSlot(url) === 'Amazon Music' && pathname.startsWith('/albums/') && !searchParams.has('trackAsin')) return 'album';
    if (/^(?:music\.apple\.com|itunes\.apple\.com|open\.spotify\.com|(?:[\w-]+\.)?bandcamp\.com)$/.test(hostname) &&
        /\/album\//.test(pathname) && !searchParams.has('i')) return 'album';
  }
  return 'single';
}

export function trackVideoId(track: Track) {
  const source = track.links.find(link => link.preview) ??
    track.links.find(link => (!link.slot || link.slot === 'YouTube') && videoId(link.url));
  return source ? videoId(source.url) : null;
}

export function cardKind(track: Track): ReleaseType {
  return track.kind ?? releaseType(track.links[0]?.url ?? '');
}

export function currentVideo(videos: VideoMap, id: string) {
  const info = Object.hasOwn(videos, id) ? videos[id] : undefined;
  return info && info.expiresAt > Date.now() && info.title.trim() ? info : undefined;
}

// 取得不能でも、保存済みのタイトルなし作品は同じ動画IDの件数まで残す。
// 並べ替えや他の配信先の変更は許容し、新しい動画には引き継がない。
export function automaticTitles(tracks: Track[], saved?: MusicPro, videos: VideoMap = {}) {
  const previous = Array.isArray(saved?.tracks)
    ? saved.tracks.filter(row => row?.title === '' && Array.isArray(row.links)).map(trackVideoId)
    : [];
  return tracks.map(track => {
    const id = trackVideoId(track);
    if (!id) return false;
    if (currentVideo(videos, id)) return true;
    const index = previous.indexOf(id);
    if (index < 0 || track.title.trim()) return false;
    previous.splice(index, 1);
    return true;
  });
}

export function trackError(track: Track, automatic: boolean | 'stored' = false) {
  if (!validText(track?.title, MUSIC_LENGTH.title)) return 'タイトルは100文字以内で入力してください。';
  if (track.kind !== undefined && (typeof track.kind !== 'string' || !Object.hasOwn(RELEASE_TYPES, track.kind))) return '種別を確認してください。';
  if (track.artist !== undefined && !validText(track.artist, MUSIC_LENGTH.artist)) return 'アーティスト名は50文字以内で入力してください。';
  if (!validText(track.description, MUSIC_LENGTH.description, true)) return '紹介文は200文字以内で入力してください。';
  if (!Array.isArray(track.links) || track.links.length > LINK_LIMIT) return 'リンクは6件までです。';
  let preview = false;
  for (const link of track.links) {
    if (!validText(link?.url, MUSIC_LENGTH.url) || !isServiceUrl(link.url)) return '配信・購入先にhttpsのURLを入力してください。';
    if (link.slot !== undefined && serviceSlot(link.url) !== link.slot) return '配信先に対応するURLを入力してください。';
    if (link.preview !== undefined && typeof link.preview !== 'boolean') return '試聴設定を確認してください。';
    if (link.preview) {
      if (preview || !videoId(link.url)) return '試聴にはYouTube動画を1件だけ選択してください。';
      preview = true;
    }
    if (!validText(link.label, MUSIC_LENGTH.label)) return '表示名は40文字以内で入力してください。';
  }
  if (!track.title.trim() && !(automatic && trackVideoId(track))) return 'タイトルを入力してください。';
  return '';
}

export function validateMusicPro(value: MusicPro, titles: readonly boolean[] | 'stored' = []) {
  if (!MUSIC_THEMES.includes(value?.theme)) return 'MUSIC PROのテーマを選択してください。';
  if (!validText(value.artist, MUSIC_LENGTH.artist)) return 'アーティスト名は50文字以内で入力してください。';
  if (!validText(value.description, MUSIC_LENGTH.description, true)) return '紹介文は200文字以内で入力してください。';
  if (!Array.isArray(value.tracks) || value.tracks.length > TRACK_LIMIT) return '作品は20件までです。';
  if (!value.artist.trim() && !value.tracks.length) return 'アーティスト名を入力するか、作品を追加してください。';
  for (const [i, track] of value.tracks.entries()) {
    const problem = trackError(track, titles === 'stored' ? 'stored' : titles[i]);
    if (problem) return `${i + 1}件目の${problem}`;
  }
  return null;
}

export function sanitizeMusicPro(raw: unknown, uid: string, bucket: string):
  { ok: true; value: MusicPro } | { ok: false; error: string } {
  const music = raw as MusicPro;
  // 読み出し時は外部情報に依存しない。書き込み時は正規化後にサーバーが動画名を確認する。
  const error = validateMusicPro(music, 'stored');
  if (error) return { ok: false, error };
  const imageUrl = music.imageUrl === '' ? '' : canonicalPhotoBoardImageUrl(music.imageUrl, uid, bucket);
  if (imageUrl === null) return { ok: false, error: 'アーティスト画像を確認してください。' };
  const theme = music.theme;
  const description = music.description.trim();
  const artist = music.artist.trim();
  const tracks: Track[] = [];
  for (const track of music.tracks) {
    const cover = track.imageUrl === '' ? '' : canonicalPhotoBoardImageUrl(track.imageUrl, uid, bucket);
    if (cover === null) return { ok: false, error: 'ジャケット画像を確認してください。' };
    tracks.push({
      ...(track.kind ? { kind: track.kind } : {}),
      ...(track.artist?.trim() ? { artist: track.artist.trim() } : {}),
      title: track.title.trim(), description: track.description.trim(), imageUrl: cover,
      links: track.links.map(({ url, label, preview }) => ({
        url: url.trim(), label: label.trim(), ...(preview ? { preview: true } : {}),
      })),
    });
  }
  return { ok: true, value: { artist, description, imageUrl, theme, tracks } };
}
