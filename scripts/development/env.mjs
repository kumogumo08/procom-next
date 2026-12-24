import { readFileSync, existsSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { resolve } from 'node:path';
import dotenv from 'dotenv';

const reserved = /^(?:FIREBASE_|NEXT_PUBLIC_FIREBASE_|STRIPE_|TWITCASTING_|TWITCH_|CALENDAR_PRO_|PROCOM_|NEXT_PUBLIC_PROCOM_|GOOGLE_|GCLOUD_|ADMIN_UIDS$|NEXT_PUBLIC_ADMIN_UIDS$|YOUTUBE_|SESSION_PASSWORD$|LISTING_|ACCOUNT_DELETION_|ALL_UIDS_)/;
const supported = new Set([
  'FIREBASE_PROJECT_ID', 'FIREBASE_KEY_PATH', 'NEXT_PUBLIC_FIREBASE_API_KEY',
  'NEXT_PUBLIC_FIREBASE_APP_ID', 'NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID', 'NEXT_PUBLIC_GOOGLE_CLIENT_ID',
  'NEXT_PUBLIC_APPLE_CLIENT_ID', 'PROCOM_APPLE_DEV_ORIGIN',
  'SESSION_PASSWORD', 'YOUTUBE_API_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET',
  'TWITCASTING_CLIENT_ID', 'TWITCASTING_CLIENT_SECRET',
  'TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET', 'TWITCH_FIXTURE',
  'STRIPE_PRICE_PRO_INTRO', 'STRIPE_PRICE_PRO_STANDARD', 'STRIPE_PORTAL_CONFIGURATION_ID',
  'STRIPE_PRO_BILLING_ENABLED', 'STRIPE_PRO_CHECKOUT_ENABLED', 'STRIPE_PRO_OFFER',
]);
const prefix = /^procom-dev(?:-[a-z0-9][a-z0-9-]*)?$/;
export const adminUid = 'DevProcomAdmin';
export const fixturePrice = 'price_ProcomDevelopmentFixture';

function fileEnv(path) {
  return existsSync(path) ? dotenv.parse(readFileSync(path)) : {};
}

export function assertDevelopmentTarget(env) {
  const project = env.FIREBASE_PROJECT_ID;
  if (env.NODE_ENV !== 'development' || env.PROCOM_DEVELOPMENT !== '1' || !prefix.test(project ?? '')) {
    throw new Error('開発用Firebaseプロジェクトを設定して npm run dev で起動してください。');
  }
  const bucket = `${project}.firebasestorage.app`;
  if (env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== project || env.FIREBASE_STORAGE_BUCKET !== bucket ||
      env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET !== bucket || env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN !== `${project}.firebaseapp.com` ||
      env.GCLOUD_PROJECT !== project || env.GOOGLE_CLOUD_PROJECT !== project || env.GOOGLE_APPLICATION_CREDENTIALS ||
      env.FIREBASE_CONFIG || env.FIREBASE_KEY_JSON ||
      Object.entries(env).some(([name, value]) => name.endsWith('_EMULATOR_HOST') && value)) {
    throw new Error('Firebaseの開発用接続先が一致しません。');
  }
  let credential;
  try { credential = JSON.parse(readFileSync(env.FIREBASE_KEY_PATH, 'utf8')); }
  catch { throw new Error('開発用のサービスアカウント鍵ファイルを読み取れません。'); }
  if (credential.type !== 'service_account' || credential.project_id !== project ||
      !credential.client_email?.endsWith(`@${project}.iam.gserviceaccount.com`) ||
      !credential.private_key?.includes('BEGIN PRIVATE KEY')) {
    throw new Error('開発用プロジェクト専用のサービスアカウント鍵を指定してください。');
  }
  if (env.STRIPE_SECRET_KEY && !/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY)) {
    throw new Error('開発環境で使用できるStripe鍵はテストモード専用です。');
  }
  if (!env.NEXT_PUBLIC_FIREBASE_API_KEY || !env.NEXT_PUBLIC_FIREBASE_APP_ID ||
      !/^\d+$/.test(env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '') ||
      env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID === '615102362600' ||
      !env.NEXT_PUBLIC_FIREBASE_APP_ID.startsWith(`1:${env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID}:web:`)) {
    throw new Error('開発プロジェクトのWebアプリ設定が必要です。');
  }
  return credential;
}

