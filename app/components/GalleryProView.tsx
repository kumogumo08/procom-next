'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { GalleryItem, GalleryPro } from '@/lib/galleryPro';
import { isSafeProductUrl } from '@/lib/productGallery';
import styles from './GalleryProView.module.css';

type ViewProps = { coverRef?: React.Ref<HTMLImageElement>; value: GalleryPro; preview?: boolean };
const number = (index: number) => String(index).padStart(2, '0');

function Icon({ name }: { name: 'close' | 'next' | 'back' | 'expand' | 'link' }) {
  const path = {
    close: 'M5 5l14 14M19 5L5 19',
    next: 'M2 12h19M14 5l7 7-7 7',
    back: 'M22 12H3m7-7-7 7 7 7',
    expand: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
    link: 'M5 19L19 5M6 5h13v13',
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={path[name]} /></svg>;
}

function Emblem({ theme }: Pick<GalleryPro, 'theme'>) {
  return (
    <svg className={styles.emblem} aria-hidden="true" viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.6">
      {theme === 'WHITE' && [3, 10, 17].map(x => <path key={x} d={`M${x} 32V13a8 8 0 0 1 16 0v19Z`} />)}
      {theme === 'BLACK' && <path d="M18 1L32 18 18 35 4 18ZM18 1L24 18 18 35 12 18ZM1 18H35" />}
      {theme === 'NATURAL' && <path d="M4 31Q15 19 29 8M12 23Q9 8 31 4Q33 26 12 23ZM14 21Q18 27 30 23Q23 35 10 26" />}
      {theme === 'POP' && Array.from({ length: 6 }, (_, i) => (
        <path key={i} transform={`rotate(${i * 30} 18 18)`} d="M18 1V35" strokeWidth="5" />
      ))}
    </svg>
  );
}

function Label({ value }: { value: GalleryPro }) {
  return (
    <span className={styles.label}>
      <Emblem theme={value.theme} /> EXHIBITION <i /> {number(value.items.length)} {value.items.length === 1 ? 'WORK' : 'WORKS'}
    </span>
  );
}

// 親のプレビュー／展示室を開いたまま、最前面のダイアログだけを閉じる。
function Modal({ title, children, close, step, detail = false }: {
  title: string; children: ReactNode; close: () => void; step?: (delta: number) => void; detail?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    const x = window.scrollX;
    const y = window.scrollY;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
      if (window.scrollX !== x || window.scrollY !== y) window.scrollTo({ left: x, top: y, behavior: 'instant' });
    };
  }, []);
  return (
    <dialog ref={ref} className={detail ? styles.detail : styles.museum} aria-label={title}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}
      onKeyDown={event => {
        event.stopPropagation();
        if (!step || event.altKey || event.metaKey || event.ctrlKey) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          step(event.key === 'ArrowLeft' ? -1 : 1);
        }
      }}>
      <header className={styles.bar}>
        <h2>{title}</h2>
        <button className={styles.round} type="button" aria-label={detail ? '作品を閉じる' : 'ギャラリーを閉じる'} onClick={close}>
          <Icon name="close" />
        </button>
      </header>
      {children}
    </dialog>
  );
}

function Caption({ item, index }: { item: GalleryItem; index: number }) {
  return (
    <div className={styles.caption}>
      <span className={styles.serial}>{number(index + 1)}</span>
      <div>
        {item.title && <h3>{item.title}</h3>}
        {item.description && <p>{item.description}</p>}
      </div>
    </div>
  );
}

function Stage({ items, index, step, expand, playing, toggle }: {
  items: GalleryItem[]; index: number; step: (delta: number) => void;
  expand?: () => void; playing?: boolean; toggle?: () => void;
}) {
  const touch = useRef<{ x: number; y: number } | null>(null);
  const item = items[index];
  const picture = <img key={item.imageUrl} src={item.imageUrl} alt={item.title || `作品 ${index + 1}`} decoding="async" />;
  return (
    <div className={styles.stage}>
      <div className={styles.canvas}
        onTouchStart={e => {
          const point = e.touches[0];
          touch.current = e.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
        }}
        onTouchEnd={e => {
          if (!touch.current) return;
          const dx = e.changedTouches[0].clientX - touch.current.x;
          const dy = e.changedTouches[0].clientY - touch.current.y;
          touch.current = null;
          if (Math.abs(dx) > Math.max(45, Math.abs(dy))) step(dx > 0 ? -1 : 1);
        }}>
        {expand ? (
          <div className={styles.carousel} data-count={items.length}>
            {items.map((row, i) => {
              let offset = (i - index + items.length) % items.length;
              if (offset > items.length / 2) offset -= items.length;
              if (Math.abs(offset) > 2) return null;
              return (
                <button key={row.imageUrl} type="button" data-offset={offset}
                  className={offset ? styles.neighbor : styles.enlarge}
                  aria-label={offset ? (i + 1) + '番目の作品へ移動' : '作品を拡大'}
                  onClick={() => offset ? step(offset) : expand()}>
                  <img src={row.imageUrl} alt={row.title || '作品 ' + (i + 1)} decoding="async" />
                  {!offset && <span><Icon name="expand" /></span>}
                </button>
              );
            })}
          </div>
        ) : picture}
      </div>
      <div className={styles.rail}>
        {items.length === 1 && expand && <span className={styles.navigation}>01 / 01</span>}
        {items.length > 1 && (
          <div className={styles.navigation}>
            <button className={styles.round} type="button" aria-label="前の作品" onClick={() => step(-1)}><Icon name="back" /></button>
            <span aria-live={playing ? 'off' : 'polite'}>{number(index + 1)} / {number(items.length)}</span>
            <button className={styles.round} type="button" aria-label="次の作品" onClick={() => step(1)}><Icon name="next" /></button>
            {toggle && <button type="button" className={styles.play} onClick={toggle}>{playing ? '一時停止' : '自動再生'}</button>}
          </div>
        )}
        {(item.title || item.description) && <Caption item={item} index={index} />}
      </div>
    </div>
  );
}

