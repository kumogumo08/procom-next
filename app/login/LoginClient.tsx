'use client';

import { useState, useEffect, useRef, useTransition, FormEvent } from 'react';
import Script from 'next/script';
import RegistrationChallenge from './RegistrationChallenge';
import AppleButton from '@/components/AppleButton';
import { appleProvider, prepareAppleChallenge, requestAppleCredential, type AppleChallenge } from '@/lib/appleAuth';
import Head from 'next/head';
import AuthPageShell from '@/components/AuthPageShell';
import AuthLoadingOverlay from '@/components/AuthLoadingOverlay';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link'
import { FirebaseError } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithCredential, signInWithEmailAndPassword, type User } from 'firebase/auth';
import type { ConsentTerms } from '@/lib/terms';
import GoogleButton from '@/components/GoogleButton';
import { firebaseApp } from '@/lib/firebaseClient';
import { readFanName, type AccountKind } from '@/lib/accountKind';
import { safeLoginRedirect } from '@/lib/onboarding';

/** ユーザー向け（Firebase の code / 英語メッセージは出さない） */
const LOGIN_FAIL_TITLE = 'ログインに失敗しました';
const LOGIN_FAIL_CREDENTIAL_DETAIL = 'メールアドレスまたはパスワードをご確認ください';
const LOGIN_FAIL_GENERIC_DETAIL = 'しばらく時間をおいて再度お試しください';
type SocialInput = { googleCredential: string } | Awaited<ReturnType<typeof requestAppleCredential>>;
const appleEnabled = !!process.env.NEXT_PUBLIC_APPLE_CLIENT_ID;
const PROGRESS = {
  applePopup: 'Appleの認証画面で操作を続けてください。',
  apple: 'Appleアカウントを確認しています。',
  google: 'Googleアカウントを確認しています。',
  register: 'アカウントを作成しています。処理が完了するまで、そのままお待ちください。',
  login: 'ログインしています。処理が完了するまで、そのままお待ちください。',
};

/** メール／パスワード誤り等に寄せる（レート制限・内部エラーは含めない） */
function isFirebaseAuthCredentialError(code: string): boolean {
  return (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-email' ||
    code === 'auth/invalid-login-credentials'
  );
}

type LoginPageProps = {
  /** /register などから開いたときの初期表示（未指定時はログイン） */
  initialMode?: 'login' | 'register';
  terms: ConsentTerms | null;
};

