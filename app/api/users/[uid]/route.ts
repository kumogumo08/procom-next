import { NextRequest, NextResponse } from 'next/server';
import { noteUserListing } from '@/lib/listing/firestoreListing';
import { nextContentStamp } from '@/lib/profileContent';
import { updateActiveUser } from '@/lib/accountSuspensionGuard';
import { clampPhotoView, readPhotoView } from '@/lib/photoPosition';
import { resolveSessionUid } from '@/lib/session';

/** リポジトリ内に fetch 呼び出し元なし。/api/user/[uid] へ統合済みなら削除候補 */
export async function POST(req: NextRequest, props: { params: Promise<{ uid: string }> }) {
  const sessionUid = await resolveSessionUid(req);
  if (sessionUid instanceof NextResponse) return sessionUid;
  if (!sessionUid) {
    return NextResponse.json({ error: 'ログインが必要です' }, { status: 401 });
  }

  const params = await props.params;
  const { uid } = params;

  if (sessionUid !== uid) {
    return NextResponse.json({ error: '権限がありません' }, { status: 403 });
  }

  const data = await req.json();

  if (!data.profile || typeof data.profile !== 'object') {
    return NextResponse.json({ error: 'プロフィールデータが無効です' }, { status: 400 });
  }

  // 写真のバリデーション
  if (Array.isArray(data.profile.photos)) {
    for (const photo of data.profile.photos) {
      if (
        !photo ||
        typeof photo.url !== 'string' ||
        !photo.url.startsWith('https://')
      ) {
        return NextResponse.json({ error: '写真データが不正です' }, { status: 400 });
      }
      if (photo.view == null) {
        delete photo.view;
      } else {
        const parsed = readPhotoView(photo.view);
        if (!parsed.ok || !parsed.view) {
          return NextResponse.json({ error: '写真の表示設定が不正です' }, { status: 400 });
        }
        photo.view = clampPhotoView(parsed.view);
      }
    }
  }

  try {
    const result = await updateActiveUser(uid, (tx, user) => {
      const profile = user.get('profile');
      const nextPhotos = data.profile.photos;
      const stamp = nextContentStamp(profile, { ...profile, photos: nextPhotos });
      tx.update(user.ref, {
        'profile.photos': nextPhotos,
        ...(stamp != null ? { 'profile.contentUpdatedAtMs': stamp } : {}),
      });
    });
    if (result instanceof NextResponse) return result;
    await noteUserListing(uid);

    return NextResponse.json({ message: 'Firebaseに保存しました', uid });
  } catch (error: any) {
    console.error('Firestore保存エラー:', error.message || error);
    return NextResponse.json({ error: '保存に失敗しました' }, { status: 500 });
  }
}

