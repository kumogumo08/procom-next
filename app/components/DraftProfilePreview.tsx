'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Header from './Headerlogin';
import Footer from './Footer';
import type { Photo } from './PhotoSliderBlock';
import { buttonPrimary } from './ui/cardStyles';

export type DraftPreviewOptions = {
  photos: Photo[];
  showVisitorActivity: boolean;
  photoBoardVisible: boolean;
  calendarProVisible: boolean;
};

type Props = {
  uid: string;
  options: DraftPreviewOptions;
  children: ReactNode;
  trial: boolean;
  canSave: boolean;
  saving: boolean;
  error: string | null;
  onReturn: () => void;
  onSave: () => void;
};

export default function DraftProfilePreview({
  uid, options, children, trial, canSave, saving, error, onReturn, onSave,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="draft-profile-preview"
      aria-label="プレビューモード"
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (!saving) onReturn();
      }}
    >
      <div className="draft-profile-preview__scroll" tabIndex={0} aria-label="公開プロフィールのプレビュー">
        <div inert style={{ display: 'contents' }}>
          <Header
            topGalleryPhotos={options.photos}
            photoEditorUid={uid}
            visitorActivityHref={options.showVisitorActivity ? `/user/${uid}/activity` : undefined}
          />
        </div>
        <div className="draft-profile-preview__body">{children}</div>
        <div inert style={{ display: 'contents' }}>
          <Footer analytics={false} />
        </div>
      </div>
      <div className="profile-save-bar">
        <p className="profile-save-bar__label">{trial ? 'PROデザイン試着中' : 'プレビューモード'}</p>
        <button type="button" className="profile-save-bar__preview" disabled={saving} onClick={onReturn}>
          編集に戻る
        </button>
        <button type="button" style={buttonPrimary} disabled={saving || !canSave} onClick={onSave}>
          {saving ? '保存中...' : trial ? 'デザインを保存' : '変更を保存'}
        </button>
        {error && <p role="alert" className="profile-save-bar__status text-red-700">{error}</p>}
      </div>
    </dialog>
  );
}
