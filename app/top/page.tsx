import Image from 'next/image';
import { FREE_BLOCK_LIMIT } from '@/lib/blockLayout';
import Link from 'next/link';

import Footer from '@/components/Footer';
import { landingLinks } from '@/components/landing/landingLinks';
import NewsList from '@/components/NewsList';
import TopSpotlightUsers from '@/components/TopSpotlightUsers';
import {
  buildSpotlightPool,
  mulberry32,
  selectSpotlight,
  spotlightHourSeed,
  type SpotlightCandidate,
} from '@/lib/listing/spotlight';
import { getSpotlightSource } from '@/lib/listing/spotlightSource';
import TopLandingBento from './TopLandingBento';
import TopLandingHero from './TopLandingHero';
import TopLandingVisual from './TopLandingVisual';

import styles from './top.module.css';

export const metadata = {
  title: '無料でプロフィール作成・SNSリンクまとめ｜Procom（プロコム）',
  description:
    'Procom（プロコム）は、クリエイター向けの無料プロフィールサイトです。SNSのリンクや作品、活動予定を1ページにまとめて、ひとつのURLでシェアできます。',
  alternates: {
    canonical: '/top',
  },
  openGraph: {
    title: 'Procom（プロコム） - あなたの活動を、1ページに',
    description:
      'SNSと実績を、ひとつのURLに。検索から見つかり、動画や写真で活動を見せられます。',
    url: 'https://procom.jp/top',
    siteName: 'Procom（プロコム）',
    images: [
      {
        url: 'https://procom.jp/og-image.jpg',
        width: 1200,
        height: 630,
        alt: 'Procom（プロコム）のOG画像 - SNS・プロフィール・リンク集',
      },
    ],
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Procom（プロコム） - あなたの活動を、1ページに',
    description: 'SNSと実績を、ひとつのURLに。',
    images: ['https://procom.jp/og-image.jpg'],
  },
};

export const revalidate = 60;

const samples = [
  {
    title: 'VTuber',
    landing: landingLinks.vtuber,
    description: '配信予定・動画・イラスト・グッズをひとつのページに。',
    image: '/images/top/vtuber.webp',
    href: 'https://procom.jp/user/iyxnODECexagLyE3Fzejuqkejzj1',
  },
  {
    title: 'ダンサー',
    landing: landingLinks.dancer,
    description: '出演予定・活動実績・レッスン情報をまとめて発信。',
    image: '/images/top/dancer.webp',
    href: 'https://procom.jp/user/Lnw47xgE39Sy7pTYuPZSmmdch212',
  },
  {
    title: 'ハンドメイド作家',
    landing: landingLinks.handmade,
    description: '作品や商品を紹介し、販売サイトやイベントへの導線に。',
    image: '/images/top/handmade.webp',
    href: 'https://procom.jp/user/iDDqrFLRPMOpeHOUuFaFGtjMQtR2',
  },
];

const benefits = [
  ['あなたを見つけてもらう', '名前や肩書きで検索した人に、代表作やこれまでの実績を見てもらえます。'],
  ['ファンとのつながりを深める', '次の配信や出演予定をまとめておけば、ファンはいつでも最新の予定を確認できます。'],
  ['活動を仕事や収益につなげる', '作品のそばに依頼窓口やショップへのリンクを置いて、興味を持った人を相談や購入へ案内できます。'],
  ['自分らしいページを作る', 'テーマや掲載順を選んで、新作や次のイベントなど、今いちばん届けたい情報を主役にできます。'],
];

export default async function TopPage() {
  let pool: SpotlightCandidate[] = [];
  let initialUsers: SpotlightCandidate[] = [];
  let featuredUid: string | null = null;
  let sampledAt = 0;
  try {
    const source = await getSpotlightSource();
    sampledAt = Date.now();
    const seed = spotlightHourSeed(sampledAt);
    pool = buildSpotlightPool(source, sampledAt, mulberry32(seed));
    const initial = selectSpotlight(pool, sampledAt, mulberry32(seed + 1));
    initialUsers = initial.users;
    featuredUid = initial.featuredUid;
  } catch (err) {
    console.error('spotlight listing failed:', err);
  }

  return (
    <main className={styles.page}>
      <TopLandingHero>
        <TopLandingVisual />
      </TopLandingHero>

      <section id="samples" className={styles.samples} aria-labelledby="samples-heading">
        <h2 id="samples-heading" className={styles.title}>
          あなたなら、<span>どんなページを作りますか？</span>
        </h2>
        <p>活動スタイルに合わせて、<span>自由にカスタマイズできます。</span></p>
        <div className={styles.cards}>
          {samples.map(({ title, description, image, href, landing }) => (
            <div key={href}>
              <a href={href} className={styles.card}>
                <div className={styles.photo}>
                  <Image src={image} alt="" fill unoptimized />
                  <span>SAMPLE</span>
                </div>
                <h3>{title}<span aria-hidden>→</span></h3>
                <p>{description}</p>
              </a>
              <Link className={styles.landingLink} href={landing.href} prefetch={false}>
                {title}向けの作り方 →
              </Link>
            </div>
          ))}
        </div>
        <p className={styles.note}>掲載例は架空のプロフィールです。一部にPRO機能を使用しています。</p>
      </section>

      <section className={styles.section} aria-labelledby="benefits-heading">
        <h2 id="benefits-heading" className={styles.title}>Procomを使うメリット</h2>
        <div className={styles.columns}>
          {benefits.map(([title, body], index) => (
            <div key={title}>
              <h3><span aria-hidden>0{index + 1}</span>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
      </section>

      <TopLandingBento />

      <div className={styles.discovery}>
        <form action="/users" method="get" role="search">
          <input type="search" name="q" placeholder="名前や肩書きで検索" autoComplete="off" aria-label="名前や肩書きで検索" />
          <button type="submit">検索</button>
        </form>
        <Link href="/users">登録者を見る</Link>
      </div>
      <TopSpotlightUsers
        initialUsers={initialUsers}
        featuredUid={featuredUid}
        pool={pool}
        sampledAt={sampledAt}
      />

      <section className={styles.section} aria-labelledby="plans-heading">
        <h2 id="plans-heading" className={styles.title}>無料プランとProcom PRO</h2>
        <div className={styles.columns}>
          <div>
            <h3>無料</h3>
            <p>基本の6テーマから選び、SNSや作品などのブロックを最大{FREE_BLOCK_LIMIT}個まで配置できます。</p>
          </div>
          <div>
            <h3>Procom PRO</h3>
            <p>配置できるブロックの総数が無制限に。限定ブロックや背景画像も使えます。ブロックごとの上限はあります。</p>
            <Link href="/pro" prefetch={false}>PROの料金と機能を見る →</Link>
          </div>
        </div>
      </section>

      <section className={styles.ctaSection} aria-labelledby="cta-heading">
        <div className={styles.ctaInner}>
          <h2 id="cta-heading" className={styles.ctaTitle}>
            あなたの活動を、今日から発信しよう
          </h2>
          <Link href="/login?mode=register" className={styles.ctaBtn}>
            無料でプロフィールを作る
          </Link>
          <p className={styles.ctaSub}>
            アカウントをお持ちの方は <Link href="/login">ログイン</Link>
          </p>
        </div>
      </section>

      <div className={styles.newsWrap}>
        <NewsList limit={3} />
        <p className={styles.newsViewAll}>
          <Link href="/news" aria-label="お知らせ一覧を見る">view all</Link>
        </p>
      </div>

      <Footer showLandingLinks />
    </main>
  );
}
