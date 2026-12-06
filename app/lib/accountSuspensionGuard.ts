import 'server-only';

import { NextResponse } from 'next/server';

import { db } from '@/lib/firebase-admin';

import { readUserSuspended } from '@/lib/accountSuspension';
import { ACCOUNT_DELETIONS_COLLECTION } from '@/lib/activeSession';

export const SUSPENDED_WRITE_MESSAGE = 'このアカウントは停止されています';

const PRIVATE = { 'Cache-Control': 'private, no-store' };

export function suspendedWriteResponse(): NextResponse {
  return NextResponse.json({ error: SUSPENDED_WRITE_MESSAGE }, { status: 403, headers: PRIVATE });
}

/** 認証済みの通常操作。退会 API からは呼ばない。 */
export async function rejectIfSuspended(uid: string): Promise<NextResponse | null> {
  const snap = await db.collection('users').doc(uid).get();
  if (readUserSuspended(snap.data())) return suspendedWriteResponse();
  return null;
}

/** 書き込みと同じトランザクションでアカウント状態を確認する。コールバックはDB更新のみ。 */
export function updateActiveUser<T>(
  uid: string,
  update: (tx: FirebaseFirestore.Transaction, user: FirebaseFirestore.DocumentSnapshot) => T,
): Promise<T | NextResponse> {
  const userRef = db.collection('users').doc(uid);
  const markerRef = db.collection(ACCOUNT_DELETIONS_COLLECTION).doc(uid);
  return db.runTransaction(async (tx) => {
    const [user, marker] = await tx.getAll(userRef, markerRef);
    if (!user.exists || user.get('deletionPending') === true || marker.get('status') === 'in_progress') {
      return NextResponse.json({ error: 'ユーザーが存在しません' }, { status: 404, headers: PRIVATE });
    }
    if (readUserSuspended(user.data())) return suspendedWriteResponse();
    return update(tx, user);
  });
}
