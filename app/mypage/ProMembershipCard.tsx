import Link from 'next/link';

import { ProPortalButton, ProPurchaseButton } from '@/components/ProBillingActions';
import { formatTokyoDate } from '@/lib/mypageActivity';
import { formatYenMonthly, type ProContractLoad, type PublicProOffer } from '@/lib/proOffer';

import styles from './mypage.module.css';

export default function ProMembershipCard({
  viewer,
  offer,
  contract,
}: {
  viewer: 'fan' | 'creator';
  offer: PublicProOffer;
  contract: ProContractLoad;
}) {
  if (!contract.ok) {
    return (
      <section className={styles.card} aria-labelledby="mypage-pro">
        <h2 id="mypage-pro" className={styles.sectionTitle}>
          Procom PRO
        </h2>
        <p className={styles.note}>契約情報を確認できません。</p>
      </section>
    );
  }

  if (contract.contract.state === 'current') {
    const current = contract.contract;
    const when = current.periodEnd != null ? formatTokyoDate(new Date(current.periodEnd * 1000)) : null;
    return (
      <section className={styles.card} aria-labelledby="mypage-pro">
        <h2 id="mypage-pro" className={styles.sectionTitle}>
          Procom PRO
        </h2>
        <p className={styles.note}>{current.cancelAtPeriodEnd ? '解約予約中' : '契約中です。'}</p>
        {current.amount != null ? (
          <p className={styles.count}>{formatYenMonthly(current.amount)}</p>
        ) : (
          <p className={styles.note}>料金を確認できません。</p>
        )}
        {when ? (
          <p className={styles.note}>
            {current.cancelAtPeriodEnd ? '契約終了予定日' : '次回更新日'} {when}
          </p>
        ) : null}
        {current.cancelAtPeriodEnd ? <p className={styles.note}>解約を予約しています。この期間が終わるまで利用できます。</p> : null}
        {current.attention === 'payment' ? <p className={styles.note}>お支払いを確認しています。</p> : null}
        <ProPortalButton className={styles.proButton} noteClassName={styles.note} />
      </section>
    );
  }

  if (viewer === 'fan') {
    return (
      <section className={styles.card} aria-labelledby="mypage-pro">
        <h2 id="mypage-pro" className={styles.sectionTitle}>
          Procom PRO
        </h2>
        <p className={styles.note}>PROはクリエイター向けです。クリエイター登録のあとで加入できます。</p>
        <p className={styles.links}>
          <Link href="/profile/setup">クリエイター登録へ</Link>
          <Link href="/pro">PROの内容を見る</Link>
        </p>
      </section>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="mypage-pro">
      <h2 id="mypage-pro" className={styles.sectionTitle}>
        Procom PRO
      </h2>
      <p className={styles.note}>
        {contract.contract.state === 'pending'
          ? '手続き中の契約があります。反映を確認できます。'
          : offer.currentAmount != null
            ? `PHOTO BOARDなどのPRO機能です。現在の新規料金は${formatYenMonthly(offer.currentAmount)}です。`
            : 'PHOTO BOARDなどのPRO機能です。'}
      </p>
      {contract.contract.state === 'pending' ? (
        <p className={styles.links}>
          <Link href="/pro/complete">反映を確認する</Link>
        </p>
      ) : offer.canPurchase ? (
        <ProPurchaseButton className={styles.proButton} noteClassName={styles.note} label="PROに登録" />
      ) : (
        <p className={styles.links}>
          <Link href="/pro">PROに登録</Link>
        </p>
      )}
    </section>
  );
}
