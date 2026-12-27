import 'server-only';

import { isCalendarYouTubeVideoId } from './calendarProYouTube';
import { automaticTitles, trackVideoId, type MusicPro, type VideoInfo, type VideoMap } from './musicPro';
import { allowDistributed } from './rateLimitStore';

const DAY = 86_400_000;
type Entry = { value?: VideoInfo; until: number; timer: NodeJS.Timeout };
// ページと編集APIの同一プロセス内で共有。プロフィールやStorageには書き込まない。
const runtime = globalThis as typeof globalThis & { musicProVideos?: Map<string, Entry> };
const cache = runtime.musicProVideos ??= new Map<string, Entry>();
const pending = new Map<string, Promise<void>>();

function remember(id: string, value?: VideoInfo) {
  const until = value?.expiresAt ?? Date.now() + 60_000;
  if (cache.size >= 1000) {
    const oldest = cache.keys().next().value;
    if (oldest) {
      clearTimeout(cache.get(oldest)?.timer);
      cache.delete(oldest);
    }
  }
  clearTimeout(cache.get(id)?.timer);
  const timer = setTimeout(() => cache.delete(id), Math.max(1, until - Date.now()));
  timer.unref();
  cache.set(id, { value, until, timer });
}

type Item = {
  id: string;
  snippet?: { title?: string; channelTitle?: string; thumbnails?: { medium?: { url?: string }; default?: { url?: string } } };
  status?: { privacyStatus?: string; embeddable?: boolean };
};

async function fetchVideos(ids: string[], key: string, saveUid?: string) {
  try {
    if (saveUid && !await allowDistributed('music-pro:' + saveUid, 25, 3600000)) return;
    if (!await allowDistributed('music-pro:youtube:daily', 250, DAY)) return;
    const params = new URLSearchParams({
      id: ids.join(','), part: 'snippet,status',
      fields: 'items(id,snippet(title,channelTitle,thumbnails(medium/url,default/url)),status(privacyStatus,embeddable))',
    });
    const res = await fetch('https://www.googleapis.com/youtube/v3/videos?' + params, {
      headers: { 'X-Goog-Api-Key': key }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return;
    const items: Item[] = (await res.json()).items;
    for (const { id, snippet, status } of items) {
      if (!ids.includes(id) || status?.privacyStatus !== 'public' || !snippet?.title?.trim()) continue;
      const url = snippet.thumbnails?.medium?.url || snippet.thumbnails?.default?.url || '';
      remember(id, {
        title: snippet.title, channel: snippet.channelTitle ?? '',
        thumbnail: /^https:\/\/i\.ytimg\.com\/vi\//.test(url) ? url : '',
        embeddable: status.embeddable === true, expiresAt: Date.now() + DAY,
      });
    }
  } catch {
    // 障害中も手動情報・外部リンクは表示する。
  } finally {
    for (const id of ids) {
      if ((cache.get(id)?.until ?? 0) <= Date.now()) remember(id);
      pending.delete(id);
    }
  }
}

export async function musicVideos(input: unknown[], saveUid?: string): Promise<VideoMap> {
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!key || process.env.NEXT_PUBLIC_MUSIC_PRO_YOUTUBE_DISABLED === '1') return {};
  const ids = [...new Set(input.filter(isCalendarYouTubeVideoId))];
  const missing = ids.filter(id => !pending.has(id) && (cache.get(id)?.until ?? 0) <= Date.now());
  if (missing.length) {
    const request = fetchVideos(missing, key, saveUid);
    for (const id of missing) pending.set(id, request);
  }
  await Promise.all(ids.map(id => pending.get(id)));
  const result: VideoMap = {};
  for (const id of ids) {
    const info = cache.get(id)?.value;
    if (info && info.expiresAt > Date.now()) result[id] = info;
  }
  return result;
}

export async function missingMusicTitle(value: MusicPro, saved: MusicPro | undefined, uid: string) {
  const kept = automaticTitles(value.tracks, saved);
  const needsTitle = value.tracks.filter((track, i) => !track.title && !kept[i]);
  if (!needsTitle.length) return -1;
  const videos = await musicVideos(needsTitle.map(trackVideoId), uid);
  const available = automaticTitles(value.tracks, saved, videos);
  return value.tracks.findIndex((track, i) => !track.title && !available[i]);
}

export function profileVideos(value?: MusicPro) {
  return musicVideos(value?.tracks.map(trackVideoId) ?? []);
}
