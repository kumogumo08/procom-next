import 'server-only';

import { FieldValue, db } from '@/lib/firebase-admin';
import { updateActiveUser } from '@/lib/accountSuspensionGuard';
import { calendarSyncEligible, calendarSyncTarget, withCalendarSyncLease, calendarSyncTransaction, checkCalendarSyncDeadline } from '@/lib/calendarProSync';
import { calendarYouTubeIsFresh, YOUTUBE_CALENDAR_FRESH_MS, type CalendarYouTubeView } from '@/lib/calendarProYouTube';
import type { CalendarYouTubeChannel } from '@/lib/calendarProYouTubeChannel';
import {
  assertCalendarYouTubeEnabled, CalendarYouTubeError, calendarYouTubeEnabled, calendarYouTubeEvents,
  calendarYouTubeUploads, findCalendarYouTubeChannel, MINUTE,
} from '@/lib/calendarProYouTubeApi';

export const CALENDAR_YOUTUBE_FIELD = 'calendarProYouTubeId';
const RATE_FIELD = 'calendarProYouTubeRegistration';
const LINK_LIMIT = 100;
const MANUAL_LIMIT = 20;
const HOUR = 60 * MINUTE;
const REFRESH = 6 * HOUR;
const WORKER_PAGE = 5;
const AUTO_LIMIT = 50;
const accounts = () => db.collection('calendarProYouTubeAccounts');
const control = (name: string) => db.collection('calendarProYouTubeControl').doc(name);
const blockEntry = (id: string) => db.collection('calendarProYouTubeBlocks').doc(id);
const registry = () => control('registry');

type Link = { uid: string; channelId: string };
type Manual = { videoId: string; uid: string };
type Cache = CalendarYouTubeView & { manual: Manual[]; nextRefreshAt: number };
type Snapshot = FirebaseFirestore.DocumentSnapshot;
type Transaction = FirebaseFirestore.Transaction;

const isBlocked = (entry: Snapshot) => entry.get('blocked') === true;
const denied = () => new CalendarYouTubeError(403, 'このチャンネルは連携できません。');
const conflict = () => new CalendarYouTubeError(409, '先に現在のYouTube連携を解除してください。');
const full = () => new CalendarYouTubeError(409, 'YouTube連携の全体上限（100件）に達しました。');
const linksFrom = (entry: Snapshot): Link[] => entry.get('links') ?? [];

function view(cache: Cache, enabled = calendarYouTubeEnabled()): CalendarYouTubeView {
  const { channelId, checkedAt, events } = cache;
  return enabled && calendarYouTubeIsFresh(checkedAt, Date.now()) ?
    { channelId, checkedAt, events } : { channelId, events: [] };
}

export async function readCalendarYouTube(id: unknown, allowUnlink = false): Promise<CalendarYouTubeView | null> {
  if ((!calendarYouTubeEnabled() && !allowUnlink) || typeof id !== 'string' || !/^UC[\w-]{22}$/.test(id)) return null;
  const [account, block] = await db.getAll(accounts().doc(id), blockEntry(id));
  return account.exists && !isBlocked(block) ? view(account.data() as Cache) : null;
}

async function eligible(owner: Snapshot) {
  if (!await calendarSyncEligible(owner)) throw new CalendarYouTubeError(403, 'LIVE CALENDARを追加してください。');
}

// 接続とURL追加に共通の操作枠を設ける。失敗した外部照会も操作枠を消費する。
function reserveRegistration(tx: Transaction, owner: Snapshot) {
  const now = Date.now();
  const attempts = ((owner.get(RATE_FIELD) ?? []) as number[]).filter((at) => at > now - HOUR);
  const retryAt = Math.max((attempts.at(-1) ?? 0) + 30_000, attempts.length >= 5 ? attempts[0] + HOUR : 0);
  if (retryAt > now) throw new CalendarYouTubeError(429, '時間をおいてからYouTube連携を操作してください。', retryAt);
  tx.update(owner.ref, RATE_FIELD, [...attempts, now]);
  return now;
}

