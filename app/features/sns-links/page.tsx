import Image from 'next/image';
import ProfileLanding, { landingMetadata } from '@/components/landing/ProfileLanding';
import styles from '@/components/landing/Examples.module.css';
import { SNS_LINK_SERVICES } from '@/lib/snsLinks';
import sns from '../../../public/images/top/bento/sns.webp';

export const metadata = landingMetadata(
  '/features/sns-links',
  'SNSリンクまとめ・プロフィールサイトを無料作成｜Procom',
  'XやInstagram、YouTubeなどのSNSリンクを無料でひとつに。Procomで自己紹介や動画を添えたリンク集を作り、プロフィールのURLやQRコードで共有できます。',
);

export default function SnsLinksPage() {
  return (
    <ProfileLanding
      related={['guide', 'influencer', 'streamer']}
      headline={['SNSをひとつに', 'まとめて、自分だけの', 'プロフィールを作成']}
      lead="写真はInstagram、日々の発信はX、解説はYouTube。どのアカウントから訪れた人にも、ひとつのURLで次に見てほしい場所を案内できます。"
      preview={
        <figure className={styles.example}>
          <strong>SNS LINKS</strong>
          <Image src={sns} alt="X、Threads、Instagram、LINE、note、Facebookをアイコンで並べたリンク集" className={styles.services} priority unoptimized />
          <figcaption>リンク集の表示例。URLを入力したサービスだけが並びます。</figcaption>
        </figure>
      }
      benefits={[
        { title: '自己紹介欄に貼るURLはひとつ', body: '新しくnoteを始めたら、Procomにリンクを追加。すでに各SNSに貼ったプロフィールのURLはそのまま使えます。' },
        { title: 'リンクを開く前に活動がわかる', body: '写真の撮り方を発信しているなら、作例の動画をリンク集の上に。初めて見る人も、フォローしたいアカウントを選びやすくなります。' },
      ]}
      features={[
        { title: 'SNS LINKSの対応サービス', body: `${SNS_LINK_SERVICES.map(service => service.name).join('、')}のリンクを、ひとつのブロックにまとめられます。` },
        { title: '自己紹介とSNSボタン', body: '「新作はInstagram、制作日記はnote」など、投稿内容を自己紹介に書き添えて、各SNSのボタンへ案内できます。' },
        { title: 'YouTube・TikTokの動画掲載', body: '動画専用のブロックを使うと、リンク集と一緒にYouTubeの解説動画やTikTokのショート動画を掲載できます。' },
        { title: 'URLとQRコードで共有', body: 'オンラインではプロフィールのURLをコピーしてSNSへ。対面ではスマホにQRコードを表示して読み取ってもらえます。' },
      ]}
      pro="商品や作品の写真もまとめて見せたいときは、PRO限定のギャラリーで写真を並べたり、スライドで紹介したりできます。"
      steps={[
        { title: 'SNSのURLを用意する', body: '無料登録し、紹介したいアカウントのプロフィールやチャンネルのURLをコピーします。' },
        { title: 'SNS LINKSに貼り付ける', body: 'ブロックを追加し、各サービスの欄に対応するURLを入力。自己紹介や動画を添えて保存します。' },
        { title: '公開URLを貼る', body: '公開したページのリンク先を確認し、プロフィールのURLをコピーして各SNSのリンク欄に貼ります。' },
      ]}
      faq={[
        { question: 'SNSをすべて登録する必要はありますか？', answer: 'いいえ。使っているサービスだけで始められます。空欄にしたサービスのアイコンは表示されません。' },
        { question: '同じSNSのアカウントを複数載せられますか？', answer: 'SNS LINKSは1ページに1つで、各サービスに入力できるURLは1件です。別のアカウントを案内するには、画像付きのバナーリンクも使えます。' },
        { question: 'TikTokはSNS LINKSの対象ですか？', answer: 'TikTokの動画は専用のTikTokブロックに掲載します。SNS LINKSのアイコン一覧には含まれません。' },
      ]}
      closing="いつものSNSを、ひとつのURLに"
    />
  );
}
