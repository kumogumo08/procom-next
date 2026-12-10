import { NextRequest, NextResponse } from 'next/server';
import { reserveYouTubeLatestBudget } from '@/lib/calendarProYouTubeApi';
import { allowYouTubeBlockUpstream } from '@/lib/youtubeLatest';

const headers = { 'Cache-Control': 'private, no-store' };
const cache = new Map<string, { allowed: boolean; expires: number }>();
const videoId = /^[A-Za-z0-9_-]{11}$/;

export async function POST(req: NextRequest) {
  const ids: unknown = (await req.json().catch(() => null))?.ids;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 5 ||
      ids.some((id) => typeof id !== 'string' || !videoId.test(id))) {
    return NextResponse.json({ allowed: [] }, { status: 400, headers });
  }
  const unique = [...new Set(ids as string[])];
  const now = Date.now();
  const missing = unique.filter((id) => (cache.get(id)?.expires ?? 0) <= now);
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (missing.length && key && allowYouTubeBlockUpstream()) {
    try {
      if (process.env.NODE_ENV === 'production' || process.env.PROCOM_DEVELOPMENT === '1' || process.env.PROCOM_EMULATOR === '1') {
        await reserveYouTubeLatestBudget();
      }
      const params = new URLSearchParams({
        part: 'status', id: missing.join(','), fields: 'items(id,status(madeForKids,embeddable))',
      });
      const response = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`, {
        headers: { 'X-Goog-Api-Key': key }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        const { items } = await response.json();
        if (Array.isArray(items)) {
          const allowed = new Set(items.filter((v) => v?.status?.madeForKids === false && v.status.embeddable === true).map((v) => v.id));
          for (const id of missing) {
            cache.delete(id);
            cache.set(id, { allowed: allowed.has(id), expires: now + 60 * 60_000 });
          }
          while (cache.size > 4000) cache.delete(cache.keys().next().value!);
        }
      }
    } catch {
      // 判定できない動画は外部リンクで案内する。
    }
  }
  return NextResponse.json({
    allowed: unique.filter((id) => {
      const entry = cache.get(id);
      return entry?.allowed && entry.expires > Date.now();
    }),
  }, { headers });
}
