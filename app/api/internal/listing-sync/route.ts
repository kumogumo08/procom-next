import { NextRequest, NextResponse } from 'next/server';

import { readListingHealth, runListingWorker } from '@/lib/listing/firestoreListing';
import { sweepExpiredPhotos } from '@/lib/photoGc';
import { db } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

const PRIVATE = { 'Cache-Control': 'private, no-store' };

function authorized(req: NextRequest): boolean {
  const secret = process.env.LISTING_SYNC_SECRET;
  if (!secret) return false;
  const header = req.headers.get('authorization') ?? '';
  return header === `Bearer ${secret}`;
}

export async function GET(req: NextRequest) {
  if (!process.env.LISTING_SYNC_SECRET) {
    return NextResponse.json({ error: 'LISTING_SYNC_SECRET が未設定です' }, { status: 503, headers: PRIVATE });
  }
  if (!authorized(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: PRIVATE });
  }
  const health = await readListingHealth();
  return NextResponse.json(health, { headers: PRIVATE });
}

export async function POST(req: NextRequest) {
  if (!process.env.LISTING_SYNC_SECRET) {
    return NextResponse.json({ error: 'LISTING_SYNC_SECRET が未設定です' }, { status: 503, headers: PRIVATE });
  }
  if (!authorized(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: PRIVATE });
  }
  const startedAt = Date.now();
  console.info('listing-sync-start', JSON.stringify({ startedAt }));
  const result = await runListingWorker(`cron-${startedAt}`);
  const health = await readListingHealth();
  const photoGcStartedAt = Date.now();
  let photoGc = { examined: 0, deleted: 0, kept: 0, failed: 0, batchFull: false, oldestDueAt: null as number | null };
  let sweepFailed = false;
  try {
    photoGc = await sweepExpiredPhotos();
  } catch (err: unknown) {
    sweepFailed = true;
    console.error('photo gc sweep failed:', err instanceof Error ? err.name : 'error');
  }
  const finishedAt = new Date().toISOString();
  const photoGcHealth = {
    ...photoGc, sweepFailed, lastStartedAt: new Date(photoGcStartedAt).toISOString(), lastFinishedAt: finishedAt,
    ...(!sweepFailed && photoGc.failed === 0 ? { lastOkAt: finishedAt } : {}),
  };
  console.info('photo-gc-sweep', JSON.stringify(photoGcHealth));
  try {
    await db.doc('directoryMeta/health').set({ photoGc: photoGcHealth }, { merge: true });
  } catch (err: unknown) {
    console.error('photo gc health write failed:', err instanceof Error ? err.name : 'error');
  }
  return NextResponse.json(
    { processed: result.processed, skippedLock: result.skippedLock, health, photoGc: { ...photoGc, sweepFailed } },
    { headers: PRIVATE }
  );
}
