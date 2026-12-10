'use client';

import { useState } from 'react';
import { twitchChannelUrl, type CalendarTwitchView } from '@/lib/calendarProTwitch';
import styles from './CalendarProBlock.module.css';

export default function CalendarProTwitchSettings({ account, enabled, onChange }: {
  account: CalendarTwitchView | null;
  enabled: boolean;
  onChange: (account: CalendarTwitchView | null) => void;
}) {
  const [url, setUrl] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function update(method: 'POST' | 'DELETE') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/calendar-pro/twitch', {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(method === 'POST' ? { channel: url, consent } : {}),
      });
      const result = await response.json();
      if (!response.ok || !result || !Object.hasOwn(result, 'account')) {
        throw new Error(result?.error ?? 'Twitch連携を更新できませんでした。');
      }
      onChange(result.account);
      setUrl('');
      setConsent(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Twitch連携を更新できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.providerPanel} aria-label="Twitch">
      {account ? (
        <div className={styles.actions}>
          <a href={twitchChannelUrl(account.login)} target="_blank" rel="noopener noreferrer">{account.login} ↗</a>
          <button type="button" disabled={busy} onClick={() => void update('DELETE')}>Twitch連携を解除・同意を撤回</button>
        </div>
      ) : enabled && (
        <form method="post" data-profile-draft-form="" className={styles.providerForm} onSubmit={(e) => {
          e.preventDefault();
          void update('POST');
        }}>
          <label>TwitchチャンネルのURLまたはユーザー名
            <input type="text" required maxLength={400} placeholder="https://twitch.tv/…" value={url}
              onChange={(e) => setUrl(e.target.value)} disabled={busy} />
          </label>
          <label className={styles.providerConsent}>
            <input type="checkbox" checked={consent} required disabled={busy} onChange={(e) => setConsent(e.target.checked)} />
            <span>チャンネル本人または掲載権限者として、予定の取得・キャッシュ・公開プロフィールでの表示に同意します。 <a href="/privacy" target="_blank" rel="noopener noreferrer">プライバシーポリシー</a></span>
          </label>
          <button type="submit" disabled={busy}>Twitchを連携</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <p className={styles.empty}>{enabled
        ? '連携・解除はすぐに保存され、公開予定は約6時間ごとに更新されます。'
        : '自動更新は停止中です。連携の解除はできます。'}</p>
    </section>
  );
}
