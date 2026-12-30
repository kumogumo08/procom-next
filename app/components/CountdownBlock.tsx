'use client';

import { useEffect, useState } from 'react';
import { COUNTDOWN_THEMES, countdownUrl, remainingSeconds, toJst, toUtc, type Countdown } from '@/lib/countdown';
import styles from './CountdownBlock.module.css';

function Clock({ startsAt, message }: Pick<Countdown, 'startsAt' | 'message'>) {
  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    const target = Date.parse(startsAt);
    if (!Number.isFinite(target)) return;
    let timer: number | undefined;
    function tick() {
      const now = Date.now();
      const left = remainingSeconds(target, now);
      setSeconds(left);
      if (left > 0) timer = window.setTimeout(tick, (target - now) % 1000 || 1000);
    }
    tick();
    return () => window.clearTimeout(timer);
  }, [startsAt]);

  const s = seconds ?? 0;
  const values = [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
  return (
    <>
      <div role="timer" className={styles.clock}>
        {['日', '時', '分', '秒'].map((unit, i) => (
          <div key={unit}>
            <strong>{seconds === null ? '--' : String(values[i]).padStart(2, '0')}</strong>
            {unit}
          </div>
        ))}
      </div>
      {seconds === 0 && <strong role="status">{message?.trim() || 'イベント開始！'}</strong>}
    </>
  );
}

export default function CountdownBlock({ item = { title: '', startsAt: '' }, editable, onChange }: {
  item?: Countdown;
  editable: boolean;
  onChange: (value: Countdown) => void;
}) {
  const href = countdownUrl(item.url);
  if (!editable && !item.startsAt) return null;
  const theme = item.theme ?? 'modern';
  return (
    <section className={styles.block}>
      {editable && (
        <div role="group" aria-label="デザイン" className={styles.options}>
          {COUNTDOWN_THEMES.map(name => (
            <button key={name} type="button" aria-pressed={theme === name}
              onClick={() => onChange({ ...item, theme: name })}>
              <span aria-hidden="true" className={styles.sample} data-theme={name}>
                {['12', '08', '30', '45'].map(n => <b key={n}>{n}</b>)}
              </span>
              {name}
            </button>
          ))}
        </div>
      )}
      <div className={styles.card} data-theme={theme}>
        <small>COUNTDOWN</small>
        <h2>{item.title || 'イベントタイトル'}</h2>
        {item.startsAt && <time dateTime={item.startsAt}>{toJst(item.startsAt).replace('T', ' ')}（日本時間）</time>}
        <Clock key={item.startsAt} startsAt={item.startsAt} message={item.message} />
        {item.description && <p>{item.description}</p>}
        {href && <a href={href} target="_blank" rel="noopener noreferrer ugc nofollow">{item.button?.trim() || '詳しく見る'}</a>}
      </div>
      {editable && (
        <div className={styles.fields}>
          <label>タイトル（必須・50文字以内）
            <input required maxLength={50} value={item.title} onChange={e => onChange({ ...item, title: e.target.value })} />
          </label>
          <label>開催日時（必須・日本時間）
            <input required type="datetime-local" value={toJst(item.startsAt)}
              onChange={e => onChange({ ...item, startsAt: toUtc(e.target.value) })} />
          </label>
          <label>紹介文（150文字以内）
            <textarea maxLength={150} value={item.description ?? ''} onChange={e => onChange({ ...item, description: e.target.value })} />
          </label>
          <label>リンクURL
            <input type="url" placeholder="https://" value={item.url ?? ''} onChange={e => onChange({ ...item, url: e.target.value })} />
          </label>
          <label>ボタン名
            <input placeholder="詳しく見る" value={item.button ?? ''} onChange={e => onChange({ ...item, button: e.target.value })} />
          </label>
          <label>終了後メッセージ
            <input placeholder="イベント開始！" value={item.message ?? ''} onChange={e => onChange({ ...item, message: e.target.value })} />
          </label>
        </div>
      )}
    </section>
  );
}
