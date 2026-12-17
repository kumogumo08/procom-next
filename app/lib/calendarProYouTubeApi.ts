import 'server-only';
import { calendarRequestSignal, calendarSyncTransaction } from '@/lib/calendarProSync';

import { db } from '@/lib/firebase-admin';
import { isCalendarYouTubeVideoId, type CalendarYouTubeEvent } from '@/lib/calendarProYouTube';
import type { CalendarYouTubeChannel } from '@/lib/calendarProYouTubeChannel';

export const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const DAILY_BUDGET = 2000;
const pacificDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', dateStyle: 'short' });

export class CalendarYouTubeError extends Error {
  constructor(readonly status: number, message: string, readonly retryAt?: number) {
    super(message);
  }
}

export function calendarYouTubeEnabled(): boolean {
  return process.env.CALENDAR_PRO_YOUTUBE_ENABLED === '1';
}

export function assertCalendarYouTubeEnabled() {
  if (!calendarYouTubeEnabled()) throw new CalendarYouTubeError(404, 'YouTube連携は停止中です。');
}

// 翌日の境界を求める。夏時間の切り替え日も日付で判定する。
export function nextPacificDay(now: number): number {
  const date = pacificDate.format(now);
  let low = now;
  let high = now + 26 * 60 * MINUTE;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (pacificDate.format(middle) === date) low = middle;
    else high = middle;
  }
  return high;
}

const budget = () => db.collection('calendarProYouTubeControl').doc('budget');
const unavailable = () => new CalendarYouTubeError(503, 'YouTubeの情報を取得できませんでした。');
const limited = (until: number) => new CalendarYouTubeError(429, 'YouTubeの取得上限に達しました。', until);

export async function reserveYouTubeLatestBudget() {
  await reserve('latest');
}

async function reserve(feature: 'calendar' | 'latest', channelId?: string) {
  await calendarSyncTransaction(async (tx) => {
    const current = await tx.get(budget());
    if (channelId && (await tx.get(db.collection('calendarProYouTubeBlocks').doc(channelId))).get('blocked') === true) {
      throw new CalendarYouTubeError(403, 'このチャンネルは連携できません。');
    }
    const now = Date.now();
    const date = pacificDate.format(now);
    const field = feature === 'calendar' ? 'used' : 'latestUsed';
    const sameDay = current.get('date') === date;
    const used = sameDay ? Number(current.get(field) ?? 0) : 0;
    const until = feature === 'calendar' ? Number(current.get('blockedUntil') ?? 0) : 0;
    if (until > now) throw limited(until);
    const limit = process.env.PROCOM_DEVELOPMENT === '1' ? 200 : DAILY_BUDGET;
    if (used >= limit) throw limited(nextPacificDay(now));
    tx.set(budget(), { ...(sameDay ? {} : { used: 0, latestUsed: 0 }), date, [field]: used + 1 }, { merge: true });
  });
}

async function requestItems(channelId: string | undefined, endpoint: 'channels' | 'playlistItems' | 'videos', params: Record<string, string>): Promise<unknown[]> {
  assertCalendarYouTubeEnabled();
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!key) throw unavailable();
  await reserve('calendar', channelId);

  const response = await fetch(`https://www.googleapis.com/youtube/v3/${endpoint}?${new URLSearchParams(params)}`, {
    headers: { 'X-Goog-Api-Key': key },
    cache: 'no-store', redirect: 'error', signal: calendarRequestSignal(4000),
  }).catch(() => { throw unavailable(); });
  const data = await response.json().catch(() => null);
  const reason = data?.error?.errors?.[0]?.reason;
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded' || response.status === 429 ||
      reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded') {
    const now = Date.now();
    const until = reason === 'quotaExceeded' || reason === 'dailyLimitExceeded' ? nextPacificDay(now) : now + 30 * MINUTE;
    await calendarSyncTransaction(async (tx) => {
      if (Number((await tx.get(budget())).get('blockedUntil') ?? 0) < until) {
        tx.set(budget(), { blockedUntil: until }, { merge: true });
      }
    });
    throw limited(until);
  }
  // uploads の消失時も、既知の動画を直接照会して公開状態を確かめる。
  if (endpoint === 'playlistItems' && response.status === 404 && reason === 'playlistNotFound') return [];
  if (!response.ok || !Array.isArray(data?.items)) throw unavailable();
  return data.items;
}

