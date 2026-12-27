'use client';

import { useEffect, useRef, useState } from 'react';
import type { ConsentTerms } from '@/lib/terms';
import TermsConsent from './TermsConsent';
import { usePathname, useRouter } from 'next/navigation';

import { ACCOUNT_SUSPENDED_PATH } from '@/lib/accountSuspension';

const OPEN_PATHS = ['/help', '/deleted', '/privacy', '/terms', '/owner', '/withdraw'];

function staysOpen(pathname: string): boolean {
  if (pathname === ACCOUNT_SUSPENDED_PATH || pathname.startsWith(`${ACCOUNT_SUSPENDED_PATH}/`)) return true;
  return OPEN_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/** 画面遷移の案内。操作の拒否は各 API が行う。 */
export default function SuspendedAccountRedirect() {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const deferred = useRef<string | null>(null);
  const [pending, setPending] = useState<{ uid: string; terms: ConsentTerms & { required: boolean }; path: string } | null>(null);

  useEffect(() => {
    if (staysOpen(pathname)) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/session', { credentials: 'include', cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { suspended?: boolean; uid?: string; pendingTerms?: ConsentTerms & { required: boolean } };
        if (cancelled) return;
        if (data.suspended) return router.replace(ACCOUNT_SUSPENDED_PATH);
        const { uid, pendingTerms } = data;
        const visitor = pathname.startsWith('/user/') && pathname.split('/')[2] !== uid;
        const later = pendingTerms && !pendingTerms.required && deferred.current === uid + ':' + pendingTerms.version;
        setPending(uid && pendingTerms && !later && !visitor && pathname !== '/account'
          ? { uid, terms: pendingTerms, path: pathname } : null);
      } catch {
        // セッション確認に失敗しても、API 側の拒否は残る。
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  if (!pending || pending.path !== pathname) return null;
  return <TermsConsent uid={pending.uid} terms={pending.terms} onLater={() => {
    deferred.current = pending.uid + ':' + pending.terms.version;
    setPending(null);
  }} onDone={() => {
    setPending(null);
    router.refresh();
  }} />;
}
