'use client';

import { useState } from 'react';

import TermsConsent from './TermsConsent';
import type { ConsentTerms } from '@/lib/terms';
import { hostedStripeUrl } from '@/lib/proHostedUrl';

function useHostedPost(path: string, kind: 'checkout' | 'portal', fallback: string) {
  type Prompt = { uid: string; terms: ConsentTerms & { required: boolean } };
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = () => {
    if (pending) return;
    setPending(true);
    setError(null);
    void (async () => {
      try {
        const res = await fetch(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        const body = (await res.json().catch(() => null)) as { url?: unknown; error?: unknown; checkout?: Prompt } | null;
        if (kind === 'checkout' && res.status === 403 && body?.checkout) {
          setPrompt(body.checkout);
          setPending(false);
          return;
        }
        const url = hostedStripeUrl(kind, body?.url);
        if (!res.ok || !url) {
          setError(typeof body?.error === 'string' && body.error.trim() ? body.error : fallback);
          setPending(false);
          return;
        }
        window.location.assign(url);
      } catch {
        setError(fallback);
        setPending(false);
      }
    })();
  };

  return { pending, error, start, prompt, close: () => setPrompt(null) };
}

export function ProPurchaseButton({
  className,
  noteClassName,
  label,
}: {
  className: string;
  noteClassName: string;
  label: string;
}) {
  const { pending, error, start, prompt, close } = useHostedPost('/api/stripe/checkout', 'checkout', '購入を開始できません');
  return (
    <div>
      <button type="button" className={className} disabled={pending} onClick={start}>
        {pending ? '移動しています' : label}
      </button>
      {prompt && <TermsConsent {...prompt} checkout onLater={close} onDone={close} />}
      {error ? (
        <p className={noteClassName} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function ProPortalButton({ className, noteClassName }: { className: string; noteClassName: string }) {
  const { pending, error, start } = useHostedPost('/api/stripe/portal', 'portal', '契約管理を開けません');
  return (
    <div>
      <button type="button" className={className} disabled={pending} onClick={start}>
        {pending ? '移動しています' : '契約を管理する'}
      </button>
      {error ? (
        <p className={noteClassName} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
