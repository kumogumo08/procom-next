import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { sessionOptions } from "@/lib/session";
import type { SessionData } from "@/lib/session-types";
import { readAccountKind } from "@/lib/accountKind";
import { profileLoginPath } from "@/lib/onboarding";
import { readUserSuspended } from "@/lib/accountSuspension";
import { isAdmin } from "@/lib/isAdmin";
import { pendingConsent } from "@/lib/terms";
import { authRejectedResponse, authUnavailableResponse, confirmActiveDocument } from "@/lib/activeSession";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    // App Routerは req/res を渡す形でOK
    const res = new NextResponse();
    const session = await getIronSession<SessionData>(req, res, sessionOptions);

    const rawUid = typeof session?.uid === 'string' ? session.uid : null;
    const snap = await confirmActiveDocument(rawUid, session.authTime);
    const uid = snap?.id ?? null;
    let suspended = false;
    let accountKind: ReturnType<typeof readAccountKind> = null;
    if (snap) {
      suspended = readUserSuspended(snap.data());
      accountKind = readAccountKind(snap.get('accountKind'));
    }

    return NextResponse.json({
      loggedIn: !!uid,
      pendingTerms: snap ? pendingConsent(snap) : null,
      uid,
      username: uid ? session?.username ?? null : null,
      name: uid ? session?.user?.name ?? null : null,
      isAdmin: isAdmin(uid ?? undefined),
      suspended,
      accountKind,
      mypagePath: snap ? profileLoginPath(snap.id, snap.get('profile'), accountKind) : null,
    });
  } catch (err: unknown) {
    const unavailable = authUnavailableResponse(err);
    if (unavailable) return unavailable;
    const rejected = authRejectedResponse(err);
    if (rejected) return rejected;
    return NextResponse.json({ loggedIn: false, isAdmin: false }, { status: 200 });
  }
}
