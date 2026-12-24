import { randomBytes } from 'crypto';
import { ACCOUNT_DELETIONS_COLLECTION, classifyGetUserError, loadAuthUser } from '@/lib/activeSession';
import { admin, bucket, db } from '@/lib/firebase';
import { assertDeletionSealConfigured, classifyDeletionMarker, signDeletionMarker } from '@/lib/accountDeletionSeal';
import { enqueueUserListing, listingOutboxPending, runListingWorker } from '@/lib/listing/firestoreListing';
import { deleteSupportHistory } from '@/lib/oshiDaily';
import { invalidateListingAfterUnpublish, invalidateListingPages } from '@/lib/listing/listingCache';
import { stopProBillingForWithdrawal } from '@/lib/proWithdrawalServer';
import { deleteCalendarTwitcastingData } from '@/lib/calendarProTwitcastingStore';
import { deleteCalendarYouTubeData } from '@/lib/calendarProYouTubeStore';
import { deleteCalendarTwitchData } from '@/lib/calendarProTwitchStore';

const MARKER = ACCOUNT_DELETIONS_COLLECTION;
const SWEEP_LIMIT = 20;
const LOCK_TTL_MS = 90_000;
const ACCOUNT_LOCK_TTL_MS = 5 * 60_000;
const ACCOUNT_LOCK_RENEW_MS = 60_000;

export function isDeletionUid(uid: string): boolean {
  return /^[A-Za-z0-9_-]{1,128}$/.test(uid);
}

/** 退会UIDの photos、banners、product-gallery、fan-icons、photo-board 直下だけ。クライアントのパスは受け取らない。 */
export async function deleteOwnedStoragePrefix(
  uid: string,
  folder: 'photos' | 'banners' | 'product-gallery' | 'fan-icons' | 'photo-board'
): Promise<void> {
  if (!isDeletionUid(uid)) {
    throw new Error('退会対象を確認できません');
  }
  const prefix = `${folder}/${uid}/`;
  const [files] = await bucket.getFiles({ prefix });
  // 1件失敗しても、発行済みの削除が終わるまでロックを保持する。
  const results = await Promise.allSettled(
    files.map(async (file) => {
      if (!file.name.startsWith(prefix) || file.name.includes('..')) {
        throw new Error('退会対象を確認できません');
      }
      await file.delete({ ignoreNotFound: true });
    })
  );
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
}

export type AuthState = 'present' | 'missing' | 'unavailable' | 'disabled';

export type AccountDeletionPorts = {
  acquireAccountLock?(uid: string, owner: string): Promise<boolean>;
  renewAccountLock?(uid: string, owner: string): Promise<boolean>;
  releaseAccountLock?(uid: string, owner: string): Promise<void>;
  authState(uid: string): Promise<AuthState>;
  writeMarker(uid: string): Promise<void>;
  hasMarker(uid: string): Promise<boolean>;
  noteAuthDeleted(uid: string): Promise<void>;
  deleteMarker(uid: string): Promise<void>;
  unpublish(uid: string): Promise<void>;
  stopBilling(uid: string): Promise<void>;
  deleteAuth(uid: string): Promise<void>;
  deleteStorage(uid: string): Promise<void>;
  deleteUserDoc(uid: string): Promise<void>;
  syncListing(uid: string): Promise<void>;
};

export type DeletionResult = { ok: true } | {
  ok: false;
  status: 401 | 403 | 503;
  message: string;
  code?: 'reauth_required';
};

/**
 * 本人 UID だけを削除する。
 * 失敗したステップは例外になり、呼び出し元は成功にしない。
 * Auth 削除後に後続が失敗しても、同じ UID の削除マーカーがあれば再実行できる。
 */
export async function runAccountDeletion(
  uid: string,
  ports: AccountDeletionPorts,
  verifyNewRequest?: () => Promise<boolean>
): Promise<DeletionResult> {
  if (!isDeletionUid(uid)) {
    return { ok: false, status: 401, message: 'ログインが必要です' };
  }
  try {
    assertDeletionSealConfigured();
  } catch (err: unknown) {
    console.error('退会を見送り:', err instanceof Error ? err.name : 'error');
    return { ok: false, status: 503, message: '退会処理に失敗しました' };
  }

  const owner = randomBytes(16).toString('hex');
  if (ports.acquireAccountLock && !(await ports.acquireAccountLock(uid, owner))) {
    return { ok: false, status: 503, message: '退会処理は実行中です' };
  }
  const renew = ports.renewAccountLock;
  const lease = keepAccountLease(renew && (() => renew(uid, owner)));
  try {
    return await deleteAccount(uid, ports, lease.check, verifyNewRequest);
  } finally {
    await lease.stop();
    await ports.releaseAccountLock?.(uid, owner).catch(logLockReleaseFailure);
  }
}

