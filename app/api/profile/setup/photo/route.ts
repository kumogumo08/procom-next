import { limitImageRequest, base64BodyLimit, discardUpload, imageUploadResponse, readImageJson } from '@/lib/imageUpload';
import { NextRequest, NextResponse } from 'next/server';
import { bucket, db } from '@/lib/firebase';
import { retainReplacedPhotos } from '@/lib/photoGc';
import { assertRequiredProfile, commitSetup, readSetupActor, SetupHttpError, storeSetupImage } from '@/lib/onboardingSetupServer';
import { planSetupDraft, resolveSetupUid, SETUP_IMAGE_MAX_BYTES } from '@/lib/onboardingSetup';

export const runtime = 'nodejs';

/** 本人の Storage に追加する。既存オブジェクトは削除しない。 */
export const POST = limitImageRequest(base64BodyLimit(SETUP_IMAGE_MAX_BYTES), async function (req: NextRequest) {
  let createdPath = '';
  try {
    const uid = await readSetupActor(req, undefined);
    const body = await readImageJson(req, base64BodyLimit(SETUP_IMAGE_MAX_BYTES));
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: '入力内容が不正です' }, { status: 400 });
    }
    const record = body as Record<string, unknown>;
    const actor = resolveSetupUid(uid, record.uid);
    if (!actor.ok) throw new SetupHttpError(actor.status, actor.error);
    await assertRequiredProfile(uid);
    const stored = await storeSetupImage(uid, record.image);
    createdPath = stored.objectPath;
    const beforeSnap = await db.collection('users').doc(uid).get();
    const beforePhotos = beforeSnap.get('profile.photos');
    await commitSetup(uid, (profile) =>
      planSetupDraft({
        existingProfile: profile,
        sessionUid: uid,
        claimedUid: uid,
        bucketName: bucket.name,
        nameProvided: false,
        titleProvided: false,
        photoProvided: true,
        name: undefined,
        title: undefined,
        photoUrl: stored.url,
        photoExists: true,
      })
    );
    createdPath = '';
    await retainReplacedPhotos(uid, bucket.name, beforePhotos, [{ url: stored.url }]);
    return NextResponse.json({ ok: true, url: stored.url });
  } catch (error) {
    if (createdPath) {
      await discardUpload(bucket.file(createdPath));
    }
    const response = imageUploadResponse(error, 'photo');
    if (response) return response;
    if (error instanceof SetupHttpError) {
      return NextResponse.json({ error: error.message, field: error.field ?? 'photo' }, { status: error.status });
    }
    console.error('[profile setup photo]', error instanceof Error ? error.name : 'error');
    return NextResponse.json({ error: '画像の保存に失敗しました' }, { status: 500 });
  }
});