export async function connectCalendarYouTube(uid: string, channel: CalendarYouTubeChannel) {
  const admission = await updateActiveUser(uid, async (tx, owner) => {
    assertCalendarYouTubeEnabled();
    await eligible(owner);
    if (owner.get(CALENDAR_YOUTUBE_FIELD)) throw conflict();
    const state = await tx.get(registry());
    const knownId = 'channelId' in channel ? channel.channelId : undefined;
    const [block, existing] = knownId ? await tx.getAll(blockEntry(knownId), accounts().doc(knownId)) : [];
    if (block && isBlocked(block)) throw denied();
    const links = linksFrom(state);
    reserveRegistration(tx, owner);
    if (links.length >= LINK_LIMIT) return { full: true } as const;
    if (knownId && existing?.exists) {
      tx.set(registry(), { links: [...links, { uid, channelId: knownId }] });
      tx.update(owner.ref, CALENDAR_YOUTUBE_FIELD, knownId);
      return { account: view(existing.data() as Cache) } as const;
    }
    return { startedAt: owner.readTime.toMillis() } as const;
  });
  if (admission instanceof Response) return admission;
  if ('full' in admission) throw full();
  if ('account' in admission) return admission.account;
  const resolved = await findCalendarYouTubeChannel(channel);
  if (!resolved) throw new CalendarYouTubeError(404, 'YouTubeチャンネルが見つかりません。');
  const channelId = resolved.id;
  const account = accounts().doc(channelId);

  return updateActiveUser(uid, async (tx, owner) => {
    assertCalendarYouTubeEnabled();
    await eligible(owner);
    if (owner.get(CALENDAR_YOUTUBE_FIELD)) throw conflict();
    const [state, block, existing] = await tx.getAll(registry(), blockEntry(channelId), account);
    if (isBlocked(block) || (block.get('lastBlockedAt')?.toMillis() ?? 0) >= admission.startedAt) throw denied();
    const links = linksFrom(state);
    if (links.length >= LINK_LIMIT) throw full();
    const cache: Cache = existing.exists ? existing.data() as Cache : {
      channelId, events: [], manual: [], nextRefreshAt: Date.now(),
    };
    if (!existing.exists) tx.set(account, cache);
    tx.set(registry(), { links: [...links, { uid, channelId }] });
    tx.update(owner.ref, CALENDAR_YOUTUBE_FIELD, channelId);
    return view(cache);
  });
}

export async function addCalendarYouTubeVideo(uid: string, videoId: string) {
  const admission = await updateActiveUser(uid, async (tx, owner) => {
    assertCalendarYouTubeEnabled();
    await eligible(owner);
    const id = owner.get(CALENDAR_YOUTUBE_FIELD) as string | undefined;
    if (!id) throw new CalendarYouTubeError(409, '先にYouTubeチャンネルを連携してください。');
    const [account, block] = await tx.getAll(accounts().doc(id), blockEntry(id));
    if (!account.exists || isBlocked(block)) throw denied();
    const attemptAt = reserveRegistration(tx, owner);
    return { id, attemptAt, startedAt: owner.readTime.toMillis() };
  });
  if (admission instanceof Response) return admission;

  const [event] = await calendarYouTubeEvents(admission.id, [videoId], Date.now());
  if (!event) throw new CalendarYouTubeError(400, '連携チャンネルの公開配信予定URLを入力してください。');
  return updateActiveUser(uid, async (tx, owner) => {
    assertCalendarYouTubeEnabled();
    await eligible(owner);
    if (owner.get(CALENDAR_YOUTUBE_FIELD) !== admission.id ||
        (owner.get(RATE_FIELD) as number[] | undefined)?.at(-1) !== admission.attemptAt) throw denied();
    const ref = accounts().doc(admission.id);
    const [account, block] = await tx.getAll(ref, blockEntry(admission.id));
    if (!account.exists || isBlocked(block) || (block.get('lastBlockedAt')?.toMillis() ?? 0) >= admission.startedAt ||
        account.createTime!.toMillis() > admission.startedAt) throw denied();
    const cache = account.data() as Cache;
    const manual = cache.manual;
    if (!manual.some((item) => item.videoId === videoId && item.uid === uid)) {
      if (manual.length >= MANUAL_LIMIT) throw new CalendarYouTubeError(409, '配信URLの追加上限（20件）に達しました。');
      manual.push({ videoId, uid });
    }
    const fresh = calendarYouTubeIsFresh(cache.checkedAt, Date.now());
    const events = fresh ? cache.events.filter((item) => item.id !== videoId) : [];
    const update = { manual, events: [...events, event], checkedAt: fresh ? cache.checkedAt! : Date.now() };
    tx.update(ref, update);
    return view({ ...cache, ...update });
  });
}