async function deleteAccount(
  uid: string,
  ports: AccountDeletionPorts,
  checkLease: () => Promise<void>,
  verifyNewRequest?: () => Promise<boolean>
): Promise<DeletionResult> {
  const auth = await ports.authState(uid);
  if (auth === 'disabled') {
    return { ok: false, status: 403, message: 'このアカウントでは操作できません' };
  }
  if (auth === 'unavailable') {
    return { ok: false, status: 503, message: '退会処理に失敗しました' };
  }
  if (!(await ports.hasMarker(uid))) {
    if (auth === 'missing') {
      return { ok: false, status: 401, message: 'ログインが必要です' };
    }
    if (verifyNewRequest && !(await verifyNewRequest())) {
      return { ok: false, status: 403, code: 'reauth_required', message: '退会を続けるには本人確認が必要です。' };
    }
    await checkLease();
    await ports.writeMarker(uid);
  }

  await checkLease();
  await ports.unpublish(uid);
  await checkLease();
  await ports.stopBilling(uid);
  await checkLease();
  await ports.deleteAuth(uid);
  await checkLease();
  await ports.noteAuthDeleted(uid);
  await checkLease();
  await ports.deleteStorage(uid);
  await checkLease();
  await ports.deleteUserDoc(uid);
  await checkLease();
  await ports.syncListing(uid);
  await checkLease();
  await ports.deleteMarker(uid);
  return { ok: true };
}

/** サーバーが作った退会記録だけを認める。文書IDとUIDが違うものは拒否する。 */
export function markerSealValid(uid: string, data: Record<string, unknown> | undefined): boolean {
  return classifyDeletionMarker(uid, data) === 'valid';
}

export type DeletionSweep = {
  completed: number;
  skipped: number;
  failed: number;
  authRemaining: number;
  skippedLock: boolean;
  unavailable: boolean;
};

function emptySweep(partial: Partial<DeletionSweep> = {}): DeletionSweep {
  return { completed: 0, skipped: 0, failed: 0, authRemaining: 0, skippedLock: false, unavailable: false, ...partial };
}

async function acquireDeletionLock(id: string, owner: string, ttlMs: number): Promise<boolean> {
  const ref = db.collection('accountDeletionMeta').doc(id);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const now = Date.now();
    const until = snap.get('untilMs');
    if (typeof until === 'number' && until > now) return false;
    tx.set(ref, { owner, untilMs: now + ttlMs });
    return true;
  });
}

async function releaseDeletionLock(id: string, owner: string): Promise<void> {
  const ref = db.collection('accountDeletionMeta').doc(id);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.get('owner') !== owner) return;
    tx.delete(ref);
  });
}

async function renewAccountLock(uid: string, owner: string): Promise<boolean> {
  const ref = db.collection('accountDeletionMeta').doc(`uid-${uid}`);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const now = Date.now();
    const until = snap.get('untilMs');
    if (snap.get('owner') !== owner || typeof until !== 'number' || until <= now) return false;
    tx.update(ref, { untilMs: now + ACCOUNT_LOCK_TTL_MS });
    return true;
  });
}

function keepAccountLease(renew?: () => Promise<boolean>) {
  let pending: Promise<void> | undefined;
  let lost = false;

  async function check(): Promise<void> {
    if (!renew) return;
    if (lost) throw new Error('退会処理のロック所有権を失いました');
    pending ??= renew().then((owned) => {
      if (!owned) throw new Error('退会処理のロック所有権を失いました');
    }).catch((err: unknown) => {
      lost = true;
      throw err;
    }).finally(() => {
      pending = undefined;
    });
    await pending;
  }

  // 外部APIの応答待ちでも更新する。更新失敗後は次の処理に進まない。
  const timer = renew && setInterval(() => { void check().catch(() => undefined); }, ACCOUNT_LOCK_RENEW_MS).unref();
  return {
    check,
    async stop() {
      if (timer) clearInterval(timer);
      await pending?.catch(() => undefined);
    },
  };
}

function logLockReleaseFailure(err: unknown): void {
  console.error('退会処理のロック解除に失敗', err instanceof Error ? err.name : 'error');
}

/**
 * 署名済みの未完了記録を処理する。Auth 削除前の再試行は明示指定時のみ。
 */
