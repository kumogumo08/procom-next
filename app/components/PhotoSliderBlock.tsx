'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_PROFILE_PHOTOS } from '@/lib/profilePhotoDraft';
import PhotoSlider from '@/components/PhotoSlider';
import ProfileActivityTabs from '@/components/ProfileActivityTabs';
import UserPageTopGallery from '@/components/UserPageTopGallery';
import { clampPhotoPositionY, clampPhotoView, zoomPhotoView, type PhotoView } from '@/lib/photoPosition';
import {
  currentIndexAfterMoveToFront,
  currentIndexAfterSwap,
  movePhotoToFront,
  swapPhotoWithNext,
  swapPhotoWithPrev,
} from '@/lib/photoOrder';
import styles from './PhotoEditCard.module.css';

export type Photo = {
  url: string;
  /** 追加したローカル画像だけ。保存データには含めない。 */
  pending?: boolean;
  /** 縦方向のトリミング位置 0=上 100=下（object-position: center Y%） */
  position?: number;
  /** 未設定のときは従来の cover。zoom=1 は全体表示、最大 3 */
  view?: PhotoView;
};

const icons = {
  photos: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 17l5-5 4 4 4-5 5 5M16 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
  adjust: 'M3 7h4m5 0h9M3 17h9m5 0h4M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
  left: 'M20 12H4m7-7-7 7 7 7',
  right: 'M4 12h16m-7-7 7 7-7 7',
  star: 'm12 3 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9Z',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7',
  plus: 'M12 4v16M4 12h16',
  check: 'm4 12 5 5L20 6',
};

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  );
}

const tabs = [
  { id: 'photos', label: '写真管理' },
  { id: 'adjust', label: '表示調整' },
] as const;

type Props = {
  uid: string;
  photos: Photo[];
  setPhotos?: React.Dispatch<React.SetStateAction<Photo[]>>; // optional に変更
  onSave: () => void;
  isSaving: boolean;
  isDirty: boolean;
  isAdding: boolean;
  setIsAdding: (adding: boolean) => void;
  /** false のとき下部カルーセル非表示（上部ギャラリーと併用時） */
  showPhotoCarousel?: boolean;
  /** 本人の公開プロフィールだけ。カルーセル直下の切り替え */
  showProfileActivityTabs?: boolean;
};

function resizeImage(file: File, maxWidth = 800): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();

    reader.onerror = img.onerror = () => reject(new Error('画像を読み込めませんでした。'));
    reader.onload = (e) => {
      img.src = e.target?.result as string;
    };

    img.onload = () => {
      const scale = maxWidth / img.width;
      const canvas = document.createElement('canvas');
      canvas.width = maxWidth;
      canvas.height = img.height * scale;

      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('画像を変換できませんでした。'));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('画像を変換できませんでした。'));
      }, 'image/jpeg', 0.8);
    };

    reader.readAsDataURL(file);
  });
}

