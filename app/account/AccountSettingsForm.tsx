'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { EmailAuthProvider, getAuth, reauthenticateWithCredential, updatePassword, verifyBeforeUpdateEmail } from 'firebase/auth';
import { firebaseApp } from '@/lib/firebaseClient';
import cardStyles from '@/mypage/mypage.module.css';
import styles from './account.module.css';

async function accountUpdate(body: Record<string, string>) {
  const response = await fetch('/account/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.ok) return null;
  const result = await response.json().catch(() => null);
  return typeof result?.error === 'string' ? result.error : 'アカウント情報を確認できませんでした。';
}

export default function AccountSettingsForm() {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [emailConfirmationPending, setEmailConfirmationPending] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setMessage('');
    const name = newUsername.trim();
    const email = newEmail.trim().toLowerCase();
    if ([name, email, newPassword].filter(Boolean).length !== 1) {
      setMessage('表示名、メールアドレス、パスワードのうち、変更する項目を1つ入力してください。');
      return;
    }

    setSaving(true);
    let passwordUpdated = false;
    try {
      if (name) {
        const error = await accountUpdate({ action: 'displayName', newUsername: name });
        setMessage(error ?? '表示名を更新しました。');
        if (!error) {
          setNewUsername('');
          router.refresh();
        }
        return;
      }

      const auth = getAuth(firebaseApp);
      await auth.authStateReady();
      const user = auth.currentUser;
      if (!user?.email || !currentPassword) {
        setMessage(user?.email ? '現在のパスワードを入力してください。' : '再ログインしてから、もう一度お試しください。');
        return;
      }
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      const idToken = await user.getIdToken();
      const error = await accountUpdate({ action: 'authorizeCredentials', idToken, ...(email ? { newEmail: email } : {}) });
      if (error) {
        setMessage(error);
        return;
      }
      if (email) {
        await verifyBeforeUpdateEmail(user, email);
        setNewEmail('');
        setEmailConfirmationPending(true);
        return;
      }

      await updatePassword(user, newPassword);
      passwordUpdated = true;
      setNewPassword('');
      const syncError = await accountUpdate({ action: 'sync' });
      setMessage(syncError
        ? 'パスワードは変更済みですが、アカウント情報を同期できませんでした。新しいパスワードで再ログインしてください。'
        : 'パスワードを更新しました。');
    } catch (err: unknown) {
      const code = (err as { code?: string }).code;
      if (passwordUpdated) {
        setMessage('パスワードは変更済みですが、アカウント情報を同期できませんでした。新しいパスワードで再ログインしてください。');
      } else if (code === 'auth/email-already-in-use') {
        setMessage('このメールアドレスは既に使用されています。');
      } else if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements') {
        setMessage('新しいパスワードが要件を満たしていません。');
      } else if (code === 'auth/wrong-password' || code === 'auth/invalid-credential' || code === 'auth/user-mismatch') {
        setMessage('現在のパスワードで本人確認できませんでした。');
      } else {
        setMessage('変更を確認できませんでした。時間をおいて、もう一度お試しください。');
      }
    } finally {
      setCurrentPassword('');
      setSaving(false);
    }
  };

  const handleWithdraw = async () => {
    if (withdrawing) return;
    const confirmed = confirm('本当にアカウントを削除しますか？この操作は元に戻せません。PROの継続請求は停止します。契約と請求の記録は残ります。');
    if (!confirmed) return;

    setWithdrawing(true);
    try {
      const res = await fetch('/api/account/delete', { method: 'DELETE' });
      if (res.ok) {
        await fetch('/api/logout').catch(() => undefined);
        alert('退会処理が完了しました。ご利用ありがとうございました。');
        router.push('/deleted');
        return;
      } else {
        const msg = await res.text();
        alert('退会に失敗しました：' + msg);
      }
    } catch (err) {
      alert('退会処理中にエラーが発生しました。');
      console.error(err);
    }
    setWithdrawing(false);
  };

  return (
    <>
      <details className={`${cardStyles.card} ${styles.disclosure}`}>
        <summary className={styles.summary}>登録情報の変更</summary>
        <form onSubmit={handleSubmit} className={`${styles.content} ${styles.form}`}>
          {message && <p role="status" className={styles.notice}>{message}</p>}
          {emailConfirmationPending && (
            <div role="status" className={styles.notice}>
              <strong>メールアドレスの確認待ち</strong>
              <ol>
                <li>新しいアドレスに届いた確認リンクを開いてください。</li>
                <li>確認後、ログアウトして新しいアドレスでログインしてください。</li>
              </ol>
            </div>
          )}
          <label htmlFor="newUsername">新しいユーザー名</label>
          <input
            type="text"
            id="newUsername"
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            placeholder="変更しない場合は空欄"
          />

          <label htmlFor="newEmail">新しいメールアドレス</label>
          <input
            type="email"
            id="newEmail"
            autoComplete="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="変更しない場合は空欄"
          />

          <label htmlFor="newPassword">新しいパスワード</label>
          <div className={styles.passwordField}>
            <input
              type={showPassword ? 'text' : 'password'}
              id="newPassword"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="変更しない場合は空欄"
            />
            <button
              type="button"
              className={styles.passwordToggle}
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? '新しいパスワードを隠す' : '新しいパスワードを表示する'}
            >
              <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true" />
            </button>
          </div>

          <label htmlFor="currentPassword">現在のパスワード（メール・パスワード変更時）</label>
          <input
            type="password"
            id="currentPassword"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <button type="submit" className={cardStyles.proButton} disabled={saving}>{saving ? '処理中…' : '保存する'}</button>
        </form>
      </details>

      <details className={`${cardStyles.card} ${styles.disclosure}`}>
        <summary className={styles.summary}>規約・プライバシー・特商法</summary>
        <div className={`${styles.content} ${cardStyles.links}`}>
          <Link href="/terms">利用規約</Link>
          <Link href="/privacy">プライバシーポリシー</Link>
          <Link href="/tokusho">特定商取引法に基づく表記</Link>
        </div>
      </details>

      <details className={`${cardStyles.card} ${styles.disclosure} ${styles.danger}`}>
        <summary className={styles.summary}>アカウント退会</summary>
        <div className={styles.content}>
          <p>この操作は元に戻せません。本当に退会される場合のみ実行してください。</p>
          <p>
            PROを契約中の場合、退会すると継続請求は停止します。アカウントを残して期間末に解約する場合は、「PRO契約管理」を開いてください。退会後も、契約と請求の記録は残ります。
          </p>
          <button
            type="button"
            className={`${cardStyles.proButton} ${styles.dangerButton}`}
            onClick={handleWithdraw}
            disabled={withdrawing}
          >
            {withdrawing ? '退会処理中...' : '退会する'}
          </button>
        </div>
      </details>
    </>
  );
}
