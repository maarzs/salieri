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

const {findItems} = load('plannerSearch');

const board = {
  routines: [],
  tasks: [
    {id:1,title:'Pay rent',done:false,day:'2025-05-01'},
    {id:2,title:'Pay rent',done:true,day:'2025-04-01'},
    {id:3,title:'Rent the van',done:false,day:'2025-05-02'},
    {id:4,title:'Buy milk',done:false,day:'2025-05-03'},
  ],
  alerts: [],
  notes: [{id:10,content:'Monthly rent notes'}],
  reminders: [
    {id:20,kind:'reminder',message:'Pay rent reminder',fire_at:1746070800},
    {id:21,kind:'timer',message:'Pay rent timer',fire_at:1746070800},
  ],
  today: '2025-05-01',
};

test('empty, whitespace and missing boards return nothing', () => {
  assert.deepEqual(findItems(board, ''), []);
  assert.deepEqual(findItems(board, '   '), []);
  assert.deepEqual(findItems(null, 'rent'), []);
  assert.deepEqual(findItems(undefined, 'rent'), []);
});

test('exact and prefix matches rank before substring matches, stably', () => {
  const found = findItems(board, 'rent');
  assert.deepEqual(found.map(item => item.id), [3, 1, 2, 20, 10]);
  assert.equal(found[0].kind, 'Tasks');
  assert.equal(found[4].kind, 'Notes');
});

test('every word must match and matching is case insensitive', () => {
  assert.deepEqual(findItems(board, 'PAY   RENT').map(item => item.id), [1, 2, 20]);
  assert.deepEqual(findItems(board, 'rent milk'), []);
});

test('done tasks and notes are included but timers and empty queries are not', () => {
  assert.ok(findItems(board, 'rent').some(item => item.id === 2));
  assert.ok(!findItems(board, 'rent').some(item => item.id === 21));
});

test('reminder day is local YYYY-MM-DDTHH:mm and results are capped at eight', () => {
  const reminder = findItems(board, 'reminder')[0];
  const date = new Date(1746070800 * 1000);
  const expected = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  assert.equal(reminder.day, expected);
  assert.match(reminder.day, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  const many = Array.from({length: 12}, (_, i) => ({id: 100 + i, title: `note ${i}`, done: false, day: '2025-05-01'}));
  assert.equal(findItems({...board, tasks: many}, 'note').length, 8);
});
