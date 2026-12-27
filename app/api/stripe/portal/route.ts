import { NextRequest, NextResponse } from 'next/server';

import { startProPortal } from '@/lib/proPortalServer';
import { resolveVerifiedSession } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PRIVATE = { 'Cache-Control': 'private, no-store' };

export async function POST(req: NextRequest) {
  const session = await resolveVerifiedSession(req, 'billingPortal');
  if (session instanceof NextResponse) return session;
  if (!session?.uid) {
    return NextResponse.json({ error: '未ログインです' }, { status: 401, headers: PRIVATE });
  }
  const result = await startProPortal({
    uid: session.uid,
    origin: req.headers.get('origin'),
    dev: process.env.NODE_ENV !== 'production',
    body: await req.json().catch(() => null),
  });
  if (result.url) return NextResponse.json({ url: result.url }, { headers: PRIVATE });
  return NextResponse.json({ error: result.error ?? 'ポータルを開けません' }, { status: result.status, headers: PRIVATE });
}
