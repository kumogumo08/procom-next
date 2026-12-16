'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Photo } from '@/components/PhotoSliderBlock';
import {
  clampPhotoPositionY,
  cssObjectPositionFromPhotoY,
  layoutPhotoView,
  photoViewAfterDrag,
  zoomPhotoView,
  type PhotoFrameBox,
  type PhotoView,
} from '@/lib/photoPosition';
import styles from './UserPageTopGallery.module.css';

type Props = {
  photos: Photo[];
  /** 指定時は表示インデックスを親と同期（編集 UI 用） */
  activeIndex?: number;
  onActiveIndexChange?: (i: number) => void;
  /** 本人の編集中だけ。未調整は縦位置、調整後は拡大と移動 */
  enableDragPosition?: boolean;
  onDragPositionY?: (y: number) => void;
  onEditView?: (view: PhotoView) => void;
};

function frameMetrics(frame: HTMLElement): (PhotoFrameBox & { scaleX: number; scaleY: number }) | null {
  const img = frame.querySelector('img');
  if (!(img instanceof HTMLImageElement) || !img.naturalWidth || !img.naturalHeight) return null;
  const frameW = frame.clientWidth;
  const frameH = frame.clientHeight;
  if (!(frameW > 0 && frameH > 0)) return null;
  const rect = frame.getBoundingClientRect();
  return {
    frameW,
    frameH,
    imgW: img.naturalWidth,
    imgH: img.naturalHeight,
    scaleX: rect.width / frameW || 1,
    scaleY: rect.height / frameH || 1,
  };
}

