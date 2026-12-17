import 'server-only';

import { createHash } from 'node:crypto';
import { FieldValue, db } from '@/lib/firebase-admin';
import { updateActiveUser } from '@/lib/accountSuspensionGuard';
import { calendarSyncEligible, calendarSyncLocal, calendarSyncTarget, withCalendarSyncLease, calendarSyncTransaction, checkCalendarSyncDeadline, calendarRequestSignal } from '@/lib/calendarProSync';
import {
  TWITCASTING_FRESH_MS, twitcastingIsFresh, twitcastingPageUrl, twitcastingScreenId,
  type CalendarTwitcastingView,
} from '@/lib/calendarProTwitcasting';

export const CALENDAR_TWITCASTING_FIELD = 'calendarProTwitcastingId';
const LIMIT = 100;
const REQUEST_LIMIT = 30;
const REGISTRATION_LIMIT = 5;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const REGISTRATION_COOLDOWN = 30_000;
const REGISTRATION_RATE_FIELD = 'calendarProTwitcastingRegistration';
const REFRESH_MS = 6 * 60 * MINUTE;
const RETRY_MS = 30 * MINUTE;
const WINDOW_DAYS = 30;
const WINDOW_MS = WINDOW_DAYS * 24 * 60 * MINUTE;
const WORKER_PAGE = 10;
const accounts = () => db.collection('calendarProTwitcastingAccounts');
const control = (id: string) => db.collection('calendarProTwitcastingControl').doc(id);
const blockEntry = (id: string) => db.collection('calendarProTwitcastingBlocks').doc(id);
const BLOCK_CLEANUP_PAGE = 100;
type Cache = CalendarTwitcastingView & { nextRefreshAt: number };

export class CalendarTwitcastingError extends Error {
  constructor(readonly status: number, message: string, readonly retryAt?: number) { super(message); }
}

export function calendarTwitcastingEnabled(): boolean {
  return process.env.CALENDAR_PRO_TWITCASTING_ENABLED === '1';
}

export function validTwitcastingUserId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/.test(value);
}

function blocked(entry: FirebaseFirestore.DocumentSnapshot, startedAt?: number): boolean {
  return entry.get('blocked') === true ||
    (startedAt !== undefined && (entry.get('lastBlockedAt')?.toMillis() ?? -1) >= startedAt);
}

function deniedLink() {
  return new CalendarTwitcastingError(403, 'このアカウントのツイキャス連携はできません。');
}

function view(cache: Cache, now: number): CalendarTwitcastingView {
  const { screenId, checkedAt, events } = cache;
  return twitcastingIsFresh(checkedAt, now) ? { screenId, checkedAt, events } : { screenId, events: [] };
}

export async function readCalendarTwitcasting(id: unknown, now = Date.now(), allowUnlink = false): Promise<CalendarTwitcastingView | null> {
  const enabled = calendarTwitcastingEnabled();
  if ((!enabled && !allowUnlink) || !validTwitcastingUserId(id)) return null;
  const [account, restriction] = await db.getAll(accounts().doc(id), blockEntry(id));
  if (blocked(restriction)) return null;
  const state = account.data() as Cache | undefined;
  return state ? enabled ? view(state, now) : { screenId: state.screenId, events: [] } : null;
}

async function reserveRequest(registration: boolean, accountId?: string) {
  const ref = control('budget');
  await calendarSyncTransaction(async (tx) => {
    const current = await tx.get(ref);
    if (accountId && blocked(await tx.get(blockEntry(accountId)))) throw deniedLink();
    const now = Date.now();
    const blockedUntil = Number(current.get('blockedUntil') ?? 0);
    const timestamps = ((current.get('timestamps') ?? []) as number[]).filter((at) => at > now - MINUTE);
    const registrations = ((current.get('registrations') ?? []) as number[]).filter((at) => at > now - MINUTE);
    const retryAt = Math.max(blockedUntil, timestamps.length >= REQUEST_LIMIT ? timestamps[0] + MINUTE : 0,
      registration && registrations.length >= REGISTRATION_LIMIT ? registrations[0] + MINUTE : 0);
    if (retryAt > now) throw new CalendarTwitcastingError(429, 'ツイキャスへの取得上限に達しました。', retryAt);
    tx.set(ref, { timestamps: [...timestamps, now], registrations: registration ? [...registrations, now] : registrations }, { merge: true });
  });
}

async function recordCooldown(until: number) {
  const ref = control('budget');
  await calendarSyncTransaction(async (tx) => {
    const current = await tx.get(ref);
    if (Number(current.get('blockedUntil') ?? 0) < until) {
      tx.set(ref, { blockedUntil: until }, { merge: true });
    }
  });
}

