import assert from 'node:assert/strict';
import { COUNTDOWN_THEMES, COUNTDOWN_IDS, countdownUrl, remainingSeconds, toJst, toUtc, validateCountdowns } from '@/lib/countdown';
import { hidePhotoBoard, sectionOrderForPhotoBoardSave } from '@/lib/photoBoardAccess';
import { availableBlocks, editBlockPlacement } from '@/lib/blockLayout';

const startsAt = toUtc('2027-01-01T00:00');
assert.equal(startsAt, '2026-12-31T15:00:00.000Z');
assert.equal(toJst(startsAt), '2027-01-01T00:00');
assert.equal(toUtc('2027-02-29T10:00'), '');
assert.equal(remainingSeconds(1001, 0), 2);
assert.equal(remainingSeconds(1001, 1000), 1);
assert.equal(remainingSeconds(1001, 1001), 0);
assert.equal(remainingSeconds(1001, 2000), 0);
const item = { title: 'あ'.repeat(50), description: 'い'.repeat(150), startsAt };
const items = Object.fromEntries(COUNTDOWN_IDS.map(id => [id, item]));
assert.equal(validateCountdowns(items, COUNTDOWN_IDS), null);
for (const theme of COUNTDOWN_THEMES) {
  assert.equal(validateCountdowns({ ...items, Countdown2: { ...item, theme } }, COUNTDOWN_IDS), null);
}
assert.ok(validateCountdowns({ ...items, Countdown: { ...item, theme: 'unknown' } }, COUNTDOWN_IDS));
assert.ok(validateCountdowns({ ...items, Countdown4: item }, COUNTDOWN_IDS));
assert.ok(validateCountdowns({}, COUNTDOWN_IDS));
for (const patch of [{ title: ' ' }, { title: item.title + 'a' }, { description: item.description + 'a' },
  { startsAt: '' }, { startsAt: '2027-01-01T00:00' }, { url: 'javascript:alert(1)' }]) {
  assert.ok(validateCountdowns({ ...items, Countdown: { ...item, ...patch } }, COUNTDOWN_IDS));
}
assert.equal(countdownUrl('//example.com'), '');
assert.equal(countdownUrl('https://example.com'), 'https://example.com/');
assert.equal(availableBlocks(COUNTDOWN_IDS).some(id => id.startsWith('Countdown')), false);
const settings = { sectionOrder: ['Bio', ...COUNTDOWN_IDS], blockLayoutVersion: 1 };
const removed = editBlockPlacement(settings, { op: 'remove', block: 'Countdown2' });
assert.deepEqual(removed?.sectionOrder, ['Bio', 'Countdown', 'Countdown3']);
assert.deepEqual(hidePhotoBoard({ settings, countdowns: items }), { settings: { ...settings, sectionOrder: ['Bio'] } });
assert.deepEqual(sectionOrderForPhotoBoardSave(['Bio'], settings.sectionOrder, false), ['Bio']);
assert.deepEqual(sectionOrderForPhotoBoardSave(settings.sectionOrder, ['Bio'], false), settings.sectionOrder);
console.log('countdown-check ok');
