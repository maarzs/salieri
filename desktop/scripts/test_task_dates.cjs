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

const { nextTaskDate, dayDistance } = load('taskDates');

test('nextTaskDate resolves relative targets and rounds weekdays forward strictly', () => {
  assert.equal(nextTaskDate('2025-03-12', 'today'), '2025-03-12');
  assert.equal(nextTaskDate('2025-03-12', 'tomorrow'), '2025-03-13');
  assert.equal(nextTaskDate('2025-03-12', 'monday'), '2025-03-17');
  assert.equal(nextTaskDate('2025-03-15', 'weekend'), '2025-03-22');
  assert.equal(nextTaskDate('2025-03-16', 'monday'), '2025-03-17');
  assert.equal(nextTaskDate('2025-03-17', 'monday'), '2025-03-24');
  assert.equal(nextTaskDate('2025-03-14', 'weekend'), '2025-03-15');
  assert.equal(nextTaskDate('2025-03-15', 'weekend'), '2025-03-22');
});

test('nextTaskDate handles month, year, leap-day, and DST boundaries', () => {
  assert.equal(nextTaskDate('2024-02-28', 'tomorrow'), '2024-02-29');
  assert.equal(nextTaskDate('2024-02-29', 'tomorrow'), '2024-03-01');
  assert.equal(nextTaskDate('2025-02-28', 'tomorrow'), '2025-03-01');
  assert.equal(nextTaskDate('2025-12-31', 'tomorrow'), '2026-01-01');
  assert.equal(nextTaskDate('2025-03-08', 'tomorrow'), '2025-03-09');
  assert.equal(nextTaskDate('2025-03-09', 'tomorrow'), '2025-03-10');
});

test('dayDistance returns signed civil-day differences across leap and DST dates', () => {
  assert.equal(dayDistance('2024-02-28', '2024-03-01'), 2);
  assert.equal(dayDistance('2024-03-01', '2024-02-28'), -2);
  assert.equal(dayDistance('2025-03-08', '2025-03-10'), 2);
  assert.equal(dayDistance('2025-03-09', '2025-03-09'), 0);
  assert.equal(dayDistance('2025-12-31', '2026-01-01'), 1);
  assert.equal(dayDistance('2025-03-20', '2025-03-17'), -3);
});

test('invalid inputs are returned unchanged or produce zero without throwing', () => {
  const invalid = ['', '2025-02-29', '2025-13-01', '2025-01-32', 'not-a-date', '2025-3-1'];
  for (const value of invalid) {
    assert.equal(nextTaskDate(value, 'tomorrow'), value);
    assert.equal(dayDistance(value, '2025-03-10'), 0);
    assert.equal(dayDistance('2025-03-10', value), 0);
  }
  assert.equal(dayDistance('2025-03-10', '2025-03-10'), 0);
});
