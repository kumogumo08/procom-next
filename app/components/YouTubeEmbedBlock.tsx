'use client';

import { useEffect, useState } from 'react';
import YouTubeHelpTooltip from '@/components/YouTubeHelpTooltip';
import ShopDescription from '@/components/ShopDescription';
import { MAX_YOUTUBE_DESCRIPTION, MAX_YOUTUBE_DESCRIPTION_LINES, YOUTUBE_DESCRIPTION_HINT, parseYouTubeDescription } from '@/lib/youtubeDescription';
import { fetchUserApi } from '@/lib/userProfileClient';
import { shouldFetchYouTubeLatest } from '@/lib/youtubeLatest';
import { buttonDanger, buttonPrimary, cardBody, cardPreviewArea, cardTitle, emptyStateBox, inputBase, snsCardBase, textareaBase } from '@/components/ui/cardStyles';

/** SSR / クライアント双方で同じ結果になる純関数（window / document 非依存） */
function extractVideoId(url: string): string {
  const match = url.match(/(?:v=|\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : '';
}

type Props = {
  uid: string;
  isEditable: boolean;
  hasInitialProfile?: boolean;
  initialMode?: 'latest' | 'manual';
  initialChannelId?: string;
  initialManualUrls?: string[];
  initialDescription?: string;
  onDraftChange?: (draft: {
    youtubeDescription: string;
    youtubeMode: 'latest' | 'manual';
    youtubeChannelId: string;
    manualYouTubeUrls: string[];
  }) => void;
};

export default function YouTubeEmbedBlock({
  uid,
  isEditable,
  hasInitialProfile,
  initialMode,
  initialChannelId,
  initialManualUrls,
  initialDescription,
  onDraftChange,
}: Props) {
  const [description, setDescription] = useState(initialDescription ?? '');
  const [mode, setMode] = useState<'latest' | 'manual'>(initialMode ?? 'latest');
  const [channelId, setChannelId] = useState(initialChannelId ?? '');
  const [manualUrls, setManualUrls] = useState<string[]>(initialManualUrls ?? []);
  const [latest, setLatest] = useState<{ channelId: string; ids: string[] }>();
  const [embedStatus, setEmbedStatus] = useState<{ key: string; allowed: string[] }>();
  // 初期化
  useEffect(() => {
    if (hasInitialProfile) return;
    async function fetchData() {
      try {
        const data = await fetchUserApi(uid, { caller: 'YouTubeEmbedBlock', reason: 'initial load (youtube settings)' });
        const profile = data.profile || {};
        setMode(profile.youtubeMode || 'latest');
        setChannelId(profile.youtubeChannelId || '');
        setManualUrls(profile.manualYouTubeUrls || []);
        setDescription(profile.youtubeDescription ?? '');
      } catch (e) {
        console.warn('YouTube設定の取得に失敗しました');
      }
    }
    fetchData();
  }, [uid, hasInitialProfile]);

  useEffect(() => {
    onDraftChange?.({
      youtubeDescription: description,
      youtubeMode: mode,
      youtubeChannelId: channelId,
      manualYouTubeUrls: manualUrls,
    });
  }, [mode, channelId, manualUrls, description, onDraftChange]);

  // latest のみ API 取得。manual は render 時に URL → videoId する（SSR HTML に載せるため）
  useEffect(() => {
    if (!shouldFetchYouTubeLatest({ mode, channelId })) return;
    let cancelled = false;
    const id = channelId.trim();

    fetch(`/api/youtube/${encodeURIComponent(id)}`)
      .then(res => res.json())
      .then(data => {
        if (cancelled || !Array.isArray(data.videos)) return;
        const ids = (data.videos as unknown[])
          .filter((videoId): videoId is string => typeof videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(videoId))
          .slice(0, 2);
        setLatest({ channelId: id, ids });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [mode, channelId]);

  const ids = mode === 'manual'
    ? manualUrls.map((url) => extractVideoId((url ?? '').trim())).filter(Boolean).slice(0, 4)
    : latest?.channelId === channelId.trim() ? latest.ids : [];
  const idsKey = [...new Set(ids)].join(',');

  useEffect(() => {
    if (!idsKey) return;
    const controller = new AbortController();
    const check = () => {
      setEmbedStatus(undefined);
      fetch('/api/youtube/embed-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: idsKey.split(',') }),
        signal: controller.signal,
      })
        .then((response) => response.ok ? response.json() : null)
        .then((data) => {
          if (!controller.signal.aborted && Array.isArray(data?.allowed)) {
            setEmbedStatus({ key: idsKey, allowed: data.allowed });
          }
        })
        .catch(() => undefined);
    };
    check();
    const timer = window.setInterval(check, 60 * 60_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [idsKey]);

  const previewVideos = idsKey ? idsKey.split(',').map((videoId) => (
    embedStatus?.key === idsKey && embedStatus.allowed.includes(videoId) ? (
      <iframe
        key={videoId}
        width="100%"
        height="315"
        src={`https://www.youtube.com/embed/${videoId}?playsinline=1`}
        title="YouTube 動画"
        allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    ) : (
      <a key={videoId} href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noopener noreferrer ugc nofollow">
        YouTubeで動画を見る
      </a>
    )
  )) : [];

  const hasYouTubeContent =
    mode === 'latest'
      ? Boolean(channelId.trim())
      : manualUrls.some((url) => Boolean(extractVideoId((url ?? '').trim())));

  if (!isEditable && !hasYouTubeContent) {
    return null;
  }

  return (
    <div className="sns-item" id="youtube-section" style={snsCardBase}>
      <h2 style={cardTitle} data-block-title=""><span>YouTube</span></h2>
      {isEditable ? (
        <label style={{ display: 'grid', gap: 6, marginBottom: 14 }}>
          紹介文（任意）
          <textarea
            aria-label="YouTube紹介文"
            rows={MAX_YOUTUBE_DESCRIPTION_LINES}
            value={description}
            onChange={(event) => {
              const next = parseYouTubeDescription(event.target.value);
              if (next !== null) setDescription(next);
            }}
            style={{ ...textareaBase, fontSize: 16, minHeight: 88 }}
          />
          <small style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <span>{YOUTUBE_DESCRIPTION_HINT}</span>
            <span>{Array.from(description).length}/{MAX_YOUTUBE_DESCRIPTION}</span>
          </small>
        </label>
      ) : description.trim() ? (
        <ShopDescription text={description.trim()} />
      ) : null}

      {/* 🔘 表示モード切替 */}
      {isEditable && (
        <div className="sns-section" style={cardBody}>
          <label>
            <input
              type="radio"
              name="youtubeMode"
              value="latest"
              checked={mode === 'latest'}
              onChange={() => setMode('latest')}
            />
            最新動画
          </label>
          <label>
            <input
              type="radio"
              name="youtubeMode"
              value="manual"
              checked={mode === 'manual'}
              onChange={() => setMode('manual')}
            />
            お気に入り動画
          </label>

          <YouTubeHelpTooltip />
        </div>
      )}

      {/* 🔽 入力欄 */}
      {isEditable && mode === 'latest' && (
        <div className="sns-section">
          <input
            type="text"
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
            placeholder="チャンネルID（UC〜）"
            style={inputBase}
          />
        </div>
      )}

      {isEditable && mode === 'manual' && (
        <div className="sns-section" style={cardBody}>
          {manualUrls.map((url, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', marginBottom: '8px' }}>
            <input
              type="text"
              value={url}
              placeholder={`動画URL ${i + 1}`}
              onChange={(e) => {
                const updated = [...manualUrls];
                updated[i] = e.target.value;
                setManualUrls(updated);
              }}
              style={{ ...inputBase, flex: 1 }}
            />
            <button
              type="button"
              onClick={() => {
                const updated = [...manualUrls];
                updated.splice(i, 1);
                setManualUrls(updated);
              }}
              style={{ ...buttonDanger, marginLeft: 8, height: 40, minWidth: 40, padding: '0 12px', borderRadius: 10 }}
            >
              ×
            </button>
          </div>
        ))}
          {manualUrls.length < 4 && (
            <button type="button" onClick={() => setManualUrls([...manualUrls, ''])} style={{ ...buttonPrimary, justifySelf: 'start' }}>
              ＋ 入力欄を追加
            </button>
          )}
        </div>
      )}

      <div style={{ flex: 1 }}>
        {previewVideos.length > 0 ? (
          <div id="videoContainer" className="video-container" style={cardPreviewArea}>
            {previewVideos}
          </div>
        ) : isEditable ? (
          <div style={emptyStateBox}>未設定（チャンネルID / URL を入力するとここに表示されます）</div>
        ) : null}
      </div>
    </div>
  );
}
