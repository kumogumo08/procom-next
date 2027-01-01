import Image from 'next/image';
import Link from 'next/link';
import ProfileLanding, { landingMetadata } from '@/components/landing/ProfileLanding';
import styles from '@/components/landing/Examples.module.css';
import handmade from '../../../public/images/top/handmade.webp';

export const metadata = landingMetadata(
  '/for/handmade',
  'ハンドメイド作家のプロフィール・作品紹介サイト作成｜Procom',
  'ハンドメイド作家の自己紹介や作品写真、ネットショップ、マルシェの出店予定を無料でひとつのページに。花森こはるの作例と、商品ギャラリーの使い方を紹介します。',
);

export default function HandmadePage() {
  return (
    <ProfileLanding
      related={['examples', 'sns', 'guide']}
      headline={['ハンドメイド作品と', '作家活動をひとつの', 'ページに']}
      lead="マルシェで手に取った作品を、帰ってからもう一度見たい。そんなお客様に、作品の写真や販売先、次に会える出店日をひとつのURLで届けられます。"
      preview={
        <figure className={styles.example}>
          <div className={styles.character}>
            <Image src={handmade} alt="手作りのアクセサリーを箱に収める花森こはる" priority unoptimized />
            <div>
              <strong>花森こはる</strong>
              <p>小さな花をモチーフに、耳飾りを作っています。光に透けた花びらの色まで楽しめるよう、一枚ずつ手で重ねています。</p>
            </div>
          </div>
          <figcaption>作家の自己紹介例です。架空のサンプルには一部PRO機能を使用しています。</figcaption>
          <Link href="/user/iDDqrFLRPMOpeHOUuFaFGtjMQtR2" prefetch={false}>花森こはるの作品とプロフィールを見る →</Link>
        </figure>
      }
      benefits={[
        { title: '作品名を覚えていなくても探せる', body: '会場に並べた作品を写真で紹介すれば、「あの青い耳飾り」が気になったお客様も、色や形を手がかりにショップへ進めます。' },
        { title: '作り手のこだわりを伝えられる', body: '作品のそばに、素材を選んだ理由や制作風景を紹介するSNSを掲載。値札だけでは伝えきれない手仕事の工夫を届けられます。' },
      ]}
      features={[
        { title: '商品ギャラリーで作品を紹介', body: '作品の写真に商品名や価格を添えて一覧にできます。「すずらんのピアス」など、モチーフと種類を入れると探しやすくなります。' },
        { title: 'ネットショップへ案内', body: '商品ギャラリーにショップURLを設定できます。BASEやSTORESの商品を紹介する専用ブロックもあります。' },
        { title: 'マルシェの出店予定', body: 'EVENT CALENDARに出店日と会場名を登録。紹介文にブース番号を書き、主催者の会場マップへリンクできます。' },
        { title: 'ショップカード用のQRコード', body: 'プロフィールのQRコードを画像でダウンロードして、名刺や商品に添えるお礼のカードに印刷できます。' },
      ]}
      pro="販売中の商品を写真や価格と一緒に並べる商品ギャラリーは無料です。PRO限定のギャラリーなら、過去の一点ものや制作過程も、写真の比率を生かした配置やスライドで展示できます。"
      steps={[
        { title: '作家名と写真を決める', body: '無料登録し、ショップカードと同じ作家名や屋号を入力。代表作の写真を選び、公開したら自己紹介に素材や技法を書きます。' },
        { title: '販売先と出店日を載せる', body: '「SHOP」から商品ギャラリーを追加し、新作とショップURLを登録。「イベント」から次の出店予定を追加します。' },
        { title: '会場とSNSで共有する', body: 'スマホで購入先を確認してから、店頭にQRコードを置き、Instagramのリンク欄にも同じプロフィールを載せます。' },
      ]}
      faq={[
        { question: 'ネットショップがなくても使えますか？', answer: 'はい。商品ギャラリーのショップURLは任意です。まずは作品を紹介し、対面で購入できるイベントの日程を案内できます。' },
        { question: '販売を終了した作品も紹介できますか？', answer: '過去の作品を紹介したSNS投稿にバナーで案内できます。ページ内で写真を作品集として見せたい場合は、PRO限定のギャラリーも選べます。' },
        { question: '出店のたびにQRコードを印刷し直しますか？', answer: '同じプロフィールURLを使う限り、出店日や作品を更新しても印刷したQRコードをそのまま使えます。' },
      ]}
      closing="作品との出会いを、次のご縁に"
    />
  );
}