async function unlink(tx: Transaction, owner: Snapshot) {
  const id = owner.get(CALENDAR_YOUTUBE_FIELD) as string | undefined;
  if (!id) return null;
  const ref = accounts().doc(id);
  const [state, account] = await tx.getAll(registry(), ref);
  const links = linksFrom(state).filter((link) => link.uid !== owner.id);
  tx.set(registry(), { links });
  if (!links.some((link) => link.channelId === id)) tx.delete(ref);
  else if (account.exists) {
    const cache = account.data() as Cache;
    const manual = cache.manual.filter((item) => item.uid !== owner.id);
    const removed = new Set(cache.manual.filter((item) => item.uid === owner.id &&
      !manual.some((remaining) => remaining.videoId === item.videoId)).map((item) => item.videoId));
    if (cache.manual.length !== manual.length) {
      tx.update(ref, { manual, events: cache.events.filter((item) => !removed.has(item.id)), nextRefreshAt: Date.now() });
    }
  }
  tx.update(owner.ref, CALENDAR_YOUTUBE_FIELD, FieldValue.delete());
  return null;
}

export function disconnectCalendarYouTube(uid: string) {
  return updateActiveUser(uid, unlink);
}

export async function deleteCalendarYouTubeData(uid: string) {
  await db.runTransaction(async (tx) => {
    const user = await tx.get(db.collection('users').doc(uid));
    await unlink(tx, user);
  });
}

export async function readCalendarYouTubeBlock(id: string) {
  return { blocked: isBlocked(await blockEntry(id).get()), more: false };
}

export async function setCalendarYouTubeBlock(id: string, blocked: boolean, actor: string) {
  return db.runTransaction(async (tx) => {
    const ref = blockEntry(id);
    const [block, state] = await tx.getAll(ref, registry());
    if (!blocked) {
      if (isBlocked(block)) tx.update(ref, { blocked: false, lastBlockedAt: FieldValue.serverTimestamp(), unblockedBy: actor });
      return { blocked: false, removed: 0, more: false };
    }

    const links = linksFrom(state);
    const affected = links.filter((link) => link.channelId === id);
    const refs = affected.map(({ uid }) => db.collection('users').doc(uid));
    const owners = refs.length ? await tx.getAll(...refs) : [];
    let removed = 0;
    for (const owner of owners) {
      if (owner.get(CALENDAR_YOUTUBE_FIELD) !== id) continue;
      tx.update(owner.ref, CALENDAR_YOUTUBE_FIELD, FieldValue.delete());
      removed++;
    }
    tx.set(ref, { blocked: true, lastBlockedAt: FieldValue.serverTimestamp(), blockedBy: actor });
    tx.delete(accounts().doc(id));
    tx.set(registry(), { links: links.filter((link) => link.channelId !== id) });
    return { blocked: true, removed, more: false };
  });
}

