import type { Metadata } from 'next';
import { FC } from 'react';
import UserPageNavHeader from '@/components/UserPageNavHeader';
import Footer from '@/components/Footer';
import Link from 'next/link';

const title = '退会方法 - Procom';
const description =
  'Procomの退会手順と、退会後にプロフィールや写真などのデータが削除されることについての案内です。';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/withdraw' },
  robots: { index: true, follow: true },
  openGraph: {
    title,
    description,
    url: 'https://procom.jp/withdraw',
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

const WithdrawPage: FC = () => {
  return (
    <>
      <UserPageNavHeader />

      <main className="bg-[#f7f7f7] text-[#333] py-10 px-5 min-h-screen">
        <section className="max-w-3xl mx-auto bg-white p-8 rounded-xl shadow-md">
          <h1 className="text-3xl font-bold text-center mb-6 text-[#1f1f2e]">退会方法について</h1>

          <p className="mb-6">
            Procomをご利用いただきありがとうございます。退会をご希望の場合は、以下の手順に従ってください。
          </p>

          <h2 className="text-xl font-semibold mt-8 mb-2 text-[#38385a]">退会手順</h2>
          <ul className="list-disc pl-6 space-y-1 mb-6">
            <li>ログインし、ヘッダーの「マイページ」メニューから「アカウント設定」を開きます。</li>
            <li>「アカウント退会」を開き、注意事項を読んでから「退会する」を選びます。</li>
            <li>確認ダイアログに同意すると退会処理が始まります。完了画面をご確認ください。</li>
          </ul>

          <p className="mb-6">
            退会後は、登録情報、プロフィール、SNSリンク、写真、予定を削除します。Procomの契約・請求記録は法令上必要な期間保存します。退会手続きでは、Stripeに保存された顧客情報は削除されません。
          </p>

          <h2 className="text-xl font-semibold mt-8 mb-2 text-[#38385a]">PROを契約している場合</h2>
          <p className="mb-6">
            退会が完了すると、継続中のPROの請求は停止します。アカウントを残してPROだけ解約する場合は、「PRO契約管理」を開き、「契約を管理する」から期間末に解約を予約してください。予約後も期間末までは利用できます。利用者都合の解約では日割り返金を行いません。法令上必要な返金は法令に従います。
          </p>

          <h2 className="text-xl font-semibold mt-8 mb-2 text-[#38385a]">注意事項</h2>
          <p className="mb-6">
            一度退会すると、アカウントの復元はできませんのでご注意ください。再度ご利用いただく場合は、新規登録が必要です。
          </p>

          <h2 className="text-xl font-semibold mt-8 mb-2 text-[#38385a]">お困りの場合</h2>
          <p>
            うまく退会できない場合や不明な点がある場合は、{' '}
            <Link href="/help">
              <span className="text-blue-600 underline hover:text-blue-800">ヘルプページ</span>
            </Link>{' '}
            よりご連絡ください。
          </p>
        </section>
      </main>

      <Footer />
    </>
  );
};

export default WithdrawPage;
