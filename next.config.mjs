/** @type {import('next').NextConfig} */
const nextConfig = {
  trailingSlash: false,
  output: 'standalone',
  reactStrictMode: true,
  // Keep FIREBASE_KEY_PATH server-side and resolve it at runtime.
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
        pathname: '/**',
      },
    ],
  },
  experimental: {
    // 必要があればここに書く
  },
  serverExternalPackages: ['sharp', 'stripe'],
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
