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
  new Function('exports',outputText)(exports);
  return exports;
}

const {readPins, togglePin, pinnedFirst} = load('chatPins');

test('readPins accepts valid unique positive safe integers up to ten', () => {
  assert.deepEqual(readPins(null), []);
  assert.deepEqual(readPins(''), []);
  assert.deepEqual(readPins('{oops'), []);
  assert.deepEqual(readPins('null'), []);
  assert.deepEqual(readPins('{"id":1}'), []);
  assert.deepEqual(readPins('[]'), []);
  assert.deepEqual(readPins('[3,"4",0,-2,2.5,9007199254740992,1,3,null]'), [3, 1]);
  assert.deepEqual(readPins('[1,2,3,4,5,6,7,8,9,10,11]'), [1,2,3,4,5,6,7,8,9,10]);
});

test('togglePin toggles, prepends, and enforces the limit and validity', () => {
  assert.deepEqual(togglePin([], 5), [5]);
  assert.deepEqual(togglePin([2, 3], 5), [5, 2, 3]);
  assert.deepEqual(togglePin([5, 2, 3], 5), [2, 3]);
  assert.deepEqual(togglePin([1,2,3,4,5,6,7,8,9,10], 11), null);
  assert.deepEqual(togglePin([1,2,3,4,5,6,7,8,9,10], 4), [1,2,3,5,6,7,8,9,10]);
  for (const id of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 9007199254740992]) {
    assert.equal(togglePin([], id), null);
  }
});

test('pinnedFirst uses pin order and leaves remaining thread order intact', () => {
  const threads = [{id: 1, title: 'one'}, {id: 2, title: 'two'}, {id: 3, title: 'three'}];
  assert.deepEqual(pinnedFirst(threads, [3, 1]).map((t) => t.id), [3, 1, 2]);
  assert.deepEqual(pinnedFirst(threads, [9, 2, 2]).map((t) => t.id), [2, 1, 3]);
  assert.deepEqual(pinnedFirst(threads, []).map((t) => t.id), [1, 2, 3]);
  assert.notEqual(pinnedFirst(threads, []), threads);
});
