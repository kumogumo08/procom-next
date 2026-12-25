/**
 * billing/{uid} を読む。文書は作らないし、更新しない。
 * uid はサーバーが確認したセッションのものに限る。
 */
import 'server-only';

import { db } from '@/lib/firebase-admin';
import { BILLING_COLLECTION, readProBilling, type ProBillingRecord } from '@/lib/proBilling';

export async function readProBillingRecord(uid: string, tx?: FirebaseFirestore.Transaction): Promise<ProBillingRecord | null> {
  if (!uid) return null;
  const ref = db.collection(BILLING_COLLECTION).doc(uid);
  const snap = await (tx ? tx.get(ref) : ref.get());
  if (!snap.exists) return null;
  return readProBilling(snap.data());
}
