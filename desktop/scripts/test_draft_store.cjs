const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(name) {
  const file = path.join(__dirname, '../src/utils', name + '.ts');
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('exports', outputText)(exports);
  return exports;
}

const { restoreDrafts, serializeDrafts } = load('draftStore');
const { ImageDrafts } = load('imageDrafts');

test('attachment decoding is per chat and never restores a stale selection', async () => {
  const images=new ImageDrafts(()=>{});
  let finish;
  const old=images.choose(1,()=>new Promise(resolve=>{finish=resolve;}));
  await images.choose(1,async()=>'new');
  await images.choose(2,async()=>'other chat');
  finish('first');
  await old;
  assert.equal(images.read(1),'new');
  assert.equal(images.read(2),'other chat');
  const pending=images.choose(1,async()=>'pending');
  images.clear(1);
  await pending;
  assert.equal(images.read(1),'');
  assert.equal(new ImageDrafts(()=>{}).read(2),'');
});

test('image drafts are bounded without evicting another chat', async () => {
  const images=new ImageDrafts(()=>{});
  for(let i=1;i<=4;i++)assert.ok(await images.choose(i,async()=>String(i)));
  assert.equal(await images.choose(5,async()=>'5'),false);
  assert.equal(images.read(1),'1');
  images.clear(3);
  assert.ok(await images.choose(5,async()=>'5'));
});

test('restoreDrafts treats legacy null as empty', () => {
  assert.deepEqual([...restoreDrafts(null)], []);
});

test('restoreDrafts ignores malformed and invalid entries', () => {
  const raw = JSON.stringify([
    [0, 'zero'],
    [-1, 'negative'],
    [1.5, 'fraction'],
    ['2', 'string id'],
    [Number.MAX_SAFE_INTEGER + 1, 'unsafe'],
    [3, ''],
    [4, '   \n\t  '],
    [5, 42],
    [6, 'x'.repeat(20001)],
    [7],
    [8, 'kept'],
  ]);
  assert.deepEqual([...restoreDrafts(raw)], [[8, 'kept']]);
  assert.deepEqual([...restoreDrafts('{oops')], []);
  assert.deepEqual([...restoreDrafts('{"not":"an array"}')], []);
});

test('restoreDrafts keeps last 20 entries in insertion order', () => {
  const entries = Array.from({ length: 25 }, (_, i) => [i + 1, `draft ${i + 1}`]);
  const restored = restoreDrafts(JSON.stringify(entries));
  assert.equal(restored.size, 20);
  assert.deepEqual([...restored.keys()], Array.from({ length: 20 }, (_, i) => i + 6));
});

test('serializeDrafts preserves multiline text and round-trips', () => {
  const drafts = new Map([[7, 'first line\nsecond line\n\n  indented']]);
  const raw = serializeDrafts(drafts);
  assert.deepEqual([...restoreDrafts(raw)], [[7, 'first line\nsecond line\n\n  indented']]);
});

test('serializeDrafts limits output to the last 20 entries', () => {
  const drafts = new Map(Array.from({ length: 22 }, (_, i) => [i + 1, `draft ${i + 1}`]));
  const restored = restoreDrafts(serializeDrafts(drafts));
  assert.deepEqual([...restored.keys()], Array.from({ length: 20 }, (_, i) => i + 3));
});
