'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import useHeaderSession from '@/components/useHeaderSession';

import pageStyles from './top.module.css';
import styles from './TopLandingHero.module.css';

export default function TopLandingHero({ children }: { children: ReactNode }) {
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
    <>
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

      <div className={`${pageStyles.heroStrip} ${pageStyles.topHeroBackground}`}>
        {/* モバイルヒーローの sticky 親を本文だけにし、画像まで追従させない */}
        <div>
          <header className={styles.landingPc}>
            <div className={styles.topLandingWrap}>
              <div className={styles.topHeroBody}>
            <div className={styles.headlineWrap}>
              <h1 className={styles.heroHeadline}>活動を見つけてもらえる1ページに。</h1>
            </div>
            <p className={styles.topLandingSub}>
              SNS・プロフィール・実績をまとめて、あなたらしさが伝わるページを作れます。
            </p>
            <p className={styles.topLandingSearchLabel}>名前や肩書きで探す</p>
            <div className={styles.heroSearchWrapper}>
              <form action="/users" method="get" className={styles.heroSearchForm}>
                <input
                  type="search"
                  name="q"
                  placeholder="名前や肩書きで検索"
                  className={styles.heroSearchInput}
                  autoComplete="off"
                  aria-label="名前や肩書きで検索"
                />
                <button type="submit" className={styles.heroSearchButton}>
                  検索
                </button>
              </form>
            </div>
            <div className={styles.topLandingCtas}>
              <Link href="/login?mode=register" className={styles.topBtnPrimary}>
                無料で始める
              </Link>
              <Link href="/users" className={styles.topBtnGhost}>
                登録者を見る
              </Link>
            </div>
              </div>
            </div>
          </header>

          <header className={styles.landingMobile}>
        <div className={styles.mobileLandingBlock}>
          <div className={styles.headlineWrap}>
            <h1 className={styles.heroHeadline}>
              活動を見つけてもらえる<br />1ページに。
            </h1>
          </div>
          <p className={styles.mobileLandingSub}>
            SNS・プロフィール・実績をまとめて、あなたらしさが伝わるページを作れます。
          </p>
          <p className={styles.mobileLandingSearchLabel}>名前や肩書きで探す</p>
          <div className={styles.heroSearchWrapper}>
            <form action="/users" method="get" className={styles.heroSearchForm}>
              <input
                type="search"
                name="q"
                placeholder="名前や肩書きで検索"
                className={styles.heroSearchInput}
                autoComplete="off"
                aria-label="名前や肩書きで検索"
              />
              <button type="submit" className={styles.heroSearchButton}>
                検索
              </button>
            </form>
          </div>
          <div className={styles.topLandingCtas}>
            <Link href="/login?mode=register" className={styles.topBtnPrimary}>
              無料で始める
            </Link>
            <Link href="/users" className={styles.topBtnGhost}>
              登録者を見る
            </Link>
          </div>
        </div>
          </header>
        </div>
        {children}
      </div>
    </>
  );
}
