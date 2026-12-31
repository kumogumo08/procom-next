'use client';

import Image from 'next/image';
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { MUSIC_LENGTH, MUSIC_THEMES, musicService, suggestedMusicLabel } from '@/lib/music';
import {
  LINK_LIMIT, TRACK_LIMIT, RELEASE_TYPES, MUSIC_SERVICES, newMusicPro, trackError, videoId, trackVideoId,
  serviceSlot, serviceFields, updateService, cardKind, youtubePlaylist, automaticTitles, currentVideo, type ServiceSlot,
  type MusicPro, type Track, type ReleaseType, type VideoMap, type VideoInfo,
} from '@/lib/musicPro';
import { blockImageSrc, releaseIfOrphan } from '@/lib/photoBoardUpload';
import BlockEditorTabs from './BlockEditorTabs';
import BlockImageField from './BlockImageField';
import { BlockInfoPopup } from './BlockPlacementControls';
import shared from './ServiceMenuBlock.module.css';
import styles from './MusicBlock.module.css';
import pro from './MusicProBlock.module.css';

const youtube = process.env.NEXT_PUBLIC_MUSIC_PRO_YOUTUBE_DISABLED !== '1';

type Props = {
  value?: MusicPro;
  saved?: MusicPro;
  showErrorRef?: React.Ref<(index?: number) => void>;
  videos: VideoMap;
  setVideos: React.Dispatch<React.SetStateAction<VideoMap>>;
  editable: boolean;
  saving: boolean;
  onUploading: (busy: boolean) => void;
  onChange: (value: MusicPro) => void;
};

