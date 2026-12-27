import { musicVideos } from '@/lib/musicProYouTubeServer';
import { NextRequest, NextResponse } from 'next/server';
import { isCalendarYouTubeVideoId } from '@/lib/calendarProYouTube';
import { readPhotoBoardAccess } from '@/lib/photoBoardAccessServer';
import { allowDistributed } from '@/lib/rateLimitStore';
import { resolveVerifiedSession } from '@/lib/session';
import { isTrustedOrigin } from '@/lib/spotlightModeration';

const headers = { 'Cache-Control': 'private, no-store' };
const fail = (status: number) => NextResponse.json({ ok: false }, { status, headers });

export async function POST(req: NextRequest) {
  try {
    if (!isTrustedOrigin(req.headers.get('origin'), process.env.NODE_ENV !== 'production')) return fail(403);
    const id = req.nextUrl.searchParams.get('id');
    if (!isCalendarYouTubeVideoId(id)) return fail(400);
    const session = await resolveVerifiedSession(req);
    if (session instanceof NextResponse) return session;
    if (!session?.uid) return fail(401);
    if (!(await readPhotoBoardAccess(session.uid)).edit) return fail(403);
    if (!await allowDistributed('music-pro:' + session.uid, 25, 3600000)) return fail(429);
    const videos = await musicVideos([id]);
    if (!Object.hasOwn(videos, id)) return fail(404);
    return NextResponse.json(videos[id], { headers });
  } catch {
    return fail(503);
  }
}
