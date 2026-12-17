import 'server-only';

import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { assertServerEmulator } from '@/lib/firebaseEmulator';
import { db } from '@/lib/firebase-admin';
import { calendarProAccess } from '@/lib/calendarProAccess';
import { isOnboardingBlocked } from '@/lib/onboarding';

const WORK_TIMEOUT_MS = 90_000;
const LEASE_MS = 120_000;
const leaseContext = new AsyncLocalStorage<{
  lock: FirebaseFirestore.DocumentReference;
  owner: string;
  deadline: number;
  signal: AbortSignal;
}>();

export function checkCalendarSyncDeadline(): void {
  const context = leaseContext.getStore();
  if (context && (context.signal.aborted || Date.now() >= context.deadline)) {
    throw new Error('calendar sync deadline exceeded');
  }
}

export function calendarRequestSignal(timeoutMs: number): AbortSignal {
  checkCalendarSyncDeadline();
  const timeout = AbortSignal.timeout(timeoutMs);
  const context = leaseContext.getStore();
  return context ? AbortSignal.any([timeout, context.signal]) : timeout;
}

export function calendarSyncTransaction<T>(work: (tx: FirebaseFirestore.Transaction) => Promise<T>): Promise<T> {
  const context = leaseContext.getStore();
  if (!context) return db.runTransaction(work);
  return db.runTransaction(async (tx) => {
    checkCalendarSyncDeadline();
    const current = await tx.get(context.lock);
    if (current.get('lease') !== context.owner || !(Number(current.get('until')) > Date.now())) {
      throw new Error('calendar sync lease lost');
    }
    const result = await work(tx);
    checkCalendarSyncDeadline();
    return result;
  });
}

export function calendarSyncLocal(): boolean {
  try {
    assertServerEmulator();
    return true;
  } catch {
    return false;
  }
}

export function calendarSyncAuth(authorization: string | null, secret: string | undefined, enabled = calendarSyncLocal()): 404 | 401 | 200 {
  if (!enabled || !secret || secret.length < 32) return 404;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authorization ?? '');
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? 200 : 401;
}

export async function calendarSyncEligible(user: FirebaseFirestore.DocumentSnapshot): Promise<boolean> {
  const profile = user.get('profile') ?? {};
  const order = profile.settings?.sectionOrder;
  return user.exists && Array.isArray(order) && order.includes('CalendarPro') &&
    !isOnboardingBlocked(profile) &&
    calendarProAccess(profile, user.id, user.id, user.data()).edit;
}

export async function calendarSyncTarget(
  uid: string, field: string, accounts: FirebaseFirestore.CollectionReference,
): Promise<FirebaseFirestore.DocumentSnapshot[]> {
  const owner = await db.collection('users').doc(uid).get();
  if (!await calendarSyncEligible(owner)) return [];
  const id: unknown = owner.get(field);
  if (typeof id !== 'string' || !/^[\w:.\-]{1,100}$/.test(id) || id === '.' || id === '..') return [];
  const account = await accounts.doc(id).get();
  return account.exists ? [account] : [];
}

export async function withCalendarSyncLease<T>(
  lock: FirebaseFirestore.DocumentReference, work: () => Promise<T>, scheduled = true,
): Promise<T | null> {
  const startedAt = Date.now();
  const lease = randomUUID();
  const acquired = await db.runTransaction(async (tx) => {
    const current = await tx.get(lock);
    const now = Date.now();
    if (Number(current.get('until') ?? 0) > now || now >= startedAt + WORK_TIMEOUT_MS) return false;
    tx.set(lock, { lease, until: now + LEASE_MS });
    return true;
  });
  const log = (status: string, result?: T) => {
    if (scheduled) console.info('calendar-sync', JSON.stringify({
      job: lock.parent.id, startedAt, finishedAt: Date.now(), status, result,
    }));
  };
  if (!acquired) {
    log('busy');
    return null;
  }
  try {
    const context = {
      lock, owner: lease, deadline: startedAt + WORK_TIMEOUT_MS,
      signal: AbortSignal.timeout(Math.max(0, startedAt + WORK_TIMEOUT_MS - Date.now())),
    };
    const result = await leaseContext.run(context, async () => {
      checkCalendarSyncDeadline();
      const value = await work();
      checkCalendarSyncDeadline();
      return value;
    });
    log('finished', result);
    return result;
  } catch (error) {
    log('failed');
    throw error;
  } finally {
    await db.runTransaction(async (tx) => {
      if ((await tx.get(lock)).get('lease') === lease) tx.delete(lock);
    });
  }
}
