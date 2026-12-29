'use client';

import { useRef, useState } from 'react';
import styles from './ProfileShare.module.css';

export default function ProfileShare({ uid, displayName }: { uid: string; displayName: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [canShare, setCanShare] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const url = `https://procom.jp/user/${encodeURIComponent(uid)}`;
  const text = `Procom - ${displayName || '名前未設定'}\n${url}`;
  const encoded = encodeURIComponent(text);
  // X の埋め込みスクリプトが a 要素に閲覧中の URL を追加するため、ボタンから直接開く。
  const links = [
    { label: 'X', icon: styles.x, href: `https://twitter.com/intent/tweet?text=${encoded}` },
    { label: 'Threads', icon: styles.threads, href: `https://www.threads.com/intent/post?text=${encoded}` },
    { label: 'LINE', icon: styles.line, href: `https://line.me/R/share?text=${encoded}` },
  ];

  function open() {
    setCopied(false);
    setError('');
    setCanShare(typeof navigator.share === 'function' && (navigator.canShare?.({ text }) ?? true));
    dialog.current?.showModal();
  }

  async function copy() {
    setError('');
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
      setError('コピーできませんでした。下のURLを選択してください。');
    }
  }

  async function share() {
    setError('');
    try {
      await navigator.share({ text });
      dialog.current?.close();
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return;
      setError('共有できませんでした。URLをコピーしてお試しください。');
    }
  }

  return (
    <>
      <button type="button" className="profile-icon-button" aria-label="プロフィールを共有"
        aria-haspopup="dialog" onClick={open}>
        <span className={styles.share} aria-hidden="true" />
      </button>
      <dialog ref={dialog} className={styles.dialog} aria-label="プロフィールを共有"
        onClick={event => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}>
        <div className={styles.panel}>
          <div className={styles.heading}>
            プロフィールを共有
            <button type="button" className="profile-icon-button" aria-label="閉じる"
              onClick={() => dialog.current?.close()}>
              <span className={styles.close} aria-hidden="true" />
            </button>
          </div>
          <div className={styles.networks}>
            {links.map(({ label, icon, href }) => (
              <button key={label} type="button"
                onClick={() => window.open(href, '_blank', 'noopener,noreferrer')}>
                <span className={icon} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          <button type="button" className={styles.action} onClick={copy}>
            <span className={copied ? styles.check : styles.link} aria-hidden="true" />
            <span aria-live="polite">{copied ? 'コピーしました' : 'URLコピー'}</span>
          </button>
          {canShare && (
            <button type="button" className={styles.action} onClick={share}>
              <span className={styles.share} aria-hidden="true" />
              その他のアプリで共有
            </button>
          )}
          {error && (
            <div role="alert" className={styles.error}>
              {error}
              <input aria-label="公開プロフィールURL" readOnly value={url} onFocus={e => e.target.select()} />
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
