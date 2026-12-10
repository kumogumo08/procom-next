export const runtime = 'nodejs';

import React from 'react';
import { ACCOUNT_SUSPENDED_PATH } from '@/lib/accountSuspension';
import { getAccountKindFromFirestore, getProfileFromFirestore, isPublicFanActivityPage, isSuspendedProfile, isWithdrawingProfile, readUserDoc } from '@/lib/getProfile';
import { canReadBannerLinks } from '@/lib/bannerVisibility';
import { isAuthUnavailable } from '@/lib/activeSession';
import { getLoggedInUid } from '@/lib/session';
import Header from '@/components/Headerlogin';
import Footer from '@/components/Footer';
import AuthUI from '@/components/AuthUI';
import UserProfileSection from '@/components/UserProfileSection';
import UserPageClient from '@/components/UserPageClient';
import YouTubeEmbedBlock from '@/components/YouTubeEmbedBlock';
import XEmbed from '@/components/XEmbed';
import InstagramEmbed from '@/components/InstagramEmbed';
import TikTokEmbed from '@/components/TikTokEmbed';
import FacebookEmbedBlock from '@/components/FacebookEmbedBlock';
import QRCodeBlock from '@/components/QRCodeBlock';
import OshiButton from '@/components/OshiButton';
import Script from 'next/script';
import XShareButton from '@/components/XShareButton';
import BannerLinksBlock from '@/components/BannerLinksBlock';
import UserPageClientWrapper from '@/components/UserPageClientWrapper';
import AppProjectBlock from '@/components/AppProjectBlock';
import { coerceAppsFromFirestore } from '@/lib/appProjects';
import type { JSX } from 'react';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import UserPageSectionsClient from '@/components/UserPageSectionsClient';
import { clampPhotoPositionY } from '@/lib/photoPosition';
import { resolveSectionOrder } from '@/lib/blockLayout';
import { FAN_ACCOUNT_KIND } from '@/lib/accountKind';
import { isOnboardingBlocked, readOnboardingGate } from '@/lib/onboarding';
import {
  buildProfileDocumentTitle,
  buildProfileMetaDescription,
  isProfilePublic,
  visibleProfileBio,
} from '@/lib/userSeo';
import { resolveVerifiedBaseProducts, resolveVerifiedBaseShopUrl } from '@/lib/baseProductDns';
import { withoutPhotoBoardPlacement } from '@/lib/photoBoardAccess';
import { photoBoardProfileForViewer } from '@/lib/photoBoardAccessServer';
import { calendarProAccess, calendarProPlacementSettings, calendarProProfileForViewer, withoutCalendarPro } from '@/lib/calendarProAccess';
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
  params,
}: {
  params: Promise<{ uid: string }>;
}) {
  const { uid } = await params;
  let loggedInUid: string | null = null;
  try {
    loggedInUid = await getLoggedInUid();
  } catch (err: unknown) {
    if (!isAuthUnavailable(err)) throw err;
  }
  const isEditable = loggedInUid === uid;
  const profile = await getProfileFromFirestore(uid);
  if (profile == null) notFound();

  if (isSuspendedProfile(profile)) {
    if (isEditable) redirect(ACCOUNT_SUSPENDED_PATH);
    return (
      <>
        <Header
          topGalleryPhotos={[]}
          showPhotoEditor={false}
          photoEditorUid={uid}
          photoEditorPhotos={[]}
        />
        <main style={{ maxWidth: 720, margin: '48px auto', padding: '0 16px', textAlign: 'center' }}>
          <h1 style={{ fontSize: '1.25rem', color: '#0f172a' }}>このプロフィールは公開されていません</h1>
        </main>
        <Footer />
      </>
    );
  }

  if (isEditable) {
    const accountKind = await getAccountKindFromFirestore(uid);
    if (accountKind === FAN_ACCOUNT_KIND) redirect('/mypage');
  }

  if (isWithdrawingProfile(profile) || isOnboardingBlocked(profile)) {
    if (!isWithdrawingProfile(profile) && readOnboardingGate(profile) === 'required' && isEditable) {
      redirect('/profile/setup');
    }
    return (
      <>
        <Header
          topGalleryPhotos={[]}
          showPhotoEditor={false}
          photoEditorUid={uid}
          photoEditorPhotos={[]}
        />
        <main style={{ maxWidth: 720, margin: '48px auto', padding: '0 16px', textAlign: 'center' }}>
          <h1 style={{ fontSize: '1.25rem', color: '#0f172a' }}>このプロフィールは公開されていません</h1>
        </main>
        <Footer />
      </>
    );
  }

  const photos = (profile?.photos || [])
    .map((p: any) => {
      if (typeof p === 'string') return { url: p, position: clampPhotoPositionY(undefined) };
      if (p?.url) return { url: p.url, position: clampPhotoPositionY(p.position) };
      return null;
    })
    .filter(Boolean) as { url: string; position: number }[];

  const sectionOrder = resolveSectionOrder(
    calendarProPlacementSettings(profile?.settings).sectionOrder,
    profile?.settings?.blockLayoutVersion
  );

  const appProjectsInitial = coerceAppsFromFirestore(profile?.apps);
  const [verifiedBaseProducts, verifiedBaseShopUrl] = await Promise.all([
    resolveVerifiedBaseProducts(profile?.baseProducts),
    resolveVerifiedBaseShopUrl(profile?.baseProductsSettings),
  ]);
  const showProfileActivityTabs =
    isEditable && (await getAccountKindFromFirestore(uid)) !== FAN_ACCOUNT_KIND;
  const visitorActivityHref =
    !isEditable && (await isPublicFanActivityPage(uid)) ? `/user/${uid}/activity` : undefined;
  const userDoc = await readUserDoc(uid);
  const calendarAccess = calendarProAccess(profile, uid, loggedInUid, userDoc.data());
  const calendarNow = Date.now();
  const twitcastingEnabled = calendarTwitcastingEnabled();
  const twitcasting = calendarAccess.show && (twitcastingEnabled || calendarAccess.edit)
    ? await readCalendarTwitcasting(userDoc.get(CALENDAR_TWITCASTING_FIELD), calendarNow, calendarAccess.edit).catch(() => null)
    : null;
  const youtubeEnabled = calendarYouTubeEnabled();
  const twitchEnabled = calendarTwitchEnabled();
  const twitch = calendarAccess.show && (twitchEnabled || calendarAccess.edit)
    ? await readCalendarTwitch(userDoc.get(CALENDAR_TWITCH_FIELD), calendarAccess.edit).catch(() => null)
    : null;
  const youtube = calendarAccess.show && (youtubeEnabled || calendarAccess.edit)
    ? await readCalendarYouTube(userDoc.get(CALENDAR_YOUTUBE_FIELD), calendarAccess.edit).catch(() => null)
    : null;
  const { profile: boardProfile, access: boardAccess } = await photoBoardProfileForViewer(profile, uid, loggedInUid);
  const clientProfile = calendarProProfileForViewer(boardProfile, calendarAccess.show);
  const initialProfile = canReadBannerLinks(clientProfile.settings, isEditable)
    ? clientProfile
    : { ...clientProfile, bannerLinks: [] };
  const photoBoardVisible = boardAccess.show;
  const photoBoardEnabled = boardAccess.edit;
  const boardOrder = photoBoardVisible ? sectionOrder : withoutPhotoBoardPlacement(sectionOrder);

  return (
    <>
      <Header
        topGalleryPhotos={photos.slice(0, 5)}
        showPhotoEditor={isEditable}
        photoEditorUid={uid}
        photoEditorPhotos={photos}
        showProfileActivityTabs={showProfileActivityTabs}
        visitorActivityHref={visitorActivityHref}
      />

      <UserPageSectionsClient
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
        initialProfile={initialProfile}
        initialSectionOrder={calendarAccess.show ? boardOrder : withoutCalendarPro(boardOrder)}
        initialApps={appProjectsInitial}
        verifiedBaseProducts={verifiedBaseProducts}
        verifiedBaseShopUrl={verifiedBaseShopUrl}
      />

      <Footer />

      <Script
        src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"
        strategy="afterInteractive"
      />
      <Script src="https://platform.twitter.com/widgets.js" strategy="afterInteractive" />
    </>
  );
}
