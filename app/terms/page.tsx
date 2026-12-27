import type { Metadata } from 'next';
import { FC } from 'react';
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

const TermsPage: FC = () => {
  return (
    <>
      <UserPageNavHeader />

      <main className="bg-[#f4f4f8] text-[#333] py-10 px-5 min-h-screen">
        <div className="max-w-3xl mx-auto bg-white p-8 rounded-xl shadow-lg">
          <h1 className="text-3xl font-bold mb-6">利用規約</h1>

          <p className="mb-6">
            本利用規約（以下「本規約」）は、Procom（以下「当サービス」）の提供条件および利用者（以下「ユーザー」）との間の権利義務関係を定めるものです。ユーザーは、本規約に同意のうえ、当サービスを利用するものとします。
          </p>

          <h2 className="text-xl font-semibold border-b border-gray-300 mt-8 mb-2">第1条（適用）</h2>
          <p>
            本規約は、当サービスの提供に関し、ユーザーと当サービスとの間の全ての関係に適用されます。なお、当サービスが別途定める個別規定等がある場合は、それらも本規約の一部を構成するものとします。
          </p>

          <h2 className="text-xl font-semibold border-b border-gray-300 mt-8 mb-2">第2条（登録情報・コンテンツの公開）</h2>
          <p>
            ユーザーは、プロフィール、画像、SNSリンク、カレンダー情報等のコンテンツを当サービスに登録・表示できます。登録された情報は、公開プロフィールとして他のユーザーが閲覧可能であることを、ユーザーは予め承諾するものとします。
          </p>

          <h2 className="text-xl font-semibold border-b border-gray-300 mt-8 mb-2">第3条（禁止事項）</h2>
          <p>ユーザーは、以下の行為を行ってはなりません。</p>
          <ul className="list-disc list-inside pl-4 mb-4">
            <li>虚偽の情報を登録する行為</li>
            <li>他人になりすます行為</li>
            <li>他者の知的財産権、プライバシー権、肖像権などを侵害する行為</li>
            <li>当サービスの運営を妨げる行為</li>
            <li>無断での広告、勧誘、スパム行為</li>
            <li>違法・反社会的・公序良俗に反する行為</li>
          </ul>

          <h2 className="text-xl font-semibold border-b border-gray-300 mt-8 mb-2">第4条（著作権および使用権）</h2>
          <p>
            ユーザーが当サービス上で投稿・登録したコンテンツの著作権は、原則としてユーザーに帰属します。ただし、当サービスは、サービス運営・改善・プロモーションのために、ユーザーのコンテンツを無償で使用・編集・再掲載できる非独占的権利を有するものとします。
          </p>

          <h2 className="text-xl font-semibold border-b border-gray-300 mt-8 mb-2">第5条（個人情報の取り扱い）</h2>
          <p>
            当サービスは、ユーザーの個人情報を適切に取り扱い、外部への漏洩・不正アクセス等を防止するために合理的な安全対策を講じます。詳細は別途定めるプライバシーポリシーに従います。
          </p>

          <h2 className="text-xl font-semibold border-b border-gray-300 mt-8 mb-2">第6条（サービス内容の変更・停止等）</h2>
          <p>
            当サービスは、予告なくサービス内容を変更・追加・中止・終了できるものとします。これによりユーザーに損害が生じた場合でも、当サービスは一切の責任を負わないものとします。
          </p>

          <h2 className="text-xl font-semibold border-b border-gray-300 mt-8 mb-2">第7条（退会と情報の削除）</h2>
          <p>
            ユーザーは、所定の手続により自由に退会することができます。退会後は、原則として登録されたプロフィール情報・画像・SNSリンク等は削除されます。ただし、第9条の契約・請求の記録、およびバックアップや法的義務等により保存される場合があります。
          </p>

          <h2 className="text-xl font-semibold border-b border-gray-300 mt-8 mb-2">第8条（免責事項）</h2>
          <ul className="list-disc list-inside pl-4 mb-4">
            <li>当サービスは、掲載情報の正確性・有用性を保証するものではありません。</li>
            <li>ユーザー間または第三者との間で生じたトラブルについて、当サービスは一切の責任を負いません。</li>
            <li>自然災害、通信障害、システム障害等によるサービス停止やデータ損失に対して、責任を負いません。</li>
          </ul>

          <h2 className="text-xl font-semibold border-b border-gray-300 mt-8 mb-2">第9条（有料機能）</h2>
          <p>当サービスは、月額の有料機能（以下「PRO」）を提供します。</p>
          <ul className="list-disc list-inside pl-4 mb-4">
            <li>初期価格は初回加入の先着30人限定で月額680円（税込）、通常価格は月額980円（税込）です。適用額はStripeの決済画面でご確認ください。</li>
            <li>申込み時に決済し、その後は毎月自動更新されます。月額680円の初期価格は、契約を継続する間は維持されます。</li>
            <li>解約は、アカウント設定の「PRO契約管理」から期間末に予約できます。アカウントは残り、契約期間が終わるまでPROを利用できます。</li>
            <li>成立したPRO契約が終了した後に再加入する場合は、通常の月額980円（税込）が適用されます。期間末の解約予約を取り消して契約を継続する場合は、契約中の料金が維持されます。</li>
            <li>利用者都合の解約では日割り返金を行いません。誤請求、二重請求、重大なサービス障害については、状況に応じて返金その他の対応を行います。法令上返金が必要な場合は、法令に従います。</li>
            <li>利用資格のあるPRO会員は、契約の反映後にPHOTO BOARDを利用できます。公開プロフィールに掲載したボードは、一般の訪問者も閲覧できます。PRO契約が終了して利用資格を失うと、プロフィールでの公開と編集を停止します。契約終了だけを理由にボードのデータを削除することはありません。将来の機能は未定であり、提供を保証しません。</li>
            <li>退会はアカウントの削除です。退会が完了すると継続請求は停止し、削除したアカウントは復元できません。当サービスは退会後も、契約・請求記録を法令上必要な期間保存します。</li>
          </ul>

          <h2 className="text-xl font-semibold border-b border-gray-300 mt-8 mb-2">第10条（準拠法および管轄）</h2>
          <p>
            本規約の解釈にあたっては日本法を準拠法とし、当サービスとユーザーの間で紛争が生じた場合には、運営者所在地を管轄する裁判所を第一審の専属的合意管轄裁判所とします。
          </p>

          <h2 className="text-xl font-semibold border-b border-gray-300 mt-8 mb-2">第11条（ツイキャス予定連携）</h2>
          <p>
            当サービスのLIVE CALENDARは、公開配信予定を取得するためにモイ株式会社のツイキャスAPIを利用します。
            ユーザーは掲載の権限を有するアカウントを登録し、配信予定の公開範囲を確認したうえで利用してください。
            ツイキャス上のサービスの利用には、
            <a href="https://twitcasting.tv/indexlicense.php?hl=ja" className="text-blue-600 underline hover:text-blue-800">ツイキャス利用規約</a>
            が適用されます。配信日時や掲載内容は配信者によって変更される場合があります。
          </p>

          <h2 className="text-xl font-semibold border-b border-gray-300 mt-8 mb-2">第12条（YouTube連携）</h2>
          <p>
            LIVE CALENDARとMUSIC PROのYouTube連携はYouTube API Servicesを利用します。ユーザーはこの連携を利用することで、
            <a href="https://www.youtube.com/t/terms" className="text-blue-600 underline hover:text-blue-800">YouTube利用規約</a>
            に従うことに同意します。公開予定を掲載する権限を有するチャンネルを登録してください。MUSIC PROでは掲載権限のある楽曲・画像を使用し、動画の視聴に課金しないでください。
          </p>
          <p className="text-right text-sm text-gray-500 mt-12">
            最終更新日：2026年12月27日
          </p>
        </div>
      </main>

      <Footer />
    </>
  );
};

export default TermsPage;
