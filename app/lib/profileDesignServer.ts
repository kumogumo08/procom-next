import 'server-only';
import { v4 as uuidv4 } from 'uuid';
import { bucket } from '@/lib/firebase-admin';
import { ImageUploadError, readBase64Image, validateImage } from '@/lib/imageUpload';
import { reserveImageUploads } from '@/lib/imageUploadRate';
import { backgroundBytes, backgroundLimit, mergeDesign, needsPro, validDesign, visibleDesign, type SavedDesign } from './profileDesign';

function backgroundPath(uid: string, key: string) {
  if (!/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/.test(key)) return '';
  return `photos/${uid}/design/${key.slice(0, 36)}.jpg`;
}

function downloadUrl(path: string, token: string) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

export function designForViewer(uid: string, saved: SavedDesign | undefined, allowed: boolean) {
  const design = visibleDesign(saved, allowed);
  if (!design.image) return design;
  const path = backgroundPath(uid, design.image);
  return path ? { ...design, image: downloadUrl(path, design.image.slice(37)) } : visibleDesign(saved, false);
}

export async function uploadProfileImage(path: string, bytes: Buffer, contentType: string, pending: string[]) {
  const token = uuidv4();
  pending.push(path);
  await bucket.file(path).save(bytes, {
    resumable: false,
    metadata: { contentType, metadata: { firebaseStorageDownloadTokens: token } },
  });
  return { token, url: downloadUrl(path, token) };
}

export async function prepareDesign(
  uid: string, saved: SavedDesign | undefined, input: unknown, allowed: boolean, pending: string[],
) {
  const invalid = new ImageUploadError(400, 'デザインの設定を確認してください。');
  if (!validDesign(input)) throw invalid;
  if (needsPro(input) && !allowed) throw new ImageUploadError(403, 'このデザインにはPROへの加入が必要です。');
  const oldKey = saved?.pro?.image ?? '';
  const design = { ...input };
  if (design.image === 'keep') {
    if (!backgroundPath(uid, oldKey)) throw invalid;
    design.image = oldKey;
  } else if (design.image) {
    const { bytes, contentType } = readBase64Image(design.image, backgroundBytes);
    if (contentType !== 'image/jpeg') throw invalid;
    await reserveImageUploads(uid, 1);
    await validateImage(bytes, contentType, backgroundLimit);
    const id = uuidv4();
    const { token } = await uploadProfileImage(`photos/${uid}/design/${id}.jpg`, bytes, contentType, pending);
    design.image = `${id}.${token}`;
  }
  const value = mergeDesign(saved, design, allowed);
  return {
    value,
    // 保存済みのPRO設定を消す操作もトランザクション内で再判定する。
    requiresPro: needsPro(input) || (allowed && !!saved?.pro),
    removed: oldKey !== value.pro?.image ? backgroundPath(uid, oldKey) : '',
    display: designForViewer(uid, value, allowed),
  };
}
