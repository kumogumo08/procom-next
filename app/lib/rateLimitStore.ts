import 'server-only';

import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';

import { db } from '@/lib/firebase-admin';

import { nextRateCount } from './rateLimit';

export function rateLimitBucket(key: string, windowMs: number, now = Date.now(), offsetMs = 0) {
  const bucket = Math.floor((now + offsetMs) / windowMs);
  const hash = createHash('sha256').update(key).digest('hex').slice(0, 20);
  return {
    ref: db.collection('rateLimits').doc(`${bucket}_${hash}`),
    resetAt: (bucket + 1) * windowMs - offsetMs,
  };
}

type RateBucket = ReturnType<typeof rateLimitBucket>;
const denied = new Map<string, number>();

export function isRateLimitBlocked(bucket: RateBucket): boolean {
  return (denied.get(bucket.ref.id) ?? 0) > Date.now();
}

export function rememberRateLimitBlock(bucket: RateBucket) {
  if (denied.size >= 1024) {
    const first = denied.keys().next().value;
    if (first !== undefined) denied.delete(first);
  }
  denied.set(bucket.ref.id, bucket.resetAt);
}

export async function readRateLimit(tx: FirebaseFirestore.Transaction, bucket: RateBucket, limit: number) {
  const snap = await tx.get(bucket.ref);
  const count = snap.get('count');
  return nextRateCount(typeof count === 'number' ? count : 0, limit);
}

export function writeRateLimit(tx: FirebaseFirestore.Transaction, bucket: RateBucket, count: number) {
  tx.set(bucket.ref, { count, expiresAt: Timestamp.fromMillis(bucket.resetAt) });
}

/** 複数インスタンスで同じ上限を共有する。 */
export async function allowDistributed(key: string, limit: number, windowMs: number): Promise<boolean> {
  const bucket = rateLimitBucket(key, windowMs);
  if (isRateLimitBlocked(bucket)) return false;
  const allowed = await db.runTransaction(async (tx) => {
    const next = await readRateLimit(tx, bucket, limit);
    if (!next.ok) return false;
    writeRateLimit(tx, bucket, next.count);
    return true;
  });
  if (!allowed) rememberRateLimitBlock(bucket);
  return allowed;
}
