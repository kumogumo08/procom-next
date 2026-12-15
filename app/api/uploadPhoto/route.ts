import { NextResponse } from 'next/server';

// The retired cookie-only endpoint rejected all requests. Keep its 401 response.
export async function POST() {
  return NextResponse.json({ error: '未ログインです' }, { status: 401 });
}
