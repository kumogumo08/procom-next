import Link from 'next/link';

import { ProPortalButton, ProPurchaseButton } from '@/components/ProBillingActions';
import { formatTokyoDate } from '@/lib/mypageActivity';
import { formatYenMonthly, type ProContractLoad, type PublicProOffer } from '@/lib/proOffer';

import styles from './mypage.module.css';
import accountStyles from '@/account/account.module.css';

type Props = {
  viewer: 'fan' | 'creator';
  offer: PublicProOffer | null;
  contract: ProContractLoad;
};

export default function ProMembershipCard(props: Props) {
  const { contract } = props;
  const canManage = contract.ok && contract.contract.state === 'current';
  return (
    <>
      <MembershipOverview {...props} />
      <details className={`${styles.card} ${accountStyles.disclosure}`}>
        <summary className={accountStyles.summary}>PRO契約管理</summary>
        <div className={accountStyles.content}>
          {canManage ? (
            <>
              <p className={styles.note}>支払い方法の変更、請求履歴の確認、期間末での解約予約ができます。</p>
              <ProPortalButton className={styles.proButton} noteClassName={styles.note} />
            </>
          ) : (
            <p className={styles.note}>{contract.ok ? '利用できる契約管理はありません。' : '契約情報を確認できないため、現在は操作できません。'}</p>
          )}
        </div>
      </details>
    </>
  );
}

function MembershipOverview({ viewer, offer, contract }: Props) {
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
        <p className={styles.note}>
          {current.cancelAtPeriodEnd ? '契約終了予定日' : '次回更新日'} {when ?? '確認できません'}
        </p>
        {current.cancelAtPeriodEnd ? <p className={styles.note}>解約を予約しています。この期間が終わるまで利用できます。</p> : null}
        {current.attention === 'payment' ? <p className={styles.note}>お支払いを確認しています。</p> : null}
      </section>
    );
  }

  if (viewer === 'fan' && contract.contract.state === 'none') {
    return (
      <section className={styles.card} aria-labelledby="mypage-pro">
        <h2 id="mypage-pro" className={styles.sectionTitle}>
          Procom PRO
        </h2>
        <p className={styles.count}>無料会員</p>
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
      <p className={styles.count}>{contract.contract.state === 'pending' ? '手続き中' : '無料会員'}</p>
      <p className={styles.note}>
        {contract.contract.state === 'pending'
          ? '手続き中の契約があります。反映を確認できます。'
          : offer?.currentAmount != null
            ? `PHOTO BOARDなどのPRO機能です。現在の新規料金は${formatYenMonthly(offer.currentAmount)}です。`
            : 'PHOTO BOARDなどのPRO機能です。'}
      </p>
      {contract.contract.state === 'pending' ? (
        <p className={styles.links}>
          <Link href="/pro/complete">反映を確認する</Link>
        </p>
      ) : offer?.canPurchase ? (
        <ProPurchaseButton className={styles.proButton} noteClassName={styles.note} label="PROに登録" />
      ) : (
        <p className={styles.links}>
          <Link href="/pro">PROの内容を見る</Link>
        </p>
      )}
    </section>
  );
}
