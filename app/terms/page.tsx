import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { activeTerms, publishedTerms } from '@/lib/terms';
import V1 from './V1';
import V2 from './V2';
import UserPageNavHeader from '@/components/UserPageNavHeader';
import Footer from '@/components/Footer';

const title = '利用規約 - Procom';
const description = 'Procomの利用条件、禁止事項、投稿コンテンツの権利、退会と免責について定めています。';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/terms' },
  robots: { index: true, follow: true },
  openGraph: {
    title,
    description,
    url: 'https://procom.jp/terms',
    siteName: 'Procom（プロコム）',
    images: [{ url: '/og-image.jpg', width: 1200, height: 630, alt: 'Procom（プロコム）OGP画像' }],
    type: 'website',
    locale: 'ja_JP',
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: ['/og-image.jpg'],
    site: '@Procom_next',
  },
};

const bodies = { v1: V1, v2: V2 };

export default async function TermsPage({ searchParams }: {
  searchParams: Promise<{ version?: string }>;
}) {
  const { version } = await searchParams;
  const now = Date.now();
  const current = activeTerms(now);
  const versions = publishedTerms(now);
  const next = versions[versions.indexOf(current) + 1];
  const selected = versions.find(v => v.version === (version ?? current.version));
  if (!selected) notFound();
  const Body = bodies[selected.version as keyof typeof bodies];
  const status = selected === current ? '現行版' :
    versions.indexOf(selected) > versions.indexOf(current) ? '改訂予定版' : '旧版';
  return (
    <>
      <UserPageNavHeader />

      <main className="bg-[#f4f4f8] text-[#333] py-6 px-3 sm:py-10 sm:px-5 min-h-screen">
        <div className="max-w-3xl mx-auto bg-white p-5 sm:p-8 rounded-xl shadow-lg break-words leading-7 sm:leading-8">
          <h1 className="text-2xl sm:text-3xl font-bold mb-6">Procom 利用規約</h1>
          <div className="mb-6 space-y-1 text-sm text-gray-600">
            <p>{status}（{selected.version}）</p>
            {selected.revised && <p>改訂日：{selected.revised}</p>}
            {selected.published && <p>公開日：{selected.published}</p>}
            {selected !== versions[0] && <p>効力発生日：{selected.effective ?? '未定'}</p>}
            {next && (
              <p className="rounded-lg bg-slate-50 p-3">
                現行版（{current.version}）は改訂版（{next.version}）の効力発生まで適用されます。
                {next.effective ? next.effective + ' 0時（日本時間）から改訂版が適用されます。' : '改訂版の効力発生日は未定です。'}
                事前に同意しても適用時期は変わりません。
              </p>
            )}
            {versions.length > 1 && (
              <nav aria-label="規約の版一覧" className="flex flex-wrap gap-3">
                {versions.map(v => (
                  <a key={v.version} href={'/terms?version=' + v.version} className="text-blue-700 underline">
                    {v.version}{v === current && '（現行）'}
                  </a>
                ))}
              </nav>
            )}
          </div>
          <Body />
        </div>
      </main>
      <Footer />
    </>
  );
}
