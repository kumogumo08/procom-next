'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const MAX_OSHI_PER_DAY = 5;
const LIMIT_MESSAGE = '今日の推し活完了！また明日✨';
const REJECTED_MESSAGE = 'このアカウントでは推し登録できません。ログイン状態をご確認ください。';
const UNAVAILABLE_MESSAGE = '認証サービスを利用できません。時間をおいてもう一度お試しください。';

type OshiResponse = {
  success?: boolean;
  reason?: string;
  todayCount?: number | null;
  todayError?: number;
  totalCount?: number;
  oshiCount?: number;
};

function readCount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.floor(value);
}

export default function OshiButton({ uid, readOnly = false }: { uid: string; readOnly?: boolean }) {
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [todayCount, setTodayCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [totalFailed, setTotalFailed] = useState(false);
  const [todayError, setTodayError] = useState<number | undefined>();
  const [posting, setPosting] = useState(false);
  const [animate, setAnimate] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const postingRef = useRef(false);

  const applyCounts = useCallback((data: OshiResponse) => {
    const today = readCount(data.todayCount);
    if (today !== null) setTodayCount(today);
    const total = readCount(data.totalCount) ?? readCount(data.oshiCount);
    if (total !== null) setTotalCount(total);
  }, []);

  const refreshCounts = useCallback(() => {
    if (postingRef.current) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);

    fetch(`/api/oshi/${encodeURIComponent(uid)}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('oshi-count-fetch');
        const data = (await res.json()) as OshiResponse;
        if (controller.signal.aborted || postingRef.current) return;
        const total = readCount(data.totalCount) ?? readCount(data.oshiCount);
        if (total === null) throw new Error('oshi-count-missing');
        const today = readCount(data.todayCount);
        setTotalCount(total);
        setTotalFailed(false);
        setTodayCount(today);
        setTodayError(today === null ? data.todayError ?? 500 : undefined);
      })
      .catch(() => {
        if (controller.signal.aborted || postingRef.current) return;
        setTotalFailed(true);
        setTodayCount(null);
        setTodayError(undefined);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
  }, [uid]);

  useEffect(() => {
    setTotalCount(null);
    setTodayCount(null);
    setTotalFailed(false);
    setTodayError(undefined);
    refreshCounts();
    return () => {
      abortRef.current?.abort();
    };
  }, [refreshCounts]);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refreshCounts();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshCounts();
    };
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshCounts]);

  const reached = todayCount !== null && todayCount >= MAX_OSHI_PER_DAY;
  const disabled = readOnly || todayCount === null || posting || reached;
  const unknownCount = loading ? '取得中…' : '取得できません';

  const handleOshi = async () => {
    if (readOnly || postingRef.current || todayCount === null) return;
    if (todayCount >= MAX_OSHI_PER_DAY) {
      alert(LIMIT_MESSAGE);
      return;
    }

    postingRef.current = true;
    setPosting(true);
    setAnimate(true);
    abortRef.current?.abort();
    setLoading(false);

    try {
      const res = await fetch(`/api/oshi/${encodeURIComponent(uid)}`, {
        method: 'POST',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as OshiResponse;
      if (res.ok && data.success) {
        applyCounts(data);
        setTotalFailed(false);
        setTodayError(undefined);
        return;
      }
      if (data.reason === 'daily_limit') {
        const today = readCount(data.todayCount);
        setTodayCount(today ?? MAX_OSHI_PER_DAY);
        alert(LIMIT_MESSAGE);
        return;
      }
      if (data.reason === 'ip_limit') {
        alert('この回線の本日の匿名の推し上限に達しました。ログインするか、明日もう一度お試しください。');
        return;
      }
      if (res.status === 403) {
        setTodayCount(null);
        setTodayError(403);
        alert(REJECTED_MESSAGE);
        return;
      }
      if (res.status === 503) {
        alert(UNAVAILABLE_MESSAGE);
        return;
      }
      alert('推しに失敗しました...');
    } catch {
      alert('推しに失敗しました...');
    } finally {
      postingRef.current = false;
      setPosting(false);
    }
  };

  return (
    <div className="oshi-container">
      <button
        type="button"
        className={`oshi-button ${animate ? 'animate' : ''}`}
        onClick={handleOshi}
        onAnimationEnd={() => setAnimate(false)}
        disabled={disabled}
      >
        ❤️ 推す！
      </button>
      <p style={{ fontSize: '0.9rem', color: '#666', marginTop: '6px' }}>
        （1日合計{MAX_OSHI_PER_DAY}回まで押せます）
      </p>
      {reached && (
        <p style={{ fontSize: '0.9rem', color: '#666', marginTop: '6px' }}>{LIMIT_MESSAGE}</p>
      )}
      <p>✨ 合計推し数：<span>{totalCount ?? unknownCount}</span></p>
      {totalFailed && totalCount !== null && <p role="status">最新の合計推し数を取得できません</p>}
      <p>📅 今日使った推し数：<span>{todayCount ?? unknownCount}</span> / {MAX_OSHI_PER_DAY}</p>
      {todayError === 403 && <p role="status">{REJECTED_MESSAGE}</p>}
      {todayError === 503 && <p role="status">{UNAVAILABLE_MESSAGE}</p>}

      <style jsx>{`
        .oshi-container {
          text-align: center;
          background: #eef7ff;
          padding: 16px;
          border-radius: 12px;
          box-shadow: 0 4px 12px rgba(0, 100, 255, 0.1);
          font-family: 'Segoe UI', sans-serif;
          flex: 1 1 260px;
          width: min(300px, 100%);
          max-width: 300px;
          margin: 0;
        }

        .oshi-button {
          background: linear-gradient(135deg, #4facfe, #00f2fe);
          color: white;
          font-size: 1.1rem;
          padding: 10px 20px;
          border: none;
          border-radius: 30px;
          cursor: pointer;
          transition: 0.3s ease;
        }

        .oshi-button:hover:not(:disabled) {
          opacity: 0.9;
          transform: scale(1.05);
        }

        .oshi-button:disabled {
          opacity: 0.55;
          cursor: not-allowed;
          transform: none;
        }

        .oshi-button.animate {
          animation: pop 0.4s ease-in-out;
        }

        @keyframes pop {
          0% {
            transform: scale(1);
          }
          30% {
            transform: scale(1.3);
          }
          60% {
            transform: scale(0.9);
          }
          100% {
            transform: scale(1);
          }
        }
      `}</style>
    </div>
  );
}
