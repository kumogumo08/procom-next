import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { sealData } from 'iron-session';
import { NextRequest } from 'next/server';
import { applyIsolatedEnv, EMULATOR } from './isolate';

applyIsolatedEnv();
const hub = await fetch(`http://${EMULATOR.hubHost}/emulators`);
assert.ok(hub.ok);
const services = await hub.json();
assert.equal(`${services.auth.host}:${services.auth.port}`, EMULATOR.authHost);
assert.equal(`${services.firestore.host}:${services.firestore.port}`, EMULATOR.firestoreHost);
assert.equal(`${services.storage.host}:${services.storage.port}`, EMULATOR.storageHost);

const hook = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === 'server-only' ? 'next/dist/compiled/server-only/empty.js' : specifier, context);
  },
});
const { admin, db } = await import('../../app/lib/firebase');
const profile = await import('../../app/api/user/[uid]/route');
const banners = await import('../../app/api/banner-links/route');
const favorites = await import('../../app/api/favorites/[target]/route');
hook.deregister();
assert.equal(admin.app().options.projectId, EMULATOR.projectId);

const uid = `write-race-${randomUUID()}`;
const user = db.collection('users').doc(uid);
const marker = db.collection('accountDeletions').doc(uid);
const email = `${uid}@demo.local`;
const password = 'LocalRace123';
const initial = {
  profile: {
    name: 'Original', title: 'Original title', isPublic: true,
    settings: { showBanners: true, keep: { nested: true } },
  },
};
const handlers = [
  {
    label: 'profile POST', path: `/api/user/${uid}`, method: 'POST',
    body: { profile: { name: 'Updated' } },
    run: (req: NextRequest) => profile.POST(req, { params: Promise.resolve({ uid }) }),
    verify: (snap: FirebaseFirestore.DocumentSnapshot) => assert.equal(snap.get('profile.name'), 'Updated'),
  },
  {
    label: 'profile PATCH', path: `/api/user/${uid}`, method: 'PATCH',
    body: { customLinks: [{ label: 'Updated', url: 'https://example.test' }] },
    run: profile.PATCH,
    verify: (snap: FirebaseFirestore.DocumentSnapshot) => assert.equal(snap.get('profile.customLinks')[0].label, 'Updated'),
  },
  {
    label: 'banner POST', path: '/api/banner-links', method: 'POST',
    body: { bannerLinks: [], showBanners: false },
    run: banners.POST,
    verify: (snap: FirebaseFirestore.DocumentSnapshot) => {
      assert.deepEqual(snap.get('profile.bannerLinks'), []);
      assert.equal(snap.get('profile.settings.showBanners'), true);
    },
  },
  {
    label: 'favorite POST', path: '/api/favorites/another-user', method: 'POST', body: {},
    run: (req: NextRequest) => favorites.POST(req, { params: Promise.resolve({ target: 'another-user' }) }),
    verify: (snap: FirebaseFirestore.DocumentSnapshot) => assert.deepEqual(snap.get('favorites'), ['another-user']),
  },
];

try {
  await admin.auth().createUser({ uid, email, password });
  const authResponse = await fetch(`http://${EMULATOR.authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-local-api-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.ok(authResponse.ok);
  const token = await admin.auth().verifyIdToken((await authResponse.json()).idToken, true);
  const cookie = await sealData({ uid, authTime: token.auth_time }, { password: process.env.SESSION_PASSWORD! });

  for (const { label, path, method, body, run, verify } of handlers) {
    const request = () => new NextRequest(`http://127.0.0.1${path}`, {
      method, body: JSON.stringify(body),
      headers: { cookie: `procom_session=${cookie}`, 'content-type': 'application/json' },
    });
    await user.set(initial);
    assert.equal((await run(request())).status, 200, label);
    const normal = await user.get();
    verify(normal);
    assert.equal(normal.get('profile.isPublic'), true);
    assert.equal(normal.get('profile.settings.keep.nested'), true);

    for (const [state, expected, change] of [
      ['suspended', 403, () => user.update({ 'moderation.suspended': true })],
      ['withdrawal marker', 404, () => marker.set({ status: 'in_progress' })],
      ['deletionPending', 404, () => user.update({ deletionPending: true })],
      ['deleted document', 404, () => user.delete()],
    ] as const) {
      await user.set(initial);
      await marker.delete();
      const original = db.runTransaction;
      let injected = false;
      // セッション確認後、書き込みトランザクションの開始直前に状態変更を確定する。
      db.runTransaction = async function (...args) {
        db.runTransaction = original;
        injected = true;
        await change();
        return original.apply(db, args);
      } as typeof db.runTransaction;
      try {
        assert.equal((await run(request())).status, expected, `${label}: ${state}`);
        assert.ok(injected, `${label}: ${state} interleaving`);
        const snap = await user.get();
        if (state === 'deleted document') assert.equal(snap.exists, false);
        else {
          assert.deepEqual(snap.get('profile'), initial.profile);
          assert.equal(snap.get('favorites'), undefined);
        }
      } finally {
        db.runTransaction = original;
        await marker.delete();
      }
    }
    console.log(`PASS ${label}: normal write, suspension, withdrawal marker, deletionPending, deleted document`);
  }
} finally {
  await Promise.all([user.delete(), marker.delete(), admin.auth().deleteUser(uid)]);
  await db.terminate();
}
