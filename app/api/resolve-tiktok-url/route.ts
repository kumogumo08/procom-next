import { NextRequest, NextResponse } from 'next/server';
import { allowRequest, clientKey } from '@/lib/rateLimit';
import { isTikTokVideoUrl, parseTikTokUrl, resolveTikTokVideoUrl, TikTokResolveError } from '@/lib/tiktokResolve';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  let url: unknown;
  try {
    const body = (await req.json()) as { url?: unknown } | null;
    url = body?.url;
  } catch {
    return NextResponse.json({ error: 'TikTok動画URLではありません' }, { status: 400 });
  }

  try {
    if (typeof url !== 'string') throw new TikTokResolveError(400);
    const parsed = parseTikTokUrl(url.trim());
    if (isTikTokVideoUrl(parsed)) return NextResponse.json({ resolvedUrl: parsed.href });
    const { allowDistributed } = await import('@/lib/rateLimitStore');
    if (!allowRequest('tiktok:instance', 120, 60_000) ||
        !(await allowDistributed(`tiktok:${clientKey(req.headers)}`, 20, 60_000))) {
      return NextResponse.json({ error: '時間をおいてから再試行してください' }, { status: 429 });
    }
    const resolvedUrl = await resolveTikTokVideoUrl(parsed.href);
    return NextResponse.json({ resolvedUrl });
  } catch (err: unknown) {
    if (err instanceof TikTokResolveError && err.status === 400) {
      return NextResponse.json({ error: 'TikTok動画URLではありません' }, { status: 400 });
    }
    console.error('TikTok URL解決エラー');
    return NextResponse.json({ error: 'URL解決に失敗しました' }, { status: 500 });
  }
}
