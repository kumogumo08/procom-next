import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { allowsMutationOrigin, requiresMutationOrigin } from '@/lib/requestOrigin';

const RENDER_HOST = 'procom-next.onrender.com';
const PRODUCTION_HOST = 'procom.jp';
const REDIRECT_EXCLUDED_PATHS = new Set([
  // Google Search Console ownership verification
  '/googleeb841dae764c019b.html',
  // Allow auth pages to be debugged on Render directly (avoid redirect to procom.jp)
  '/login',
  '/register',
  '/forgot-password',
  '/reset',
  '/api/logout',
  // Stripe の Webhook は POST のまま届ける。転送すると署名検証に失敗する。
  '/api/stripe/webhook',
]);

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (requiresMutationOrigin(request.method, path) && !allowsMutationOrigin(
    request.headers, process.env.NODE_ENV === 'development', process.env.PROCOM_EMULATOR === '1',
  )) {
    return NextResponse.json({ error: '許可されていないリクエスト元です' }, {
      status: 403, headers: { 'Cache-Control': 'private, no-store' },
    });
  }

  if (REDIRECT_EXCLUDED_PATHS.has(path)) {
    return NextResponse.next();
  }

  const forwardedHost = request.headers.get('x-forwarded-host');
  const rawHost = forwardedHost ?? request.headers.get('host') ?? '';
  const host = rawHost.split(':')[0].toLowerCase();

  if (host !== RENDER_HOST) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-procom-path', request.nextUrl.pathname);
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    const hasQuery = Boolean(request.nextUrl.searchParams.get('q')?.trim());
    const sharedYouTube = path.startsWith('/api/youtube/');
    if (!sharedYouTube && (path.startsWith('/api/') || (path === '/users' && hasQuery) || path.startsWith('/user/'))) {
      response.headers.set('Cache-Control', 'private, no-store');
    }
    return response;
  }

  const redirectUrl = request.nextUrl.clone();
  redirectUrl.protocol = 'https:';
  redirectUrl.hostname = 'procom.jp';
  redirectUrl.port = '';
  return NextResponse.redirect(redirectUrl, 301);
}

export const config = {
  matcher: '/:path*',
};
