import 'server-only';

const SAMPLE_LINK_OWNERS = new Set([
  'iyxnODECexagLyE3Fzejuqkejzj1',
  'Lnw47xgE39Sy7pTYuPZSmmdch212',
  'iDDqrFLRPMOpeHOUuFaFGtjMQtR2',
  '1vgpGoKH18SLlXs6YGQ0IWywNO62',
]);

export function allowsSampleLinks(uid: string): boolean {
  return SAMPLE_LINK_OWNERS.has(uid);
}
