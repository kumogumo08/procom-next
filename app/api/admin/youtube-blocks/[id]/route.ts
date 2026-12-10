import { NextRequest, NextResponse } from 'next/server';
import {
  readCalendarYouTubeBlock, setCalendarYouTubeBlock,
} from '@/lib/calendarProYouTubeStore';
import { normalizeYouTubeChannelId } from '@/lib/youtubeLatest';
import { CalendarYouTubeError } from '@/lib/calendarProYouTubeApi';
import { isAdmin } from '@/lib/isAdmin';
import { resolveSessionUid } from '@/lib/session';
import { isTrustedOrigin } from '@/lib/spotlightModeration';

export const runtime = 'nodejs';
const PRIVATE = { 'Cache-Control': 'private, no-store' };
type Context = { params: Promise<{ id: string }> };

async function handle(req: NextRequest, { params }: Context, write: boolean) {
  try {
    const actor = await resolveSessionUid(req);
    if (actor instanceof NextResponse) return actor;
    if (!actor || !isAdmin(actor) || (write && !isTrustedOrigin(req.headers.get('origin'), process.env.NODE_ENV !== 'production'))) {
      return NextResponse.json({ error: '操作する権限がありません。' }, { status: 403, headers: PRIVATE });
    }
    const { id } = await params;
    if (normalizeYouTubeChannelId(id) !== id) {
      return NextResponse.json({ error: 'YouTubeのチャンネルIDを指定してください。' }, { status: 400, headers: PRIVATE });
    }
    if (!write) return NextResponse.json(await readCalendarYouTubeBlock(id), { headers: PRIVATE });

    const body: unknown = req.headers.get('content-type')?.split(';')[0].trim() === 'application/json'
      ? await req.json().catch(() => null) : null;
    const value = body && typeof body === 'object' && 'blocked' in body ? body.blocked : undefined;
    if (typeof value !== 'boolean') {
      return NextResponse.json({ error: 'blocked に true または false を指定してください。' }, { status: 400, headers: PRIVATE });
    }
    return NextResponse.json(await setCalendarYouTubeBlock(id, value, actor), { headers: PRIVATE });
  } catch (error) {
    if (error instanceof CalendarYouTubeError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers: PRIVATE });
    }
    return NextResponse.json({ error: '操作結果を確認できません。再実行する前に禁止状態を確認してください。' },
      { status: 503, headers: PRIVATE });
  }
}

export const GET = (req: NextRequest, context: Context) => handle(req, context, false);
export const POST = (req: NextRequest, context: Context) => handle(req, context, true);
