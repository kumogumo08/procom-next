/**
 * 初期30人の予約と確定。金額は持たない。
 * 確定した UID は解約しても消さない。クライアントの人数は見ない。
 */
import { CHECKOUT_TTL_SECONDS } from '@/lib/proCheckout';
import { readStripeId } from '@/lib/proBilling';

export const INTRO_SLOT_LIMIT = 30;
export const INTRO_BOOK_COLLECTION = 'billingConfig';
export const INTRO_BOOK_DOC = 'intro';

const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export type IntroHold = { expiresAt: number; sessionId: string | null };
export type IntroBook = {
  confirmed: Record<string, true>;
  holds: Record<string, IntroHold>;
};

/** paid は決済済み。unpaid は未決済の期限切れ。unknown は枠を解放しない。 */
export type SessionPayment = 'paid' | 'unpaid' | 'unknown';

export function emptyIntroBook(): IntroBook {
  return { confirmed: {}, holds: {} };
}

export function introConfirmedCount(book: IntroBook): number {
  return Object.keys(book.confirmed).length;
}

export function introUsedCount(book: IntroBook): number {
  return introConfirmedCount(book) + Object.keys(book.holds).length;
}

function isUid(value: string): boolean {
  return UID_PATTERN.test(value);
}

export function readIntroBook(data: unknown): IntroBook {
  const book = emptyIntroBook();
  if (!data || typeof data !== 'object' || Array.isArray(data)) return book;
  const record = data as { confirmed?: unknown; holds?: unknown };
  if (record.confirmed && typeof record.confirmed === 'object' && !Array.isArray(record.confirmed)) {
    for (const uid of Object.keys(record.confirmed)) {
      if (isUid(uid) && (record.confirmed as Record<string, unknown>)[uid] === true) book.confirmed[uid] = true;
    }
  }
  if (record.holds && typeof record.holds === 'object' && !Array.isArray(record.holds)) {
    for (const [uid, raw] of Object.entries(record.holds as Record<string, unknown>)) {
      if (!isUid(uid) || book.confirmed[uid] || !raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const hold = raw as { expiresAt?: unknown; sessionId?: unknown };
      if (typeof hold.expiresAt !== 'number' || !Number.isFinite(hold.expiresAt)) continue;
      const sessionId = hold.sessionId == null ? null : readStripeId(hold.sessionId);
      if (hold.sessionId != null && !sessionId) continue;
      book.holds[uid] = { expiresAt: hold.expiresAt, sessionId };
    }
  }
  return book;
}

export function introBookData(book: IntroBook): { confirmed: Record<string, true>; holds: Record<string, IntroHold> } {
  return { confirmed: book.confirmed, holds: book.holds };
}

export function paymentFromCheckoutSession(session: {
  status?: unknown;
  payment_status?: unknown;
  subscription?: { status?: unknown } | string | null;
} | null): SessionPayment {
  if (!session) return 'unknown';
  if (session.payment_status === 'paid') return 'paid';
  if (session.status === 'expired') return 'unpaid';
  const subscription = session.subscription;
  if (session.payment_status === 'unpaid' && subscription && typeof subscription === 'object' &&
      (subscription.status === 'canceled' || subscription.status === 'incomplete_expired')) return 'unpaid';
  return 'unknown';
}

/** 期限切れでも、決済済みと状態不明は枠を戻さない。未決済だけ外す。 */
export function settleIntroBook(
  book: IntroBook,
  now: number,
  paymentOf: (sessionId: string) => SessionPayment
): IntroBook {
  const confirmed = { ...book.confirmed };
  const holds: Record<string, IntroHold> = {};
  for (const [uid, hold] of Object.entries(book.holds)) {
    if (hold.expiresAt > now) {
      holds[uid] = hold;
      continue;
    }
    if (!hold.sessionId) continue;
    const payment = paymentOf(hold.sessionId);
    if (payment === 'paid') {
      if (!confirmed[uid] && Object.keys(confirmed).length < INTRO_SLOT_LIMIT) confirmed[uid] = true;
      continue;
    }
    if (payment === 'unpaid') continue;
    holds[uid] = hold;
  }
  return { confirmed, holds };
}

function dropHold(book: IntroBook, uid: string): IntroBook {
  if (!book.holds[uid]) return book;
  const holds = { ...book.holds };
  delete holds[uid];
  return { ...book, holds };
}

export type IntroReserve = {
  book: IntroBook;
  priceId: string;
  held: boolean;
  reason: 'reserved' | 'reused' | 'full' | 'already-confirmed' | 'offer';
};

/**
 * 新規 Checkout の価格。初期枠は確定と有効予約の合計が30未満のときだけ。
 * 一度確定した UID は、枠が残っていても初期価格へ戻さない。
 */
export function reserveIntroCheckout(input: {
  book: IntroBook;
  uid: string;
  now: number;
  offer: 'intro' | 'standard';
  introPriceId: string;
  standardPriceId: string;
  paymentOf: (sessionId: string) => SessionPayment;
}): IntroReserve {
  const settled = settleIntroBook(input.book, input.now, input.paymentOf);
  if (input.offer !== 'intro') {
    return {
      book: dropHold(settled, input.uid),
      priceId: input.standardPriceId,
      held: false,
      reason: 'offer',
    };
  }
  if (settled.confirmed[input.uid]) {
    return {
      book: dropHold(settled, input.uid),
      priceId: input.standardPriceId,
      held: false,
      reason: 'already-confirmed',
    };
  }
  const existing = settled.holds[input.uid];
  if (existing) {
    return { book: settled, priceId: input.introPriceId, held: true, reason: 'reused' };
  }
  if (introUsedCount(settled) >= INTRO_SLOT_LIMIT) {
    return { book: settled, priceId: input.standardPriceId, held: false, reason: 'full' };
  }
  return {
    book: {
      ...settled,
      holds: {
        ...settled.holds,
        [input.uid]: { expiresAt: input.now + CHECKOUT_TTL_SECONDS, sessionId: null },
      },
    },
    priceId: input.introPriceId,
    held: true,
    reason: 'reserved',
  };
}

export function attachIntroSession(book: IntroBook, uid: string, sessionId: string): IntroBook {
  const id = readStripeId(sessionId);
  const hold = book.holds[uid];
  if (!id || !hold) return book;
  return { ...book, holds: { ...book.holds, [uid]: { ...hold, sessionId: id } } };
}

/** Checkout 作成前の予約だけ外す。決済済みの確定は残す。 */
export function releaseUnattachedHold(book: IntroBook, uid: string): IntroBook {
  const hold = book.holds[uid];
  if (!hold || hold.sessionId) return book;
  return dropHold(book, uid);
}

export function releaseIntroHold(book: IntroBook, uid: string): IntroBook {
  return dropHold(book, uid);
}

/** 初期価格の決済確定。同じ UID は何回呼んでも1人。標準価格では人数を増やさない。 */
export function applyIntroEffect(
  book: IntroBook,
  input: { uid: string; action: 'confirm' | 'release'; stripePriceId: string; introPriceId: string }
): IntroBook {
  if (input.action === 'release') return releaseIntroHold(book, input.uid);
  return confirmIntroSeat(book, input.uid, input.stripePriceId, input.introPriceId);
}

export function confirmIntroSeat(book: IntroBook, uid: string, stripePriceId: string, introPriceId: string): IntroBook {
  const hadHold = !!book.holds[uid];
  const next = dropHold(book, uid);
  if (stripePriceId !== introPriceId || next.confirmed[uid]) return next;
  if (!hadHold && introConfirmedCount(next) >= INTRO_SLOT_LIMIT) return next;
  return { ...next, confirmed: { ...next.confirmed, [uid]: true } };
}
