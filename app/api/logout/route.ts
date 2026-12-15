import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/session';

export async function POST(req: NextRequest) {
  const response = new NextResponse(null, {
    status: 303,
    headers: { Location: '/top', 'Cache-Control': 'private, no-store' },
  });
  return clearSessionCookie(req, response);
}
