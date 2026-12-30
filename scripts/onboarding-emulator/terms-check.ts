// npx tsx --import ./scripts/onboarding-emulator/register-server-only.mjs scripts/onboarding-emulator/terms-check.ts
// 公開日等はこのテストプロセスのメモリ内だけで設定。外部のNextサーバーには送信しない。
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { applyIsolatedEnv, EMULATOR } from './isolate';
import { activeTerms, consentTerms, hasConsent, pendingConsent, termsVersions } from '../../app/lib/terms';

applyIsolatedEnv();
await import('./mock-turnstile.mjs');
const { admin, db, bucket } = await import('../../app/lib/firebase');
const register = await import('../../app/api/register/route');
const loginApi = await import('../../app/api/session/login/route');
const session = await import('../../app/api/session/route');
const agreement = await import('../../app/api/terms/consent/route');
const userApi = await import('../../app/api/user/[uid]/route');
const portal = await import('../../app/api/stripe/portal/route');
const checkout = await import('../../app/api/stripe/checkout/route');
const logout = await import('../../app/api/logout/route');
const deletion = await import('../../app/api/account/delete/route');

const origin = 'http://127.0.0.1:' + EMULATOR.nextPort;
let cookie = '';
function request(path: string, body?: unknown, method = body ? 'POST' : 'GET', authorization = '') {
  return new NextRequest(origin + '/api/' + path, {
    method, headers: { origin, cookie, authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
const v2 = termsVersions[1];
termsVersions.splice(2);
const version = 'v2';
const consent = { accepted: true, version };
const notice = Date.parse('2098-12-01T00:00:00+09:00');
const start = Date.parse('2099-01-01T00:00:00+09:00');
const missing = { get: () => undefined };
Object.assign(v2, { published: '2098-12-01', effective: '2099-01-01' });
assert.equal(consentTerms(notice - 1), null);
assert.equal(pendingConsent(missing, notice - 1), null);
assert.equal(pendingConsent(missing, notice)?.required, false);
assert.equal(activeTerms(start - 1).version, 'v1');
assert.equal(activeTerms(start).version, version);
assert.equal(pendingConsent(missing, start)?.required, true);
assert.equal(hasConsent({ get: () => new Date() }, v2), false);
const readTime = admin.firestore.Timestamp.fromMillis(notice + 3000);
const snapshot = { get: () => admin.firestore.Timestamp.fromMillis(notice + 2000), readTime };
assert(hasConsent(snapshot, v2, notice));
assert(!hasConsent({ ...snapshot, readTime: admin.firestore.Timestamp.fromMillis(notice) }, v2, notice));

const email = 'terms' + Date.now() + '@example.test';
const password = 'Testpass1';
const registration = { username: 'TermsTest', accountKind: 'fan', email, password, turnstileToken: 'emulator-token' };
const create = (input?: unknown) => register.POST(request('register', { ...registration, consent: input }));
assert.equal((await create({ accepted: true, version: 'v1' })).status, 400);
assert.equal((await create(consent)).status, 400);
v2.published = '2000-01-01';
assert.equal((await create()).status, 400);
assert.equal((await create({ ...consent, version: 'v1' })).status, 400);
for (const turnstileToken of [undefined, 'invalid', 'x'.repeat(2049)]) {
  const blocked = await register.POST(request('register', { ...registration, consent, turnstileToken }));
  assert.equal(blocked.status, 400);
}
assert.equal((await create(consent)).status, 200);
const { uid } = await admin.auth().getUserByEmail(email);
const user = db.collection('users').doc(uid);
const initial = await user.get();
assert(hasConsent(initial, v2));
assert.equal(pendingConsent(initial, start), null);
const auth = await fetch('http://' + EMULATOR.authHost + '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password, returnSecureToken: true }),
});
const { idToken } = await auth.json();
async function login() {
  const response = await loginApi.POST(request('session/login', { idToken }));
  assert.equal(response.status, 200);
  cookie = response.headers.get('set-cookie')!.split(';')[0];
}
const pending = async () => (await (await session.GET(request('session'))).json()).pendingTerms;
const edit = () => userApi.PATCH(request('user/' + uid, {}, 'PATCH'));
const accept = (patch = {}) => agreement.POST(request('terms/consent', { ...consent, uid, ...patch }));
await login();
assert.equal(await pending(), null);
console.log('PASS publication, registration, login');

const billing = db.collection('billing').doc(uid);
const history = db.collection('supportEvents').doc();
const file = bucket.file('terms-test/' + uid + '.png');
await file.save(Buffer.from('fixture'));
await history.create({ fanUid: uid, creatorUid: 'creator', type: 'oshi' });
await billing.create({ status: 'active', stripeSubscriptionId: 'sub_emulator' });
const contract = await billing.get();
const previousEvent = await history.get();
const previous = initial.get('termsConsents.v2');
await user.update({ termsConsents: { v1: previous }, 'profile.photos': [{ url: file.name }] });
const profile = (await user.get()).get('profile');
assert.equal((await pending()).required, false);
assert.equal((await edit()).status, 400);
const blocked = await checkout.POST(request('stripe/checkout', {}));
assert.equal(blocked.status, 403);
assert.equal((await blocked.json()).checkout.terms.version, 'v2');
assert.equal((await portal.POST(request('stripe/portal', { returnUrl: 'invalid' }))).status, 400);
for (const invalid of [{ uid: 'another' }, { version: 'v1' }, { version: 'v3' }, { accepted: false }]) {
  assert.equal((await accept(invalid)).status, 409);
}
assert(!hasConsent(await user.get(), v2));
const responses = await Promise.all([accept(), accept()]);
assert(responses.every(r => r.ok));
const saved = await user.get();
assert(hasConsent(saved, v2));
// 不正な申込み内容で同意チェックだけを通過させ、決済処理を開始しない。
const allowed = await checkout.POST(request('stripe/checkout', { invalid: true }));
assert(!allowed.ok);
assert.notEqual((await allowed.json()).code, 'TERMS_REQUIRED');
assert.deepEqual(saved.get('termsConsents.v1'), previous);
assert.deepEqual(saved.get('profile'), profile);
assert.equal(saved.get('uid'), uid);
assert(contract.updateTime?.isEqual((await billing.get()).updateTime!));
assert(previousEvent.updateTime?.isEqual((await history.get()).updateTime!));
assert.equal((await file.download())[0].toString(), 'fixture');
assert((await accept()).ok);
assert(saved.updateTime?.isEqual((await user.get()).updateTime!));
assert.equal(await pending(), null);
await login();
assert.equal(await pending(), null);
assert.equal(pendingConsent(saved, start), null);
termsVersions.push({ ...v2, version: 'v3', published: '2099-02-01', effective: '2099-03-01' });
assert.equal(pendingConsent(saved, Date.parse('2099-02-01'))?.required, false);
assert.equal(pendingConsent(missing, Date.parse('2099-02-01'))?.version, 'v2');
assert.equal(pendingConsent(saved, Date.parse('2099-03-01'))?.version, 'v3');
assert.equal(pendingConsent(saved, Date.parse('2099-03-01'))?.required, true);
console.log('PASS advance consent, history, concurrency, re-login, v3');

v2.effective = '2001-01-01';
assert.equal(await pending(), null);
await user.update({ 'termsConsents.v2': admin.firestore.FieldValue.delete() });
assert.equal((await pending()).required, true);
for (const denied of [await edit(), await checkout.POST(request('stripe/checkout', {}))]) {
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).code, 'TERMS_REQUIRED');
}
// 不正な戻り先を指定し、実決済に接続せずポータルの入力検証まで進む。
assert.equal((await portal.POST(request('stripe/portal', { returnUrl: 'invalid' }))).status, 400);
const out = await logout.POST(request('logout', {}));
assert.equal(out.status, 303);
assert(out.headers.get('set-cookie')?.includes('Max-Age=0'));
cookie = '';
assert.equal((await accept()).status, 401);
await login();
await billing.delete();
await history.delete();
await file.delete();
await user.update({ profile: initial.get('profile') });
assert.equal((await deletion.DELETE(request('account/delete', undefined, 'DELETE', 'Bearer ' + idToken))).status, 200);
assert.equal((await user.get()).exists, false);
console.log('PASS enforcement, portal guard, logout and withdrawal');
await admin.app().delete();
