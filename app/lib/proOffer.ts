/**
 * PRO画面に出す料金と契約。金額は呼び出し側がサーバーで決めた値だけを使う。
 * Price ID も Customer ID もここには置かない。
 */

export type PublicProOffer = {
  canPurchase: boolean;
  currentAmount: number | null;
  introAmount: number | null;
  standardAmount: number | null;
  phase: 'intro' | 'standard' | 'unknown';
  introFull: boolean;
  introLimit: number;
  introRemaining: number | null;
  closed: boolean;
};

export type ProContractView = {
  state: 'none' | 'pending' | 'current';
  amount: number | null;
  cancelAtPeriodEnd: boolean;
  periodEnd: number | null;
  attention: 'payment' | null;
};

export type ProContractLoad = { ok: true; contract: ProContractView } | { ok: false };

export function formatYenMonthly(amount: number): string {
  return `月額${new Intl.NumberFormat('ja-JP').format(amount)}円（税込）`;
}

function positiveYen(amount: number | null): number | null {
  if (amount == null || !Number.isInteger(amount) || amount < 1) return null;
  return amount;
}

/** 表示する新規料金。取得できない項目があるときは購入できない。 */
export function publicProOffer(input: {
  checkoutOpen: boolean;
  offer: 'intro' | 'standard';
  introAmount: number | null;
  standardAmount: number | null;
  slotsKnown: boolean;
  introUsed: number;
  introLimit: number;
}): PublicProOffer {
  const introAmount = positiveYen(input.introAmount);
  const standardAmount = positiveYen(input.standardAmount);
  const base = { introAmount, standardAmount, introLimit: input.introLimit };
  const unknown = (introFull: boolean): PublicProOffer => ({
    ...base,
    canPurchase: false,
    currentAmount: null,
    phase: 'unknown',
    introFull,
    introRemaining: null,
    closed: false,
  });

  if (input.offer === 'intro' && !input.slotsKnown) return unknown(false);
  const remaining = input.slotsKnown ? Math.max(0, input.introLimit - Math.max(0, Math.floor(input.introUsed))) : null;
  const introFull = input.offer === 'intro' && remaining === 0;
  const sellIntro = input.offer === 'intro' && remaining !== null && remaining > 0;
  if (sellIntro && (introAmount == null || standardAmount == null)) return unknown(false);
  if (!sellIntro && standardAmount == null) return unknown(introFull);

  const currentAmount = sellIntro ? introAmount : standardAmount;
  return {
    ...base,
    canPurchase: input.checkoutOpen && currentAmount != null,
    currentAmount,
    phase: sellIntro ? 'intro' : 'standard',
    introFull,
    introRemaining: sellIntro ? remaining : null,
    closed: !input.checkoutOpen,
  };
}

export function emptyProContract(): ProContractView {
  return { state: 'none', amount: null, cancelAtPeriodEnd: false, periodEnd: null, attention: null };
}

export function readContractView(value: unknown): ProContractView | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.state !== 'none' && record.state !== 'pending' && record.state !== 'current') return null;
  if (record.amount != null && !positiveYen(typeof record.amount === 'number' ? record.amount : null)) return null;
  if (typeof record.cancelAtPeriodEnd !== 'boolean') return null;
  if (record.periodEnd != null && !readPeriodEnd(record.periodEnd)) return null;
  if (record.attention != null && record.attention !== 'payment') return null;
  return {
    state: record.state,
    amount: typeof record.amount === 'number' ? record.amount : null,
    cancelAtPeriodEnd: record.cancelAtPeriodEnd,
    periodEnd: typeof record.periodEnd === 'number' ? record.periodEnd : null,
    attention: record.attention === 'payment' ? 'payment' : null,
  };
}

function readPeriodEnd(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null;
  if (value < 1_000_000_000 || value > 10_000_000_000) return null;
  return value;
}
