import type { Metadata } from 'next';
import Link from 'next/link';

import Footer from '@/components/Footer';
import Header from '@/components/Header';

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
      <Header />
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
            初期30人は月額680円（税込）です。初期枠の終了後に新規で申し込む場合は月額980円（税込）です。申込み時点の金額は
            <Link href="/pro" className="text-blue-600 underline">
              PROの販売ページ
            </Link>
            に表示します。継続中の契約は、加入したときの料金を維持します。表示価格以外に、申込者が負担する料金はありません。
          </p>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">支払時期と方法</h2>
          <p>申し込み時に、Stripeの決済画面で支払います。その後は毎月、自動で更新され、同じ方法で支払います。</p>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">役務の提供時期</h2>
          <p>
            決済の確認後に提供します。現在の機能はPHOTO BOARDです。PHOTO BOARDの一般公開前は、購入しても同機能はまだ開放されません。将来の機能は未定で、提供を保証しません。
          </p>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">申込みの条件</h2>
          <p>初期価格は先着30人です。申込みの期日は設けていません。</p>

          <h2 className="text-xl text-[#38385a] mt-8 mb-2 font-semibold">解約と返金</h2>
          <p>
            アカウントを残す解約は、アカウント設定の「契約を管理する」から、次の更新より前に期間の終わりを予約します。予約後も、その期間が終わるまで利用できます。日割りの返金はありません。この定めは、法令により認められる権利を妨げるものではありません。
          </p>
          <p>
            退会（アカウントの削除）をすると、継続中の請求は停止します。手順は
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