export async function resumeIncompleteAccountDeletions(
  ports: AccountDeletionPorts = firebaseDeletionPorts(),
  retryAuthDeletion = false
): Promise<DeletionSweep> {
  const result = emptySweep();
  try {
    assertDeletionSealConfigured();
  } catch (err: unknown) {
    console.error('退会後処理を見送り:', err instanceof Error ? err.name : 'error');
    return emptySweep({ unavailable: true });
  }

  const owner = `resume-${randomBytes(8).toString('hex')}`;
  let locked = false;
  try {
    locked = await acquireDeletionLock('lock', owner, LOCK_TTL_MS);
  } catch (err: unknown) {
    console.error('退会後処理のロックに失敗:', err instanceof Error ? err.name : 'error');
    throw err;
  }
  if (!locked) {
    console.error('退会後処理を見送り: 実行中');
    return emptySweep({ skippedLock: true });
  }

  try {
    const startedAt = Date.now();
    const cursorRef = db.collection('accountDeletionMeta').doc('cursor');
    const cursor = (await cursorRef.get()).get('uid');
    const query = db.collection(MARKER).where('status', '==', 'in_progress')
      .orderBy(admin.firestore.FieldPath.documentId()).limit(SWEEP_LIMIT);
    const page = await (typeof cursor === 'string' ? query.startAfter(cursor) : query).get();
    const pending = page.empty && typeof cursor === 'string' ? await query.get() : page;
    for (const doc of pending.docs) {
      const uid = doc.id;
      const lockId = `uid-${uid}`;
      if (!(await acquireDeletionLock(lockId, owner, ACCOUNT_LOCK_TTL_MS))) {
        result.skipped += 1;
        continue;
      }
      const lease = keepAccountLease(() => renewAccountLock(uid, owner));
      try {
        await resumeAccount(doc.ref, ports, retryAuthDeletion, result, lease.check);
      } catch (err: unknown) {
        console.error('退会の再開に失敗', uid, err instanceof Error ? err.name : 'error');
        result.failed += 1;
      } finally {
        await lease.stop();
        await releaseDeletionLock(lockId, owner).catch(logLockReleaseFailure);
      }
    }
    // 先頭の失敗案件だけで毎回上限に達することを防ぐ。
    await cursorRef.set({ uid: pending.size === SWEEP_LIMIT ? pending.docs[SWEEP_LIMIT - 1].id : null });
    console.info('account-deletion-sweep', JSON.stringify({
      startedAt, finishedAt: Date.now(), examined: pending.size, batchFull: pending.size === SWEEP_LIMIT,
      oldestSampleAt: pending.empty ? null : Math.min(...pending.docs.map(doc => doc.createTime.toMillis())),
      ...result,
    }));
    return result;
  } finally {
    await releaseDeletionLock('lock', owner).catch(logLockReleaseFailure);
  }
}

async function resumeAccount(
  ref: FirebaseFirestore.DocumentReference,
  ports: AccountDeletionPorts,
  retryAuthDeletion: boolean,
  result: DeletionSweep,
  checkLease: () => Promise<void>
): Promise<void> {
  const uid = ref.id;
  const data = (await ref.get()).data();
  if (!data || data.status !== 'in_progress') return;
  const verdict = classifyDeletionMarker(uid, data);
  if (verdict === 'unconfigured') {
    console.error('退会後処理を見送り: 署名設定がありません');
    result.unavailable = true;
    return;
  }
  if (!isDeletionUid(uid) || verdict === 'invalid') {
    console.error('退会後処理を見送り: 記録を確認できません', uid);
    await checkLease();
    await ref.set(
      { status: 'rejected', updatedAt: admin.firestore.FieldValue.serverTimestamp() },
      { merge: true }
    );
    result.skipped += 1;
    return;
  }
  if (verdict === 'unknown-key') {
    const keyId = typeof data.sealKeyId === 'string' ? data.sealKeyId : '';
    console.error('退会後処理を見送り: 署名鍵が未登録です', uid, keyId);
    result.skipped += 1;
    return;
  }
  const auth = await ports.authState(uid);
  if (auth === 'present' || auth === 'disabled') result.authRemaining += 1;
  const retryAuth = retryAuthDeletion && auth === 'present' && data.phase === 'started';
  if (auth !== 'missing' && !retryAuth) {
    console.error('退会後処理を見送り:', auth === 'unavailable' ? 'Authを確認できません' : 'Authが残っています', uid);
    result.skipped += 1;
    return;
  }
  const steps: Array<[string, () => Promise<void>]> = [
    ['unpublish', () => ports.unpublish(uid)],
    ['stopBilling', () => ports.stopBilling(uid)],
  ];
  if (retryAuth) {
    steps.push(['deleteAuth', () => ports.deleteAuth(uid)], ['noteAuthDeleted', () => ports.noteAuthDeleted(uid)]);
  }
  steps.push(
    ['deleteStorage', () => ports.deleteStorage(uid)],
    ['deleteUserDoc', () => ports.deleteUserDoc(uid)],
    ['syncListing', () => ports.syncListing(uid)],
    ['deleteMarker', () => ports.deleteMarker(uid)]
  );
  let failed = false;
  for (const [name, run] of steps) {
    try {
      await checkLease();
      await run();
      if (name === 'deleteAuth') result.authRemaining -= 1;
    } catch (err: unknown) {
      const code = (err as { code?: string }).code;
      console.error('退会後処理に失敗:', uid, name, code ?? (err instanceof Error ? err.name : 'error'));
      failed = true;
      break;
    }
  }
  if (failed) result.failed += 1;
  else result.completed += 1;
}

