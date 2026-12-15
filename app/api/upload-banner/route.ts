import { limitImageRequest, MULTIPART_OVERHEAD, discardUpload, imageUploadResponse, readImageFile, validateImage } from '@/lib/imageUpload';
import { reserveImageUploads } from '@/lib/imageUploadRate';
import { NextRequest, NextResponse } from 'next/server';
import { getStorage } from 'firebase-admin/storage';
import { v4 as uuidv4 } from 'uuid';
import { initializeFirebaseAdmin } from '@/lib/firebase';
import { rejectIfSuspended } from '@/lib/accountSuspensionGuard';
import { resolveVerifiedSession } from '@/lib/session';

const BANNER_IMAGE_MAX_BYTES = 3 * 1024 * 1024;

initializeFirebaseAdmin();
const bucket = getStorage().bucket();

export const POST = limitImageRequest(BANNER_IMAGE_MAX_BYTES + MULTIPART_OVERHEAD, async function (req: NextRequest) {
  const session = await resolveVerifiedSession(req);
  if (session instanceof NextResponse) return session;
  if (!session?.uid) {
    return NextResponse.json({ error: '未ログインです' }, { status: 401 });
  }
  const suspended = await rejectIfSuspended(session.uid);
  if (suspended) return suspended;

  let uploadedPath = '';
  try {
    const file = await readImageFile(req, BANNER_IMAGE_MAX_BYTES);
    const buffer = Buffer.from(await file.arrayBuffer());
    await reserveImageUploads(session.uid);
    const { ext } = await validateImage(buffer, file.type);

    const filename = `banners/${session.uid}/${uuidv4()}.${ext}`;
    const storageFile = bucket.file(filename);
    const token = process.env.PROCOM_DEVELOPMENT === '1' ? uuidv4() : null;

    uploadedPath = filename;
    await storageFile.save(buffer, {
      resumable: false,
      metadata: {
        contentType: file.type,
        ...(token ? { metadata: { firebaseStorageDownloadTokens: token } } : {}),
      },
      ...(token ? {} : { public: true }),
    });

    const imageUrl = token
      ? `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(filename)}?alt=media&token=${token}`
      : `https://storage.googleapis.com/${bucket.name}/${filename}`;
    return NextResponse.json({ imageUrl });
  } catch (err) {
    if (uploadedPath) await discardUpload(bucket.file(uploadedPath));
    const response = imageUploadResponse(err);
    if (response) return response;
    console.error('banner upload failed:', err instanceof Error ? err.name : 'error');
    return NextResponse.json({ error: '画像アップロードに失敗しました' }, { status: 500 });
  }
});
