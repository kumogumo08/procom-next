'use client';

import { useId, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { EmailAuthProvider, getAuth, GoogleAuthProvider, reauthenticateWithCredential, type User } from 'firebase/auth';
import GoogleButton from '@/components/GoogleButton';
import { firebaseApp } from '@/lib/firebaseClient';

export default function WithdrawForm({ buttonClassName, buttonLabel, confirmation, successMessage }: {
  buttonClassName: string;
  buttonLabel: string;
  confirmation: string;
  successMessage?: string;
}) {
  const router = useRouter();
  const passwordId = useId();
  const [reauthUser, setReauthUser] = useState<User | null>(null);
  const hasPassword = reauthUser?.providerData.some(p => p.providerId === EmailAuthProvider.PROVIDER_ID);
  const hasGoogle = reauthUser?.providerData.some(p => p.providerId === GoogleAuthProvider.PROVIDER_ID);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(googleCredential?: string) {
    if (busy || (googleCredential && !hasGoogle) || (!reauthUser && !confirm(confirmation))) return;
    setBusy(true);
    setMessage('');
    try {
      const headers = new Headers();
      if (reauthUser) {
        if (getAuth(firebaseApp).currentUser !== reauthUser) {
          setReauthUser(null);
          setMessage('再ログインしてから、もう一度お試しください。');
          return;
        }
        try {
          const credential = googleCredential
            ? GoogleAuthProvider.credential(googleCredential)
            : EmailAuthProvider.credential(reauthUser.email ?? '', password);
          const { user } = await reauthenticateWithCredential(reauthUser, credential);
          if (googleCredential && !confirm(confirmation)) {
            setReauthUser(null);
            return;
          }
          headers.set('Authorization', `Bearer ${await user.getIdToken()}`);
        } catch {
          setMessage(googleCredential
            ? '本人確認できませんでした。連携中のGoogleアカウントを選択してください。'
            : '現在のパスワードで本人確認できませんでした。');
          return;
        }
      }
      const response = await fetch('/api/account/delete', { method: 'DELETE', headers });
      if (response.ok) {
        await fetch('/api/logout', { method: 'POST' }).catch(() => undefined);
        if (successMessage) alert(successMessage);
        router.push('/deleted');
        return;
      }
      const result = await response.json().catch(() => null);
      if (response.status === 403 && result?.code === 'reauth_required') {
        const auth = getAuth(firebaseApp);
        await auth.authStateReady();
        setReauthUser(auth.currentUser);
        if (!auth.currentUser) return setMessage('再ログインしてから、もう一度お試しください。');
      } else {
        setReauthUser(null);
      }
      setMessage(typeof result?.message === 'string' ? result.message : '退会に失敗しました。時間をおいて再度お試しください。');
    } catch {
      setMessage('退会処理中にエラーが発生しました。');
    } finally {
      setPassword('');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!reauthUser || hasPassword) void submit();
    }} className="flex flex-col items-start gap-3">
      {message && <p role="status">{message}</p>}
      {hasGoogle && (
        <div className="w-full">
          <p className="mb-3">Googleで本人確認後、退会の最終確認を行います。</p>
          <GoogleButton mode="withdraw" disabled={busy} onCredential={submit} />
        </div>
      )}
      {hasPassword && (
        <>
          <label htmlFor={passwordId}>現在のパスワード</label>
          <input
            id={passwordId}
            type="password"
            autoComplete="current-password"
            required
            disabled={busy}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="w-full rounded border px-3 py-2"
          />
        </>
      )}
      {(!reauthUser || hasPassword) && (
        <button type="submit" className={buttonClassName} disabled={busy}>
          {busy ? '退会処理中…' : reauthUser ? '本人確認して退会する' : buttonLabel}
        </button>
      )}
      {reauthUser && (
        <button type="button" disabled={busy} className="underline" onClick={() => {
          setPassword('');
          setMessage('');
          setReauthUser(null);
        }}>
          キャンセル
        </button>
      )}
    </form>
  );
}
