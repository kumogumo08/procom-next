// 版IDは再利用しない。日付は日本時間の YYYY-MM-DD。新しい版は末尾に追加する。
export type TermsVersion = {
  version: string;
  revised: string | null;
  published: string | null;
  effective: string | null;
  summary: string[];
};

// 導入前から公開されている現行版。過去の公開日・効力発生日は推定しない。
const baseline: TermsVersion = {
  version: 'v1',
  revised: '2026-12-27',
  published: null,
  effective: null,
  summary: [
    'プロフィールの公開範囲、禁止事項、投稿コンテンツの権利',
    'PROの月額料金・自動更新、解約と返金、退会後の情報の扱い',
    'ツイキャス・YouTube連携の利用条件',
  ],
};

export const termsVersions: TermsVersion[] = [
  baseline,
  {
    version: 'v2',
    revised: '2026-12-27',
    published: '2026-12-27',
    effective: '2027-01-27',
    summary: [
      '作品の掲載、外部サービスとの連携や取引に関するルールを明記しました。',
      'PROの契約終了後のデータ、解約・返金、退会の扱いを整理しました。',
      '損害賠償の範囲と上限、規約変更の手続、合意管轄を見直しました。',
    ],
  },
];

function arrived(date: string | null, now: number) {
  return date !== null && Date.parse(date + 'T00:00:00+09:00') <= now;
}

export function publishedTerms(now = Date.now(), versions = termsVersions) {
  return versions.filter(v => v === baseline || arrived(v.published, now));
}

export function activeTerms(now = Date.now(), versions = termsVersions) {
  return publishedTerms(now, versions).filter(v => arrived(v.effective, now)).at(-1) ?? baseline;
}

// 同意対象は公開済みの次版、なければ適用中の版。v1だけの同意は求めない。
export function consentTerms(now = Date.now(), versions = termsVersions) {
  const current = activeTerms(now, versions);
  const published = publishedTerms(now, versions);
  const target = published[published.indexOf(current) + 1] ?? current;
  if (target.version === baseline.version) return null;
  return { ...target, currentVersion: current.version };
}

export type ConsentTerms = NonNullable<ReturnType<typeof consentTerms>>;

export function acceptsTerms(input: unknown, target: TermsVersion | null) {
  if (!target || !input || typeof input !== 'object') return false;
  return 'accepted' in input && input.accepted === true &&
    'version' in input && input.version === target.version;
}

// 周知中に送信できるのは次版と、未同意の現行版のみ。最終判定は本人の文書で行う。
export function isConsentRequest(input: unknown, now = Date.now()) {
  const current = activeTerms(now);
  return acceptsTerms(input, consentTerms(now)) ||
    (current.version !== baseline.version && acceptsTerms(input, current));
}

type UserDocument = {
  get(path: string): unknown;
  readTime?: { toMillis(): number };
};

export function hasConsent(user: UserDocument, terms: TermsVersion, now = Date.now()) {
  const timestamp = user.get('termsConsents.' + terms.version);
  if (!timestamp || typeof timestamp !== 'object' ||
      !('toMillis' in timestamp) || typeof timestamp.toMillis !== 'function') return false;
  const acceptedAt = timestamp.toMillis();
  // サーバー生成の同意日時は、アプリとの時計のずれを避けて同じFirestoreの読取時刻と比較する。
  const readAt = user.readTime?.toMillis() ?? now;
  return acceptedAt > 0 && acceptedAt <= readAt && arrived(terms.published, acceptedAt);
}

// 周知期間中の次版への事前同意は、施行後にもそのまま有効。
export function pendingConsent(user: UserDocument, now = Date.now(), versions = termsVersions) {
  const terms = consentTerms(now, versions);
  if (!terms || hasConsent(user, terms, now)) return null;
  const current = activeTerms(now, versions);
  // 次版の周知中に現行版の同意もない既存会員には、現行版だけを必須にする。
  if (current.version !== baseline.version && !hasConsent(user, current, now)) {
    return { ...current, currentVersion: current.version, required: true };
  }
  return { ...terms, required: false };
}
