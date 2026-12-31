'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { isSafeProductUrl } from '@/lib/productGallery';
import {
  DESCRIPTION_LIMIT, WORKS_LIMIT, WORKS_THEMES, FIRST_WORK_YEAR, TITLE_LIMIT,
  currentWorkYear, formatWorkPeriod, parseWorkPeriod, type Works, type WorkItem,
} from '@/lib/works';
import styles from './FaqBlock.module.css';
import timeline from './WorksBlock.module.css';

function PeriodFields({ period = '', onChange }: { period?: string; onChange: (period: string) => void }) {
  const currentYear = currentWorkYear();
  // 旧形式は選択欄にだけ変換し、ユーザーが変更するまで元の値を保持する。
  const selection = period.trim().replace(/^(\d{4}年)$/, '$1頃').replace(/^(\d{4}年)0([1-9]月)$/, '$1$2');
  const { year = '', month = '' } = parseWorkPeriod(selection, currentYear) ?? {};
  return (
    <fieldset className={timeline.period}>
      <legend>活動時期</legend>
      <select aria-label="活動年" value={year}
        onChange={e => onChange(formatWorkPeriod(e.target.value, month))}>
        <option value="">年（未選択）</option>
        {Array.from({ length: currentYear - FIRST_WORK_YEAR + 1 }, (_, i) => (
          <option key={i} value={currentYear - i}>{currentYear - i}年</option>
        ))}
      </select>
      <select aria-label="活動月" value={month} disabled={!year}
        onChange={e => onChange(formatWorkPeriod(year, e.target.value))}>
        <option value="">未選択（頃）</option>
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}月</option>)}
      </select>
    </fieldset>
  );
}

export default function WorksBlock({ value = { theme: 'modern', items: [] }, editable, onChange }: {
  value?: Works;
  editable: boolean;
  onChange: (next: Works) => void;
}) {
  const { theme, items } = value;
  const prefix = useId();
  const [selectedId, setSelectedId] = useState<number>();
  const activeTab = useRef<HTMLButtonElement>(null);
  const index = Math.max(0, items.findIndex(row => row.id === selectedId));
  const item = items[index];
  useEffect(() => {
    if (selectedId !== undefined) activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [index, selectedId]);
  if (!editable && !items.length) return null;
  const incomplete = items.findIndex(row => !row.title.trim());
  const reason = items.length >= WORKS_LIMIT ? '活動実績は10件までです。'
    : incomplete >= 0 ? `${incomplete + 1}件目のタイトルを入力すると、次の活動実績を追加できます。` : '';
  const update = (next: WorkItem[]) => onChange({ theme, items: next });
  const change = (patch: Partial<WorkItem>) =>
    update(items.map(row => row === item ? { ...row, ...patch } : row));
  function move(delta: number) {
    const next = [...items];
    setSelectedId(item.id);
    next.splice(index, 1);
    next.splice(index + delta, 0, item);
    update(next);
  }
  function remove() {
    setSelectedId((items[index + 1] ?? items[index - 1])?.id);
    update(items.filter(row => row !== item));
  }
  function add() {
    if (reason) return;
    let id = 1;
    while (items.some(item => item.id === id)) id++;
    setSelectedId(id);
    update([...items, { id, title: '' }]);
  }
  return (
    <div className={styles.root}>
      {editable && (
        <div className={styles.editor}>
          <strong>WORKS デザイン</strong>
          <div className={styles.choices}>
            {WORKS_THEMES.map(name => (
              <button key={name} type="button" aria-pressed={name === theme}
                onClick={() => onChange({ ...value, theme: name })}>
                <span aria-hidden="true" className={styles[name]}><b>●</b> ━━━</span>
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
      <section aria-label="活動実績" className={`${styles.view} ${styles[theme]}`}>
        <h2>WORKS <small>活動実績</small></h2>
        <ol className={timeline.list}>
          {items.map(row => (
            <li key={row.id}>
              <div className={styles.card}>
                {row.period?.trim() && <small>{row.period}</small>}
                <h3>{row.title || 'タイトルを入力してください'}</h3>
                {row.description?.trim() && <p>{row.description}</p>}
                {row.url && isSafeProductUrl(row.url) && (
                  <a href={row.url.trim()} target="_blank" rel="noopener noreferrer ugc nofollow">details ↗</a>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>
      {editable && (
        <div className={styles.editor}>
          {item && (
            <>
              <div className={styles.tabs} role="tablist" aria-label="活動実績の編集">
                {items.map((row, i) => (
                  <button key={row.id} type="button" role="tab" id={`${prefix}-tab-${row.id}`}
                    ref={i === index ? activeTab : null}
                    aria-selected={i === index} aria-controls={`${prefix}-panel`}
                    tabIndex={i === index ? 0 : -1}
                    onClick={() => setSelectedId(row.id)}
                    onKeyDown={event => {
                      const target = { ArrowLeft: (i + items.length - 1) % items.length,
                        ArrowRight: (i + 1) % items.length, Home: 0, End: items.length - 1 }[event.key];
                      if (target === undefined) return;
                      event.preventDefault();
                      setSelectedId(items[target].id);
                      document.getElementById(`${prefix}-tab-${items[target].id}`)?.focus();
                    }}>
                    {i + 1}件目
                  </button>
                ))}
              </div>
              <div role="tabpanel" id={`${prefix}-panel`} aria-labelledby={`${prefix}-tab-${item.id}`}
                className={styles.fields}>
                <PeriodFields period={item.period} onChange={period => change({ period })} />
                <label>タイトル（必須・{item.title.length}/{TITLE_LIMIT}）
                  <input required value={item.title} maxLength={TITLE_LIMIT}
                    onChange={e => change({ title: e.target.value })} />
                </label>
                <label>説明文（{item.description?.length ?? 0}/{DESCRIPTION_LIMIT}）
                  <textarea rows={4} value={item.description ?? ''} maxLength={DESCRIPTION_LIMIT}
                    onChange={e => change({ description: e.target.value })} />
                </label>
                <label>外部リンク
                  <input type="url" value={item.url ?? ''} placeholder="https://"
                    onChange={e => change({ url: e.target.value })} />
                </label>
                <div className={styles.actions}>
                  <button type="button" disabled={!index} onClick={() => move(-1)}>↑ 上へ</button>
                  <button type="button" disabled={index === items.length - 1} onClick={() => move(1)}>↓ 下へ</button>
                  <button type="button" onClick={remove}>削除</button>
                </div>
              </div>
            </>
          )}
          <button type="button" disabled={!!reason} aria-describedby={reason ? prefix : undefined} onClick={add}>
            ＋ 活動実績を追加（{items.length}/{WORKS_LIMIT}）
          </button>
          {reason && <span id={prefix} role="status">{reason}</span>}
        </div>
      )}
    </div>
  );
}
