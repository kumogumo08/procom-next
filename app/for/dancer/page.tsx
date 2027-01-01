import Image from 'next/image';
import Link from 'next/link';
import ProfileLanding, { landingMetadata } from '@/components/landing/ProfileLanding';
import styles from '@/components/landing/Examples.module.css';
import dancer from '../../../public/images/top/dancer.webp';

export const metadata = landingMetadata(
  '/for/dancer',
  'ダンサーのプロフィール・出演実績紹介サイト作成｜Procom',
  'ダンサーの出演歴や振付実績、ダンス動画、レッスン情報、公演予定をひとつのプロフィールに。RINA KAIの見本を参考に、出演や振付の依頼窓口まで無料で紹介できます。',
);

export default function DancerPage() {
  return (
    <ProfileLanding
      related={['influencer', 'examples', 'guide']}
      headline={['ダンサーの活動実績と', '出演予定をまとめる', 'プロフィールサイト']}
      lead="キャスティング担当者には動きが伝わる映像と出演歴を。レッスンを探す人にはクラスの内容と予約先を。ひとつのページで、相手に合わせた情報を届けられます。"
      preview={
        <figure className={styles.example}>
          <div className={styles.character}>
            <Image src={dancer} alt="ステージで踊るダンサーのRINA KAI" priority unoptimized />
            <div>
              <strong>RINA KAI</strong>
              <p>ダンサーのプロフィール見本です。出演・振付の実績と、これから参加できるレッスンの見せ方に注目してください。</p>
            </div>
          </div>
          <figcaption>架空のダンサーの掲載例です。一部にPRO機能を使用しています。</figcaption>
          <Link href="/user/Lnw47xgE39Sy7pTYuPZSmmdch212" prefetch={false}>RINA KAIのプロフィールを見る →</Link>
        </figure>
      }
      benefits={[
        { title: '映像と担当した仕事をセットで伝える', body: '同じMVでも、出演と振付では伝えたいことが違います。映像のそばに担当範囲を明記すれば、制作側が依頼したい役割を判断しやすくなります。' },
        { title: '初めての受講者がクラスを選べる', body: '入門クラスの対象者や練習内容を紹介し、開催日とスタジオの予約先を一緒に案内できます。' },
      ]}
      features={[
        { title: '出演歴・振付実績をWORKSに', body: '「ライブツアー｜バックダンサー」「MV｜サビの振付・構成」のように、作品名に役割を添えて時系列で掲載できます。' },
        { title: 'ダンス動画を掲載', body: '全身の動きが見えるYouTubeのショーリールや、短い振付を収めたTikTok動画で、得意なジャンルや表現を紹介できます。' },
        { title: '公演予定とレッスン情報', body: 'EVENT CALENDARに日時と会場を登録。公演にはチケット購入先を、ワークショップには対象レベルや持ち物と予約ページへのリンクを載せられます。' },
        { title: '出演・振付の依頼窓口', body: '画像付きのLINK BANNERから、用意した外部の依頼フォームへ案内できます。希望日、会場、依頼内容を記入してほしい旨を自己紹介に添えましょう。' },
      ]}
      pro="予約先や問い合わせフォームへのリンクは無料で掲載できます。PRO限定の「SERVICE MENU」では、個人レッスンや振付制作ごとに料金・納期・受付状況をまとめ、依頼先を分けられます。"
      steps={[
        { title: '得意なスタイルを紹介', body: '無料登録し、ステージ名と肩書き、ダンス写真でプロフィールを公開します。活動地域や得意ジャンルを自己紹介に加えます。' },
        { title: '代表映像に実績を添える', body: 'YouTubeとWORKSを並べ、映像に対応する公演名や担当パートを記載。次の公演はカレンダーに登録します。' },
        { title: '予約先を確認して共有', body: '受講者向けの予約先と企業向けの依頼窓口を確認し、プロフィールURLをSNSやオーディションの応募資料に添えます。' },
      ]}
      faq={[
        { question: '振付だけを担当した作品も載せられますか？', answer: 'はい。WORKSに作品名と「振付」「構成」「振付アシスタント」などの担当範囲を記載すれば、出演歴と区別して紹介できます。' },
        { question: 'レッスンの予約はどこで受け付けますか？', answer: 'カレンダーの外部URLに、スタジオの予約ページやご自身の申込フォームを設定します。予約手続きはリンク先で行います。' },
        { question: 'まだ公演の映像がない場合は？', answer: '自己紹介、出演歴、次回の公演予定だけでも始められます。公開できるリハーサル動画や自主制作の映像があれば後から追加できます。' },
      ]}
      closing="あなたの踊りを、次のステージへ"
    />
  );
}
