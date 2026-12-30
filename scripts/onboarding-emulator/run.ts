/**
 * 初期設定の結合テスト。Emulator が3つ揃っているときだけ Next を起動する。
 * 本番の鍵、SESSION_PASSWORD、プロジェクトは使わない。
 *
 * 実行: npm run test:onboarding:integration
 */
import { registrationConsent, registrationTestEnv } from './isolate';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EMULATOR, applyIsolatedEnv, browserRequestHeaders } from './isolate';

const ORIGIN = `http://127.0.0.1:${EMULATOR.nextPort}`;
const PASSWORD = 'Testpass1';
const suffix = Date.now().toString(36);
const jpeg = Buffer.from('/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKWAaI//2Q==', 'base64');
const PHOTO = `data:image/jpeg;base64,${jpeg.toString('base64')}`;

type Status = 'pass' | 'fail' | 'not-run';
type Row = { item: string; status: Status; note: string };
const rows: Row[] = [];

function row(item: string, status: Status, note: string): void {
  rows.push({ item, status, note });
  console.log(`${status === 'pass' ? 'PASS' : status === 'fail' ? 'FAIL' : 'SKIP'} ${item}: ${note}`);
}

function portOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port }, () => {
      socket.end();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
  });
}

function stopChild(child: ChildProcess | null): void {
  if (!child || child.exitCode != null) return;
  if (process.platform === 'win32' && child.pid) {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  child.kill('SIGTERM');
}

function refuseKeyRead(): boolean {
  const dir = mkdtempSync(join(tmpdir(), 'procom-emu-'));
  const sentinel = join(dir, 'not-a-key.txt');
  writeFileSync(sentinel, 'DO-NOT-READ\n', 'utf8');
  const modes = ['missing', 'project', 'bucket'];
  for (const mode of modes) {
    const result = spawnSync('npx', ['tsx', 'scripts/onboarding-emulator/refuse.ts', mode, sentinel], {
      cwd: join(import.meta.dirname, '../..'),
      shell: true,
      encoding: 'utf8',
    });
    const output = `${result.stdout ?? ''}`;
    if (!output.includes('REFUSED') || output.includes('STARTED') || output.includes('KEY')) {
      row('接続防止', 'fail', `${mode} の起動拒否を確認できませんでした`);
      return false;
    }
  }
  row('接続防止', 'pass', 'Emulator設定が不足すると鍵を読まず停止する');
  return true;
}

async function emulatorReady(): Promise<boolean> {
  const ports = [9099, 8282, 9199, 4401];
  const open = await Promise.all(ports.map((port) => portOpen(port)));
  if (open.some((ready) => !ready)) {
    row('Emulator起動', 'fail', 'Auth 9099、Firestore 8282、Storage 9199 のいずれかが停止しています');
    return false;
  }
  const hub = await fetch(`http://${EMULATOR.hubHost}/emulators`);
  if (!hub.ok) {
    row('Emulator起動', 'fail', 'ローカルの Emulator Hub を確認できませんでした');
    return false;
  }
  const body = (await hub.json()) as Record<string, { host?: string; port?: number }>;
  const local = (name: string, port: number) => body[name]?.host === '127.0.0.1' && body[name]?.port === port;
  if (!local('auth', 9099) || !local('firestore', 8282) || !local('storage', 9199)) {
    row('Emulator起動', 'fail', 'Hub の接続先が Auth、Firestore、Storage のローカルポートではありません');
    return false;
  }
  row('Emulator起動', 'pass', 'demo-procom-local 向けのローカルポートを確認');
  return true;
}

type CookieJar = Map<string, string>;

function remember(res: Response, jar: CookieJar): void {
  const lines = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  for (const line of lines) {
    const pair = line.split(';')[0] ?? '';
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    if (!value) jar.delete(name);
    else jar.set(name, value);
  }
}

function cookieHeader(jar: CookieJar): string {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
}

async function request(
  path: string,
  jar: CookieJar,
  init: RequestInit = {}
): Promise<{ status: number; text: string; location: string; elapsedMs: number }> {
  const headers = browserRequestHeaders(ORIGIN, init);
  const cookie = cookieHeader(jar);
  if (cookie) headers.set('cookie', cookie);
  const startedAt = performance.now();
  const res = await fetch(`${ORIGIN}${path}`, { ...init, headers, redirect: 'manual' });
  remember(res, jar);
  const text = await res.text();
  return { status: res.status, text, location: res.headers.get('location') ?? '', elapsedMs: performance.now() - startedAt };
}

async function signIn(email: string, password: string): Promise<string> {
  const { getAuth, signInWithEmailAndPassword } = await import('firebase/auth');
  const { firebaseApp } = await import('../../app/lib/firebaseClient');
  const auth = getAuth(firebaseApp);
  const emulator = (auth as unknown as { config?: { emulator?: { url?: string } } }).config?.emulator?.url ?? '';
  if (!emulator.startsWith('http://127.0.0.1:9099') && !emulator.startsWith('http://localhost:9099')) {
    throw new Error('Auth Emulator 以外へのサインインは中止しました');
  }
  if (firebaseApp.options.projectId !== EMULATOR.projectId) {
    throw new Error('クライアントの project id がローカルテスト用ではありません');
  }
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user.getIdToken();
}

async function sessionLogin(idToken: string, jar: CookieJar): Promise<{ status: number; text: string }> {
  return request('/api/session/login', jar, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
}

function profileOf(data: Record<string, unknown> | undefined): Record<string, unknown> {
  const profile = data?.profile;
  return profile && typeof profile === 'object' ? (profile as Record<string, unknown>) : {};
}

async function checkResetDelivery(browser: import('playwright').Browser, admin: typeof import('../../app/lib/firebase').admin) {
  const resetEmail = `reset-private-${suffix}@demo.local`;
  const resetUser = await admin.auth().createUser({ email: resetEmail, password: PASSWORD });
  try {
    const issued = new URL(await admin.auth().generatePasswordResetLink(resetEmail));
    const code = issued.searchParams.get('oobCode');
    if (!code) throw new Error('The Auth Emulator did not issue a password reset code');
    const initial = new URL('/reset', ORIGIN);
    initial.searchParams.set('oobCode', code);
    initial.searchParams.set('mode', 'resetPassword');
    const resetTab = await browser.newPage();
    let leaked = false;
    let analytics = false;
    let redeemed = false;
    const authEmulator = `http://${EMULATOR.authHost}/`;
    await resetTab.route(/^https:\/\//, (route) => route.abort());
    await resetTab.addInitScript(() => {
      Object.assign(window, { initialResetFragment: location.hash.startsWith('#oobCode=') });
    });
    resetTab.on('request', (req) => {
      const url = req.url();
      const referer = req.headers().referer ?? '';
      if (url !== initial.href && (url.includes(code) || referer.includes(code))) leaked = true;
      if (/google-analytics|googletagmanager/.test(url)) analytics = true;
      if (url.startsWith(authEmulator) && url.includes('accounts:resetPassword')) {
        redeemed ||= !!req.postData()?.includes(code);
      }
    });
    const redirect = await fetch(initial, { redirect: 'manual' });
    const to = new URL(redirect.headers.get('location') ?? '', ORIGIN);
    const reloadUrl = redirect.status === 303 && !to.search && new URLSearchParams(to.hash.slice(1)).get('oobCode') === code;
    if (!reloadUrl) throw new Error(`Password reset redirect failed, HTTP ${redirect.status}, fragment=${!!to.hash}`);
    await resetTab.goto(initial.href);
    try {
      await resetTab.getByPlaceholder('新しいパスワード').fill('ResetPass2', { timeout: 10_000 });
    } catch {
      const initialFragment = await resetTab.evaluate(() => (window as Window & { initialResetFragment?: boolean }).initialResetFragment);
      throw new Error(`The browser did not recover the reset code from the redirect (initial fragment: ${initialFragment})`);
    }
    await resetTab.getByRole('button', { name: 'パスワードを変更' }).click();
    await resetTab.getByText('パスワードが変更されました', { exact: false }).waitFor();
    await resetTab.waitForURL((url) => url.pathname === '/login' && !url.search && !url.hash &&
      (url.origin === ORIGIN || url.origin === `http://localhost:${EMULATOR.nextPort}`));
    const newCredential = await signIn(resetEmail, 'ResetPass2');
    row('再設定コードをFirebase Authだけに送信',
      reloadUrl && !leaked && !analytics && redeemed && !!newCredential ? 'pass' : 'fail',
      'Chromium / Auth Emulator / query, Referer and analytics');
  } finally {
    await admin.auth().deleteUser(resetUser.uid);
  }
}

async function main(): Promise<number> {
  if (!refuseKeyRead()) return 1;
  if (!(await emulatorReady())) {
    console.error('結合テストは開始しません。');
    return 1;
  }
  if (await portOpen(EMULATOR.nextPort)) {
    row('Next', 'fail', '127.0.0.1:3100 が使用中のため、接続先不明のサーバーではテストしません');
    return 1;
  }

  applyIsolatedEnv();
  if (process.env.FIREBASE_KEY_PATH) {
    row('接続防止', 'fail', '鍵パスが空ではありません');
    return 1;
  }

  const { admin } = await import('../../app/lib/firebase');
  const options = admin.app().options;
  const credentialName = (options.credential as { constructor?: { name?: string } } | undefined)?.constructor?.name ?? '';
  const marked = (globalThis as { __procomEmulatorCredential?: boolean }).__procomEmulatorCredential === true;
  if (
    options.projectId !== EMULATOR.projectId ||
    options.storageBucket !== EMULATOR.storageBucket ||
    !marked ||
    credentialName === 'ApplicationDefaultCredential'
  ) {
    row('接続防止', 'fail', 'Admin SDK の初期化先がローカル Emulator ではありません');
    return 1;
  }
  const { firebaseApp } = await import('../../app/lib/firebaseClient');
  const { getFirestore } = await import('firebase/firestore');
  const { getStorage } = await import('firebase/storage');
  const firestoreHost = (getFirestore(firebaseApp) as unknown as { _settings?: { host?: string } })._settings?.host ?? '';
  const storageHost = (getStorage(firebaseApp) as unknown as { host?: string }).host ?? '';
  if (
    firebaseApp.options.projectId !== EMULATOR.projectId ||
    !firestoreHost.includes('127.0.0.1:8282') ||
    !storageHost.includes('127.0.0.1:9199')
  ) {
    row('接続防止', 'fail', 'Client SDK の接続先がローカル Emulator ではありません');
    return 1;
  }
  row('SDK接続先', 'pass', 'Admin は鍵なし、Client は demo-procom-local');

  const logs: string[] = [];
  const next = spawn('npx', ['next', 'dev', '-H', '127.0.0.1', '-p', String(EMULATOR.nextPort)], {
    cwd: join(import.meta.dirname, '../..'),
    env: registrationTestEnv(),
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const keepLog = (chunk: Buffer) => {
    for (const line of chunk.toString('utf8').split(/\r?\n/)) {
      if (!line || /PRIVATE|AIza|SESSION_PASSWORD|BEGIN /.test(line)) continue;
      logs.push(line);
      if (logs.length > 40) logs.shift();
    }
  };
  next.stdout?.on('data', keepLog);
  next.stderr?.on('data', keepLog);

  try {
    const deadline = Date.now() + 120_000;
    let booted = false;
    while (Date.now() < deadline) {
      if (next.exitCode != null) break;
      try {
        const res = await fetch(`${ORIGIN}/login`, { redirect: 'manual' });
        if (res.status < 500) {
          booted = true;
          break;
        }
      } catch {
        // 起動待ち
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (!booted) {
      row('Next', 'fail', '隔離した Next の起動を確認できませんでした');
      console.error(logs.join('\n'));
      return 1;
    }
    row('Next', 'pass', '127.0.0.1:3100 で Emulator 用の開発サーバーを起動');

    const db = admin.firestore();
    const { rateLimitBucket } = await import('../../app/lib/rateLimitStore');
    await rateLimitBucket('register:unknown', 3_600_000).ref.delete();
    const bucket = admin.storage().bucket();
    const probeEmail = `probe-${suffix}@demo.local`;
    const probe = await admin.auth().createUser({ email: probeEmail, password: PASSWORD, displayName: 'Probe' });
    const probeToken = await signIn(probeEmail, PASSWORD);
    const probeJar: CookieJar = new Map();
    const probeLogin = await sessionLogin(probeToken, probeJar);
    const probeDoc = await db.collection('users').doc(probe.uid).get();
    if (probeLogin.status !== 403 || probeJar.size !== 0 || probeDoc.exists) {
      row('サーバー接続先', 'fail', `Authだけのアカウントを拒否できませんでした: HTTP ${probeLogin.status}`);
      return 1;
    }
    await admin.auth().deleteUser(probe.uid);
    row('サーバー接続先', 'pass', 'EmulatorのトークンでAuthのみのアカウントを拒否した');

    const mainEmail = `main-${suffix}@demo.local`;
    if (process.argv.includes('--reset-only')) {
      const { chromium } = await import('playwright');
      const browser = await chromium.launch();
      try {
        await checkResetDelivery(browser, admin);
        return rows.some((item) => item.status === 'fail') ? 1 : 0;
      } finally {
        await browser.close();
      }
    }

    const mainName = `EmuMain${suffix}`;
    const mainTitle = `Title${suffix}`;
    const mainJar: CookieJar = new Map();
    const registered = await request('/api/register', mainJar, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: mainName, email: mainEmail, password: PASSWORD, accountKind: 'creator', turnstileToken: 'emulator-token', consent: registrationConsent() }),
    });
    const registeredJson = registered.status === 200 ? (JSON.parse(registered.text) as { redirectTo?: string }) : {};
    if (registered.status === 200) await sessionLogin(await signIn(mainEmail, PASSWORD), mainJar);
    const mainUser = await admin.auth().getUserByEmail(mainEmail);
    const mainSnap = await db.collection('users').doc(mainUser.uid).get();
    const mainProfile = profileOf(mainSnap.data());
    const claims = (await admin.auth().getUser(mainUser.uid)).customClaims ?? {};
    row(
      '1. 新規アカウント作成',
      registered.status === 200 && mainSnap.exists ? 'pass' : 'fail',
      `HTTP ${registered.status}`
    );
    row(
      '2. required',
      mainProfile.onboardingStatus === 'required' && claims.procomRegistration == null ? 'pass' : 'fail',
      `status=${String(mainProfile.onboardingStatus)}`
    );
    const mainSettings =
      mainProfile.settings && typeof mainProfile.settings === 'object'
        ? (mainProfile.settings as { blockLayoutVersion?: unknown; sectionOrder?: unknown; calendarLayout?: unknown })
        : {};
    row(
      '2b. 初期配置は自己紹介だけ',
      mainSettings.blockLayoutVersion === 1 &&
        Array.isArray(mainSettings.sectionOrder) &&
        mainSettings.sectionOrder.length === 1 &&
        mainSettings.sectionOrder[0] === 'Bio' &&
        mainSettings.calendarLayout === 'section'
        ? 'pass'
        : 'fail',
      `version=${String(mainSettings.blockLayoutVersion)} blocks=${Array.isArray(mainSettings.sectionOrder) ? mainSettings.sectionOrder.length : 'none'}`
    );
    const setup = await request('/profile/setup', mainJar);
    row(
      '3. /profile/setup',
      registeredJson.redirectTo === '/profile/setup' &&
        setup.status === 200 &&
        setup.text.includes('保存して中断') &&
        setup.text.includes(mainName)
        ? 'pass'
        : 'fail',
      `redirect=${registeredJson.redirectTo ?? ''} page=${setup.status}`
    );

    const draft = await request('/api/profile/setup', mainJar, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: mainName, title: mainTitle }),
    });
    const drafted = profileOf((await db.collection('users').doc(mainUser.uid).get()).data());
    row(
      '4. 名前と肩書き',
      draft.status === 200 && drafted.name === mainName && drafted.title === mainTitle ? 'pass' : 'fail',
      `HTTP ${draft.status}`
    );
    const draftedSettings =
      drafted.settings && typeof drafted.settings === 'object'
        ? (drafted.settings as { blockLayoutVersion?: unknown; sectionOrder?: unknown })
        : {};
    row(
      '4b. 途中保存後も自己紹介だけの配置',
      draftedSettings.blockLayoutVersion === 1 &&
        Array.isArray(draftedSettings.sectionOrder) &&
        draftedSettings.sectionOrder.length === 1 &&
        draftedSettings.sectionOrder[0] === 'Bio'
        ? 'pass'
        : 'fail',
      `version=${String(draftedSettings.blockLayoutVersion)}`
    );

    const uploaded = await request('/api/profile/setup/photo', mainJar, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ image: PHOTO }),
    });
    const uploadedJson = uploaded.status === 200 ? (JSON.parse(uploaded.text) as { url?: string }) : {};
    const photoUrl = uploadedJson.url ?? '';
    const objectPath = decodeURIComponent(new URL(photoUrl || 'https://invalid.example/').pathname.split('/o/')[1] ?? '');
    const [exists] = photoUrl ? await bucket.file(objectPath).exists() : [false];
    const [meta] = exists ? await bucket.file(objectPath).getMetadata() : [undefined];
    const owned =
      photoUrl.startsWith(`https://firebasestorage.googleapis.com/v0/b/${EMULATOR.storageBucket}/o/`) &&
      objectPath === `photos/${mainUser.uid}/${objectPath.split('/')[2] ?? ''}` &&
      exists &&
      meta?.contentType === 'image/jpeg' &&
      !photoUrl.includes('procom-fea80');
    row('5. 画像アップロード', uploaded.status === 200 && owned ? 'pass' : 'fail', `HTTP ${uploaded.status}`);
    row('6. Storageの所有', owned ? 'pass' : 'fail', exists ? 'エミュレータ上の本人パス' : 'オブジェクトなし');

    const saved = await request('/api/profile/setup', mainJar, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: mainName, title: mainTitle, photoUrl }),
    });
    const mid = profileOf((await db.collection('users').doc(mainUser.uid).get()).data());
    row(
      '7. 途中保存',
      saved.status === 200 && mid.onboardingStatus === 'required' && mid.name === mainName && mid.title === mainTitle
        ? 'pass'
        : 'fail',
      `HTTP ${saved.status}`
    );

    const hiddenPage = await request(`/user/${mainUser.uid}`, new Map());
    const hiddenApi = await request(`/api/user/${mainUser.uid}`, new Map());
    const hiddenBanner = await request(`/api/banner-links?uid=${mainUser.uid}`, new Map());
    row(
      '10. 未完了の公開ページ',
      hiddenPage.status === 200 &&
        hiddenPage.text.includes('このプロフィールは公開されていません') &&
        !hiddenPage.text.includes(mainName) &&
        !hiddenPage.text.includes(mainTitle)
        ? 'pass'
        : 'fail',
      `HTTP ${hiddenPage.status}`
    );
    row(
      '11. 未完了の公開API',
      hiddenApi.status === 404 &&
        hiddenBanner.status === 404 &&
        !hiddenApi.text.includes(mainName) &&
        !hiddenBanner.text.includes(mainName)
        ? 'pass'
        : 'fail',
      `user=${hiddenApi.status} banner=${hiddenBanner.status}`
    );

    const getLogout = await request('/api/logout', mainJar);
    const invalidLogout = await request('/api/logout', mainJar, {
      method: 'POST', headers: { origin: 'https://outside.invalid', referer: `${ORIGIN}/profile/setup` },
    });
    const noOriginLogout = await fetch(`${ORIGIN}/api/logout`, {
      method: 'POST', headers: { cookie: cookieHeader(mainJar) }, redirect: 'manual',
    });
    const crossSave = await request('/api/profile/setup', mainJar, {
      method: 'POST',
      headers: { origin: 'https://outside.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({ uid: mainUser.uid, name: 'BlockedWrite' }),
    });
    const stillLoggedIn = mainJar.has('procom_session') &&
      (await request('/api/session', mainJar)).text.includes('"loggedIn":true');
    row('CSRF拒否とGETログアウトの非変更',
      getLogout.status === 405 && invalidLogout.status === 403 && noOriginLogout.status === 403 &&
      noOriginLogout.headers.getSetCookie().length === 0 && crossSave.status === 403 && stillLoggedIn &&
      (await db.collection('users').doc(mainUser.uid).get()).get('profile.name') === mainName ? 'pass' : 'fail',
      `HTTP ${getLogout.status}/${invalidLogout.status}/${noOriginLogout.status}/${crossSave.status}`);

    const loggedOut = await request('/api/logout', mainJar, {
      method: 'POST', headers: { referer: `${ORIGIN}/profile/setup` },
    });
    const cookieCleared = !mainJar.has('procom_session');
    const afterLogout = await request('/profile/setup', mainJar);
    const again = await sessionLogin(await signIn(mainEmail, PASSWORD), mainJar);
    const againJson = again.status === 200 ? (JSON.parse(again.text) as { redirectTo?: string }) : {};
    const resumedPage = await request('/profile/setup', mainJar);
    const resumed = profileOf((await db.collection('users').doc(mainUser.uid).get()).data());
    row(
      '8. ログアウトと再ログイン',
      loggedOut.status === 303 &&
        loggedOut.location === '/top' && cookieCleared &&
        afterLogout.status >= 300 &&
        afterLogout.location.includes('/login') &&
        again.status === 200
        ? 'pass'
        : 'fail',
      `logout=${loggedOut.status} login=${again.status}`
    );

    const reset = await fetch(`${ORIGIN}/reset`, { redirect: 'manual' });
    const policy = reset.headers.get('content-security-policy-report-only') ?? '';
    const services = await Promise.all(['/api/stripe/webhook', '/api/internal/listing-sync'].map((path) =>
      fetch(`${ORIGIN}${path}`, { method: 'POST', redirect: 'manual' })
    ));
    row('リセットの表示と既存サービス認証',
      reset.status === 200 && reset.headers.get('x-frame-options') === 'SAMEORIGIN' &&
      reset.headers.get('x-content-type-options') === 'nosniff' &&
      reset.headers.get('referrer-policy') === 'no-referrer' &&
      reset.headers.get('permissions-policy')?.includes('camera=()') &&
      policy.includes('https://www.tiktok.com') && policy.includes('https://platform.twitter.com') &&
      !reset.headers.has('content-security-policy') && !reset.headers.has('x-powered-by') &&
      services[0].status === 503 && services[1].status === 401 ? 'pass' : 'fail',
      `reset=${reset.status} webhook=${services[0].status} job=${services[1].status}`);

    const { chromium } = await import('playwright');
    const browser = await chromium.launch();
    try {
      const embedUrls = [
        'https://www.youtube.com/embed/csrf-check',
        'https://www.tiktok.com/player/v1/csrf-check',
        'https://platform.twitter.com/embed/csrf-check',
        'https://demo-procom-local.firebaseapp.com/__/auth/iframe',
        'https://js.stripe.com/csrf-check',
      ];
      const page = await browser.newPage();
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith(ORIGIN + '/')) return route.continue();
        if (embedUrls.includes(url)) return route.fulfill({ contentType: 'text/html', body: '<p>embed mock</p>' });
        return route.abort();
      });
      await page.goto(`${ORIGIN}/reset`);
      await page.evaluate((urls) => {
        for (const url of urls) {
          const frame = document.createElement('iframe');
          frame.src = url;
          document.body.append(frame);
        }
      }, embedUrls);
      await Promise.all(embedUrls.map((url) => page.frameLocator(`iframe[src="${url}"]`).getByText('embed mock').waitFor()));
      row('Report-Onlyで外部フレームの表示を維持', 'pass', 'Chromium / mocked providers');

      await checkResetDelivery(browser, admin);
    } finally {
      await browser.close();
    }
    row(
      '9. 保存内容から再開',
      againJson.redirectTo === '/profile/setup' &&
        resumedPage.status === 200 &&
        resumedPage.text.includes(mainName) &&
        resumedPage.text.includes(mainTitle) &&
        resumed.name === mainName &&
        resumed.onboardingStatus === 'required'
        ? 'pass'
        : 'fail',
      `redirect=${againJson.redirectTo ?? ''}`
    );

    const completed = await request('/api/profile/setup/complete', mainJar, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: mainName, title: mainTitle, photoUrl }),
    });
    const done = profileOf((await db.collection('users').doc(mainUser.uid).get()).data());
    const doneLogin = await sessionLogin(await signIn(mainEmail, PASSWORD), mainJar);
    const doneJson = doneLogin.status === 200 ? (JSON.parse(doneLogin.text) as { redirectTo?: string }) : {};
    const publicPage = await request(`/user/${mainUser.uid}`, new Map());
    const listed = await db.collection('publicProfiles').doc(mainUser.uid).get();
    row('12. 公開で complete', completed.status === 200 && done.onboardingStatus === 'complete' ? 'pass' : 'fail', `HTTP ${completed.status}`);
    const doneSettings =
      done.settings && typeof done.settings === 'object'
        ? (done.settings as { blockLayoutVersion?: unknown; sectionOrder?: unknown; calendarLayout?: unknown })
        : {};
    row(
      '12b. 完了後も自己紹介だけの配置',
      doneSettings.blockLayoutVersion === 1 &&
        Array.isArray(doneSettings.sectionOrder) &&
        doneSettings.sectionOrder.length === 1 &&
        doneSettings.sectionOrder[0] === 'Bio' &&
        doneSettings.calendarLayout === 'section'
        ? 'pass'
        : 'fail',
      `version=${String(doneSettings.blockLayoutVersion)}`
    );
    row('13. 自分のプロフィールへ', doneJson.redirectTo === `/user/${mainUser.uid}` ? 'pass' : 'fail', doneJson.redirectTo ?? '');
    row(
      '14. 公開ページ',
      publicPage.status === 200 &&
        publicPage.text.includes(mainName) &&
        publicPage.text.includes(mainTitle) &&
        !publicPage.text.includes('このプロフィールは公開されていません')
        ? 'pass'
        : 'fail',
      `HTTP ${publicPage.status}`
    );
    row(
      '15. publicProfiles',
      listed.exists && listed.get('name') === mainName ? 'pass' : 'fail',
      listed.exists ? '掲載文書あり' : '掲載文書なし'
    );

    const hiddenEmail = `hidden-${suffix}@demo.local`;
    const hiddenName = `EmuHidden${suffix}`;
    const hiddenJar: CookieJar = new Map();
    await request('/api/register', hiddenJar, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: hiddenName, email: hiddenEmail, password: PASSWORD, accountKind: 'creator', turnstileToken: 'emulator-token', consent: registrationConsent() }),
    });
    const hiddenUser = await admin.auth().getUserByEmail(hiddenEmail);
    const sync = await request('/api/internal/listing-sync', new Map(), {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.LISTING_SYNC_SECRET ?? ''}` },
    });
    const syncJson = sync.status === 200 ? (JSON.parse(sync.text) as { processed?: number }) : {};
    const sitemap = await request('/sitemaps/profiles/0', new Map());
    const usersPage = await request('/users', new Map());
    const pages = await db.collection('directoryPages').get();
    const pageText = pages.docs.map((doc) => JSON.stringify(doc.data())).join('\n');
    const seq = listed.exists ? (await db.collection('publicProfiles').doc(mainUser.uid).get()).get('seq') : null;
    row(
      '16. 一覧とサイトマップ',
      sync.status === 200 &&
        typeof seq === 'number' &&
        sitemap.text.includes(`/user/${mainUser.uid}`) &&
        !sitemap.text.includes(`/user/${hiddenUser.uid}`) &&
        pageText.includes(mainUser.uid) &&
        !pageText.includes(hiddenUser.uid) &&
        usersPage.text.includes(mainName) &&
        !usersPage.text.includes(hiddenName)
        ? 'pass'
        : 'fail',
      `sync=${sync.status} processed=${syncJson.processed ?? 0}`
    );

    const legacyEmail = `legacy-${suffix}@demo.local`;
    const legacyName = `EmuLegacy${suffix}`;
    const legacyAuth = await admin.auth().createUser({
      email: legacyEmail,
      password: PASSWORD,
      displayName: legacyName,
    });
    await db.collection('users').doc(legacyAuth.uid).create({
      uid: legacyAuth.uid,
      email: legacyEmail,
      password: '',
      guard: 'legacy-keep',
      profile: {
        name: legacyName,
        title: '既存肩書き',
        bio: 'keep-bio',
        photos: [],
        youtubeChannelId: '',
        instagramPostUrl: '',
        xUsername: '',
        tiktokUrls: [],
        calendarEvents: [],
      },
    });
    const legacyJar: CookieJar = new Map();
    const legacyLogin = await sessionLogin(await signIn(legacyEmail, PASSWORD), legacyJar);
    const legacyJson = legacyLogin.status === 200 ? (JSON.parse(legacyLogin.text) as { redirectTo?: string }) : {};
    const legacyAfter = (await db.collection('users').doc(legacyAuth.uid).get()).data() ?? {};
    const legacyProfile = profileOf(legacyAfter);
    row(
      '17. 既存ユーザーは初期設定不要',
      legacyJson.redirectTo === `/user/${legacyAuth.uid}` &&
        !Object.prototype.hasOwnProperty.call(legacyProfile, 'onboardingStatus') &&
        !Object.prototype.hasOwnProperty.call(legacyProfile, 'settings') &&
        legacyAfter.guard === 'legacy-keep'
        ? 'pass'
        : 'fail',
      legacyJson.redirectTo ?? ''
    );
    const edited = await request(`/api/user/${legacyAuth.uid}`, legacyJar, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ profile: { name: legacyName, title: '更新した肩書き' } }),
    });
    const editedDoc = (await db.collection('users').doc(legacyAuth.uid).get()).data() ?? {};
    const editedProfile = profileOf(editedDoc);
    row(
      '18. 既存ユーザーの編集',
      edited.status === 200 &&
        editedProfile.title === '更新した肩書き' &&
        editedProfile.name === legacyName &&
        !Object.prototype.hasOwnProperty.call(editedProfile, 'onboardingStatus') &&
        editedDoc.guard === 'legacy-keep'
        ? 'pass'
        : 'fail',
      `HTTP ${edited.status}`
    );

    const staleEmail = `stale-${suffix}@demo.local`;
    const staleAuth = await admin.auth().createUser({
      email: staleEmail,
      password: PASSWORD,
      displayName: `EmuStale${suffix}`,
    });
    await admin.auth().setCustomUserClaims(staleAuth.uid, { procomRegistration: 'pending' });
    const staleToken = await signIn(staleEmail, PASSWORD);
    await admin.auth().setCustomUserClaims(staleAuth.uid, null);
    const staleJar: CookieJar = new Map();
    const staleLogin = await sessionLogin(staleToken, staleJar);
    const staleDoc = await db.collection('users').doc(staleAuth.uid).get();
    const staleKept = staleLogin.status === 403 && staleJar.size === 0 && !staleDoc.exists;
    await admin.auth().setCustomUserClaims(staleAuth.uid, { procomRegistration: 'pending', role: 'keep-role' });
    const freshLogin = await sessionLogin(await signIn(staleEmail, PASSWORD), new Map());
    const created = await db.collection('users').doc(staleAuth.uid).get();
    const createdProfile = profileOf(created.data());
    const createdAt = created.get('createdAt');
    await admin.auth().setCustomUserClaims(staleAuth.uid, { procomRegistration: 'pending', role: 'keep-role' });
    const afterFailedClear = await db.collection('users').doc(staleAuth.uid).get();
    const keptAfterClaim = profileOf(afterFailedClear.data()).name === createdProfile.name && afterFailedClear.get('createdAt')?.isEqual?.(createdAt);
    const second = await sessionLogin(await signIn(staleEmail, PASSWORD), new Map());
    const secondDoc = await db.collection('users').doc(staleAuth.uid).get();
    const secondClaims = (await admin.auth().getUser(staleAuth.uid)).customClaims ?? {};
    const resumeKept =
      freshLogin.status === 200 &&
      createdProfile.onboardingStatus === 'required' &&
      keptAfterClaim &&
      second.status === 200 &&
      profileOf(secondDoc.data()).name === createdProfile.name &&
      secondDoc.get('createdAt')?.isEqual?.(createdAt) &&
      secondClaims.procomRegistration == null &&
      secondClaims.role === 'keep-role';

    const pendingEmail = `pending-${suffix}@demo.local`;
    const pendingAuth = await admin.auth().createUser({
      email: pendingEmail,
      password: PASSWORD,
      displayName: `EmuPending${suffix}`,
    });
    await admin.auth().setCustomUserClaims(pendingAuth.uid, { procomRegistration: 'pending' });
    await rateLimitBucket('register:unknown', 3_600_000).ref.delete();
    const pendingRetry = await request('/api/register', new Map(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: `EmuPending${suffix}`, email: pendingEmail, password: PASSWORD, accountKind: 'creator', turnstileToken: 'emulator-token', consent: registrationConsent() }),
    });
    const pendingStill = await admin.auth().getUser(pendingAuth.uid);
    const pendingDoc = await db.collection('users').doc(pendingAuth.uid).get();

    const bareEmail = `bare-${suffix}@demo.local`;
    const bareAuth = await admin.auth().createUser({ email: bareEmail, password: PASSWORD, displayName: 'Bare' });
    const bareRetry = await request('/api/register', new Map(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: `EmuBare${suffix}`, email: bareEmail, password: PASSWORD, accountKind: 'creator', turnstileToken: 'emulator-token', consent: registrationConsent() }),
    });
    const bareStill = await admin.auth().getUser(bareAuth.uid).then(() => true).catch(() => false);
    const bareDoc = await db.collection('users').doc(bareAuth.uid).get();

    const raceEmail = `race-${suffix}@demo.local`;
    const raceBody = JSON.stringify({ username: `EmuRace${suffix}`, email: raceEmail, password: PASSWORD, accountKind: 'creator', turnstileToken: 'emulator-token', consent: registrationConsent() });
    const raced = await Promise.all([
      request('/api/register', new Map(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: raceBody }),
      request('/api/register', new Map(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: raceBody }),
    ]);
    const raceUser = await admin.auth().getUserByEmail(raceEmail);
    const raceDoc = await db.collection('users').doc(raceUser.uid).get();
    const raceCodes = raced.map((item) => item.status).sort();

    const loginRaceEmail = `loginrace-${suffix}@demo.local`;
    const loginRace = await admin.auth().createUser({
      email: loginRaceEmail,
      password: PASSWORD,
      displayName: `EmuLogin${suffix}`,
    });
    await admin.auth().setCustomUserClaims(loginRace.uid, { procomRegistration: 'pending' });
    const loginToken = await signIn(loginRaceEmail, PASSWORD);
    const loginRaced = await Promise.all([
      sessionLogin(loginToken, new Map()),
      sessionLogin(loginToken, new Map()),
    ]);
    const loginRaceDoc = await db.collection('users').doc(loginRace.uid).get();
    row(
      '19. 登録失敗と復旧',
      staleKept &&
        resumeKept &&
        pendingRetry.status === 200 &&
        pendingRetry.text === registered.text &&
        pendingStill.uid === pendingAuth.uid &&
        !pendingDoc.exists &&
        bareRetry.status === 200 && bareRetry.text === registered.text &&
        bareStill &&
        !bareDoc.exists &&
        raceCodes[0] === 200 &&
        raceCodes[1] === 200 && raced.every((item) => item.text === registered.text) &&
        raceDoc.exists &&
        loginRaced.every((item) => item.status === 200) &&
        loginRaceDoc.exists &&
        profileOf(loginRaceDoc.data()).onboardingStatus === 'required'
        ? 'pass'
        : 'fail',
      `stale=${staleKept} resume=${resumeKept} retry=${pendingRetry.status}/${bareRetry.status} race=${raceCodes.join(',')}`
    );
    const acceptedTimes = [...raced, pendingRetry, bareRetry].map((item) => Math.round(item.elapsedMs));
    row('新規・重複登録に共通の最短応答時間', acceptedTimes.every((ms) => ms >= 980) ? 'pass' : 'fail',
      `${acceptedTimes.join(', ')} ms`);

    const otherEmail = `other-${suffix}@demo.local`;
    const otherJar: CookieJar = new Map();
    await request('/api/register', otherJar, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: `EmuOther${suffix}`, email: otherEmail, password: PASSWORD, accountKind: 'creator', turnstileToken: 'emulator-token', consent: registrationConsent() }),
    });
    await sessionLogin(await signIn(otherEmail, PASSWORD), otherJar);
    const beforeCross = profileOf((await db.collection('users').doc(mainUser.uid).get()).data());
    const crossSetup = await request('/api/profile/setup', otherJar, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ uid: mainUser.uid, name: 'HijackName', title: 'HijackTitle' }),
    });
    const crossProfile = await request(`/api/user/${mainUser.uid}`, otherJar, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ profile: { name: 'HijackName', title: 'HijackTitle' } }),
    });
    const crossRead = await request(`/api/user/${hiddenUser.uid}`, otherJar);
    const afterCross = profileOf((await db.collection('users').doc(mainUser.uid).get()).data());
    row(
      '20. 他人のプロフィールは編集できない',
      crossSetup.status === 403 &&
        crossProfile.status === 403 &&
        crossRead.status === 404 &&
        afterCross.name === beforeCross.name &&
        afterCross.title === beforeCross.title
        ? 'pass'
        : 'fail',
      `setup=${crossSetup.status} profile=${crossProfile.status} read=${crossRead.status}`
    );

    const { clientKey } = await import('../../app/lib/rateLimit');
    const trusted = new Headers({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.2' });
    const forged = new Headers({ 'x-forwarded-for': '198.51.100.9, 203.0.113.7', 'x-real-ip': '192.0.2.3' });
    row('送信元ヘッダーの信頼境界',
      clientKey(trusted, true) === '203.0.113.7' && clientKey(forged, true) === 'unknown' &&
      clientKey(trusted, false) === 'unknown' &&
      clientKey(new Headers({ 'cf-connecting-ip': '2001:db8:0:1::3' }), true) === '2001:db8:0:1::/64'
        ? 'pass' : 'fail', 'Cloudflare / X-Forwarded-For / IPv6');


    const registerBucket = rateLimitBucket('register:unknown', 3_600_000);
    await registerBucket.ref.set({ count: 4, expiresAt: registerBucket.resetAt });
    const checks = await Promise.all(['192.0.2.5', '192.0.2.6'].map((ip) =>
      request('/api/register', new Map(), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
        body: JSON.stringify({ username: `EmuPending${suffix}`, email: pendingEmail, password: PASSWORD, accountKind: 'creator', turnstileToken: 'emulator-token', consent: registrationConsent() }),
      })
    ));
    const limitAfter = await registerBucket.ref.get();
    row('登録の並行制限と旧TTL形式の継続',
      checks.map((item) => item.status).sort().join(',') === '200,429' &&
      limitAfter.get('count') === 5 && limitAfter.get('expiresAt')?.toMillis?.() === registerBucket.resetAt
        ? 'pass' : 'fail', checks.map((item) => item.status).join(','));
    await registerBucket.ref.delete();

    const tiktokBucket = rateLimitBucket('tiktok:unknown', 60_000);
    await tiktokBucket.ref.set({ count: 20, expiresAt: tiktokBucket.resetAt });
    const resolve = (url: string) => request('/api/resolve-tiktok-url', new Map(), {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.4' },
      body: JSON.stringify({ url }),
    });
    const direct = await resolve('https://www.tiktok.com/@demo/video/1234');
    const limited = await resolve('https://vm.tiktok.com/example/');
    row('TikTok短縮URLの上限と通常URL', direct.status === 200 && limited.status === 429 ? 'pass' : 'fail',
      `HTTP ${direct.status}/${limited.status}`);
    await tiktokBucket.ref.delete();

    const news = Array.from({ length: 501 }, (_, i) => db.collection('news').doc(`rate-test-${suffix}-${i}`));
    for (const group of [news.slice(0, 400), news.slice(400)]) {
      const batch = db.batch();
      for (const ref of group) batch.set(ref, { date: '2099-01-01', body: 'Rate limit test' });
      await batch.commit();
    }
    try {
      const responses = await Promise.all(['3', 'invalid', '999999'].map((limit) =>
        request(`/api/news?limit=${limit}`, new Map())
      ));
      const counts = responses.map((res) => res.status === 200 ? JSON.parse(res.text).items.length : res.status);
      row('NEWSの件数上限と不正値の既定値', counts.join(',') === '3,10,500' ? 'pass' : 'fail', counts.join(','));
    } finally {
      for (const group of [news.slice(0, 400), news.slice(400)]) {
        const batch = db.batch();
        for (const ref of group) batch.delete(ref);
        await batch.commit();
      }
    }
  } finally {
    stopChild(next);
  }

  const failed = rows.some((item) => item.status === 'fail');
  console.log(failed ? 'onboarding-integration failed' : 'onboarding-integration ok');
  return failed ? 1 : 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : '結合テストが停止しました';
    console.error(message.includes('PRIVATE') ? '結合テストが停止しました' : message);
    process.exit(1);
  });
