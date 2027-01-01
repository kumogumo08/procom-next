import Script from 'next/script';
import Link from 'next/link';
import React from 'react';
import { landingGroups, landingLinks } from './landing/landingLinks';

import styles from './Footer.module.css';

const linkClass: string = "text-white hover:underline mx-1";

type FooterProps = {
  /** 認証ページだけ、AuthHeader と同じ背景にする。 */
  tone?: 'default' | 'auth';
  analytics?: boolean;
  showLandingLinks?: boolean;
};

const Footer: React.FC<FooterProps> = ({ tone = 'default', analytics = tone !== 'auth', showLandingLinks = false }) => {
  const auth = tone === 'auth';
  const actionLink = auth ? styles.registerLink : 'inline-block text-white underline hover:text-pink-400 text-sm';
  return (
    <footer
      className={
        auth
          ? styles.auth
          : 'bg-gradient-to-br from-[#0a0d59] to-[#05063f] text-white text-center py-8 px-5 mt-16 border-t-4 border-[#ff4f81] shadow-md'
      }
    >
      {showLandingLinks && (
        <nav className={styles.landingNav} aria-label="プロフィール作成の案内">
          {landingGroups.map(({ title, pages }) => (
            <div key={title}>
              <strong>{title}</strong>
              <ul>
                {pages.map(key => (
                  <li key={key}>
                    <Link href={landingLinks[key].href} prefetch={false}>{landingLinks[key].label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      )}
      <p className={auth ? styles.copy : 'text-xs opacity-80'}>
        &copy; {new Date().getFullYear()} Procom
      </p>

      {/* 🔽 トップに戻るボタン */}
      <div className={auth ? undefined : 'my-4'}>
        <Link
          href="/top"
          className={
            auth
              ? styles.topButton
              : 'inline-block bg-[#ff4f81] text-white px-6 py-2 rounded-full text-sm hover:bg-pink-600 transition'
          }
        >
          トップページに戻る
        </Link>
      </div>

      <div className={`flex flex-wrap items-center justify-center gap-x-5 ${auth ? '' : 'my-2 gap-y-2'}`}>
        <Link href="/login" className={actionLink}>▶ 新規会員登録はこちら</Link>
        <Link href="/pro" prefetch={false} className={actionLink}>Procom PRO</Link>
      </div>

      <p className={auth ? styles.links : 'text-sm text-white'}>
        <Link href="/privacy"><span className={auth ? styles.link : linkClass}>プライバシーポリシー</span></Link> |
        <Link href="/owner"><span className={auth ? styles.link : linkClass}>運営者情報</span></Link> |
        <Link href="/withdraw"><span className={auth ? styles.link : linkClass}>退会方法</span></Link> |
        <Link href="/terms"><span className={auth ? styles.link : linkClass}>利用規約</span></Link> |
        <Link href="/tokusho" className="inline-block"><span className={auth ? styles.link : linkClass}>特定商取引法に基づく表記</span></Link> |
        <Link href="/help"><span className={auth ? styles.link : linkClass}>ヘルプ</span></Link>
      </p>

      {analytics && (
        <>
          <Script
            strategy="afterInteractive"
            src="https://www.googletagmanager.com/gtag/js?id=G-Q35GSFMBR5"
          />
          <Script id="google-analytics" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', 'G-Q35GSFMBR5', {
                page_location: window.location.origin + window.location.pathname,
                page_referrer: document.referrer.split(/[?#]/, 1)[0],
              });
            `}
          </Script>
        </>
      )}
    </footer>
  );
};

export default Footer;
