import Image from 'next/image';
import ProfileLanding, { landingMetadata } from '@/components/landing/ProfileLanding';
import styles from '@/components/landing/Examples.module.css';
import { FREE_BLOCK_LIMIT } from '@/lib/blockLayout';
import editor from '../../../public/images/top/bento/mobile.webp';

export const metadata = landingMetadata(
  '/guide/profile',
  'プロフィールサイトの作り方｜無料でプロフを作成する方法',
  'Procomで無料のプロフィールサイトを作る手順を解説。クリエイター登録からプロフィール写真の設定、初回公開、自己紹介やSNSの追加、URLとQRコードでの共有まで紹介します。',
);

export default function ProfileGuidePage() {
  return (
    <ProfileLanding
      related={['examples', 'sns', 'influencer']}
      headline={['プロフィールサイトの', '作り方']}
      lead="初回公開に必要なのは、画像、名前・活動名、肩書きの3点です。公開後に自己紹介やSNSを追加して、最後にURLをシェアしましょう。"
      preview={
        <figure className={styles.example}>
          <Image src={editor} alt="ブロックを追加する画面。SNSやリンク・紹介などのカテゴリから選べます" className={styles.services} priority unoptimized />
          <figcaption>公開後の編集画面。自己紹介は「リンク・紹介」、動画は「SNS」から追加します。</figcaption>
        </figure>
      }
      benefits={[
        { title: '写真が決まっていなくても始められる', body: '初期設定の途中で「保存して中断」を選べます。保存した内容は次にログインして設定画面を開いたときに引き継がれます。' },
        { title: '公開後に少しずつ書き足せる', body: '最初は活動名と肩書きで何をしているかを伝え、あとから自己紹介や代表作を加えていけます。' },
      ]}
      features={[
        { title: 'プロフィール写真', body: 'JPEG・PNG・WebPの画像を選べます。小さく表示されても顔や作品がわかるように、主役が中央にある写真を用意しましょう。' },
        { title: '肩書きと自己紹介', body: '肩書きは「陶芸作家」のように短く。自己紹介には「信楽の工房で、毎日の食卓に使える器を作っています」など、活動の場所や特徴を添えます。' },
        { title: 'ブロックの追加', body: `文章や動画など、内容ごとのまとまりをブロックと呼びます。無料プランでは最大${FREE_BLOCK_LIMIT}個まで配置できます。` },
        { title: '公開前後の確認', body: '初回公開の前に、画像と名前、肩書きが公開してよい内容か確認します。公開後の編集では「プレビュー」で変更後の見え方を確認できます。' },
      ]}
      pro="基本情報の公開やSNSの掲載、URLの共有は無料です。PROでは配置できるブロックの総数が無制限になり、背景画像も設定できます。各ブロック内の上限は残ります。"
      steps={[
        { title: 'クリエイターとして登録', body: '「無料でプロフィールを作る」から「クリエイター」を選択。メールで登録する場合はユーザー名、メールアドレス、パスワードを入力し、規約などを確認して「登録する」を押します。' },
        { title: '画像と基本情報を入力', body: '「プロフィールを作成しましょう」で「画像を選択」を押し、写真を選びます。「名前・活動名」と「肩書き」を入力します。' },
        { title: 'プロフィールを公開', body: '3項目を確認して「プロフィールを公開する」を押します。この時点で基本情報が公開され、自分のプロフィールに移動します。' },
        { title: '自己紹介を編集', body: '「PROFILE」の鉛筆アイコンから文章を入力し「保存」を押します。欄がない場合は「＋ ブロック追加」→「リンク・紹介」→「自己紹介（テキスト）」で追加します。' },
        { title: 'SNSや動画を追加', body: '「＋ ブロック追加」から「SNS」を開き、「SNS LINKS」や「YouTube」を選択。URLを入力し、「プレビュー」で確認して、未保存の変更は「変更を保存」で反映します。' },
        { title: 'URLをコピーして共有', body: '「QRコードでプロフィールをシェア」で「QRコードを表示」を押し、「URLをコピー」を選びます。SNSの自己紹介欄に貼るか、対面ならQRコードを見せましょう。' },
      ]}
      faq={[
        { question: '「プロフィールを公開する」を押せないときは？', answer: '画像の保存が終わり、名前・活動名と肩書きの両方が入力されているか確認してください。' },
        { question: '自己紹介に何を書けばいいですか？', answer: '活動内容と、次に見てほしいものを一文ずつ書いてみましょう。自己紹介の編集画面で「10の質問を追加」を使うこともできます。' },
        { question: '追加したいブロックが見つかりません。', answer: 'すでにページに配置されていないか、無料プランの配置数が上限に達していないかを確認してください。PRO限定のブロックもあります。' },
      ]}
      closing="まずは写真と活動名、肩書きから"
    />
  );
}
