'use client';

import { useId, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { EmailAuthProvider, getAuth, reauthenticateWithCredential, type User } from 'firebase/auth';
import { firebaseApp } from '@/lib/firebaseClient';

async function reauthenticate(user: User, password: string): Promise<string> {
  if (!user.email || !user.providerData.some(({ providerId }) => providerId === EmailAuthProvider.PROVIDER_ID)) {
    throw new Error('このログイン方法での退会時の本人確認には対応していません。');
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, password);
    const result = await reauthenticateWithCredential(user, credential);
    return await result.user.getIdToken(true);
  } catch {
    throw new Error('現在のパスワードで本人確認できませんでした。');
  }
}

export default function WithdrawForm({ buttonClassName, buttonLabel, confirmation, successMessage }: {
  buttonClassName: string;
  buttonLabel: string;
  confirmation: string;
  successMessage?: string;
}) {
  const router = useRouter();
  const passwordId = useId();
  const [requiresPassword, setRequiresPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (!requiresPassword && !confirm(confirmation))) return;
    setBusy(true);
    setMessage('');
    try {
      const headers = new Headers();
      if (requiresPassword) {
        const auth = getAuth(firebaseApp);
        await auth.authStateReady();
        if (!auth.currentUser) {
          setMessage('再ログインしてから、もう一度お試しください。');
          return;
        }
        try {
          headers.set('Authorization', `Bearer ${await reauthenticate(auth.currentUser, password)}`);
        } catch (err) {
          setMessage(err instanceof Error ? err.message : '本人確認に失敗しました。');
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
      setRequiresPassword(response.status === 403 && result?.code === 'reauth_required');
      setMessage(typeof result?.message === 'string' ? result.message : '退会に失敗しました。時間をおいて再度お試しください。');
    } catch {
      setMessage('退会処理中にエラーが発生しました。');
    } finally {
      setPassword('');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col items-start gap-3">
      {message && <p role="status">{message}</p>}
      {requiresPassword && (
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
      <button type="submit" className={buttonClassName} disabled={busy}>
        {busy ? '退会処理中…' : requiresPassword ? '本人確認して退会する' : buttonLabel}
      </button>
      {requiresPassword && (
        <button type="button" disabled={busy} className="underline" onClick={() => {
          setPassword('');
          setMessage('');
          setRequiresPassword(false);
        }}>
          キャンセル
        </button>
      )}
    </form>
  );
}
