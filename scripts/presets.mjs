import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const base = new URL('../presets/', import.meta.url);
const index = new URL('index.json', base);
const items = JSON.parse(readFileSync(index, 'utf8'));
const files = new Set();
let elements = 0;
assert(Array.isArray(items) && items.length > 0);
for (const item of items) {
  assert.match(item.id, /^[a-z0-9-]+$/);
  assert(item.kind && item.name && item.note, item.id);
  item.file = 'scenes/' + item.id + '.json';
  assert(!files.has(item.file), item.id);
  files.add(item.file);
  const source = readFileSync(new URL(item.file, base));
  const scene = JSON.parse(source.toString('utf8'));
  assert.equal(scene.version, 1);
  assert(Array.isArray(scene.elements));
  item.elements = scene.elements.length;
  elements += item.elements;
  item.sha256 = createHash('sha256').update(source).digest('hex');
}
const actual = readdirSync(new URL('scenes/', base))
  .filter((f) => f.endsWith('.json'))
  .map((f) => 'scenes/' + f);
assert.deepEqual([...files].sort(), actual.sort(), '请同步场景文件与预设索引');
const json = JSON.stringify(items, null, 2) + '\n';
if (process.argv.includes('--check')) {
  assert.equal(readFileSync(index, 'utf8'), json, '预设有改动，请运行 npm run presets:index');
} else {
  writeFileSync(index, json);
}
console.log(items.length + ' 套预设，' + elements + ' 个元素');