type ChannelItem = { id?: string; contentDetails?: { relatedPlaylists?: { uploads?: string } } };
type PlaylistItem = { contentDetails?: { videoId?: string } };
type VideoItem = {
  id?: string;
  snippet?: { channelId?: string; title?: string; liveBroadcastContent?: string };
  status?: { privacyStatus?: string };
  liveStreamingDetails?: { scheduledStartTime?: string };
};

export async function findCalendarYouTubeChannel(channel: CalendarYouTubeChannel): Promise<{ id: string; uploads: string } | null> {
  const channelId = 'channelId' in channel ? channel.channelId : undefined;
  const items = await requestItems(channelId, 'channels', {
    part: 'contentDetails', ...('channelId' in channel ? { id: channel.channelId } : { forHandle: channel.handle }),
    fields: 'items(id,contentDetails(relatedPlaylists(uploads)))',
  }) as (ChannelItem | null)[];
  if (!items.length) return null;
  const item = items[0];
  const uploads = item?.contentDetails?.relatedPlaylists?.uploads;
  const id = item?.id;
  if (typeof id !== 'string' || !/^UC[\w-]{22}$/.test(id) || (channelId && id !== channelId) ||
      typeof uploads !== 'string' || !/^[\w-]{1,100}$/.test(uploads)) throw unavailable();
  return { id, uploads };
}

export async function calendarYouTubeUploads(channelId: string, playlistId: string): Promise<string[]> {
  const items = await requestItems(channelId, 'playlistItems', {
    part: 'contentDetails', playlistId, maxResults: '50', fields: 'items(contentDetails(videoId))',
  }) as (PlaylistItem | null)[];
  return items.map((item) => {
    const id = item?.contentDetails?.videoId;
    if (!isCalendarYouTubeVideoId(id)) throw unavailable();
    return id;
  });
}

export async function calendarYouTubeEvents(channelId: string, ids: string[], now: number): Promise<CalendarYouTubeEvent[]> {
  const unique = [...new Set(ids)];
  const events = new Map<string, CalendarYouTubeEvent>();
  for (let start = 0; start < unique.length; start += 50) {
    const batch = unique.slice(start, start + 50);
    const items = await requestItems(channelId, 'videos', {
      part: 'snippet,status,liveStreamingDetails', id: batch.join(','),
      fields: 'items(id,snippet(channelId,title,liveBroadcastContent),status(privacyStatus),liveStreamingDetails(scheduledStartTime))',
    }) as (VideoItem | null)[];
    for (const item of items) {
      const id = item?.id;
      if (!id || !batch.includes(id) || typeof item?.snippet?.channelId !== 'string' ||
          typeof item.status?.privacyStatus !== 'string' || typeof item.snippet.liveBroadcastContent !== 'string') throw unavailable();
      if (item.snippet.channelId !== channelId || item.status.privacyStatus !== 'public' ||
          item.snippet.liveBroadcastContent !== 'upcoming') continue;
      const time = Date.parse(item.liveStreamingDetails?.scheduledStartTime ?? '');
      const title = item.snippet.title;
      if (!Number.isFinite(time) || typeof title !== 'string' || !title.trim()) continue;
      if (time < now - DAY || time > now + 30 * DAY) continue;
      events.set(id, {
        id, source: 'youtube', title, start: new Date(time).toISOString(),
        allDay: false, category: 'live', description: '', url: `https://www.youtube.com/watch?v=${id}`,
      });
    }
  }
  return [...events.values()];
}