function rateLimitReset(headers: Headers, now: number): number {
  const retry = headers.get('retry-after');
  const retryAt = retry && /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry ?? '');
  const resetAt = Number(headers.get('x-ratelimit-reset')) * 1000;
  const future = [retryAt, resetAt].filter((time) => Number.isFinite(time) && time > now);
  return future.length ? Math.max(...future) : now + MINUTE;
}

async function requestTwitcasting(path: string, registration = false, accountId?: string) {
  if (!calendarTwitcastingEnabled()) throw new CalendarTwitcastingError(404, 'ツイキャス連携は停止中です。');
  const fixture = process.env.CALENDAR_PRO_TWITCASTING_FIXTURE_PORT;
  const client = process.env.TWITCASTING_CLIENT_ID?.trim();
  const secret = process.env.TWITCASTING_CLIENT_SECRET?.trim();
  if ((fixture && (!calendarSyncLocal() || !/^\d{2,5}$/.test(fixture) || Number(fixture) > 65535)) || (!fixture && (!client || !secret))) {
    throw new CalendarTwitcastingError(503, 'ツイキャスの認証設定がありません。');
  }
  await reserveRequest(registration, accountId);
  const origin = fixture ? `http://127.0.0.1:${fixture}` : 'https://apiv2.twitcasting.tv';
  const response = await fetch(`${origin}${path}`, {
    headers: {
      Accept: 'application/json', 'X-Api-Version': '2.0',
      ...(fixture ? {} : { Authorization: `Basic ${Buffer.from(`${client}:${secret}`).toString('base64')}` }),
    },
    cache: 'no-store', redirect: 'error', signal: calendarRequestSignal(5000),
  });
  const data = await response.json().catch(() => null);
  const limited = response.status === 429 || (response.status === 403 && data?.error?.code === 2000);
  const retryAt = rateLimitReset(response.headers, Date.now());
  if (limited || response.headers.get('x-ratelimit-remaining') === '0') await recordCooldown(retryAt);
  if (limited) throw new CalendarTwitcastingError(429, 'ツイキャスの取得上限に達しました。', retryAt);
  if (response.status === 404) throw new CalendarTwitcastingError(404, 'ツイキャスのアカウントが見つかりません。');
  if (!response.ok || !data) throw new CalendarTwitcastingError(503, 'ツイキャスの情報を取得できませんでした。');
  return data;
}

function userPath(id: string): string {
  return `/users/${encodeURIComponent(id).replace('%3A', ':')}`;
}

export async function connectCalendarTwitcasting(uid: string, screenId: string) {
  const conflict = () => new CalendarTwitcastingError(409, '先に現在のツイキャス連携を解除してください。');
  const full = () => new CalendarTwitcastingError(409, 'ツイキャス連携の全体上限（100アカウント）に達しました。');
  const registry = control('registry');
  const admitted = await updateActiveUser(uid, async (tx, owner) => {
    if (!await calendarSyncEligible(owner)) throw new CalendarTwitcastingError(403, 'LIVE CALENDARを追加してください。');
    if (owner.get(CALENDAR_TWITCASTING_FIELD)) throw conflict();
    const now = Date.now();
    const attempts = ((owner.get(REGISTRATION_RATE_FIELD) ?? []) as number[]).filter((at) => at > now - HOUR);
    const retryAt = Math.max((attempts.at(-1) ?? 0) + REGISTRATION_COOLDOWN,
      attempts.length >= REGISTRATION_LIMIT ? attempts[0] + HOUR : 0);
    if (retryAt > now) throw new CalendarTwitcastingError(429, 'ツイキャスの連携操作は時間をおいてお試しください。', retryAt);
    const [slots, matches] = await Promise.all([
      tx.get(registry), tx.get(accounts().where('screenId', '==', screenId).limit(2)),
    ]);
    const ids = (slots.get('ids') ?? []) as string[];
    const cached = matches.size === 1 && ids.includes(matches.docs[0].id) ? matches.docs[0] : undefined;
    if (cached && blocked(await tx.get(blockEntry(cached.id)))) throw deniedLink();
    tx.update(owner.ref, REGISTRATION_RATE_FIELD, [...attempts, now]);
    if (cached) {
      tx.set(registry, { ids });
      tx.update(owner.ref, CALENDAR_TWITCASTING_FIELD, cached.id);
      return { account: view(cached.data() as Cache, now) };
    }
    return { full: ids.length >= LIMIT, startedAt: owner.readTime.toMillis() };
  });
  if (admitted instanceof Response) return admitted;
  if (admitted.account) return admitted.account;
  if (admitted.full) throw full();
  const { user } = await requestTwitcasting(userPath(screenId), true);
  if (!validTwitcastingUserId(user?.id) || !twitcastingScreenId(user?.screen_id)) {
    throw new CalendarTwitcastingError(503, 'ツイキャスのユーザー情報を確認できません。');
  }
  const account = accounts().doc(user.id);
  return updateActiveUser(uid, async (tx, owner) => {
    if (!await calendarSyncEligible(owner)) throw new CalendarTwitcastingError(403, 'LIVE CALENDARを追加してください。');
    if (owner.get(CALENDAR_TWITCASTING_FIELD)) throw conflict();
    const [entry, slots, restriction] = await tx.getAll(account, registry, blockEntry(account.id));
    if (blocked(restriction, admitted.startedAt)) throw deniedLink();
    const ids = (slots.get('ids') ?? []) as string[];
    if (!ids.includes(account.id) && ids.length >= LIMIT) {
      throw full();
    }
    const offset = createHash('sha256').update(account.id).digest().readUInt32BE(0) % (10 * MINUTE);
    const cache: Cache = entry.exists ? entry.data() as Cache : {
      screenId: user.screen_id, events: [], nextRefreshAt: Date.now() + offset,
    };
    if (!entry.exists) tx.set(account, cache);
    // 同じアカウントの登録と、最後の登録解除を直列化する。
    tx.set(registry, { ids: [...new Set([...ids, account.id])] });
    tx.update(owner.ref, CALENDAR_TWITCASTING_FIELD, account.id);
    return view(cache, Date.now());
  });
}

