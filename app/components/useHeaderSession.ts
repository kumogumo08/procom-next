'use client';

import { useEffect, useState } from 'react';

type HeaderSession =
  | { loggedIn: null; pending: boolean; showButton: boolean }
  | { loggedIn: false }
  | {
      loggedIn: true;
      uid: string;
      mypagePath: string;
      username?: string | null;
      name?: string | null;
      isAdmin?: boolean;
      accountKind?: unknown;
    };

// ページ遷移時のボタン表示だけを引き継ぐ。UID や権限は毎回の応答で確定する。
let wasLoggedIn = false;

async function readHeaderSession(): Promise<HeaderSession> {
  const res = await fetch('/api/session', { credentials: 'include', cache: 'no-store' });
  if (res.status === 401 || res.status === 403) return { loggedIn: false };
  if (!res.ok) throw new Error('Session unavailable');
  const data = await res.json();
  if (data.loggedIn === false) return { loggedIn: false };
  if (data.loggedIn === true && typeof data.uid === 'string' && data.uid) return data;
  throw new Error('Invalid session response');
}

export default function useHeaderSession() {
  const [session, setSession] = useState<HeaderSession>(() => ({
    loggedIn: null, pending: true, showButton: wasLoggedIn,
  }));

  useEffect(() => {
    let cancelled = false;
    readHeaderSession().then(
      (data) => {
        if (cancelled) return;
        wasLoggedIn = data.loggedIn === true;
        setSession(data);
      },
      () => {
        if (!cancelled) setSession({ loggedIn: null, pending: false, showButton: true });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return session;
}
