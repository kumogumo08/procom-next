import Image from 'next/image';
import Link from 'next/link';
import { landingLinks, landingTitle } from '@/components/landing/landingLinks';
import { isProBlock } from '@/lib/proBlocks';

import { BENTO_FEATURES } from './bentoFeatures';
import styles from './top.module.css';

export default function TopLandingBento() {
  return (
    <section className={styles.bentoSection} aria-labelledby="bento-heading">
      <div className={styles.bentoInner}>
        <h2 id="bento-heading" className={styles.title}>あなたの活動をもっと自由に。</h2>
        <p className={styles.bentoLead}>必要な機能を組み合わせて、<span>自分だけのページに。</span></p>
        <p className={styles.bentoHint}>横にスクロールして9つの機能を見る →</p>
        <div className={styles.bentoGrid}>
          {BENTO_FEATURES.map((feature) => (
            <article key={feature.title} className={styles.bentoCell}>
              <div className={styles.bentoCardMedia}>
                <Image src={feature.imageSrc} alt="" unoptimized />
              </div>
              <h3>
                {feature.title}
                {'proBlock' in feature && isProBlock(feature.proBlock) && (
                  <span className="block-add-pro">PRO</span>
                )}
              </h3>
              <p>{feature.description}</p>
              {'landing' in feature && (
                <Link href={landingLinks[feature.landing].href} prefetch={false} className={styles.landingLink}>
                  {landingTitle(feature.landing)} →
                </Link>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