function FramedPhoto({ photo, className }: { photo: Photo; className: string }) {
  const clipRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [box, setBox] = useState<PhotoFrameBox | null>(null);
  const hasView = photo.view != null;

  useEffect(() => {
    if (!hasView) {
      setBox(null);
      return;
    }
    const img = imgRef.current;
    const frame = clipRef.current?.parentElement;
    if (!img || !frame) return;
    setBox(null);
    const measure = () => {
      const frameW = frame.clientWidth;
      const frameH = frame.clientHeight;
      const imgW = img.naturalWidth;
      const imgH = img.naturalHeight;
      if (!imgW || !imgH || !frameW || !frameH) return;
      setBox((prev) =>
        prev && prev.frameW === frameW && prev.frameH === frameH && prev.imgW === imgW && prev.imgH === imgH
          ? prev
          : { frameW, frameH, imgW, imgH }
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    img.addEventListener('load', measure);
    return () => {
      observer.disconnect();
      img.removeEventListener('load', measure);
    };
  }, [hasView, photo.url]);

  if (!photo.view) {
    return (
      <img
        src={photo.url}
        alt=""
        className={className}
        style={cssObjectPositionFromPhotoY(photo.position)}
        draggable={false}
      />
    );
  }

  const layout = box ? layoutPhotoView(box, photo.view) : null;
  return (
    <div
      ref={clipRef}
      style={
        layout
          ? {
              position: 'absolute',
              left: layout.clip.left,
              top: layout.clip.top,
              width: layout.clip.width,
              height: layout.clip.height,
              overflow: 'hidden',
            }
          : { position: 'absolute', width: 0, height: 0, overflow: 'hidden' }
      }
    >
      <img
        ref={imgRef}
        src={photo.url}
        alt=""
        draggable={false}
        style={
          layout
            ? {
                position: 'absolute',
                left: layout.image.left,
                top: layout.image.top,
                width: layout.image.width,
                height: layout.image.height,
                maxWidth: 'none',
                display: 'block',
              }
            : { position: 'absolute', width: 0, height: 0 }
        }
      />
    </div>
  );
}

const MAX = 5;

export default function UserPageTopGallery({
  photos,
  activeIndex: activeIndexProp,
  onActiveIndexChange,
  enableDragPosition,
  onDragPositionY,
  onEditView,
}: Props) {
  const list = useMemo(() => photos.slice(0, MAX).filter((p) => p?.url), [photos]);
  const n = list.length;
  const [internalIndex, setInternalIndex] = useState(0);

  const controlled =
    typeof activeIndexProp === 'number' && typeof onActiveIndexChange === 'function';
  const index = controlled ? activeIndexProp! : internalIndex;

  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<
    | { kind: 'pos'; startY: number; startPos: number; height: number }
    | {
        kind: 'pan';
        startX: number;
        startY: number;
        view: PhotoView;
        box: PhotoFrameBox;
        scaleX: number;
        scaleY: number;
      }
    | { kind: 'pinch'; startDist: number; view: PhotoView }
    | null
  >(null);
  /** スマホ横スワイプ（編集中は使わない。写真切り替えは矢印とドット） */
  const swipeTouchRef = useRef<{ x: number; y: number } | null>(null);
  const activeFrameRef = useRef<HTMLDivElement | null>(null);
  const editRef = useRef({ list, index, onEditView });
  editRef.current = { list, index, onEditView };

  const setIndexTo = useCallback(
    (i: number) => {
      if (controlled) onActiveIndexChange!(i);
      else setInternalIndex(i);
    },
    [controlled, onActiveIndexChange]
  );

  useEffect(() => {
    if (!controlled || n === 0) return;
    if (activeIndexProp! < 0 || activeIndexProp! >= n) {
      onActiveIndexChange!(Math.max(0, n - 1));
    }
  }, [controlled, n, activeIndexProp, onActiveIndexChange]);

  const goPrev = useCallback(() => {
    if (n <= 1) return;
    setIndexTo((index - 1 + n) % n);
  }, [n, index, setIndexTo]);

  const goNext = useCallback(() => {
    if (n <= 1) return;
    setIndexTo((index + 1) % n);
  }, [n, index, setIndexTo]);

  const {
    farPrevIdx,
    prevIdx,
    nextIdx,
    farNextIdx,
    showFarPrev,
    showFarNext,
    showPrev,
    showNext,
  } = useMemo(() => {
    if (n <= 1) {
      return {
        farPrevIdx: -1,
        prevIdx: -1,
        nextIdx: -1,
        farNextIdx: -1,
        showFarPrev: false,
        showFarNext: false,
        showPrev: false,
        showNext: false,
      };
    }
    const farPrevIdx = (index - 2 + n) % n;
    const prevIdx = (index - 1 + n) % n;
    const nextIdx = (index + 1) % n;
    const farNextIdx = (index + 2) % n;
    /*
     * 重複インデックスのスロットは出さない
     * - n=2: prev===next → 片側のみ
     * - n=3: farPrev===next, farNext===prev → 内側3枚のみ
     * - n=4: farPrev===farNext → 外側は左右どちらか一方（左に farPrev のみ）
     * - n=5: 5枚とも別インデックス
     */
    const showFarPrev = n >= 4 && farPrevIdx !== nextIdx;
    const showFarNext =
      n >= 5 && farNextIdx !== farPrevIdx && farNextIdx !== prevIdx;
    const showPrev = n >= 2;
    const showNext = n >= 2 && nextIdx !== prevIdx;

    return {
      farPrevIdx,
      prevIdx,
      nextIdx,
      farNextIdx,
      showFarPrev,
      showFarNext,
      showPrev,
      showNext,
    };
  }, [n, index]);

  const goFarPrev = useCallback(() => {
    if (farPrevIdx < 0) return;
    setIndexTo(farPrevIdx);
  }, [farPrevIdx, setIndexTo]);

  const goFarNext = useCallback(() => {
    if (farNextIdx < 0) return;
    setIndexTo(farNextIdx);
  }, [farNextIdx, setIndexTo]);

  const handleSwipeTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (n <= 1) return;
      if (e.touches.length !== 1) return;
      if (gestureRef.current?.kind === 'pan' || gestureRef.current?.kind === 'pinch') return;
      swipeTouchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    [n]
  );

  const handleSwipeTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (n <= 1) return;
      if (gestureRef.current?.kind === 'pan' || gestureRef.current?.kind === 'pinch') {
        swipeTouchRef.current = null;
        return;
      }
      if (!swipeTouchRef.current || e.changedTouches.length !== 1) {
        swipeTouchRef.current = null;
        return;
      }
      const t = e.changedTouches[0];
      const dx = t.clientX - swipeTouchRef.current.x;
      const dy = t.clientY - swipeTouchRef.current.y;
      swipeTouchRef.current = null;

      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      const SWIPE_MIN = 48;
      const HORIZONTAL_RATIO = 1.2;

      if (absDx < SWIPE_MIN) return;
      if (absDx < absDy * HORIZONTAL_RATIO) return;

      if (dx < 0) goNext();
      else goPrev();
    },
    [n, goNext, goPrev]
  );

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!enableDragPosition) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const frame = e.currentTarget as HTMLElement;
    const photo = list[index];

    if (pointersRef.current.size >= 2 && onEditView) {
      e.preventDefault();
      frame.setPointerCapture(e.pointerId);
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      gestureRef.current = {
        kind: 'pinch',
        startDist: Math.max(dist, 1),
        view: photo?.view ?? { zoom: 1, x: 0.5, y: 0.5 },
      };
      return;
    }

    if (e.pointerType === 'touch' && !photo?.view) return;

    e.preventDefault();
    frame.setPointerCapture(e.pointerId);

    if (photo?.view && onEditView) {
      const metrics = frameMetrics(frame);
      if (!metrics) {
        gestureRef.current = null;
        return;
      }
      gestureRef.current = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        view: photo.view,
        box: metrics,
        scaleX: metrics.scaleX,
        scaleY: metrics.scaleY,
      };
      return;
    }

    if (!onDragPositionY) return;
    const rect = frame.getBoundingClientRect();
    gestureRef.current = {
      kind: 'pos',
      startY: e.clientY,
      startPos: clampPhotoPositionY(photo?.position),
      height: Math.max(rect.height, 1),
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!enableDragPosition) return;
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const gesture = gestureRef.current;
    if (!gesture) return;

    if (gesture.kind === 'pinch' && onEditView && pointersRef.current.size >= 2) {
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      onEditView(zoomPhotoView(gesture.view, gesture.view.zoom * (dist / gesture.startDist)));
      return;
    }

    if (gesture.kind === 'pan' && onEditView) {
      const dx = (e.clientX - gesture.startX) / gesture.scaleX;
      const dy = (e.clientY - gesture.startY) / gesture.scaleY;
      onEditView(photoViewAfterDrag(gesture.box, gesture.view, dx, dy));
      return;
    }

    if (gesture.kind === 'pos' && onDragPositionY) {
      const dy = e.clientY - gesture.startY;
      const deltaPct = (-dy / gesture.height) * 100;
      onDragPositionY(clampPhotoPositionY(gesture.startPos + deltaPct));
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (pointersRef.current.size === 0 || gestureRef.current?.kind === 'pinch') {
      gestureRef.current = null;
    }
  };

  useEffect(() => {
    if (!enableDragPosition || !onEditView) return;
    const el = activeFrameRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const current = editRef.current;
      const photo = current.list[current.index];
      if (!photo?.view) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08;
      current.onEditView?.(zoomPhotoView(photo.view, photo.view.zoom * factor));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [enableDragPosition, onEditView, n, index]);

  if (n === 0) {
    return (
      <section className={styles.root} aria-label="プロフィール写真">
        <div className={styles.empty}>
          <p className={styles.emptyText}>画像がまだ登録されていません</p>
        </div>
      </section>
    );
  }

  const dragHandlers =
    enableDragPosition && (onDragPositionY || onEditView)
      ? {
          onPointerDown: handlePointerDown,
          onPointerMove: handlePointerMove,
          onPointerUp: handlePointerUp,
          onPointerCancel: handlePointerUp,
        }
      : {};

  return (
    <section className={styles.root} aria-label="プロフィール写真">
      <div className={styles.viewport}>
        {n > 1 ? (
          <button
            type="button"
            className={styles.arrow}
            onClick={goPrev}
            aria-label="前の写真"
          >
            ‹
          </button>
        ) : (
          <span className={styles.arrowSpacer} aria-hidden />
        )}

        <div
          className={styles.stage}
          onTouchStart={handleSwipeTouchStart}
          onTouchEnd={handleSwipeTouchEnd}
        >
          {n === 1 ? (
            <div
              ref={activeFrameRef}
              className={`${styles.singleWrap} ${enableDragPosition && list[0].view ? styles.dragArea : ''}`}
              style={
                list[0].view
                  ? { position: 'relative', ...(enableDragPosition ? { cursor: 'grab' } : {}) }
                  : undefined
              }
              {...dragHandlers}
            >
              <FramedPhoto photo={list[0]} className={styles.singleImg} />
            </div>
          ) : (
            <div
              className={styles.track}
              role="group"
              aria-roledescription="carousel"
              data-slot-count={
                1 +
                (showFarPrev ? 1 : 0) +
                (showPrev ? 1 : 0) +
                1 +
                (showNext ? 1 : 0) +
                (showFarNext ? 1 : 0)
              }
            >
              {showFarPrev ? (
                <button
                  type="button"
                  className={`${styles.slide} ${styles.slideFarPrev}`}
                  onClick={goFarPrev}
                  aria-label="2枚前の写真を表示"
                >
                  <FramedPhoto photo={list[farPrevIdx]} className={styles.slideImg} />
                </button>
              ) : null}

              {showPrev ? (
                <button
                  type="button"
                  className={`${styles.slide} ${styles.slidePrev}`}
                  onClick={goPrev}
                  aria-label="前の写真を表示"
                >
                  <FramedPhoto photo={list[prevIdx]} className={styles.slideImg} />
                </button>
              ) : null}

              <div
                ref={activeFrameRef}
                className={`${styles.slide} ${styles.slideActive} ${enableDragPosition && list[index].view ? styles.dragArea : ''}`}
                style={enableDragPosition && list[index].view ? { cursor: 'grab' } : undefined}
                {...dragHandlers}
              >
                <FramedPhoto photo={list[index]} className={styles.slideImg} />
              </div>

              {showNext ? (
                <button
                  type="button"
                  className={`${styles.slide} ${styles.slideNext}`}
                  onClick={goNext}
                  aria-label="次の写真を表示"
                >
                  <FramedPhoto photo={list[nextIdx]} className={styles.slideImg} />
                </button>
              ) : null}

              {showFarNext ? (
                <button
                  type="button"
                  className={`${styles.slide} ${styles.slideFarNext}`}
                  onClick={goFarNext}
                  aria-label="2枚先の写真を表示"
                >
                  <FramedPhoto photo={list[farNextIdx]} className={styles.slideImg} />
                </button>
              ) : null}
            </div>
          )}
        </div>

        {n > 1 ? (
          <button
            type="button"
            className={styles.arrow}
            onClick={goNext}
            aria-label="次の写真"
          >
            ›
          </button>
        ) : (
          <span className={styles.arrowSpacer} aria-hidden />
        )}
      </div>

      {n > 1 ? (
        <div className={styles.dots} role="tablist" aria-label="写真の切り替え">
          {list.map((_, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={i === index}
              className={i === index ? styles.dotActive : styles.dot}
              onClick={() => setIndexTo(i)}
              aria-label={`写真 ${i + 1}`}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
