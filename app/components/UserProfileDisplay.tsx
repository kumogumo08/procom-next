'use client';

import { useEffect } from 'react';
import { fetchLatestVideos, embedInstagramPost, showXProfile, displayTikTokVideos } from '@/lib/sns';
import { updatePhotoSlider } from '@/lib/photoSlider';

type Photo = {
  url: string;
  position?: number;
};

type Profile = {
  name?: string;
  title?: string;
  bio?: string;
  photos?: Photo[];
  youtubeChannelId?: string;
  instagramPostUrl?: string;
  xUsername?: string;
  tiktokUrls?: string[];
  facebookPageUrl?: string;
};

type Props = {
  profile: Profile;
  isOwnPage: boolean;
};

export default function UserProfileDisplay({ profile, isOwnPage }: Props) {
  useEffect(() => {
    // 名前、肩書き、紹介文の表示
    const nameEl = document.getElementById('name');
    if (nameEl) nameEl.textContent = profile.name || '';

    const titleEl = document.getElementById('title');
    if (titleEl) titleEl.textContent = profile.title ? `（${profile.title}）` : '';

    const bioEl = document.getElementById('bio');
    if (bioEl) bioEl.innerHTML = (profile.bio || '').replace(/\n/g, '<br>');

    // 写真スライダーの表示
    if (Array.isArray(profile.photos)) {
      updatePhotoSlider(profile.photos, isOwnPage);
    }

    // SNSの埋め込み
    if (profile.youtubeChannelId) {
      fetchLatestVideos(profile.youtubeChannelId);
    }

    if (profile.instagramPostUrl) {
      embedInstagramPost(profile.instagramPostUrl);
    }

    if (profile.xUsername) {
      showXProfile(profile.xUsername);
    }

    if (Array.isArray(profile.tiktokUrls)) {
      displayTikTokVideos(profile.tiktokUrls);
    }

  }, [profile, isOwnPage]);

  return null; // このコンポーネントは DOM 更新専用なので描画は行わない
}
