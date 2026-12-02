import type { Metadata } from 'next';
import Link from 'next/link';

import Footer from '@/components/Footer';
import UserPageNavHeader from '@/components/UserPageNavHeader';

const title = '特定商取引法に基づく表記 - Procom';
const description = 'Procom PROの販売事業者、販売価格、支払時期、解約と返金の条件です。';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/tokusho' },
  robots: { index: true, follow: true },
};

export default function TokushoPage() {
  return (
    <>
      <UserPageNavHeader />
      <main className="bg-[#f7f7f7] text-[#333] py-10 px-5 leading-relaxed min-h-screen">
        <section className="max-w-3xl mx-auto bg-white p-5 sm:p-8 rounded-xl shadow-md">
          <h1 className="text-2xl sm:text-3xl font-bold text-center text-[#1f1f2e] mb-8">特定商取引法に基づく表記</h1>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">販売事業者</h2>
          <p>エビサワ タカシ</p>
          <p>運営責任者は販売事業者と同一です。</p>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">所在地</h2>
          <p>現に活動している住所は、請求があれば電子メールで遅滞なく開示します。</p>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">電話番号</h2>
          <p>確実に連絡が取れる電話番号は、請求があれば電子メールで遅滞なく開示します。</p>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">お問い合わせ</h2>
          <p>
            開示の請求とお問い合わせは info@procom.jp です。
            <Link href="/help" className="text-blue-600 underline">
              ヘルプページ
            </Link>
            からも連絡できます。運営者情報は
            <Link href="/owner" className="text-blue-600 underline">
              こちら
            </Link>
            です。
          </p>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">販売価格</h2>
          <p>
            初期価格は初回加入の先着30人限定で月額680円（税込）です。契約を継続する間はこの料金を維持します。通常価格は月額980円（税込）で、成立した契約が終了した後の再加入にも適用されます。料金の案内は
            <Link href="/pro" className="text-blue-600 underline">
              PROの販売ページ
            </Link>
            に掲載しています。実際に適用される金額はStripeの決済画面でご確認ください。表示価格以外に、申込者が負担する料金はありません。
          </p>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">支払時期と方法</h2>
          <p>申し込み時に、Stripeの決済画面で支払います。その後は毎月、自動で更新され、同じ方法で支払います。</p>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">役務の提供時期</h2>
          <p>
            決済が確認され、契約状態に反映されるとPHOTO BOARDを利用できます。反映に時間がかかる場合は完了画面でご確認ください。公開プロフィールに掲載したボードは一般の訪問者も閲覧できます。将来の機能は未定で、提供を保証しません。
          </p>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">申込みの条件</h2>
          <p>初期価格は先着30人です。申込みの期日は設けていません。</p>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">解約と返金</h2>
          <p>
            解約は、次回更新前にアカウント設定の「PRO契約管理」を開き、「契約を管理する」から期間末に予約してください。アカウントは残り、予約後も契約期間が終わるまでPROを利用できます。利用資格を失うとPHOTO BOARDのプロフィールでの公開と編集は停止し、契約終了だけを理由にボードのデータを削除することはありません。
          </p>
          <p className="mb-6">
            利用者都合の解約では日割り返金を行いません。誤請求、二重請求、重大なサービス障害については、状況に応じて返金その他の対応を行います。法令上返金が必要な場合は、法令に従います。返金については info@procom.jp へお問い合わせください。
          </p>
          <p>
            退会はアカウントの削除です。退会が完了すると継続請求は停止します。手順は
            <Link href="/withdraw" className="text-blue-600 underline">
              退会方法
            </Link>
            に記載しています。
          </p>
        </section>
      </main>
      <Footer />
    </>
  );
}
