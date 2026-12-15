// app/api/oshi/[uid]/route.ts
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { isAccountSuspendedError } from '@/lib/accountSuspension';
import { authRejectedResponse, authUnavailableResponse, isAuthRejected, isAuthUnavailable } from '@/lib/activeSession';
import { initializeFirebaseAdmin } from '@/lib/firebase';
import {
  commitOshi,
  isSafeProfileUid,
  readOshiTodayCount,
  readPublicOshiTotal,
  resolveOshiActor,
  visitorCookieOptions,
} from '@/lib/oshiDaily';

initializeFirebaseAdmin();

function oshiJson(body: unknown, status: number, issueVisitorId: string | null) {
  const res = NextResponse.json(body, { status });
  res.headers.set('Cache-Control', 'private, no-store');
  if (issueVisitorId) {
    const options = visitorCookieOptions();
    res.cookies.set({
      ...options,
      value: issueVisitorId,
    });
  }
  return res;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ uid: string }> }
) {
  const { uid } = await context.params;
  if (!uid || !isSafeProfileUid(uid)) {
    return oshiJson({ success: false, error: 'Missing UID' }, 400, null);
  }

  let issueVisitorId: string | null = null;
  try {
    const actor = await resolveOshiActor(req);
    issueVisitorId = actor.issueVisitorId;
    const result = await commitOshi(uid, actor);
    if (!result.ok) {
      if (result.reason === 'self') {
        return oshiJson({ success: false, error: 'self' }, 400, issueVisitorId);
      }
      if (result.reason === 'daily_limit') {
        return oshiJson(
          { success: false, reason: result.reason, todayCount: result.todayCount },
          429,
          issueVisitorId
        );
      }
      if (result.reason === 'ip_limit') {
        return oshiJson({ success: false, reason: result.reason }, 429, issueVisitorId);
      }
      return oshiJson({ success: false, error: 'not_found' }, 404, issueVisitorId);
    }
    return oshiJson(
      { success: true, todayCount: result.todayCount, totalCount: result.totalCount },
      200,
      issueVisitorId
    );
  } catch (error) {
    const unavailable = authUnavailableResponse(error);
    if (unavailable) return unavailable;
    const rejected = authRejectedResponse(error);
    if (rejected) return rejected;
    if (isAccountSuspendedError(error)) {
      return oshiJson({ success: false, error: 'このアカウントは停止されています' }, 403, issueVisitorId);
    }
    console.error('POST oshi error:', error instanceof Error ? error.name : 'error');
    return oshiJson({ success: false, error: 'server_error' }, 500, issueVisitorId);
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ uid: string }> }
) {
  const { uid } = await context.params;
  if (!uid || !isSafeProfileUid(uid)) {
    return oshiJson({ error: 'Missing UID' }, 400, null);
  }

  let oshiCount: number | null;
  try {
    oshiCount = await readPublicOshiTotal(uid);
  } catch (error) {
    console.error('GET oshi total error:', error instanceof Error ? error.name : 'error');
    return oshiJson({ error: 'server_error' }, 500, null);
  }
  if (oshiCount === null) return oshiJson({ error: 'not_found' }, 404, null);
  const total = { oshiCount, totalCount: oshiCount };

  let issueVisitorId: string | null = null;
  try {
    const actor = await resolveOshiActor(req);
    issueVisitorId = actor.issueVisitorId;
    const todayCount = await readOshiTodayCount(actor.actorKey);
    return oshiJson({ ...total, todayCount }, 200, issueVisitorId);
  } catch (error) {
    if (isAuthRejected(error) || isAccountSuspendedError(error)) {
      return oshiJson({ ...total, todayCount: null, todayError: 403 }, 200, null);
    }
    if (isAuthUnavailable(error)) {
      return oshiJson({ ...total, todayCount: null, todayError: 503 }, 200, null);
    }
    console.error('GET oshi today error:', error instanceof Error ? error.name : 'error');
    return oshiJson({ ...total, todayCount: null, todayError: 500 }, 200, issueVisitorId);
  }
}
