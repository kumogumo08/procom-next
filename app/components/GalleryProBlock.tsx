'use client';

import { useEffect, useRef, useState } from 'react';
import { cardBase } from './ui/cardStyles';
import {
  EMPTY_GALLERY, GALLERY_COVERS, GALLERY_THEMES, GALLERY_LAYOUTS, GALLERY_LENGTH, GALLERY_LIMIT, type CoverPosition, type GalleryItem, type GalleryPro,
} from '@/lib/galleryPro';
import { releaseIfOrphan, uploadBoardPhoto } from '@/lib/photoBoardUpload';
import { clampPhotoPositionY } from '@/lib/photoPosition';
import { isSafeProductUrl } from '@/lib/productGallery';
import GalleryView from './GalleryProView';
import styles from './GalleryProBlock.module.css';

type Props = {
  value?: GalleryPro;
  editable: boolean;
  preview?: boolean;
  saving: boolean;
  onUploading: (busy: boolean) => void;
  onChange: (gallery: GalleryPro) => void;
};

const coverLabels = { COVER: 'カバー写真', COLLAGE: 'コラージュ' };
const themeLabels = { WHITE: '白い美術館', BLACK: '夜の展示室', NATURAL: '温かな紙肌', POP: 'カラフル' };

const layoutHints = {
  GRID: '大小の作品を組み合わせて展示', MASONRY: '元の縦横比', SLIDE: 'スライドショー', CARD: '説明付きカード',
};

const center = { x: 50, y: 50 };

function CoverEditor({ item, ratio, close }: {
  item: GalleryItem;
  ratio: number;
  close: (position?: CoverPosition) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [position, setPosition] = useState(item.position ?? center);
  const drag = useRef<{ id: number; x: number; y: number; start: CoverPosition } | null>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog className={styles.crop} ref={dialog} aria-label="表紙位置を調整"
      onCancel={event => { event.preventDefault(); close(); }}>
      <strong>表紙位置を調整</strong>
      <p>画像をドラッグして、枠からはみ出す部分を調整できます。</p>
      <img src={item.imageUrl} alt="表紙位置のプレビュー" draggable={false}
        style={{ aspectRatio: ratio, width: `min(100%, ${ratio * 55}dvh)`, objectPosition: `${position.x}% ${position.y}%` }}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start: position };
        }}
        onPointerMove={event => {
          const point = drag.current;
          if (!point || point.id !== event.pointerId) return;
          const image = event.currentTarget;
          if (!image.naturalWidth || !image.naturalHeight) return;
          const { width, height } = image.getBoundingClientRect();
          // object-fit: cover で枠からはみ出した長さを移動可能な全範囲とする。
          const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
          const dx = image.naturalWidth * scale - width;
          const dy = image.naturalHeight * scale - height;
          setPosition({
            x: dx > 0.01 ? clampPhotoPositionY(point.start.x - (event.clientX - point.x) * 100 / dx) : point.start.x,
            y: dy > 0.01 ? clampPhotoPositionY(point.start.y - (event.clientY - point.y) * 100 / dy) : point.start.y,
          });
        }}
        onLostPointerCapture={() => { drag.current = null; }} />
      <div>
        <button type="button" onClick={() => setPosition(center)}>中央に戻す</button>
        <button type="button" onClick={() => close()}>キャンセル</button>
        <button type="button" className={styles.add} onClick={() => close(position)}>確定</button>
      </div>
    </dialog>
  );
}

