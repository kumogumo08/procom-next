import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import Footer from '@/components/Footer';
import UserPageNavHeader from '@/components/UserPageNavHeader';
import { AUTH_UNAVAILABLE_MESSAGE, isAuthUnavailable } from '@/lib/activeSession';
import { loadProContract } from '@/lib/proOfferServer';
import { getLoggedInUid } from '@/lib/session';

import styles from '../pro.module.css';
import CompleteStatus from './CompleteStatus';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'PROの確認 - Procom',
  robots: { index: false, follow: false },
};

export default async function ProCompletePage() {
  let uid: string | null = null;
  try {
    uid = await getLoggedInUid();
  } catch (err: unknown) {
    if (!isAuthUnavailable(err)) throw err;
    return (
      <>
        <UserPageNavHeader />
        <main className={styles.page}>
          <section className={styles.card}>
            <p className={styles.note}>{AUTH_UNAVAILABLE_MESSAGE}</p>
          </section>
        </main>
        <Footer />
      </>
    );
  }
  if (!uid) redirect('/login');
  const initial = await loadProContract(uid);

  return (
    <>
      <UserPageNavHeader />
      <main className={styles.page}>
        <CompleteStatus initial={initial} />
      </main>
      <Footer />
    </>
  );
}
