import { limitImageRequest, discardUpload, IMAGE_COUNT_ERROR, ImageUploadError, imageUploadResponse, PROFILE_IMAGE_BODY_BYTES, PROFILE_IMAGE_MAX_BYTES, PROFILE_IMAGE_MAX_COUNT, readBase64Image, readImageJson, validateImage } from '@/lib/imageUpload';
import { reserveImageUploads } from '@/lib/imageUploadRate';
// app/api/uploadPhotos/route.ts
export const runtime = 'nodejs'; // ⬅️ 必ず入れる！

import { NextRequest, NextResponse } from 'next/server';
import { bucket } from '@/lib/firebase';
import { schedulePhotoRetention } from '@/lib/photoGc';
import { rejectIfSuspended } from '@/lib/accountSuspensionGuard';
import { resolveSessionUid } from '@/lib/session';
import { v4 as uuidv4 } from 'uuid';

export const POST = limitImageRequest(PROFILE_IMAGE_BODY_BYTES, async function (req: NextRequest) {
  const uid = await resolveSessionUid(req);
  if (uid instanceof NextResponse) return uid;

  if (!uid) {
    return NextResponse.json({ error: '未ログインです' }, { status: 401 });
  }
  const suspended = await rejectIfSuspended(uid);
  if (suspended) return suspended;

  try {
    const body = await readImageJson(req, PROFILE_IMAGE_BODY_BYTES);
    const base64Images = body?.base64Images;

    if (!Array.isArray(base64Images) || base64Images.length === 0) {
      return NextResponse.json({ error: '画像配列が不正です' }, { status: 400 });
    }

    if (base64Images.length > PROFILE_IMAGE_MAX_COUNT) throw new ImageUploadError(413, IMAGE_COUNT_ERROR);
    await reserveImageUploads(uid, base64Images.length);
    const images = [];
    for (const value of base64Images) {
      const { bytes, contentType } = readBase64Image(value, PROFILE_IMAGE_MAX_BYTES);
      const { ext } = await validateImage(bytes, contentType);
      images.push({ buffer: bytes, contentType, ext });
    }

    const urls: string[] = [];
    for (const { buffer, contentType, ext } of images) {
      const fileName = `photos/${uid}/${uuidv4()}.${ext}`;
      const token = uuidv4();
      const file = bucket.file(fileName);

      try {
        await file.save(buffer, {
          resumable: false,
          metadata: {
            contentType,
            metadata: { firebaseStorageDownloadTokens: token },
          },
        });

        await schedulePhotoRetention(uid, fileName);

        const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(fileName)}?alt=media&token=${token}`;
        urls.push(url);
      } catch (imgErr: unknown) {
        await discardUpload(file);
        console.error('profile image save failed:', imgErr instanceof Error ? imgErr.name : 'error');
      }
    }

    if (urls.length === 0) {
      return NextResponse.json({ error: '画像の解析または保存に失敗しました' }, { status: 400 });
    }

    return NextResponse.json({ urls });
  } catch (err: unknown) {
    const response = imageUploadResponse(err);
    if (response) return response;
    console.error('profile upload failed:', err instanceof Error ? err.name : 'error');
    return NextResponse.json({ error: '画像アップロードに失敗しました' }, { status: 500 });
  }
});

