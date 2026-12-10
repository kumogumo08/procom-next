import { NextRequest, NextResponse } from 'next/server';
import { calendarSyncLocal } from '@/lib/calendarProSync';
import { calendarYouTubeVideoId } from '@/lib/calendarProYouTube';
import { parseCalendarYouTubeChannel } from '@/lib/calendarProYouTubeChannel';
import { CalendarYouTubeError } from '@/lib/calendarProYouTubeApi';
import { addCalendarYouTubeVideo, connectCalendarYouTube, disconnectCalendarYouTube } from '@/lib/calendarProYouTubeStore';
import { resolveSessionUid } from '@/lib/session';
import { isTrustedOrigin } from '@/lib/spotlightModeration';

export const runtime = 'nodejs';
const PRIVATE = { 'Cache-Control': 'private, no-store' };

async function handle(req: NextRequest, method: 'POST' | 'DELETE') {
  try {
    const uid = await resolveSessionUid(req);
    if (uid instanceof NextResponse) return uid;
    if (!uid) throw new CalendarYouTubeError(401, 'ログインしてください。');
    const origin = req.headers.get('origin');
    const localOrigin = origin && calendarSyncLocal() && origin === process.env.NEXT_PUBLIC_BASE_URL;
    if (!localOrigin && !isTrustedOrigin(origin, process.env.NODE_ENV !== 'production')) {
      throw new CalendarYouTubeError(403, '操作する権限がありません。');
    }
    if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      throw new CalendarYouTubeError(400, '送信形式が正しくありません。');
    }
    if (method === 'DELETE') {
      const result = await disconnectCalendarYouTube(uid);
      return result instanceof NextResponse ? result : NextResponse.json({ account: result }, { headers: PRIVATE });
    }
    const body = await req.json().catch(() => null) as { channel?: unknown; videoUrl?: unknown; consent?: unknown } | null;
    if (body && Object.hasOwn(body, 'videoUrl')) {
      const videoId = calendarYouTubeVideoId(body.videoUrl);
      if (!videoId) throw new CalendarYouTubeError(400, 'YouTubeの配信URLを入力してください。');
      const account = await addCalendarYouTubeVideo(uid, videoId);
      return account instanceof NextResponse ? account : NextResponse.json({ account }, { headers: PRIVATE });
    }
    const channel = parseCalendarYouTubeChannel(body?.channel);
    if (!channel) throw new CalendarYouTubeError(400, 'YouTubeチャンネルのURLを入力してください。');
    if (body?.consent !== true) throw new CalendarYouTubeError(400, 'YouTube利用規約に同意してください。');
    const account = await connectCalendarYouTube(uid, channel);
    return account instanceof NextResponse ? account : NextResponse.json({ account }, { headers: PRIVATE });
  } catch (error) {
    if (error instanceof CalendarYouTubeError) {
      const headers = error.retryAt ? { ...PRIVATE, 'Retry-After': String(Math.max(1, Math.ceil((error.retryAt - Date.now()) / 1000))) } : PRIVATE;
      return NextResponse.json({ error: error.message }, { status: error.status, headers });
    }
    return NextResponse.json({ error: 'YouTube連携を処理できませんでした。' }, { status: 503, headers: PRIVATE });
  }
}

export const POST = (req: NextRequest) => handle(req, 'POST');
export const DELETE = (req: NextRequest) => handle(req, 'DELETE');
