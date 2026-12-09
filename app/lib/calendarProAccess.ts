import 'server-only';

import { FAN_ACCOUNT_KIND, readUserAccountKind } from '@/lib/accountKind';
import { readUserSuspended } from '@/lib/accountSuspension';
import { isOnboardingBlocked, isProfilePublicWithOnboarding } from '@/lib/onboarding';
import { CALENDAR_PRO_PLACEMENT_VERSION, validateCalendarProEvents } from '@/lib/calendarPro';

const BLOCK = 'CalendarPro';

export function withoutCalendarPro(order: string[]): string[] {
  return order.filter((block) => block !== BLOCK);
}

/** 旧方式で非公開だったカレンダーを、予定を保持した未配置状態に変換する。 */
export function calendarProPlacementSettings(value: unknown): Record<string, unknown> {
  const { showLiveCalendar: legacy, ...settings } =
    value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const order = settings.sectionOrder;
  const placed = Array.isArray(order) && order.includes(BLOCK);
  if (placed && (legacy === false ||
    (settings.liveCalendarPlacementVersion !== CALENDAR_PRO_PLACEMENT_VERSION && legacy !== true))) {
    settings.sectionOrder = withoutCalendarPro(order);
  }
  if (placed || legacy !== undefined) settings.liveCalendarPlacementVersion = CALENDAR_PRO_PLACEMENT_VERSION;
  return settings;
}

export function keepCalendarProPlacement(existing: unknown, settings: Record<string, unknown>) {
  const previousOrder = (existing as { sectionOrder?: unknown } | null | undefined)?.sectionOrder;
  if (!Array.isArray(settings.sectionOrder)) {
    if (Array.isArray(previousOrder) && previousOrder.includes(BLOCK)) settings.sectionOrder = previousOrder;
    return;
  }
  const order = settings.sectionOrder.filter((block) => block !== BLOCK);
  const previousIndex = Array.isArray(previousOrder) ? previousOrder.indexOf(BLOCK) : -1;
  if (previousIndex >= 0) order.splice(previousIndex, 0, BLOCK);
  settings.sectionOrder = order;
}

export function calendarProAccess(
  profile: { settings?: unknown },
  uid: string,
  viewer: string | null,
  user: { deletionPending?: unknown; accountKind?: unknown; moderation?: unknown } | undefined,
) {
  if (!user || readUserSuspended(user) || user.deletionPending === true ||
    readUserAccountKind(user) === FAN_ACCOUNT_KIND || isOnboardingBlocked(profile)) {
    return { edit: false, show: false };
  }
  const owner = uid === viewer;
  const order = calendarProPlacementSettings(profile.settings).sectionOrder;
  const published = Array.isArray(order) && order.includes(BLOCK) && isProfilePublicWithOnboarding(profile);
  return { edit: owner, show: owner || published };
}

export function calendarProProfileForViewer<T extends { calendarPro?: unknown; settings?: unknown }>(
  profile: T,
  show: boolean,
): T {
  const safe = { ...profile };
  const settings = calendarProPlacementSettings(profile.settings);
  if (profile.settings || Object.keys(settings).length) safe.settings = settings;
  if (show && profile.calendarPro !== undefined) {
    const result = validateCalendarProEvents(profile.calendarPro);
    if ('events' in result) return { ...safe, calendarPro: result.events };
  }
  delete safe.calendarPro;
  if (!show && Array.isArray(settings.sectionOrder)) {
    safe.settings = { ...settings, sectionOrder: withoutCalendarPro(settings.sectionOrder) };
  }
  return safe;
}
