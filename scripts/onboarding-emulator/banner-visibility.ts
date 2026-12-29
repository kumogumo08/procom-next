import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { applyIsolatedEnv, EMULATOR } from './isolate';

applyIsolatedEnv();
const hub = await fetch(`http://${EMULATOR.hubHost}/emulators`);
assert.ok(hub.ok);
const services = await hub.json();
assert.equal(`${services.auth.host}:${services.auth.port}`, EMULATOR.authHost);
assert.equal(`${services.firestore.host}:${services.firestore.port}`, EMULATOR.firestoreHost);
assert.equal(`${services.storage.host}:${services.storage.port}`, EMULATOR.storageHost);
const { admin, db } = await import('../../app/lib/firebase');
assert.equal(admin.app().options.projectId, EMULATOR.projectId);

const origin = `http://127.0.0.1:${EMULATOR.nextPort}`;
const id = randomUUID();
const uid = `banner-owner-${id}`;
const other = `banner-viewer-${id}`;
const banner = {
  imageUrl: `https://example.test/image-${id}`,
  linkUrl: `https://example.test/link-${id}`,
  alt: `banner-alt-${id}`,
};
const owner = db.collection('users').doc(uid);
const viewer = db.collection('users').doc(other);
const next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-H', '127.0.0.1', '-p', String(EMULATOR.nextPort)], {
  stdio: 'ignore',
});
const stopped = once(next, 'exit');

async function login(userId: string) {
  const email = `${userId}@demo.local`;
  const password = 'LocalBanner123';
  await admin.auth().createUser({ uid: userId, email, password });
  const auth = await fetch(`http://${EMULATOR.authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-local-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.ok(auth.ok);
  const session = await fetch(`${origin}/api/session/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin },
    body: JSON.stringify({ idToken: (await auth.json()).idToken }),
  });
  assert.equal(session.status, 200);
  const cookie = session.headers.getSetCookie().find((value) => value.startsWith('procom_session='))?.split(';')[0];
  assert.ok(cookie);
  return cookie;
}

try {
  for (let attempt = 0; ; attempt += 1) {
    const ready = await fetch(`${origin}/login`).then((res) => res.ok).catch(() => false);
    if (ready) break;
    if (attempt >= 180 || next.exitCode != null) throw new Error('Local Next did not start');
    await delay(500);
  }
  await owner.set({ accountKind: 'creator', profile: { name: 'Banner owner', bio: 'Public bio', bannerLinks: [banner] } });
  await viewer.set({ accountKind: 'fan', fanName: 'Banner viewer' });
  const ownerCookie = await login(uid);
  const viewerCookie = await login(other);

  for (const showBanners of [undefined, false, true]) {
    const placed = showBanners !== true;
    if (showBanners !== undefined) {
      await owner.update({ 'profile.settings': { blockLayoutVersion: 1, sectionOrder: placed ? ['BannerLinks'] : [], showBanners } });
      const saved = await fetch(`${origin}/api/banner-links`, {
        method: 'POST',
        headers: { cookie: ownerCookie, 'Content-Type': 'application/json', origin },
        body: JSON.stringify({ bannerLinks: [banner], showBanners }),
      });
      assert.equal(saved.status, 200);
    }
    for (const [audience, cookie] of [['owner', ownerCookie], ['other user', viewerCookie], ['guest', '']]) {
      const allowed = audience === 'owner' || placed;
      const headers = cookie ? { cookie } : undefined;
      const responses = await Promise.all([
        fetch(`${origin}/api/banner-links?uid=${uid}`, { headers }),
        fetch(`${origin}/api/user/${uid}`, { headers }),
        fetch(`${origin}/user/${uid}`, { headers }),
      ]);
      assert.ok(responses.every((res) => res.status === 200), `${audience}: request failed`);
      assert.match(responses[0].headers.get('cache-control') ?? '', /no-store/);
      const [bannerResponse, profileResponse, html] = await Promise.all([
        responses[0].json(),
        responses[1].json(),
        responses[2].text(),
      ]);
      assert.equal(profileResponse.profile.bio, 'Public bio');
      for (const payload of [bannerResponse, profileResponse.profile]) {
        if (allowed) assert.deepEqual(payload.bannerLinks, [banner]);
        else assert.equal(Object.hasOwn(payload, 'bannerLinks'), false);
      }
      for (const value of Object.values(banner)) assert.equal(html.includes(value), allowed, `${audience}: HTML serialization`);
    }
    assert.deepEqual((await owner.get()).get('profile.bannerLinks'), [banner]);
    console.log(`PASS showBanners=${showBanners}: owner, other user and guest across both APIs and profile HTML`);
  }
} finally {
  next.kill();
  await stopped;
  await Promise.allSettled([owner.delete(), viewer.delete(), admin.auth().deleteUser(uid), admin.auth().deleteUser(other)]);
  await db.terminate();
}
