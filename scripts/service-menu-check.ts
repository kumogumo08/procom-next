/** 通信なし。npx tsx scripts/service-menu-check.ts */
import assert from 'node:assert/strict';
import { addBlock, availableBlocks } from '@/lib/blockLayout';
import { hidePhotoBoard, sectionOrderForPhotoBoardSave } from '@/lib/photoBoardAccess';
import { photoBoardGcAction, removedPhotoBoardImagePaths } from '@/lib/photoBoard';
import { isProBlock } from '@/lib/proBlocks';
import {
  SERVICE_THEMES, newService, suggestedServiceButton, servicePrice, sanitizeServiceMenu,
} from '@/lib/serviceMenu';

const uid = 'menu_owner';
const bucket = 'demo-menu';
const path = 'photo-board/menu_owner/11111111-2222-4333-8444-555555555555.webp';
const imageUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee`;
const item = { ...newService(), name: 'アイコン制作', imageUrl, price: 'from' as const, amount: '5000' };
const menu = { theme: 'SIMPLE', items: [item] };
const valid = (raw: unknown) => sanitizeServiceMenu(raw, uid, bucket).ok;

assert(isProBlock('ServiceMenu'));
const order = ['Bio', 'ServiceMenu'];
assert.deepEqual(addBlock(order, 'ServiceMenu'), order);
assert(!availableBlocks(order).includes('ServiceMenu'));
assert.deepEqual(hidePhotoBoard({ serviceMenu: menu, settings: { sectionOrder: order } }), { settings: { sectionOrder: ['Bio'] } });
assert.deepEqual(sectionOrderForPhotoBoardSave(order, ['Bio'], false), order);
for (const theme of SERVICE_THEMES) assert(valid({ theme, items: Array(10).fill(item) }));
assert(!valid({ ...menu, theme: 'unknown' }));
assert(!valid({ ...menu, items: Array(11).fill(item) }));
assert(!valid({ ...menu, items: [] }));
assert(valid({ ...menu, items: [{ name: 'あ'.repeat(50), description: 'い'.repeat(200) }] }));
for (const invalid of [
  { name: ' ' }, { name: 'あ'.repeat(51) }, { description: 'い'.repeat(201) },
  { status: 'invalid' }, { price: 'invalid' }, { amount: '-1' }, { amount: '1.25' }, { amount: '' },
  { imageUrl: imageUrl.replace('menu_owner', 'other') }, { imageUrl: 'https://example.org/image' },
  ...['javascript:alert(1)', 'https://x@example.org', 'http://example.org', '//example.org', 'https://'].map(url => ({ url })),
]) assert(!valid({ ...menu, items: [{ ...item, ...invalid }] }));
for (const [domain, name] of Object.entries({
  'coconala.com': 'ココナラ', 'crowdworks.jp': 'クラウドワークス', 'www.lancers.jp': 'ランサーズ',
  'skima.jp': 'SKIMA', 'skeb.jp': 'Skeb',
})) assert.equal(suggestedServiceButton(`https://${domain}/creator`), `${name}で依頼する`);
for (const domain of ['example.org', 'skeb.jp.example.org', 'notskeb.jp']) {
  assert.equal(suggestedServiceButton(`https://${domain}/`), '依頼する');
}
assert.equal(servicePrice(item), '5,000円〜');
assert.equal(servicePrice({ ...item, price: 'fixed' }), '5,000円');
assert.equal(servicePrice({ ...item, price: 'hidden' }), '');
assert.equal(servicePrice({ ...item, price: 'consult' }), '要相談');
assert.deepEqual(removedPhotoBoardImagePaths(menu, undefined, uid, bucket), [path]);
assert.equal(photoBoardGcAction(uid, path, undefined, bucket, undefined, menu), 'referenced');
assert.equal(photoBoardGcAction(uid, path, undefined, bucket, menu, undefined), 'referenced');
assert.equal(photoBoardGcAction(uid, path, undefined, bucket, undefined, { items: [newService()] }), 'orphan');
console.log('service-menu-check ok');
