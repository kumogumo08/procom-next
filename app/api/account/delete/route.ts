// ファイル: app/api/account/delete/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { firebaseDeletionPorts, runAccountDeletion } from '@/lib/accountDeletion';
import { admin } from '@/lib/firebase';
import { clearSessionCookie, readSessionUid } from '@/lib/session';

const RECENT_AUTH_SECONDS = 5 * 60;

async function verifyRecentAuth(req: NextRequest, uid: string): Promise<boolean> {
  const authorization = req.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return false;
  try {
    const token = await admin.auth().verifyIdToken(authorization.slice('Bearer '.length), true);
    const age = Math.floor(Date.now() / 1000) - token.auth_time;
    return token.uid === uid && Number.isInteger(age) && age >= 0 && age <= RECENT_AUTH_SECONDS;
  } catch (err: unknown) {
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
    const result = await runAccountDeletion(uid, firebaseDeletionPorts(), () => verifyRecentAuth(req, uid));
    if (!result.ok) {
      return NextResponse.json({ message: result.message, code: result.code }, { status: result.status });
    }
  } catch (err: unknown) {
    const code = (err as { code?: string }).code;
    console.error('退会処理エラー:', code ?? (err instanceof Error ? err.name : 'error'));
    return NextResponse.json({ message: '退会処理に失敗しました' }, { status: 500 });
  }

  const res = NextResponse.json({ success: true });
  await clearSessionCookie(req, res);
  return res;
}
