import { createHash, randomUUID } from 'crypto';
import type { NextRequest } from 'next/server';
import { admin, db } from '@/lib/firebase';
import { AccountSuspendedError, readUserSuspended } from '@/lib/accountSuspension';
import { AuthRejectedError, confirmActiveUid } from '@/lib/activeSession';
import { isProfilePublicWithOnboarding } from '@/lib/onboarding';
import { readSessionIdentity } from '@/lib/session';
import { clientKey } from '@/lib/rateLimit';
import { isRateLimitBlocked, rateLimitBucket, readRateLimit, rememberRateLimitBlock, writeRateLimit } from '@/lib/rateLimitStore';

export const MAX_OSHI_PER_DAY = 5;
export const OSHI_DAILY_COLLECTION = 'oshiDaily';
export const SUPPORT_LINKS_COLLECTION = 'supportLinks';
export const SUPPORT_EVENTS_COLLECTION = 'supportEvents';
export const SUPPORT_EVENT_TYPE = 'oshi';
/** 個別イベントの保持目安。累計は supportLinks に残す。TTL の有効化は運用側。 */
export const SUPPORT_EVENT_RETENTION_MS = 400 * 24 * 60 * 60 * 1000;
export const VISITOR_COOKIE_NAME = 'procom_visitor';
const ANONYMOUS_IP_DAILY_LIMIT = 120;
const DAY_MS = 86_400_000;
const JST_OFFSET_MS = 9 * 3_600_000;

const VISITOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 400;
const UID_PATTERN = /^[A-Za-z0-9]{1,128}$/;
const VISITOR_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type OshiActor = {
  actorKey: string;
  /** セッションで確認できた UID だけ。リクエスト本文からは入れない。 */
  uid: string | null;
  /** 新規発行したときだけ返す。既存Cookieはそのまま使う。 */
  issueVisitorId: string | null;
  sourceKey?: string;
};

export type OshiCommitResult =
  | { ok: true; todayCount: number; totalCount: number }
  | { ok: false; reason: 'daily_limit'; todayCount: number }
  | { ok: false; reason: 'ip_limit' }
  | { ok: false; reason: 'unavailable' }
  | { ok: false; reason: 'self' };

export type SupportRecordPlan = 'record' | 'anonymous' | 'self';

function canReceiveOshi(snap: admin.firestore.DocumentSnapshot): boolean {
  if (!snap.exists) return false;
  if (snap.get('deletionPending') === true) return false;
  if (readUserSuspended(snap.data())) return false;
  return isProfilePublicWithOnboarding(snap.get('profile'));
}

export function isSafeProfileUid(uid: string): boolean {
  return UID_PATTERN.test(uid);
}

/** ログイン済みかつ本人以外だけ個人履歴を書く。UID はセッション由来だけを渡す。 */
export function supportRecordPlan(actorUid: string | null, targetUid: string): SupportRecordPlan {
  if (actorUid && actorUid === targetUid) return 'self';
  if (!actorUid || !isSafeProfileUid(actorUid) || !isSafeProfileUid(targetUid)) return 'anonymous';
  return 'record';
}

export function supportLinkDocId(fanUid: string, creatorUid: string): string {
  if (!isSafeProfileUid(fanUid) || !isSafeProfileUid(creatorUid) || fanUid === creatorUid) {
    throw new Error('応援の組み合わせを確認できません');
  }
  return `${fanUid}_${creatorUid}`;
}

export function nextSupportCount(current: unknown): number {
  return readNonNegative(current) + 1;
}

export function supportEventExpiresAt(now = new Date()): Date {
  return new Date(now.getTime() + SUPPORT_EVENT_RETENTION_MS);
}

