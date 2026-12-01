import { Suspense } from 'react';
import Header from '@/components/Header';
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
    return (
      <div className={styles.page}>
        <ProMembershipCard viewer={view.role === 'fan' ? 'fan' : 'creator'} offer={offer} contract={contract} />
      </div>
    );
  } catch {
    return (
      <div className={styles.page}>
        <section className={styles.card} aria-labelledby="mypage-pro">
          <h2 id="mypage-pro" className={styles.sectionTitle}>Procom PRO</h2>
          <p className={styles.note}>契約情報を確認できません。</p>
        </section>
      </div>
    );
  }
}

export default function AccountSettingsPage() {
  return (
    <>
      <Header />
      <main>
        <Suspense fallback={null}>
          <AccountMembership />
        </Suspense>
        <AccountSettingsForm />
      </main>
      <Footer />
    </>
  );
}
