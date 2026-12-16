const AUTH_PAGES = new Set([
  '/login', '/register', '/forgot-password', '/reset',
  '/profile/setup', '/account', '/account/suspended', '/deleted',
]);

export function isAuthPage(pathname: string): boolean {
  return AUTH_PAGES.has(pathname.replace(/\/$/, ''));
}

/** Keep only the UI state these pages consume. Fragments never go back to the server. */
export function cleanAuthLocation(pathname: string, search: string): string | null {
  if (!isAuthPage(pathname) || !search) return null;
  const params = new URLSearchParams(search);
  if (pathname === '/reset') {
    const code = params.get('oobCode');
    return code ? `/reset#${new URLSearchParams({ oobCode: code })}` : '/reset';
  }
  const clean = pathname === '/login' && params.get('mode') === 'register' ? '/login?mode=register' : pathname;
  return clean === pathname + search ? null : clean;
}