export default function PhotoSliderBlock({
  uid,
  photos,
  setPhotos,
  onSave,
  isSaving: isSavingPhotos,
  isDirty,
  isAdding,
  setIsAdding,
  showPhotoCarousel = true,
  showProfileActivityTabs = false,
}: Props) {
  const [tab, setTab] = useState<typeof tabs[number]['id']>('photos');
  const [current, setCurrent] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const editorRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const remaining = Math.max(0, MAX_PROFILE_PHOTOS - photos.length);
  const addDisabled = !remaining || isAdding || isSavingPhotos;

  useEffect(() => {
    setCurrent((c) => (photos.length === 0 ? 0 : Math.min(c, photos.length - 1)));
  }, [photos.length]);

  // 未保存バーや固定の追加ボタンで、表示中の編集操作が隠れる分だけスクロールする。
  useEffect(() => {
    const editor = editorRef.current;
    if (!isDirty || !editor || !window.matchMedia('(max-width: 800px)').matches) return;
    const { top } = editor.getBoundingClientRect();
    if (top >= 0 && top < window.innerHeight) editor.scrollIntoView({ block: 'nearest' });
  }, [isDirty, tab]);

  const setPositionY = useCallback(
    (y: number) => {
      if (!setPhotos) return;
      const nextY = clampPhotoPositionY(y);
      setPhotos((prev) =>
        prev.map((p, i) => (i === current ? { ...p, position: nextY } : p))
      );
    },
    [setPhotos, current]
  );

  const setCurrentView = useCallback(
    (view: PhotoView) => {
      if (!setPhotos) return;
      const next = clampPhotoView(view);
      setPhotos((prev) => prev.map((p, i) => (i === current ? { ...p, view: next } : p)));
    },
    [setPhotos, current]
  );

  const clearCurrentView = useCallback(() => {
    if (!setPhotos) return;
    setPhotos((prev) =>
      prev.map((p, i) => {
        if (i !== current || !p.view) return p;
        const rest = { ...p };
        delete rest.view;
        return rest;
      })
    );
  }, [setPhotos, current]);

  const setMainPhoto = useCallback(
    (photoIndex: number) => {
      if (!setPhotos) return;
      setPhotos((prev) => movePhotoToFront(prev, photoIndex));
      setCurrent((c) => currentIndexAfterMoveToFront(photoIndex, c));
    },
    [setPhotos]
  );

  const movePhotoLeft = useCallback(
    (photoIndex: number) => {
      if (!setPhotos || photoIndex <= 0) return;
      const i = photoIndex;
      const j = i - 1;
      setPhotos((prev) => swapPhotoWithPrev(prev, i));
      setCurrent((c) => currentIndexAfterSwap(j, i, c));
    },
    [setPhotos]
  );

  const movePhotoRight = useCallback(
    (photoIndex: number) => {
      if (!setPhotos) return;
      const i = photoIndex;
      const j = i + 1;
      setPhotos((prev) => swapPhotoWithNext(prev, i));
      setCurrent((c) => currentIndexAfterSwap(i, j, c));
    },
    [setPhotos]
  );

  const view = photos[current]?.view;
  const currentY = clampPhotoPositionY(photos[current]?.position);

  const removePhoto = (index: number) => {
    if (!setPhotos) return;
    setPhotos(prev => prev.filter((_, i) => i !== index));
    if (index < current || current === photos.length - 1) {
      setCurrent(Math.max(0, current - 1));
    }
  };

  const processFileList = async (files: FileList | null) => {
    if (!files?.length || !setPhotos || addDisabled) return;
    const selected = Array.from(files).slice(0, remaining);
    if (files.length > remaining) alert(`先頭の${remaining}枚だけ追加します。`);

    setIsAdding(true);
    try {
      const added: Photo[] = [];
      for (const file of selected) {
        const resizedBlob = await resizeImage(file);
        const url = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(new Error('画像を読み込めませんでした。'));
          reader.readAsDataURL(resizedBlob);
        });
        added.push({ url, position: 50, pending: true });
      }
      setPhotos(prev => [...prev, ...added].slice(0, MAX_PROFILE_PHOTOS));
    } catch {
      alert('写真を追加できませんでした。画像ファイルを確認してください。');
    } finally {
      setIsAdding(false);
    }
  };

  const handlePhotoInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    void processFileList(e.target.files);
    e.target.value = '';
  };

  return (
    <>
      {showPhotoCarousel ? (
        <PhotoSlider
          photos={photos}
          current={current}
          onPrev={() => setCurrent((c) => (c === 0 ? photos.length - 1 : c - 1))}
          onNext={() => setCurrent((c) => (c === photos.length - 1 ? 0 : c + 1))}
        />
      ) : null}

      {!showPhotoCarousel && setPhotos && photos.length > 0 && (
        <UserPageTopGallery
          photos={photos}
          activeIndex={current}
          onActiveIndexChange={setCurrent}
          enableDragPosition={!isSavingPhotos}
          onDragPositionY={setPositionY}
          onEditView={setCurrentView}
        />
      )}
      {showProfileActivityTabs && !showPhotoCarousel && setPhotos && (
        <ProfileActivityTabs current="profile" profileUid={uid} />
      )}

      {setPhotos && (
        <section ref={editorRef} className={`${styles.editor} photo-upload auth-only`} aria-label="プロフィール写真の編集">
          <div className={styles.header}>
            <div className={styles.tabs} role="tablist" aria-label="写真の編集方法">
              {tabs.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`photo-tab-${id}`}
                  aria-selected={tab === id}
                  aria-controls="photo-panel"
                  tabIndex={tab === id ? 0 : -1}
                  onClick={() => setTab(id)}
                  onKeyDown={e => {
                    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
                    e.preventDefault();
                    const next = e.key === 'Home' ? 'photos' : e.key === 'End' ? 'adjust'
                      : id === 'photos' ? 'adjust' : 'photos';
                    setTab(next);
                    document.getElementById(`photo-tab-${next}`)?.focus();
                  }}
                >
                  <Icon name={id} />
                  {label}
                </button>
              ))}
            </div>
            <span id="photoStatus" className={styles.status} role="status">
              {isAdding ? '追加中…' : (
                <>
                  <span>{photos.length} / {MAX_PROFILE_PHOTOS}枚</span>
                  残り{remaining}枚
                </>
              )}
            </span>
            <button
              type="button"
              id="savePhotosBtn"
              className={styles.save}
              onClick={onSave}
              disabled={!isDirty || isAdding || isSavingPhotos}
              aria-busy={isSavingPhotos}
              aria-label={isSavingPhotos ? '写真を保存中' : '写真を保存'}
            >
              <Icon name="check" />
              {isSavingPhotos ? '保存中' : '保存'}
            </button>
          </div>

          <div className={styles.content}>
            <div
              role="group"
              aria-label="編集する写真"
              className={styles.thumbs}
              onDragOver={e => {
                e.preventDefault();
                if (!addDisabled) setDragOver(true);
              }}
              onDragLeave={e => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
              }}
              onDrop={e => {
                e.preventDefault();
                setDragOver(false);
                void processFileList(e.dataTransfer.files);
              }}
            >
              {photos.map((photo, i) => (
                <button
                  key={i}
                  type="button"
                  className={styles.thumb}
                  aria-label={`写真 ${i + 1}${i === 0 ? '（メイン）' : ''}`}
                  aria-pressed={current === i}
                  onClick={() => setCurrent(i)}
                >
                  <img
                    src={photo.url}
                    alt=""
                    draggable={false}
                    style={{ objectPosition: `center ${clampPhotoPositionY(photo.position)}%` }}
                  />
                  {i === 0 && <span className={styles.badge}>メイン</span>}
                </button>
              ))}
              {remaining > 0 && (
                <button
                  type="button"
                  className={`${styles.add} ${dragOver ? styles.dragOver : ''}`}
                  style={{ gridColumn: `span ${remaining}` }}
                  disabled={addDisabled}
                  aria-label="写真を追加"
                  aria-describedby="photoStatus"
                  title="写真を追加（複数選択・ドラッグ＆ドロップ可）"
                  onClick={() => inputRef.current?.click()}
                >
                  {Array.from({ length: remaining }, (_, i) => (
                    <span key={i}><Icon name="plus" /></span>
                  ))}
                </button>
              )}
              <input
                type="file"
                accept="image/*"
                multiple
                hidden
                id="photoInput"
                ref={inputRef}
                disabled={addDisabled}
                onChange={handlePhotoInput}
              />
            </div>

            <div role="tabpanel" id="photo-panel" aria-labelledby={`photo-tab-${tab}`}>
              {!photos.length ? (
                <p className={styles.empty}>＋ から写真を追加できます（最大{MAX_PROFILE_PHOTOS}枚）</p>
              ) : tab === 'photos' ? (
                <div className={styles.actions}>
                  <button type="button" disabled={current === 0} onClick={() => movePhotoLeft(current)}
                    title="左へ移動" aria-label={`写真 ${current + 1} を左へ`}>
                    <Icon name="left" />
                  </button>
                  <button type="button" disabled={current === photos.length - 1} onClick={() => movePhotoRight(current)}
                    title="右へ移動" aria-label={`写真 ${current + 1} を右へ`}>
                    <Icon name="right" />
                  </button>
                  <button type="button" className={styles.main} disabled={current === 0}
                    onClick={() => setMainPhoto(current)} title="先頭の写真がメインになります">
                    <Icon name="star" />
                    {current === 0 ? 'メイン写真' : 'メインにする'}
                  </button>
                  <button type="button" className={styles.remove} onClick={() => removePhoto(current)}
                    title="選択した写真を削除" aria-label={`写真 ${current + 1} を削除`}>
                    <Icon name="trash" />
                    <span>削除</span>
                  </button>
                </div>
              ) : (
                <div className={styles.adjust}>
                  <div className={styles.row} title={view ? '拡大中はプレビューをドラッグして位置を調整できます' : undefined}>
                    <label htmlFor="photoPositionY">縦位置</label>
                    <input
                      id="photoPositionY"
                      type="range"
                      min={0}
                      max={100}
                      value={currentY}
                      disabled={!!view}
                      onChange={e => setPositionY(Number(e.target.value))}
                    />
                    <span>{view ? '—' : `${Math.round(currentY)}%`}</span>
                  </div>
                  <div className={styles.presets}>
                    {['上', '中央', '下'].map((label, i) => (
                      <button key={label} type="button" disabled={!!view} onClick={() => setPositionY(i * 50)}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className={styles.row}>
                    <label htmlFor="photoZoom-zoom">拡大</label>
                    <input
                      id="photoZoom-zoom"
                      type="range"
                      min={1}
                      max={3}
                      step={0.01}
                      value={view?.zoom ?? 1}
                      onChange={e => setCurrentView(zoomPhotoView(
                        view ?? { zoom: 1, x: 0.5, y: 0.5 }, Number(e.target.value)
                      ))}
                    />
                    <span>{view ? `${view.zoom.toFixed(2)}×` : '自動'}</span>
                  </div>
                  <div className={styles.presets}>
                    <button type="button" onClick={() => setCurrentView({ zoom: 1, x: 0.5, y: 0.5 })}>
                      全体表示
                    </button>
                    <button type="button" onClick={clearCurrentView} disabled={!view}>リセット</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
