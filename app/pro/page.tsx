import type { Metadata } from 'next';
import Link from 'next/link';

import Footer from '@/components/Footer';
import UserPageNavHeader from '@/components/UserPageNavHeader';
import { ProPurchaseButton } from '@/components/ProBillingActions';
import { FAN_ACCOUNT_KIND, readAccountKind } from '@/lib/accountKind';
import { readUserSuspended } from '@/lib/accountSuspension';
import { AUTH_UNAVAILABLE_MESSAGE, isAuthUnavailable } from '@/lib/activeSession';
import { db } from '@/lib/firebase-admin';
import { formatYenMonthly, type ProContractLoad, type PublicProOffer } from '@/lib/proOffer';
import { loadProContract, loadProOffer } from '@/lib/proOfferServer';
import { getLoggedInUid } from '@/lib/session';

import { Benefits, BlockShowcase, Comparison, HeroArtwork } from './ProFeatures';
import styles from './landing.module.css';

export const dynamic = 'force-dynamic';

const title = 'Procom PRO｜プロフィールのブロック配置数が無制限に';
const description = 'Procom PROなら、ブロックの配置数は無制限。PRO限定ブロックの表示例、無料プランとの違い、月額料金と解約・返金の条件をご確認いただけます。';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/pro' },
  openGraph: { title, description, url: '/pro', siteName: 'Procom', locale: 'ja_JP', images: ['/og-image.jpg'] },
  twitter: { card: 'summary_large_image', title, description, images: ['/og-image.jpg'], site: '@Procom_next' },
  robots: { index: true, follow: true },
};

function OfferCopy({ offer }: { offer: PublicProOffer }) {
  if (offer.currentAmount == null || offer.standardAmount == null) {
    return <p className={styles.note}>料金を確認できないため、購入を停止しています。</p>;
  }
  return (
    <>
      <p className={styles.priceLabel}>{offer.phase === 'intro' ? `初回加入・先着${offer.introLimit}人の初期価格` : '通常価格'}</p>
      <p className={styles.price}>{formatYenMonthly(offer.currentAmount)}</p>
      {offer.phase === 'intro' && <p className={styles.standardPrice}>通常価格 {formatYenMonthly(offer.standardAmount)}</p>}
      {offer.closed ? <p className={styles.note}>購入の受付はまだ始まっていません。</p> : null}
    </>
  );
}

function PurchaseAction({
  viewer,
  blocked,
  offer,
  contract,
}: {
  viewer: 'guest' | 'fan' | 'creator';
  blocked: boolean;
  offer: PublicProOffer;
  contract: ProContractLoad | null;
}) {
  if (viewer === 'guest') {
    return (
      <Link href="/login" className={styles.button}>
        ログインして確認
      </Link>
    );
  }
  if (viewer === 'fan') {
    return (
      <>
        <p className={styles.note}>PROはクリエイター向けです。ファンのままでは購入できません。</p>
        <Link href="/profile/setup" className={styles.button}>
          クリエイター登録へ
        </Link>
      </>
    );
  }
  if (blocked) {
    return <p className={styles.note}>このアカウントでは購入できません。</p>;
  }
  if (!contract || !contract.ok) {
    return <p className={styles.note}>契約状態を確認できないため、購入を停止しています。</p>;
  }
  if (contract.contract.state === 'current') {
    return (
      <>
        <p className={styles.note}>すでにPROの契約があります。</p>
        <Link href="/account" className={styles.buttonSecondary}>
          アカウント設定で契約を見る
        </Link>
      </>
    );
  }
  if (contract.contract.state === 'pending') {
    return (
      <>
        <p className={styles.note}>手続き中の契約があります。完了画面で反映を確認できます。</p>
        <Link href="/pro/complete" className={styles.buttonSecondary}>
          反映を確認する
        </Link>
      </>
    );
  }
  if (!offer.canPurchase) {
    return null;
  }
  return <ProPurchaseButton className={styles.button} noteClassName={styles.alert} label="PROに登録" />;
}

