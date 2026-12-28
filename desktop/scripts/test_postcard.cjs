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

const { wrapCaption, postcardName } = load('postcard');

const measure = (line) => Array.from(line).length * 10;

test('caption wraps at word boundaries and ellipsizes overflow', () => {
  const lines = wrapCaption('hello wonderful world of postcards', 120, measure, 2);
  assert.equal(lines.length, 2);
  assert.ok(lines.every((line) => measure(line) <= 120));
  assert.ok(lines[1].endsWith('\u2026'));
});

test('caption preserves deliberate line breaks', () => {
  const lines = wrapCaption('first line\nsecond line', 500, measure, 4);
  assert.deepEqual(lines, ['first line', 'second line']);
});

test('caption breaks long words between code points', () => {
  const lines = wrapCaption('averyveryverylongword', 60, measure, 3);
  assert.ok(lines.length <= 3);
  assert.ok(lines.every((line) => measure(line) <= 60));
});

test('caption keeps unicode code points intact', () => {
  const text = '😀😀😀😀';
  const lines = wrapCaption(text, 20, measure, 2);
  assert.deepEqual(lines,['😀😀','😀😀']);
  assert.deepEqual(wrapCaption('abc\ndef',30,measure,1),['ab…']);
  assert.ok(lines.every((line) => measure(line) <= 20));
});

test('caption enforces the 200 code point bound', () => {
  const text = 'x'.repeat(250);
  const lines = wrapCaption(text, 500, measure, 10);
  const total = Array.from(lines.join('')).length;
  assert.ok(total <= 200);
});

test('postcard filename is Windows safe and date prefixed', () => {
  const date = new Date(2025, 2, 9, 12, 0, 0);
  const name = postcardName('Salieri: The "Great"', date);
  assert.ok(name.startsWith('2025-03-09-Salieri-'));
  assert.ok(name.endsWith('.png'));
  assert.ok(!/[<>:"/\\|?*]/.test(name));
});

test('postcard filename omits empty character names', () => {
  const date = new Date(2025, 2, 9, 12, 0, 0);
  assert.equal(postcardName('   ', date), '2025-03-09-Salieri.png');
});

test('postcard filename does not end with trailing dots or spaces', () => {
  const date = new Date(2025, 2, 9, 12, 0, 0);
  const name = postcardName('Ash...', date);
  assert.ok(name.endsWith('.png'));
  assert.ok(!/ [.]png$/.test(name));
});
