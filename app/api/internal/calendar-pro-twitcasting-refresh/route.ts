import { NextRequest, NextResponse } from 'next/server';
import { calendarSyncAuth } from '@/lib/calendarProSync';
import { calendarTwitcastingEnabled, refreshCalendarTwitcasting } from '@/lib/calendarProTwitcastingStore';

export const runtime = 'nodejs';
const PRIVATE = { 'Cache-Control': 'private, no-store' };

export async function POST(req: NextRequest) {
  const sync = calendarTwitcastingEnabled();
  const status = calendarSyncAuth(req.headers.get('authorization'), process.env.CALENDAR_PRO_TWITCASTING_REFRESH_SECRET,
    sync || process.env.CALENDAR_PRO_TWITCASTING_CLEANUP_ENABLED === '1');
  if (status !== 200) {
    return NextResponse.json({ error: status === 404 ? 'not found' : 'unauthorized' }, { status, headers: PRIVATE });
  }
  try {
    return NextResponse.json(await refreshCalendarTwitcasting(!sync), { headers: PRIVATE });
  } catch {
    return NextResponse.json({ error: 'refresh unavailable' }, { status: 503, headers: PRIVATE });
  }
}
