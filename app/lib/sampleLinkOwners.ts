import 'server-only';

const DANCE_SAMPLE_UID = 'Lnw47xgE39Sy7pTYuPZSmmdch212';
const DANCE_CALENDAR_OWNERS = new Set([DANCE_SAMPLE_UID]);

export function showsSampleCalendar(uid: string): boolean {
  return DANCE_CALENDAR_OWNERS.has(uid);
}

const SAMPLE_LINK_OWNERS = new Set([
  'iyxnODECexagLyE3Fzejuqkejzj1',
  DANCE_SAMPLE_UID,
  'iDDqrFLRPMOpeHOUuFaFGtjMQtR2',
  '1vgpGoKH18SLlXs6YGQ0IWywNO62',
]);

export function allowsSampleLinks(uid: string): boolean {
  return SAMPLE_LINK_OWNERS.has(uid);
}
