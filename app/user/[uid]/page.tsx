export const runtime = 'nodejs';

import React from 'react';
import { ACCOUNT_SUSPENDED_PATH } from '@/lib/accountSuspension';
import { designForViewer } from '@/lib/profileDesignServer';
import { getAccountKindFromFirestore, getProfileFromFirestore, isPublicFanActivityPage, isSuspendedProfile, isWithdrawingProfile, readUserDoc } from '@/lib/getProfile';
import { canReadBannerLinks } from '@/lib/bannerVisibility';
import { isAuthUnavailable } from '@/lib/activeSession';
import { getLoggedInUid } from '@/lib/session';
import Header from '@/components/Headerlogin';
import UserPageNavHeader from '@/components/UserPageNavHeader';
import Footer from '@/components/Footer';
import Script from 'next/script';
import { coerceAppsFromFirestore } from '@/lib/appProjects';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { allowsSampleLinks, LIVE_SAMPLE_UID, sampleCalendarKind } from '@/lib/sampleLinkOwners';
import UserPageSectionsClient from '@/components/UserPageSectionsClient';
import { photoForClient, type ClientPhoto } from '@/lib/photoPosition';
import { filterSectionOrderByAccess, legacyPlacementOverride, resolveSectionOrder } from '@/lib/blockLayout';
import { FAN_ACCOUNT_KIND } from '@/lib/accountKind';
import { isOnboardingBlocked, isProfilePublicWithOnboarding, readOnboardingGate } from '@/lib/onboarding';
import {
  buildProfileDocumentTitle,
  buildProfileMetaDescription,
  isProfilePublic,
  visibleProfileBio,
} from '@/lib/userSeo';
import { resolveVerifiedBaseProducts, resolveVerifiedBaseShopUrl } from '@/lib/baseProductDns';
import { profileVideos } from '@/lib/musicProYouTubeServer';
import { photoBoardViewerAccess } from '@/lib/photoBoardAccess';
import { hasUnlimitedBlockPlacement, memberPhotoBoardEnabled, photoBoardProfileForViewer } from '@/lib/photoBoardAccessServer';
import { calendarProAccess, calendarProPlacementSettings, calendarProProfileForViewer } from '@/lib/calendarProAccess';
import { CALENDAR_TWITCASTING_FIELD, calendarTwitcastingEnabled, readCalendarTwitcasting } from '@/lib/calendarProTwitcastingStore';
import { calendarYouTubeEnabled } from '@/lib/calendarProYouTubeApi';
import { CALENDAR_YOUTUBE_FIELD, readCalendarYouTube } from '@/lib/calendarProYouTubeStore';
import { calendarTwitchEnabled } from '@/lib/calendarProTwitchApi';
import { CALENDAR_TWITCH_FIELD, readCalendarTwitch } from '@/lib/calendarProTwitchStore';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ uid: string }>;
}): Promise<Metadata> {
  const { uid } = await params;
  const profile = await getProfileFromFirestore(uid);
  if (profile == null) notFound();
  if (isWithdrawingProfile(profile) || isSuspendedProfile(profile) || isOnboardingBlocked(profile)) {
    return {
      title: 'Procom',
      description: 'このプロフィールは公開されていません',
      alternates: { canonical: `/user/${uid}` },
      robots: { index: false, follow: false },
      openGraph: {
        title: 'Procom',
        description: 'このプロフィールは公開されていません',
        url: `https://procom.jp/user/${uid}`,
        siteName: 'Procom',
        images: [{ url: 'https://procom.jp/og-image.jpg', width: 1200, height: 630, alt: 'Procom' }],
        type: 'website',
      },
      twitter: {
        card: 'summary_large_image',
        title: 'Procom',
        description: 'このプロフィールは公開されていません',
        images: ['https://procom.jp/og-image.jpg'],
      },
    };
  }
  const name = profile?.name || 'Procomユーザー';
  const pageTitle = buildProfileDocumentTitle(profile?.name, profile?.title);
  const description = buildProfileMetaDescription(profile?.name, profile?.title, visibleProfileBio(profile));
  const photoUrl =
    profile?.photos?.[0]?.url || 'https://procom.jp/og-image.jpg';
  const isPublic = isProfilePublic(profile);

  return {
    title: pageTitle,
    description,
    alternates: {
      canonical: `/user/${uid}`,
    },
    robots: {
      index: isPublic,
      follow: isPublic,
    },
    openGraph: {
      title: pageTitle,
      description,
      url: `https://procom.jp/user/${uid}`,
      siteName: 'Procom',
      images: [
        {
          url: photoUrl,
          width: 1200,
          height: 630,
          alt: `${name}さんのOGP画像`,
        },
      ],
      type: 'profile',
    },
    twitter: {
      card: 'summary_large_image',
      title: pageTitle,
      description,
      images: [photoUrl],
    },
  };
}

