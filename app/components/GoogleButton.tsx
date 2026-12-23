'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';

type GoogleIdentity = {
  initialize(options: { client_id: string; callback: (response: { credential: string; state?: string }) => void }): void;
  renderButton(container: HTMLElement, options: Record<string, string | number>): void;
};

const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const handlers = new Map<string, (credential: string) => void>();
let initialized = false;
let nextId = 0;

export default function GoogleButton({ mode, disabled, onCredential }: {
  mode: 'login' | 'register' | 'link' | 'withdraw';
  disabled: boolean;
  onCredential: (credential: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const callback = useRef(onCredential);
  useEffect(() => { callback.current = onCredential; }, [onCredential]);

  useEffect(() => {
    if (!clientId || !ready || !container.current) return;
    const element = container.current;
    const id = (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts?.id;
    if (!id) return setFailed(true);
    // GIS のコールバックはページ共通。閉じた操作の応答を別の操作に渡さない。
    if (!initialized) {
      id.initialize({ client_id: clientId, callback: ({ credential, state }) => {
        if (state) handlers.get(state)?.(credential);
      } });
      initialized = true;
    }
    const state = `${mode}-${++nextId}`;
    handlers.set(state, credential => {
      if (!element.inert && element.getClientRects().length) callback.current(credential);
    });
    let width = 0;
    const observer = new ResizeObserver(() => {
      const nextWidth = Math.min(element.clientWidth, 400);
      if (!nextWidth || width === nextWidth) return;
      width = nextWidth;
      element.replaceChildren();
      id.renderButton(element, {
        type: 'standard', theme: 'outline', size: 'large', width, locale: 'ja', state,
        ...(mode === 'login' || mode === 'register' ? { shape: 'pill', logo_alignment: 'center' } : {}),
        text: mode === 'login' ? 'signin_with' : mode === 'register' ? 'signup_with' : 'continue_with',
      });
    });
    observer.observe(element);
    return () => {
      handlers.delete(state);
      observer.disconnect();
      element.replaceChildren();
    };
  }, [ready, mode]);

  if (!clientId) return mode === 'withdraw' ? <p role="status">現在Google認証を利用できません。</p> : null;
  if (failed) return <p role="status" className="mb-4 text-sm">Google認証を読み込めませんでした。ページを再読み込みしてください。</p>;
  return (
    <div className={mode === 'login' || mode === 'register' ? 'w-full' : 'mb-4 w-full'}>
      <Script src="https://accounts.google.com/gsi/client" onReady={() => setReady(true)} onError={() => setFailed(true)} />
      <div ref={container} inert={disabled} className="mx-auto min-h-10 w-full max-w-[400px]" />
    </div>
  );
}
