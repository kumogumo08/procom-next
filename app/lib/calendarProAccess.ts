import 'server-only';

import { FAN_ACCOUNT_KIND, readUserAccountKind } from '@/lib/accountKind';
import { readUserSuspended } from '@/lib/accountSuspension';
import { isOnboardingBlocked, isProfilePublicWithOnboarding } from '@/lib/onboarding';
import { validateCalendarProEvents } from '@/lib/calendarPro';

const BLOCK = 'CalendarPro';

export function withoutCalendarPro(order: string[]): string[] {
  return order.filter((block) => block !== BLOCK);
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
  profile: { settings?: { sectionOrder?: unknown; showLiveCalendar?: unknown } },
  uid: string,
  viewer: string | null,
  user: { deletionPending?: unknown; accountKind?: unknown; moderation?: unknown } | undefined,
) {
  if (!user || readUserSuspended(user) || user.deletionPending === true ||
    readUserAccountKind(user) === FAN_ACCOUNT_KIND || isOnboardingBlocked(profile)) {
    return { edit: false, show: false };
  }
  const owner = uid === viewer;
  const order = profile.settings?.sectionOrder;
  // 旧データには公開意思が記録されていないため、無料化だけでは公開しない。
  const published = profile.settings?.showLiveCalendar === true && Array.isArray(order) &&
    order.includes(BLOCK) && isProfilePublicWithOnboarding(profile);
  return { edit: owner, show: owner || published };
}

export function calendarProProfileForViewer<T extends { calendarPro?: unknown; settings?: unknown }>(
  profile: T,
  show: boolean,
): T {
  const safe = { ...profile };
  if (show && profile.calendarPro !== undefined) {
    const result = validateCalendarProEvents(profile.calendarPro);
    if ('events' in result) return { ...safe, calendarPro: result.events };
  }
  delete safe.calendarPro;
  const settings = profile.settings as { sectionOrder?: unknown } | null | undefined;
  if (!show && Array.isArray(settings?.sectionOrder)) {
    safe.settings = { ...settings, sectionOrder: withoutCalendarPro(settings.sectionOrder) };
  }
  return safe;
}
