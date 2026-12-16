import { Suspense } from 'react';
import UserPageNavHeader from '@/components/UserPageNavHeader';
import Footer from '@/components/Footer';
import ProMembershipCard from '@/mypage/ProMembershipCard';
import { mypageView } from '@/lib/accountKind';
import { db } from '@/lib/firebase-admin';
import { loadProContract, loadProOffer } from '@/lib/proOfferServer';
import { getLoggedInUid } from '@/lib/session';

import AccountSettingsForm from './AccountSettingsForm';
import styles from '@/mypage/mypage.module.css';

async function AccountMembership() {
  try {
    const uid = await getLoggedInUid();
    if (!uid) return null;

    const snap = await db.collection('users').doc(uid).get();
    if (!snap.exists || snap.get('deletionPending') === true) return null;

    const view = mypageView(snap.get('accountKind'), snap.get('profile'), snap.get('fanName'));
    const [offer, contract] = await Promise.all([loadProOffer(uid), loadProContract(uid)]);
    return <ProMembershipCard viewer={view.role} offer={offer} contract={contract} />;
  } catch {
    return (
      <ProMembershipCard viewer="creator" offer={null} contract={{ ok: false }} />
    );
  }
}

export default function AccountSettingsPage() {
  return (
    <>
      <UserPageNavHeader />
      <main className={styles.page}>
        <h1 className={styles.sectionTitle}>アカウント設定</h1>
        <Suspense fallback={<p role="status" className={styles.card}>PROの契約情報を確認しています。</p>}>
          <AccountMembership />
        </Suspense>
        <AccountSettingsForm />
      </main>
      <Footer analytics={false} />
    </>
  );
}
