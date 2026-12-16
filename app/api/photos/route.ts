import { isDeepStrictEqual } from 'node:util';
// app/api/photos/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { bucket, db } from '@/lib/firebase-admin';
import { noteUserListing } from '@/lib/listing/firestoreListing';
import { invalidateListingAfterPhotoChange } from '@/lib/listing/listingCache';
import { listingPhotoChanged } from '@/lib/ownedPhotoPath';
import { missingNewOwnedPhoto, retainReplacedPhotos } from '@/lib/photoGc';
import { nextContentStamp } from '@/lib/profileContent';
import { updateActiveUser } from '@/lib/accountSuspensionGuard';
import { clampPhotoView, readPhotoView } from '@/lib/photoPosition';
import { resolveSessionUid } from '@/lib/session';

/** レガシー互換。呼び出し元が無い場合は削除可（PhotoSlider 等は /api/uploadPhotos + /api/user/[uid] を使用） */
export async function POST(req: NextRequest) {
  try {
    const sessionUid = await resolveSessionUid(req);
    if (sessionUid instanceof NextResponse) return sessionUid;
    if (!sessionUid) {
      return NextResponse.json({ error: 'ログインが必要です' }, { status: 401 });
    }

    const body = await req.json();
    const { uid, photos } = body;

    if (!uid || typeof uid !== 'string' || !Array.isArray(photos)) {
      return NextResponse.json({ error: 'uidとphotosが必要です' }, { status: 400 });
    }

    if (sessionUid !== uid) {
      return NextResponse.json({ error: '権限がありません' }, { status: 403 });
    }

    for (const p of photos) {
      if (!p || typeof p !== 'object') {
        return NextResponse.json({ error: '写真データの形式が不正です' }, { status: 400 });
      }
      const url = (p as { url?: unknown }).url;
      if (typeof url !== 'string' || !url.startsWith('https://')) {
        return NextResponse.json({ error: '写真URLが不正です' }, { status: 400 });
      }
      const pos = (p as { position?: unknown }).position;
      if (pos !== undefined && (typeof pos !== 'number' || Number.isNaN(pos))) {
        return NextResponse.json({ error: 'position が不正です' }, { status: 400 });
      }
      const parsed = readPhotoView((p as { view?: unknown }).view);
      if (!parsed.ok) {
        return NextResponse.json({ error: '写真の表示設定が不正です' }, { status: 400 });
      }
    }

    const userRef = db.collection('users').doc(uid);
    const existingSnap = await userRef.get();
    const nextPhotos = photos.map((p: { url: string; position?: number; view?: unknown }) => {
      const parsed = readPhotoView(p.view);
      const view = parsed.ok ? parsed.view : undefined;
      return {
        url: p.url,
        ...(typeof p.position === 'number' && !Number.isNaN(p.position)
          ? { position: Math.min(100, Math.max(0, p.position)) }
          : {}),
        ...(view ? { view: clampPhotoView(view) } : {}),
      };
    });
    const beforePhotos = existingSnap.get('profile.photos');
    const missingPhoto = await missingNewOwnedPhoto(uid, bucket.name, beforePhotos, nextPhotos);
    if (missingPhoto) {
      return NextResponse.json({ error: missingPhoto }, { status: 400 });
    }
    const result = await updateActiveUser(uid, (tx, user) => {
      if (!isDeepStrictEqual(user.get('profile.photos'), beforePhotos)) {
        return NextResponse.json({ error: '写真が更新されました。再読み込みしてお試しください。' }, { status: 409 });
      }
      const profile = user.get('profile');
      const stamp = nextContentStamp(profile, { ...profile, photos: nextPhotos });
      tx.update(user.ref, {
        'profile.photos': nextPhotos,
        ...(stamp != null ? { 'profile.contentUpdatedAtMs': stamp } : {}),
      });
    });
    if (result instanceof NextResponse) return result;
    const listed = await noteUserListing(uid);
    if (listed && listingPhotoChanged(beforePhotos, nextPhotos)) {
      invalidateListingAfterPhotoChange();
    }
    await retainReplacedPhotos(uid, bucket.name, beforePhotos, nextPhotos);

    return NextResponse.json({ message: '✅ Firestoreに保存されました' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('🔥 保存失敗:', message);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}
