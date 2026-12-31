import 'server-only';

const DANCE_SAMPLE_UID = 'Lnw47xgE39Sy7pTYuPZSmmdch212';
const HANDMADE_SAMPLE_UID = 'iDDqrFLRPMOpeHOUuFaFGtjMQtR2';
export const LIVE_SAMPLE_UID = 'iyxnODECexagLyE3Fzejuqkejzj1';

export function sampleCalendarKind(uid: string): 'dance' | 'handmade' | 'vtuber' | null {
  if (uid === DANCE_SAMPLE_UID) return 'dance';
  if (uid === HANDMADE_SAMPLE_UID) return 'handmade';
  if (uid === LIVE_SAMPLE_UID) return 'vtuber';
  return null;
}

const SAMPLE_LINK_OWNERS = new Set([
  LIVE_SAMPLE_UID,
  DANCE_SAMPLE_UID,
  HANDMADE_SAMPLE_UID,
  '1vgpGoKH18SLlXs6YGQ0IWywNO62',
]);

export function allowsSampleLinks(uid: string): boolean {
  return SAMPLE_LINK_OWNERS.has(uid);
}
