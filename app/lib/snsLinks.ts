import { isProcomSampleUrl } from './sampleLinks';

export const SNS_LINK_SERVICES = [
  { id: 'x', name: 'X', hosts: ['x.com', 'twitter.com', 'mobile.twitter.com'] },
  { id: 'threads', name: 'Threads', hosts: ['threads.com', 'threads.net'] },
  { id: 'instagram', name: 'Instagram', hosts: ['instagram.com'] },
  { id: 'youtube', name: 'YouTube', hosts: ['youtube.com', 'm.youtube.com', 'youtu.be', 'music.youtube.com'] },
  { id: 'line', name: 'LINE', hosts: ['line.me', 'lin.ee', 'page.line.me'] },
  { id: 'note', name: 'note', hosts: ['note.com'] },
  { id: 'facebook', name: 'Facebook', hosts: ['facebook.com', 'm.facebook.com', 'fb.com', 'fb.me'] },
] as const;

type Service = (typeof SNS_LINK_SERVICES)[number];
export type SnsLinks = Partial<Record<Service['id'], string>>;

/** 旧データに含まれる提供終了済みの項目を編集対象から外す。 */
export function activeSnsLinks(value: SnsLinks): SnsLinks {
  const links: SnsLinks = {};
  for (const { id } of SNS_LINK_SERVICES) {
    if (value[id] !== undefined) links[id] = value[id];
  }
  return links;
}

export function validSnsUrl(service: Service, value: unknown, allowSamples = false): value is string {
  if (allowSamples && isProcomSampleUrl(value)) return true;
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\]/.test(value)) return false;
  const authority = /^https:\/\/([a-z0-9.-]+)(?::443)?(?:[/?#]|$)/i.exec(value);
  if (!authority) return false;
  try {
    const url = new URL(value);
    return service.hosts.some(host => url.hostname === host || url.hostname === `www.${host}`);
  } catch {
    return false;
  }
}

export function validateSnsLinks(raw: unknown, order: unknown, allowSamples = false): string | undefined {
  if (Array.isArray(order) && order.filter(id => id === 'SNSLinks').length > 1)
    return 'SNS LINKSは1件までです。';
  if (raw === undefined) return;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'SNS LINKSの形式が不正です。';
  for (const [id, value] of Object.entries(raw)) {
    const service = SNS_LINK_SERVICES.find(item => item.id === id);
    if (!service) return '未対応のSNSです。';
    if (value !== '' && !validSnsUrl(service, value, allowSamples))
      return `${service.name}の正しいHTTPS URLを入力してください。`;
  }
}
