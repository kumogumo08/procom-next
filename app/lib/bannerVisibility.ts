/** 未設定時は表示する。編集用のデータは、非表示設定でも本人に返す。 */
export function canReadBannerLinks(settings: unknown, isOwner = false): boolean {
  if (isOwner || !settings || typeof settings !== 'object') return true;
  return Boolean((settings as { showBanners?: unknown }).showBanners ?? true);
}
