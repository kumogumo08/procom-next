import type { Metadata } from 'next';
import { FC } from 'react';
import UserPageNavHeader from '@/components/UserPageNavHeader';
import Footer from '@/components/Footer';
import Link from 'next/link';

const title = 'プライバシーポリシー - Procom';
const description =
  'Procomが収集する登録情報・プロフィール・Cookieの利用目的、第三者提供、お問い合わせ先を定めています。';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/privacy' },
  robots: { index: true, follow: true },
  openGraph: {
    title,
    description,
    url: 'https://procom.jp/privacy',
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

const PrivacyPolicy: FC = () => {
  return (
    <>
      <UserPageNavHeader />

      <main className="bg-[#f7f7f7] text-[#333] py-10 px-5 min-h-screen">
        <section className="max-w-3xl mx-auto bg-white p-8 rounded-xl shadow-md">
          <h1 className="text-3xl font-bold text-center mb-6 text-[#1f1f2e]">プライバシーポリシー</h1>

          <p className="mb-6">
            Procom（以下「当サイト」といいます）は、利用者のプライバシー保護に最大限の注意を払い、
            以下の方針に基づいて個人情報を取り扱います。
          </p>

          <h2 className="text-xl font-semibold mt-8 mb-2 text-[#38385a]">1. 収集する情報</h2>
          <p className="mb-2">当サイトでは、以下の情報を収集する場合があります：</p>
          <ul className="list-disc pl-6 space-y-1 mb-6">
            <li>ユーザー登録時の名前、メールアドレス、認証情報（パスワードを含みます）</li>
            <li>SNSアカウントのリンクやプロフィール情報</li>
            <li>アップロードされた画像・イベント情報等の入力内容</li>
            <li>アクセス解析のためのCookie情報</li>
          </ul>

          <h2 className="text-xl font-semibold mt-8 mb-2 text-[#38385a]">2. 情報の利用目的</h2>
          <p className="mb-2">収集した情報は、以下の目的で利用します：</p>
          <ul className="list-disc pl-6 space-y-1 mb-6">
            <li>ユーザー本人確認、マイページ作成・管理</li>
            <li>有料機能の契約、決済、請求の確認</li>
            <li>サービスの改善や新機能開発</li>
            <li>不正アクセスの監視やセキュリティ確保</li>
          </ul>

          <h2 className="text-xl font-semibold mt-8 mb-2 text-[#38385a]">3. 情報の第三者提供</h2>
          <p className="mb-6">
            外部サービスの利用に伴う情報の取り扱いは次項に記載します。その他の第三者提供は、本人の同意がある場合または法令に基づく場合に行います。
          </p>

          <h2 className="text-xl font-semibold mt-8 mb-2 text-[#38385a]">4. 認証・データの保管・決済</h2>
          <p className="mb-6">
            ログインと認証情報の管理にはFirebase Authenticationを使用します。登録情報、プロフィール、契約状態などはCloud Firestoreに、投稿した画像はCloud Storage for Firebaseに保存します。公開プロフィールに掲載したPHOTO BOARDの画像やメモは、一般の訪問者も閲覧できます。
          </p>
          <p className="mb-6">
            PROの決済にはStripeを使用します。決済・契約管理のため、Procomのアカウント識別子と、Firebase Authenticationから取得したメールアドレスがある場合はそのアドレスをStripeへ送信します。カード情報はStripeの決済画面で入力し、Procomのデータベースには保存しません。Procomは契約状態、料金を識別する情報、契約期間、Stripeの顧客・契約の識別子などの契約・請求記録を、退会後も法令上必要な期間保存します。退会手続きでは、Stripeに保存された顧客情報は削除されません。
          </p>

          <p className="mb-6">
            LIVE CALENDARのYouTube連携では、YouTube API ServicesへチャンネルID・動画IDを送信し、公開配信予定のタイトル、開始予定時刻、公開状態を取得します。
            連携設定と公開予定はFirestoreに保存します。公開プロフィールのカレンダーには確認から24時間以内の予定を表示し、期限切れの予定は定期処理で削除します。
            連携設定はカレンダーの編集画面から解除できます。掲載・削除に関するお問い合わせはヘルプページで受け付けます。
            MUSIC PROでは動画の登録・確認時やプロフィール表示時に動画IDをYouTube API Servicesに送信します。公開動画のタイトル、チャンネル名、サムネイルURLと埋め込み可否は最長24時間メモリに保持します。サムネイルの表示や試聴の際はYouTubeにIPアドレスなどが送信されます。
            YouTubeによる情報の取り扱いは、<a href="https://policies.google.com/privacy?hl=ja" className="text-blue-600 underline">Googleプライバシーポリシー</a>をご確認ください。
          </p>

          <p className="mb-6">
            LIVE CALENDARのTwitch連携を提供する場合は、掲載権限者の同意に基づき、Twitch APIへユーザー名または配信者IDを送信し、公開予定のタイトル、日時、キャンセルや休暇の情報を取得します。
            連携情報と短期の予定キャッシュはFirestoreに保存し、公開プロフィールに配信元へのリンクとともに表示します。予定は取得から23時間で表示期限を迎え、定期処理でキャッシュから削除します。
            カレンダーの編集画面で連携を解除して同意を撤回できます。掲載停止や削除のご依頼はヘルプページで受け付けます。
          </p>

          <h2 className="text-xl font-semibold mt-8 mb-2 text-[#38385a]">5. セキュリティ</h2>
          <p className="mb-6">
            当サイトは、ユーザーの情報を安全に管理するため、適切なセキュリティ対策を講じています。
          </p>

          <h2 className="text-xl font-semibold mt-8 mb-2 text-[#38385a]">6. プライバシーポリシーの変更</h2>
          <p className="mb-6">
            本ポリシーは必要に応じて変更されることがあります。重要な変更がある場合は、当サイト上で告知します。
          </p>

          <h2 className="text-xl font-semibold mt-8 mb-2 text-[#38385a]">7. お問い合わせ</h2>
          <p>
            本ポリシーに関するお問い合わせは、
            <Link href="/help" className="text-blue-600 underline hover:text-blue-800">
              ヘルプページ
            </Link>
            よりご連絡ください。
          </p>
          <h2 className="text-xl font-semibold mt-8 mb-2 text-[#38385a]">8. ツイキャスAPIの利用</h2>
          <p className="mb-4">
            Procomは、LIVE CALENDARに配信予定を表示するため、登録されたツイキャスのアカウントURLから識別子を取得し、
            モイ株式会社のツイキャスAPIに送信します。Procomとツイキャスのアカウント識別子の対応、配信予定ID、タイトル、
            開始日時、配信者ページへのリンクと最終確認時刻を保存します。公開を選んだプロフィールでは、
            訪問者に予定のタイトル、日時、配信者ページへのリンクを表示します。
          </p>
          <p className="mb-4">
            予定はアカウント単位で一時保存し、通常は約6時間ごとに更新します。公開プロフィール閲覧時には保存済みの予定を使用します。
            最後の取得成功から24時間経過した予定は表示を停止し、定期清掃で削除します。
            連携解除または退会時はアカウントの対応関係を削除し、他の連携先が残っていない場合は共有の予定データも削除します。
            不正利用防止のため、登録試行時刻を時間単位の頻度制限に使用します。
          </p>
          <p>
            連携解除や権利者からの掲載停止・削除依頼は第7項の窓口で受け付けます。
            本人または代理権を確認し、必要に応じて該当する連携データを削除し、ツイキャスの固有アカウントIDを再登録防止のため保持します。
            ツイキャス上の配信予定やアカウントは、
            ツイキャスの設定画面などで管理してください。
          </p>
        </section>
      </main>

      <Footer />
    </>
  );
};

export default PrivacyPolicy;
