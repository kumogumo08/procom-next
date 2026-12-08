'use client';

import { useState } from 'react';
import { twitcastingPageUrl, type CalendarTwitcastingView } from '@/lib/calendarProTwitcasting';
import styles from './CalendarProBlock.module.css';

export default function CalendarProTwitcastingSettings({ account, enabled, onChange }: {
  account: CalendarTwitcastingView | null;
  enabled: boolean;
  onChange: (account: CalendarTwitcastingView | null) => void;
}) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function update(method: 'POST' | 'DELETE') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/calendar-pro/twitcasting', {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(method === 'POST' ? { url } : {}),
      });
      const result = await response.json();
      if (!response.ok || !result || !Object.hasOwn(result, 'account')) {
        throw new Error(result?.error ?? 'ツイキャス連携を更新できませんでした。');
      }
      onChange(result.account);
      setUrl('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'ツイキャス連携を更新できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className={styles.providerSettings}>
      <summary>ツイキャス予定連携</summary>
      {account ? (
        <div className={styles.actions}>
          <a href={twitcastingPageUrl(account.screenId)} target="_blank" rel="noopener noreferrer">{account.screenId} ↗</a>
          <button type="button" disabled={busy} onClick={() => void update('DELETE')}>ツイキャス連携を解除</button>
        </div>
      ) : enabled && (
        <form method="post" data-profile-draft-form="" className={styles.providerForm} onSubmit={(e) => {
          e.preventDefault();
          void update('POST');
        }}>
          <label>ツイキャスのアカウントURL
            <input type="url" required maxLength={400} placeholder="https://twitcasting.tv/…" value={url}
              onChange={(e) => setUrl(e.target.value)} disabled={busy} />
          </label>
          <button type="submit" disabled={busy}>ツイキャスを連携</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <p className={styles.empty}>{enabled
        ? '連携・解除はすぐに保存され、公開予定は約6時間ごとに更新されます。'
        : '自動更新は停止中です。連携の解除はできます。'}</p>
    </details>
  );
}