export default function LoginPage({ initialMode, terms }: LoginPageProps) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [acceptedVersion, setAcceptedVersion] = useState<string | null>(null);
  const accepted = !terms || acceptedVersion === terms.version;
  const consent = terms ? { accepted, version: terms.version } : undefined;
  const [mode, setMode] = useState<'login' | 'register'>(initialMode ?? 'login');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const submitting = useRef(false);
  const [requestPending, setRequestPending] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const [progress, setProgress] = useState<keyof typeof PROGRESS>('login');
  const isLoading = requestPending || navigating;
  const [loginError, setLoginError] = useState<{ title: string; detail: string } | null>(null);
  const [accountKind, setAccountKind] = useState<AccountKind | null>(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [attempt, setAttempt] = useState(0);
  function resetChallenge() {
    setTurnstileToken('');
    setAttempt(value => value + 1);
  }
  const [social, setSocial] = useState<{ input: SocialInput; email: string } | null>(null);
  const [appleChallenge, setAppleChallenge] = useState<AppleChallenge | 'loading' | 'failed'>('loading');
  const applePopup = useRef<AbortController | null>(null);
  const usernameInput = useRef<HTMLInputElement>(null);

  const router = useRouter();
  const searchParams = useSearchParams();

  function prepareApple() {
    prepareAppleChallenge().then(setAppleChallenge, () => setAppleChallenge('failed'));
  }

  useEffect(() => () => applePopup.current?.abort(), []);

  useEffect(() => {
    const modeParam = searchParams?.get?.('mode');
    if (modeParam === 'register') {
      setMode('register');
    }
  }, [searchParams]);

  function beginRequest(action: keyof typeof PROGRESS) {
    // 同一フレーム内での連打や認証コールバックの重複も防ぐ。
    if (submitting.current || isLoading) return false;
    submitting.current = true;
    setProgress(action);
    setRequestPending(true);
    setLoginError(null);
    return true;
  }

  function endRequest() {
    submitting.current = false;
    setRequestPending(false);
  }

  const toggleMode = () => {
    if (isLoading) return;
    setTurnstileToken('');
    setSocial(null);
    setLoginError(null);
    setAcceptedVersion(null);
    setMode(mode === 'login' ? 'register' : 'login');
  };

  const validatePassword = (password: string): string | null => {
    if (password.length < 8 || password.length > 32) return 'パスワードは8〜32文字である必要があります';
    if (!/[A-Z]/.test(password)) return '大文字を含めてください';
    if (!/[a-z]/.test(password)) return '小文字を含めてください';
    if (!/[0-9]/.test(password)) return '数字を含めてください';
    if (/[^A-Za-z0-9]/.test(password)) return '記号は使えません';
    return null;
  };

  async function startSession(user: User, apple = false) {
    const res = await fetch('/api/session/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: await user.getIdToken() }),
      signal: apple ? AbortSignal.timeout(30_000) : undefined,
    });
    if (!res.ok) throw new Error('session-login-failed');
    const result = await res.json();
    if (result.uid !== user.uid) throw new Error('session-user-mismatch');
    // push 自体は同期的に戻るため、遷移中も処理中表示を維持する。
    startNavigation(() => router.push(safeLoginRedirect(user.uid, result.redirectTo)));
  }

  async function handleSocial(source: SocialInput | 'apple', registration?: { username: string; accountKind: AccountKind }) {
    const apple = source === 'apple' || 'appleCredential' in source;
    const name = apple ? 'Apple' : 'Google';
    if (!beginRequest(registration ? 'register' : apple ? 'applePopup' : 'google')) return;
    let signedIn = false;
    try {
      let input: SocialInput;
      if (source === 'apple') {
        if (typeof appleChallenge === 'string') return;
        setAppleChallenge('loading');
        applePopup.current = new AbortController();
        try {
          input = await requestAppleCredential(appleChallenge, applePopup.current.signal);
        } finally {
          applePopup.current = null;
          prepareApple();
        }
        setProgress('apple');
      } else {
        input = source;
      }
      const credential = 'appleCredential' in input
        ? { appleCredential: input.appleCredential, rawNonce: input.rawNonce }
        : input;
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...credential, ...registration, ...(registration && { consent, turnstileToken }) }),
        signal: apple ? AbortSignal.timeout(30_000) : undefined,
      });
      if (!res.ok) {
        const detail = res.status < 500 ? await res.text() : LOGIN_FAIL_GENERIC_DETAIL;
        if (res.status === 401) setSocial(null);
        setLoginError({ title: `${name}認証を完了できませんでした`, detail });
        return;
      }
      const result = await res.json();
      if (result.registrationRequired) {
        setSocial({ input, email: result.email });
        setMode('register');
        return;
      }
      if (!result.uid) throw new Error('missing-uid');
      if (!registration) setProgress('login');
      const auth = getAuth(firebaseApp);
      const firebaseCredential = 'appleCredential' in input
        ? appleProvider().credential({ idToken: input.appleCredential, rawNonce: input.rawNonce })
        : GoogleAuthProvider.credential(input.googleCredential);
      const { user } = await signInWithCredential(auth, firebaseCredential);
      if (user.uid !== result.uid) {
        await auth.signOut();
        throw new Error('user-mismatch');
      }
      await startSession(user, apple);
      signedIn = true;
    } catch (error) {
      setSocial(null);
      if (apple) {
        const code = (error as { error?: string })?.error;
        if (code === 'popup_closed_by_user' || code === 'user_cancelled_authorize' ||
            (error instanceof DOMException && error.name === 'AbortError')) return;
        if (code === 'popup_blocked_by_browser') {
          return setLoginError({ title: 'Appleの認証画面を開けませんでした', detail: 'このサイトのポップアップを許可して、もう一度お試しください。' });
        }
        if (error instanceof DOMException && error.name === 'TimeoutError') {
          return setLoginError({ title: 'Apple認証がタイムアウトしました', detail: '認証画面が残っている場合は閉じてから、もう一度お試しください。' });
        }
      }
      const conflict = error instanceof FirebaseError && ['auth/account-exists-with-different-credential', 'auth/credential-already-in-use', 'auth/email-already-in-use'].includes(error.code);
      setLoginError({ title: LOGIN_FAIL_TITLE, detail: conflict
        ? `以前の方法でログインし、アカウント設定から${name}アカウントを連携してください。`
        : `${name}で再度ログインしてください。` });
    } finally {
      if (registration && !signedIn) resetChallenge();
      endRequest();
    }
  }

  const handleRegister = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading || !accepted || !turnstileToken) return;
    const form = e.currentTarget;
    const username = (form.username as HTMLInputElement).value.trim();
    if (accountKind !== 'fan' && accountKind !== 'creator') {
      return alert('ファンまたはクリエイターを選択してください');
    }
    if (accountKind === 'fan') {
      const fanName = readFanName(username);
      if (!fanName.ok) return alert(fanName.error);
    } else if (!username) {
      return alert('ユーザー名を入力してください');
    }
    if (social) return handleSocial(social.input, { username, accountKind });
    const email = (form.email as HTMLInputElement).value.trim();
    const password = (form.password as HTMLInputElement).value;
    const error = validatePassword(password);
    if (error) return alert(error);

    if (!beginRequest('register')) return;
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, email, password, accountKind, consent, turnstileToken }),
        credentials: 'include',
      });
      if (res.ok) {
        try {
          const credential = await signInWithEmailAndPassword(getAuth(firebaseApp), email, password);
          await startSession(credential.user);
        } catch {
          setMode('login');
          setLoginError({ title: 'ログインして続きを行ってください', detail: '登録時の方法でログインしてください。' });
        }
      } else {
        resetChallenge();
        const msg = await res.text();
        alert('登録失敗: ' + msg);
      }
    } catch {
      resetChallenge();
      alert('通信エラーが発生しました');
    } finally {
      endRequest();
    }
  };

  const handleLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!beginRequest('login')) return;
  
    const form = e.currentTarget;
    const email = (form.email as HTMLInputElement).value.trim();
    const password = (form.password as HTMLInputElement).value;
  
    /** 調査用: どの段階で失敗したか（catch で出力） */
    let loginStep = 'start';

    try {
      // ① クライアントでログイン（Firebase Auth）
      loginStep = 'getAuth';
      const auth = getAuth(firebaseApp);

      loginStep = 'signInWithEmailAndPassword';
      const cred = await signInWithEmailAndPassword(auth, email, password);

      loginStep = 'session';
      await startSession(cred.user);
    } catch (e: unknown) {
      console.error('[LOGIN] failed', { step: loginStep, code: e instanceof FirebaseError ? e.code : 'unexpected' });

      if (e instanceof FirebaseError) {
        const detail =
          e.code.startsWith('auth/') && isFirebaseAuthCredentialError(e.code)
            ? LOGIN_FAIL_CREDENTIAL_DETAIL
            : LOGIN_FAIL_GENERIC_DETAIL;
        setLoginError({ title: LOGIN_FAIL_TITLE, detail });
      } else {
        setLoginError({ title: LOGIN_FAIL_TITLE, detail: LOGIN_FAIL_GENERIC_DETAIL });
      }
    } finally {
      endRequest();
    }
  };

  return (
    <>
      <Head>
        <title>ログイン / 新規登録 - Procom</title>
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"
        />
      </Head>

      {appleEnabled && (
        <Script src="https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/ja_JP/appleid.auth.js"
          onReady={prepareApple} onError={() => setAppleChallenge('failed')} />
      )}
      <AuthPageShell>
        {isLoading && (
          <AuthLoadingOverlay>
            <p>{PROGRESS[progress]}</p>
            {progress === 'applePopup' && (
              <>
                <p>別画面が表示されない場合は、ブラウザーのポップアップ設定をご確認ください。</p>
                <button type="button" className="text-blue-600 underline" onClick={() => applePopup.current?.abort()}>
                  キャンセル
                </button>
              </>
            )}
          </AuthLoadingOverlay>
        )}
        <div inert={isLoading} aria-busy={isLoading} className={`w-full bg-white ${appleEnabled ? 'max-w-[375px]' : 'max-w-[400px]'}`}>
          <h2 className="mb-6 text-center text-2xl font-bold tracking-tight text-gray-900">{mode === 'login' ? 'ログイン' : '新規登録'}</h2>
          {loginError && (
            <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
              <p className="font-semibold">{loginError.title}</p>
              <p className="mt-1 leading-snug">{loginError.detail}</p>
            </div>
          )}
          {mode === 'register' && !terms && (
            <p className="mb-4 text-sm leading-6">
              登録前に<a href="/terms" target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">利用規約</a>と
              <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">プライバシーポリシー</a>をご確認ください。
            </p>
          )}
          {mode === 'register' && terms && (
            <label className="mb-4 flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm leading-6">
              <input type="checkbox" className="mt-1 size-4 shrink-0" checked={accepted}
                disabled={!ready || isLoading} onChange={event => setAcceptedVersion(event.target.checked ? terms.version : null)} />
              <span>
                {terms.currentVersion !== terms.version && (
                  <span className="block mb-1">
                    <a href={'/terms?version=' + terms.currentVersion} target="_blank" rel="noopener noreferrer" className="underline">現行版（{terms.currentVersion}）</a>
                    は改訂版の効力発生まで適用されます。改訂版の効力発生日は{terms.effective ?? '未定'}です。
                  </span>
                )}
                <a href={'/terms?version=' + terms.version} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">利用規約（{terms.version}）</a>に同意し、
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">プライバシーポリシー</a>を確認しました。
              </span>
            </label>
          )}
          {social ? (
            <div className="mb-4 break-all text-sm">
              <p>{social.email} で登録します。</p>
              <button type="button" disabled={isLoading} className="underline" onClick={() => {
                setSocial(null);
                setLoginError(null);
              }}>登録方法を変更</button>
            </div>
          ) : (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || appleEnabled) && (
            <>
              <div className="grid grid-cols-1 gap-3">
                <GoogleButton mode={mode} disabled={isLoading || (mode === 'register' && !accepted)} onCredential={googleCredential => handleSocial({ googleCredential })} />
                {appleEnabled && (appleChallenge === 'failed'
                  ? <p role="status" className="text-sm">Apple認証を読み込めませんでした。再読み込みしてください。</p>
                  : <AppleButton mode={mode} disabled={isLoading || (mode === 'register' && !accepted) || appleChallenge === 'loading'} onClick={() => handleSocial('apple')} />
                )}
              </div>
              <div className="my-5 flex items-center gap-4 text-xs font-medium text-gray-500">
                <span className="h-px flex-1 bg-gray-200" />
                または
                <span className="h-px flex-1 bg-gray-200" />
              </div>
            </>
          )}
          {mode === 'login' ? (
            <div id="loginForm">
              <form onSubmit={handleLogin} className="space-y-4">
                <input
                  type="email"
                  name="email"
                  placeholder="メールアドレス"
                  required
                  className="w-full p-2 border rounded"
                  onChange={() => loginError && setLoginError(null)}
                />
                <div className="relative">
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    name="password"
                    placeholder="パスワード"
                    required
                    className="w-full p-2 border rounded"
                    onChange={() => loginError && setLoginError(null)}
                  />
                  <i
                    className={`fa-solid ${showLoginPassword ? 'fa-eye-slash' : 'fa-eye'} absolute right-3 top-3 cursor-pointer`}
                    onClick={() => setShowLoginPassword((v) => !v)}
                  ></i>
                </div>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full rounded bg-blue-600 py-2 font-bold text-white transition hover:bg-blue-700 disabled:bg-gray-400"
                >
                  ログイン
                </button>
              </form>
              <div
                className={`text-center mt-4 text-blue-600 cursor-pointer ${isLoading ? 'opacity-50 pointer-events-none' : ''}`}
                onClick={toggleMode}
              >
                → 新規登録はこちら
              </div>
              <p className="text-center mt-2">
                <Link href="/forgot-password" className="text-blue-500 underline">
                  パスワードを忘れた方はこちら
                </Link>
              </p>
            </div>
          ) : (
            <div id="registerForm">
              <form
                id="registerFormEl"
                className="space-y-4"
                onSubmit={handleRegister}
              >
                <fieldset className="space-y-2">
                  <legend className="text-sm font-bold text-gray-800">登録種別</legend>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded border border-gray-200 p-3">
                    <input
                      type="radio"
                      name="accountKind"
                      value="fan"
                      checked={accountKind === 'fan'}
                      onChange={() => setAccountKind('fan')}
                      className="mt-1"
                      required
                    />
                    <span>
                      <span className="block font-bold">ファン</span>
                      <span className="block text-xs leading-5 text-gray-600">
                        表示名で登録します。公開プロフィールは不要です。
                      </span>
                    </span>
                  </label>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded border border-gray-200 p-3">
                    <input
                      type="radio"
                      name="accountKind"
                      value="creator"
                      checked={accountKind === 'creator'}
                      onChange={() => setAccountKind('creator')}
                      className="mt-1"
                      required
                    />
                    <span>
                      <span className="block font-bold">クリエイター</span>
                      <span className="block text-xs leading-5 text-gray-600">
                        登録後にプロフィールを作成します。
                      </span>
                    </span>
                  </label>
                </fieldset>
                <input
                  type="text"
                  ref={usernameInput}
                  name="username"
                  placeholder={accountKind === 'fan' ? '表示名' : 'ユーザー名'}
                  required
                  maxLength={accountKind === 'fan' ? 48 : undefined}
                  className="w-full p-2 border rounded"
                />
                {social && 'name' in social.input && social.input.name && (
                  <button type="button" className="text-sm text-blue-600 underline" onClick={() => {
                    if (usernameInput.current && 'name' in social.input) usernameInput.current.value = social.input.name;
                  }}>Appleの氏名（{social.input.name}）を表示名に使う</button>
                )}
                {accountKind === 'fan' ? (
                  <small className="block text-xs leading-5 text-gray-600">
                    表示名は他の人と重複できます。公開プロフィールはあとから作れます。
                  </small>
                ) : null}
                {!social && (
                  <>
                    <input
                      type="email"
                      name="email"
                      placeholder="メールアドレス"
                      required
                      className="w-full p-2 border rounded"
                    />
                    <div className="relative">
                      <input
                        type={showRegisterPassword ? 'text' : 'password'}
                        name="password"
                        placeholder="パスワード"
                        required
                        className="w-full p-2 border rounded"
                      />
                      <i
                        className={`fa-solid ${showRegisterPassword ? 'fa-eye-slash' : 'fa-eye'} absolute right-3 top-3 cursor-pointer`}
                        onClick={() => setShowRegisterPassword((v) => !v)}
                      ></i>
                    </div>
                    <small className="text-red-600 font-bold block">
                      ※ パスワードは8～32文字で、大文字・小文字・数字を含み、記号は使えません。
                    </small>
                  </>
                )}
                <RegistrationChallenge key={attempt} onToken={setTurnstileToken} />
                <button
                  disabled={isLoading || !accepted || !turnstileToken}
                  type="submit"
                  className="w-full bg-blue-600 text-white py-2 rounded font-bold disabled:bg-gray-400"
                >
                  登録する
                </button>
              </form>
              <div
                className="text-center mt-4 text-blue-600 cursor-pointer"
                onClick={toggleMode}
              >
                ← ログインに戻る
              </div>
            </div>
          )}
        </div>
      </AuthPageShell>
    </>
  );
}
