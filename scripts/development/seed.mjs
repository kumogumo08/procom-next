import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import admin from 'firebase-admin';
import sharp from 'sharp';
import { adminUid, assertDevelopmentTarget, developmentEnv, fixturePrice } from './env.mjs';
import { LISTING_PAGE_SIZE } from '../../app/lib/listing/engine.ts';
import { CATEGORY_LABELS, categorySlugsForTitle, searchTokensFor } from '../../app/lib/listing/searchText.ts';

const roles = [
  [adminUid, '管理者'],
  ['DevProcomFree01', '無料クリエイター1'], ['DevProcomFree02', '無料クリエイター2'],
  ['DevProcomPaid01', 'PROクリエイター1'], ['DevProcomPaid02', 'PROクリエイター2'],
  ['DevProcomFan01', 'ファン1'], ['DevProcomFan02', 'ファン2'],
  ['DevProcomNew', '新規ユーザー'], ['DevProcomPrivate', '非公開ユーザー'], ['DevProcomWithdraw', '退会テストユーザー'],
];
const credentialsDirectory = join(homedir(), '.procom-development');
const file = join(credentialsDirectory, 'accounts.json');
const showcase = (index) => `DevProcomShowcase${String(index + 1).padStart(2, '0')}`;
const fixtureId = /^DevProcom(?:Admin|Free0[12]|Paid0[12]|Fan0[12]|New|Private|Withdraw|Showcase\d{2})$/;

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('本番ではデータを生成できません。');
  const env = developmentEnv();
  const credential = assertDevelopmentTarget(env);
  const project = env.FIREBASE_PROJECT_ID;
  const showcaseOnly = process.argv.includes('--showcase-only');
  const old = !showcaseOnly && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  if (old && old.project !== project) throw new Error('アカウント一覧のprojectが違います。既存一覧を別名で保管してください。');
  const accounts = (showcaseOnly ? [] : roles).map(([uid, role]) => ({
    uid, role, email: `${uid.toLowerCase()}@procom.example.test`,
    password: old?.accounts.find((account) => account.uid === uid)?.password ?? randomBytes(24).toString('base64url'),
  }));
  if (!showcaseOnly) {
    mkdirSync(credentialsDirectory, { recursive: true, mode: 0o700 });
    writeFileSync(file, JSON.stringify({ project, accounts }, null, 2) + '\n', { mode: 0o600 });
    chmodSync(file, 0o600);
  }

  const app = admin.initializeApp({
    projectId: project, credential: admin.credential.cert(credential), storageBucket: env.FIREBASE_STORAGE_BUCKET,
  });
  try {
    await seed(app, accounts);
  } finally {
    await app.delete();
  }
  console.log(showcaseOnly ? '公開サンプル50件を更新しました。' :
    `開発用アカウント10件と公開サンプル50件を更新しました。ログイン情報: ${file}`);
}

