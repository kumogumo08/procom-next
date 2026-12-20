'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ANSWER_LIMIT, FAQ_LIMIT, FAQ_THEMES, QUESTION_LIMIT, type Faq, type FaqItem } from '@/lib/faq';
import styles from './FaqBlock.module.css';

function Question({ item }: { item: FaqItem }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={styles.card}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <b aria-hidden="true">Q</b>
        <span>{item.question || '質問を入力してください'}</span>
        <i aria-hidden="true">+</i>
      </button>
      <div id={id} aria-hidden={!open} className={styles.panel}>
        <div>
          <div className={styles.answer}>
            <b aria-hidden="true">A</b>
            <span>{item.answer || '回答を入力してください'}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function FaqBlock({ value = { theme: 'modern', items: [] }, editable, onChange }: {
  value?: Faq;
  editable: boolean;
  onChange: (next: Faq) => void;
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
  const incomplete = items.findIndex(row => !row.question.trim() || !row.answer.trim());
  const reason = items.length >= FAQ_LIMIT ? '質問は10問までです。'
    : incomplete >= 0 ? `${incomplete + 1}問目の質問と回答を両方入力すると、次の質問を追加できます。` : '';
  const update = (next: FaqItem[]) => onChange({ theme, items: next });
  const change = (patch: Partial<FaqItem>) =>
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
    update([...items, { id, question: '', answer: '' }]);
  }
  return (
    <div className={styles.root}>
      {editable && (
        <div className={styles.editor}>
          <strong>FAQ デザイン</strong>
          <div className={styles.choices}>
            {FAQ_THEMES.map(name => (
              <button key={name} type="button" aria-pressed={name === theme}
                onClick={() => onChange({ ...value, theme: name })}>
                <span aria-hidden="true" className={styles[name]}><b>Q</b> ━━ ＋</span>
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
      <section aria-label="よくある質問" className={`${styles.view} ${styles[theme]}`}>
        <h2>FAQ <small>よくある質問</small></h2>
        {items.map(item => <Question key={item.id} item={item} />)}
      </section>
      {editable && (
        <div className={styles.editor}>
          {item && (
            <>
              <div className={styles.tabs} role="tablist" aria-label="質問の編集">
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
                    {i + 1}問目
                  </button>
                ))}
              </div>
              <div role="tabpanel" id={`${prefix}-panel`} aria-labelledby={`${prefix}-tab-${item.id}`}
                className={styles.fields}>
                <label>質問（{item.question.length}/{QUESTION_LIMIT}）
                  <input value={item.question} maxLength={QUESTION_LIMIT}
                    onChange={e => change({ question: e.target.value })} />
                </label>
                <label>回答（{item.answer.length}/{ANSWER_LIMIT}）
                  <textarea rows={4} value={item.answer} maxLength={ANSWER_LIMIT}
                    onChange={e => change({ answer: e.target.value })} />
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
            ＋ 質問を追加（{items.length}/{FAQ_LIMIT}）
          </button>
          {reason && <span id={prefix} role="status">{reason}</span>}
        </div>
      )}
    </div>
  );
}
