export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { pendingAccountKind, sessionDisplayName } from "@/lib/accountKind";
import { admin } from "@/lib/firebase";
import { ACCOUNT_SUSPENDED_PATH, readUserSuspended } from "@/lib/accountSuspension";
import { profileLoginPath } from "@/lib/onboarding";
import {
  claimsToPersist,
  isFirestoreAlreadyExists,
  newUserRecord,
  registrationResumeAction,
} from "@/lib/registration";
import { setSessionCookie } from "@/lib/session";
import { AUTH_REJECTED_MESSAGE, AUTH_UNAVAILABLE_MESSAGE, classifyGetUserError, noteEmulatorAuthFault } from "@/lib/activeSession";

export async function POST(req: NextRequest) {
  try {
    const { idToken } = await req.json();

    if (!idToken) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    // 🔐 Firebase Admin で検証
    const decoded = await admin.auth().verifyIdToken(idToken);
    const uid = decoded.uid;
    let userRecord;
    try {
      noteEmulatorAuthFault();
      userRecord = await admin.auth().getUser(uid);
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
    if (userRecord.disabled === true) {
      return NextResponse.json({ ok: false, error: AUTH_REJECTED_MESSAGE }, { status: 403 });
    }
    const db = admin.firestore();
    const userRef = db.collection("users").doc(uid);
    const existing = await userRef.get();
    if (
      registrationResumeAction({
        documentExists: existing.exists,
        claim: userRecord.customClaims?.procomRegistration,
      }) === "create-missing-document"
    ) {
      const name =
        typeof userRecord.displayName === "string" && userRecord.displayName.trim()
          ? userRecord.displayName.trim()
          : "ユーザー";
      try {
        await userRef.create({
          ...newUserRecord({
            uid,
            email: userRecord.email ?? decoded.email ?? "",
            password: "",
            kind: pendingAccountKind(userRecord.customClaims),
            name,
          }),
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      } catch (resumeErr: unknown) {
        const code = (resumeErr as { code?: unknown }).code;
        if (!isFirestoreAlreadyExists(code)) throw resumeErr;
      }
    }
    const saved = await userRef.get();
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
      username,
      user: {
        name: username,
        email: authEmail,
      },
    });

    return res;

  } catch (e: unknown) {
    const code = (e as { code?: string }).code;
    console.error('SESSION LOGIN ERROR', code ?? (e instanceof Error ? e.name : 'error'));
    return NextResponse.json({ ok: false }, { status: 401 });
  }
}
