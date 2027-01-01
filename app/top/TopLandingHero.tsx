'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import useHeaderSession from '@/components/useHeaderSession';

import pageStyles from './top.module.css';
import styles from './TopLandingHero.module.css';

export function TopLandingHeader() {
  const session = useHeaderSession();
  const [showMenu, setShowMenu] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!accountMenuOpen) return;
    function handleDown(e: Event) {
      const el = accountWrapRef.current;
      const t = e.target;
      if (el && t instanceof Node && !el.contains(t)) {
        setAccountMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleDown);
    document.addEventListener('touchstart', handleDown);
    return () => {
      document.removeEventListener('mousedown', handleDown);
      document.removeEventListener('touchstart', handleDown);
    };
  }, [accountMenuOpen]);

  return (
      <div className={styles.navLayer}>
        <div className={styles.navPc}>
          <div className={styles.headerBar}>
            <div className={styles.headerInner}>
              <Link href="/top" className={styles.logoLink}>
                <div className={styles.logo}>Procom</div>
              </Link>
              <div className={styles.topNavSpacer} aria-hidden />
              {session.loggedIn === null ? (
                <button
                  type="button"
                  className={styles.topNavAccountBtn}
                  disabled
                  aria-busy={session.pending}
                  style={{ visibility: session.showButton ? 'visible' : 'hidden' }}
                >
                  {session.pending ? 'メニュー' : '確認失敗'}
                </button>
              ) : !session.loggedIn ? (
                <Link href="/login" className={styles.topNavQuietLink}>
                  ログイン
                </Link>
              ) : (
                <div className={styles.topNavAccount} ref={accountWrapRef}>
                  <button
                    type="button"
                    className={styles.topNavAccountBtn}
                    onClick={() => setAccountMenuOpen((v) => !v)}
                    aria-expanded={accountMenuOpen}
                    aria-haspopup="menu"
                  >
                    メニュー
                  </button>
                  {accountMenuOpen && (
                    <div className={styles.topNavDropdown} role="menu">
                      <Link
                        href={session.mypagePath}
                        prefetch={false}
                        className={styles.topNavDropdownItem}
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                      >
                        マイページ
                      </Link>
                      {session.isAdmin ? (
                        <>
                          <Link
                            href="/admin/news"
                            className={styles.topNavDropdownItem}
                            role="menuitem"
                            onClick={() => setAccountMenuOpen(false)}
                          >
                            NEWS管理
                          </Link>
                          <Link
                            href="/admin/users"
                            className={styles.topNavDropdownItem}
                            role="menuitem"
                            onClick={() => setAccountMenuOpen(false)}
                          >
                            新規登録者
                          </Link>
                        </>
                      ) : null}
                      <Link
                        href="/account"
                        className={styles.topNavDropdownItem}
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                      >
                        設定
                      </Link>
                      <form action="/api/logout" method="POST" className={styles.topNavDropdownForm}>
                        <button type="submit" className={styles.topNavDropdownItem}>
                          ログアウト
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        <div className={styles.navMobile}>
          <div className={styles.headerBar}>
            <div className={styles.headerInner}>
              <Link href="/top" className={styles.logoLink}>
                <div className={styles.logo}>Procom</div>
              </Link>
              <div className={styles.iconButtons}>
                <button
                  type="button"
                  onClick={() => setShowMenu((v) => !v)}
                  className={styles.icon}
                  aria-label="メニュー"
                  aria-expanded={showMenu}
                >
                  ☰
                </button>
              </div>
            </div>
          </div>
          {showMenu && (
            <nav className={styles.menuBox}>
              {session.loggedIn === null ? (
                <span className={styles.menuLink} role="status">
                  {session.pending ? '確認中…' : '確認失敗'}
                </span>
              ) : session.loggedIn ? (
                <>
                  <p className={styles.greeting}>ようこそ、{session.name ?? session.username}さん！</p>
                  <Link href={session.mypagePath} prefetch={false} className={styles.menuLink}>
                    マイページ
                  </Link>
                  {session.isAdmin && (
                    <>
                      <Link href="/admin/news" className={styles.menuLink} style={{ color: 'orange' }}>
                        NEWS管理
                      </Link>
                      <Link href="/admin/users" className={styles.menuLink} style={{ color: 'orange' }}>
                        新規登録者
                      </Link>
                    </>
                  )}
                  <Link href="/account" className={styles.menuLink}>
                    設定
                  </Link>
                  <form action="/api/logout" method="POST">
                    <button type="submit" className={styles.menuLink}>
                      ログアウト
                    </button>
                  </form>
                </>
              ) : (
                <Link href="/login" className={styles.menuLink}>
                  ログイン
                </Link>
              )}
            </nav>
          )}
        </div>
      </div>
  );
}

export default function TopLandingHero({ children }: { children: ReactNode }) {
  return (
    <>
      <TopLandingHeader />
      <div className={pageStyles.heroStrip}>
        <div className={pageStyles.heroInner}>
          <header>
            <h1 className={styles.heroHeadline}>
              プロフィールを<br />無料で作ろう。
            </h1>
            <p className={styles.topLandingSub}>
              SNSも、作品も、活動予定も、ショップも。<br />
              あなたの魅力が伝わるオリジナルプロフィールを、<span>簡単に作成できます。</span>
            </p>
            <div className={styles.topLandingCtas}>
              <Link href="/login?mode=register" className={pageStyles.ctaBtn}>
                無料でプロフィールを作る
              </Link>
              <a href="#samples" className={styles.sampleBtn}>サンプルを見る</a>
            </div>
          </header>
          {children}
        </div>
      </div>
    </>
  );
}
