import Image from 'next/image';
import ProfileLanding, { landingMetadata } from '@/components/landing/ProfileLanding';
import { FREE_BLOCK_LIMIT } from '@/lib/blockLayout';
import dancer from '../../../public/images/top/dancer.webp';
import styles from './preview.module.css';

export const metadata = landingMetadata(
  '/for/influencer',
  'インフルエンサーのプロフィールサイトを無料作成｜Procom',
  'インフルエンサー向けのプロフィールサイトをProcomで無料作成。InstagramやYouTube、企業とのタイアップ実績、仕事の依頼窓口をひとつのURLにまとめて、ファンや企業に活動を紹介できます。',
);

function InfluencerPreview() {
  return (
    <figure className={styles.preview}>
      <div className={styles.profile}>
        <Image src={dancer} alt="ステージで踊るダンサー" priority unoptimized />
        <div className={styles.bio}>
          <strong>RINA</strong>
          <p>ダンサー・動画クリエイター</p>
          <p>踊ってみた動画と、初心者向けの振り付け解説を発信中。</p>
          <div className={styles.accounts}>
            <Image src="/sns-links/Instagram_Glyph_Gradient.png" width={26} height={26} alt="Instagram" />
            <Image src="/sns-links/youtube-small-red.svg" width={32} height={26} alt="YouTube" />
            <Image src="/sns-links/x-black.png" width={23} height={23} alt="X" />
          </div>
        </div>
      </div>
      <div className={styles.works}>
        <strong>WORKS</strong>
        <p>スポーツブランドの新作シューズPR動画に出演</p>
        <p>ダンスフェスの公式SNS用に振り付けを制作</p>
      </div>
      <div className={styles.contact}>出演・動画制作のご相談</div>
      <figcaption>プロフィールの完成イメージ（架空の掲載例）</figcaption>
    </figure>
  );
}

export default function InfluencerPage() {
  return (
    <ProfileLanding
      related={['sns', 'dancer', 'examples']}
      headline={['インフルエンサーの', '活動・実績をひとつの', 'プロフィールに']}
      lead="SNSで初めてあなたを知ったファンにも、タイアップを検討中の企業にも。代表動画から仕事の依頼窓口まで、ひとつのURLで紹介できます。"
      preview={<InfluencerPreview />}
      benefits={[
        { title: '別のSNSでも見つけてもらえる', body: 'Instagramで短い動画を見た人を、詳しい解説を載せたYouTubeチャンネルへ案内できます。' },
        { title: '企業に得意な仕事を伝えられる', body: '過去のPR投稿に、企画・撮影・出演など担当した内容を添えて、次のコラボで何を頼めるかを伝えられます。' },
        { title: '新しい投稿を目立たせられる', body: '新作動画やキャンペーンの告知を一番上に移動。各SNSの自己紹介欄に貼ったURLはそのまま使えます。' },
        { title: '仕事の相談先がすぐにわかる', body: '実績の下に依頼用のリンクを置けば、担当者は連絡先を探し回らずに相談できます。' },
      ]}
      features={[
        { title: 'SNSリンク', body: 'InstagramやXなど、活動中のアカウントをアイコンで一覧にできます。' },
        { title: 'YouTube動画', body: '商品レビューや撮影の舞台裏など、選んだ動画をプロフィール上で再生できます。' },
        { title: '活動実績（WORKS）', body: 'ブランドとのタイアップやイベント出演を時系列で掲載。案件ごとに担当した役割を紹介できます。' },
        { title: '仕事の依頼窓口', body: '「お仕事のご相談」などの画像付きバナーから、ご自身で用意した外部の問い合わせフォームへ案内できます。' },
      ]}
      pro="PRO限定の「SERVICE MENU」では、動画制作やイベント出演などのメニューごとに料金・納期・受付状況を掲載し、依頼先へ案内できます。"
      steps={[
        { title: '無料で登録する', body: 'アカウントを作成し、SNSで使っている活動名や自己紹介を入力します。' },
        { title: '動画や実績を並べる', body: 'テーマを選び、SNSリンクや代表動画、仕事の依頼窓口を見せたい順に配置します。' },
        { title: 'URLをシェアする', body: '公開したプロフィールをスマホで確認し、Instagramの自己紹介欄や企業に送る提案メールにURLを貼ります。' },
      ]}
      faq={[
        { question: '無料プランでどこまで作れますか？', answer: `SNSや動画、活動実績などを最大${FREE_BLOCK_LIMIT}ブロックまで配置できます。PROではブロックの総数が無制限になり、限定機能も使えます。各ブロック内の掲載件数には上限があります。` },
        { question: '企業案件の実績がなくても使えますか？', answer: 'はい。まずは自主制作の動画や普段の投稿を載せて、発信のテーマや得意な表現を紹介できます。' },
        { question: '仕事の依頼を受けるにはPROが必要ですか？', answer: '無料でも外部フォームへのリンクを掲載できます。サービスごとに料金や受付状況をまとめて表示したい場合は、PRO限定の「SERVICE MENU」をご利用ください。' },
        { question: '公開後もスマホから更新できますか？', answer: 'はい。スマホでマイページを開き、新しい動画に差し替えたり、出演実績を追加したりできます。' },
      ]}
      closing="あなたの代表作を、次の仕事につなげよう"
    />
  );
}
