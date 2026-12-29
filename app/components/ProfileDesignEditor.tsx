'use client';

import { useState, type CSSProperties, type RefObject } from 'react';
import { backgroundBytes, backgroundLimit, designBackground, freeThemes, needsPro, preset, proThemes, themes, type Design, type Theme } from '@/lib/profileDesign';
import { resizeImage } from '@/lib/resizeImage';
import styles from './ProfileDesignEditor.module.css';

export function designStyle(d: Design): CSSProperties | undefined {
  if (d.theme === 'classic' && !needsPro(d)) return;
  // 透明なカードでも本文の背後だけは明度を安定させる。
  const alpha = d.opacity * (d.theme === 'glass' ? 220 : 255) / 100;
  const readingAlpha = d.opacity === 100 ? 0 : Math.max(0, 1 - 15 / (255 - alpha));
  return {
    '--profile-reading-alpha': readingAlpha,
    '--profile-wall': designBackground(d),
    '--profile-opacity': d.opacity / 100,
    '--profile-card': themes[d.theme][3] + Math.round(alpha).toString(16).padStart(2, '0'),
    '--profile-radius': d.radius + 'px',
  } as CSSProperties;
}

export const trialMessage = 'PROデザインをお試し中です。このデザインを保存・公開するには、PROへの加入が必要です。';
const badge = <span className="block-add-pro">PRO</span>;
const tabs = ['テーマ', '背景', 'ブロック装飾'];
const modes = [['theme', '標準'], ['solid', '単色'], ['gradient', 'グラデーション']] as const;

export function TrialDialog({ dialogRef, release }: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  release: () => void;
}) {
  return (
    <dialog ref={dialogRef} className={styles.upgrade} aria-labelledby="design-upgrade-title"
      aria-describedby="design-upgrade-text">
      <h2 id="design-upgrade-title">PRO限定デザインです</h2>
      <p id="design-upgrade-text">選択中のデザインを保存・公開するには、Procom PROへの加入が必要です。</p>
      <a href="/pro" target="_blank" rel="noopener noreferrer">PROの内容・料金を見る</a>
      <button type="button" onClick={() => dialogRef.current?.close()}>試着を続ける</button>
      <button type="button" onClick={() => { dialogRef.current?.close(); release(); }}>無料デザインに戻す</button>
    </dialog>
  );
}

const choices = [...freeThemes, ...proThemes];