function subscribers(id: string) {
  return db.collection('users').where(CALENDAR_TWITCASTING_FIELD, '==', id);
}

export async function readCalendarTwitcastingBlock(id: string) {
  const entry = await blockEntry(id).get();
  return { blocked: blocked(entry), more: entry.get('purging') === true };
}

export async function setCalendarTwitcastingBlock(id: string, shouldBlock: boolean, actor: string) {
  const ref = blockEntry(id);
  const registry = control('registry');
  await db.runTransaction(async (tx) => {
    const entry = await tx.get(ref);
    if (!shouldBlock) {
      if (!blocked(entry)) return;
      if (entry.get('purging') === true) {
        throw new CalendarTwitcastingError(409, '連携データの削除を完了してから禁止を解除してください。');
      }
      // 禁止中に開始されたID解決を、解除後に保存させない。
      tx.update(ref, { blocked: false, lastBlockedAt: FieldValue.serverTimestamp(), unblockedBy: actor });
      return;
    }
    const slots = await tx.get(registry);
    const ids = (slots.get('ids') ?? []) as string[];
    tx.set(ref, { blocked: true, purging: true, lastBlockedAt: FieldValue.serverTimestamp(), blockedBy: actor });
    tx.delete(accounts().doc(id));
    if (ids.includes(id)) tx.update(registry, { ids: ids.filter((value) => value !== id) });
  });
  if (!shouldBlock) return { blocked: false, removed: 0, more: false };

  return db.runTransaction(async (tx) => {
    const entry = await tx.get(ref);
    if (!blocked(entry)) return { blocked: false, removed: 0, more: false };
    const users = await tx.get(subscribers(id).limit(BLOCK_CLEANUP_PAGE + 1));
    const page = users.docs.slice(0, BLOCK_CLEANUP_PAGE);
    for (const user of page) tx.update(user.ref, CALENDAR_TWITCASTING_FIELD, FieldValue.delete());
    const more = users.size > BLOCK_CLEANUP_PAGE;
    tx.update(ref, { purging: more });
    return { blocked: true, removed: page.length, more };
  });
}

async function releaseAccount(tx: FirebaseFirestore.Transaction, id: string, excluding?: string) {
  const registry = control('registry');
  const [state, users] = await Promise.all([tx.get(registry), tx.get(subscribers(id).limit(2))]);
  const ids = (state.get('ids') ?? []) as string[];
  if (!users.docs.some((user) => user.id !== excluding)) {
    tx.delete(accounts().doc(id));
    tx.set(registry, { ids: ids.filter((item) => item !== id) });
  } else if (excluding) {
    tx.set(registry, { ids });
  }
}

export function disconnectCalendarTwitcasting(uid: string) {
  return updateActiveUser(uid, async (tx, owner) => {
    const id = owner.get(CALENDAR_TWITCASTING_FIELD);
    if (!validTwitcastingUserId(id)) return null;
    await releaseAccount(tx, id, uid);
    tx.update(owner.ref, CALENDAR_TWITCASTING_FIELD, FieldValue.delete());
    return null;
  });
}

