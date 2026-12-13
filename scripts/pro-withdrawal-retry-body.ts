import { randomBytes } from 'node:crypto';

import { signDeletionMarker } from '@/lib/accountDeletionSeal';
import { resumeIncompleteAccountDeletions, runAccountDeletion, type AccountDeletionPorts } from '@/lib/accountDeletion';
import { admin, db } from '@/lib/firebase';
import { EMULATOR } from './onboarding-emulator/isolate';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function assertEmulator(): void {
  const projectId = admin.app().options.projectId;
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (process.env.PROCOM_EMULATOR !== '1' || projectId !== EMULATOR.projectId || host !== EMULATOR.firestoreHost) {
    throw new Error('emulator-guard');
  }
}

type Harness = {
  ports: AccountDeletionPorts;
  calls: string[];
  cancels: () => number;
  status: () => string;
  auth: () => 'present' | 'missing';
  failAuth: (value: boolean) => void;
  failUser: (value: boolean) => void;
};

function harness(): Harness {
  const calls: string[] = [];
  let auth: 'present' | 'missing' = 'present';
  let status = 'active';
  let cancels = 0;
  let hasMarker = false;
  let authFails = true;
  let userFails = false;
  const ports: AccountDeletionPorts = {
    authState: async () => auth,
    writeMarker: async () => {
      calls.push('marker');
      hasMarker = true;
    },
    hasMarker: async () => hasMarker,
    noteAuthDeleted: async () => {
      calls.push('note');
    },
    deleteMarker: async () => {
      calls.push('clear');
      hasMarker = false;
    },
    unpublish: async () => {
      calls.push('unpublish');
    },
    stopBilling: async () => {
      calls.push('stop');
      if (status === 'canceled') return;
      cancels += 1;
      status = 'canceled';
    },
    deleteAuth: async () => {
      calls.push('auth');
      if (authFails) throw new Error('auth-down');
      auth = 'missing';
    },
    deleteStorage: async () => {
      calls.push('storage');
    },
    deleteUserDoc: async () => {
      calls.push('user');
      if (userFails) throw new Error('user-down');
    },
    syncListing: async () => {
      calls.push('listing');
    },
  };
  return {
    ports,
    calls,
    cancels: () => cancels,
    status: () => status,
    auth: () => auth,
    failAuth: (value) => {
      authFails = value;
    },
    failUser: (value) => {
      userFails = value;
    },
  };
}

assertEmulator();

const first = harness();
let authFailed = false;
try {
  await runAccountDeletion('phase8retry', first.ports);
} catch (err: unknown) {
  authFailed = err instanceof Error && err.message === 'auth-down';
}
assert(authFailed, 'Auth削除の失敗で退会を完了にしない');
assert(first.calls.join(',') === 'marker,unpublish,stop,auth', '停止のあとAuthで止まる');
assert(first.cancels() === 1 && first.status() === 'canceled' && first.auth() === 'present', '契約は止めたままAuthは残る');

first.failAuth(false);
const retried = await runAccountDeletion('phase8retry', first.ports);
assert(retried.ok === true, '再実行で残りの削除を終える');
assert(first.cancels() === 1 && first.status() === 'canceled', '再実行でも解約は一回');
assert(first.calls.includes('storage') && first.calls.includes('user') && first.calls.at(-1) === 'clear', '再実行で会員情報まで消す');

const second = harness();
second.failAuth(false);
second.failUser(true);
let userFailed = false;
try {
  await runAccountDeletion('phase8retry', second.ports);
} catch (err: unknown) {
  userFailed = err instanceof Error && err.message === 'user-down';
}
assert(userFailed && second.auth() === 'missing' && second.cancels() === 1, 'Auth削除後の失敗でも契約は停止済み');
second.failUser(false);
const resumed = await runAccountDeletion('phase8retry', second.ports);
assert(resumed.ok === true && second.cancels() === 1 && second.status() === 'canceled', 'Auth削除後の再実行は請求を再開しない');

const pending = await db.collection('accountDeletions').where('status', '==', 'in_progress').limit(5).get();
let sweep = 'skipped-existing';
if (pending.empty) {
  const uid = 'withdrawal-retry-' + randomBytes(8).toString('hex');
  const nonce = randomBytes(32).toString('hex');
  const signed = signDeletionMarker(uid, nonce, 'started');
  const ref = db.collection('accountDeletions').doc(uid);
  await ref.set({ uid, status: 'in_progress', phase: 'started', nonce, seal: signed.seal, sealKeyId: signed.sealKeyId });
  try {
    let stopped = 0;
    const sweepResult = await resumeIncompleteAccountDeletions({
      ...harness().ports,
      authState: async () => 'present',
      stopBilling: async () => {
        stopped += 1;
      },
    });
    assert(stopped === 0 && sweepResult.completed === 0, 'Auth残存の記録は後処理で消さない');
    sweep = 'auth-remains-skipped';
  } finally {
    await ref.delete();
  }
}

console.log(`pro-withdrawal-retry ok sweep=${sweep} pending=${pending.size}`);