function GalleryEditor({ value = EMPTY_GALLERY, saving, onChange, onUploading }: Props) {
  const { items } = value;
  const [selected, setSelected] = useState(0);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const addInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onUploading(false);
    };
  }, [onUploading]);
  const coverRef = useRef<HTMLImageElement>(null);
  const [ratio, setRatio] = useState<number>();
  const item = items[selected];
  const main = items.find(row => row.main) ?? items[0];
  const update = (patch: Partial<GalleryPro>) => onChange({ ...value, ...patch });
  const changeItem = (patch: Partial<GalleryItem>) =>
    update({ items: items.map((row, i) => i === selected ? { ...row, ...patch } : row) });

  function move(delta: number) {
    const next = [...items];
    next.splice(selected, 1);
    next.splice(selected + delta, 0, item);
    if (!main.main && next[0] !== main) next[next.indexOf(main)] = { ...main, position: undefined };
    update({ items: next });
    setSelected(selected + delta);
  }

  function remove() {
    const next = items.filter((_, i) => i !== selected);
    update({ items: next });
    setSelected(Math.max(0, Math.min(selected, next.length - 1)));
    void releaseIfOrphan(item.imageUrl, next);
  }

  async function upload(input: HTMLInputElement, replace: boolean) {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length || progress) return;
    if (!replace && files.length + items.length > GALLERY_LIMIT) {
      setError(`追加できる画像はあと${GALLERY_LIMIT - items.length}枚です。`);
      return;
    }
    setError('');
    onUploading(true);
    let next = [...items];
    try {
      for (const [i, file] of files.entries()) {
        setProgress(`アップロード中 ${i + 1}/${files.length}`);
        const imageUrl = await uploadBoardPhoto(file);
        if (!mounted.current) {
          void releaseIfOrphan(imageUrl, []);
          return;
        }
        if (replace) {
          changeItem({ imageUrl, position: undefined });
          void releaseIfOrphan(item.imageUrl, []);
        } else {
          next = [...next, { imageUrl, title: '', description: '' }];
          update({ items: next });
          setSelected(next.length - 1);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'アップロードに失敗しました。');
    } finally {
      if (mounted.current) {
        setProgress('');
        onUploading(false);
      }
    }
  }

  return (
    <section style={cardBase} className={styles.root}>
      <h2 data-block-title="">
        <span data-block-handle-slot="" style={{ display: 'contents' }} />
        <span>GALLERY PRO</span>
      </h2>
      <fieldset disabled={saving || !!progress} className={styles.editor}>
        <label>ブロックタイトル<input maxLength={GALLERY_LENGTH.title} value={value.title}
          onChange={e => update({ title: e.target.value })} /></label>
        <label>紹介文<textarea maxLength={GALLERY_LENGTH.description} value={value.description}
          onChange={e => update({ description: e.target.value })} /></label>
        <div className={styles.setting}>
          <strong>プロフィールのカード</strong>
          <div className={styles.covers} role="group" aria-label="カードの種類">
            {GALLERY_COVERS.map(cover => (
              <button type="button" key={cover} aria-pressed={cover === value.cover} onClick={() => update({ cover })}>
                {coverLabels[cover]}
              </button>
            ))}
          </div>
          <small>表紙を指定しない場合は先頭の画像を使用します。コラージュには表紙を含めて最大3枚を表示します。</small>
        </div>
        <div className={styles.setting}>
          <strong>展示テーマ</strong>
          <div className={styles.layouts} role="group" aria-label="展示テーマ">
            {GALLERY_THEMES.map(theme => (
              <button type="button" key={theme} aria-pressed={theme === value.theme} onClick={() => update({ theme })}>
                <span className={styles.swatch} data-theme={theme} aria-hidden="true">Aa</span>
                {theme}<small>{themeLabels[theme]}</small>
              </button>
            ))}
          </div>
        </div>
        <strong>展示レイアウト</strong>
        <div className={styles.layouts} role="group" aria-label="表示形式">
          {GALLERY_LAYOUTS.map(layout => (
            <button type="button" key={layout} aria-pressed={layout === value.layout} onClick={() => update({ layout })}>
              {layout === 'GRID' ? 'ART GALLERY' : layout}<small>{layoutHints[layout]}</small>
            </button>
          ))}
        </div>
        {!!items.length && <GalleryView value={value} preview coverRef={coverRef} />}
        <input type="file" hidden multiple ref={addInput} accept="image/jpeg,image/png,image/webp"
          onChange={e => void upload(e.currentTarget, false)} />
        <input type="file" hidden ref={replaceInput} accept="image/jpeg,image/png,image/webp"
          onChange={e => void upload(e.currentTarget, true)} />
        <button type="button" className={styles.add} disabled={items.length >= GALLERY_LIMIT}
          onClick={() => addInput.current?.click()}>
          {progress || `＋ 画像を追加（${items.length} / ${GALLERY_LIMIT}枚）`}
        </button>
        {error && <p role="alert">{error}</p>}
        {!!items.length && <div className={styles.thumbs}>
          {items.map((row, i) => (
            <button type="button" key={row.imageUrl} aria-pressed={i === selected}
              aria-label={`${i + 1}枚目を編集`} onClick={() => setSelected(i)}>
              {row.main && <span>MAIN</span>}
              <img loading="lazy" decoding="async" src={row.imageUrl} alt={row.title} />
            </button>
          ))}
        </div>}
        {item && <div className={styles.details}>
          <div className={styles.actions}>
            <strong>{selected + 1}枚目</strong>
            <button type="button" disabled={!selected} onClick={() => move(-1)}>← prev</button>
            <button type="button" disabled={selected === items.length - 1} onClick={() => move(1)}>next →</button>
            <button type="button" onClick={() => replaceInput.current?.click()}>差し替え</button>
            <button type="button" className={styles.mainButton} disabled={item.main} onClick={() =>
              update({ items: items.map(row => ({ ...row, main: row === item, position: row === main && row === item ? row.position : undefined })) })
            }>{item.main ? '✓ 表紙に設定済み' : '表紙にする'}</button>
            {item === main && <button type="button" onClick={() => {
              const frame = coverRef.current?.getBoundingClientRect();
              if (frame?.height) setRatio(frame.width / frame.height);
            }}>表紙位置を調整</button>}
            {ratio && <CoverEditor item={item} ratio={ratio} close={position => {
              if (position) changeItem({ position });
              setRatio(undefined);
            }} />}
            <button type="button" onClick={remove}>削除</button>
          </div>
          <label>画像タイトル<input maxLength={GALLERY_LENGTH.title} value={item.title}
            onChange={e => changeItem({ title: e.target.value })} /></label>
          <label>画像の説明文<textarea maxLength={GALLERY_LENGTH.description} value={item.description}
            onChange={e => changeItem({ description: e.target.value })} /></label>
        </div>}
        <label>外部リンクURL<input type="url" placeholder="https://" maxLength={GALLERY_LENGTH.url}
          value={value.url} onChange={e => update({ url: e.target.value })} /></label>
        {value.url.trim() && !isSafeProductUrl(value.url) && <p role="alert">httpsのURLを入力してください。</p>}
        <label>ボタン名<input placeholder="詳しく見る" maxLength={GALLERY_LENGTH.button}
          value={value.button} onChange={e => update({ button: e.target.value })} /></label>
      </fieldset>
    </section>
  );
}

export default function GalleryProBlock(props: Props) {
  return props.editable ? <GalleryEditor {...props} /> : props.value ? <GalleryView value={props.value} preview={props.preview} /> : null;
}