export function getTokyoDateString(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (!year || !month || !day) {
    throw new Error('Asia/Tokyo の日付を取得できません');
  }
  const date = `${year}-${month}-${day}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Asia/Tokyo の日付を取得できません');
  }
  return date;
}

/** その日本時間の日付が終わったあと、TTL で消せるように余裕を持たせる。 */
export function getOshiDailyExpiresAt(date: string): Date {
  const start = new Date(`${date}T00:00:00+09:00`);
  return new Date(start.getTime() + 8 * 24 * 60 * 60 * 1000);
}

export function visitorCookieOptions() {
  return {
    name: VISITOR_COOKIE_NAME,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: VISITOR_COOKIE_MAX_AGE,
  };
}

function dailyDocId(date: string, actorKey: string): string {
  const hash = createHash('sha256').update(actorKey).digest('hex');
  return `${date}_${hash}`;
}

function readNonNegative(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

function readTargets(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const targets: Record<string, number> = {};
  for (const [key, count] of Object.entries(value as Record<string, unknown>)) {
    if (!isSafeProfileUid(key)) continue;
    const next = readNonNegative(count);
    if (next > 0) targets[key] = next;
  }
  return targets;
}

/**
 * ログイン中は既存セッション UID を優先する。
 * 未ログイン時だけ httpOnly の匿名 ID を使う。ID 自体はドキュメントへ保存しない。
 */
export async function resolveOshiActor(req: NextRequest): Promise<OshiActor> {
  const session = await readSessionIdentity(req);
  if (session) {
    const sessionUid = await confirmActiveUid(session.uid, session.authTime, req.method === 'POST');
    if (!sessionUid || !isSafeProfileUid(sessionUid)) throw new AuthRejectedError();
    const actorSnap = await db.collection('users').doc(sessionUid).get();
    if (readUserSuspended(actorSnap.data())) throw new AccountSuspendedError();
    return { actorKey: `user:${sessionUid}`, uid: sessionUid, issueVisitorId: null };
  }

  const current = req.cookies.get(VISITOR_COOKIE_NAME)?.value ?? '';
  const sourceKey = clientKey(req.headers);
  if (VISITOR_ID_PATTERN.test(current)) {
    return { actorKey: `visitor:${current}`, uid: null, issueVisitorId: null, sourceKey };
  }

  const visitorId = randomUUID();
  return { actorKey: `visitor:${visitorId}`, uid: null, issueVisitorId: visitorId, sourceKey };
}

export async function readPublicOshiTotal(targetUid: string): Promise<number | null> {
  const user = await db.collection('users').doc(targetUid).get();
  return canReceiveOshi(user) ? readNonNegative(user.get('oshiCount')) : null;
}

export async function readOshiTodayCount(actorKey: string, now = new Date()): Promise<number> {
  const date = getTokyoDateString(now);
  const daily = await db.collection(OSHI_DAILY_COLLECTION).doc(dailyDocId(date, actorKey)).get();
  return readNonNegative(daily.get('totalCount'));
}

export async function commitOshi(
  targetUid: string,
  actor: OshiActor,
  now = new Date()
): Promise<OshiCommitResult> {
  const plan = supportRecordPlan(actor.uid, targetUid);
  if (plan === 'self') return { ok: false, reason: 'self' };

  const date = getTokyoDateString(now);
  const dailyRef = db.collection(OSHI_DAILY_COLLECTION).doc(dailyDocId(date, actor.actorKey));
  const userRef = db.collection('users').doc(targetUid);
  const expiresAt = admin.firestore.Timestamp.fromDate(getOshiDailyExpiresAt(date));
  const ipBucket = actor.uid ? null : rateLimitBucket(`oshi:${actor.sourceKey ?? 'unknown'}`, DAY_MS, now.getTime(), JST_OFFSET_MS);
  if (ipBucket && isRateLimitBlocked(ipBucket)) return { ok: false, reason: 'ip_limit' };
  const linkRef =
    plan === 'record' && actor.uid
      ? db.collection(SUPPORT_LINKS_COLLECTION).doc(supportLinkDocId(actor.uid, targetUid))
      : null;

  try {
    const result = await db.runTransaction(async (tx) => {
      const ipRate = ipBucket ? await readRateLimit(tx, ipBucket, ANONYMOUS_IP_DAILY_LIMIT) : null;
      if (ipRate && !ipRate.ok) return { ok: false as const, reason: 'ip_limit' as const };
      const userSnap = await tx.get(userRef);
      if (!canReceiveOshi(userSnap)) {
        return { ok: false as const, reason: 'unavailable' as const };
      }

      const dailySnap = await tx.get(dailyRef);
      const todayCount = readNonNegative(dailySnap.exists ? dailySnap.data()?.totalCount : 0);
      if (todayCount >= MAX_OSHI_PER_DAY) {
        return { ok: false as const, reason: 'daily_limit' as const, todayCount };
      }

      const linkSnap = linkRef ? await tx.get(linkRef) : null;
      const targets = readTargets(dailySnap.exists ? dailySnap.data()?.targets : {});
      targets[targetUid] = (targets[targetUid] ?? 0) + 1;
      const nextToday = todayCount + 1;
      const prevTotal = readNonNegative(userSnap.get('oshiCount'));
      const nextTotal = prevTotal + 1;

      tx.set(
        dailyRef,
        {
          date,
          totalCount: nextToday,
          targets,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          expiresAt,
        },
        { merge: true }
      );
      tx.update(userRef, { oshiCount: nextTotal });
      if (ipBucket && ipRate) writeRateLimit(tx, ipBucket, ipRate.count);
      if (linkRef && linkSnap && actor.uid) {
        const linkWrite: Record<string, unknown> = {
          fanUid: actor.uid,
          creatorUid: targetUid,
          count: nextSupportCount(linkSnap.exists ? linkSnap.get('count') : 0),
          lastAt: admin.firestore.FieldValue.serverTimestamp(),
        };
        if (!linkSnap.exists || linkSnap.get('firstAt') == null) {
          linkWrite.firstAt = admin.firestore.FieldValue.serverTimestamp();
        }
        tx.set(linkRef, linkWrite, { merge: true });
        tx.set(db.collection(SUPPORT_EVENTS_COLLECTION).doc(), {
          fanUid: actor.uid,
          creatorUid: targetUid,
          type: SUPPORT_EVENT_TYPE,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          expiresAt: admin.firestore.Timestamp.fromDate(supportEventExpiresAt(now)),
        });
      }

      return { ok: true as const, todayCount: nextToday, totalCount: nextTotal };
    });
    if (ipBucket && !result.ok && result.reason === 'ip_limit') rememberRateLimitBlock(ipBucket);
    return result;
  } catch (error: unknown) {
    const code = (error as { code?: unknown }).code;
    if (code === 5 || code === 'not-found') {
      return { ok: false, reason: 'unavailable' };
    }
    throw error;
  }
}

const SUPPORT_DELETE_PAGE = 400;
const SUPPORT_DELETE_MAX_PAGES = 20;

async function deleteSupportQuery(collectionName: string, field: 'fanUid' | 'creatorUid', uid: string): Promise<void> {
  for (let page = 0; page < SUPPORT_DELETE_MAX_PAGES; page += 1) {
    const snap = await db.collection(collectionName).where(field, '==', uid).limit(SUPPORT_DELETE_PAGE).get();
    if (snap.empty) return;
    const batch = db.batch();
    let deletes = 0;
    for (const doc of snap.docs) {
      if (doc.get(field) !== uid) continue;
      batch.delete(doc.ref);
      deletes += 1;
    }
    if (deletes === 0) return;
    await batch.commit();
    if (snap.size < SUPPORT_DELETE_PAGE) return;
  }
  throw new Error('応援履歴が残っています');
}

/** 退会者の応援リンクとイベント。相手の users.oshiCount は変えない。 */
export async function deleteSupportHistory(uid: string): Promise<void> {
  if (!isSafeProfileUid(uid)) return;
  for (const collectionName of [SUPPORT_LINKS_COLLECTION, SUPPORT_EVENTS_COLLECTION]) {
    await deleteSupportQuery(collectionName, 'fanUid', uid);
    await deleteSupportQuery(collectionName, 'creatorUid', uid);
  }
}
