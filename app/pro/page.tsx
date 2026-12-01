import type { Metadata } from 'next';
import Link from 'next/link';

import Footer from '@/components/Footer';
import Header from '@/components/Header';
import { ProPurchaseButton } from '@/components/ProBillingActions';
import { FAN_ACCOUNT_KIND, readAccountKind } from '@/lib/accountKind';
import { readUserSuspended } from '@/lib/accountSuspension';
import { AUTH_UNAVAILABLE_MESSAGE, isAuthUnavailable } from '@/lib/activeSession';
import { db } from '@/lib/firebase-admin';
import { formatYenMonthly, type ProContractLoad, type PublicProOffer } from '@/lib/proOffer';
import { loadProContract, loadProOffer } from '@/lib/proOfferServer';
import { getLoggedInUid } from '@/lib/session';

import styles from './pro.module.css';

export const dynamic = 'force-dynamic';

const title = 'Procom PRO';
const description = 'Procom PROの月額料金、初期会員、PHOTO BOARD、解約と返金の条件です。';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/pro' },
  robots: { index: true, follow: true },
};

function OfferCopy({ offer }: { offer: PublicProOffer }) {
  if (offer.introAmount == null || offer.standardAmount == null) {
    return <p className={styles.note}>料金を確認できないため、購入を停止しています。</p>;
  }
  return (
    <>
      <p className={styles.priceLabel}>初期価格</p>
      <p className={styles.price}>{formatYenMonthly(offer.introAmount)}</p>
      <p className={styles.standardPrice}>通常価格 {formatYenMonthly(offer.standardAmount)}</p>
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

  return (
    <>
      <Header />
      <main className={styles.page}>
        <section className={styles.card}>
          <p className={styles.kicker}>Procom PRO</p>
          <h1 className={styles.title}>月額のPRO</h1>
          {offer.canPurchase ? <OfferCopy offer={offer} /> : <p className={styles.note}>準備中</p>}
          <p className={styles.note}>申し込み時に、適用される月額（税込）が決済されます。</p>
          <p className={styles.note}>その後は毎月、自動で更新されます。</p>
          <p className={styles.note}>継続中の契約は、加入したときの料金のままです。</p>
          <p className={styles.note}>解約して期間が終わったあとに入り直すと、その時点の新規料金になります。</p>
          <p className={styles.note}>アカウントを残す解約は、アカウント設定の「契約を管理する」から期間の終わりを予約します。</p>
          <p className={styles.note}>予約後も、その期間が終わるまで利用できます。</p>
          <p className={styles.note}>日割りの返金はありません。法令により認められる権利は妨げません。</p>
          {authNote ? (
            <p className={styles.note}>{authNote}</p>
          ) : offer.canPurchase || (contract?.ok && contract.contract.state !== 'none') ? (
            <PurchaseAction viewer={viewer} blocked={blocked} offer={offer} contract={contract} />
          ) : null}
        </section>

        <section className={styles.card}>
          <h2 className={styles.sectionTitle}>
            PHOTO BOARD
            <span className={styles.badge}>PRO</span>
          </h2>
          <p className={styles.note}>
            PROで最初に提供する機能です。写真を最大10枚、7種類のテーマで並べられます。PROの一般公開までは、購入してもPHOTO BOARDはまだ開放されません。
          </p>
        </section>

        <section className={styles.card}>
          <h2 className={styles.sectionTitle}>開発予定</h2>
          <p className={styles.note}>今後の有料機能は開発予定です。内容も提供時期も未定で、提供を保証しません。</p>
        </section>

        <section className={styles.card}>
          <h2 className={styles.sectionTitle}>更新・解約・返金</h2>
          <ul className={styles.list}>
            <li>初期価格は先着{offer.introLimit}人に適用されます。その後に新規で申し込む料金は通常価格です。申込み時の金額は、このページに表示します。</li>
            <li>料金は月額（税込）で、申し込み時に決済されます。その後は毎月、自動で更新されます。適用される月額以外に、申し込みで負担する料金はありません。</li>
            <li>アカウントを残す解約は、アカウント設定の「契約を管理する」から、期間の終わりに行う予約です。予約したあとも、その期間が終わるまで利用できます。</li>
            <li>日割りの返金はありません。この定めは、法令により認められる権利を妨げるものではありません。</li>
            <li>退会すると、継続中の請求は停止します。退会後も、契約と請求の記録は残ります。</li>
          </ul>
          <p className={styles.links}>
            <Link href="/terms">利用規約</Link>
            <Link href="/privacy">プライバシーポリシー</Link>
            <Link href="/tokusho">特定商取引法に基づく表記</Link>
            <Link href="/withdraw">退会方法</Link>
          </p>
        </section>
      </main>
      <Footer />
    </>
  );
}
