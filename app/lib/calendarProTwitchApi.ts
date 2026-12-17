import 'server-only';
import { calendarRequestSignal, calendarSyncTransaction } from '@/lib/calendarProSync';

import { db } from '@/lib/firebase-admin';
import { parseTwitchSchedule } from '@/lib/calendarProTwitchSchedule';

export class CalendarTwitchError extends Error {
  constructor(readonly status: number, message: string, readonly retryAt?: number) { super(message); }
}

const MINUTE = 60_000;
const budget = () => db.collection('calendarProTwitchControl').doc('budget');
const failure = () => new CalendarTwitchError(503, 'Twitchの情報を取得できませんでした。');
const limited = (until: number) => new CalendarTwitchError(429, 'Twitchの取得上限に達しました。', until);

function development() {
  return process.env.NODE_ENV === 'development' && process.env.PROCOM_DEVELOPMENT === '1' &&
    /^procom-dev(?:-[a-z0-9][a-z0-9-]*)?$/.test(process.env.FIREBASE_PROJECT_ID ?? '') &&
    process.env.FIREBASE_PROJECT_ID === process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
}

const fixture = () => development() && process.env.TWITCH_FIXTURE === '1';
export function calendarTwitchEnabled() {
  return process.env.CALENDAR_PRO_TWITCH_ENABLED === '1' &&
    (development() || (process.env.NODE_ENV === 'production' && process.env.CALENDAR_PRO_TWITCH_PUBLICATION_APPROVED === '1'));
}

export function calendarTwitchCanFetch() {
  return calendarTwitchEnabled() && (fixture() ||
    Boolean(process.env.TWITCH_CLIENT_ID?.trim() && process.env.TWITCH_CLIENT_SECRET?.trim()));
}

export function assertCalendarTwitchEnabled() {
  if (!calendarTwitchEnabled()) throw new CalendarTwitchError(404, 'Twitch連携は停止中です。');
}

async function reserve(registration: boolean) {
  await calendarSyncTransaction(async (tx) => {
    const snapshot = await tx.get(budget());
    const now = Date.now();
    const timestamps = ((snapshot.get('timestamps') ?? []) as number[]).filter((at) => at > now - MINUTE);
    const registrations = ((snapshot.get('registrations') ?? []) as number[]).filter((at) => at > now - MINUTE);
    const until = Math.max(Number(snapshot.get('blockedUntil') ?? 0), timestamps.length >= 30 ? timestamps[0] + MINUTE : 0,
      registration && registrations.length >= 5 ? registrations[0] + MINUTE : 0);
    if (until > now) throw limited(until);
    tx.set(budget(), { timestamps: [...timestamps, now], registrations: registration ? [...registrations, now] : registrations },
      { merge: true });
  });
}

async function observeLimit(response: Response) {
  const remaining = response.headers.get('Ratelimit-Remaining');
  if (response.status !== 429 && remaining !== '0') return;
  const now = Date.now();
  const reset = Number(response.headers.get('Ratelimit-Reset')) * 1000;
  const until = reset > now ? reset : now + MINUTE;
  await calendarSyncTransaction(async (tx) => {
    if (Number((await tx.get(budget())).get('blockedUntil') ?? 0) < until) {
      tx.set(budget(), { blockedUntil: until }, { merge: true });
    }
  });
  if (response.status === 429) throw limited(until);
}

type Token = { value: string; expiresAt: number; clientId: string };
let token: Token | undefined;
let pending: Promise<Token> | undefined;

async function getToken(clientId: string, secret: string) {
  if (token?.clientId === clientId && token.expiresAt > Date.now() + MINUTE) return token;
  if (!pending) {
    pending = (async () => {
      const response = await fetch('https://id.twitch.tv/oauth2/token', {
        method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000),
        body: new URLSearchParams({ client_id: clientId, client_secret: secret, grant_type: 'client_credentials' }),
      }).catch(() => { throw failure(); });
      await observeLimit(response);
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.access_token !== 'string' || !data.access_token ||
          !Number.isFinite(data.expires_in) || data.expires_in <= 0) throw failure();
      token = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000, clientId };
      return token;
    })().finally(() => { pending = undefined; });
  }
  return pending;
}

function mock(endpoint: 'users' | 'schedule', params: URLSearchParams) {
  const id = '9999999001';
  const login = 'procom_demo';
  if (endpoint === 'users') return { data: params.get('login') === login ? [{ id, login }] : [] };
  if (params.get('broadcaster_id') !== id) return null;
  const next = Date.now() + 60 * MINUTE;
  return {
    data: { broadcaster_id: id, broadcaster_login: login, vacation: null, segments: [{
      id: 'procom-demo-segment', title: 'Twitch開発用の模擬配信予定',
      start_time: new Date(next).toISOString(), end_time: new Date(next + 60 * MINUTE).toISOString(),
      canceled_until: null, is_recurring: false,
    }] }, pagination: {},
  };
}

async function request(endpoint: 'users' | 'schedule', params: URLSearchParams) {
  assertCalendarTwitchEnabled();
  if (fixture()) {
    await reserve(endpoint === 'users');
    return mock(endpoint, params);
  }
  const clientId = process.env.TWITCH_CLIENT_ID?.trim();
  const secret = process.env.TWITCH_CLIENT_SECRET?.trim();
  if (!clientId || !secret) throw new CalendarTwitchError(503, 'Twitchの開発用API認証情報がありません。');
  for (let attempt = 0; attempt < 2; attempt++) {
    await reserve(endpoint === 'users');
    const current = await getToken(clientId, secret);
    const response = await fetch(`https://api.twitch.tv/helix/${endpoint}?${params}`, {
      headers: { 'Client-Id': clientId, Authorization: `Bearer ${current.value}` },
      redirect: 'error', cache: 'no-store', signal: calendarRequestSignal(5000),
    }).catch(() => { throw failure(); });
    await observeLimit(response);
    if (response.status === 401 && attempt === 0) {
      if (token === current) token = undefined;
      continue;
    }
    if (endpoint === 'schedule' && response.status === 404) return null;
    if (!response.ok) throw failure();
    return response.json().catch(() => { throw failure(); });
  }
  throw failure();
}

export async function findTwitchChannel(login: string): Promise<{ id: string; login: string } | null> {
  const result = await request('users', new URLSearchParams({ login }));
  if (!Array.isArray(result?.data)) throw failure();
  if (!result.data.length) return null;
  const [item] = result.data;
  if (typeof item?.id !== 'string' || !/^\d{1,30}$/.test(item.id) || item.login !== login) throw failure();
  return { id: item.id, login: item.login };
}

export async function getTwitchSchedule(id: string, now: number) {
  const params = new URLSearchParams({ broadcaster_id: id, first: '25', start_time: new Date(now).toISOString() });
  const pages: ReturnType<typeof parseTwitchSchedule>[] = [];
  for (let index = 0; index < 2; index++) {
    const payload = await request('schedule', params);
    if (payload === null) {
      if (!index) return [];
      throw failure();
    }
    const page = parseTwitchSchedule(payload, id);
    if (page.cursor && page.cursor === params.get('after')) throw failure();
    pages.push(page);
    if (!page.cursor) break;
    params.set('after', page.cursor);
  }
  return pages;
}
