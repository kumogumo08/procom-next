import { NextRequest, NextResponse } from 'next/server';
import { calendarProAccess } from '@/lib/calendarProAccess';
import { twitcastingScreenIdFromUrl } from '@/lib/calendarProTwitcasting';
import {
  CALENDAR_TWITCASTING_FIELD, CalendarTwitcastingError, calendarTwitcastingEnabled,
  connectCalendarTwitcasting, disconnectCalendarTwitcasting, readCalendarTwitcasting,
} from '@/lib/calendarProTwitcastingStore';
import { db } from '@/lib/firebase-admin';
import { isOnboardingBlocked } from '@/lib/onboarding';
import { resolveSessionUid } from '@/lib/session';

export const runtime = 'nodejs';
const PRIVATE = { 'Cache-Control': 'private, no-store' };

async function handle(req: NextRequest, method: 'GET' | 'POST' | 'DELETE') {
  if (method !== 'DELETE' && !calendarTwitcastingEnabled()) {
    return NextResponse.json({ error: 'ツイキャス連携は停止中です。' }, { status: 404, headers: PRIVATE });
  }
  try {
    const uid = await resolveSessionUid(req);
    if (uid instanceof NextResponse) return uid;
    if (!uid) throw new CalendarTwitcastingError(401, 'ログインしてください。');
    if (method === 'DELETE') {
      if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
        throw new CalendarTwitcastingError(400, '送信形式が正しくありません。');
      }
      const result = await disconnectCalendarTwitcasting(uid);
      return result instanceof NextResponse ? result : NextResponse.json({ account: result }, { headers: PRIVATE });
    }
    const user = await db.collection('users').doc(uid).get();
    const profile = user.get('profile') ?? {};
    if (!user.exists || isOnboardingBlocked(profile) ||
        !calendarProAccess(profile, uid, uid, user.data()).edit) {
      throw new CalendarTwitcastingError(403, 'LIVE CALENDARの編集権限がありません。');
    }
    const id = user.get(CALENDAR_TWITCASTING_FIELD);
    if (method === 'GET') return NextResponse.json({ account: await readCalendarTwitcasting(id) }, { headers: PRIVATE });
    if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      throw new CalendarTwitcastingError(400, '送信形式が正しくありません。');
    }
    const body = await req.json().catch(() => null) as { url?: unknown } | null;
    const screenId = twitcastingScreenIdFromUrl(body?.url);
    if (!screenId) throw new CalendarTwitcastingError(400, 'ツイキャスのアカウントURLを入力してください。');
    const account = await connectCalendarTwitcasting(uid, screenId);
    return account instanceof NextResponse ? account : NextResponse.json({ account }, { headers: PRIVATE });
  } catch (error) {
    if (error instanceof CalendarTwitcastingError) {
      const headers = error.retryAt ? { ...PRIVATE, 'Retry-After': String(Math.max(1, Math.ceil((error.retryAt - Date.now()) / 1000))) } : PRIVATE;
      return NextResponse.json({ error: error.message }, { status: error.status, headers });
    }
    return NextResponse.json({ error: 'ツイキャス連携を処理できませんでした。' }, { status: 503, headers: PRIVATE });
  }
}

export const GET = (req: NextRequest) => handle(req, 'GET');
export const POST = (req: NextRequest) => handle(req, 'POST');
export const DELETE = (req: NextRequest) => handle(req, 'DELETE');
