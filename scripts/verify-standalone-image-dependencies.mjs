import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, relative, resolve } from 'node:path';

const root = realpathSync(process.argv[2] ?? '.next/standalone');
const fromServer = createRequire(resolve(root, 'server.js'));
const fromOptimizer = createRequire(fromServer.resolve('next/dist/server/image-optimizer.js'));
const { dependencies } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function artifactPath(file) {
  const path = relative(root, realpathSync(file));
  if (path.startsWith('..') || isAbsolute(path)) {
    throw new Error(`Image dependency is outside the standalone artifact: ${file}`);
  }
  return path;
}

const nextManifest = fromServer.resolve('next/package.json');
const sharpEntry = fromOptimizer.resolve('sharp');
artifactPath(nextManifest);
artifactPath(sharpEntry);
const next = fromServer(nextManifest).version;
const image = fromOptimizer('sharp');
const sharp = image.versions.sharp;
if (next !== dependencies.next || sharp !== dependencies.sharp ||
    fromServer.resolve('sharp') !== sharpEntry) {
  throw new Error(`Unexpected standalone image dependencies: next=${next}, sharp=${sharp}`);
}

const native = Object.keys(fromOptimizer.cache)
  .filter((file) => file.endsWith('.node') && file.includes('sharp'))
  .map(artifactPath);
if (native.length === 0) throw new Error('No native sharp binding loaded from the standalone artifact');

console.log('Standalone image dependencies', JSON.stringify({
  next, sharp, node: process.version, platform: `${process.platform}-${process.arch}`,
  vips: image.versions.vips, rsvg: image.versions.rsvg, native,
}));
