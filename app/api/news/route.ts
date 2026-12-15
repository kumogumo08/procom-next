// app/api/news/route.ts
import { revalidateTag, unstable_cache } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { db, FieldValue } from "@/lib/firebase-admin";
import { authUnavailableResponse } from "@/lib/activeSession";
import { getLoggedInUid } from "@/lib/session";
import { isAdmin } from "@/lib/isAdmin";

export const runtime = "nodejs";

function toISO(v: any): string | null {
  if (!v) return null;
  if (typeof v === "string") return v;
  if (v?.toDate) return v.toDate().toISOString();
  return null;
}

const loadNews = unstable_cache(async (limit: number) => {
  const snap = await db
    .collection("news")
    .orderBy("date", "desc")
    .limit(limit)
    .get();

  return snap.docs.map((doc) => {
    const data = doc.data();
    if (data.isPublished === false) return null;
    return {
      id: doc.id,
      body: typeof data.body === "string" ? data.body : "",
      date: typeof data.date === "string" ? data.date : "",
      isPublished: true,
      isPinned: !!data.isPinned,
      createdAt: toISO(data.createdAt),
      updatedAt: toISO(data.updatedAt),
    };
  });
}, ["public-news-v1"], { revalidate: 300, tags: ["public-news"] });

const pendingNews = new Map<number, ReturnType<typeof loadNews>>();

export async function GET(req: NextRequest) {
  const raw = new URL(req.url).searchParams.get("limit");
  const count = raw ? Number(raw) : 10;
  const limit = Number.isFinite(count) ? Math.min(500, Math.max(1, Math.floor(count))) : 10;
  const pageSize = limit <= 10 ? 10 : limit <= 50 ? 50 : 500;
  try {
    let pending = pendingNews.get(pageSize);
    if (!pending) {
      pending = loadNews(pageSize).finally(() => pendingNews.delete(pageSize));
      pendingNews.set(pageSize, pending);
    }
    const items = (await pending).slice(0, limit).filter((item) => item !== null);
    return NextResponse.json({ items });
  } catch (error) {
    console.error("GET /api/news error:", error instanceof Error ? error.name : "error");
    return NextResponse.json({ items: [], error: "news_unavailable" }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  let uid: string | null;
  try {
    uid = await getLoggedInUid();
  } catch (err: unknown) {
    const unavailable = authUnavailableResponse(err);
    if (unavailable) return unavailable;
    throw err;
  }
  if (!isAdmin(uid ?? undefined)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 403 });
  }

  const { body, date, isPublished = true, isPinned = false } = await req.json();

  if (!body || !date) {
    return NextResponse.json({ error: "date and body are required" }, { status: 400 });
  }

  const payload = {
    body,
    date,
    isPublished,
    isPinned,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };

  const ref = await db.collection("news").add(payload);
  revalidateTag("public-news");
  return NextResponse.json({ id: ref.id }, { status: 200 });
}
