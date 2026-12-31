/**
 * PHOTO BOARD の権限をサーバーで読む。文書は作らないし、更新しない。
 * 会員利用フラグが無いときは管理者だけにする。プランの配置上限はこのフラグとは独立。
 * Checkout の公開フラグでは開かない。公開判定は渡された所有者の契約を見る。
 */
import 'server-only';

import { readUserSuspended } from '@/lib/accountSuspension';
import { bucket, db } from '@/lib/firebase-admin';
import { sanitizeGalleryPro } from '@/lib/galleryPro';
import { sanitizeMusicPro } from '@/lib/musicPro';
import { sanitizeMusic } from '@/lib/music';
import { sanitizeServiceMenu } from '@/lib/serviceMenu';
import { coercePhotoBoard } from '@/lib/photoBoard';
import { hidePhotoBoard, photoBoardAccess, photoBoardBilling, photoBoardUsesContract, photoBoardViewerAccess, type PhotoBoardAccessInput } from '@/lib/photoBoardAccess';
import { readPastDueGraceSeconds, type PaidBlockAccess } from '@/lib/proAccess';
import { readProBillingRecord } from '@/lib/proBillingServer';
import { proEntitlementPriceIds } from '@/lib/proBilling';
import { proBillingEnvFrom, proReleaseAllowed } from '@/lib/proCheckout';

export function memberPhotoBoardEnabled(): boolean {
  return photoBoardUsesContract(
    process.env.PRO_PHOTO_BOARD_MEMBER_ACCESS,
    proReleaseAllowed(proBillingEnvFrom(process.env)),
  );
}

export async function readPhotoBoardAccess(uid: string | null | undefined, now = Math.floor(Date.now() / 1000)): Promise<PaidBlockAccess> {
  return readOwnerAccess(uid, memberPhotoBoardEnabled(), now);
}

export function readPhotoBoardAccessForSave(user: FirebaseFirestore.DocumentSnapshot) {
  return readOwnerAccess(user.id, memberPhotoBoardEnabled(), Math.floor(Date.now() / 1000), { user });
}

/** 本人の編集画面では取得済みの権限を使い、上限を超える追加時は保存と同じトランザクションで再確認する。 */
export async function hasUnlimitedBlockPlacement(
  user: FirebaseFirestore.DocumentSnapshot,
  boardAccess: PaidBlockAccess,
  tx?: FirebaseFirestore.Transaction,
): Promise<boolean> {
  if (memberPhotoBoardEnabled() && (!tx || !boardAccess.edit)) return boardAccess.edit;
  const useContract = proReleaseAllowed(proBillingEnvFrom(process.env));
  const plan = await readOwnerAccess(user.id, useContract, Math.floor(Date.now() / 1000), { user, tx });
  return plan.edit;
}

async function readOwnerAccess(
  uid: string | null | undefined,
  useContract: boolean,
  now: number,
  context?: { user: FirebaseFirestore.DocumentSnapshot; tx?: FirebaseFirestore.Transaction },
): Promise<PaidBlockAccess> {
  if (!uid) {
    return photoBoardAccess({ uid, billing: null, now, suspended: false, deletionPending: false });
  }
  const [user, billing] = await Promise.all([
    context?.user ?? db.collection('users').doc(uid).get(),
    useContract ? readProBillingRecord(uid, context?.tx) : Promise.resolve(null),
  ]);
  const data = user.data();
  const input: PhotoBoardAccessInput = {
    uid,
    billing: photoBoardBilling(billing, useContract),
    sampleAccessEnabled: useContract && user.exists,
    approvedPriceIds: proEntitlementPriceIds(process.env),
    now,
    suspended: readUserSuspended(data),
    deletionPending: !!data && (data as { deletionPending?: unknown }).deletionPending === true,
    pastDueGraceSeconds: readPastDueGraceSeconds(process.env.PRO_PAST_DUE_GRACE_SECONDS),
    accountKind: data?.accountKind,
  };
  return photoBoardAccess(input);
}

export async function photoBoardProfileForViewer<T extends { photoBoard?: unknown; galleryPro?: unknown; serviceMenu?: unknown; music?: unknown; musicPro?: unknown; settings?: unknown }>(
  profile: T,
  ownerUid: string,
  viewerUid: string | null,
): Promise<{ profile: T; access: PaidBlockAccess }> {
  if (profile.music !== undefined) {
    const music = sanitizeMusic(profile.music, ownerUid, bucket.name, profile.music);
    profile = { ...profile, music: music.ok ? music.value : undefined };
  }
  const memberAccess = memberPhotoBoardEnabled();
  if (!memberAccess && viewerUid !== ownerUid) {
    return { profile: hidePhotoBoard(profile), access: { edit: false, show: false } };
  }
  const ownerAccess = await readOwnerAccess(ownerUid, memberAccess, Math.floor(Date.now() / 1000));
  const access = photoBoardViewerAccess(ownerUid, viewerUid, ownerAccess, memberAccess, profile);
  if (!access.show) return { profile: hidePhotoBoard(profile), access };
  if (profile.serviceMenu !== undefined) {
    const menu = sanitizeServiceMenu(profile.serviceMenu, ownerUid, bucket.name);
    profile = { ...profile, serviceMenu: menu.ok ? menu.value : undefined };
  }
  if (profile.musicPro !== undefined) {
    const music = sanitizeMusicPro(profile.musicPro, ownerUid, bucket.name);
    profile = { ...profile, musicPro: music.ok ? music.value : undefined };
  }
  if (profile.galleryPro !== undefined) {
    const gallery = sanitizeGalleryPro(profile.galleryPro, ownerUid, bucket.name);
    profile = { ...profile, galleryPro: gallery.ok ? gallery.value : undefined };
  }
  if (!Object.prototype.hasOwnProperty.call(profile, 'photoBoard')) return { profile, access };
  return {
    profile: { ...profile, photoBoard: coercePhotoBoard(profile.photoBoard, ownerUid, bucket.name) },
    access,
  };
}
