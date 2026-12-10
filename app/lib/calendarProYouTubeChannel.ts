import { normalizeYouTubeChannelId } from '@/lib/youtubeLatest';

export type CalendarYouTubeChannel = { channelId: string } | { handle: string };

export function parseCalendarYouTubeChannel(value: unknown): CalendarYouTubeChannel | null {
  if (typeof value !== 'string' || value.length > 400 || /[\u0000-\u001f\u007f\\]/.test(value)) return null;
  const raw = value.trim();
  const input = raw.startsWith('/@') ? `https://www.youtube.com${raw}` :
    /^(?:(?:www|m)\.)?youtube\.com\//i.test(raw) ? `https://${raw}` : raw;
  const channelId = normalizeYouTubeChannelId(input);
  if (channelId) return { channelId };

  try {
    let handle = input;
    if (!input.startsWith('@')) {
      const url = new URL(input);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port ||
          !['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) return null;
      const segment = /^\/([^/]+)(?:\/(?:featured|videos|shorts|streams|playlists|community|about))?\/?$/.exec(url.pathname)?.[1];
      if (!segment) return null;
      handle = decodeURIComponent(segment);
    }
    return /^@[\p{L}\p{N}\p{M}_.\-·]{1,30}$/u.test(handle) ? { handle } : null;
  } catch {
    return null;
  }
}
