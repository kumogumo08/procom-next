import { NextRequest, NextResponse } from 'next/server';
import { getStorage } from 'firebase-admin/storage';
import { v4 as uuidv4 } from 'uuid';
import { initializeFirebaseAdmin } from '@/lib/firebase';
import { rejectIfSuspended } from '@/lib/accountSuspensionGuard';
import { resolveVerifiedSession } from '@/lib/session';

initializeFirebaseAdmin();
const bucket = getStorage().bucket();

export async function POST(req: NextRequest) {
  const session = await resolveVerifiedSession(req);
  if (session instanceof NextResponse) return session;
  if (!session?.uid) {
    return NextResponse.json({ error: '未ログインです' }, { status: 401 });
  }
  const suspended = await rejectIfSuspended(session.uid);
  if (suspended) return suspended;

  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'ファイルが無効です' }, { status: 400 });
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
    return NextResponse.json({ error: '対応していないファイル形式です' }, { status: 415 });
    }

    if (file.size > 3 * 1024 * 1024) {
    return NextResponse.json({ error: 'ファイルサイズが大きすぎます（4MB以下にしてください）' }, { status: 413 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const ext = file.type.split('/')[1]; // 'jpeg'など
    const filename = `banners/${session.uid}/${uuidv4()}.${ext}`;
    const storageFile = bucket.file(filename);
    const token = process.env.PROCOM_DEVELOPMENT === '1' ? uuidv4() : null;

    await storageFile.save(buffer, {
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
    console.error('❌ 画像アップロードエラー:', err);
    return NextResponse.json({ error: '画像アップロードに失敗しました' }, { status: 500 });
  }
}
