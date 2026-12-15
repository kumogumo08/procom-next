import { isIP, SocketAddress } from 'node:net';

export function nextRateCount(current: number, limit: number): { count: number; ok: boolean } {
  if (current >= limit) return { count: current, ok: false };
  return { count: current + 1, ok: true };
}

const buckets = new Map<string, { count: number; resetAt: number }>();
const MAX_LOCAL_BUCKETS = 4096;
let nextSweepAt = 0;

/** 単一インスタンス向け。分散環境ではリクエスト数の上限にはならない。 */
export function allowRequest(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    if (!current && buckets.size >= MAX_LOCAL_BUCKETS) {
      if (now >= nextSweepAt) {
        for (const [id, bucket] of buckets) {
          if (bucket.resetAt <= now) buckets.delete(id);
        }
        nextSweepAt = now + 1000;
      }
      if (buckets.size >= MAX_LOCAL_BUCKETS) return false;
    }
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}

/** Render の公開入口で Cloudflare が上書きする単一の IP を使う。 */
export function clientKey(headers: Headers, onRender = process.env.RENDER === 'true'): string {
  if (!onRender) return 'unknown';
  const address = headers.get('cf-connecting-ip')?.trim() ?? '';
  if (isIP(address) === 4) return address;
  if (address.includes('%') || isIP(address) !== 6) return 'unknown';
  const canonical = new SocketAddress({ address, family: 'ipv6' }).address;
  if (canonical.startsWith('::ffff:') && isIP(canonical.slice(7)) === 4) return canonical.slice(7);
  const [left, right] = canonical.split('::');
  const prefix = left ? left.split(':') : [];
  if (right !== undefined) {
    const suffix = right ? right.split(':') : [];
    prefix.push(...Array<string>(8 - prefix.length - suffix.length).fill('0'), ...suffix);
  }
  return `${prefix.slice(0, 4).join(':')}::/64`;
}