// 編集中の入力だけを照会し、保存済みの曲を開くたびに再取得しない。
const failed = '楽曲情報を自動取得できませんでした。タイトルやジャケット画像を手動で登録してください。';
function useVideoLookup(setVideos: Props['setVideos'], track?: Track) {
  const [results, setResults] = useState<Record<string, 'pending' | 'failed' | undefined>>({});
  const [requested, setRequested] = useState('');
  const present = !!requested && track?.links.some(link => videoId(link.url) === requested);
  useEffect(() => {
    if (!requested || !present) return;
    const timer = setTimeout(async () => {
      const id = requested;
      setRequested('');
      setResults(prev => ({ ...prev, [id]: 'pending' }));
      try {
        const response = await fetch('/api/music-pro/youtube?id=' + id, { method: 'POST', cache: 'no-store' });
        if (!response.ok) throw new Error();
        const data: VideoInfo = await response.json();
        setVideos(prev => ({ ...prev, [id]: data }));
        setResults(prev => ({ ...prev, [id]: undefined }));
      } catch {
        setResults(prev => ({ ...prev, [id]: 'failed' }));
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [requested, present, setVideos]);

  return { results, requested, setRequested };
}

function destination(url: string) {
  const service = musicService(url);
  if (!service) return null;
  if (service === 'bandcamp.com' || service.endsWith('.bandcamp.com')) return { service: 'Bandcamp', action: 'details' };
  if (serviceSlot(url) === 'YouTube') return { service: service === 'YouTube Music' ? service : 'YouTube', action: '聴く' };
  return { service, action: suggestedMusicLabel(service, true) };
}

function Destinations({ links }: Pick<Track, 'links'>) {
  const buttons = links.map(({ url, label, slot }, j) => {
    if (slot && serviceSlot(url) !== slot) return null;
    const target = destination(url);
    if (!target) return null;
    const { service, action } = target;
    return <a key={j} href={url.trim()} target="_blank" rel="noopener noreferrer ugc nofollow">
      <span className={styles.icon} data-service={service === 'YouTube' ? 'YouTube Music' : service} aria-hidden="true" />
      <span>{service}{label.trim() && serviceSlot(url) && label.trim() !== action && label.trim() !== service ? ' · ' + label.trim() : ''}</span>
      <strong>{serviceSlot(url) ? action : label.trim() || action} ↗</strong>
    </a>;
  }).filter(Boolean);
  return buttons.length ? <div className={pro.links}>{buttons}</div> : null;
}

function MusicCard({ value, videos, selected = 0 }: { value: MusicPro; videos: VideoMap; selected?: number }) {
  const [open, setOpen] = useState('');
  const { theme, artist, description, imageUrl, tracks } = value;
  return (
    <article className={styles.card} data-theme={theme}>
      {!selected && (artist || imageUrl || description) && <div className={styles.artist}>
        {imageUrl && <Image src={blockImageSrc(imageUrl)} width={256} height={256} alt="" unoptimized />}
        <div>
          {artist.trim() && <h3>{artist.trim()}</h3>}
          {description.trim() && <p>{description.trim()}</p>}
        </div>
      </div>}
      {!selected && !!tracks.length && <div className={styles.trackHeader}>{tracks.length} {tracks.length === 1 ? 'RELEASE' : 'RELEASES'}</div>}
      <ol className={pro.list} aria-label="作品一覧">
        {tracks.map((track, i) => {
          if (selected && selected !== i + 1) return null;
          const source = youtube && trackVideoId(track);
          const info = source ? currentVideo(videos, source) : undefined;
          const kind = cardKind(track);
          const title = track.title.trim();
          const id = track.links.some(link => link.preview) && info?.embeddable && source;
          const thumbnail = !track.imageUrl && info?.thumbnail;
          const videoUrl = 'https://www.youtube.com/watch?v=' + source;
          const key = i + '-' + id;
          const number = String(i + 1).padStart(2, '0');
          return (
            <li key={key}>
              <div className={pro.song} data-kind={kind}>
                {track.imageUrl
                  ? <Image src={blockImageSrc(track.imageUrl)} width={192} height={192} alt="" unoptimized loading="lazy" />
                  : thumbnail ? <a href={videoUrl} target="_blank" rel="noopener noreferrer ugc nofollow" aria-label="YouTubeで動画を開く">
                    <Image src={thumbnail} width={320} height={180} alt="" unoptimized loading="lazy" />
                  </a> : <span className={pro.disc} aria-hidden="true" />}
                <div>
                  <small>{number}　{RELEASE_TYPES[kind]}</small>
                  {title && <h4>{title}</h4>}
                  {!title && !info && <h4>{kind === 'video' ? 'YouTube 動画' : 'タイトル'}</h4>}
                  {(track.artist || artist) && <p>{track.artist || artist}</p>}
                  {info && <a className={pro.source} href={videoUrl} target="_blank" rel="noopener noreferrer ugc nofollow">
                    <span>YouTube{info.channel && ' · ' + info.channel} ↗</span>
                    {title ? <span>{info.title}</span> : <strong>{info.title}</strong>}
                  </a>}
                  {track.description && <p>{track.description}</p>}
                </div>
              </div>
              {id && <div className={pro.video}>
                <button type="button" aria-label={open === key ? '動画を閉じる' : 'YouTube動画で試聴'} aria-expanded={open === key} onClick={() => setOpen(open === key ? '' : key)}>
                  {open === key ? 'close' : '▶ YouTube動画で試聴'}
                </button>
                {open === key && <iframe title={(info?.title || title) + ' · YouTube'}
                  src={'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=0'}
                  referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />}
              </div>}
              <Destinations links={track.links} />
            </li>
          );
        })}
      </ol>
    </article>
  );
}

function Editor({ value, saved, showErrorRef, videos, setVideos, saving, onUploading, onChange }: Props & { value: MusicPro }) {
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(0);
  const { theme, tracks } = value;
  const active = Math.min(selected, tracks.length);
  const index = active - 1;
  const track = tracks[index];
  const { results, requested, setRequested } = useVideoLookup(setVideos, track);
  const { fields, extra } = serviceFields(track?.links ?? []);
  const id = track && youtube && trackVideoId(track);
  const videoLink = id ? track.links.find(row => videoId(row.url) === id) : undefined;
  const result = id ? (currentVideo(videos, id) ?? results[id]) : undefined;
  const titles = automaticTitles(tracks, saved, videos);
  const tabs = [
    { label: '基本情報', error: '' },
    ...tracks.map((row, i) => ({ label: String(i + 1).padStart(2, '0'), error: trackError(row, titles[i]) })),
  ];
  const panel = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const titleOptional = titles[index];
  const waiting = id && (requested === id || result === 'pending');
  const hasManualTitle = !!track?.title.trim();
  const manualNeeded = !!track && !hasManualTitle && !waiting && !titleOptional &&
    (!!id || track.links.some(link => link.slot === 'YouTube' ? youtubePlaylist(link.url) :
      !link.slot || serviceSlot(link.url) === link.slot));

  useEffect(() => {
    if (!details.current) return;
    if (manualNeeded) details.current.open = true;
    else if (titleOptional && !hasManualTitle) details.current.open = false;
  }, [active, hasManualTitle, manualNeeded, titleOptional]);

  useImperativeHandle(showErrorRef, () => (missing?: number) => {
    const invalid = missing === undefined ? tabs.findIndex(tab => tab.error) : missing + 1;
    setSelected(Math.max(0, invalid));
    // タブ切替と保存中のdisabled解除が反映されてからフォーカスする。
    requestAnimationFrame(() => {
      if (details.current) details.current.open = true;
      const field = panel.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
        panel.current?.querySelector<HTMLElement>('input');
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: 'center' });
    });
  });

  const problem = tabs.find(tab => tab.error);
  const reason = problem ? problem.label + 'の' + problem.error : tracks.length >= TRACK_LIMIT ? '登録は20件までです。' : '';
  const others = tracks.filter((_, i) => i !== index);
  const otherItems = track ? [value, ...others] : others;

  function change(next: Track[], tab = active) {
    onChange({ ...value, tracks: next });
    setSelected(tab);
  }
  function edit(patch: Partial<Track>) {
    change(tracks.map((row, i) => i === index ? { ...row, ...patch } : row));
  }
  function changeService(name: ServiceSlot, url: string) {
    const links = updateService(track.links, name, url, youtube);
    const nextId = youtube && trackVideoId({ ...track, links });
    if (nextId && nextId !== id && !currentVideo(videos, nextId) && results[nextId] !== 'pending') {
      setRequested(nextId);
    }
    edit({ links });
  }
  function move(offset: number) {
    const next = [...others];
    next.splice(index + offset, 0, track);
    change(next, active + offset);
  }
  function remove() {
    change(others, Math.min(active, others.length));
    void releaseIfOrphan(track.imageUrl, otherItems);
  }
  const infoFields = (
    <div className={shared.fields}>
      {track ? <>
        <div className={shared.pair}>
          <label>種別
            <select value={cardKind(track)} onChange={e => edit({ kind: e.target.value as ReleaseType })}>
              {Object.entries(RELEASE_TYPES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          <label>アーティスト名
            <input maxLength={MUSIC_LENGTH.artist} placeholder={value.artist || '任意'} value={track.artist ?? ''}
              onChange={e => edit({ artist: e.target.value })} />
          </label>
        </div>
        <label>タイトル{titleOptional ? '（任意・入力内容を優先）' : '（必須）'}
          <input aria-invalid={!titleOptional && !track.title.trim()} maxLength={MUSIC_LENGTH.title} value={track.title}
            placeholder={cardKind(track) === 'album' ? 'アルバム名' : '作品名を入力'} onChange={e => edit({ title: e.target.value })} />
          {!titleOptional && !track.title.trim() && <small>タイトルを入力してください。</small>}
        </label>
      </> : <label>共通のアーティスト名／バンド名（任意）
        <input aria-invalid={!tracks.length && !value.artist.trim()} maxLength={MUSIC_LENGTH.artist} value={value.artist} onChange={e => onChange({ ...value, artist: e.target.value })} />
      </label>}
      <label>紹介文（{(track ?? value).description.length} / {MUSIC_LENGTH.description}）
        <textarea rows={2} maxLength={MUSIC_LENGTH.description} value={(track ?? value).description}
          onChange={e => track ? edit({ description: e.target.value }) : onChange({ ...value, description: e.target.value })} />
      </label>
      <BlockImageField key={active} id="music-pro-image" label={track ? 'ジャケット画像' : 'アーティスト画像'}
        theme={theme} imageUrl={(track ?? value).imageUrl} otherItems={otherItems}
        busy={busy} setBusy={setBusy} onUploading={onUploading}
        onChange={imageUrl => track ? edit({ imageUrl }) : onChange({ ...value, imageUrl })} />
    </div>
  );

  return (
    <>
      <fieldset className={shared.editor + ' ' + styles.editor} disabled={saving || busy}>
        <div className={shared.themes} role="group" aria-label="MUSIC PROのテーマ">
          {MUSIC_THEMES.map(name => <button key={name} type="button" data-theme={name} aria-pressed={theme === name}
            onClick={() => onChange({ ...value, theme: name })}>{name}</button>)}
        </div>
        <BlockEditorTabs panelId="music-pro-panel" label="MUSIC PROの編集" tabs={tabs} selected={active} onSelect={setSelected} />
        <div className={styles.tools}>
          {track ? <div className={shared.actions}>
            <button type="button" disabled={!index} onClick={() => move(-1)}>← prev</button>
            <button type="button" disabled={active === tracks.length} onClick={() => move(1)}>next →</button>
            <button type="button" onClick={remove}>削除</button>
          </div> : <strong>作品 {tracks.length} / {TRACK_LIMIT}件</strong>}
          <div className={shared.toolbar}>
            <button type="button" disabled={!!reason} onClick={() => change([...tracks,
              { title: '', imageUrl: '', description: '', links: [] }], tracks.length + 1)}>＋ 作品を追加</button>
          </div>
        </div>
        {reason && <small role="status" className={styles.reason} data-error={!!problem}>{reason}</small>}
        <div ref={panel} className={shared.fields} role="tabpanel" id="music-pro-panel" aria-labelledby={'music-pro-panel-tab-' + active}>
          {track && <>
            <div className={shared.imageLabel}>配信・購入先（1件から登録可能）
              <BlockInfoPopup id="music-pro-guide" label="楽曲情報と試聴について">
                {youtube && 'YouTube・YouTube Musicの動画URLから動画名、チャンネル名、サムネイル、埋め込み可否を取得します。試聴は解除できます。'}
                その他の配信先・プレイリストはリンクのみです。作品の種別を確認し、タイトルやアーティスト名を入力してください。手動登録したジャケットを優先します。
              </BlockInfoPopup>
            </div>
            <div className={pro.services}>
              {MUSIC_SERVICES.map(({ name, example }) => {
                const position = fields.get(name);
                const link = position === undefined ? undefined : track.links[position];
                const mismatch = !!link && serviceSlot(link.url) !== name;
                return <label key={name}>
                  <span><i className={styles.icon} data-service={name === 'YouTube' ? 'YouTube Music' : name} aria-hidden="true" />
                    {name === 'YouTube' ? 'YouTube／YouTube Music' : name}
                  </span>
                  <input type="url" inputMode="url" autoCapitalize="none" spellCheck={false}
                    placeholder={example} maxLength={MUSIC_LENGTH.url} value={link?.url ?? ''}
                    disabled={!link && track.links.length >= LINK_LIMIT} aria-invalid={mismatch}
                    onChange={e => changeService(name, e.target.value)} />
                  {mismatch && <small>{name}のhttpsのURLを入力してください。</small>}
                </label>;
              })}
            </div>
            {extra.length > 0 && <details className={pro.existing}>
              <summary>その他の登録済みリンク（{extra.length}件）</summary>
              {extra.map(i => {
                const link = track.links[i];
                return <div key={i}>
                  <a href={link.url} target="_blank" rel="noopener noreferrer ugc nofollow">{link.label || musicService(link.url)} ↗</a>
                  <button type="button" onClick={() => edit({ links: track.links.filter((_, j) => i !== j) })}>リンクを削除</button>
                </div>;
              })}
            </details>}
            {track.links.length >= LINK_LIMIT && <small>既存のリンクを含めて最大{LINK_LIMIT}件です。</small>}
            {id ? <div className={pro.videoInfo}>
              <div className={pro.lookup} role="status">
                {requested === id || result === 'pending' ? 'YouTubeの動画情報を確認中…'
                  : result && result !== 'failed' ? <>
                    <a href={'https://www.youtube.com/watch?v=' + id} target="_blank" rel="noopener noreferrer ugc nofollow">
                      YouTube · {result.title}
                    </a>
                    <small>{result.embeddable ? '埋め込み可' : '埋め込み不可・外部リンクのみ表示します。'}</small>
                  </> : <>
                    {!manualNeeded && <small>{failed}</small>}
                    <button type="button" onClick={() => setRequested(id)}>動画情報を再取得</button>
                  </>}
              </div>
              {typeof result === 'object' && result.embeddable && <div className={pro.controls}>
                <button type="button" aria-pressed={!!videoLink?.preview}
                  onClick={() => edit({ links: track.links.map(row => ({
                    ...row, preview: row === videoLink && !videoLink.preview,
                  })) })}>
                  {videoLink?.preview ? '✓ 試聴に使用中・解除' : '試聴用の動画に設定'}
                </button>
              </div>}
            </div> : null}
          </>}
          {track ? (
            <details key={active} ref={details} className={pro.details}>
              <summary>作品情報を編集する</summary>
              {manualNeeded && <small role="status">取得できなかった情報を手動で入力してください</small>}
              {infoFields}
            </details>
          ) : infoFields}
        </div>
      </fieldset>
      <div className={pro.previewLabel}>{track ? 'カードのプレビュー' : '一覧プレビュー'}</div>
      <MusicCard key={active} value={value} videos={videos} selected={active} />
    </>
  );
}

export default function MusicProBlock(props: Props) {
  if (!props.value && !props.editable) return null;
  const value = props.value ?? newMusicPro();
  return (
    <section className={shared.root}>
      <h2 data-block-title="">
        <span data-block-handle-slot="" style={{ display: 'contents' }} />
        <span>MUSIC PRO</span>
      </h2>
      {props.editable ? <Editor {...props} value={value} /> : <MusicCard value={value} videos={props.videos} />}
    </section>
  );
}