export default async function ProPage() {
  let uid: string | null = null;
  let viewer: 'guest' | 'fan' | 'creator' = 'guest';
  let blocked = false;
  let contract: ProContractLoad | null = null;
  let authNote: string | null = null;

  try {
    uid = await getLoggedInUid();
    if (uid) {
      const snap = await db.collection('users').doc(uid).get();
      const data = snap.data();
      blocked = readUserSuspended(data) || data?.deletionPending === true;
      viewer = readAccountKind(data?.accountKind) === FAN_ACCOUNT_KIND ? 'fan' : 'creator';
      contract = viewer === 'fan' ? null : await loadProContract(uid);
    }
  } catch (err: unknown) {
    if (!isAuthUnavailable(err)) throw err;
    authNote = AUTH_UNAVAILABLE_MESSAGE;
  }

  const offer = await loadProOffer(uid);

  const hasContract = contract?.ok && contract.contract.state !== 'none';
  const heroAction = hasContract ? '契約状況を確認する'
    : offer.canPurchase && !authNote && !blocked && contract?.ok ? '料金を確認してPROに加入'
    : '料金・加入方法を見る';

  return (
    <>
      <UserPageNavHeader />
      <main className={styles.page}>
        <section className={styles.hero}>
          <div className={styles.heroInner}>
            <div className={styles.copy}>
              <p className={styles.brand}>
                <svg aria-hidden="true" viewBox="0 0 32 26" width="30" height="25" fill="currentColor">
                  <path d="m2 6 8 5 6-10 6 10 8-5-3 14H5zm3 16h22v3H5z" />
                </svg>
                Procom PRO
              </p>
              <h1>もっと自由に。<br />もっと、<span>あなたらしく。</span></h1>
              <p className={styles.lead}>
                ブロックの配置数は無制限。<br />
                作品も告知も、ひとつのプロフィールに。
              </p>
              <a href="#pricing" className={styles.cta}>
                {heroAction}
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 4v16m-7-7 7 7 7-7" />
                </svg>
              </a>
            </div>
            <HeroArtwork />
          </div>
        </section>
        <div className={styles.content}>
          <Benefits />
          <BlockShowcase />
          <Comparison />

          <section id="pricing" tabIndex={-1} className={styles.pricing}>
            <h2>PROの料金・お申し込み</h2>
            {offer.canPurchase ? <OfferCopy offer={offer} /> : <p className={styles.priceLabel}>準備中</p>}
            <p className={styles.note}>申し込み時に、適用される月額（税込）が決済されます。その後は毎月、自動で更新されます。</p>
            {authNote ? (
              <p className={styles.note}>{authNote}</p>
            ) : offer.canPurchase || hasContract ? (
              <PurchaseAction viewer={viewer} blocked={blocked} offer={offer} contract={contract} />
            ) : null}
            <p className={styles.note}>決済後、契約の反映に時間がかかる場合があります。完了画面で確認し、反映されない場合は再購入せず info@procom.jp にご連絡ください。</p>
          </section>

          <div className={styles.terms}>
            <details>
              <summary>初期価格・自動更新・解約・返金について</summary>
              <ul className={styles.list}>
                <li>初期価格は初回加入の先着{offer.introLimit}人限定で、契約を継続する間はその料金を維持します。成立した契約が終了した後の再加入は通常価格です。適用額はStripeの決済画面でご確認ください。</li>
                <li>料金は月額（税込）で、申し込み時に決済されます。その後は毎月、自動で更新されます。適用される月額以外に、申し込みで負担する料金はありません。</li>
                <li>解約は、アカウント設定で「PRO契約管理」を開き、「契約を管理する」から期間末に予約できます。アカウントは残り、契約期間が終わるまでPROを利用できます。</li>
                <li>利用者都合の解約では日割り返金を行いません。誤請求、二重請求、重大なサービス障害は状況に応じて返金等で対応し、法令上必要な返金は法令に従います。</li>
                <li>退会はアカウントの削除です。退会が完了すると継続請求が停止し、契約・請求記録は法令上必要な期間保存します。</li>
              </ul>
            </details>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
