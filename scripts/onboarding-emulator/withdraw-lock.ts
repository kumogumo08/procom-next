import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { applyIsolatedEnv, EMULATOR } from './isolate';

// 対象は起動済みのローカル Firestore Emulator のみ。
applyIsolatedEnv();
const hub = await fetch(`http://${EMULATOR.hubHost}/emulators`);
assert.equal(hub.ok, true);
const { firestore } = await hub.json();
assert.equal(`${firestore.host}:${firestore.port}`, EMULATOR.firestoreHost);

// Next 外で実行するため、Next がサーバー側で使う空のマーカーを解決する。
const hook = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === 'server-only' ? 'next/dist/compiled/server-only/empty.js' : specifier, context);
  },
});
const { firebaseDeletionPorts, runAccountDeletion } = await import('../../app/lib/accountDeletion');
hook.deregister();
const { admin, db } = await import('../../app/lib/firebase');
assert.equal(admin.app().options.projectId, EMULATOR.projectId);

const uid = `withdraw-lock-${randomUUID()}`;
const lock = db.collection('accountDeletionMeta').doc(`uid-${uid}`);
const ports = firebaseDeletionPorts();
const successor = 'successor';
let newOwner: string | undefined;
let authDeletes = 0;
let resolveEntered!: () => void;
let resolveBilling!: () => void;
const enteredBilling = new Promise<void>((resolve) => { resolveEntered = resolve; });
const finishBilling = new Promise<void>((resolve) => { resolveBilling = resolve; });
const noop = async () => undefined;
const ownerRun = runAccountDeletion(uid, {
  ...ports,
  authState: async () => 'present',
  hasMarker: async () => true,
  async unpublish() {
    // 次のステップ直前の更新で延長されることを確かめる。
    await lock.update({ untilMs: Date.now() + 30_000 });
  },
  async stopBilling() {
    resolveEntered();
    await finishBilling;
  },
  async deleteAuth() { authDeletes += 1; },
  noteAuthDeleted: noop,
  deleteStorage: noop,
  deleteUserDoc: noop,
  syncListing: noop,
  deleteMarker: noop,
});
const rejectedOwner = assert.rejects(ownerRun, /ロック所有権/);

try {
  await Promise.race([enteredBilling, ownerRun]);
  const held = await lock.get();
  assert.ok(held.get('untilMs') > Date.now() + 4 * 60_000, '次のステップ前に期限を更新する');
  const oldOwner: string = held.get('owner');
  assert.equal(await ports.acquireAccountLock?.(uid, successor), false, '有効なロックは取得できない');
  await lock.update({ untilMs: Date.now() - 1 });
  assert.equal(await ports.renewAccountLock?.(uid, oldOwner), false, '失効済みのロックを復活させない');
  assert.equal(await ports.acquireAccountLock?.(uid, successor), true, '失効後は別の実行が取得できる');
  newOwner = successor;
  resolveBilling();
  await rejectedOwner;
  assert.equal(authDeletes, 0, '旧処理は請求停止から戻ってもAuth削除に進まない');
  assert.equal((await lock.get()).get('owner'), successor, '旧処理のfinallyで新しいロックを消さない');
  console.log('PASS: 期限更新、排他、失効後の引き継ぎ、旧処理の停止、旧所有者による解除の拒否');
} finally {
  resolveBilling();
  await Promise.allSettled([ownerRun, rejectedOwner]);
  if (newOwner) await ports.releaseAccountLock?.(uid, newOwner);
  await db.terminate();
}
