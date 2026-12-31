/**
 * 有料ブロック共通の利用判定。契約文書の読み取りとは分ける。
 * PHOTO BOARD は photoBoardAccess が edit と show を別々に見る。
 */
import { FAN_ACCOUNT_KIND, readAccountKind } from '@/lib/accountKind';
import { isAdmin } from '@/lib/isAdmin';
import { readProEntitlement, type ProBillingRecord } from '@/lib/proBilling';

export type PaidBlockAccess = {
  /** 追加・編集・画像の保存。 */
  edit: boolean;
  /** 公開ページへ既存の有料ブロックを出す。 */
  show: boolean;
};

export type PaidBlockAccessInput = {
  uid: string | null | undefined;
  billing: ProBillingRecord | null;
  approvedPriceIds?: ReadonlySet<string>;
  /** サーバーで確認した実在アカウントと利用フラグ。 */
  sampleAccessEnabled?: boolean;
  /** Unix 秒。 */
  now: number;
  suspended: boolean;
  deletionPending: boolean;
  /** 未指定は14日。0 以上、上限は21日。 */
  pastDueGraceSeconds?: number;
};

// 外部リンクのサンプル許可とは独立。管理権限・決済契約は付与しない。
const SAMPLE_PRO_UIDS: ReadonlySet<string> = new Set([
  'iDDqrFLRPMOpeHOUuFaFGtjMQtR2', // ハンドメイド作家サンプル
  'iyxnODECexagLyE3Fzejuqkejzj1', // VTuberサンプル
]);

const denied: PaidBlockAccess = { edit: false, show: false };
const allowed: PaidBlockAccess = { edit: true, show: true };

/** Stripe の再請求に合わせる既定。14日。無期限にはしない。 */
export const DEFAULT_PAST_DUE_GRACE_SECONDS = 14 * 24 * 60 * 60;
/** 設定できる猶予の上限。21日。 */
export const MAX_PAST_DUE_GRACE_SECONDS = 21 * 24 * 60 * 60;

/** 空や不正は既定。0 は猶予なし。上限を超える値は上限で切る。 */
export function readPastDueGraceSeconds(raw: string | undefined): number {
  if (raw == null) return DEFAULT_PAST_DUE_GRACE_SECONDS;
  const trimmed = raw.trim();
  if (!/^[0-9]+$/.test(trimmed)) return DEFAULT_PAST_DUE_GRACE_SECONDS;
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value)) return DEFAULT_PAST_DUE_GRACE_SECONDS;
  return Math.min(value, MAX_PAST_DUE_GRACE_SECONDS);
}

function pastDueGrace(value: number | undefined): number {
  if (value == null) return DEFAULT_PAST_DUE_GRACE_SECONDS;
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(Math.floor(value), MAX_PAST_DUE_GRACE_SECONDS);
}

/**
 * 管理者は課金なしで利用できる。
 * 指定サンプルは会員機能が有効なときに無償で利用できる。
 * それ以外は、決済済みの active か、再請求中の past_due だけ。
 * past_due は期間終了から猶予まで。トライアルは許可しない。
 * 期間終了後の active は不可。解約予約中でも期間内の active は可。
 * 停止中と退会処理中の PRO 会員は不可。契約が無いものは無料。
 */
export function paidBlockAccess(input: PaidBlockAccessInput): PaidBlockAccess {
  if (typeof input.uid !== 'string' || input.uid.length === 0) return denied;
  if (isAdmin(input.uid)) return allowed;
  if (input.suspended || input.deletionPending) return denied;
  if (typeof input.now !== 'number' || !Number.isFinite(input.now)) return denied;
  if (input.sampleAccessEnabled === true && SAMPLE_PRO_UIDS.has(input.uid)) return allowed;
  const billing = input.billing;
  if (!billing) return denied;
  const proof = readProEntitlement(billing.entitlement, billing.subscriptionId);
  if (!proof || !input.approvedPriceIds?.has(proof.priceId)) return denied;
  if (billing.status === 'past_due') {
    if (input.now >= billing.currentPeriodEnd + pastDueGrace(input.pastDueGraceSeconds)) return denied;
    return allowed;
  }
  if (billing.status !== 'active') return denied;
  if (input.now < billing.currentPeriodStart || input.now >= billing.currentPeriodEnd) return denied;
  return allowed;
}

/**
 * 購入してよいか。ファンは不可。初期設定完了でクリエイターになったあとだけ。
 * 種別の無い既存会員は、従来どおりクリエイターとして購入できる。
 * 利用権限とは別。ここが真でも契約は増えない。
 */
export function canPurchasePro(accountKind: unknown): boolean {
  return readAccountKind(accountKind) !== FAN_ACCOUNT_KIND;
}
