import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { resolveVerifiedSession } from '@/lib/session';
import { updateActiveUser } from '@/lib/accountSuspensionGuard';
import { acceptsTerms, consentTerms, isConsentRequest, pendingConsent } from '@/lib/terms';

export async function POST(req: NextRequest) {
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json' ||
      req.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.json({ error: '不正なリクエストです。' }, { status: 403 });
  }
  const session = await resolveVerifiedSession(req, 'terms');
  if (session instanceof NextResponse) return session;
  if (!session?.uid) return NextResponse.json({ error: 'ログインが必要です。' }, { status: 401 });

  const body = await req.json().catch(() => null);
  // 別タブでログイン先が変わった場合も、表示時の本人以外には記録しない。
  if (body?.uid !== session.uid || !isConsentRequest(body)) {
    return NextResponse.json({ error: 'アカウントまたは規約を再確認してください。' }, { status: 409 });
  }

  try {
    return await updateActiveUser(session.uid, (tx, user) => {
      const now = Date.now();
      const pending = pendingConsent(user, now);
      if (!acceptsTerms(body, pending ?? consentTerms(now))) {
        return NextResponse.json({ ok: false }, { status: 409 });
      }
      if (pending) {
        tx.update(user.ref, 'termsConsents.' + pending.version, FieldValue.serverTimestamp());
      }
      return NextResponse.json({ ok: true });
    });
  } catch {
    return NextResponse.json({ error: '同意を記録できませんでした。' }, { status: 503 });
  }
}
