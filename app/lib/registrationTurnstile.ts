import 'server-only';

export async function verifyRegistrationToken(token: unknown): Promise<boolean> {
  if (typeof token !== 'string' || !token.trim() || token.length > 2048) return false;
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  const hosts = (process.env.TURNSTILE_HOSTNAMES ?? 'procom.jp').split(',').map(s => s.trim()).filter(Boolean);
  if (!secret || !hosts.length) throw new Error('Turnstile configuration missing');

  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret, response: token }),
    signal: AbortSignal.timeout(6000),
    cache: 'no-store',
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Turnstile unavailable');
  const result = await response.json();
  return result.success === true && result.action === 'register' && hosts.includes(result.hostname);
}
