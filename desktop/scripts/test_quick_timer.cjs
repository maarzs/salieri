const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(name) {
  const file = path.join(__dirname, '../src/utils', name + '.ts');
  const {outputText} = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  });
  const exports = {};
  new Function('exports', outputText)(exports);
  return exports;
}

const {parseQuickTimer} = load('quickTimer');

test('parses concise units and labels', () => {
  assert.deepEqual(parseQuickTimer('90s'), {seconds: 90, label: ''});
  assert.deepEqual(parseQuickTimer('1h 15m'), {seconds: 4500, label: ''});
  assert.deepEqual(parseQuickTimer('timer 1:30 tea'), {seconds: 90, label: 'tea'});
  assert.deepEqual(parseQuickTimer('3m30s noodles'), {seconds: 210, label: 'noodles'});
  assert.deepEqual(parseQuickTimer('timer 1 jam 15 menit'), {seconds: 4500, label: ''});
  assert.deepEqual(parseQuickTimer('2 minutes tea'), {seconds: 120, label: 'tea'});
});

test('parses colon durations and verbose unit names', () => {
  assert.deepEqual(parseQuickTimer('2:05'), {seconds: 125, label: ''});
  assert.deepEqual(parseQuickTimer('1:02:03 water'), {seconds: 3723, label: 'water'});
  assert.deepEqual(parseQuickTimer('timer 1:00:00 long focus'), {seconds: 3600, label: 'long focus'});
  assert.deepEqual(parseQuickTimer('1 hour 2 minutes 3 seconds tea'), {seconds: 3723, label: 'tea'});
  assert.deepEqual(parseQuickTimer('2 minutes'), {seconds: 120, label: ''});
});

test('trims labels and enforces the maximum label length', () => {
  assert.deepEqual(parseQuickTimer('30s   stretch'), {seconds: 30, label: 'stretch'});
  const label = 'x'.repeat(80);
  assert.deepEqual(parseQuickTimer(`30s ${label}`), {seconds: 30, label});
  assert.equal(parseQuickTimer(`30s ${label}x`), null);
});

test('enforces range and rejects malformed durations', () => {
  assert.equal(parseQuickTimer('0s'), null);
  assert.equal(parseQuickTimer('-30s'), null);
  assert.equal(parseQuickTimer('86401s'), null);
  assert.deepEqual(parseQuickTimer('86400s'), {seconds:86400,label:''});
  assert.equal(parseQuickTimer('24:00:01'), null);
  assert.equal(parseQuickTimer('1.5h'), null);
  assert.equal(parseQuickTimer('90'), null);
  assert.equal(parseQuickTimer('90 foo'), null);
  assert.equal(parseQuickTimer('1h 2h'), null);
  assert.equal(parseQuickTimer('30m 2h'), null);
  assert.equal(parseQuickTimer('1:60'), null);
  assert.equal(parseQuickTimer('1:99:00'), null);
  assert.equal(parseQuickTimer('2024-02-29'), null);
  assert.equal(parseQuickTimer('1/2/2024'), null);
  assert.equal(parseQuickTimer('timer'), null);
  assert.equal(parseQuickTimer(''), null);
});
