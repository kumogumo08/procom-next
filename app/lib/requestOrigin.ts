const PRODUCTION_ORIGINS = new Set([
  'https://procom.jp',
  'https://www.procom.jp',
  'https://procom-next.onrender.com',
]);
const DEVELOPMENT_ORIGINS = new Set(['http://localhost:3000', 'http://127.0.0.1:3000']);
if (process.env.NODE_ENV === 'development' && process.env.PROCOM_DEVELOPMENT === '1' &&
    process.env.PROCOM_APPLE_DEV_ORIGIN?.startsWith('https://')) {
  DEVELOPMENT_ORIGINS.add(process.env.PROCOM_APPLE_DEV_ORIGIN);
}
const EMULATOR_ORIGINS = new Set(['http://localhost:3100', 'http://127.0.0.1:3100']);

export function isTrustedOrigin(origin: string | null, dev: boolean): boolean {
  if (!origin) return false;
  return PRODUCTION_ORIGINS.has(origin) || (dev && DEVELOPMENT_ORIGINS.has(origin));
}

const SERVICE_POST_PATHS = new Set([
  '/api/stripe/webhook',
  '/api/internal/account-deletion-resume',
  '/api/internal/calendar-pro-sync-now',
  '/api/internal/calendar-pro-twitch-refresh',
  '/api/internal/calendar-pro-twitcasting-refresh',
  '/api/internal/calendar-pro-youtube-refresh',
  '/api/internal/listing-sync',
]);

export function requiresMutationOrigin(method: string, pathname: string): boolean {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false;
  // These handlers authenticate the POST with a signature or a service credential.
  if (method === 'POST' && SERVICE_POST_PATHS.has(pathname)) return false;
  return true;
}

export function allowsMutationOrigin(headers: Headers, dev: boolean, emulator: boolean): boolean {
  if (headers.get('sec-fetch-site') === 'cross-site') return false;
  const allowed = (origin: string | null) => isTrustedOrigin(origin, dev) ||
    (emulator && origin !== null && EMULATOR_ORIGINS.has(origin));
  const origin = headers.get('origin');
  if (origin !== null) return allowed(origin);
  const referer = headers.get('referer');
  if (!referer) return false;
  try {
    const url = new URL(referer);
    return (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.username && !url.password && allowed(url.origin);
  } catch {
    return false;
  }
}
