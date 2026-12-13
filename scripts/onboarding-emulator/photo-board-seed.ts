/**
 * PHOTO BOARD 確認用の Emulator データ。
 * demo-procom-local 以外には書かない。Stripe には接続しない。
 * 実行: npx tsx --import ./scripts/onboarding-emulator/register-server-only.mjs scripts/onboarding-emulator/photo-board-seed.ts
 */
import bcrypt from 'bcryptjs';
import { applyIsolatedEnv, EMULATOR } from './isolate';

applyIsolatedEnv();

const PASSWORD = 'Testpass1';
const PRO_EMAIL = 'photoboard-pro@demo.local';
const FREE_EMAIL = 'photoboard-free@demo.local';

function profile(name: string, title: string) {
  return {
    name,
    title,
    bio: '',
    photos: [] as unknown[],
    youtubeChannelId: '',
    instagramPostUrl: '',
    xUsername: '',
    tiktokUrls: [] as unknown[],
    calendarEvents: [] as unknown[],
    onboardingStatus: 'complete' as const,
    settings: {
      blockLayoutVersion: 1,
      sectionOrder: ['Bio'],
      calendarLayout: 'section' as const,
    },
  };
}

async function ensureUser(
  auth: { getUserByEmail: (email: string) => Promise<{ uid: string }>; createUser: (input: object) => Promise<{ uid: string }>; updateUser: (uid: string, input: object) => Promise<unknown> },
  email: string,
  name: string
): Promise<string> {
  try {
    const existing = await auth.getUserByEmail(email);
    await auth.updateUser(existing.uid, { password: PASSWORD, displayName: name });
    return existing.uid;
  } catch (err: unknown) {
    const code = (err as { code?: string }).code;
    if (code !== 'auth/user-not-found') throw err;
  }
  const created = await auth.createUser({ email, password: PASSWORD, displayName: name });
  return created.uid;
}

const adminModule = await import('firebase-admin');
await import('../../app/lib/firebase-admin');
const admin = adminModule.default;
if (admin.app().options.projectId !== EMULATOR.projectId) {
  throw new Error('Emulator 以外のプロジェクトです。停止しました');
}

const db = admin.firestore();
const auth = admin.auth();
const now = Math.floor(Date.now() / 1000);
const password = bcrypt.hashSync(PASSWORD, 10);

const proUid = await ensureUser(auth, PRO_EMAIL, 'ボード確認');
const freeUid = await ensureUser(auth, FREE_EMAIL, '無料確認');

await db.collection('users').doc(proUid).set({
  uid: proUid,
  email: PRO_EMAIL,
  password,
  accountKind: 'creator',
  profile: profile('ボード確認', 'ローカル確認'),
});
await db.collection('billing').doc(proUid).set({
  stripeCustomerId: 'cus_emuboardonly',
  subscriptionId: 'sub_emuboardonly',
  status: 'active',
  priceId: 'price_emuboardintro',
  cancelAtPeriodEnd: false,
  currentPeriodStart: now - 24 * 60 * 60,
  currentPeriodEnd: now + 30 * 24 * 60 * 60,
});

await db.collection('users').doc(freeUid).set({
  uid: freeUid,
  email: FREE_EMAIL,
  password,
  accountKind: 'creator',
  profile: profile('無料確認', 'ローカル確認'),
});
await db.collection('billing').doc(freeUid).delete();

console.log(JSON.stringify({ project: EMULATOR.projectId, proUid, freeUid }));