export default function ProfileDesignEditor({ value, trial, change, cancel, release, dialogRef, onTrialSave }: {
  value: Design;
  trial: boolean;
  onTrialSave: () => void;
  change: (next: Design) => void;
  cancel: () => void;
  release: () => void;
  dialogRef: RefObject<HTMLDialogElement | null>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState<{ image: string; name: string } | null>(null);
  const [error, setError] = useState('');
  const patch = (part: Partial<Design>) => change({ ...value, ...part });

  async function selectImage(file: File) {
    setError('');
    setBusy(true);
    try {
      if (!['image/jpeg', 'image/webp', 'image/png'].includes(file.type) || file.size > 12 * backgroundBytes) {
        throw new Error('12MB以下のJPEG・PNG・WebPを選択してください。');
      }
      const blob = await resizeImage(file, backgroundLimit, true);
      if (blob.size > backgroundBytes) throw new Error('圧縮後の画像が1MBを超えました。小さい画像を選択してください。');
      const image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('画像を読み込めませんでした。'));
        reader.readAsDataURL(blob);
      });
      setSelection({ image, name: file.name });
      patch({ background: 'image', image });
    } catch (e) {
      setError(e instanceof Error ? e.message : '画像を変換できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} className={styles.editor} aria-label="デザイン設定"
      data-expanded={expanded} onClose={() => setExpanded(false)}
      onKeyDown={event => {
        if (event.key === 'Escape' && !busy) dialogRef.current?.close();
      }}>
      <div className={styles.heading}>
        <strong role="status">{trial ? 'PROデザイン試着中' : 'デザイン設定'}</strong>
        {trial && <button type="button" className={styles.save} disabled={busy} onClick={onTrialSave}>保存</button>}
        <button type="button" className={styles.expand} aria-expanded={expanded}
          aria-label={expanded ? 'パネルを縮小' : 'パネルを拡大'} onClick={() => setExpanded(!expanded)}>
          {expanded ? '縮小' : '拡大'}
        </button>
        <button type="button" disabled={busy} aria-label="閉じる" onClick={() => dialogRef.current?.close()}>×</button>
      </div>
      <fieldset disabled={busy} className={styles.panel}>
        <div className={styles.tabs} role="group" aria-label="デザイン項目">
          {tabs.map((label, i) => <button type="button" key={label} aria-pressed={i === tab}
            onClick={() => { setTab(i); setError(''); }}>{label}{i > 0 && badge}</button>)}
        </div>
        <div key={tab} className={styles.content}>
          {tab === 0 && <div className={styles.grid}>
            {choices.map(id => (
              <button type="button" key={id} aria-pressed={value.theme === id}
                onClick={() => change(preset(id))}>
                <span className={styles.thumb} data-design={id} style={designStyle(preset(id)) ?? { background: '#f7f7f7' }}>
                  <span className={styles.mini} aria-hidden="true"><i /><b /><b /></span>
                  {!freeThemes.includes(id) && badge}
                </span>
                {themes[id][0]}
              </button>
            ))}
          </div>}
          {tab !== 0 && <div aria-hidden="true" className={styles.sample}>
            <div>プロフィール</div>
          </div>}
          {tab === 1 && <>
            <div className={styles.row}>
              {modes.map(([mode, label]) => <button type="button" key={mode} aria-pressed={value.background === mode}
                onClick={() => patch({
                  background: mode, image: '',
                  ...(mode === 'theme' ? { start: themes[value.theme][1], end: themes[value.theme][2] } : {}),
                })}>{label}</button>)}
            </div>
            {(value.background === 'solid' || value.background === 'gradient') && <div className={styles.row}>
              <label>背景色 <input type="color" value={value.start} onChange={e => patch({ start: e.target.value })} /></label>
              {value.background === 'gradient' && <label>終了色 <input type="color" value={value.end} onChange={e => patch({ end: e.target.value })} /></label>}
            </div>}
            <label>背景画像（長辺1,600px・圧縮後1MBまで）
              <span className={styles.imagePicker}>
                <span className="image-picker-button">画像を選択</span>
                <span aria-live="polite">
                  {value.image ? (selection?.image === value.image ? selection.name : '設定済み') : '選択されていません'}
                </span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void selectImage(file);
                }} />
              </span>
            </label>
            {value.image && <button type="button" onClick={() => patch({ image: '', background: 'theme' })}>画像を削除</button>}
            {busy && <p role="status">画像を圧縮中…</p>}
            {error && <p role="alert">{error}</p>}
          </>}
          {tab === 2 && <>
            <label>背景の透明度 {100 - value.opacity}%
              <input type="range" min="0" max="100" value={100 - value.opacity} onChange={e => patch({ opacity: 100 - Number(e.target.value) })} />
            </label>
            <label>角丸 {value.radius}px
              <input type="range" min="0" max="32" value={value.radius} onChange={e => patch({ radius: Number(e.target.value) })} />
            </label>
            <small>文字や写真の濃さは変わりません。背景とのコントラストをプレビューで確認できます。</small>
          </>}
          {trial && <div className={styles.notice}>
            {trialMessage}
            <div><a href="/pro" target="_blank" rel="noopener noreferrer">PROの内容を見る ↗</a>
              <button type="button" onClick={release}>試着を解除</button></div>
          </div>}
          {!choices.includes(value.theme) && <small>設定中の旧テーマ：{themes[value.theme][0]}</small>}
          {value.image && tab === 0 && <small>テーマを選び直すと背景画像が外れます。</small>}
        </div>
        <div className={styles.row}>
          <button type="button" onClick={() => change(preset('classic'))}>初期に戻す</button>
          <button type="button" onClick={() => { cancel(); dialogRef.current?.close(); setError(''); }}>キャンセル</button>
          <button type="button" onClick={() => dialogRef.current?.close()}>完了</button>
        </div>
      </fieldset>
    </dialog>
  );
}
