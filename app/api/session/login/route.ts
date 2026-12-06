export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { pendingAccountKind, sessionDisplayName } from "@/lib/accountKind";
import { admin } from "@/lib/firebase";
import { ACCOUNT_SUSPENDED_PATH, readUserSuspended } from "@/lib/accountSuspension";
import { profileLoginPath } from "@/lib/onboarding";
import {
  claimsToPersist,
  newUserRecord,
} from "@/lib/registration";
import { setSessionCookie } from "@/lib/session";
import {
  assertSessionAuthTime, authRejectedResponse, authUnavailableResponse, AUTH_REJECTED_MESSAGE,
  AUTH_UNAVAILABLE_MESSAGE, classifyGetUserError, loadAuthUser, requireActiveAccount,
} from "@/lib/activeSession";

export async function POST(req: NextRequest) {
  try {
    const { idToken } = await req.json();

    if (typeof idToken !== 'string' || !idToken) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    // 🔐 Firebase Admin で検証
    const decoded = await admin.auth().verifyIdToken(idToken, true);
    const uid = decoded.uid;
    let userRecord;
    try {
      userRecord = await loadAuthUser(uid);
    } catch (lookupErr: unknown) {
      const code = (lookupErr as { code?: string }).code;
      console.error('SESSION LOGIN ERROR', code ?? 'unknown');
      const kind = classifyGetUserError(lookupErr);
      if (kind === 'missing') {
        return NextResponse.json({ ok: false }, { status: 401 });
      }
      if (kind === 'rejected') {
        return NextResponse.json({ ok: false, error: AUTH_REJECTED_MESSAGE }, { status: 403 });
      }
      return NextResponse.json({ ok: false, error: AUTH_UNAVAILABLE_MESSAGE }, { status: 503 });
    }
    assertSessionAuthTime(decoded.auth_time, userRecord);
    const db = admin.firestore();
    const account = await requireActiveAccount(userRecord);
    const userRef = account.document.ref;
    let saved = account.document;
    if (account.canResumeRegistration) {
      const name =
        typeof userRecord.displayName === "string" && userRecord.displayName.trim()
          ? userRecord.displayName.trim()
          : "ユーザー";
      await db.runTransaction(async (transaction) => {
        const current = await requireActiveAccount(userRecord, transaction);
        if (!current.canResumeRegistration) return;
        transaction.create(userRef, {
          ...newUserRecord({
            uid,
            email: userRecord.email ?? decoded.email ?? "",
            password: "",
            kind: pendingAccountKind(userRecord.customClaims),
            name,
          }),
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      });
      saved = (await requireActiveAccount(userRecord)).document;
    }
    // 確認メールのリンクは Auth 側で処理されるため、再ログイン時に Firestore を同期する。
    const authEmail = userRecord.email;
    if (saved.exists && authEmail && saved.get('email') !== authEmail) {
      try {
        await userRef.update({ email: authEmail });
      } catch {
        console.error('SESSION LOGIN EMAIL SYNC ERROR');
        return NextResponse.json({ ok: false, error: 'メールアドレスを同期できませんでした。時間をおいて再ログインしてください。' }, { status: 503 });
      }
    }
    const claimUpdate = claimsToPersist(userRecord.customClaims, saved.exists);
    if (claimUpdate.changed) {
      await admin.auth().setCustomUserClaims(uid, claimUpdate.next);
    }
    const profile = saved.exists ? saved.get("profile") : undefined;
    const username = sessionDisplayName(profile, saved.exists ? saved.get("fanName") : undefined);
    const redirectTo = readUserSuspended(saved.data())
      ? ACCOUNT_SUSPENDED_PATH
      : profileLoginPath(uid, profile, saved.exists ? saved.get("accountKind") : undefined);

    const res = NextResponse.json({ ok: true, uid, redirectTo });

    // ✅ 旧仕様と同じ形式で保存
    await setSessionCookie(req, res, {
      uid,
      authTime: decoded.auth_time,
      username,
      user: {
        name: username,
        email: authEmail,
      },
    });

    return res;

  } catch (e: unknown) {
    const accountFailure = authUnavailableResponse(e) ?? authRejectedResponse(e);
    if (accountFailure) return accountFailure;
    const code = (e as { code?: string }).code;
    console.error('SESSION LOGIN ERROR', code ?? (e instanceof Error ? e.name : 'error'));
    if (code === 'auth/user-disabled') {
      return NextResponse.json({ ok: false, error: AUTH_REJECTED_MESSAGE }, { status: 403 });
    }
    if (code === 'auth/internal-error' || code === 'app/network-error' || code === 'app/network-timeout') {
      return NextResponse.json({ ok: false, error: AUTH_UNAVAILABLE_MESSAGE }, { status: 503 });
    }
    return NextResponse.json({ ok: false }, { status: 401 });
  }
}
