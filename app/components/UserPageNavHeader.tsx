'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import PublicProfilePreviewLink from './PublicProfilePreviewLink';
import useHeaderSession from './useHeaderSession';
import { FAN_ACCOUNT_KIND, readAccountKind } from '@/lib/accountKind';
import styles from './UserPageNavHeader.module.css';

type Props = {
  searchQuery?: string;
  showAdminLinks?: boolean;
};

export default function UserPageNavHeader({ searchQuery, showAdminLinks = false }: Props) {
  const session = useHeaderSession();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const userAreaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dropdownOpen) return;

    function handlePointerDown(event: Event) {
      const el = userAreaRef.current;
      const t = event.target;
      if (el && t instanceof Node && !el.contains(t)) {
        setDropdownOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [dropdownOpen]);

  const isFan = session.loggedIn && readAccountKind(session.accountKind) === FAN_ACCOUNT_KIND;

  return (
    <header className={styles.bar} aria-label="ユーザーページナビゲーション">
      <div className={styles.inner}>
        <Link href="/top" className={styles.logo}>
          Procom
        </Link>

        <div className={styles.center}>
          <form action="/users" method="get" role="search" className={styles.searchForm}>
            <input
              key={searchQuery}
              defaultValue={searchQuery}
              type="search"
              name="q"
              placeholder="検索"
              className={styles.searchInput}
              autoComplete="off"
              aria-label={searchQuery === undefined ? '検索' : '名前や肩書きで検索'}
              enterKeyHint={searchQuery === undefined ? undefined : 'search'}
            />
          </form>
        </div>

        <div className={styles.userArea} ref={userAreaRef}>
          {session.loggedIn === null ? (
            <button
              type="button"
              className={styles.mypageBtn}
              disabled
              aria-busy={session.pending}
              style={{ visibility: session.showButton ? 'visible' : 'hidden' }}
            >
              {session.pending ? 'マイページ' : '確認失敗'}
            </button>
          ) : session.loggedIn ? (
            <>
              <button
                type="button"
                className={styles.mypageBtn}
                onClick={() => setDropdownOpen((v) => !v)}
                aria-expanded={dropdownOpen}
                aria-haspopup="menu"
              >
                マイページ
              </button>
              {dropdownOpen && (
                <div className={styles.dropdown} role="menu">
                  <Link
                    href="/mypage"
                    className={styles.dropdownItem}
                    role="menuitem"
                    onClick={() => setDropdownOpen(false)}
                  >
                    ファン活動（マイページ）
                  </Link>
                  {isFan ? (
                    <Link
                      href="/profile/setup"
                      className={styles.dropdownItem}
                      role="menuitem"
                      onClick={() => setDropdownOpen(false)}
                    >
                      クリエイターとして登録
                    </Link>
                  ) : (
                    <>
                      <Link
                        href={`/user/${session.uid}`}
                        className={styles.dropdownItem}
                        role="menuitem"
                        onClick={() => setDropdownOpen(false)}
                      >
                        公開プロフィールを編集
                      </Link>
                      <PublicProfilePreviewLink
                        uid={session.uid}
                        className={styles.dropdownItem}
                        onMenuClose={() => setDropdownOpen(false)}
                      />
                      <Link
                        href="/mypage/fans"
                        className={styles.dropdownItem}
                        role="menuitem"
                        onClick={() => setDropdownOpen(false)}
                      >
                        ファン管理
                      </Link>
                    </>
                  )}
                  {showAdminLinks && session.isAdmin && (
                    <>
                      <Link
                        href="/admin/news"
                        className={styles.dropdownItem}
                        role="menuitem"
                        onClick={() => setDropdownOpen(false)}
                      >
                        NEWS管理
                      </Link>
                      <Link
                        href="/admin/users"
                        className={styles.dropdownItem}
                        role="menuitem"
                        onClick={() => setDropdownOpen(false)}
                      >
                        新規登録者
                      </Link>
                    </>
                  )}
                  <Link
                    href="/account"
                    className={styles.dropdownItem}
                    role="menuitem"
                    onClick={() => setDropdownOpen(false)}
                  >
                    アカウント設定
                  </Link>
                  <form action="/api/logout" method="POST" className={styles.dropdownItemForm}>
                    <button type="submit" className={styles.dropdownItem}>
                      ログアウト
                    </button>
                  </form>
                </div>
              )}
            </>
          ) : (
            <Link href="/login" className={styles.loginBtn}>
              ログイン
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
