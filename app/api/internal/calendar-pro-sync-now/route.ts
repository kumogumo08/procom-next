import { NextRequest, NextResponse } from 'next/server';
import { calendarSyncAuth } from '@/lib/calendarProSync';
import { calendarYouTubeEnabled } from '@/lib/calendarProYouTubeApi';
import { refreshCalendarYouTube } from '@/lib/calendarProYouTubeStore';
import { calendarTwitcastingEnabled, refreshCalendarTwitcasting } from '@/lib/calendarProTwitcastingStore';
import { calendarTwitchCanFetch } from '@/lib/calendarProTwitchApi';
import { refreshCalendarTwitch } from '@/lib/calendarProTwitchStore';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

export async function POST(req: NextRequest) {
  const project = process.env.FIREBASE_PROJECT_ID;
  const development = process.env.NODE_ENV === 'development' && process.env.PROCOM_DEVELOPMENT === '1' &&
    /^procom-dev(?:-[a-z0-9][a-z0-9-]*)?$/.test(project ?? '') && project === process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const status = calendarSyncAuth(req.headers.get('authorization'), process.env.CALENDAR_PRO_TWITCASTING_REFRESH_SECRET, development);
  if (status !== 200) return NextResponse.json({ error: status === 404 ? 'not found' : 'unauthorized' }, { status, headers });

  const body = await req.json().catch(() => null) as { provider?: unknown; uid?: unknown } | null;
  if (!body || (body.provider !== 'youtube' && body.provider !== 'twitcasting' && body.provider !== 'twitch') ||
      typeof body.uid !== 'string' || !/^[\w-]{1,128}$/.test(body.uid)) {
    return NextResponse.json({ error: '同期対象のサービスとProcomユーザーUIDを指定してください。' }, { status: 400, headers });
  }
  const provider = {
    youtube: { enabled: calendarYouTubeEnabled(), refresh: refreshCalendarYouTube },
    twitcasting: { enabled: calendarTwitcastingEnabled() && !!process.env.TWITCASTING_CLIENT_ID?.trim() &&
      !!process.env.TWITCASTING_CLIENT_SECRET?.trim(), refresh: refreshCalendarTwitcasting },
    twitch: { enabled: calendarTwitchCanFetch(), refresh: refreshCalendarTwitch },
  }[body.provider];
  if (!provider.enabled) {
    return NextResponse.json({ error: '連携が停止中か、開発用API認証情報がありません。' }, { status: 503, headers });
  }

  try {
    const result = await provider.refresh(false, body.uid);
    if (result.busy) return NextResponse.json({ ...result, error: '既存の同期が実行中です。' }, { status: 409, headers });
    if (result.failed) return NextResponse.json({ ...result, error: '配信予定を同期できませんでした。' },
      { status: 'retryAt' in result && result.retryAt ? 429 : 503, headers });
    if (!result.refreshed) return NextResponse.json({ ...result, error: '同期できる連携が見つかりません。' }, { status: 404, headers });
    return NextResponse.json(result, { headers });
  } catch {
    return NextResponse.json({ error: '配信予定を同期できませんでした。' }, { status: 503, headers });
  }
}