export async function deleteCalendarTwitcastingData(uid: string) {
  await db.runTransaction(async (tx) => {
    const user = await tx.get(db.collection('users').doc(uid));
    const id = user.get(CALENDAR_TWITCASTING_FIELD);
    if (!validTwitcastingUserId(id)) return;
    await releaseAccount(tx, id, uid);
    tx.update(user.ref, CALENDAR_TWITCASTING_FIELD, FieldValue.delete());
  });
}

async function fetchSchedules(id: string, screenId: string, dueAt: number): Promise<Cache> {
  const response = await requestTwitcasting(`${userPath(id)}/upcoming_live_schedules?in_days=${WINDOW_DAYS}`, false, id);
  if (!Array.isArray(response.live_schedules)) throw new Error('Invalid schedules response');
  const checkedAt = Date.now();
  const unique = new Map<string, CalendarTwitcastingView['events'][number]>();
  for (const item of response.live_schedules) {
    if (!item || item.user_id !== id || typeof item.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(item.id) ||
        typeof item.title !== 'string' || !item.title.trim() || !Number.isSafeInteger(item.start_at) ||
        !twitcastingScreenId(item.user_screen_id)) throw new Error('Invalid schedule');
    const start = item.start_at * 1000;
    screenId = item.user_screen_id;
    if (start < checkedAt || start > checkedAt + WINDOW_MS) continue;
    unique.set(item.id, {
      id: item.id, source: 'twitcasting', title: item.title, start: new Date(start).toISOString(),
      allDay: false, category: 'live', description: '', url: twitcastingPageUrl(screenId),
    });
  }
  // 実行待ちやページ処理の時間が、毎回6時間の更新間隔に加算されないようにする。
  const periods = Math.floor(Math.max(0, checkedAt - dueAt) / REFRESH_MS);
  return { screenId, checkedAt, events: [...unique.values()], nextRefreshAt: dueAt + (periods + 1) * REFRESH_MS };
}

export async function refreshCalendarTwitcasting(cleanupOnly = !calendarTwitcastingEnabled(), targetUid?: string) {
  const report = await withCalendarSyncLease(control('lease'), async () => {
    const now = Date.now();
    const expired = targetUid ? [] :
      (await accounts().where('checkedAt', '<=', now - TWITCASTING_FRESH_MS).limit(WORKER_PAGE).get()).docs;
    if (expired.length) await calendarSyncTransaction(async (tx) => {
      const snapshots = await tx.getAll(...expired.map((doc) => doc.ref));
      for (const current of snapshots) {
        if (current.exists && Number(current.get("checkedAt")) <= now - TWITCASTING_FRESH_MS) {
          tx.update(current.ref, { checkedAt: FieldValue.delete(), events: [] });
        }
      }
    });
    const due = targetUid ? await calendarSyncTarget(targetUid, CALENDAR_TWITCASTING_FIELD, accounts()) :
      (await accounts().where('nextRefreshAt', '<=', now).limit(WORKER_PAGE).get()).docs;
    const oldestDueAt = targetUid ? null : due[0]?.get('nextRefreshAt') ?? null;
    let refreshed = 0;
    let failed = 0;
    let retryAt: number | undefined;
    for (const account of due) {
      checkCalendarSyncDeadline();
      if (blocked(await blockEntry(account.id).get())) continue;
      const users = await subscribers(account.id).get();
      if (users.empty) {
        await calendarSyncTransaction((tx) => releaseAccount(tx, account.id));
        continue;
      }
      let update: Partial<Cache> = { nextRefreshAt: now + REFRESH_MS };
      let fetched = false;
      const eligibility = await Promise.all(users.docs.map(calendarSyncEligible));
      if (!cleanupOnly && eligibility.includes(true)) {
        try {
          update = await fetchSchedules(account.id, account.get('screenId'), targetUid ? now : account.get('nextRefreshAt'));
          fetched = true;
        } catch (error) {
          if (error instanceof CalendarTwitcastingError && error.retryAt) retryAt = error.retryAt;
          update = { nextRefreshAt: retryAt ?? Date.now() + RETRY_MS };
          failed++;
        }
      }
      const saved = await calendarSyncTransaction(async (tx) => {
        const [current, restriction] = await tx.getAll(account.ref, blockEntry(account.id));
        if (blocked(restriction) || !account.updateTime || !current.updateTime?.isEqual(account.updateTime)) return false;
        tx.update(account.ref, update);
        return true;
      });
      if (saved && fetched) refreshed++;
      if (retryAt) break;
    }
    return { busy: false, refreshed, failed, purged: expired.length, oldestDueAt,
      more: expired.length === WORKER_PAGE || (!retryAt && due.length === WORKER_PAGE), ...(retryAt ? { retryAt } : {}) };
  }, !targetUid);
  return report ?? { busy: true, refreshed: 0, failed: 0, purged: 0, more: false };
}
