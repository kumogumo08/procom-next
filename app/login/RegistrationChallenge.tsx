'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';

const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
type Turnstile = {
  render(element: HTMLElement, options: {
    sitekey: string;
    action: string;
    size: 'flexible';
    callback: (token: string) => void;
    'expired-callback': () => void;
    'error-callback': () => void;
  }): string;
  remove(id: string): void;
};

export default function RegistrationChallenge({ onToken }: { onToken: (token: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ready || !sitekey || !container.current) return;
    const api = (window as Window & { turnstile?: Turnstile }).turnstile;
    if (!api) return setFailed(true);
    let active = true;
    const fail = () => {
      if (!active) return;
      onToken('');
      setFailed(true);
    };
    try {
      const id = api.render(container.current, {
        sitekey, action: 'register', size: 'flexible',
        callback: token => {
          if (!active) return;
          setFailed(false);
          onToken(token);
        },
        'expired-callback': () => { if (active) onToken(''); },
        'error-callback': fail,
      });
      return () => {
        active = false;
        api.remove(id);
      };
    } catch {
      fail();
    }
  }, [ready, onToken]);

  return <>
    {sitekey && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
      onReady={() => setReady(true)} onError={() => setFailed(true)} />}
    <div ref={container} />
    {(!sitekey || failed) && <p role="alert">セキュリティ確認ができません。ページを再読み込みしてください。</p>}
  </>;
}
