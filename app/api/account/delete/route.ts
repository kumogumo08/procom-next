// ファイル: app/api/account/delete/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { firebaseDeletionPorts, runAccountDeletion } from '@/lib/accountDeletion';
import { admin } from '@/lib/firebase';
import { clearSessionCookie, readSessionUid } from '@/lib/session';

const RECENT_AUTH_SECONDS = 5 * 60;

class AppleRevocationError extends Error {}

async function revokeApple(req: NextRequest, idToken: string) {
  // 本番のブラウザー用キーは HTTP リファラー制限があり、サーバーからは使えない。
  const apiKey = process.env.NODE_ENV === 'production'
    ? process.env.FIREBASE_AUTH_SERVER_API_KEY?.trim()
    : process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) {
    console.error('Apple token revocation: missing server API key');
    throw new AppleRevocationError();
  }
  const token = (await req.json().catch(() => null))?.appleAccessToken;
  if (typeof token !== 'string' || !token || token.length > 8192) throw new AppleRevocationError();
  // Firebase の revokeAccessToken と同じ API。成功をサーバーで確認してから退会記録を作る。
  const result = await fetch('https://identitytoolkit.googleapis.com/v2/accounts:revokeToken', {
    method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey },
    body: JSON.stringify({ providerId: 'apple.com', tokenType: 'ACCESS_TOKEN', token, idToken }),
  }).catch(() => null);
  if (!result?.ok) {
    console.error('Apple token revocation failed:', result?.status ?? 'network');
    throw new AppleRevocationError();
  }
}

async function verifyRecentAuth(req: NextRequest, uid: string, appleUid?: string): Promise<boolean> {
  const authorization = req.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return false;
  try {
    const idToken = authorization.slice('Bearer '.length);
    const token = await admin.auth().verifyIdToken(idToken, true);
    const age = Math.floor(Date.now() / 1000) - token.auth_time;
    if (token.uid !== uid || !Number.isInteger(age) || age < 0 || age > RECENT_AUTH_SECONDS) return false;
    if (appleUid) {
      if (token.firebase.sign_in_provider !== 'apple.com' ||
          !token.firebase.identities['apple.com']?.includes(appleUid)) return false;
      await revokeApple(req, idToken);
    }
    return true;
  } catch (err: unknown) {
    if (err instanceof AppleRevocationError) throw err;
    const code = (err as { code?: string }).code;
    if (code === 'auth/internal-error' || code === 'app/network-error') throw err;
    return false;
  }
}

export async function DELETE(req: NextRequest) {
  const uid = await readSessionUid(req);
  if (!uid) {
    return NextResponse.json({ message: 'ログインが必要です' }, { status: 401 });
  }

  try {
    // 退会ロック内の既存の Auth 照会を再利用。古い端末の連携状態には依存しない。
    let appleUid: string | undefined;
    const ports = firebaseDeletionPorts(providers => {
      appleUid = providers.find(provider => provider.providerId === 'apple.com')?.uid;
    });
    const result = await runAccountDeletion(uid, ports, () => verifyRecentAuth(req, uid, appleUid));
    if (!result.ok) {
      return NextResponse.json({ message: result.message, code: result.code }, { status: result.status });
    }
  } catch (err: unknown) {
    if (err instanceof AppleRevocationError) {
      return NextResponse.json({
        code: 'apple_revocation_failed',
        message: 'Appleの認証を失効できなかったため、退会処理を開始していません。時間をおいてAppleで再度本人確認してください。',
      }, { status: 503 });
    }
    const code = (err as { code?: string }).code;
    console.error('退会処理エラー:', code ?? (err instanceof Error ? err.name : 'error'));
    return NextResponse.json({ message: '退会処理に失敗しました' }, { status: 500 });
  }

  const res = NextResponse.json({ success: true });
  await clearSessionCookie(req, res);
  return res;
}
