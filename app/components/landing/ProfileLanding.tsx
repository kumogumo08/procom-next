import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import Footer from '@/components/Footer';
import { TopLandingHeader } from '../../top/TopLandingHero';
import top from '../../top/top.module.css';
import hero from '../../top/TopLandingHero.module.css';
import styles from './ProfileLanding.module.css';
import { landingLinks, landingTitle, type LandingKey } from './landingLinks';

export function landingMetadata(path: string, title: string, description: string): Metadata {
  const images = ['/og-image.jpg'];
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website', siteName: 'Procom（プロコム）', locale: 'ja_JP',
      title, description, url: path, images,
    },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

type Item = { title: string; body: string };

type LandingProps = {
  related: LandingKey[];
  headline: string[];
  lead: string;
  preview: ReactNode;
  benefits: Item[];
  features: Item[];
  pro: string;
  steps: Item[];
  faq: { question: string; answer: string }[];
  closing: string;
};

function RegisterLink() {
  return (
    <Link href="/login?mode=register" prefetch={false} className={top.ctaBtn}>
      無料でプロフィールを作る
    </Link>
  );
}

export default function ProfileLanding({
  headline, lead, preview, benefits, features, pro, steps, faq, closing, related,
}: LandingProps) {
  return (
    <main className={top.page}>
      <TopLandingHeader />
      <div className={top.heroStrip}>
        <div className={top.heroInner}>
          <header>
            <h1 className={styles.headline}>
              {headline.map(line => <span key={line}>{line}</span>)}
            </h1>
            <p className={hero.topLandingSub}>{lead}</p>
            <div className={hero.topLandingCtas}>
              <RegisterLink />
              <a href="#features" className={hero.sampleBtn}>機能を見る</a>
            </div>
          </header>
          {preview}
        </div>
      </div>

      <section className={top.section}>
        <h2 className={top.title}>Procomを使うメリット</h2>
        <div className={top.columns}>
          {benefits.map(({ title, body }, i) => (
            <div key={title}>
              <h3><span aria-hidden>0{i + 1}</span>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="features" className={top.samples}>
        <h2 className={top.title}>無料で使えるプロフィール機能</h2>
        <div className={top.columns}>
          {features.map(({ title, body }) => (
            <div className={top.bentoCell} key={title}>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
        <aside className={styles.pro}>
          <h3>Procom PROでできること</h3>
          <p>{pro}</p>
          <Link href="/pro" prefetch={false}>PROの料金と機能を見る →</Link>
        </aside>
      </section>

      <section className={top.section}>
        <h2 className={top.title}>プロフィールの作り方</h2>
        <ol className={top.cards}>
          {steps.map(({ title, body }, i) => (
            <li key={title} className={styles.step}>
              <span aria-hidden>STEP 0{i + 1}</span>
              <h3>{title}</h3>
              <p>{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={top.samples}>
        <h2 className={top.title}>よくある質問</h2>
        <div className={styles.faq}>
          {faq.map(({ question, answer }) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <nav className={styles.related} aria-label="関連するページ">
        <h2 className={top.title}>あわせて読みたいページ</h2>
        {related.map(key => (
          <Link key={key} href={landingLinks[key].href} prefetch={false}>
            {landingTitle(key)} →
          </Link>
        ))}
      </nav>
      <section className={top.ctaSection}>
        <h2 className={top.ctaTitle}>{closing}</h2>
        <RegisterLink />
        <p className={top.ctaSub}>アカウントをお持ちの方は <Link href="/login">ログイン</Link></p>
      </section>
      <Footer analytics={false} showLandingLinks />
    </main>
  );
}
