'use client';

import { useEffect, useRef, useState } from 'react';

// Apple 配信の日本語ボタンを原寸比で使用する（幅の上限は375pt）。
export default function AppleButton({ mode, disabled, onClick }: {
  mode: 'login' | 'register' | 'link' | 'withdraw';
  disabled: boolean;
  onClick: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = button.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const type = mode === 'login' ? 'sign-in' : 'continue';
  const label = mode === 'login' ? 'Appleでサインイン' : 'Appleで続ける';
  if (failed) return <p role="status">Appleのボタンを読み込めませんでした。再読み込みしてください。</p>;
  return (
    <button type="button" ref={button} disabled={disabled || !width} onClick={onClick}
      aria-label={label} className="mx-auto block h-10 w-full max-w-[375px] rounded-full bg-black p-0 disabled:opacity-60">
      {width > 0 && (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt={label} className="block h-10 w-full" referrerPolicy="no-referrer" onError={() => setFailed(true)}
          src={`https://appleid.cdn-apple.com/appleid/button?type=${type}&color=black&height=40&width=${Math.min(375, Math.max(130, width))}&scale=3&border_radius=20&locale=ja_JP`} />
      )}
    </button>
  );
}
