'use client';

import UserPageNavHeader from '@/components/UserPageNavHeader';
import UserPageTopGallery from '@/components/UserPageTopGallery';
import ProfileActivityTabs from '@/components/ProfileActivityTabs';
import type { Photo } from '@/components/PhotoSliderBlock';

type HeaderloginProps = {
  /** SSR から渡す写真（上部ギャラリー用・最大5枚） */
  topGalleryPhotos?: Photo[];
  photoEditorUid?: string;
  /** 一般訪問者向け。公開中だけカルーセル直下に出す */
  visitorActivityHref?: string;
};

export default function Headerlogin({
  topGalleryPhotos,
  photoEditorUid,
  visitorActivityHref,
}: HeaderloginProps = {}) {
  return (
    <>
      <UserPageNavHeader />
      <UserPageTopGallery photos={topGalleryPhotos ?? []} />
      {visitorActivityHref && photoEditorUid ? (
        <ProfileActivityTabs
          current="profile"
          profileUid={photoEditorUid}
          activityHref={visitorActivityHref}
        />
      ) : null}
    </>
  );
}
