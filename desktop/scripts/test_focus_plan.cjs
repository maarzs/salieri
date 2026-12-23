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

const {presets, validatePlan, planMinutes, describePlan} = load('focusPlan');

test('built-in focus presets are valid and calculate their total time including final breaks', () => {
  assert.deepEqual(validatePlan(presets.classic), {work:25, rest:5, rounds:4});
  assert.deepEqual(validatePlan(presets.sprint), {work:15, rest:3, rounds:2});
  assert.deepEqual(validatePlan(presets.deep), {work:50, rest:10, rounds:2});
  assert.equal(planMinutes(presets.classic), 120);
  assert.equal(planMinutes(presets.sprint), 36);
  assert.equal(planMinutes(presets.deep), 120);
});

test('custom plans accept inclusive bounds and reject malformed or out-of-range values', () => {
  assert.deepEqual(validatePlan({work:1, rest:1, rounds:1}), {work:1, rest:1, rounds:1});
  assert.deepEqual(validatePlan({work:180, rest:60, rounds:8}), {work:180, rest:60, rounds:8});
  for (const raw of [null, undefined, 42, 'focus', [], {}, {work:0,rest:5,rounds:4}, {work:181,rest:5,rounds:4},
    {work:25,rest:0,rounds:4}, {work:25,rest:61,rounds:4}, {work:25,rest:5,rounds:0}, {work:25,rest:5,rounds:9},
    {work:25.5,rest:5,rounds:4}, {work:NaN,rest:5,rounds:4}, {work:'25',rest:5,rounds:4}]) {
    assert.equal(validatePlan(raw), null);
  }
});

test('plan descriptions include the sequence and total minutes', () => {
  assert.equal(describePlan({work:25,rest:5,rounds:4}), '25+5 min × 4 rounds (120 min)');
  assert.equal(describePlan({work:15,rest:3,rounds:2}), '15+3 min × 2 rounds (36 min)');
});
