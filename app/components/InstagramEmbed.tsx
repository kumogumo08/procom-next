'use client';

import { useEffect, useState } from 'react';
import { fetchUserApi } from '@/lib/userProfileClient';
import {
  cardBody,
  cardTitle,
  emptyStateBox,
  inputBase,
  snsCardBase,
} from '@/components/ui/cardStyles';
import {
  buildInstagramProfileUrl,
  formatInstagramHandle,
  normalizeInstagramUsername,
} from '@/lib/instagramUsername';

type Props = {
  uid: string;
  isEditable: boolean;
  hasInitialProfile?: boolean;
  initialInstagramUrl?: string;
  onDraftChange?: (draft: { instagramPostUrl: string }) => void;
};

/** 公開プロフィールと同じ [Instagramロゴ][@ユーザー名] 横長リンク（プロフィール画像は非表示） */
function InstagramProfileLinkRow({ username }: { username: string }) {
  const normalized = normalizeInstagramUsername(username);
  const profileUrl = buildInstagramProfileUrl(normalized);
  const handleLabel = formatInstagramHandle(normalized);

  if (!normalized || !profileUrl) return null;

  return (
    <a
      href={profileUrl}
      target="_blank"
      rel="noopener noreferrer ugc nofollow"
      className="sns-link-row"
      aria-label={`${handleLabel}（外部リンク）`}
    >
      <img
        className="sns-link-row__brand sns-link-row__brand--instagram"
        src="/icons/Instagram.svg"
        alt=""
        width={18}
        height={18}
        aria-hidden="true"
      />
      <span className="sns-link-row__label">{handleLabel}</span>
    </a>
  );
}

export default function InstagramEmbed({
  uid,
  isEditable,
  hasInitialProfile,
  initialInstagramUrl,
  onDraftChange,
}: Props) {
  const [username, setUsername] = useState(initialInstagramUrl ?? '');
  const [inputValue, setInputValue] = useState(initialInstagramUrl ?? '');
  const [loading, setLoading] = useState(!hasInitialProfile);

  useEffect(() => {
    async function fetchInstagramUsername() {
      try {
        const data = await fetchUserApi(uid, {
          caller: 'InstagramEmbed',
          reason: 'initial load (instagram settings)',
        });
        const profile = data?.profile || {};
        const name = profile.instagramPostUrl || '';

        setUsername(name);
        setInputValue(name);
      } catch (err) {
        console.warn('Instagramユーザー名の取得に失敗:', err);
      } finally {
        setLoading(false);
      }
    }

    if (hasInitialProfile) return;
    fetchInstagramUsername();
  }, [uid, hasInitialProfile]);

  useEffect(() => {
    onDraftChange?.({ instagramPostUrl: inputValue });
  }, [inputValue, onDraftChange]);

  const publicUsername = normalizeInstagramUsername(username);
  const hasInstagramContent = Boolean(
    publicUsername && buildInstagramProfileUrl(publicUsername)
  );

  // 編集画面プレビュー: 入力中の値を即時反映（不正・空は非表示）
  const previewUsername = normalizeInstagramUsername(inputValue);
  const canShowPreview = Boolean(
    previewUsername && buildInstagramProfileUrl(previewUsername)
  );

  if (loading) return null;

  if (!isEditable && !hasInstagramContent) return null;

  // 公開プロフィール: [Instagramアイコン] [プロフィール画像] @username の横長リンクのみ
  if (!isEditable) {
    return <InstagramProfileLinkRow username={publicUsername} />;
  }

  return (
    <div className="sns-item" style={snsCardBase}>
      <h2 style={cardTitle} data-block-title=""><span>Instagram</span></h2>

      <div style={cardBody}>
        <input
          type="text"
          placeholder="ユーザー名（@なし）"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          style={{ ...inputBase, maxWidth: 520 }}
        />
      </div>

      {canShowPreview && (
        <div style={{ flex: 1, display: 'grid', gap: 12 }}>
          <InstagramProfileLinkRow username={previewUsername} />
        </div>
      )}

      {!previewUsername && (
        <div style={{ flex: 1 }}>
          <div style={emptyStateBox}>未設定（ユーザー名を入力するとここに表示されます）</div>
        </div>
      )}
    </div>
  );
}
