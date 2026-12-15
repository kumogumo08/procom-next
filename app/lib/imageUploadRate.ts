import 'server-only';
import { db } from '@/lib/firebase';
import { ImageUploadError } from '@/lib/imageUpload';

const CAPACITY = 24;
const REFILL_MS = 60_000 / CAPACITY;
const DAILY_CAPACITY = 200;
const DAY_MS = 86_400_000;
const JST_OFFSET_MS = 9 * 3_600_000;
const denied = new Map<string, { until: number; daily: boolean }>();

function rateError(delay: number, daily: boolean) {
  const message = daily
    ? '本日の画像アップロード上限（200枚）に達します。枚数を減らすか、日本時間の翌日0時以降に再試行してください'
    : '画像のアップロードが続いています。少し待ってから再試行してください';
  return new ImageUploadError(429, message, Math.max(1, Math.ceil(delay / 1000)));
}

export async function reserveImageUploads(uid: string, count = 1) {
  const blocked = denied.get(uid);
  const now = Date.now();
  if (blocked && blocked.until > now) throw rateError(blocked.until - now, blocked.daily);
  denied.delete(uid);

  const ref = db.collection('imageUploadLimits').doc(uid);
  const rejection = await db.runTransaction(async (transaction) => {
    const snap = await transaction.get(ref);
    const now = Date.now();
    const updatedAt = snap.get('updatedAt') as number | undefined;
    const tokens = (snap.get('tokens') as number | undefined) ?? CAPACITY;
    const timestamp = Math.max(now, updatedAt ?? now);
    const day = Math.floor((now + JST_OFFSET_MS) / DAY_MS);
    const used = snap.get('dailyDay') === day ? Number(snap.get('dailyCount') ?? 0) : 0;
    if (used + count > DAILY_CAPACITY) {
      return { until: (day + 1) * DAY_MS - JST_OFFSET_MS, daily: true, shared: used >= DAILY_CAPACITY };
    }
    const available = Math.min(CAPACITY, tokens + Math.max(0, now - (updatedAt ?? now)) / REFILL_MS);
    if (available < count) {
      return { until: Math.ceil(timestamp + (count - available) * REFILL_MS), daily: false, shared: count === 1 };
    }
    transaction.set(ref, { tokens: available - count, updatedAt: timestamp, dailyDay: day, dailyCount: used + count });
    return null;
  });
  if (rejection) {
    // Cache only refusals that also apply to single-image requests.
    if (rejection.shared) {
      if (denied.size >= 1024) {
        const first = denied.keys().next().value;
        if (first !== undefined) denied.delete(first);
      }
      denied.set(uid, { until: rejection.until, daily: rejection.daily });
    }
    throw rateError(rejection.until - Date.now(), rejection.daily);
  }
}