async function refreshAccount(cache: Cache): Promise<Partial<Cache>> {
  const channel = await findCalendarYouTubeChannel({ channelId: cache.channelId });
  const uploads = channel ? await calendarYouTubeUploads(cache.channelId, channel.uploads) : [];
  const candidates = [...uploads, ...cache.events.map((event) => event.id), ...cache.manual.map((item) => item.videoId)];
  const now = Date.now();
  const events = await calendarYouTubeEvents(cache.channelId, candidates, now);
  const retained = new Set(events.map((event) => event.id));
  const manualIds = new Set(cache.manual.map((item) => item.videoId));
  const automatic = events.filter((event) => !manualIds.has(event.id))
    .sort((a, b) => a.start.localeCompare(b.start)).slice(0, AUTO_LIMIT);
  const periods = Math.floor(Math.max(0, now - cache.nextRefreshAt) / REFRESH);
  return {
    checkedAt: now, events: [...automatic, ...events.filter((event) => manualIds.has(event.id))],
    manual: cache.manual.filter((item) => retained.has(item.videoId)),
    nextRefreshAt: cache.nextRefreshAt + (periods + 1) * REFRESH,
  };
}

export async function refreshCalendarYouTube(cleanupOnly = !calendarYouTubeEnabled(), targetUid?: string) {
  const report = await withCalendarSyncLease(control('lease'), async () => {
    const now = Date.now();
    const expired = targetUid ? [] :
      (await accounts().where('checkedAt', '<=', now - YOUTUBE_CALENDAR_FRESH_MS).limit(WORKER_PAGE).get()).docs;
    if (expired.length) await calendarSyncTransaction(async (tx) => {
      const snapshots = await tx.getAll(...expired.map((doc) => doc.ref));
      for (const current of snapshots) {
        if (current.exists && Number(current.get("checkedAt")) <= now - YOUTUBE_CALENDAR_FRESH_MS) {
          tx.update(current.ref, { checkedAt: FieldValue.delete(), events: [] });
        }
      }
    });

    let oldestDueAt: number | null = null;
    let refreshed = 0;
    let failed = 0;
    let more = expired.length === WORKER_PAGE;
    if (!cleanupOnly) {
      const due = targetUid ? await calendarSyncTarget(targetUid, CALENDAR_YOUTUBE_FIELD, accounts()) :
        (await accounts().where('nextRefreshAt', '<=', now).limit(WORKER_PAGE).get()).docs;
      oldestDueAt = targetUid ? null : due[0]?.get('nextRefreshAt') ?? null;
      const links = linksFrom(await registry().get());
      more ||= due.length === WORKER_PAGE;
      for (const account of due) {
        checkCalendarSyncDeadline();
        const refs = links.filter((link) => link.channelId === account.id).map(({ uid }) => db.collection('users').doc(uid));
        const owners = refs.length ? await db.getAll(...refs) : [];
        const eligibleOwners = await Promise.all(owners.map(calendarSyncEligible));
        if (isBlocked(await blockEntry(account.id).get())) continue;
        let update: Partial<Cache> = { nextRefreshAt: now + REFRESH };
        let succeeded = false;
        let retryAt: number | undefined;
        if (eligibleOwners.includes(true)) {
          try {
            const cache = account.data() as Cache;
            update = await refreshAccount(targetUid ? { ...cache, nextRefreshAt: now } : cache);
            succeeded = true;
          } catch (error) {
            if (error instanceof CalendarYouTubeError) retryAt = error.retryAt;
            update = { nextRefreshAt: retryAt ?? Date.now() + 30 * MINUTE };
            failed++;
          }
        }

        const wrote = await calendarSyncTransaction(async (tx) => {
          const [current, block] = await tx.getAll(account.ref, blockEntry(account.id));
          if (!account.updateTime || !current.updateTime?.isEqual(account.updateTime) || isBlocked(block)) return false;
          tx.update(account.ref, update);
          return true;
        });
        if (wrote && succeeded) refreshed++;
        if (retryAt) return { busy: false, refreshed, failed, purged: expired.length, oldestDueAt, more, retryAt };
      }
    }
    return { busy: false, refreshed, failed, purged: expired.length, oldestDueAt, more };
  }, !targetUid);
  return report ?? { busy: true, refreshed: 0, failed: 0, purged: 0, more: false };
}
