import { legacyPlacementOverride, resolveSectionOrder } from './blockLayout';

/** 本人は取り外したバナーも再編集できる。 */
export function canReadBannerLinks(settings: unknown, isOwner = false): boolean {
  if (isOwner) return true;
  const record = settings && typeof settings === 'object' ? settings as Record<string, unknown> : {};
  const layout = legacyPlacementOverride(record) ?? record;
  return resolveSectionOrder(layout.sectionOrder, layout.blockLayoutVersion).includes('BannerLinks');
}
