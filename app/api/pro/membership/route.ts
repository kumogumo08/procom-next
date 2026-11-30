import { NextRequest, NextResponse } from 'next/server';

import { loadProContract } from '@/lib/proOfferServer';
import { resolveVerifiedSession } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PRIVATE = { 'Cache-Control': 'private, no-store' };

export async function GET(req: NextRequest) {
  const session = await resolveVerifiedSession(req);
  if (session instanceof NextResponse) return session;
  if (!session?.uid) {
    return NextResponse.json({ error: '未ログインです' }, { status: 401, headers: PRIVATE });
  }
  const loaded = await loadProContract(session.uid);
  if (!loaded.ok) {
    return NextResponse.json({ error: '契約を確認できません' }, { status: 503, headers: PRIVATE });
  }
  return NextResponse.json(loaded.contract, { headers: PRIVATE });
}
