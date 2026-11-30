/**
 * PHOTO BOARD の利用判定。契約文書は読まない。
 * 管理者は契約なし。それ以外は paidBlockAccess。
 * ファンはクリエイターの公開プロフィールになるまで不可。
 * クライアントの権限フラグは見ない。
 */
import { FAN_ACCOUNT_KIND, readAccountKind } from '@/lib/accountKind';
import { isAdmin } from '@/lib/isAdmin';
import { isProfilePublicWithOnboarding } from '@/lib/onboarding';
import { paidBlockAccess, type PaidBlockAccess, type PaidBlockAccessInput } from '@/lib/proAccess';

const PHOTO_BOARD_BLOCK = 'PhotoBoard';
const denied: PaidBlockAccess = { edit: false, show: false };

export type PhotoBoardAccessInput = PaidBlockAccessInput & {
  accountKind?: unknown;
};

export function photoBoardAccess(input: PhotoBoardAccessInput): PaidBlockAccess {
  const access = paidBlockAccess(input);
  if (isAdmin(input.uid ?? undefined)) return access;
  if (readAccountKind(input.accountKind) === FAN_ACCOUNT_KIND) return denied;
  return access;
}

/**
 * 会員利用フラグが 1 で、決済環境が開いているときだけ契約を見る。
 * 未設定は管理者だけ。Checkout の公開フラグはここでは見ない。
 */
export function photoBoardUsesContract(memberAccess: string | undefined, billingTargetAllowed: boolean): boolean {
  return memberAccess === '1' && billingTargetAllowed;
}

/** 契約を使うと渡されたときだけ billing を返す。この関数は環境変数を読まない。 */
export function photoBoardBilling<T>(billing: T | null, useContract: boolean): T | null {
  return useContract ? billing : null;
}

export function photoBoardViewerAccess(
  ownerUid: string,
  viewerUid: string | null,
  ownerAccess: PaidBlockAccess,
  memberAccess: boolean,
  profile: unknown,
): PaidBlockAccess {
  if (viewerUid === ownerUid) return ownerAccess;
  return {
    edit: false,
    show: memberAccess && ownerAccess.show && isProfilePublicWithOnboarding(profile),
  };
}

export function withoutPhotoBoardPlacement<T>(order: T[]): T[] {
  return order.filter((block) => block !== PHOTO_BOARD_BLOCK);
}

export function hidePhotoBoard<T extends { photoBoard?: unknown; settings?: unknown }>(profile: T): T {
  const safe = { ...profile };
  delete safe.photoBoard;
  const settings = profile.settings;
  if (settings && typeof settings === 'object' && 'sectionOrder' in settings && Array.isArray(settings.sectionOrder)) {
    safe.settings = { ...settings, sectionOrder: withoutPhotoBoardPlacement(settings.sectionOrder) };
  }
  return safe;
}

/**
 * 編集権限がない保存。既存の PHOTO BOARD は残し、無かった並びへは足さない。
 * 権限があるときは incoming をそのまま返す。
 */
export function sectionOrderForPhotoBoardSave(existing: unknown, incoming: unknown, canEdit: boolean): unknown {
  if (canEdit) return incoming;
  const existingOrder = Array.isArray(existing) ? existing : null;
  const incomingOrder = Array.isArray(incoming) ? incoming : null;
  if (!existingOrder && !incomingOrder) return incoming;
  const base = incomingOrder ?? existingOrder ?? [];
  const had = existingOrder?.includes(PHOTO_BOARD_BLOCK) === true;
  if (!had) return base.filter((item) => item !== PHOTO_BOARD_BLOCK);
  if (base.includes(PHOTO_BOARD_BLOCK)) return base;
  const index = existingOrder ? existingOrder.indexOf(PHOTO_BOARD_BLOCK) : base.length;
  const next = base.filter((item) => item !== PHOTO_BOARD_BLOCK);
  next.splice(Math.min(Math.max(index, 0), next.length), 0, PHOTO_BOARD_BLOCK);
  return next;
}
