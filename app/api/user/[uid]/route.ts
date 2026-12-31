import { parseYouTubeDescription, YOUTUBE_DESCRIPTION_HINT } from '@/lib/youtubeDescription';
import { prepareDesign, uploadProfileImage } from '@/lib/profileDesignServer';
import { limitImageRequest, discardUpload, IMAGE_COUNT_ERROR, ImageUploadError, imageUploadResponse, PROFILE_IMAGE_BODY_BYTES, PROFILE_IMAGE_MAX_BYTES, PROFILE_IMAGE_MAX_COUNT, readBase64Image, readImageJson, validateImage } from '@/lib/imageUpload';
import { reserveImageUploads } from '@/lib/imageUploadRate';
import { randomUUID } from 'node:crypto';
import { CALENDAR_EVENT_LIMIT, calendarDate, legacyCalendarRows, manualCalendarEvent, validCalendarText } from '@/lib/calendar';
// app/api/user/[uid]/route.ts
export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { isDeepStrictEqual } from 'node:util';
import { FieldPath, FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { v4 as uuidv4 } from 'uuid';
import { initializeFirebaseAdmin } from '@/lib/firebase';
import admin from 'firebase-admin';
import { normalizeInstagramUrl } from '@/lib/sns';
import { invalidateListingAfterPhotoChange } from '@/lib/listing/listingCache';
import { noteUserListing } from '@/lib/listing/firestoreListing';
import { listingPhotoChanged } from '@/lib/ownedPhotoPath';
import { missingNewOwnedPhoto, retainReplacedPhotos, schedulePhotoRetention, schedulePhotoBoardRetention } from '@/lib/photoGc';
import { nextContentStamp, readContentUpdatedAtMs } from '@/lib/profileContent';
import {
  coerceAppsFromFirestore,
  sanitizeAppsArray,
  validateAppsHaveAtLeastOneStoreUrl,
  validateAppStoreUrlFields,
  validateRawAppsPayloadForProfile,
} from '@/lib/appProjects';
import { enrichAppsWithStoreIcons } from '@/lib/appIcons';
import { clampPhotoPositionY, clampPhotoView, photoForClient, readPhotoView, type ClientPhoto } from '@/lib/photoPosition';
import { filterSectionOrderByAccess, FREE_BLOCK_LIMIT, mergeProfileSettings, placedBlocks, placementRequiresPro } from '@/lib/blockLayout';
import {
  coerceProductGallery,
  coerceProductGallerySettings,
  isSafeProductGalleryObject,
  MISSING_PRODUCT_IMAGE_MESSAGE,
  productImagePaths,
  removedProductImagePaths,
  sanitizeProductGallery,
  sanitizeProductGallerySettings,
  type ProductGalleryItem,
  type ProductGallerySettings,
} from '@/lib/productGallery';
import {
  isSafePhotoBoardObject,
  MISSING_PHOTO_BOARD_IMAGE_MESSAGE,
  photoBoardImagePaths,
  photoBoardGcAction,
  parseOwnedPhotoBoardImage,
  removedPhotoBoardImagePaths,
  sanitizePhotoBoard,
} from '@/lib/photoBoard';
import {
  coerceBaseProducts,
  coerceBaseProductsSettings,
  sanitizeBaseProducts,
  sanitizeBaseProductsSettings,
  type BaseProductsSettings,
} from '@/lib/baseProducts';
import { confirmBaseProductsForSave, confirmBaseShopUrlForSave, emptyBaseShopSettings } from '@/lib/baseProductDns';
import {
  coerceStoresProducts,
  coerceStoresProductsSettings,
  emptyStoresShopSettings,
  sanitizeStoresProducts,
  sanitizeStoresProductsSettings,
  type StoresProduct,
  type StoresProductsSettings,
} from '@/lib/storesProducts';
import { readUserSuspended } from '@/lib/accountSuspension';
import { suspendedWriteResponse, updateActiveUser } from '@/lib/accountSuspensionGuard';
import { isOnboardingBlocked } from '@/lib/onboarding';
import { resolveSessionUid } from '@/lib/session';
import { validateWorks } from '@/lib/works';
import { sanitizeGalleryPro, type GalleryPro } from '@/lib/galleryPro';
import { missingMusicTitle } from '@/lib/musicProYouTubeServer';
import { musicProImages, sanitizeMusicPro, type MusicPro } from '@/lib/musicPro';
import { sanitizeMusic, type Music } from '@/lib/music';
import { sanitizeServiceMenu, type ServiceMenu } from '@/lib/serviceMenu';
import { allowsSampleLinks } from '@/lib/sampleLinkOwners';
import { validateSnsLinks } from '@/lib/snsLinks';
import { validateFaq } from '@/lib/faq';
import { validateCountdowns } from '@/lib/countdown';
import { sectionOrderForPhotoBoardSave } from '@/lib/photoBoardAccess';
import { hasUnlimitedBlockPlacement, photoBoardProfileForViewer, readPhotoBoardAccessForSave } from '@/lib/photoBoardAccessServer';
import { calendarProAccess, calendarProPlacementSettings, calendarProProfileForViewer, keepCalendarProPlacement, withoutCalendarPro } from '@/lib/calendarProAccess';
import { CALENDAR_PRO_PLACEMENT_VERSION, validateCalendarProEvents, type CalendarProEvent } from '@/lib/calendarPro';
import { rejectContactEmail } from '@/lib/contactEmail';
import { canReadBannerLinks } from '@/lib/bannerVisibility';

initializeFirebaseAdmin();
const db = getFirestore();

const bucket = getStorage().bucket();

/** 保存済みのURLは再照会せず、新規分だけ所有先とダウンロードトークンを検証する。 */
async function validNewBoardImages(uid: string, items: { imageUrl: string }[], previous?: { imageUrl: string }[]) {
  const saved = new Set(previous?.map(item => item.imageUrl));
  const added = new Set(items.map(item => item.imageUrl).filter(url => url && !saved.has(url)));
  const valid = await Promise.all([...added].map(async imageUrl => {
    const parsed = parseOwnedPhotoBoardImage(imageUrl, uid, bucket.name);
    if (!parsed) return false;
    try {
      const [metadata] = await bucket.file(parsed.objectPath).getMetadata();
      return metadata.metadata?.firebaseStorageDownloadTokens === parsed.token;
    } catch (error) {
      if ((error as { code?: number }).code === 404) return false;
      throw error;
    }
  }));
  return !valid.includes(false);
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** set(merge) と同じ粒度で更新し、送信されなかった既存フィールドを残す。 */
function profileUpdateFields(
  profile: Record<string, unknown>,
  prefix = ['profile'],
): [FieldPath, unknown][] {
  return Object.entries(profile).flatMap(([key, value]): [FieldPath, unknown][] => {
    const path = [...prefix, key];
    // 削除した画像や枠を残さないよう、デザイン・COUNTDOWN・SNS LINKSはそれぞれ丸ごと置き換える。
    if (prefix.length === 1 && (key === 'snsLinks' || key === 'countdowns' || key === 'design')) return [[new FieldPath(...path), value]];
    if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype &&
        Object.keys(value).length > 0) {
      return profileUpdateFields(value as Record<string, unknown>, path);
    }
    return [[new FieldPath(...path), value]];
  });
}

function validLegacyCalendarInput(value: unknown): boolean {
  if (value == null) return true;
  if (Array.isArray(value)) return value.every((row) => row && typeof row.date === 'string' &&
    Array.isArray(row.events) && row.events.every((title: unknown) => typeof title === 'string'));
  return typeof value === 'object' && Object.values(value).every((row) =>
    typeof row === 'string' || (Array.isArray(row) && row.every((title) => typeof title === 'string')));
}
function calendarStorageError(
  user: FirebaseFirestore.DocumentSnapshot,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string | undefined {
  const rowsBefore = legacyCalendarRows(before.calendarEvents);
  const rowsAfter = legacyCalendarRows(after.calendarEvents);
  const beforeCards = Array.isArray(before.calendarPerformances) ? before.calendarPerformances : [];
  const afterCards = Array.isArray(after.calendarPerformances) ? after.calendarPerformances : [];
  if (isDeepStrictEqual(rowsBefore, rowsAfter) && isDeepStrictEqual(beforeCards, afterCards)) return;

  const existing = new Map<string, number>();
  for (const row of rowsBefore) for (const title of row.events) {
    const key = JSON.stringify([row.date, title]);
    existing.set(key, (existing.get(key) ?? 0) + 1);
  }
  let count = afterCards.length;
  for (const row of rowsAfter) for (const title of row.events) {
    count++;
    const key = JSON.stringify([row.date, title]);
    const retained = existing.get(key) ?? 0;
    if (retained) existing.set(key, retained - 1);
    else if (!calendarDate(row.date) || !title.trim() || !validCalendarText(title, 160)) {
      return '開催日と160文字以内のイベント名を入力してください。';
    }
  }
  const beforeCount = rowsBefore.reduce((sum, row) => sum + row.events.length, beforeCards.length);
  if (count > CALENDAR_EVENT_LIMIT && count > beforeCount) return '手動予定は旧形式を含め100件まで登録できます。';

  const bytes = Buffer.byteLength(JSON.stringify([rowsAfter, afterCards]));
  const beforeBytes = Buffer.byteLength(JSON.stringify([rowsBefore, beforeCards]));
  if (bytes > beforeBytes && (bytes > 128 * 1024 ||
      Buffer.byteLength(JSON.stringify({ ...user.data(), profile: after })) > 896 * 1024)) {
    return '保存容量の上限です。紹介文や予定を減らしてください。';
  }
}
function updateProfileFields(
  tx: FirebaseFirestore.Transaction,
  ref: FirebaseFirestore.DocumentReference,
  profile: Record<string, unknown>,
) {
  const [first, ...rest] = profileUpdateFields(profile);
  if (first) tx.update(ref, first[0], first[1], ...rest.flat());
}

function settingsForPhotoBoardSave(existing: unknown, incoming: unknown, canEdit: boolean): Record<string, unknown> {
  const merged = mergeProfileSettings(existing, incoming);
  if (canEdit) return merged;
  const existingOrder =
    existing && typeof existing === 'object' && !Array.isArray(existing)
      ? (existing as { sectionOrder?: unknown }).sectionOrder
      : undefined;
  const order = sectionOrderForPhotoBoardSave(existingOrder, merged.sectionOrder, false);
  if (Array.isArray(order)) merged.sectionOrder = order;
  return merged;
}

/**
 * undefined のみ「今回の更新対象外」として落とす。
 * "" / [] / null / false は明示的な値として残す（ユーザーが空にした状態を保存するため）。
 */
function omitUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const key of Object.keys(obj)) {
    const value = obj[key];
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

/** 未送信 / undefined → 既存値。null / "" → 空文字で上書き */
function pickString(incoming: Record<string, unknown>, key: string, existing: unknown): string {
  if (!hasOwn(incoming, key) || incoming[key] === undefined) {
    return typeof existing === 'string' ? existing : '';
  }
  const value = incoming[key];
  if (value === null) return '';
  return typeof value === 'string' ? value : String(value);
}

/** 未送信 / undefined → 既存値。null / [] → 空配列で上書き */
function pickArray<T>(incoming: Record<string, unknown>, key: string, existing: unknown): T[] {
  if (!hasOwn(incoming, key) || incoming[key] === undefined) {
    return Array.isArray(existing) ? (existing as T[]) : [];
  }
  const value = incoming[key];
  if (value === null) return [];
  return Array.isArray(value) ? (value as T[]) : [];
}

// --- GET: プロフィール情報取得 ---
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ uid: string }> }
) {
  try {
    const { uid } = await context.params;

    if (!uid) {
      return NextResponse.json({ error: 'uidが指定されていません' }, { status: 400 });
    }

    const db = admin.firestore();
    const userRef = db.collection('users').doc(uid);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      return NextResponse.json({ error: 'ユーザーが存在しません' }, { status: 404 });
    }

    const data = userDoc.data();
    if (data?.deletionPending === true || readUserSuspended(data)) {
      return NextResponse.json({ error: 'ユーザーが存在しません' }, { status: 404 });
    }
    const storedProfile = data?.profile || {};
    const sessionUid = await resolveSessionUid(req);
    if (isOnboardingBlocked(storedProfile)) {
      if (sessionUid instanceof NextResponse) return sessionUid;
      if (sessionUid !== uid) {
        return NextResponse.json({ error: 'ユーザーが存在しません' }, { status: 404 });
      }
    }
    const viewer = typeof sessionUid === 'string' ? sessionUid : null;
    const { profile: boardProfile } = await photoBoardProfileForViewer(storedProfile, uid, viewer);
    const calendarAccess = calendarProAccess(storedProfile, uid, viewer, data);
    const rawProfile = calendarProProfileForViewer(boardProfile, calendarAccess.show);

    const rawPhotos: unknown[] = Array.isArray(rawProfile.photos) ? rawProfile.photos : [];
    const photos = rawPhotos
      .map((item) => photoForClient(item))
      .filter((item): item is ClientPhoto => item != null);

    // 🔧 instagramPostUrl の正規化
    const normalizedInstagramUrl = normalizeInstagramUrl(rawProfile.instagramPostUrl ?? '');

    const profile = {
      name: rawProfile.name ?? '',
      title: rawProfile.title ?? '',
      bio: rawProfile.bio ?? '',
      photos,
      youtubeChannelId: rawProfile.youtubeChannelId ?? '',
      instagramPostUrl: normalizedInstagramUrl ?? '', // ← 🔄 正規化されたURLを代入
      xUsername: rawProfile.xUsername ?? '',
      tiktokUrls: rawProfile.tiktokUrls ?? [],
      calendarEvents: rawProfile.calendarEvents ?? [],
      calendarPerformances: rawProfile.calendarPerformances ?? [],
      youtubeMode: rawProfile.youtubeMode ?? 'latest',
      youtubeDescription: parseYouTubeDescription(rawProfile.youtubeDescription) ?? '',
      manualYouTubeUrls: rawProfile.manualYouTubeUrls ?? [],
      facebookUrl: rawProfile.facebookUrl ?? '',
      facebookUsername: rawProfile.facebookUsername ?? '',
      settings: rawProfile.settings ?? {},
      ...(canReadBannerLinks(rawProfile.settings, sessionUid === uid)
        ? { bannerLinks: rawProfile.bannerLinks ?? [] }
        : {}),
      emailForContact: rawProfile.emailForContact ?? '',
      apps: coerceAppsFromFirestore(rawProfile.apps),
      ...(Object.prototype.hasOwnProperty.call(rawProfile, 'productGallery')
        ? { productGallery: coerceProductGallery(rawProfile.productGallery, uid, bucket.name) }
        : {}),
      ...(() => {
        if (!Object.prototype.hasOwnProperty.call(rawProfile, 'productGallerySettings')) return {};
        const settings = coerceProductGallerySettings(rawProfile.productGallerySettings);
        return settings ? { productGallerySettings: settings } : {};
      })(),
      ...(Object.prototype.hasOwnProperty.call(rawProfile, 'baseProducts')
        ? { baseProducts: coerceBaseProducts(rawProfile.baseProducts) }
        : {}),
      ...(() => {
        if (!Object.prototype.hasOwnProperty.call(rawProfile, 'baseProductsSettings')) return {};
        return {
          baseProductsSettings:
            coerceBaseProductsSettings(rawProfile.baseProductsSettings) ?? emptyBaseShopSettings(),
        };
      })(),
      ...(Object.prototype.hasOwnProperty.call(rawProfile, 'storesProducts')
        ? { storesProducts: coerceStoresProducts(rawProfile.storesProducts) }
        : {}),
      ...(() => {
        if (!Object.prototype.hasOwnProperty.call(rawProfile, 'storesProductsSettings')) return {};
        return {
          storesProductsSettings:
            coerceStoresProductsSettings(rawProfile.storesProductsSettings, allowsSampleLinks(uid)) ?? emptyStoresShopSettings(),
        };
      })(),
      ...(rawProfile.works ? { works: rawProfile.works } : {}),
      ...(rawProfile.galleryPro ? { galleryPro: rawProfile.galleryPro } : {}),
      ...(rawProfile.musicPro ? { musicPro: rawProfile.musicPro } : {}),
      ...(rawProfile.music ? { music: rawProfile.music } : {}),
      ...(rawProfile.serviceMenu ? { serviceMenu: rawProfile.serviceMenu } : {}),
      ...(rawProfile.snsLinks ? { snsLinks: rawProfile.snsLinks } : {}),
      ...(rawProfile.faq ? { faq: rawProfile.faq } : {}),
      ...(rawProfile.countdowns ? { countdowns: rawProfile.countdowns } : {}),
      ...(Object.prototype.hasOwnProperty.call(rawProfile, 'photoBoard')
        ? { photoBoard: rawProfile.photoBoard }
        : {}),
      ...(rawProfile.calendarPro !== undefined ? { calendarPro: rawProfile.calendarPro } : {}),
    };

    return NextResponse.json({
      message: 'ユーザー取得成功',
      uid,
      profile,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    console.error('❌ ユーザー取得中エラー:', err);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}


// --- POST: プロフィール保存 ---
export const POST = limitImageRequest(PROFILE_IMAGE_BODY_BYTES, async function (req: NextRequest, props: { params: Promise<{ uid: string }> }) {
  const params = await props.params;
  const pendingUploads: string[] = [];
  try {
    const uid = params.uid;
    if (!uid) {
      return NextResponse.json({ error: 'uidが指定されていません' }, { status: 400 });
    }

    const sessionUid = await resolveSessionUid(req);
    if (sessionUid instanceof NextResponse) return sessionUid;
    if (!sessionUid || sessionUid !== uid) {
      return NextResponse.json({ error: '権限がありません' }, { status: 403 });
    }

    const allowSamples = allowsSampleLinks(sessionUid);
    const incoming = await readImageJson(req, PROFILE_IMAGE_BODY_BYTES);
    const profile = incoming?.profile;
    const skipStoreUrlValidation = incoming?.skipStoreUrlValidation === true;

    if (!profile || typeof profile !== 'object') {
      return NextResponse.json({ error: 'プロフィール情報が正しくありません' }, { status: 400 });
    }

    const youtubeDescription = profile.youtubeDescription === undefined
      ? undefined
      : parseYouTubeDescription(profile.youtubeDescription);
    if (youtubeDescription === null) {
      return NextResponse.json({ error: `YouTube紹介文は${YOUTUBE_DESCRIPTION_HINT}で入力してください` }, { status: 400 });
    }

    const userRef = db.collection('users').doc(uid);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      return NextResponse.json({ error: 'ユーザーが存在しません' }, { status: 404 });
    }

    const existing = userDoc.data() || {};
    if (existing.deletionPending === true) {
      return NextResponse.json({ error: 'ユーザーが存在しません' }, { status: 404 });
    }
    if (readUserSuspended(existing)) return suspendedWriteResponse();
    const existingProfile = existing.profile || {};
    if (isOnboardingBlocked(existingProfile)) {
      return NextResponse.json({ error: '初期設定の完了前はプロフィールを保存できません' }, { status: 403 });
    }
    const beforePhotos = existingProfile.photos;
    const emailError = rejectContactEmail(profile);
    if (emailError) {
      return NextResponse.json({ error: emailError }, { status: 400 });
    }

    const boardAccess = await readPhotoBoardAccessForSave(userDoc);
    const design = hasOwn(profile, 'design')
      ? await prepareDesign(uid, existingProfile.design, profile.design, boardAccess.edit, pendingUploads)
      : null;
    const designOnly = design && Object.keys(profile).length === 1;
    const finishUploads = async () => {
      pendingUploads.length = 0;
      if (design?.removed) await discardUpload(bucket.file(design.removed));
    };
    const checkProAccess = async (
      tx: FirebaseFirestore.Transaction, current: FirebaseFirestore.DocumentSnapshot, placementNeedsPro = false,
    ) => {
      if (!placementNeedsPro && !design?.requiresPro) return;
      if (await hasUnlimitedBlockPlacement(current, boardAccess, tx)) return;
      const error = placementNeedsPro
        ? `無料会員は最大${FREE_BLOCK_LIMIT}個まで配置できます。ブロックを減らすか、PROにご加入ください。`
        : 'このデザインにはPROへの加入が必要です。';
      return NextResponse.json({ error }, { status: 403 });
    };
    if (designOnly) {
      const result = await updateActiveUser(uid, async (tx, current) => {
        if (!isDeepStrictEqual(current.get('profile'), userDoc.get('profile'))) {
          return NextResponse.json({ error: 'プロフィールが更新されました。再読み込みしてください。' }, { status: 409 });
        }
        const denied = await checkProAccess(tx, current);
        if (denied) return denied;
        tx.update(current.ref, 'profile.design', design.value);
      });
      if (result instanceof NextResponse) return result;
      await finishUploads();
      return NextResponse.json({ design: design.display });
    }

    // 📅 カレンダー
    if (!validLegacyCalendarInput(profile.calendarEvents)) {
      return NextResponse.json({ error: '手動予定の形式を確認してください。' }, { status: 400 });
    }
    if (
      profile.calendarEvents &&
      typeof profile.calendarEvents === 'object' &&
      !Array.isArray(profile.calendarEvents)
    ) {
      profile.calendarEvents = Object.entries(profile.calendarEvents)
        .filter(([date]) => /^\d{4}-\d{2}-\d{2}$/.test(date))
        .map(([date, events]: any) => ({
          date,
          events: Array.isArray(events) ? events : [events],
        }));
    }

    if (Array.isArray(profile.calendarEvents)) {
      profile.calendarEvents = profile.calendarEvents
        .filter((e: any) => typeof e === 'object' && e.date && Array.isArray(e.events))
        .map((e: any) => ({ date: String(e.date), events: e.events.map(String) }));
    } else if (profile.calendarEvents === null) {
      profile.calendarEvents = [];
    } else {
      delete profile.calendarEvents;
    }

    // 🖼️ 写真処理
    if (!Array.isArray(profile.photos) || (profile.photos.length === 0 && incoming.clearPhotos !== true)) {
      profile.photos = existingProfile.photos ?? [];
    } else {
      if (profile.photos.length > PROFILE_IMAGE_MAX_COUNT) {
        throw new ImageUploadError(413, IMAGE_COUNT_ERROR);
      }
      const base64Photos = profile.photos.filter(
        (p: any) => typeof p === 'string' && p.startsWith('data:image/')
      );
      const nonBase64Photos = profile.photos.filter((p: any) => typeof p === 'object' && p.url);

      if (base64Photos.length > 0) {
        await reserveImageUploads(uid, base64Photos.length);
        const uploadedPhotoUrls: string[] = [];

        for (const base64 of base64Photos) {
          const { bytes: buffer, contentType } = readBase64Image(base64, PROFILE_IMAGE_MAX_BYTES);
          const { ext } = await validateImage(buffer, contentType);
          const fileName = `photos/${uid}/${uuidv4()}.${ext}`;
          const { url } = await uploadProfileImage(fileName, buffer, contentType, pendingUploads);

          try {
            await schedulePhotoRetention(uid, fileName);
          } catch (scheduleErr: unknown) {
            console.error('photo retention schedule failed:', scheduleErr instanceof Error ? scheduleErr.name : 'error');
            await discardUpload(bucket.file(fileName));
            pendingUploads.pop();
            continue;
          }

          uploadedPhotoUrls.push(url);
        }

        if (uploadedPhotoUrls.length === 0) {
          return NextResponse.json({ error: '画像の保存に失敗しました' }, { status: 400 });
        }

        profile.photos = uploadedPhotoUrls.map((url, i) => ({
          url,
          position: clampPhotoPositionY(existingProfile.photos?.[i]?.position),
        }));
      } else {
        const nextPhotos: { url: string; position: number; view?: { zoom: number; x: number; y: number } }[] = [];
        for (let i = 0; i < nonBase64Photos.length; i++) {
          const photo = nonBase64Photos[i];
          const url = photo.url;
          let y = photo.position;
          if (typeof y !== 'number' || Number.isNaN(y)) {
            const ex = existingProfile.photos?.[i];
            if (ex && typeof ex === 'object' && typeof (ex as { position?: unknown }).position === 'number') {
              y = (ex as { position: number }).position;
            }
          }
          const parsed = readPhotoView(photo.view);
          if (!parsed.ok) {
            return NextResponse.json({ error: '写真の表示設定が不正です' }, { status: 400 });
          }
          nextPhotos.push({
            url,
            position: clampPhotoPositionY(y),
            ...(parsed.view ? { view: clampPhotoView(parsed.view) } : {}),
          });
        }
        profile.photos = nextPhotos;
      }
    }

    if (typeof profile.instagramPostUrl === 'string') {
      const normalized = normalizeInstagramUrl(profile.instagramPostUrl);
      if (normalized) {
        profile.instagramPostUrl = normalized;
      } else {
        profile.instagramPostUrl = ''; // 無効なURLなら空文字にしておく
      }
    }
    const appsFromPayload = Object.prototype.hasOwnProperty.call(profile, 'apps');
    const rawAppsForSanitize = appsFromPayload
      ? Array.isArray(profile.apps)
        ? profile.apps
        : profile.apps === null
          ? []
          : existingProfile.apps ?? []
      : existingProfile.apps ?? [];

    if (process.env.NODE_ENV !== 'production') {
      console.log('[user POST] profile.apps (incoming)', {
        appsFromPayload,
        incomingLen: Array.isArray(profile.apps) ? profile.apps.length : 'n/a',
      });
    }

    if (appsFromPayload && Array.isArray(profile.apps)) {
      const rawAppsErr = validateRawAppsPayloadForProfile(profile.apps);
      if (rawAppsErr) {
        return NextResponse.json({ error: rawAppsErr }, { status: 400 });
      }
    }

    const mergedApps = sanitizeAppsArray(rawAppsForSanitize, existingProfile.apps);

    if (process.env.NODE_ENV !== 'production') {
      console.log('[user POST] mergedApps.length after sanitize', mergedApps.length);
    }

    if (!skipStoreUrlValidation) {
      const appsStoreErr = validateAppsHaveAtLeastOneStoreUrl(mergedApps);
      if (appsStoreErr) {
        return NextResponse.json({ error: appsStoreErr }, { status: 400 });
      }
      const shapeErr = validateAppStoreUrlFields(mergedApps);
      if (shapeErr) {
        return NextResponse.json({ error: shapeErr }, { status: 400 });
      }
    }

    let appsForSave = mergedApps;
    try {
      appsForSave = await enrichAppsWithStoreIcons(mergedApps);
    } catch (e) {
      console.warn('[user POST] enrichAppsWithStoreIcons failed, saving without icon updates', e);
      appsForSave = mergedApps;
    }

    const incomingProfileForGallery = profile as Record<string, unknown>;
    const galleryTouched =
      hasOwn(incomingProfileForGallery, 'productGallery') || hasOwn(existingProfile, 'productGallery');
    let galleryForSave: ProductGalleryItem[] | undefined;
    if (galleryTouched) {
      const rawGallery = hasOwn(incomingProfileForGallery, 'productGallery')
        ? incomingProfileForGallery.productGallery
        : existingProfile.productGallery;
      const sanitizedGallery = sanitizeProductGallery(rawGallery, uid, bucket.name);
      if (!sanitizedGallery.ok) {
        return NextResponse.json({ error: sanitizedGallery.error }, { status: 400 });
      }
      const previousPaths = new Set(productImagePaths(existingProfile.productGallery, uid, bucket.name));
      for (const objectPath of productImagePaths(sanitizedGallery.items, uid, bucket.name)) {
        if (previousPaths.has(objectPath)) continue;
        if (!isSafeProductGalleryObject(uid, objectPath)) {
          return NextResponse.json({ error: '商品画像を確認できません' }, { status: 400 });
        }
        const [found] = await bucket.file(objectPath).exists();
        if (!found) {
          return NextResponse.json({ error: MISSING_PRODUCT_IMAGE_MESSAGE }, { status: 400 });
        }
      }
      galleryForSave = sanitizedGallery.items;
    }

    const settingsTouched =
      hasOwn(incomingProfileForGallery, 'productGallerySettings') ||
      hasOwn(existingProfile, 'productGallerySettings');
    let settingsForSave: ProductGallerySettings | undefined;
    if (settingsTouched) {
      const fromClient = hasOwn(incomingProfileForGallery, 'productGallerySettings');
      const rawSettings = fromClient
        ? incomingProfileForGallery.productGallerySettings
        : existingProfile.productGallerySettings;
      if (fromClient) {
        const sanitizedSettings = sanitizeProductGallerySettings(rawSettings);
        if (!sanitizedSettings.ok) {
          return NextResponse.json({ error: sanitizedSettings.error }, { status: 400 });
        }
        settingsForSave = sanitizedSettings.settings ?? { description: '', shopUrl: '' };
      } else {
        settingsForSave = coerceProductGallerySettings(rawSettings);
      }
    }

    const baseProductsTouched =
      hasOwn(incomingProfileForGallery, 'baseProducts') || hasOwn(existingProfile, 'baseProducts');
    const baseSettingsTouched =
      hasOwn(incomingProfileForGallery, 'baseProductsSettings') ||
      hasOwn(existingProfile, 'baseProductsSettings');
    const baseProductsPromise: Promise<{ ok: true; urls?: string[] } | { ok: false; error: string }> =
      baseProductsTouched
        ? (async () => {
            const fromClient = hasOwn(incomingProfileForGallery, 'baseProducts');
            const rawBase = fromClient ? incomingProfileForGallery.baseProducts : existingProfile.baseProducts;
            if (!fromClient) return { ok: true as const, urls: coerceBaseProducts(rawBase) };
            const sanitizedBase = sanitizeBaseProducts(rawBase);
            if (!sanitizedBase.ok) return { ok: false as const, error: sanitizedBase.error };
            const confirmedBase = await confirmBaseProductsForSave(
              sanitizedBase.urls,
              existingProfile.baseProducts,
              { cache: false }
            );
            if (!confirmedBase.ok) return { ok: false as const, error: confirmedBase.error };
            return { ok: true as const, urls: confirmedBase.urls };
          })()
        : Promise.resolve({ ok: true as const });
    const baseSettingsPromise: Promise<
      { ok: true; settings?: BaseProductsSettings } | { ok: false; error: string }
    > = baseSettingsTouched
      ? (async () => {
          const fromClient = hasOwn(incomingProfileForGallery, 'baseProductsSettings');
          const rawSettings = fromClient
            ? incomingProfileForGallery.baseProductsSettings
            : existingProfile.baseProductsSettings;
          if (!fromClient) {
            return {
              ok: true as const,
              settings: coerceBaseProductsSettings(rawSettings) ?? emptyBaseShopSettings(),
            };
          }
          const sanitizedSettings = sanitizeBaseProductsSettings(rawSettings);
          if (!sanitizedSettings.ok) return { ok: false as const, error: sanitizedSettings.error };
          const confirmedShop = await confirmBaseShopUrlForSave(
            sanitizedSettings.settings.shopUrl,
            existingProfile.baseProductsSettings,
            { cache: false }
          );
          if (!confirmedShop.ok) return { ok: false as const, error: confirmedShop.error };
          return {
            ok: true as const,
            settings: { description: sanitizedSettings.settings.description, shopUrl: confirmedShop.shopUrl },
          };
        })()
      : Promise.resolve({ ok: true as const });
    const [baseProductsResult, baseSettingsResult] = await Promise.all([baseProductsPromise, baseSettingsPromise]);
    if (!baseProductsResult.ok) {
      return NextResponse.json({ error: baseProductsResult.error }, { status: 400 });
    }
    if (!baseSettingsResult.ok) {
      return NextResponse.json({ error: baseSettingsResult.error }, { status: 400 });
    }
    const baseProductsForSave = baseProductsResult.urls;
    const baseProductsSettingsForSave = baseSettingsResult.settings;

    const storesProductsTouched =
      hasOwn(incomingProfileForGallery, 'storesProducts') || hasOwn(existingProfile, 'storesProducts');
    const storesSettingsTouched =
      hasOwn(incomingProfileForGallery, 'storesProductsSettings') ||
      hasOwn(existingProfile, 'storesProductsSettings');
    let storesProductsForSave: StoresProduct[] | undefined;
    if (storesProductsTouched) {
      const fromClient = hasOwn(incomingProfileForGallery, 'storesProducts');
      const rawStores = fromClient ? incomingProfileForGallery.storesProducts : existingProfile.storesProducts;
      if (!fromClient) {
        storesProductsForSave = coerceStoresProducts(rawStores);
      } else {
        const sanitizedStores = sanitizeStoresProducts(rawStores);
        if (!sanitizedStores.ok) {
          return NextResponse.json({ error: sanitizedStores.error }, { status: 400 });
        }
        storesProductsForSave = sanitizedStores.products;
      }
    }
    let storesProductsSettingsForSave: StoresProductsSettings | undefined;
    if (storesSettingsTouched) {
      const fromClient = hasOwn(incomingProfileForGallery, 'storesProductsSettings');
      const rawSettings = fromClient
        ? incomingProfileForGallery.storesProductsSettings
        : existingProfile.storesProductsSettings;
      if (!fromClient) {
        storesProductsSettingsForSave =
          coerceStoresProductsSettings(rawSettings, allowSamples) ?? emptyStoresShopSettings();
      } else {
        const sanitizedSettings = sanitizeStoresProductsSettings(rawSettings, allowSamples);
        if (!sanitizedSettings.ok) {
          return NextResponse.json({ error: sanitizedSettings.error }, { status: 400 });
        }
        storesProductsSettingsForSave = sanitizedSettings.settings;
      }
    }

    const calendarAccess = calendarProAccess(existingProfile, uid, sessionUid, existing);
    const existingPlacement = calendarProPlacementSettings(existingProfile.settings);
    const mergedSettings = settingsForPhotoBoardSave(existingPlacement, profile.settings, boardAccess.edit);
    delete mergedSettings.showLiveCalendar;
    delete mergedSettings.liveCalendarPlacementVersion;
    const placementMigrated = existingPlacement.liveCalendarPlacementVersion === CALENDAR_PRO_PLACEMENT_VERSION;
    const alreadyPlaced = Array.isArray(existingPlacement.sectionOrder) && existingPlacement.sectionOrder.includes('CalendarPro');
    // 移行前のタブが古い配置全体を送り返しても、未配置の予定を公開しない。
    if (placementMigrated && !alreadyPlaced && Array.isArray(mergedSettings.sectionOrder) &&
      profile.settings?.liveCalendarPlacementVersion !== CALENDAR_PRO_PLACEMENT_VERSION) {
      mergedSettings.sectionOrder = withoutCalendarPro(mergedSettings.sectionOrder);
    }
    let calendarProForSave: CalendarProEvent[] | undefined;
    if (hasOwn(profile, 'calendarPro')) {
      if (!calendarAccess.edit) {
        return NextResponse.json({ error: 'LIVE CALENDARの編集権限がありません。' }, { status: 403 });
      }
      const result = validateCalendarProEvents(profile.calendarPro);
      if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
      calendarProForSave = result.events;
    }
    if (!calendarAccess.edit) {
      const incomingOrder = profile.settings?.sectionOrder;
      if (Array.isArray(incomingOrder) && incomingOrder.includes('CalendarPro')) {
        return NextResponse.json({ error: 'LIVE CALENDARの編集権限がありません。' }, { status: 403 });
      }
      keepCalendarProPlacement(existingPlacement, mergedSettings);
    }
    if (placementMigrated || (Array.isArray(mergedSettings.sectionOrder) && mergedSettings.sectionOrder.includes('CalendarPro'))) {
      mergedSettings.liveCalendarPlacementVersion = CALENDAR_PRO_PLACEMENT_VERSION;
    }
    const sendsWorks = hasOwn(incomingProfileForGallery, 'works');
    const works = sendsWorks ? incomingProfileForGallery.works : existingProfile.works;
    const worksError = validateWorks(works, mergedSettings.sectionOrder, existingProfile.works);
    if (worksError) return NextResponse.json({ error: worksError }, { status: 400 });

    const sendsFaq = hasOwn(incomingProfileForGallery, 'faq');
    const requestedOrder = profile.settings?.sectionOrder;
    const snsLinks = incomingProfileForGallery.snsLinks;
    const snsError = validateSnsLinks(snsLinks, requestedOrder ?? mergedSettings.sectionOrder, allowSamples);
    if (snsError) return NextResponse.json({ error: snsError }, { status: 400 });
    if (!boardAccess.edit && (sendsFaq || (Array.isArray(requestedOrder) && requestedOrder.includes('FAQ')))) {
      return NextResponse.json({ error: 'FAQにはPRO権限が必要です。' }, { status: 403 });
    }
    const faq = sendsFaq ? incomingProfileForGallery.faq : existingProfile.faq;
    if (boardAccess.edit) {
      const error = validateFaq(faq, Array.isArray(requestedOrder) ? requestedOrder : mergedSettings.sectionOrder);
      if (error) return NextResponse.json({ error }, { status: 400 });
    }
    const sendsCountdowns = hasOwn(incomingProfileForGallery, 'countdowns');
    if (sendsCountdowns && !boardAccess.edit) {
      return NextResponse.json({ error: 'COUNTDOWNにはPRO権限が必要です。' }, { status: 403 });
    }
    const countdowns = sendsCountdowns ? incomingProfileForGallery.countdowns : existingProfile.countdowns;
    if (boardAccess.edit) {
      const error = validateCountdowns(countdowns, mergedSettings.sectionOrder);
      if (error) return NextResponse.json({ error }, { status: 400 });
    }
    const sendsGallery = hasOwn(incomingProfileForGallery, 'galleryPro');
    const placements = Array.isArray(requestedOrder) ? requestedOrder.filter((key: unknown) => key === 'GalleryPro').length : 0;
    if (!boardAccess.edit && (sendsGallery || placements)) {
      return NextResponse.json({ error: 'GALLERY PROにはPRO権限が必要です。' }, { status: 403 });
    }
    const placed = Array.isArray(mergedSettings.sectionOrder) && mergedSettings.sectionOrder.includes('GalleryPro');
    if (placements > 1 || (sendsGallery && !placed)) {
      return NextResponse.json({ error: 'GALLERY PROの配置を確認してください。' }, { status: 400 });
    }
    const removeGallery = boardAccess.edit && !placed && Array.isArray(requestedOrder) &&
      Array.isArray(existingPlacement.sectionOrder) && existingPlacement.sectionOrder.includes('GalleryPro');
    let galleryPro: GalleryPro | undefined;
    if (sendsGallery) {
      const result = sanitizeGalleryPro(incomingProfileForGallery.galleryPro, uid, bucket.name);
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
      galleryPro = result.value;
      if (!await validNewBoardImages(uid, galleryPro.items, existingProfile.galleryPro?.items)) {
        return NextResponse.json({ error: MISSING_PHOTO_BOARD_IMAGE_MESSAGE }, { status: 400 });
      }
    }

    const sendsMusicPro = hasOwn(incomingProfileForGallery, 'musicPro');
    const proCount = Array.isArray(requestedOrder) ? requestedOrder.filter(id => id === 'MusicPro').length : 0;
    if (!boardAccess.edit && (sendsMusicPro || proCount)) {
      return NextResponse.json({ error: 'MUSIC PROにはPRO権限が必要です。' }, { status: 403 });
    }
    const proPlaced = Array.isArray(mergedSettings.sectionOrder) && mergedSettings.sectionOrder.includes('MusicPro');
    if (proCount > 1 || (sendsMusicPro && !proPlaced) || (proCount && !sendsMusicPro && !existingProfile.musicPro)) {
      return NextResponse.json({ error: 'MUSIC PROの配置と内容を確認してください。' }, { status: 400 });
    }
    const removeMusicPro = boardAccess.edit && !proPlaced && Array.isArray(requestedOrder) &&
      Array.isArray(existingPlacement.sectionOrder) && existingPlacement.sectionOrder.includes('MusicPro');
    let musicPro: MusicPro | undefined;
    if (sendsMusicPro) {
      const result = sanitizeMusicPro(incomingProfileForGallery.musicPro, uid, bucket.name);
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
      musicPro = result.value;
      const missingTitle = await missingMusicTitle(musicPro, existingProfile.musicPro, uid);
      if (missingTitle >= 0) {
        return NextResponse.json({
          error: `${missingTitle + 1}件目の動画名を確認できませんでした。タイトルを入力してください。`,
          musicProMissingTitle: missingTitle,
        }, { status: 400 });
      }
      if (!await validNewBoardImages(uid, musicProImages(musicPro), musicProImages(existingProfile.musicPro))) {
        return NextResponse.json({ error: MISSING_PHOTO_BOARD_IMAGE_MESSAGE }, { status: 400 });
      }
    }

    const sendsMusic = hasOwn(incomingProfileForGallery, 'music');
    const musicCount = Array.isArray(requestedOrder) ? requestedOrder.filter(id => id === 'Music').length : 0;
    const musicPlaced = Array.isArray(mergedSettings.sectionOrder) && mergedSettings.sectionOrder.includes('Music');
    if (musicCount > 1 || (sendsMusic && !musicPlaced) || (musicCount && !sendsMusic && !existingProfile.music)) {
      return NextResponse.json({ error: 'MUSICの配置と内容を確認してください。' }, { status: 400 });
    }
    const removeMusic = !musicPlaced && Array.isArray(requestedOrder) &&
      Array.isArray(existingPlacement.sectionOrder) && existingPlacement.sectionOrder.includes('Music');
    let music: Music | undefined;
    if (sendsMusic) {
      const result = sanitizeMusic(incomingProfileForGallery.music, uid, bucket.name, existingProfile.music);
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
      music = result.value;
      if (!await validNewBoardImages(uid, [music], existingProfile.music ? [existingProfile.music] : [])) {
        return NextResponse.json({ error: 'MUSICの画像をもう一度選択してください。' }, { status: 400 });
      }
    }

    const sendsMenu = hasOwn(incomingProfileForGallery, 'serviceMenu');
    const menuCount = Array.isArray(requestedOrder) ? requestedOrder.filter(id => id === 'ServiceMenu').length : 0;
    if (!boardAccess.edit && (sendsMenu || menuCount)) {
      return NextResponse.json({ error: 'SERVICE MENUにはPRO権限が必要です。' }, { status: 403 });
    }
    const menuPlaced = Array.isArray(mergedSettings.sectionOrder) && mergedSettings.sectionOrder.includes('ServiceMenu');
    if (menuCount > 1 || (sendsMenu && !menuPlaced) || (menuCount && !sendsMenu && !existingProfile.serviceMenu)) {
      return NextResponse.json({ error: 'SERVICE MENUの配置と内容を確認してください。' }, { status: 400 });
    }
    const removeMenu = boardAccess.edit && !menuPlaced && Array.isArray(requestedOrder) &&
      Array.isArray(existingPlacement.sectionOrder) && existingPlacement.sectionOrder.includes('ServiceMenu');
    let serviceMenu: ServiceMenu | undefined;
    if (sendsMenu) {
      const result = sanitizeServiceMenu(incomingProfileForGallery.serviceMenu, uid, bucket.name);
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
      serviceMenu = result.value;
      if (!await validNewBoardImages(uid, serviceMenu.items, existingProfile.serviceMenu?.items)) {
        return NextResponse.json({ error: MISSING_PHOTO_BOARD_IMAGE_MESSAGE }, { status: 400 });
      }
    }
    const photoBoardTouched =
      hasOwn(incomingProfileForGallery, 'photoBoard') || hasOwn(existingProfile, 'photoBoard');
    let photoBoardForSave: unknown;
    let prunePhotoBoardImages = false;
    if (!boardAccess.edit) {
      if (hasOwn(existingProfile, 'photoBoard')) photoBoardForSave = existingProfile.photoBoard;
    } else if (photoBoardTouched) {
      const fromClient = hasOwn(incomingProfileForGallery, 'photoBoard');
      const rawBoard = fromClient ? incomingProfileForGallery.photoBoard : existingProfile.photoBoard;
      const sanitizedBoard = sanitizePhotoBoard(rawBoard, uid, bucket.name, existingProfile.photoBoard);
      if (fromClient && !sanitizedBoard.ok) {
        return NextResponse.json({ error: sanitizedBoard.error }, { status: 400 });
      }
      if (sanitizedBoard.ok) {
        const previousPaths = new Set(photoBoardImagePaths(existingProfile.photoBoard, uid, bucket.name));
        for (const objectPath of photoBoardImagePaths(sanitizedBoard.photoBoard, uid, bucket.name)) {
          if (previousPaths.has(objectPath)) continue;
          if (!isSafePhotoBoardObject(uid, objectPath)) {
            return NextResponse.json({ error: '写真の画像を確認できません' }, { status: 400 });
          }
          const [found] = await bucket.file(objectPath).exists();
          if (!found) {
            return NextResponse.json({ error: MISSING_PHOTO_BOARD_IMAGE_MESSAGE }, { status: 400 });
          }
        }
        photoBoardForSave = sanitizedBoard.photoBoard;
        prunePhotoBoardImages = true;
      } else {
        photoBoardForSave = existingProfile.photoBoard;
      }
    }

    // 🔄 プロフィール保存
    // undefined = 未更新（既存維持）。"" / [] / null = 明示的な空。false は settings に残す。
    // photos は clearPhotos を明示した空配列のみ全削除。apps は sanitize 済みを後付け。
    const incomingProfile = profile as Record<string, unknown>;
    const cleanedProfile = omitUndefined({
      name: pickString(incomingProfile, 'name', existingProfile.name),
      title: pickString(incomingProfile, 'title', existingProfile.title),
      bio: pickString(incomingProfile, 'bio', existingProfile.bio),
      calendarEvents: hasOwn(incomingProfile, 'calendarEvents')
        ? pickArray(incomingProfile, 'calendarEvents', existingProfile.calendarEvents)
        : existingProfile.calendarEvents,
      calendarPerformances: existingProfile.calendarPerformances,
      photos: Array.isArray(profile.photos) ? profile.photos : existingProfile.photos ?? [],
      youtubeChannelId: pickString(incomingProfile, 'youtubeChannelId', existingProfile.youtubeChannelId),
      instagramPostUrl: pickString(incomingProfile, 'instagramPostUrl', existingProfile.instagramPostUrl),
      xUsername: pickString(incomingProfile, 'xUsername', existingProfile.xUsername),
      tiktokUrls: pickArray<string>(incomingProfile, 'tiktokUrls', existingProfile.tiktokUrls),
      youtubeMode: profile.youtubeMode ?? existingProfile.youtubeMode ?? 'latest',
      youtubeDescription: youtubeDescription?.trim() ?? existingProfile.youtubeDescription ?? '',
      manualYouTubeUrls: pickArray<string>(
        incomingProfile,
        'manualYouTubeUrls',
        existingProfile.manualYouTubeUrls
      ),
      facebookUrl: pickString(incomingProfile, 'facebookUrl', existingProfile.facebookUrl),
      facebookUsername: pickString(incomingProfile, 'facebookUsername', existingProfile.facebookUsername),
      bannerLinks: pickArray(incomingProfile, 'bannerLinks', existingProfile.bannerLinks),
      customLinks: pickArray(incomingProfile, 'customLinks', existingProfile.customLinks),
      emailForContact: pickString(incomingProfile, 'emailForContact', existingProfile.emailForContact),
      settings: mergedSettings,
      productGallery: galleryForSave,
      productGallerySettings: settingsForSave,
      baseProducts: baseProductsForSave,
      baseProductsSettings: baseProductsSettingsForSave,
      storesProducts: storesProductsForSave,
      storesProductsSettings: storesProductsSettingsForSave,
      works: sendsWorks ? works : undefined,
      snsLinks,
      faq: sendsFaq ? faq : undefined,
      countdowns: sendsCountdowns ? countdowns : undefined,
      galleryPro,
      musicPro,
      serviceMenu,
      music,
      photoBoard: photoBoardForSave,
      calendarPro: calendarProForSave,
    });

    cleanedProfile.apps = appsForSave;
    const stamp = nextContentStamp(existingProfile, cleanedProfile);
    const existingStamp = readContentUpdatedAtMs(existingProfile);
    if (stamp != null) cleanedProfile.contentUpdatedAtMs = stamp;
    else if (existingStamp != null) cleanedProfile.contentUpdatedAtMs = existingStamp;

    if (process.env.NODE_ENV !== 'production') {
      console.log('[user POST] cleanedProfile.apps.length before Firestore', appsForSave.length);
    }

    const missingPhoto = await missingNewOwnedPhoto(uid, bucket.name, beforePhotos, cleanedProfile.photos);
    if (missingPhoto) {
      return NextResponse.json({ error: missingPhoto }, { status: 400 });
    }

    const result = await updateActiveUser(uid, async (tx, current) => {
      // 外部確認・画像処理をやり直さず、古いプロフィールを基にした結果は保存しない。
      if (!isDeepStrictEqual(current.get('profile'), userDoc.get('profile'))) {
        return NextResponse.json({ error: 'プロフィールが更新されました。再読み込みしてお試しください。' }, { status: 409 });
      }
      // 復元した非表示の配置は保存するが、編集画面と同じく無料枠には含めない。
      const access = { photoBoardVisible: boardAccess.show, calendarProVisible: calendarAccess.show };
      const before = filterSectionOrderByAccess(placedBlocks(existingPlacement), access);
      const after = filterSectionOrderByAccess(placedBlocks(mergedSettings), access);
      const denied = await checkProAccess(tx, current, placementRequiresPro(before, after));
      if (denied) return denied;
      if (hasOwn(incomingProfile, 'calendarEvents')) {
        const error = calendarStorageError(current, existingProfile, { ...existingProfile, ...cleanedProfile });
        if (error) return NextResponse.json({ error }, { status: 400 });
      }
      if (isDeepStrictEqual(cleanedProfile.calendarEvents, existingProfile.calendarEvents)) delete cleanedProfile.calendarEvents;
      delete cleanedProfile.calendarPerformances;
      if (design) cleanedProfile.design = design.value;
      updateProfileFields(tx, current.ref, cleanedProfile);
      if (removeGallery) tx.update(current.ref, 'profile.galleryPro', FieldValue.delete());
      if (removeMusicPro) tx.update(current.ref, 'profile.musicPro', FieldValue.delete());
      if (removeMusic) tx.update(current.ref, 'profile.music', FieldValue.delete());
      if (removeMenu) tx.update(current.ref, 'profile.serviceMenu', FieldValue.delete());
      if (hasOwn(existingProfile.settings ?? {}, 'showLiveCalendar')) {
        tx.update(current.ref, 'profile.settings.showLiveCalendar', FieldValue.delete());
      }
    });
    if (result instanceof NextResponse) return result;
    await finishUploads();
    if (galleryForSave) {
      const removedImages = removedProductImagePaths(
        existingProfile.productGallery,
        galleryForSave,
        uid,
        bucket.name
      );
      await Promise.all(
        removedImages.map(async (objectPath) => {
          if (!isSafeProductGalleryObject(uid, objectPath)) return;
          await bucket.file(objectPath).delete({ ignoreNotFound: true }).catch((deleteErr: unknown) => {
            console.error(
              'product gallery image delete failed:',
              deleteErr instanceof Error ? deleteErr.name : 'error'
            );
          });
        })
      );
    }
    if (prunePhotoBoardImages || galleryPro || removeGallery || serviceMenu || removeMenu || musicPro || removeMusicPro || music || removeMusic) {
      const removedBoardImages = [
        ...(musicPro || removeMusicPro ? removedPhotoBoardImagePaths(
          { items: musicProImages(existingProfile.musicPro) }, { items: musicProImages(musicPro) }, uid, bucket.name) : []),
        ...(music || removeMusic ? removedPhotoBoardImagePaths(
          { items: [existingProfile.music] }, { items: [music] }, uid, bucket.name) : []),
        ...(prunePhotoBoardImages ? removedPhotoBoardImagePaths(existingProfile.photoBoard, photoBoardForSave, uid, bucket.name) : []),
        ...(galleryPro || removeGallery ? removedPhotoBoardImagePaths(existingProfile.galleryPro, galleryPro, uid, bucket.name) : []),
        ...(serviceMenu || removeMenu ? removedPhotoBoardImagePaths(existingProfile.serviceMenu, serviceMenu, uid, bucket.name) : []),
      ];
      if (removedBoardImages.length > 0) {
        try {
          const fresh = await userRef.get();
          const board = fresh.get('profile.photoBoard');
          const gallery = fresh.get('profile.galleryPro');
          const menu = fresh.get('profile.serviceMenu');
          const musicImages = { items: [fresh.get('profile.music'), ...musicProImages(fresh.get('profile.musicPro'))] };
          await Promise.all(
            [...new Set(removedBoardImages)].map(async (objectPath) => {
              if (photoBoardGcAction(uid, objectPath, board, bucket.name, gallery, menu, musicImages) !== 'orphan') return;
              await bucket.file(objectPath).delete({ ignoreNotFound: true });
            })
          );
        } catch (deleteErr: unknown) {
          console.error('photo board image delete failed:', deleteErr instanceof Error ? deleteErr.name : 'error');
          await Promise.allSettled(removedBoardImages.map(path => schedulePhotoBoardRetention(uid, path)));
        }
      }
    }
    const listed = await noteUserListing(uid);
    if (listed && listingPhotoChanged(beforePhotos, cleanedProfile.photos)) {
      invalidateListingAfterPhotoChange();
    }
    await retainReplacedPhotos(uid, bucket.name, beforePhotos, cleanedProfile.photos);
    return NextResponse.json({
      message: 'User profile updated',
      design: design?.display,
      apps: appsForSave,
      ...(galleryForSave ? { productGallery: galleryForSave } : {}),
      ...(settingsForSave ? { productGallerySettings: settingsForSave } : {}),
      ...(baseProductsForSave ? { baseProducts: baseProductsForSave } : {}),
      ...(baseProductsSettingsForSave ? { baseProductsSettings: baseProductsSettingsForSave } : {}),
      ...(storesProductsForSave ? { storesProducts: storesProductsForSave } : {}),
      ...(storesProductsSettingsForSave ? { storesProductsSettings: storesProductsSettingsForSave } : {}),
      ...(galleryPro ? { galleryPro } : {}),
      ...(musicPro ? { musicPro } : {}),
      ...(music ? { music } : {}),
      ...(serviceMenu ? { serviceMenu } : {}),
      ...(prunePhotoBoardImages ? { photoBoard: photoBoardForSave } : {}),
      ...(calendarProForSave ? { calendarPro: calendarProForSave } : {}),
    });
  } catch (err) {
    const response = imageUploadResponse(err);
    if (response) return response;
    console.error('profile save failed:', err instanceof Error ? err.name : 'error');
    return NextResponse.json({ error: 'Firestore保存に失敗しました' }, { status: 500 });
  } finally {
    await Promise.all(pendingUploads.map((path) => discardUpload(bucket.file(path))));
  }
});
// --- PATCH: SNSボタンだけ保存 ---
// --- PATCH: 一部フィールドの更新（SNSボタンやカレンダーなど） ---
export async function PATCH(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const uid = url.pathname.split('/').pop(); // /api/user/[uid] の uid を取得

    if (!uid) {
      return NextResponse.json({ error: 'uidが指定されていません' }, { status: 400 });
    }

    const sessionUid = await resolveSessionUid(req);
    if (sessionUid instanceof NextResponse) return sessionUid;
    if (!sessionUid || sessionUid !== uid) {
      return NextResponse.json({ error: '権限がありません' }, { status: 403 });
    }

    const body = await req.json();
    const updates: any = {};

    if (Array.isArray(body.customLinks)) {
      if (!updates.profile) updates.profile = {};
      updates.profile.customLinks = body.customLinks.filter(
        (link: { label?: string; url?: string }) => link.label && link.url
      );
    }

    if (hasOwn(body.profile ?? {}, 'calendarEvents') &&
        (!Array.isArray(body.profile.calendarEvents) || !validLegacyCalendarInput(body.profile.calendarEvents))) {
      return NextResponse.json({ error: '手動予定の形式を確認してください。' }, { status: 400 });
    }
    if (Array.isArray(body.profile?.calendarEvents)) {
      const cleaned = body.profile.calendarEvents
        .filter((e: any) => typeof e === 'object' && e.date && Array.isArray(e.events))
        .map((e: any) => ({
          date: String(e.date),
          events: e.events.map(String),
        }));

      if (!updates.profile) updates.profile = {};
      updates.profile.calendarEvents = cleaned;
    }

    const action = body.calendarAction;
    const addition = action?.type === 'add' || action?.type === 'edit'
      ? manualCalendarEvent(action.event, action.type === 'add' ? randomUUID() : action.id) : null;
    if (action && (!['add', 'edit', 'delete', 'deleteLegacy'].includes(action.type) ||
        (['add', 'edit'].includes(action.type) && !addition) ||
        (['edit', 'delete'].includes(action.type) && (typeof action.id !== 'string' || !/^[a-f0-9-]{36}$/.test(action.id))))) {
      return NextResponse.json({ error: '公演情報またはリンクURLを確認してください。' }, { status: 400 });
    }
    if (!action && Object.keys(updates).length === 0) {
      return NextResponse.json({ error: '更新項目がありません' }, { status: 400 });
    }

    const result = await updateActiveUser(uid, (tx, user) => {
      const stored = user.get('profile');
      const existingProfile = stored && typeof stored === 'object' ? stored : {};
      if (isOnboardingBlocked(existingProfile)) {
        return NextResponse.json({ error: '初期設定の完了前はプロフィールを保存できません' }, { status: 403 });
      }
      if (action) {
        updates.profile = { ...updates.profile };
        if (action.type === 'deleteLegacy') {
          const rows = legacyCalendarRows(existingProfile.calendarEvents);
          const row = rows[action.row];
          if (!row || row.date !== action.date || row.events[action.index] !== action.title ||
              !Number.isInteger(action.row) || !Number.isInteger(action.index)) {
            return NextResponse.json({ error: '予定が変更されました。' }, { status: 409 });
          }
          row.events.splice(action.index, 1);
          updates.profile.calendarEvents = rows.filter((entry) => entry.events.length);
        } else {
          const events = Array.isArray(existingProfile.calendarPerformances) ? existingProfile.calendarPerformances : [];
          if (action.type === 'edit' && !events.some((entry: { id?: string }) => entry.id === action.id)) {
            return NextResponse.json({ error: '予定が見つかりません。' }, { status: 404 });
          }
          updates.profile.calendarPerformances = action.type === 'add' ? [...events, addition] :
            action.type === 'edit' ? events.map((entry: { id?: string }) => entry.id === action.id ? addition : entry) :
              events.filter((entry: { id?: string }) => entry.id !== action.id);
        }
      }
      const fields = { ...updates.profile };
      const next = { ...existingProfile, ...fields };
      if ('calendarEvents' in fields || 'calendarPerformances' in fields) {
        const error = calendarStorageError(user, existingProfile, next);
        if (error) return NextResponse.json({ error }, { status: 400 });
      }
      for (const key of ['calendarEvents', 'calendarPerformances']) {
        if (isDeepStrictEqual(fields[key], existingProfile[key]) ||
            (fields[key]?.length === 0 && existingProfile[key] == null)) delete fields[key];
      }
      if (!Object.keys(fields).length) return false;
      const stamp = nextContentStamp(existingProfile, next);
      updateProfileFields(tx, user.ref, {
        ...fields,
        ...(stamp != null ? { contentUpdatedAtMs: stamp } : {}),
      });
    });
    if (result instanceof NextResponse) return result;
    if (result !== false) await noteUserListing(uid);

    return NextResponse.json({ message: 'プロフィールの一部を更新しました' });
  } catch (err) {
    console.error('❌ PATCHエラー:', err);
    return NextResponse.json({ error: 'PATCHエラーが発生しました' }, { status: 500 });
  }
}

