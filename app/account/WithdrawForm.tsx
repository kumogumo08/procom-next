'use client';

import { useId, useRef, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { EmailAuthProvider, getAuth, GoogleAuthProvider, OAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, type User } from 'firebase/auth';
import { appleProvider } from '@/lib/appleAuth';
import AppleButton from '@/components/AppleButton';
import GoogleButton from '@/components/GoogleButton';
import AuthLoadingOverlay from '@/components/AuthLoadingOverlay';
import { firebaseApp } from '@/lib/firebaseClient';

export default function WithdrawForm({ buttonClassName, buttonLabel, confirmation, successMessage }: {
  buttonClassName: string;
  buttonLabel: string;
  confirmation: string;
  successMessage?: string;
}) {
  const router = useRouter();
  const passwordId = useId();
  const appleDialog = useRef<HTMLDialogElement>(null);
  const [reauthUser, setReauthUser] = useState<User | null>(null);
  const hasApple = reauthUser?.providerData.some(p => p.providerId === 'apple.com');
  const hasPassword = !hasApple && reauthUser?.providerData.some(p => p.providerId === EmailAuthProvider.PROVIDER_ID);
  const hasGoogle = !hasApple && reauthUser?.providerData.some(p => p.providerId === GoogleAuthProvider.PROVIDER_ID);
  const [password, setPassword] = useState('');
  const submitting = useRef(false);
  const retryAfterAuth = useRef(false);
  const [phase, setPhase] = useState<'idle' | 'checking' | 'deleting'>('idle');
  const [navigating, startNavigation] = useTransition();
  const busy = phase !== 'idle' || navigating;
  const showProgress = phase === 'deleting' || navigating;
  const [message, setMessage] = useState('');
  const [appleError, setAppleError] = useState('');

  // 別ウィンドウから戻る直後の window.confirm は、表示されず false になることがある。
  async function confirmAppleWithdrawal() {
    const dialog = appleDialog.current;
    if (!dialog?.isConnected) return false;
    dialog.returnValue = '';
    dialog.showModal();
    await new Promise<void>(resolve => {
      dialog.addEventListener('close', () => resolve(), { once: true });
    });
    return dialog.returnValue === 'withdraw' && dialog.isConnected;
  }

  async function submit(googleCredential?: string) {
    if (submitting.current || busy || (googleCredential && !hasGoogle) || (!reauthUser && !confirm(confirmation))) return;
    submitting.current = true;
    // 再認証済みの退会を再試行すると、最初のリクエストで削除が再開する場合がある。
    setPhase(!reauthUser && retryAfterAuth.current ? 'deleting' : 'checking');
    setMessage('');
    setAppleError('');
    try {
      const headers = new Headers();
      let body: string | undefined;
      if (reauthUser) {
        if (getAuth(firebaseApp).currentUser !== reauthUser) {
          setReauthUser(null);
          setMessage('再ログインしてから、もう一度お試しください。');
          return;
        }
        try {
          const result = hasApple
            ? await reauthenticateWithPopup(reauthUser, appleProvider())
            : await reauthenticateWithCredential(reauthUser, googleCredential
              ? GoogleAuthProvider.credential(googleCredential)
              : EmailAuthProvider.credential(reauthUser.email ?? '', password));
          if (hasApple) {
            const appleAccessToken = OAuthProvider.credentialFromResult(result)?.accessToken;
            if (!appleAccessToken) return setMessage('Appleの本人確認をやり直してください。');
            if (!await confirmAppleWithdrawal()) {
              setReauthUser(null);
              setMessage('退会をキャンセルしました。');
              return;
            }
            if (getAuth(firebaseApp).currentUser !== reauthUser) {
              setReauthUser(null);
              setMessage('再ログインしてから、もう一度お試しください。');
              return;
            }
            headers.set('Content-Type', 'application/json');
            body = JSON.stringify({ appleAccessToken });
          } else if (googleCredential && !confirm(confirmation)) {
            setReauthUser(null);
            return;
          }
          setPhase('deleting');
          headers.set('Authorization', `Bearer ${await result.user.getIdToken()}`);
        } catch {
          if (hasApple) return setMessage('本人確認できませんでした。連携中のAppleアカウントを選択してください。');
          setMessage(googleCredential
            ? '本人確認できませんでした。連携中のGoogleアカウントを選択してください。'
            : '現在のパスワードで本人確認できませんでした。');
          return;
        }
      }
      if (reauthUser) retryAfterAuth.current = true;
      const response = await fetch('/api/account/delete', { method: 'DELETE', headers, body });
      if (response.ok) {
        if (!reauthUser) setPhase('deleting');
        await fetch('/api/logout', { method: 'POST' }).catch(() => undefined);
        if (successMessage) alert(successMessage);
        startNavigation(() => router.push('/deleted'));
        return;
      }
      const result = await response.json().catch(() => null);
      if (hasApple && response.status === 503 && result?.code === 'apple_revocation_failed') {
        // 退会記録の作成前に止まった場合だけ、新しいApple再認証からやり直す。
        retryAfterAuth.current = false;
        setAppleError(result.message);
        return;
      }
      if (response.status === 403 && result?.code === 'reauth_required') {
        retryAfterAuth.current = false;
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
      submitting.current = false;
      setPhase('idle');
    }
  }

  return (
    <form onSubmit={(event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!reauthUser || hasPassword) void submit();
    }} aria-busy={busy} inert={showProgress} className="flex flex-col items-start gap-3">
      {showProgress && (
        <AuthLoadingOverlay>
          <p className="text-base font-bold">退会処理を行っています</p>
          <div className="space-y-2 text-balance">
            <p>処理が完了するまで、そのままお待ちください。</p>
            <p className="text-gray-600">画面を閉じたり、再読み込みしたりしないでください。</p>
          </div>
        </AuthLoadingOverlay>
      )}
      {message && <p role="status">{message}</p>}
      {hasApple && (
        <div className="w-full">
          {appleError && (
            <p role="alert" className="mb-3 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-900">{appleError}</p>
          )}
          <p className="mb-3">Appleで本人確認後、退会の最終確認を行い、Appleの認証を失効します。</p>
          <AppleButton mode="withdraw" disabled={busy} onClick={() => submit()} />
          <dialog ref={appleDialog} aria-labelledby={`${passwordId}-confirm`}
            className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-white p-6 text-gray-900 shadow-xl backdrop:bg-slate-950/40">
            <h2 id={`${passwordId}-confirm`} className="text-lg font-bold">退会の最終確認</h2>
            <p className="my-4 text-sm leading-6">{confirmation}</p>
            <div className="flex flex-col gap-3">
              <button type="button" className="min-h-11 rounded border" onClick={() => appleDialog.current?.close()}>
                キャンセル
              </button>
              <button type="button" className="min-h-11 rounded bg-red-700 font-bold text-white"
                onClick={() => appleDialog.current?.close('withdraw')}>
                退会を確定する
              </button>
            </div>
          </dialog>
        </div>
      )}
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
          setAppleError('');
          setReauthUser(null);
        }}>
          キャンセル
        </button>
      )}
    </form>
  );
}
