'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  EmailAuthProvider, getAuth, GoogleAuthProvider, linkWithCredential, onAuthStateChanged,
  reauthenticateWithCredential, unlink, updatePassword, verifyBeforeUpdateEmail, type User,
} from 'firebase/auth';
import { firebaseApp } from '@/lib/firebaseClient';
import { canUnlinkProvider } from '@/lib/authProviders';
import GoogleButton from '@/components/GoogleButton';
import cardStyles from '@/mypage/mypage.module.css';
import styles from './account.module.css';
import WithdrawForm from './WithdrawForm';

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
  const [providers, setProviders] = useState<string[] | null>(null);
  const [linkTarget, setLinkTarget] = useState<{ user: User; expires: number } | null>(null);
  const [linkMessage, setLinkMessage] = useState('');
  const hasGoogle = providers?.includes(GoogleAuthProvider.PROVIDER_ID);
  const hasPassword = providers?.includes(EmailAuthProvider.PROVIDER_ID);
  const canUnlinkGoogle = canUnlinkProvider(providers ?? [], GoogleAuthProvider.PROVIDER_ID, EmailAuthProvider.PROVIDER_ID);

  useEffect(() => onAuthStateChanged(getAuth(firebaseApp), user => {
    setProviders(user?.providerData.map(p => p.providerId) ?? []);
    setLinkTarget(null);
    setLinkMessage('');
  }), []);

  async function manageProvider(event: React.FormEvent<HTMLFormElement>, providerId: string, providerName: string, removing: boolean) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const user = getAuth(firebaseApp).currentUser;
    if (!user?.email) return setLinkMessage('再ログインしてください。');
    const provider = user.providerData.find(p => p.providerId === providerId);
    if (removing && (!provider || !canUnlinkProvider(user.providerData.map(p => p.providerId), providerId, EmailAuthProvider.PROVIDER_ID))) {
      return setLinkMessage('連携状態と、解除後に使えるログイン方法を確認してください。');
    }
    if (removing && !confirm(`${providerName}連携を解除しますか？解除後はメールアドレスとパスワードでログインしてください。アカウントや登録データは残ります。`)) {
      form.reset();
      return;
    }
    const password = String(new FormData(form).get('password') ?? '');
    form.reset();
    setSaving(true);
    setLinkMessage('');
    try {
      try {
        await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
      } catch {
        return setLinkMessage('現在のパスワードで本人確認できませんでした。');
      }
      if (getAuth(firebaseApp).currentUser !== user) return setLinkMessage('再ログインしてください。');
      const idToken = await user.getIdToken();
      if (removing && provider) {
        const error = await accountUpdate({ action: 'authorizeUnlink', idToken, providerId, providerUid: provider.uid });
        if (error) return setLinkMessage(error);
        if (getAuth(firebaseApp).currentUser !== user) return setLinkMessage('再ログインしてください。');
        // SDK の unlink で端末に保存されたログイン方法も同時に更新する。
        const updated = await unlink(user, providerId);
        setProviders(updated.providerData.map(p => p.providerId));
        setLinkMessage(`${providerName}連携を解除しました。メールアドレスとパスワードでログインできます。`);
        return;
      }
      const error = await accountUpdate({ action: 'authorizeCredentials', idToken });
      if (error) return setLinkMessage(error);
      setLinkTarget({ user, expires: Date.now() + 5 * 60_000 });
    } catch {
      setLinkMessage('連携状態を確認できませんでした。ページを再読み込みしてください。');
    } finally {
      setSaving(false);
    }
  }

  async function linkGoogle(credential: string) {
    if (!linkTarget || saving) return;
    setLinkTarget(null);
    if (getAuth(firebaseApp).currentUser !== linkTarget.user || Date.now() >= linkTarget.expires) {
      return setLinkMessage('もう一度本人確認してください。');
    }
    setSaving(true);
    try {
      const { user } = await linkWithCredential(linkTarget.user, GoogleAuthProvider.credential(credential));
      setProviders(user.providerData.map(p => p.providerId));
      setLinkMessage('Googleアカウントを連携しました。従来のパスワードも使用できます。');
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
        setLinkMessage('別のアカウントで使用中のため連携できません。');
      } else if (code === 'auth/provider-already-linked') {
        setLinkMessage('すでにGoogleアカウントを連携しています。');
      } else {
        setLinkMessage('連携を完了できませんでした。もう一度本人確認してください。');
      }
    } finally {
      setSaving(false);
    }
  }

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
      const confirmed = await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, newPassword));
      const session = await fetch('/api/session/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: await confirmed.user.getIdToken() }),
      });
      if (!session.ok) throw new Error('session-login-failed');
      setMessage('パスワードを更新しました。');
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

          {(!hasGoogle || hasPassword) && (
            <>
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
            </>
          )}
          <button type="submit" className={cardStyles.proButton} disabled={saving}>{saving ? '処理中…' : '保存する'}</button>
        </form>
      </details>

      {(hasGoogle || (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && hasPassword)) && (
        <details className={`${cardStyles.card} ${styles.disclosure}`} onToggle={e => {
          if (!e.currentTarget.open) setLinkTarget(null);
        }}>
          <summary className={styles.summary}>
            Googleアカウント連携
            <span className={`ml-2 text-sm ${hasGoogle ? 'text-emerald-700' : 'text-gray-500'}`}>
              {hasGoogle ? '連携済み' : '未連携'}
            </span>
          </summary>
          <div className={styles.content}>
            {linkMessage && <p role="status" className={styles.notice}>{linkMessage}</p>}
            {hasGoogle && !canUnlinkGoogle ? (
              <p className={styles.notice}>Googleが唯一のログイン方法です。解除するとログインできなくなるため、連携を解除できません。</p>
            ) : linkTarget && !hasGoogle ? (
              <>
                <p className="mb-3">連携するGoogleアカウントを選択してください。</p>
                <GoogleButton mode="link" disabled={saving} onCredential={linkGoogle} />
              </>
            ) : (
              <form onSubmit={event => manageProvider(event, GoogleAuthProvider.PROVIDER_ID, 'Google', !!hasGoogle)} className={styles.form}>
                {hasGoogle && <p>解除後はメールアドレスとパスワードでログインできます。</p>}
                <label htmlFor="linkPassword">{hasGoogle ? '連携解除のための現在のパスワード' : '連携前に現在のパスワードを確認します'}</label>
                <input id="linkPassword" name="password" autoComplete="current-password" type="password" required disabled={saving} />
                <button className={cardStyles.proButton} disabled={saving}>
                  {saving ? '処理中…' : hasGoogle ? 'Google連携を解除する' : '本人確認する'}
                </button>
              </form>
            )}
          </div>
        </details>
      )}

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
          <WithdrawForm
            buttonClassName={`${cardStyles.proButton} ${styles.dangerButton}`}
            buttonLabel="退会する"
            confirmation="本当にアカウントを削除しますか？この操作は元に戻せません。PROの継続請求は停止します。契約と請求の記録は残ります。"
            successMessage="退会処理が完了しました。ご利用ありがとうございました。"
          />
        </div>
      </details>
    </>
  );
}
