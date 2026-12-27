import { musicProImages } from './musicPro';
import { limitImageRequest, MULTIPART_OVERHEAD, discardUpload, imageUploadResponse, readImageFile, validateImage } from '@/lib/imageUpload';
import { reserveImageUploads } from '@/lib/imageUploadRate';
import { NextRequest, NextResponse } from 'next/server';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { v4 as uuidv4 } from 'uuid';
import { initializeFirebaseAdmin } from '@/lib/firebase';
import { rejectIfSuspended } from '@/lib/accountSuspensionGuard';
import { resolveVerifiedSession } from '@/lib/session';
import { inspectProductImage, PRODUCT_IMAGE_MAX_BYTES } from '@/lib/productGallery';
import {
  canonicalPhotoBoardImageUrl,
  isSafePhotoBoardObject,
  parseOwnedPhotoBoardImage,
  PHOTO_BOARD_FOLDER,
  photoBoardGcAction,
} from '@/lib/photoBoard';
import { readPhotoBoardAccess } from '@/lib/photoBoardAccessServer';
import { schedulePhotoBoardRetention } from '@/lib/photoGc';

type ImageSource = 'PhotoBoard' | 'Music';

initializeFirebaseAdmin();
const db = getFirestore();
const bucket = getStorage().bucket();

async function ownerUid(req: NextRequest, source: ImageSource): Promise<string | NextResponse> {
  const session = await resolveVerifiedSession(req);
  if (session instanceof NextResponse) return session;
  if (!session?.uid) {
    return NextResponse.json({ error: '未ログインです' }, { status: 401 });
  }
  const suspended = await rejectIfSuspended(session.uid);
  if (suspended) return suspended;
  // 呼び出し元のルートで固定する。リクエストから権限を選ばせない。
  if (source === 'Music') return session.uid;
  const access = await readPhotoBoardAccess(session.uid);
  if (!access.edit) {
    return NextResponse.json({ error: '権限がありません' }, { status: 403 });
  }
  return session.uid;
}

export function blockImageHandlers(source: ImageSource) {
  const POST = limitImageRequest(PRODUCT_IMAGE_MAX_BYTES + MULTIPART_OVERHEAD,
    (req: NextRequest) => upload(req, source));
  const DELETE = (req: NextRequest) => remove(req, source);
  return { POST, DELETE };
}

async function upload(req: NextRequest, source: ImageSource) {
  const uid = await ownerUid(req, source);
  if (uid instanceof NextResponse) return uid;

  let uploadedPath = '';
  try {
    const file = await readImageFile(req, PRODUCT_IMAGE_MAX_BYTES);
    const buffer = Buffer.from(await file.arrayBuffer());
    const inspected = inspectProductImage(file.type, buffer);
    if (!inspected.ok) {
      return NextResponse.json({ error: inspected.error }, { status: 400 });
    }
    await reserveImageUploads(uid);
    await validateImage(buffer, file.type);

    const objectPath = `${PHOTO_BOARD_FOLDER}/${uid}/${uuidv4()}.${inspected.ext}`;
    if (!isSafePhotoBoardObject(uid, objectPath)) {
      return NextResponse.json({ error: '画像を保存できません' }, { status: 400 });
    }
    const token = uuidv4();
    uploadedPath = objectPath;
    await bucket.file(objectPath).save(buffer, {
      resumable: false,
      metadata: {
        contentType: inspected.contentType,
        metadata: { firebaseStorageDownloadTokens: token },
      },
    });

    const imageUrl = canonicalPhotoBoardImageUrl(
      `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(objectPath)}?alt=media&token=${token}`,
      uid,
      bucket.name
    );
    if (!imageUrl) {
      await discardUpload(bucket.file(objectPath));
      return NextResponse.json({ error: '画像を保存できません' }, { status: 500 });
    }
    try {
      await schedulePhotoBoardRetention(uid, objectPath);
    } catch (scheduleErr: unknown) {
      console.error(
        'photo board retention schedule failed:',
        scheduleErr instanceof Error ? scheduleErr.name : 'error'
      );
      await discardUpload(bucket.file(objectPath));
      return NextResponse.json({ error: '画像を保存できません' }, { status: 500 });
    }
    return NextResponse.json({ imageUrl });
  } catch (err: unknown) {
    if (uploadedPath) await discardUpload(bucket.file(uploadedPath));
    const response = imageUploadResponse(err);
    if (response) return response;
    console.error('photo board upload failed:', err instanceof Error ? err.name : 'error');
    return NextResponse.json({ error: '画像アップロードに失敗しました' }, { status: 500 });
  }
}

/** 保存済みプロフィールが参照していない、本人の PHOTO BOARD 画像だけを消す。 */
async function remove(req: NextRequest, source: ImageSource) {
  const uid = await ownerUid(req, source);
  if (uid instanceof NextResponse) return uid;

  const body = (await req.json().catch(() => null)) as { imageUrl?: unknown } | null;
  const parsed = parseOwnedPhotoBoardImage(body?.imageUrl, uid, bucket.name);
  if (!parsed || !isSafePhotoBoardObject(uid, parsed.objectPath)) {
    return NextResponse.json({ error: '画像を確認できません' }, { status: 400 });
  }

  const snap = await db.collection('users').doc(uid).get();
  const action = photoBoardGcAction(uid, parsed.objectPath, snap.get('profile.photoBoard'), bucket.name,
    snap.get('profile.galleryPro'), snap.get('profile.serviceMenu'), { items: [snap.get('profile.music'), ...musicProImages(snap.get('profile.musicPro'))] });
  if (action !== 'orphan') {
    return NextResponse.json({ kept: true });
  }

  await bucket.file(parsed.objectPath).delete({ ignoreNotFound: true });
  return NextResponse.json({ deleted: true });
}