// 表示用の画像が揃った段から一度に幅を決め、読み込み途中の幅の変動を防ぐ。
function fitSpread(event: React.SyntheticEvent<HTMLDivElement>) {
  const row = event.currentTarget;
  const images = Array.from(row.querySelectorAll('img'));
  if (!images.every(image => image.complete)) return;
  images.forEach(image => {
    const ratio = image.naturalHeight ? image.naturalWidth / image.naturalHeight : 1;
    const weight = Math.max(0.45, Math.min(2.5, ratio));
    image.closest('button')?.style.setProperty('--ratio', String(weight));
  });
  row.dataset.ready = 'true';
}

function Display({ layout, children }: { layout: GalleryPro['layout']; children: ReactNode[] }) {
  if (layout !== 'GRID') return <div className={styles[layout]}>{children}</div>;
  // 登録順のまま2〜3点の段に区切る。寸法の取得順で組み替えない。
  const spreads = [];
  for (let start = 0; start < children.length;) {
    const remaining = children.length - start;
    const size = remaining <= 3 ? remaining : spreads.length % 2 && remaining >= 5 ? 3 : 2;
    spreads.push(
      <div className={styles.spread} key={start} data-size={size}
        onLoadCapture={fitSpread} onErrorCapture={fitSpread}>
        {children.slice(start, start + size)}
      </div>
    );
    start += size;
  }
  return <div className={styles.GRID}>{spreads}</div>;
}

function Exhibition({ value, preview, close }: ViewProps & { close: () => void }) {
  const { items, layout, title, description, url, button } = value;
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const slide = layout === 'SLIDE';
  const count = items.length;
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setIndex(i => (i + 1) % count), 3000);
    return () => window.clearInterval(timer);
  }, [count, playing]);

  function step(delta: number) {
    setPlaying(false);
    setIndex(i => (i + delta + count) % count);
  }
  function openWork(i: number) {
    setPlaying(false);
    setIndex(i);
    setExpanded(true);
  }
  return (
    <Modal title={title || 'Gallery'} close={close} step={slide ? step : undefined}>
      <div className={styles.room} data-layout={layout}>
        <div className={styles.intro}>
          <Label value={value} />
          {description && <p>{description}</p>}
        </div>
        {slide ? (
          <Stage items={items} index={index} step={step} expand={() => openWork(index)}
            playing={playing} toggle={() => setPlaying(!playing)} />
        ) : (
          <Display layout={layout}>
            {items.map((item, i) => (
              <button type="button" className={styles.work} key={item.imageUrl} onClick={() => openWork(i)}
                aria-label={`${i + 1}番目の作品${item.title ? '「' + item.title + '」' : ''}を拡大`}>
                <span className={styles.frame}>
                  <img loading="lazy" decoding="async" src={item.imageUrl} alt={item.title} />
                  <span className={styles.zoom}><Icon name="expand" /></span>
                </span>
                {layout === 'CARD' && <Caption item={item} index={i} />}
              </button>
            ))}
          </Display>
        )}
        {isSafeProductUrl(url) && (
          <footer className={styles.end}>
            <a className={styles.link} href={preview ? undefined : url.trim()} aria-disabled={preview}
              target="_blank" rel="noopener noreferrer ugc nofollow">{button.trim() || '詳しく見る'} <Icon name="link" /></a>
          </footer>
        )}
      </div>
      {expanded && (
        <Modal title={title || 'Gallery'} detail close={() => setExpanded(false)} step={step}>
          <Stage items={items} index={index} step={step} />
        </Modal>
      )}
    </Modal>
  );
}

export default function GalleryProView({ value, preview, coverRef }: ViewProps) {
  const [open, setOpen] = useState(false);
  const { items, cover, theme, title, description } = value;
  if (!items.length) return null;
  const main = items.find(item => item.main) ?? items[0];
  const highlights = cover === 'COLLAGE' ? [main, ...items.filter(item => item !== main).slice(0, 2)] : [main];
  return (
    <div className={`${styles.collection} ${styles[theme]}`}>
      <button className={styles.invitation} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className={styles.art} data-count={highlights.length}>
          {highlights.map(item => (
            <img ref={item === main ? coverRef : undefined} key={item.imageUrl} src={item.imageUrl} alt="" loading="lazy" decoding="async"
              style={item === main && main.position ? { objectPosition: `${main.position.x}% ${main.position.y}%` } : undefined} />
          ))}
        </span>
        <span className={styles.info}>
          <Label value={value} />
          <strong>{title || 'Gallery'}</strong>
          {description && <span className={styles.summary}>{description}</span>}
          <span className={styles.enter}>VIEW GALLERY <Icon name="next" /></span>
        </span>
      </button>
      {open && <Exhibition value={value} preview={preview} close={() => setOpen(false)} />}
    </div>
  );
}
