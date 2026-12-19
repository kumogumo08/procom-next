import 'server-only';

import { unstable_cache } from 'next/cache';

import type { DocumentData } from 'firebase-admin/firestore';

import { db } from '@/lib/firebase-admin';
import { positiveMillis } from '@/lib/profileContent';

import { isSpotlightExcluded } from '@/lib/spotlightModeration';

import { readLegacyDirectory } from './legacyDirectory';
import { getCachedListingPageCount } from './firestoreListing';
import { LISTING_PAGE_SIZE } from './engine';
import { LISTING_CACHE_TAG } from './listingCache';
import { isListingDirectoryReady } from './readiness';
import {
  SPOTLIGHT_SOURCE_MAX,
  SPOTLIGHT_SOURCE_REVALIDATE_SECONDS,
  spotlightSourceStart,
  toSpotlightCandidate,
  type SpotlightCandidate,
} from './spotlight';

const PROFILES = 'publicProfiles';

function listedCandidate(uid: string, data: DocumentData): SpotlightCandidate | null {
  const sortAtMs = typeof data.sortAtMs === 'number' ? data.sortAtMs : 0;
  return toSpotlightCandidate({
    uid,
    name: typeof data.name === 'string' ? data.name : '',
    title: typeof data.title === 'string' ? data.title : '',
    photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : '',
    createdAtMs: data.missingCreatedAt === true ? null : positiveMillis(sortAtMs),
    contentUpdatedAtMs: positiveMillis(data.contentUpdatedAtMs),
    isPublic: true,
  });
}

async function readListedSpotlightSource(hour: number): Promise<SpotlightCandidate[]> {
  const upperSeq = (await getCachedListingPageCount()) * LISTING_PAGE_SIZE;
  const start = spotlightSourceStart(hour, upperSeq);
  const photos = db.collection(PROFILES).where('hasPhoto', '==', true);
  let docs;
  if (start === null) {
    docs = (await photos.limit(SPOTLIGHT_SOURCE_MAX).get()).docs;
  } else {
    const ordered = photos.orderBy('seq');
    docs = (await ordered.startAt(start).limit(SPOTLIGHT_SOURCE_MAX).get()).docs;
    const remaining = SPOTLIGHT_SOURCE_MAX - docs.length;
    if (remaining > 0) {
      const wrapped = await ordered.startAt(1).endBefore(start).limit(remaining).get();
      docs = [...docs, ...wrapped.docs];
    }
  }
  const candidates: SpotlightCandidate[] = [];
  for (const doc of docs) {
    if (isSpotlightExcluded(doc.get('spotlightOff'))) continue;
    const candidate = listedCandidate(doc.id, doc.data());
    if (candidate) candidates.push(candidate);
  }
  return candidates;
}

export async function readLegacySpotlightSource(): Promise<SpotlightCandidate[]> {
  const rows = await readLegacyDirectory();
  const candidates: SpotlightCandidate[] = [];
  for (const row of rows) {
    if (isSpotlightExcluded(row.spotlightOff)) continue;
    const candidate = toSpotlightCandidate({
      uid: row.uid,
      name: row.name,
      title: row.title,
      photoUrl: row.photoUrl,
      createdAtMs: positiveMillis(row.createdAtMs),
      contentUpdatedAtMs: positiveMillis(row.contentUpdatedAtMs),
      isPublic: true,
    });
    if (candidate) candidates.push(candidate);
  }
  return candidates;
}

const getListedSpotlightSource = unstable_cache(readListedSpotlightSource, ['spotlight-source-listed-v3'], {
  revalidate: SPOTLIGHT_SOURCE_REVALIDATE_SECONDS,
  tags: [LISTING_CACHE_TAG],
});

const getLegacySpotlightSource = unstable_cache(readLegacySpotlightSource, ['spotlight-source-legacy-v2'], {
  revalidate: SPOTLIGHT_SOURCE_REVALIDATE_SECONDS,
  tags: [LISTING_CACHE_TAG],
});

/** 画像ありの公開プロフィール。ページ表示のたびに Firestore は読まない。 */
export async function getSpotlightSource(): Promise<SpotlightCandidate[]> {
  if (!isListingDirectoryReady()) return getLegacySpotlightSource();
  return getListedSpotlightSource(Math.floor(Date.now() / (SPOTLIGHT_SOURCE_REVALIDATE_SECONDS * 1000)));
}
