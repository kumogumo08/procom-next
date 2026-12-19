type Props = {
  uid: string;
  className: string;
  onMenuClose?: () => void;
};

export function PreviewIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M2 12Q12 -4 22 12Q12 28 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function PublicProfilePreviewLink({ uid, className, onMenuClose }: Props) {
  return (
    <a
      href={`/user/${encodeURIComponent(uid)}?preview=1`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="公開ページを確認（新しいタブで開く）"
      role={onMenuClose ? 'menuitem' : undefined}
      onClick={onMenuClose}
      className={className}
    >
      <span className="inline-flex items-center gap-1.5 align-middle">
        <PreviewIcon />
        公開ページを確認
      </span>
    </a>
  );
}
