import 'server-only';

import { FieldValue, db } from '@/lib/firebase-admin';
import { updateActiveUser } from '@/lib/accountSuspensionGuard';
import { calendarSyncEligible, calendarSyncTarget, withCalendarSyncLease, calendarSyncTransaction, checkCalendarSyncDeadline } from '@/lib/calendarProSync';
import { twitchIsFresh, TWITCH_FRESH_MS, type CalendarTwitchView } from '@/lib/calendarProTwitch';
import { assertCalendarTwitchEnabled, CalendarTwitchError, calendarTwitchEnabled, findTwitchChannel, getTwitchSchedule } from '@/lib/calendarProTwitchApi';
import { mergeTwitchSchedule } from '@/lib/calendarProTwitchSchedule';

export const CALENDAR_TWITCH_FIELD = 'calendarProTwitchId';
const RATE_FIELD = 'calendarProTwitchRegistration';
const CONSENT_FIELD = 'calendarProTwitchConsentAt';
const LINK_LIMIT = 100;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const REFRESH = 6 * HOUR;
const WORKER_PAGE = 5;
const accounts = () => db.collection('calendarProTwitchAccounts');
const control = (name: string) => db.collection('calendarProTwitchControl').doc(name);
const blockEntry = (id: string) => db.collection('calendarProTwitchBlocks').doc(id);
const registry = () => control('registry');

type Link = { uid: string; channelId: string };
type Cache = CalendarTwitchView & { nextRefreshAt: number; expiresAt?: number };
type Snapshot = FirebaseFirestore.DocumentSnapshot;
type Transaction = FirebaseFirestore.Transaction;

const isBlocked = (entry: Snapshot) => entry.get('blocked') === true;
const denied = () => new CalendarTwitchError(403, 'このチャンネルは連携できません。');
const conflict = () => new CalendarTwitchError(409, '先に現在のTwitch連携を解除してください。');
const full = () => new CalendarTwitchError(409, 'Twitch連携の全体上限（100件）に達しました。');
const linksFrom = (entry: Snapshot): Link[] => entry.get('links') ?? [];

function view(cache: Cache, enabled = calendarTwitchEnabled()): CalendarTwitchView {
  const { channelId, login, events } = cache;
  return { channelId, login, events: enabled ? events.filter((event) => twitchIsFresh(event, Date.now())) : [] };
}

export async function readCalendarTwitch(id: unknown, allowUnlink = false): Promise<CalendarTwitchView | null> {
  if ((!calendarTwitchEnabled() && !allowUnlink) || typeof id !== 'string' || !/^\d{1,30}$/.test(id)) return null;
  const [account, block] = await db.getAll(accounts().doc(id), blockEntry(id));
  return account.exists && !isBlocked(block) ? view(account.data() as Cache) : null;
}

async function eligible(owner: Snapshot) {
  if (!await calendarSyncEligible(owner)) throw new CalendarTwitchError(403, 'LIVE CALENDARを追加してください。');
}

// 失敗した外部照会も登録操作枠を消費する。
function reserveRegistration(tx: Transaction, owner: Snapshot) {
  const now = Date.now();
  const attempts = ((owner.get(RATE_FIELD) ?? []) as number[]).filter((at) => at > now - HOUR);
  const retryAt = Math.max((attempts.at(-1) ?? 0) + 30_000, attempts.length >= 5 ? attempts[0] + HOUR : 0);
  if (retryAt > now) throw new CalendarTwitchError(429, '時間をおいてからTwitch連携を操作してください。', retryAt);
  tx.update(owner.ref, RATE_FIELD, [...attempts, now]);
}

export async function connectCalendarTwitch(uid: string, login: string) {
  const admission = await updateActiveUser(uid, async (tx, owner) => {
    assertCalendarTwitchEnabled();
    await eligible(owner);
    if (owner.get(CALENDAR_TWITCH_FIELD)) throw conflict();
    const state = await tx.get(registry());
    const links = linksFrom(state);
    reserveRegistration(tx, owner);
    if (links.length >= LINK_LIMIT) return { full: true } as const;
    return { startedAt: owner.readTime.toMillis() } as const;
  });
  if (admission instanceof Response) return admission;
  if ('full' in admission) throw full();
  const resolved = await findTwitchChannel(login);
  if (!resolved) throw new CalendarTwitchError(404, 'Twitchチャンネルが見つかりません。');
  const channelId = resolved.id;
  const account = accounts().doc(channelId);

  return updateActiveUser(uid, async (tx, owner) => {
    assertCalendarTwitchEnabled();
    await eligible(owner);
    if (owner.get(CALENDAR_TWITCH_FIELD)) throw conflict();
    const [state, block, existing] = await tx.getAll(registry(), blockEntry(channelId), account);
    if (isBlocked(block) || (block.get('lastBlockedAt')?.toMillis() ?? 0) >= admission.startedAt) throw denied();
    const links = linksFrom(state);
    if (links.length >= LINK_LIMIT) throw full();
    const cache: Cache = existing.exists ? existing.data() as Cache : {
      channelId, login: resolved.login, events: [], nextRefreshAt: Date.now(),
    };
    if (!existing.exists) tx.set(account, cache);
    tx.set(registry(), { links: [...links, { uid, channelId }] });
    tx.update(owner.ref, CALENDAR_TWITCH_FIELD, channelId);
    tx.update(owner.ref, CONSENT_FIELD, FieldValue.serverTimestamp());
    return view(cache);
  });
}