export default async function UserPage({
  searchParams,
  params,
}: {
  searchParams: Promise<{ preview?: string | string[] }>;
  params: Promise<{ uid: string }>;
}) {
  const { uid } = await params;
  let loggedInUid: string | null = null;
  try {
    loggedInUid = await getLoggedInUid();
  } catch (err: unknown) {
    if (!isAuthUnavailable(err)) throw err;
  }
  const isOwner = loggedInUid === uid;
  const profile = await getProfileFromFirestore(uid);
  if (profile == null) notFound();

  if (isSuspendedProfile(profile)) {
    if (isOwner) redirect(ACCOUNT_SUSPENDED_PATH);
    return (
      <>
        <Header
          topGalleryPhotos={[]}
          photoEditorUid={uid}
        />
        <main style={{ maxWidth: 720, margin: '48px auto', padding: '0 16px', textAlign: 'center' }}>
          <h1 style={{ fontSize: '1.25rem', color: '#0f172a' }}>このプロフィールは公開されていません</h1>
        </main>
        <Footer />
      </>
    );
  }

  if (isOwner) {
    const accountKind = await getAccountKindFromFirestore(uid);
    if (accountKind === FAN_ACCOUNT_KIND) redirect('/mypage');
  }

  if (isWithdrawingProfile(profile) || isOnboardingBlocked(profile)) {
    if (!isWithdrawingProfile(profile) && readOnboardingGate(profile) === 'required' && isOwner) {
      redirect('/profile/setup');
    }
    return (
      <>
        <Header
          topGalleryPhotos={[]}
          photoEditorUid={uid}
        />
        <main style={{ maxWidth: 720, margin: '48px auto', padding: '0 16px', textAlign: 'center' }}>
          <h1 style={{ fontSize: '1.25rem', color: '#0f172a' }}>このプロフィールは公開されていません</h1>
        </main>
        <Footer />
      </>
    );
  }

  const preview = (await searchParams).preview === '1';
  if (preview && !isOwner) redirect(`/user/${encodeURIComponent(uid)}`);

  // 公開範囲の判定だけを訪問者と同じ条件にする。
  const viewerUid = preview ? null : loggedInUid;
  const isEditable = isOwner && !preview;
  const rawPhotos: unknown[] = Array.isArray(profile?.photos) ? profile.photos : [];
  const photos = rawPhotos
    .map((item) => photoForClient(item))
    .filter((item): item is ClientPhoto => item != null);

  const layout = calendarProPlacementSettings(profile?.settings);
  const placement = legacyPlacementOverride(layout);
  const sectionOrder = placement?.sectionOrder ?? resolveSectionOrder(
    layout.sectionOrder,
    profile?.settings?.blockLayoutVersion
  );

  const appProjectsInitial = coerceAppsFromFirestore(profile?.apps);
  const userDoc = await readUserDoc(uid);
  const calendarAccess = calendarProAccess(profile, uid, viewerUid, userDoc.data());
  const calendarNow = Date.now();
  const twitcastingEnabled = calendarTwitcastingEnabled();
  const youtubeEnabled = calendarYouTubeEnabled();
  const twitchEnabled = calendarTwitchEnabled();
  const [verifiedBaseProducts, verifiedBaseShopUrl, showVisitorActivity, twitcasting, twitch, youtube, board] = await Promise.all([
    resolveVerifiedBaseProducts(profile?.baseProducts),
    resolveVerifiedBaseShopUrl(profile?.baseProductsSettings),
    isPublicFanActivityPage(uid),
    calendarAccess.show && (twitcastingEnabled || calendarAccess.edit)
      ? readCalendarTwitcasting(userDoc.get(CALENDAR_TWITCASTING_FIELD), calendarNow, calendarAccess.edit).catch(() => null)
      : null,
    calendarAccess.show && (twitchEnabled || calendarAccess.edit)
      ? readCalendarTwitch(userDoc.get(CALENDAR_TWITCH_FIELD), calendarAccess.edit).catch(() => null)
      : null,
    calendarAccess.show && (youtubeEnabled || calendarAccess.edit)
      ? readCalendarYouTube(userDoc.get(CALENDAR_YOUTUBE_FIELD), calendarAccess.edit).catch(() => null)
      : null,
    photoBoardProfileForViewer(profile, uid, viewerUid),
  ]);
  const { profile: boardProfile, access: boardAccess } = board;
  const clientProfile = calendarProProfileForViewer(boardProfile, calendarAccess.show);
  const initialDesign = designForViewer(uid, clientProfile.design, boardAccess.show);
  const publicProfile = { ...clientProfile };
  delete publicProfile.design;
  const initialProfile = canReadBannerLinks(clientProfile.settings, isEditable)
    ? publicProfile
    : { ...publicProfile, bannerLinks: [] };
  const photoBoardVisible = boardAccess.show;
  const photoBoardEnabled = boardAccess.edit;
  const initialSectionOrder = filterSectionOrderByAccess(sectionOrder, {
    photoBoardVisible, calendarProVisible: calendarAccess.show,
  });
  if (placement) initialProfile.settings = { ...clientProfile.settings, ...placement, sectionOrder: initialSectionOrder };
  const hasFreeBlockLimit = isEditable && !(await hasUnlimitedBlockPlacement(userDoc, boardAccess));

  return (
    <>
      {isEditable ? <UserPageNavHeader /> : (
        <Header
          topGalleryPhotos={photos.slice(0, 5)}
          photoEditorUid={uid}
          visitorActivityHref={showVisitorActivity ? `/user/${uid}/activity` : undefined}
        />
      )}

      <UserPageSectionsClient
        allowSamples={allowsSampleLinks(uid)}
        sampleCalendar={sampleCalendarKind(uid)}
        showSampleStreams={uid === LIVE_SAMPLE_UID}
        key={preview ? 'preview' : 'profile'}
        isOwner={isOwner}
        draftPreview={isEditable ? {
          photos: photos.slice(0, 5),
          showVisitorActivity,
          photoBoardVisible: photoBoardViewerAccess(uid, null, boardAccess, memberPhotoBoardEnabled(), profile).show,
          // 配置の有無は、保存前の並び順で判定する。
          calendarProVisible: calendarAccess.show && isProfilePublicWithOnboarding(profile),
        } : undefined}
        uid={uid}
        isEditable={isEditable}
        photoBoardEnabled={photoBoardEnabled}
        photoBoardVisible={photoBoardVisible}
        calendarProEnabled={calendarAccess.edit}
        calendarProVisible={calendarAccess.show}
        calendarProInitialNow={calendarNow}
        calendarProTwitcastingEnabled={twitcastingEnabled}
        initialCalendarProTwitcasting={twitcasting}
        calendarProYouTubeEnabled={youtubeEnabled}
        initialCalendarProYouTube={youtube}
        calendarProTwitchEnabled={twitchEnabled}
        initialCalendarProTwitch={twitch}
        initialMusicVideos={photoBoardVisible && initialSectionOrder.includes('MusicPro') ? await profileVideos(initialProfile.musicPro) : {}}
        initialDesign={initialDesign}
        initialProfile={initialProfile}
        initialSectionOrder={initialSectionOrder}
        hasFreeBlockLimit={hasFreeBlockLimit}
        initialApps={appProjectsInitial}
        verifiedBaseProducts={verifiedBaseProducts}
        verifiedBaseShopUrl={verifiedBaseShopUrl}
      />

      <Footer analytics={!preview} />

      <Script src="https://platform.twitter.com/widgets.js" strategy="afterInteractive" />
    </>
  );
}
