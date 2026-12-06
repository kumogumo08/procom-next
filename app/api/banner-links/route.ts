// app/api/banner-links/route.ts

import { NextRequest, NextResponse } from 'next/server';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { readSessionUid, resolveVerifiedSession } from '@/lib/session';
import { initializeFirebaseAdmin } from '@/lib/firebase';
import { noteUserListing } from '@/lib/listing/firestoreListing';
import { readUserSuspended } from '@/lib/accountSuspension';
import { updateActiveUser } from '@/lib/accountSuspensionGuard';
import { isOnboardingBlocked } from '@/lib/onboarding';
import { nextContentStamp } from '@/lib/profileContent';
import { canReadBannerLinks } from '@/lib/bannerVisibility';

export const runtime = 'nodejs'; // ✅ Edge Runtime対策

initializeFirebaseAdmin();
const db = getFirestore();
const bucket = getStorage().bucket();

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const uid = searchParams.get('uid');

  if (!uid) {
    return NextResponse.json({ error: 'uidが指定されていません' }, { status: 400 });
  }

  const doc = await db.collection('users').doc(uid).get();
  if (!doc.exists) {
    return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
  }

  const data = doc.data();
  if (data?.deletionPending === true || readUserSuspended(data)) {
    return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
  }
  const settings = data?.profile?.settings ?? {};
  const blocked = isOnboardingBlocked(data?.profile);
  let isOwner = false;
  // Cookie の UID は照会を省くための絞り込みにだけ使い、本人判定は検証後に行う。
  if (blocked || (!canReadBannerLinks(settings) && (await readSessionUid(req)) === uid)) {
    const session = await resolveVerifiedSession(req);
    if (blocked && session instanceof NextResponse) return session;
    isOwner = !(session instanceof NextResponse) && session?.uid === uid;
    if (blocked && !isOwner) {
      return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
    }
  }

  return NextResponse.json(
    {
      settings,
      ...(canReadBannerLinks(settings, isOwner) ? { bannerLinks: data?.profile?.bannerLinks ?? [] } : {}),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export async function POST(req: NextRequest) {
  const session = await resolveVerifiedSession(req);
  if (session instanceof NextResponse) return session;
  if (!session?.uid) {
    return NextResponse.json({ error: '未認証' }, { status: 401 });
  }

  const body = await req.json();
  const { bannerLinks, showBanners } = body; // ✅ showBannersを取得

  if (!Array.isArray(bannerLinks)) {
    return NextResponse.json({ error: '不正なリクエスト' }, { status: 400 });
  }

  const stamp = await updateActiveUser(session.uid, (tx, user) => {
    const existingProfile = user.get('profile') || {};
    const visible = showBanners ?? true;
    const nextProfile = {
      ...existingProfile,
      bannerLinks,
      settings: { ...existingProfile.settings, showBanners: visible },
    };
    const stamp = nextContentStamp(existingProfile, nextProfile);
    tx.update(user.ref, {
      'profile.bannerLinks': bannerLinks,
      'profile.settings.showBanners': visible,
      ...(stamp != null ? { 'profile.contentUpdatedAtMs': stamp } : {}),
    });
    return stamp;
  });
  if (stamp instanceof NextResponse) return stamp;
  if (stamp != null) await noteUserListing(session.uid);

  return NextResponse.json({ success: true });
}

