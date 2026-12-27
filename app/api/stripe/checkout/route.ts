import { NextRequest, NextResponse } from 'next/server';

import { startProCheckout } from '@/lib/proCheckoutServer';
import { resolveVerifiedSession } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PRIVATE = { 'Cache-Control': 'private, no-store' };

export async function POST(req: NextRequest) {
  const session = await resolveVerifiedSession(req, 'proCheckout');
  if (session instanceof NextResponse) return session;
  if (!session?.uid) {
    return NextResponse.json({ error: '未ログインです' }, { status: 401, headers: PRIVATE });
  }
  const result = await startProCheckout({
    uid: session.uid,
    origin: req.headers.get('origin'),
    dev: process.env.NODE_ENV !== 'production',
    body: await req.json().catch(() => null),
    now: Math.floor(Date.now() / 1000),
  });
  if (result.url) return NextResponse.json({ url: result.url }, { headers: PRIVATE });
  return NextResponse.json({ error: result.error ?? '決済を開始できません' }, { status: result.status, headers: PRIVATE });
}
