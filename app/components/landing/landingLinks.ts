export const landingLinks = {
  influencer: { href: '/for/influencer', label: 'インフルエンサー' },
  vtuber: { href: '/for/vtuber', label: 'VTuber' },
  streamer: { href: '/for/streamer', label: '配信者' },
  handmade: { href: '/for/handmade', label: 'ハンドメイド作家' },
  dancer: { href: '/for/dancer', label: 'ダンサー' },
  sns: { href: '/features/sns-links', label: 'SNSリンクまとめ' },
  examples: { href: '/examples', label: 'デザイン見本' },
  guide: { href: '/guide/profile', label: 'プロフィールの作り方' },
};

export type LandingKey = keyof typeof landingLinks;

export function landingTitle(key: LandingKey) {
  const { href, label } = landingLinks[key];
  return href.startsWith('/for/') ? `${label}向けプロフィール` : label;
}

export const landingGroups = [
  { title: '職業別', pages: ['influencer', 'vtuber', 'streamer', 'handmade', 'dancer'] },
  { title: '機能別', pages: ['sns'] },
  { title: 'ガイド', pages: ['examples', 'guide'] },
] as const;
