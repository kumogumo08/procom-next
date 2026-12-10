'use client';

import { useState } from 'react';
import type { CalendarYouTubeView } from '@/lib/calendarProYouTube';
import styles from './CalendarProBlock.module.css';

export default function CalendarProYouTubeSettings({ account, enabled, onChange }: {
  account: CalendarYouTubeView | null;
  enabled: boolean;
  onChange: (account: CalendarYouTubeView | null) => void;
}) {
  const [input, setInput] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function update(method: 'POST' | 'DELETE') {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const body = method === 'DELETE' ? {} : account ? { videoUrl: input } : { channel: input, consent };
      const response = await fetch('/api/calendar-pro/youtube', {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok || !result || !Object.hasOwn(result, 'account')) {
        throw new Error(result?.error ?? 'YouTube連携を更新できませんでした。');
      }
      onChange(result.account);
      setInput('');
      setConsent(false);
      setNotice(method === 'DELETE' ? 'YouTube連携を解除しました。' : account ? '配信予定を追加しました。' : 'YouTubeを連携しました。');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'YouTube連携を更新できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <form key={account?.channelId ?? 'connect'} method="post" data-profile-draft-form="" className={styles.providerForm}
      onSubmit={(event) => { event.preventDefault(); void update('POST'); }}>
      <label>{account ? '公開配信予定のURL' : 'YouTubeチャンネルのURLを入力してください'}
        <input type={account ? 'url' : 'text'} required maxLength={400} value={input}
          placeholder={account ? 'https://www.youtube.com/live/abcdefghijk' : undefined}
          onChange={(event) => setInput(event.target.value)} disabled={busy} />
      </label>
      {!account && (
        <label className={styles.providerConsent}>
          <input type="checkbox" required checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} />
          <span><a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">YouTube利用規約</a>と
            <a href="/privacy" target="_blank" rel="noopener noreferrer">Procomプライバシーポリシー</a>に同意し、公開予定の取得とカレンダー掲載を許可する</span>
        </label>
      )}
      <button type="submit" disabled={busy}>{account ? '配信URLを追加' : 'YouTubeを連携'}</button>
    </form>
  );

  return (
    <section className={styles.providerPanel} aria-label="YouTube">
      {account && (
        <div className={styles.actions}>
          <a href={`https://www.youtube.com/channel/${account.channelId}`} target="_blank" rel="noopener noreferrer">{account.channelId} ↗</a>
          <button type="button" disabled={busy} onClick={() => void update('DELETE')}>YouTube連携を解除</button>
        </div>
      )}
      {enabled && (account ? (
        <details>
          <summary>自動取得されない配信予定を追加</summary>
          <p>自動取得で見つからない公開予定があるときだけ、配信URLを追加できます。</p>
          {form}
        </details>
      ) : form)}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <p className={styles.empty}>{enabled
        ? '公開予定は約6時間ごとに更新されます。'
        : '自動更新は停止中です。連携の解除はできます。'}</p>
      {account && <p className={styles.empty}>解除してもYouTube上の配信には影響しません。</p>}
    </section>
  );
}
