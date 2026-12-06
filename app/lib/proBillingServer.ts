/**
 * billing/{uid} を読む。文書は作らないし、更新しない。
 * uid はサーバーが確認したセッションのものに限る。
 */
import 'server-only';

import { readUserSuspended } from '@/lib/accountSuspension';
import { db } from '@/lib/firebase-admin';
import { paidBlockAccess, readPastDueGraceSeconds, type PaidBlockAccess } from '@/lib/proAccess';
import { BILLING_COLLECTION, proEntitlementPriceIds, readProBilling, type ProBillingRecord } from '@/lib/proBilling';

export async function readProBillingRecord(uid: string): Promise<ProBillingRecord | null> {
  if (!uid) return null;
  const snap = await db.collection(BILLING_COLLECTION).doc(uid).get();
  if (!snap.exists) return null;
  return readProBilling(snap.data());
}

/** ユーザー文書の停止・退会と、契約文書を合わせて有料ブロック判定を作る。 */
export async function readPaidBlockAccess(uid: string, now = Math.floor(Date.now() / 1000)): Promise<PaidBlockAccess> {
  if (!uid) {
    return paidBlockAccess({ uid, billing: null, now, suspended: false, deletionPending: false });
  }
  const [user, billing] = await Promise.all([
    db.collection('users').doc(uid).get(),
    readProBillingRecord(uid),
  ]);
  const data = user.data();
  return paidBlockAccess({
    uid,
    billing,
    approvedPriceIds: proEntitlementPriceIds(process.env),
    now,
    suspended: readUserSuspended(data),
    deletionPending: !!data && (data as { deletionPending?: unknown }).deletionPending === true,
    pastDueGraceSeconds: readPastDueGraceSeconds(process.env.PRO_PAST_DUE_GRACE_SECONDS),
  });
}
