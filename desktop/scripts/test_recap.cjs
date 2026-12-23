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

const {weekRecap}=load('weekRecap');

const at = (y, m, d, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();

test('recap sums trailing seven local days and the previous window', () => {
  const today = new Date(2025, 2, 15, 9, 30);
  const blocks = [
    {end: at(2025, 3, 15, 8), minutes: 30},
    {end: at(2025, 3, 15, 8, 40), minutes: 10},
    {end: at(2025, 3, 12, 23), minutes: 60},
    {end: at(2025, 3, 9, 0, 0), minutes: 45},
    {end: at(2025, 3, 8, 23, 59), minutes: 35},
  ];
  const r = weekRecap(blocks, today);
  assert.equal(r.total, 145);
  assert.equal(r.count, 4);
  assert.equal(r.average, 36);
  assert.equal(r.previous, 35);
  assert.equal(r.bestMinutes, 60);
  assert.equal(r.best.getFullYear(), 2025);
  assert.equal(r.best.getMonth(), 2);
  assert.equal(r.best.getDate(), 12);
});

test('recap ignores invalid, future and non-positive blocks', () => {
  const today = new Date(2025, 5, 10, 12);
  const blocks = [
    null,
    {end: at(2025, 6, 10, 8), minutes: 0},
    {end: at(2025, 6, 10, 8), minutes: -15},
    {end: at(2025, 6, 10, 8), minutes: NaN},
    {end: at(2025, 6, 10, 8), minutes: 20},
    {end: at(2025, 6, 11, 8), minutes: 50},
    {end: at(2025, 6, 10, 9), minutes: Infinity},
  ];
  const r = weekRecap(blocks, today);
  assert.equal(r.total, 20);
  assert.equal(r.count, 1);
  assert.equal(r.average, 20);
  assert.equal(r.bestMinutes, 20);
  assert.equal(r.best.getDate(), 10);
});

test('recap rounds averages to the nearest minute and prefers the most recent tie', () => {
  const today = new Date(2025, 0, 10, 12);
  const blocks = [
    {end: at(2025, 1, 10, 10), minutes: 15},
    {end: at(2025, 1, 9, 10), minutes: 15},
    {end: at(2025, 1, 8, 10), minutes: 10},
  ];
  const r = weekRecap(blocks, today);
  assert.equal(r.count, 3);
  assert.equal(r.average, 13);
  assert.equal(r.bestMinutes, 15);
  assert.equal(r.best.getDate(), 10);
});

test('recap remains correct across a DST transition', () => {
  const today = new Date(2025, 2, 14, 12);
  const blocks = [
    {end: at(2025, 3, 10, 0, 30), minutes: 30},
    {end: at(2025, 3, 9, 23, 30), minutes: 25},
  ];
  const r = weekRecap(blocks, today);
  assert.equal(r.total, 55);
  assert.equal(r.count, 2);
  assert.equal(r.average, 28);
  assert.equal(r.bestMinutes, 30);
  assert.equal(r.best.getMonth(), 2);
  assert.equal(r.best.getDate(), 10);
  assert.equal(r.previous, 0);
});

test('recap of no blocks is empty', () => {
  const r = weekRecap([], new Date(2025, 0, 1, 12));
  assert.deepEqual(r, {total:0,count:0,average:0,previous:0,best:null,bestMinutes:0});
});
