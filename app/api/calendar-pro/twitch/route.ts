import { NextRequest, NextResponse } from 'next/server';
import { calendarSyncLocal } from '@/lib/calendarProSync';
import { twitchLogin } from '@/lib/calendarProTwitch';
import { CalendarTwitchError } from '@/lib/calendarProTwitchApi';
import { connectCalendarTwitch, disconnectCalendarTwitch } from '@/lib/calendarProTwitchStore';
import { resolveSessionUid } from '@/lib/session';
import { isTrustedOrigin } from '@/lib/spotlightModeration';

export const runtime = 'nodejs';
const PRIVATE = { 'Cache-Control': 'private, no-store' };

async function handle(req: NextRequest, method: 'POST' | 'DELETE') {
  try {
    const uid = await resolveSessionUid(req);
    if (uid instanceof NextResponse) return uid;
    if (!uid) throw new CalendarTwitchError(401, 'ログインしてください。');
    const origin = req.headers.get('origin');
    const localOrigin = origin && calendarSyncLocal() && origin === process.env.NEXT_PUBLIC_BASE_URL;
    if (!localOrigin && !isTrustedOrigin(origin, process.env.NODE_ENV !== 'production')) {
      throw new CalendarTwitchError(403, '操作する権限がありません。');
    }
    if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      throw new CalendarTwitchError(400, '送信形式が正しくありません。');
    }
    if (method === 'DELETE') {
      const result = await disconnectCalendarTwitch(uid);
      return result instanceof NextResponse ? result : NextResponse.json({ account: result }, { headers: PRIVATE });
    }
    const body = await req.json().catch(() => null) as { channel?: unknown; consent?: unknown } | null;
    const login = twitchLogin(body?.channel);
    if (!login) throw new CalendarTwitchError(400, 'TwitchチャンネルのURLまたはユーザー名を入力してください。');
    if (body?.consent !== true) throw new CalendarTwitchError(400, '掲載への同意が必要です。');
    const account = await connectCalendarTwitch(uid, login);
    return account instanceof NextResponse ? account : NextResponse.json({ account }, { headers: PRIVATE });
  } catch (error) {
    if (error instanceof CalendarTwitchError) {
      const headers = error.retryAt ? { ...PRIVATE, 'Retry-After': String(Math.max(1, Math.ceil((error.retryAt - Date.now()) / 1000))) } : PRIVATE;
      return NextResponse.json({ error: error.message }, { status: error.status, headers });
    }
    return NextResponse.json({ error: 'Twitch連携を処理できませんでした。' }, { status: 503, headers: PRIVATE });
  }
}

export const POST = (req: NextRequest) => handle(req, 'POST');
export const DELETE = (req: NextRequest) => handle(req, 'DELETE');