async function unlink(tx: Transaction, owner: Snapshot) {
  const id = owner.get(CALENDAR_TWITCH_FIELD) as string | undefined;
  if (!id) return null;
  const ref = accounts().doc(id);
  const state = await tx.get(registry());
  const links = linksFrom(state).filter((link) => link.uid !== owner.id);
  tx.set(registry(), { links });
  if (!links.some((link) => link.channelId === id)) tx.delete(ref);
  tx.update(owner.ref, CALENDAR_TWITCH_FIELD, FieldValue.delete());
  tx.update(owner.ref, CONSENT_FIELD, FieldValue.delete());
  return null;
}

export function disconnectCalendarTwitch(uid: string) {
  return updateActiveUser(uid, unlink);
}

export async function deleteCalendarTwitchData(uid: string) {
  await db.runTransaction(async (tx) => {
    const user = await tx.get(db.collection('users').doc(uid));
    await unlink(tx, user);
  });
}

export async function readCalendarTwitchBlock(id: string) {
  return { blocked: isBlocked(await blockEntry(id).get()), more: false };
}

export async function setCalendarTwitchBlock(id: string, blocked: boolean, actor: string) {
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
      if (owner.get(CALENDAR_TWITCH_FIELD) !== id) continue;
      tx.update(owner.ref, CALENDAR_TWITCH_FIELD, FieldValue.delete());
    tx.update(owner.ref, CONSENT_FIELD, FieldValue.delete());
      removed++;
    }
    tx.set(ref, { blocked: true, lastBlockedAt: FieldValue.serverTimestamp(), blockedBy: actor });
    tx.delete(accounts().doc(id));
    tx.set(registry(), { links: links.filter((link) => link.channelId !== id) });
    return { blocked: true, removed, more: false };
  });
}

function expiry(events: CalendarTwitchView['events']) {
  return events.length ? Math.min(...events.map((event) => event.observedAt + TWITCH_FRESH_MS)) : FieldValue.delete();
}

async function refreshAccount(cache: Cache, immediate: boolean) {
  const now = Date.now();
  const pages = await getTwitchSchedule(cache.channelId, now);
  const events = mergeTwitchSchedule(pages, cache.events, now);
  const dueAt = immediate ? now : cache.nextRefreshAt;
  const periods = Math.floor(Math.max(0, now - dueAt) / REFRESH);
  return { events, login: pages.at(-1)?.login ?? cache.login, expiresAt: expiry(events), nextRefreshAt: dueAt + (periods + 1) * REFRESH };
}

export async function refreshCalendarTwitch(cleanupOnly = !calendarTwitchEnabled(), targetUid?: string) {
  const report = await withCalendarSyncLease(control('lease'), async () => {
    const now = Date.now();
    const expired = targetUid ? [] :
      (await accounts().where('expiresAt', '<=', now).limit(LINK_LIMIT).get()).docs;
    if (expired.length) await calendarSyncTransaction(async (tx) => {
      const snapshots = await tx.getAll(...expired.map((doc) => doc.ref));
      for (const current of snapshots) {
        if (current.exists && Number(current.get("expiresAt")) <= now) {
          const events = (current.data() as Cache).events.filter((event) => twitchIsFresh(event, now));
          tx.update(current.ref, { events, expiresAt: expiry(events) });
        }
      }
    });

    let oldestDueAt: number | null = null;
    let refreshed = 0;
    let failed = 0;
    let more = expired.length === LINK_LIMIT;
    if (!cleanupOnly) {
      const due = targetUid ? await calendarSyncTarget(targetUid, CALENDAR_TWITCH_FIELD, accounts()) :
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
        let update: FirebaseFirestore.UpdateData<Cache> = { nextRefreshAt: now + REFRESH };
        let succeeded = false;
        let retryAt: number | undefined;
        if (eligibleOwners.includes(true)) {
          try {
            const cache = account.data() as Cache;
            update = await refreshAccount(cache, Boolean(targetUid));
            succeeded = true;
          } catch (error) {
            if (error instanceof CalendarTwitchError) retryAt = error.retryAt;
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
