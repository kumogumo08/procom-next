import { NextRequest, NextResponse } from 'next/server';
import { bucket } from '@/lib/firebase-admin';
import { v4 as uuidv4 } from 'uuid';
import { verifySessionFromCookies } from '@/lib/session';

export async function POST(req: NextRequest) {
  // ✅ セッション確認
  const session = await verifySessionFromCookies();
  if (!session?.uid) {
    return NextResponse.json({ error: '未ログインです' }, { status: 401 });
  }

  try {
    const { base64 } = await req.json();

    if (!base64 || typeof base64 !== 'string' || !base64.startsWith('data:image/')) {
      return NextResponse.json({ error: '画像のbase64データが不正です' }, { status: 400 });
    }

    const mimeMatch = base64.match(/^data:image\/(png|jpeg|jpg);base64,/);
    const extension = mimeMatch?.[1] ?? 'jpg'; // fallbackでjpg
    const base64Data = base64.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');

    const filename = `photos/${session.uid}/${uuidv4()}.${extension}`;
    const file = bucket.file(filename);
    const token = process.env.PROCOM_DEVELOPMENT === '1' ? uuidv4() : null;

    await file.save(buffer, {
      metadata: {
        contentType: `image/${extension}`,
        ...(token ? { metadata: { firebaseStorageDownloadTokens: token } } : {}),
      },
      ...(token ? {} : { public: true }),
    });

    const publicUrl = token
      ? `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(filename)}?alt=media&token=${token}`
      : `https://storage.googleapis.com/${bucket.name}/${filename}`;
    return NextResponse.json({ url: publicUrl });
  } catch (err: any) {
    console.error('🔥 アップロード失敗:', err?.message || err);
    return NextResponse.json({ error: 'アップロード失敗' }, { status: 500 });
  }
}
