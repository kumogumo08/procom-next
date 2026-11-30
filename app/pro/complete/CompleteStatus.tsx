'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { formatTokyoDate } from '@/lib/mypageActivity';
import { formatYenMonthly, readContractView, type ProContractLoad, type ProContractView } from '@/lib/proOffer';

import styles from '../pro.module.css';

async function loadContract(): Promise<ProContractLoad> {
  try {
    const res = await fetch('/api/pro/membership', { cache: 'no-store' });
    const body: unknown = await res.json().catch(() => null);
    const contract = readContractView(body);
    if (!res.ok || !contract) return { ok: false };
    return { ok: true, contract };
  } catch {
    return { ok: false };
  }
}

function ContractLine({ contract }: { contract: ProContractView }) {
  if (contract.state !== 'current') return null;
  return (
    <>
      {contract.cancelAtPeriodEnd ? <p className={styles.note}>解約予約中</p> : null}
      {contract.amount != null ? <p className={styles.price}>{formatYenMonthly(contract.amount)}</p> : <p className={styles.note}>料金を確認できません。</p>}
      {contract.periodEnd != null ? (
        <p className={styles.note}>
          {contract.cancelAtPeriodEnd ? '契約終了予定日' : '次回更新日'} {formatTokyoDate(new Date(contract.periodEnd * 1000))}
        </p>
      ) : null}
      {contract.cancelAtPeriodEnd ? <p className={styles.note}>解約を予約しています。この期間が終わるまで利用できます。</p> : null}
      {contract.attention === 'payment' ? <p className={styles.note}>お支払いを確認しています。</p> : null}
    </>
  );
}

export default function CompleteStatus({ initial }: { initial: ProContractLoad }) {
  const [load, setLoad] = useState(initial);
  const [waiting, setWaiting] = useState(initial.ok && initial.contract.state !== 'current');
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      void loadContract().then((next) => {
        if (stopped) return;
        setLoad(next);
        if ((next.ok && next.contract.state === 'current') || tries >= 8) {
          stopped = true;
          window.clearInterval(timer);
          setWaiting(false);
        }
      });
    }, 2000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [waiting]);

  const recheck = () => {
    if (checking) return;
    setChecking(true);
    void loadContract().then((next) => {
      setLoad(next);
      setWaiting(next.ok && next.contract.state !== 'current');
      setChecking(false);
    });
  };

  const current = load.ok && load.contract.state === 'current';

  return (
    <section className={styles.card}>
      <p className={styles.kicker}>Procom PRO</p>
      <h1 className={styles.title}>{current ? '契約を確認しました' : '反映を待っています'}</h1>
      <p className={styles.note}>Stripeの画面から戻っただけでは、PROにはなりません。サーバーの契約状態を確認しています。</p>
      {!load.ok ? <p className={styles.alert}>契約を確認できませんでした。</p> : null}
      {load.ok && load.contract.state === 'pending' ? <p className={styles.note}>手続きは受け付けています。反映まで少し時間がかかることがあります。</p> : null}
      {load.ok && !current && !waiting ? <p className={styles.note}>まだ契約に反映されていません。</p> : null}
      {load.ok ? <ContractLine contract={load.contract} /> : null}
      <button type="button" className={styles.buttonSecondary} disabled={checking || waiting} onClick={recheck}>
        {checking ? '確認しています' : 'もう一度確認'}
      </button>
      <p className={styles.links}>
        <Link href="/account">アカウント設定で契約を見る</Link>
      </p>
    </section>
  );
}
