// app/api/users/route.ts — 準備完了前は上限付きの旧検索。完了後は 2-gram 候補の部分一致。
import { NextRequest, NextResponse } from 'next/server';

import { filterLegacySearch, getLegacyDirectory } from '@/lib/listing/legacyDirectory';
import { searchListed } from '@/lib/listing/firestoreListing';
import { isListingDirectoryReady } from '@/lib/listing/readiness';
import { matchesSubstring, queryToken } from '@/lib/listing/searchText';
import { getSpotlightSource } from '@/lib/listing/spotlightSource';
import { selectSpotlight } from '@/lib/listing/spotlight';
import { matchesTitleAlias, titleAliases } from '@/lib/titleDictionary';
import { clientKey } from '@/lib/rateLimit';
import { allowDistributed } from '@/lib/rateLimitStore';

export const runtime = 'nodejs';

const PRIVATE = { 'Cache-Control': 'private, no-store' };

function toUser(uid: string, name: string, title: string, photoUrl: string) {
  return {
    uid,
    profile: {
      name,
      title,
      photos: photoUrl ? [{ url: photoUrl }] : [],
    },
  };
}

type SearchRow = { uid: string; name: string; title: string; photoUrl: string };

async function searchResponse(
  rows: SearchRow[],
  direct: SearchRow[],
  aliases: string[],
  truncated: boolean
) {
  const ids = new Set(direct.map(row => row.uid));
  const related = aliases.length
    ? rows.filter(row => !ids.has(row.uid) && matchesTitleAlias(row.title, aliases))
    : [];
  const users = [...direct, ...related].map(row => toUser(row.uid, row.name, row.title, row.photoUrl));
  const recommendations: ReturnType<typeof toUser>[] = [];
  if (!users.length) {
    try {
      const source = await getSpotlightSource();
      const picks = selectSpotlight(source, Date.now(), Math.random);
      for (const row of picks.users.slice(0, 6)) {
        recommendations.push(toUser(row.uid, row.name, row.title, row.photoUrl));
      }
    } catch (error) {
      console.error('紹介ユーザーの取得に失敗しました', error);
    }
  }
  return NextResponse.json({ users, truncated, recommendations }, { headers: PRIVATE });
}

export async function GET(req: NextRequest) {
  const qRaw = new URL(req.url).searchParams.get('q')?.trim() ?? '';
  if (!qRaw) {
    return NextResponse.json({ error: '検索キーワード q が必要です' }, { status: 400, headers: PRIVATE });
  }
  const aliases = titleAliases(qRaw);
  const query = !queryToken(qRaw) && aliases.length ? qRaw.normalize('NFKC') : qRaw;
  if (isListingDirectoryReady() && !queryToken(query)) {
    return NextResponse.json({ error: '2文字以上で検索してください' }, { status: 400, headers: PRIVATE });
  }

  try {
    if (!(await allowDistributed(`search:${clientKey(req.headers)}`, 30, 60_000))) {
      return NextResponse.json(
        { error: 'リクエストが多すぎます。しばらく待ってから再度お試しください。' },
        { status: 429, headers: { ...PRIVATE, 'Retry-After': '60' } }
      );
    }
    if (!isListingDirectoryReady()) {
      const rows = await getLegacyDirectory();
      return searchResponse(rows, filterLegacySearch(rows, query), aliases, false);
    }
    const found = await searchListed(query, aliases);
    const direct = found.rows.filter(row => matchesSubstring(row.searchName, row.searchTitle, query));
    return searchResponse(found.rows, direct, aliases, found.truncated);
  } catch (error) {
    console.error('ユーザー検索エラー:', error);
    return NextResponse.json({ error: 'ユーザー情報の取得に失敗しました' }, { status: 500, headers: PRIVATE });
  }
}