export function developmentEnv() {
  const configuration = resolve('user_data/development.env');
  if (!existsSync(configuration)) throw new Error('user_data/development.env を作成してください。docs/development-environment.md に手順があります。');
  const local = fileEnv(configuration);
  for (const name of Object.keys(local)) {
    if (!supported.has(name)) throw new Error(`開発用設定に未対応の項目があります (${name})。`);
  }
  const env = { ...process.env };
  const inherited = ['.env', '.env.local', '.env.development', '.env.development.local'].map(fileEnv);
  for (const name of Object.keys({ ...Object.assign({}, ...inherited), ...env })) {
    if (reserved.test(name) || inherited.some((values) => Object.hasOwn(values, name))) env[name] = '';
  }
  const project = local.FIREBASE_PROJECT_ID;
  const appleOrigin = local.PROCOM_APPLE_DEV_ORIGIN;
  if (appleOrigin && (!/^https:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(appleOrigin) ||
      new URL(appleOrigin).origin !== appleOrigin)) {
    throw new Error('PROCOM_APPLE_DEV_ORIGIN は開発用の HTTPS オリジンを末尾スラッシュなしで指定してください。');
  }
  const bucket = `${project}.firebasestorage.app`;
  if (!local.FIREBASE_KEY_PATH || !local.NEXT_PUBLIC_FIREBASE_API_KEY || !local.NEXT_PUBLIC_FIREBASE_APP_ID ||
      !/^\d+$/.test(local.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '') ||
      !local.NEXT_PUBLIC_FIREBASE_APP_ID.startsWith(`1:${local.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID}:web:`) ||
      local.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID === '615102362600' || (local.SESSION_PASSWORD?.length ?? 0) < 32) {
    throw new Error('開発用FirebaseのWeb設定、サービスアカウントと32文字以上のセッション鍵が必要です。');
  }
  for (const name of ['NEXT_PUBLIC_FIREBASE_API_KEY', 'YOUTUBE_API_KEY', 'SESSION_PASSWORD',
    'STRIPE_WEBHOOK_SECRET', 'TWITCASTING_CLIENT_ID', 'TWITCASTING_CLIENT_SECRET', 'TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET']) {
    if (local[name] && inherited.some((values) => values[name] === local[name])) {
      throw new Error(`${name} には既存環境と異なる値を使用してください。`);
    }
  }
  const jobSecret = createHmac('sha256', local.SESSION_PASSWORD).update('procom-development-jobs').digest('hex');
  Object.assign(env, local, {
    NODE_ENV: 'development',
    PROCOM_DEVELOPMENT: '1',
    NEXT_PUBLIC_BASE_URL: 'http://localhost:3000',
    NEXT_PUBLIC_GOOGLE_CLIENT_ID: local.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '',
    NEXT_PUBLIC_APPLE_CLIENT_ID: local.NEXT_PUBLIC_APPLE_CLIENT_ID ?? '',
    FIREBASE_KEY_PATH: resolve(local.FIREBASE_KEY_PATH),
    FIREBASE_STORAGE_BUCKET: bucket,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: project,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${project}.firebaseapp.com`,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: bucket,
    GCLOUD_PROJECT: project,
    GOOGLE_CLOUD_PROJECT: project,
    ADMIN_UIDS: adminUid,
    LISTING_DIRECTORY_READY: '1',
    LISTING_SYNC_SECRET: jobSecret,
    PRO_PHOTO_BOARD_MEMBER_ACCESS: '1',
    STRIPE_PRO_CHECKOUT_MODE: 'public',
    STRIPE_PRICE_PRO_LEGACY_IDS: fixturePrice,
    ACCOUNT_DELETION_SEAL_KEY_ID: 'development',
    ACCOUNT_DELETION_SEAL_SECRET: createHmac('sha256', local.SESSION_PASSWORD).update('procom-development-deletion').digest('hex'),
    ACCOUNT_DELETION_RESUME_SECRET: createHmac('sha256', local.SESSION_PASSWORD).update('procom-development-resume').digest('hex'),
    CALENDAR_PRO_YOUTUBE_ENABLED: local.YOUTUBE_API_KEY ? '1' : '0',
    CALENDAR_PRO_YOUTUBE_CLEANUP_ENABLED: '1',
    CALENDAR_PRO_TWITCASTING_ENABLED: '1',
    CALENDAR_PRO_TWITCH_ENABLED: '1',
    CALENDAR_PRO_TWITCH_CLEANUP_ENABLED: '1',
    CALENDAR_PRO_TWITCASTING_REFRESH_SECRET: jobSecret,
  });
  assertDevelopmentTarget(env);
  return env;
}
