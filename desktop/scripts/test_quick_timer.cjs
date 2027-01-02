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
const {parseQuickCapture} = load('quickCapture');

test('quick planner drafts keep local calendar dates and leave notes alone',()=>{
  const capture=text=>parseQuickCapture(text,new Date(2028,1,28,23,55));
  assert.deepEqual(capture('task call Dad tomorrow'),{kind:'Tasks',title:'call Dad',day:'2028-02-29'});
  assert.deepEqual(capture('tugas beli kopi besok'),{kind:'Tasks',title:'beli kopi',day:'2028-02-29'});
  assert.deepEqual(capture('task dentist 2029-02-29'),{kind:'Tasks',title:'dentist 2029-02-29'});
  assert.deepEqual(capture('note: book a room tomorrow'),{kind:'Notes',title:'book a room tomorrow'});
  assert.deepEqual(capture('catat Senin jam 8'),{kind:'Notes',title:'Senin jam 8'});
  assert.equal(capture('buy bread tomorrow'),null);
});

test('reviewable reminder times roll forward, keeping ambiguous phrases intact',()=>{
  const capture=text=>parseQuickCapture(text,new Date(2026,11,31,23,55));
  assert.equal(capture('remind kettle in 15 minutes').day,'2027-01-01T00:10');
  assert.equal(capture('remind swap water tomorrow at 8:30').day,'2027-01-01T08:30');
  assert.equal(capture('ingatkan minum besok jam 8').day,'2027-01-01T08:00');
  assert.equal(capture('reminder lunch at 12pm').day,'2027-01-01T12:00');
  assert.equal(capture('remind taxi at 12am').day,'2027-01-01T00:00');
  for(const phrase of ['call at 27:88','call at 20pm','go today at 3pm','go Monday at 2pm','call in 0 minutes']){
    assert.deepEqual(capture('remind '+phrase),{kind:'Reminders',title:phrase});
  }
});

test('everyday reminder word order and unsupported weekdays',()=>{
  const capture=text=>parseQuickCapture(text,new Date(2027,0,1,12,15));
  for(const text of ['remind me tomorrow at 8 am to call Sam','remind me to call Sam tomorrow at 8'])
    assert.deepEqual(capture(text),{kind:'Reminders',title:'call Sam',day:'2027-01-02T08:00'});
  assert.deepEqual(capture('ingatkan saya besok jam 8 untuk minum'),{kind:'Reminders',title:'minum',day:'2027-01-02T08:00'});
  assert.deepEqual(capture('remind me in 10 minutes to take a break'),{kind:'Reminders',title:'take a break',day:'2027-01-01T12:25'});
  assert.deepEqual(capture('remind me at 27:30 to call Sam'),{kind:'Reminders',title:'at 27:30 to call Sam'});
  for(const weekday of ['Senin','Selasa','Rabu','Kamis',"Jum'at",'Sabtu','Minggu','lusa'])
    assert.deepEqual(capture('ingatkan minum '+weekday+' jam 8'),{kind:'Reminders',title:'minum '+weekday+' jam 8'});
  assert.deepEqual(capture('note me to you'),{kind:'Notes',title:'me to you'});
});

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

test('accepts polite English and Indonesian timer prefixes', () => {
  assert.deepEqual(parseQuickTimer('set a timer for 10 minutes tea'), {seconds: 600, label: 'tea'});
  assert.deepEqual(parseQuickTimer('start a 30 second timer'), {seconds: 30, label: ''});
  assert.deepEqual(parseQuickTimer('start a 30 second timer stretch'), {seconds: 30, label: 'stretch'});
  assert.deepEqual(parseQuickTimer('please set a timer for 2 minutes'), {seconds: 120, label: ''});
  assert.deepEqual(parseQuickTimer('could you start a 5 minute timer'), {seconds: 300, label: ''});
  assert.deepEqual(parseQuickTimer('could you start a 5 minute timer for tea'), {seconds: 300, label: 'tea'});
  assert.deepEqual(parseQuickTimer('countdown 2m'), {seconds: 120, label: ''});
  assert.deepEqual(parseQuickTimer('timer 5 menit untuk teh'), {seconds: 300, label: 'teh'});
  assert.deepEqual(parseQuickTimer('tolong buatkan timer 20 menit kopi'), {seconds: 1200, label: 'kopi'});
  assert.deepEqual(parseQuickTimer('buat timer 45 detik'), {seconds: 45, label: ''});
});

test('never invents timers from general conversational text', () => {
  assert.equal(parseQuickTimer('i need 5 minutes to finish'), null);
  assert.equal(parseQuickTimer('remind me in 5 minutes'), null);
  assert.equal(parseQuickTimer('set an alarm for 7 minutes'), null);
  assert.equal(parseQuickTimer('please remind me in 10 minutes'), null);
  assert.equal(parseQuickTimer('aku butuh 5 menit untuk selesai'), null);
  assert.equal(parseQuickTimer('set a timer for 10'), null);
  assert.equal(parseQuickTimer('start a timer'), null);
  assert.equal(parseQuickTimer('set a timer for 10 minutes 5'), null);
  assert.equal(parseQuickTimer('5 minutes and'), null);
  assert.equal(parseQuickTimer('5 minutes for'), null);
  assert.equal(parseQuickTimer('5 menit dan'), null);
  assert.equal(parseQuickTimer('countdown 2m 3q'), null);
});

test('chains units with optional and/dan and mixed labels', () => {
  assert.deepEqual(parseQuickTimer('1h and 5m'), {seconds: 3900, label: ''});
  assert.deepEqual(parseQuickTimer('2 min 30 sec stretch'), {seconds: 150, label: 'stretch'});
  assert.deepEqual(parseQuickTimer('1 jam dan 5 menit teh'), {seconds: 3900, label: 'teh'});
  assert.deepEqual(parseQuickTimer('1h 5m 2s stretch'), {seconds: 3902, label: 'stretch'});
  assert.deepEqual(parseQuickTimer('2 min 30 sec for tea'), {seconds: 150, label: 'tea'});
  assert.deepEqual(parseQuickTimer('1h and 5m and'), null);
});

test('rejects malformed or ambiguous prefixed requests', () => {
  assert.equal(parseQuickTimer('please set a timer for 25 hours'), null);
  assert.equal(parseQuickTimer('tolong timer 9999 menit'), null);
  assert.equal(parseQuickTimer('set a timer for 1.5 hours'), null);
  assert.equal(parseQuickTimer('10 minutes 5 minutes tea'), null);
  assert.equal(parseQuickTimer('please remember to call mom'), null);
  assert.equal(parseQuickTimer('set the table for dinner'), null);
});
