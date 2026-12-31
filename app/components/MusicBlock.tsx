'use client';

import Image from 'next/image';
import { useState } from 'react';
import {
  MUSIC_LENGTH, MUSIC_TRACK_LIMIT, MUSIC_THEMES, musicService, musicTrackFields, newMusic, suggestedMusicLabel,
  type Music, type MusicLink,
} from '@/lib/music';
import { blockImageSrc } from '@/lib/photoBoardUpload';
import BlockEditorTabs from './BlockEditorTabs';
import BlockImageField from './BlockImageField';
import shared from './ServiceMenuBlock.module.css';
import styles from './MusicBlock.module.css';

type Props = {
  value?: Music;
  editable: boolean;
  saving: boolean;
  onUploading: (busy: boolean) => void;
  onChange: (value: Music) => void;
};

function MusicCard({ value }: { value: Music }) {
  const { artist, description, imageUrl, links, theme } = value;
  return (
    <article className={styles.card} data-theme={theme}>
      <div className={styles.artist}>
        {imageUrl && <Image src={blockImageSrc(imageUrl)} width={256} height={256} alt="" unoptimized />}
        <div>
          <h3>{artist.trim() || 'アーティスト名'}</h3>
          {description.trim() && <p>{description.trim()}</p>}
        </div>
      </div>
      {links.length > 0 && (
        <div className={styles.trackHeader} aria-hidden="true">
          <svg width="22" height="16" viewBox="0 0 22 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M1 7v2m4-5v8m4-11v14m4-10v6m4-8v10m4-6v2" />
          </svg>
          {links.length} {links.length === 1 ? 'TRACK' : 'TRACKS'}
        </div>
      )}
      <ol className={styles.tracks} aria-label="楽曲一覧">
        {links.map((link, i) => {
          const { title, url, label } = musicTrackFields(link);
          const service = musicService(url);
          const number = String(i + 1).padStart(2, '0');
          const trackName = title === undefined ? `Track ${number}` : title.trim() || '曲名';
          const custom = label.trim() === trackName ? '' : label.trim();
          return (
            <li key={i}>
              <span className={styles.number} aria-hidden="true">{number}</span>
              {service && <span className={styles.icon} data-service={service} role="img" aria-label={service} />}
              <h4>{trackName}</h4>
              {service && (
                <a href={url.trim()} target="_blank" rel="noopener noreferrer ugc nofollow"
                  aria-label={`${trackName} ${custom ? `${service} ${custom}` : suggestedMusicLabel(service)}`}
                >
                  <span>{custom || suggestedMusicLabel(service, true)}</span>
                  <span aria-hidden="true">↗</span>
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </article>
  );
}

function trackError(link: MusicLink) {
  const missing = [];
  if (!link.title?.trim()) missing.push('曲名');
  if (!link.url.trim()) missing.push('配信先URL');
  if (missing.length) return `${missing.join('と')}を入力してください。`;
  return musicService(link.url) ? '' : '配信先にhttpsのURLを入力してください。';
}

function Editor({ value: music, saving, onUploading, onChange }: Props & { value: Music }) {
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(0);
  const id = 'music-panel';
  const { theme, links } = music;
  const overLimit = links.length > MUSIC_TRACK_LIMIT;
  const tracks = links.map(musicTrackFields);
  const active = Math.min(selected, links.length);
  const index = active - 1;
  const link = tracks[index];
  const service = link && musicService(link.url);
  const tabs = [
    { label: '基本情報', error: music.artist.trim() ? '' : 'アーティスト名／バンド名を入力してください。' },
    ...tracks.map((track, i) => ({ label: `曲${i + 1}`, error: trackError(track) })),
  ];
  const problem = tabs[active].error ? tabs[active] : tabs.find(tab => tab.error);
  const reason = overLimit ? `旧形式のリンクを${MUSIC_TRACK_LIMIT}件以内に絞ると編集できます。`
    : problem ? `${problem.label}の${problem.error}`
    : links.length >= MUSIC_TRACK_LIMIT ? `登録できる楽曲は${MUSIC_TRACK_LIMIT}曲までです。` : '';

  function add() {
    if (reason) return;
    onChange({ ...music, links: [...links, { title: '', url: '', label: '' }] });
    setSelected(links.length + 1);
  }

  function edit(patch: Partial<MusicLink>) {
    onChange({ ...music, links: links.map((row, i) => i === index ? { ...link, ...patch } : row) });
  }

  function move(offset: number) {
    const next = [...links];
    const [row] = next.splice(index, 1);
    next.splice(index + offset, 0, row);
    onChange({ ...music, links: next });
    setSelected(active + offset);
  }

  function remove() {
    const next = links.filter((_, i) => i !== index);
    onChange({ ...music, links: next });
    setSelected(Math.min(active, next.length));
  }

  return (
    <fieldset className={`${shared.editor} ${styles.editor}`} disabled={saving || busy}>
      <div className={shared.themes} role="group" aria-label="MUSICのテーマ">
        {MUSIC_THEMES.map(name => (
          <button key={name} type="button" data-theme={name} aria-pressed={theme === name}
            onClick={() => onChange({ ...music, theme: name })}>{name}</button>
        ))}
      </div>
      <BlockEditorTabs panelId={id} label="MUSICの編集" tabs={tabs} selected={active} onSelect={setSelected} />
      <div className={styles.tools}>
        {link ? (
          <div className={shared.actions}>
            <button type="button" aria-label="前へ" disabled={index === 0} onClick={() => move(-1)}>←<span> prev</span></button>
            <button type="button" aria-label="後ろへ" disabled={index === links.length - 1} onClick={() => move(1)}><span>next </span>→</button>
            <button type="button" onClick={remove}>削除</button>
          </div>
        ) : <strong>楽曲 {links.length} / {MUSIC_TRACK_LIMIT}曲</strong>}
        <div className={shared.toolbar}>
          <button type="button" disabled={!!reason} aria-describedby={reason ? id + '-reason' : undefined} onClick={add}>
            ＋ 楽曲を追加
          </button>
        </div>
      </div>
      {reason && <small id={id + '-reason'} role="status" className={styles.reason} data-error={!!problem}>{reason}</small>}
      <div role="tabpanel" id={id} aria-labelledby={id + '-tab-' + active} className={link ? styles.row : shared.fields}>
        {link ? (
          <>
            <label className={styles.titleField}>曲名（必須・{MUSIC_LENGTH.title}文字以内）
              <input disabled={overLimit} required maxLength={MUSIC_LENGTH.title} aria-invalid={!link.title?.trim()}
                placeholder="曲名を入力" value={link.title ?? ''} onChange={e => edit({ title: e.target.value })} />
            </label>
            <label>配信先URL（必須）
              <input type="url" disabled={overLimit} required maxLength={MUSIC_LENGTH.url} aria-invalid={!service}
                placeholder="https://" value={link.url} onChange={e => edit({ url: e.target.value })} />
            </label>
            <label>ボタンの表示名（空欄で自動設定）
              <input disabled={overLimit} maxLength={MUSIC_LENGTH.label} placeholder={service ? suggestedMusicLabel(service, true) : '配信先に応じて表示'}
                value={link.label} onChange={e => edit({ label: e.target.value })} />
            </label>
          </>
        ) : (
          <>
            <label>アーティスト名／バンド名（必須・{music.artist.length} / {MUSIC_LENGTH.artist}）
              <input required maxLength={MUSIC_LENGTH.artist} value={music.artist} aria-invalid={!music.artist.trim()}
                onChange={e => onChange({ ...music, artist: e.target.value })} />
            </label>
            <label>紹介文（{music.description.length} / {MUSIC_LENGTH.description}）
              <textarea rows={2} maxLength={MUSIC_LENGTH.description} value={music.description}
                onChange={e => onChange({ ...music, description: e.target.value })} />
            </label>
            <BlockImageField label="アーティスト画像・ジャケット画像（任意）" id="music-image-info"
              theme={theme} imageUrl={music.imageUrl} endpoint="/api/music/image"
              busy={busy} setBusy={setBusy} onUploading={onUploading}
              onChange={imageUrl => onChange({ ...music, imageUrl })} />
          </>
        )}
      </div>
      <small className={styles.hint}>全曲プレビュー・配信先は別タブで開きます</small>
    </fieldset>
  );
}

export default function MusicBlock(props: Props) {
  if (!props.value && !props.editable) return null;
  const music = props.value ?? newMusic();
  return (
    <section className={shared.root}>
      <h2 data-block-title="">
        <span data-block-handle-slot="" style={{ display: 'contents' }} />
        <span>MUSIC</span>
      </h2>
      {props.editable && <Editor {...props} value={music} />}
      <MusicCard value={music} />
    </section>
  );
}
