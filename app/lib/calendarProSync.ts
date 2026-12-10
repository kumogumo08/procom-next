import 'server-only';

import { randomUUID, timingSafeEqual } from 'node:crypto';
import { assertServerEmulator } from '@/lib/firebaseEmulator';
import { db } from '@/lib/firebase-admin';
import { calendarProAccess } from '@/lib/calendarProAccess';
import { isOnboardingBlocked } from '@/lib/onboarding';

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
  lock: FirebaseFirestore.DocumentReference, work: () => Promise<T>,
): Promise<T | null> {
  const lease = randomUUID();
  const acquired = await db.runTransaction(async (tx) => {
    const current = await tx.get(lock);
    const now = Date.now();
    if (Number(current.get('until') ?? 0) > now) return false;
    tx.set(lock, { lease, until: now + 5 * 60 * 1000 });
    return true;
  });
  if (!acquired) return null;
  try {
    return await work();
  } finally {
    await db.runTransaction(async (tx) => {
      if ((await tx.get(lock)).get('lease') === lease) tx.delete(lock);
    });
  }
}
