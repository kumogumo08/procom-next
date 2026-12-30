'use client';

import { useRef, useState, useEffect, useCallback } from 'react';
import Cropper from 'react-easy-crop';
import getCroppedImg from './utils/cropImage'; // 後述の関数を別ファイルに置くと良い
import type { Area } from 'react-easy-crop';
import { BLOCK_LABELS } from '@/lib/blockLayout';
import { BlockInfoPopup } from './BlockPlacementControls';
import styles from './ServiceMenuBlock.module.css';
import { cardBase, cardTitle } from '@/components/ui/cardStyles';


type Banner = {
  imageUrl: string;
  linkUrl: string;
  visible?: boolean;
};

type Props = {
  uid: string;
  isEditable: boolean;
  initialBannerLinks?: Banner[];
  onDraftChange?: (draft: { bannerLinks: Banner[] }) => void;
};

export default function BannerLinksBlock({
  uid,
  isEditable,
  initialBannerLinks,
  onDraftChange,
}: Props) {
  const fileInputs = useRef<(HTMLInputElement | null)[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [cropIndex, setCropIndex] = useState<number | null>(null);
  const [hasLoadedBanners, setHasLoadedBanners] = useState(false);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [originalImageUrl, setOriginalImageUrl] = useState<string | null>(null);

  const uploadBase64ToStorage = async (base64Data: string, uid: string, index: number): Promise<string> => {
    // base64 → Blob
    const blob = await (await fetch(base64Data)).blob();
    const file = new File([blob], `banner-${index}.jpg`, { type: blob.type });

    const formData = new FormData();
    formData.append('file', file);
    formData.append('uid', uid);
    formData.append('index', index.toString());

    const res = await fetch('/api/upload-banner', {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      console.error('❌ アップロードに失敗しました');
      throw new Error('アップロード失敗');
    }

    const result = await res.json();
    return result.imageUrl; // ← API から返される画像URLを使用
  };

  useEffect(() => {
    if (!uid) return;

    if (initialBannerLinks) {
      const padded = [...initialBannerLinks];
      while (padded.length < 3) {
        padded.push({ imageUrl: '', linkUrl: '' });
      }
      setBanners(padded);
      setHasLoadedBanners(true);
      return;
    }

    const fetchBannerLinks = async () => {
      try {
        const res = await fetch(`/api/banner-links?uid=${encodeURIComponent(uid)}`);
        if (!res.ok) {
          console.error('バナーリンク取得失敗', { status: res.status });
          return;
        }
        const data = await res.json();

        const links = data.bannerLinks ?? [];
        const padded = [...links];
        while (padded.length < 3) {
          padded.push({ imageUrl: '', linkUrl: '' });
        }

        setBanners(padded);
        setHasLoadedBanners(true);
      } catch {
        console.error('バナーリンク取得失敗');
      }
    };

    fetchBannerLinks();
    // 初期値はマウント時だけ使う。入力のたびに引き戻さない。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  useEffect(() => {
    if (!hasLoadedBanners) return;
    onDraftChange?.({ bannerLinks: banners });
  }, [banners, onDraftChange, hasLoadedBanners]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      const newBanners = [...banners];
      setOriginalImageUrl(newBanners[index]?.imageUrl ?? null);
      newBanners[index] = {
        ...newBanners[index],
        imageUrl: reader.result as string,
      };
      setBanners(newBanners);
      setCropIndex(index);

      // ✅ ファイル読み込み完了後に input の value をリセット
      input.value = '';
    };
    reader.readAsDataURL(file);
  };

  const handleCropComplete = useCallback((_: any, croppedPixels: Area) => {
    setCroppedAreaPixels(croppedPixels);
  }, []);

  const applyCrop = async () => {
    if (cropIndex === null || croppedAreaPixels === null) return;
    try {
      const cropped = await getCroppedImg(banners[cropIndex].imageUrl, croppedAreaPixels);
      const imageUrl = cropped.startsWith('data:')
        ? await uploadBase64ToStorage(cropped, uid, cropIndex)
        : cropped;
      const updated = [...banners];
      updated[cropIndex] = { ...updated[cropIndex], imageUrl };
      setBanners(updated);
      setCropIndex(null);
    } catch {
      console.error('バナー画像アップロード失敗');
      alert('画像のアップロードに失敗しました');
    }
  };

  const handleLinkChange = (index: number, value: string) => {
    const newBanners = [...banners];
    newBanners[index] = {
      ...newBanners[index],
      linkUrl: value,
    };
    setBanners(newBanners);
  };

  const handleDeleteBanner = (index: number) => {
    const newBanners = [...banners];
    newBanners[index] = { imageUrl: '', linkUrl: '', visible: true };
    setBanners(newBanners);
  };

  const renderBannerInput = (banner: Banner, index: number) => (
    <section key={index} className="banner-item" aria-labelledby={`banner-title-${index}`}
      style={{ border: '1px solid #cdd1e1', borderRadius: 12, padding: 14 }}>
      <div className={styles.editor}>
        <div className={styles.actions}>
          <h3 id={`banner-title-${index}`} style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
            バナー{index + 1}
          </h3>
          {banner.imageUrl && (
            <button type="button" onClick={() => handleDeleteBanner(index)}
              aria-label={`バナー${index + 1}を削除`}>削除</button>
          )}
        </div>
        {banner.imageUrl && (
          <a href={banner.linkUrl || '#'} target="_blank" rel="noopener noreferrer ugc nofollow">
            <img src={banner.imageUrl} alt={`バナー${index + 1}`}
              style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 6 }} />
          </a>
        )}
        <div className={styles.imageTools}>
          <input ref={(input) => { fileInputs.current[index] = input; }} type="file" hidden
            accept="image/*" onChange={(e) => handleImageChange(e, index)} />
          <button type="button" onClick={() => fileInputs.current[index]?.click()}>
            {banner.imageUrl ? '画像を変更' : '＋ 画像を追加'}
          </button>
        </div>
        <label>
          リンク先URL
          <input type="text" inputMode="url" placeholder="リンク先のURLを入力"
            value={banner.linkUrl} onChange={(e) => handleLinkChange(index, e.target.value)} />
        </label>
      </div>
    </section>
  );

  const visibleBanners = banners.filter((b) =>
    Boolean(b.imageUrl?.trim() && b.linkUrl?.trim() && (b.visible ?? true))
  );
  const hasBannerContent = visibleBanners.length > 0;
  if (!isEditable && !hasBannerContent) {
    return null;
  }

  return (
    <section className="banner-section" style={{ ...cardBase, width: '100%' }}>
      <h2 style={cardTitle} data-block-title="">
        <span>{BLOCK_LABELS.BannerLinks}</span>
        {isEditable && (
          <span className={styles.imageLabel}>
            <BlockInfoPopup id="banner-links-guide" label={BLOCK_LABELS.BannerLinks}>
              バナー画像にリンク先URLを設定できます。公式サイト、商品販売ページ、イベント予約ページなどへの誘導に利用できます。
              <strong>推奨画像サイズ：1920 × 640px（3:1）</strong>
              画像は3:1に切り取ります。切り取り後のファイルサイズは3MBまでです。
            </BlockInfoPopup>
          </span>
        )}
      </h2>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
          width: '100%',
          maxWidth: 960,
          margin: '0 auto',
        }}
      >
      {isEditable ? (
        <>
          {[0, 1, 2].map((i) =>
            renderBannerInput(banners[i] || { imageUrl: '', linkUrl: '', visible: true }, i)
          )}
        </>
      ) : (
        <>
          {visibleBanners
            .map((b, i) => (
              <a
                key={i}
                href={b.linkUrl}
                target="_blank"
                rel="noopener noreferrer ugc nofollow"
                style={{ display: 'block', width: '100%' }}
              >
                <img
                  src={b.imageUrl}
                  alt={`バナー${i + 1}`}
                  style={{
                    display: 'block',
                    width: '100%',
                    maxWidth: '100%',
                    height: 'auto',
                    objectFit: 'contain',
                    borderRadius: '6px',
                  }}
                />
              </a>
            ))}
        </>
      )}
      </div>

      {/* 🔽 トリミングUI（モーダル風） */}
      {cropIndex !== null && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: '#000a', zIndex: 9999 }}>
          <div style={{ width: '100%', height: '80vh', position: 'relative' }}>
            <Cropper
              image={banners[cropIndex]?.imageUrl}
              crop={crop}
              zoom={zoom}
              aspect={3 / 1}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={handleCropComplete}
            />
          </div>

          {/* ❗ここにボタンが必要 */}
          <div className="flex justify-center gap-4 mt-6">
            <button
              onClick={applyCrop}
              className="bg-green-500 hover:bg-green-600 text-white py-2 px-5 rounded-lg shadow"
            >
              ✅ 切り取り
            </button>
            <button
              onClick={() => {
                if (cropIndex !== null && originalImageUrl !== null) {
                  const updated = [...banners];
                  updated[cropIndex] = {
                    ...updated[cropIndex],
                    imageUrl: originalImageUrl,
                  };
                  setBanners(updated);
                }
                setCropIndex(null);
                setOriginalImageUrl(null);
              }}
              className="bg-red-500 hover:bg-red-600 text-white py-2 px-5 rounded-lg shadow"
            >
              キャンセル
            </button>

            {/* ✅ ← この「適用」ボタンが**ないため**切り取りできない */}
          </div>
        </div>
      )}
    </section>
  );
}

