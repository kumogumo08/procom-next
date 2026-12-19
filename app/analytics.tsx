'use client'

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import Script from 'next/script';
import { isAuthPage } from '@/lib/authPageUrl';

const GA_ID = 'G-P67MF94JZX';
const FOOTER_GA_ID = 'G-Q35GSFMBR5';

export default function Analytics() {
  const pathname = usePathname();
  const previewParams = useSearchParams().getAll('preview');
  const preview = /^\/user\/[^/]+\/?$/.test(pathname) && previewParams.length === 1 && previewParams[0] === '1';
  const disabled = isAuthPage(pathname) || preview;

  useEffect(() => {
    Object.assign(window, {
      [`ga-disable-${GA_ID}`]: disabled,
      [`ga-disable-${FOOTER_GA_ID}`]: disabled,
    });
    if (disabled || typeof window.gtag !== 'function') return;
    window.gtag('config', GA_ID, {
      page_path: pathname,
      page_location: window.location.origin + pathname,
      page_referrer: document.referrer ? document.referrer.split(/[?#]/, 1)[0] : '',
    });
  }, [disabled, pathname]);

  if (disabled) return null;

  return (
    <>
      <Script
        strategy="afterInteractive"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
      />
      <Script
        id="gtag-init"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${GA_ID}', {
              page_path: window.location.pathname,
              page_location: window.location.origin + window.location.pathname,
              page_referrer: document.referrer.split(/[?#]/, 1)[0],
            });
          `,
        }}
      />
    </>
  );
}