async function seed(app, accounts) {
  const db = app.firestore();
  const bucket = app.storage().bucket();
  const auth = app.auth();
  const now = Date.now();
  const asTimestamp = admin.firestore.Timestamp.fromMillis;
  const rows = [
    ...accounts.map((account) => ({ ...account, name: account.role })),
    ...Array.from({ length: 50 }, (_, index) => ({ uid: showcase(index), name: `架空クリエイター ${index + 1}` })),
  ];
  const registryRef = db.doc('calendarProYouTubeControl/registry');
  const twitchRegistryRef = db.doc('calendarProTwitchControl/registry');
  const [directory, tail, fixtureUsers, registry, twitchRegistry] = await Promise.all([
    db.collection('publicProfiles').get(), db.doc('directoryMeta/tail').get(), db.getAll(...rows.map((row) => db.doc(`users/${row.uid}`))),
    registryRef.get(),
    twitchRegistryRef.get(),
  ]);
  if (directory.docs.some((doc) => !fixtureId.test(doc.id)) ||
      (!accounts.length && directory.docs.some((doc) => !doc.id.startsWith('DevProcomShowcase'))) ||
      (tail.exists && tail.get('developmentFixture') !== true) ||
      fixtureUsers.some((doc) => doc.exists && doc.get('developmentFixture') !== true)) {
    throw new Error('対象にこのスクリプト以外で作成されたデータがあるため、再生成を停止しました。');
  }

  const photos = await Promise.all(CATEGORY_LABELS.map(async (_, index) => {
    const path = `development-fixtures/avatar-${index}.png`;
    const image = bucket.file(path);
    const existing = await image.getMetadata().then(([metadata]) => metadata, (error) => {
      if (Number(error.code) !== 404) throw error;
      return null;
    });
    const existingToken = existing?.metadata?.firebaseStorageDownloadTokens;
    const url = (token) => `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
    if (typeof existingToken === 'string' && existingToken) return url(encodeURIComponent(existingToken.split(',')[0]));

    const color = ['#7364ad', '#306c99', '#8b5073', '#346e58', '#95612e'][index];
    const data = await sharp(Buffer.from(`<svg width="480" height="480" xmlns="http://www.w3.org/2000/svg"><rect width="480" height="480" fill="${color}"/><circle cx="240" cy="180" r="80" fill="#f4e9dc"/><rect x="107" y="275" width="266" height="160" rx="80" fill="#f4e9dc"/></svg>`)).png().toBuffer();
    const token = randomUUID();
    await image.save(data, {
      metadata: { contentType: 'image/png', metadata: { firebaseStorageDownloadTokens: token } },
    });
    return url(token);
  }));

  for (const { uid, email, password, role } of accounts) {
    let user;
    try { user = await auth.getUser(uid); }
    catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
    if (user && user.email !== email) throw new Error(`既存のAuthユーザーと競合しました (${uid})。`);
    const values = { email, password, displayName: role, emailVerified: true, disabled: false };
    if (user) await auth.updateUser(uid, values);
    else await auth.createUser({ uid, ...values });
  }

  const batch = db.batch();
  const links = registry.get('links') ?? [];
  const resetting = new Set(rows.map((row) => row.uid));
  const twitchLinks = twitchRegistry.get('links') ?? [];
  const retainedTwitch = twitchLinks.filter((link) => !resetting.has(link.uid));
  if (retainedTwitch.length !== twitchLinks.length) {
    batch.update(twitchRegistryRef, { links: retainedTwitch });
    const removed = new Set(twitchLinks.filter((link) => resetting.has(link.uid)).map((link) => link.channelId));
    for (const channel of removed) {
      if (!retainedTwitch.some((link) => link.channelId === channel)) batch.delete(db.doc(`calendarProTwitchAccounts/${channel}`));
    }
  }
  const remaining = links.filter((link) => !resetting.has(link.uid));
  const removedChannels = new Set(links.filter((link) => resetting.has(link.uid)).map((link) => link.channelId));
  if (removedChannels.size) batch.update(registryRef, { links: remaining });
  for (const channel of removedChannels) {
    const ref = db.doc(`calendarProYouTubeAccounts/${channel}`);
    if (!remaining.some((link) => link.channelId === channel)) batch.delete(ref);
    else {
      const cache = await ref.get();
      if (cache.exists) {
        const manual = cache.get('manual') ?? [];
        const kept = manual.filter((entry) => !resetting.has(entry.uid));
        const removed = new Set(manual.filter((entry) => resetting.has(entry.uid) &&
          !kept.some((other) => other.videoId === entry.videoId)).map((entry) => entry.videoId));
        batch.update(ref, { manual: kept, events: (cache.get('events') ?? []).filter((event) => !removed.has(event.id)), nextRefreshAt: 0 });
      }
    }
  }
  const cards = [];
  for (const [index, row] of rows.entries()) {
    const { uid, name } = row;
    const fan = uid.startsWith('DevProcomFan');
    const fresh = uid === 'DevProcomNew';
    const isPublic = !fan && !fresh && uid !== 'DevProcomPrivate';
    const category = index % CATEGORY_LABELS.length;
    const title = fresh ? '' : CATEGORY_LABELS[category];
    const photoUrl = fresh ? '' : photos[category];
    const profile = {
      name: fresh ? '' : name, title, bio: '開発環境の架空プロフィール', isPublic,
      onboardingStatus: fresh ? 'required' : 'complete',
      photos: photoUrl ? [{ url: photoUrl, position: 50 }] : [],
      calendarPro: [{ id: 'development-live', source: 'manual', title: '架空の配信予定', category: 'live', allDay: false,
        description: '開発確認用', start: new Date(now + 24 * 60 * 60 * 1000).toISOString() }],
      settings: { sectionOrder: ['Bio', 'CalendarPro', ...(uid.includes('Paid') ? ['PhotoBoard'] : [])],
        blockLayoutVersion: 1, liveCalendarPlacementVersion: 1 },
    };
    const sortAtMs = now - index * 60_000;
    batch.set(db.doc(`users/${uid}`), {
      uid, developmentFixture: true, ...(row.email ? { email: row.email } : {}),
      accountKind: fan ? 'fan' : 'creator', ...(fan ? { fanName: name } : {}), profile,
      createdAt: asTimestamp(sortAtMs), oshiCount: index % 7, favorites: fan ? [showcase(0), showcase(1)] : [],
    });
    if (isPublic) {
      const card = { uid, name, title, photoUrl };
      cards.push(card);
      const seq = cards.length;
      batch.set(db.doc(`publicProfiles/${uid}`), {
        ...card, sortAtMs, hasPhoto: !!photoUrl, missingCreatedAt: false, contentUpdatedAtMs: null,
        searchTokens: searchTokensFor(name, title), categorySlugs: categorySlugsForTitle(title),
        seq, pageNo: Math.ceil(seq / LISTING_PAGE_SIZE), revision: 1,
      });
    } else batch.delete(db.doc(`publicProfiles/${uid}`));
    batch.delete(db.doc(`listingOutbox/${uid}`));
    batch.delete(db.doc(`listingTombstones/${uid}`));
    if (uid.includes('Paid')) {
      const subscriptionId = `sub_${uid}`;
      batch.set(db.doc(`billing/${uid}`), {
        stripeCustomerId: `cus_${uid}`, subscriptionId, status: 'active', priceId: fixturePrice,
        currentPeriodStart: Math.floor(now / 1000) - 86_400, currentPeriodEnd: Math.floor(now / 1000) + 30 * 86_400,
        cancelAtPeriodEnd: false, entitlement: { subscriptionId, priceId: fixturePrice, initialPaidInvoiceId: `in_${uid}` },
      });
    }
    if (fan) {
      const creatorUid = showcase(0);
      batch.set(db.doc(`supportLinks/${uid}_${creatorUid}`), {
        fanUid: uid, creatorUid, count: 1, firstAt: asTimestamp(now), lastAt: asTimestamp(now),
      });
    }
  }
  for (let offset = 0; offset < cards.length; offset += LISTING_PAGE_SIZE) {
    batch.set(db.doc(`directoryPages/${offset / LISTING_PAGE_SIZE + 1}`), { cards: cards.slice(offset, offset + LISTING_PAGE_SIZE) });
  }
  batch.set(db.doc('directoryMeta/tail'), { nextSeq: cards.length + 1, developmentFixture: true });
  await batch.commit();
}

main().catch((error) => { console.error(`[Procom seed] ${error.message}`); process.exitCode = 1; });
