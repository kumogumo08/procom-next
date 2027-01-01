import { assertDevelopmentTarget } from './scripts/development/env.mjs';

if (process.env.NODE_ENV === 'development' && process.env.PROCOM_EMULATOR !== '1') {
  assertDevelopmentTarget(process.env);
}

const storageBuckets = ['procom-fea80.firebasestorage.app'];
const developmentProject = process.env.FIREBASE_PROJECT_ID;
if (process.env.PROCOM_DEVELOPMENT === '1' && /^procom-dev(?:-[a-z0-9][a-z0-9-]*)?$/.test(developmentProject ?? '')) {
  storageBuckets.push(`${developmentProject}.firebasestorage.app`);
}

// Keep external embeds and authentication working while evaluating stricter directives.
const reportOnlyCsp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "script-src 'self' https://challenges.cloudflare.com https://appleid.cdn-apple.com/appleauth/ https://accounts.google.com/gsi/ 'unsafe-inline' https://platform.twitter.com https://platform.x.com https://www.youtube.com https://www.tiktok.com https://www.instagram.com https://www.gstatic.com https://apis.google.com https://www.googletagmanager.com https://js.stripe.com",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' https: data: blob:",
  "font-src 'self' https: data:",
  "connect-src 'self' https: wss:",
  "frame-src 'self' https://challenges.cloudflare.com https://accounts.google.com/gsi/ https://www.youtube.com https://www.youtube-nocookie.com https://www.tiktok.com https://platform.twitter.com https://syndication.twitter.com https://platform.x.com https://www.instagram.com https://*.firebaseapp.com https://js.stripe.com https://hooks.stripe.com https://*.thebase.in https://*.base.shop",
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.NODE_ENV === 'development' && process.env.PROCOM_APPLE_DEV_ORIGIN
    ? { allowedDevOrigins: [new URL(process.env.PROCOM_APPLE_DEV_ORIGIN).hostname] } : {}),
  trailingSlash: false,
  poweredByHeader: false,
  async headers() {
    const rules = [{
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        { key: 'Content-Security-Policy-Report-Only', value: reportOnlyCsp },
      ],
    }];
    rules.push({
      source: '/:page(login|register|account|account/suspended)',
      headers: [
        { key: 'Referrer-Policy', value: process.env.NODE_ENV === 'development' ? 'no-referrer-when-downgrade' : 'strict-origin-when-cross-origin' },
        { key: 'Cache-Control', value: 'private, no-store' },
      ],
    });
    rules.push({
      source: '/:page(forgot-password|reset|profile/setup|deleted)',
      headers: [
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Cache-Control', value: 'private, no-store' },
      ],
    });
    if (process.env.NODE_ENV === 'production') {
      rules.push({
        source: '/:path*',
        has: [{ type: 'host', value: '(?:(?:www\\.)?procom\\.jp|procom-next\\.onrender\\.com)' }],
        headers: [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }],
      });
    }
    return rules;
  },
  // next build が稼働中の開発サーバーの CSS やチャンクを消さないよう、出力先を分ける。
  distDir: process.env.PROCOM_EMULATOR === '1' ? '.next-emulator'
    : process.env.NODE_ENV === 'development' ? '.next-dev' : '.next',
  output: 'standalone',
  reactStrictMode: true,
  // Keep FIREBASE_KEY_PATH server-side and resolve it at runtime.
  images: {
    dangerouslyAllowSVG: false,
    remotePatterns: storageBuckets.map((bucket) => ({
      protocol: 'https',
      hostname: 'firebasestorage.googleapis.com',
      port: '',
      pathname: `/v0/b/${bucket}/o/**`,
    })),
  },
  experimental: {
    // 必要があればここに書く
  },
  serverExternalPackages: ['sharp', 'stripe', 'google-auth-library'],
  // revalidate が60秒のページは s-maxage=60, stale-while-revalidate=60 になる。
  expireTime: 120,
  /**
   * Windows 等で dev 時に .next 内チャンク参照が不整合になる事例への対策:
   * 開発中は webpack の永続ファイルキャッシュを使わずメモリキャッシュに寄せる。
   * （初回コンパイルはやや重くなるが、壊れたキャッシュを抱え続けにくい）
   */
  webpack: (config, { dev }) => {
    if (dev) {
      config.cache = { type: 'memory' };
    }
    return config;
  },
};

export default nextConfig;
