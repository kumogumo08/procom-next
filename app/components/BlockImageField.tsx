'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { BlockInfoPopup } from './BlockPlacementControls';
import { blockImageSrc, releaseIfOrphan, uploadBoardPhoto, type ImageEndpoint } from '@/lib/photoBoardUpload';
import styles from './ServiceMenuBlock.module.css';

type Props = {
  id: string;
  label: string;
  theme: string;
  imageUrl: string;
  onChange: (url: string) => void;
  onUploading: (busy: boolean) => void;
  setBusy: (busy: boolean) => void;
  busy: boolean;
  otherItems?: { imageUrl: string }[];
  endpoint?: ImageEndpoint;
};

export default function BlockImageField({
  id, label, theme, imageUrl, onChange, busy, setBusy, onUploading, otherItems = [], endpoint,
}: Props) {
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onUploading(false);
    };
  }, [onUploading]);

  function setImage(url: string) {
    onChange(url);
    setError('');
    void releaseIfOrphan(imageUrl, otherItems, endpoint);
  }

  async function upload(input: HTMLInputElement) {
    const image = input.files?.[0];
    input.value = '';
    if (!image || busy) return;
    setBusy(true);
    onUploading(true);
    setError('');
    try {
      const url = await uploadBoardPhoto(image, endpoint);
      if (mounted.current) setImage(url);
      else void releaseIfOrphan(url, [], endpoint);
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? err.message : '画像を追加できませんでした。');
    } finally {
      if (mounted.current) {
        setBusy(false);
        onUploading(false);
      }
    }
  }

  return (
    <>
      <div className={styles.imageLabel}>
        {label}
        <BlockInfoPopup id={id} label={label}>
          <strong>推奨画像サイズ：1024 × 1024px（正方形）</strong>
          正方形の画像が表示枠に最適です。縦長・横長の画像も、切り取らずに全体を表示します。
        </BlockInfoPopup>
      </div>
      <div className={styles.imageTools} data-theme={theme}>
        {imageUrl && <Image src={blockImageSrc(imageUrl)} width={48} height={48} alt="選択中の画像" unoptimized />}
        <input ref={file} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label={label}
          onChange={e => void upload(e.currentTarget)} />
        <button type="button" onClick={() => file.current?.click()}>
          {busy ? '追加中…' : imageUrl ? '画像を変更' : '＋ 画像を追加'}
        </button>
        {imageUrl && <button type="button" onClick={() => setImage('')}>画像を外す</button>}
        {error && <p role="alert">{error}</p>}
      </div>
    </>
  );
}