export function firebaseDeletionPorts(onProviders?: (providers: readonly { providerId: string; uid: string }[]) => void): AccountDeletionPorts {
  return {
    acquireAccountLock: (uid, owner) => acquireDeletionLock(`uid-${uid}`, owner, ACCOUNT_LOCK_TTL_MS),
    renewAccountLock,
    releaseAccountLock: (uid, owner) => releaseDeletionLock(`uid-${uid}`, owner),
    async authState(uid) {
      try {
        const user = await loadAuthUser(uid);
        if (user.disabled === true) return 'disabled';
        onProviders?.(user.providerData);
        return 'present';
      } catch (err: unknown) {
        const kind = classifyGetUserError(err);
        if (kind === 'missing') return 'missing';
        if (kind === 'rejected') return 'disabled';
        const code = (err as { code?: string }).code;
        console.error('退会前のAuth確認に失敗:', code ?? 'unknown');
        return 'unavailable';
      }
    },
    async writeMarker(uid) {
      const ref = db.collection(MARKER).doc(uid);
      const snap = await ref.get();
      const currentNonce = snap.get('nonce');
      const nonce = typeof currentNonce === 'string' && currentNonce.length >= 32
        ? currentNonce
        : randomBytes(32).toString('hex');
      const phase = snap.get('phase') === 'auth_deleted' ? 'auth_deleted' : 'started';
      const signed = signDeletionMarker(uid, nonce, phase);
      await ref.set(
        {
          uid,
          status: 'in_progress',
          phase,
          nonce,
          seal: signed.seal,
          sealKeyId: signed.sealKeyId,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    },
    async hasMarker(uid) {
      const snap = await db.collection(MARKER).doc(uid).get();
      return markerSealValid(uid, snap.data() as Record<string, unknown> | undefined);
    },
    async noteAuthDeleted(uid) {
      const ref = db.collection(MARKER).doc(uid);
      const snap = await ref.get();
      const nonce = snap.get('nonce');
      if (!snap.exists || typeof nonce !== 'string') {
        throw new Error('退会記録がありません');
      }
      const phase = 'auth_deleted';
      const signed = signDeletionMarker(uid, nonce, phase);
      await ref.set(
        {
          uid,
          status: 'in_progress',
          phase,
          nonce,
          seal: signed.seal,
          sealKeyId: signed.sealKeyId,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    },
    async deleteMarker(uid) {
      await db.collection(MARKER).doc(uid).delete();
    },
    async unpublish(uid) {
      const ref = db.collection('users').doc(uid);
      const snap = await ref.get();
      if (snap.exists) {
        await ref.update({ deletionPending: true });
      }
      await enqueueUserListing(uid);
      invalidateListingAfterUnpublish();
    },
    async stopBilling(uid) {
      await stopProBillingForWithdrawal(uid);
    },
    async deleteAuth(uid) {
      try {
        await admin.auth().deleteUser(uid);
      } catch (err: unknown) {
        const code = (err as { code?: string }).code;
        if (code === 'auth/user-not-found') return;
        throw err;
      }
    },
    async deleteStorage(uid) {
      await deleteOwnedStoragePrefix(uid, 'photos');
      await deleteOwnedStoragePrefix(uid, 'banners');
      await deleteOwnedStoragePrefix(uid, 'product-gallery');
      await deleteOwnedStoragePrefix(uid, 'fan-icons');
      await deleteOwnedStoragePrefix(uid, 'photo-board');
    },
    async deleteUserDoc(uid) {
      await deleteCalendarTwitcastingData(uid);
      await deleteCalendarYouTubeData(uid);
      await deleteCalendarTwitchData(uid);
      await deleteSupportHistory(uid);
      const batch = db.batch();
      batch.delete(db.collection('users').doc(uid));
      batch.delete(db.collection('imageUploadLimits').doc(uid));
      await batch.commit();
    },
    async syncListing(uid) {
      await enqueueUserListing(uid);
      const listed = await db.collection('publicProfiles').doc(uid).get();
      if (listed.exists) {
        throw new Error('公開プロフィールが残っています');
      }
      try {
        const result = await runListingWorker(`withdraw:${uid}`);
        if (result.skippedLock) {
          console.error('掲載ページの無効化を見送りました');
        } else if (!(await listingOutboxPending(uid))) {
          invalidateListingPages();
        }
      } catch (err: unknown) {
        console.error('退会後の掲載ワーカーに失敗:', err instanceof Error ? err.name : 'error');
      }
    },
  };
}
