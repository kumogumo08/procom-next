/** 通信なし。npx tsx scripts/music-check.ts */
import assert from 'node:assert/strict';
import { addBlock, availableBlocks, placementRequiresPro } from '@/lib/blockLayout';
import { hidePhotoBoard } from '@/lib/photoBoardAccess';
import { isProBlock } from '@/lib/proBlocks';
import { MUSIC_THEMES, musicService, musicTrackFields, newMusic, sanitizeMusic, suggestedMusicLabel } from '@/lib/music';

const uid = 'music_owner';
const bucket = 'demo-music';
const path = 'photo-board/music_owner/11111111-2222-4333-8444-555555555555.webp';
const imageUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee`;
const oldLink = { url: 'https://open.spotify.com/track/abc', label: '試聴する' };
const link = { ...oldLink, title: '星の舟' };
const music = { ...newMusic(), artist: 'あ'.repeat(50), description: 'い'.repeat(200), imageUrl, links: Array(5).fill(link) };
const valid = (raw: unknown) => sanitizeMusic(raw, uid, bucket).ok;
const order = ['Bio', 'Music'] as const;
assert(!isProBlock('Music'));
assert.deepEqual(addBlock(order, 'Music'), order);
assert(!availableBlocks(order).includes('Music'));
assert(placementRequiresPro([], [...order, 'X', 'YouTube', 'Facebook', 'Instagram', 'WORKS', 'Calendar', 'BannerLinks']));
assert.deepEqual(hidePhotoBoard({ music, settings: { sectionOrder: order } }), { music, settings: { sectionOrder: order } });
for (const theme of MUSIC_THEMES) assert(valid({ ...music, theme }));
assert(valid({ ...newMusic(), artist: 'アーティスト' }));
for (const patch of [
  { theme: 'unknown' }, { artist: ' ' }, { artist: 'あ'.repeat(51) }, { description: 'い'.repeat(201) },
  { imageUrl: imageUrl.replace(uid, 'another') }, { imageUrl: 'https://example.org/img.png' },
  { links: [null] }, { links: {} }, { links: Array(6).fill(link) },
  { links: [oldLink] }, { links: [{ ...link, title: '  ' }] }, { links: [{ ...link, title: 7 }] },
  { links: [{ ...link, title: 'a'.repeat(101) }] }, { links: [{ ...link, title: 'a\nb' }] },
  { links: [{ ...link, label: 'あ'.repeat(41) }] },
]) assert(!valid({ ...music, ...patch }));
for (const url of ['javascript:alert(1)', 'https://a@example.org', 'http://example.org', '//example.org', 'https://', '']) {
  assert.equal(musicService(url), null);
  assert(!valid({ ...music, links: [{ ...link, url, label: '' }] }));
}
assert(valid({ ...music, links: [{ ...link, title: 'a'.repeat(100), label: '' }] }));
const legacy = { ...music, links: Array.from({ length: 6 }, (_, i) => ({ ...oldLink, url: oldLink.url + i })) };
const save = (links: unknown[], saved: unknown = legacy) => sanitizeMusic({ ...music, links }, uid, bucket, saved);
assert.deepEqual(save(legacy.links), { ok: true, value: legacy });
const oldTitle = Object.freeze({ ...oldLink, label: '星の舟' });
assert.deepEqual(musicTrackFields(oldTitle), { ...link, label: '' });
assert.deepEqual(musicTrackFields(link), link);
assert.deepEqual(musicTrackFields(oldLink), oldLink);
for (const label of ['', 'Spotify', 'Spotifyで聴く', '楽曲をチェックする']) {
  assert.deepEqual(musicTrackFields({ ...oldLink, label }), { url: oldLink.url, label: '' });
}
assert(!valid(legacy));
assert(!save([...legacy.links.slice(1), link]).ok);
assert(!save(Array(6).fill(legacy.links[0])).ok);
assert(!save([{ ...oldLink, url: 'https://example.com/changed' }]).ok);
assert(!save([oldLink], music).ok);
const mixed = [{ ...legacy.links[3], title: '夜明け' }, legacy.links[0], link];
assert.deepEqual(save(mixed), { ok: true, value: { ...music, links: mixed } });
assert(!save(legacy.links, { ...music, links: mixed }).ok);
for (const [host, label] of Object.entries({
  'open.spotify.com': 'Spotify', 'spotify.link': 'Spotify', 'music.apple.com': 'Apple Music',
  'music.youtube.com': 'YouTube Music', 'music.amazon.co.jp': 'Amazon Music', 'music.amazon.com': 'Amazon Music',
  'on.soundcloud.com': 'SoundCloud', 'www.example.com': 'example.com', 'notspotify.com': 'notspotify.com',
  'spotify.com.example.org': 'spotify.com.example.org',
})) assert.equal(musicService(`https://${host}/abc`), label);
for (const [url, label] of Object.entries({
  'https://open.spotify.com/track/1': 'Spotifyで聴く',
  'https://music.apple.com/jp/album/123': 'Apple Musicで聴く',
  'https://itunes.apple.com/jp/album/id123?app=music': 'Apple Musicで聴く',
  'https://itunes.apple.com/jp/album/id123': 'iTunesで購入する',
  'https://music.apple.com/jp/album/123?i=456&app=itunes': 'iTunesで購入する',
  'https://music.youtube.com/watch?v=abc': 'YouTube Musicで聴く',
  'https://music.amazon.co.jp/albums/abc': 'Amazon Musicで聴く',
  'https://on.soundcloud.com/abc': 'SoundCloudで聴く',
  'https://example.org/track': 'example.orgの詳細を見る',
  'https://apple.co/abc': 'apple.coの詳細を見る',
  'https://itunes.apple.com/jp/app/id123': 'itunes.apple.comの詳細を見る',
  'https://itunes.apple.com/jp/album/id123?app=music&app=itunes': 'itunes.apple.comの詳細を見る',
  'https://itunes.apple.com.example.org/album/123?app=itunes': 'itunes.apple.com.example.orgの詳細を見る',
})) {
  const service = musicService(url);
  assert(service);
  assert.equal(suggestedMusicLabel(service), label);
  const action = label === 'iTunesで購入する' ? '購入する' : label.endsWith('詳細を見る') ? '詳細を見る' : '聴く';
  assert.equal(suggestedMusicLabel(service, true), action);
}
assert.deepEqual(sanitizeMusic({ ...music, extra: 'ignored', links: [{ ...link, title: ' 星の舟 ', label: ' 試聴する ' }] }, uid, bucket),
  { ok: true, value: { ...music, links: [link] } });
console.log('music-check ok');
