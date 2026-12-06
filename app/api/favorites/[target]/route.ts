// src/app/api/favorites/[target]/route.ts
import { admin } from '@/lib/firebase';
import { updateActiveUser } from '@/lib/accountSuspensionGuard';
import { resolveSessionUid } from '@/lib/session';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest, props: { params: Promise<{ target: string }> }) {
  const params = await props.params;
  const sessionUser = await resolveSessionUid(req);
  if (sessionUser instanceof NextResponse) return sessionUser;
  const targetUser = params.target;

  if (!sessionUser || sessionUser === targetUser) {
    return NextResponse.json({ error: '不正な操作' }, { status: 400 });
  }
  const result = await updateActiveUser(sessionUser, (tx, user) => {
    tx.update(user.ref, {
      favorites: admin.firestore.FieldValue.arrayUnion(targetUser),
    });
  });
  if (result instanceof NextResponse) return result;

  return NextResponse.json({ success: true });
}

