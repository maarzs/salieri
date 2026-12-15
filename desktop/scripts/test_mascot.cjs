const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');

function load(name) {
  const file = path.join(__dirname, '../src/components', name + '.ts');
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports }, { filename: file });
  return exports;
}

const { motion } = load('rigMotion');
const { hitsRig } = load('mascotRig');
const idle = { x: 0, y: 0, near: false, drag: 0, pokes: 0, pokeAt: -100,
  status: 'idle', mood: 'neutral', still: false };

test('gaze leads head rotation, followed by damped hair motion', () => {
  const step = motion(false, () => .3);
  step(0, idle);
  const a = step(.05, { ...idle, x: .95 });
  assert.ok(a.x > .5 && a.angle > 0 && a.lag < a.angle);
  const stretch = step(7.1, idle);
  const peak = step(8.4, idle);
  assert.ok(peak.reach > stretch.reach && peak.closed === 1);
});

test('sleep, surprise, irritation and a return to rest', () => {
  const step = motion(true, () => .5);
  assert.ok(step(0, { ...idle, status: 'sleeping' }).closed > .94);
  const poke = step(.12, { ...idle, pokes: 3, pokeAt: .05 });
  assert.ok(poke.grumpy && poke.shocked);
  for (let t = .16; t < .86; t += .04) step(t, idle);
  assert.ok(step(.86, idle).closed < .01);
  assert.equal(step(2.5, idle).grumpy, false);
});

test('speech shape and silence control jaw, reduced motion holds one pose', () => {
  const step = motion(false);
  const speak = { ...idle, status: 'speaking', level: .8, shape: 'wide' };
  const wide = step(0, speak);
  assert.ok(wide.jaw > .9 && wide.shape === 'wide');
  assert.ok(step(.12, { ...speak, shape: 'closed' }).jaw < .08);
  const a = step(1, { ...speak, still: true });
  const b = step(10, { ...speak, level: .1, still: true });
  assert.deepEqual(a, b);
  assert.equal(a.fast, false);
});

test('hit region reads the current alpha using canvas to CSS scale', () => {
  let opaque = true;
  const canvas = {
    width: 500, height: 500,
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 200, height: 200 }),
    getContext: () => ({getImageData(x, y) {
      assert.deepEqual([x, y], [250, 125]);
      return {data: [0, 0, 0, opaque ? 255 : 0]};
    }}),
  };
  const root = { querySelector: () => canvas };
  assert.ok(hitsRig(root, 110, 70));
  opaque = false;
  assert.equal(hitsRig(root, 110, 70), false);
  assert.equal(hitsRig(root, 220, 70), false);
});

test('media sway yields to reduced motion', () => {
  const normal = motion(false)(.26, {...idle, status:'music'});
  const still = motion(false)(.26, {...idle,status:'music',still:true});
  assert.ok(normal.angle > .02);
  assert.equal(still.angle,0);
});

test('focus uses absolute time, pauses, resumes and expires', () => {
  const { beginFocus, remaining, toggleFocus, clock } = load('../utils/focus');
  const block = beginFocus(25, 100);
  assert.equal(clock(remaining(block, 100)), '25:00');
  const paused = toggleFocus(block, 60100);
  assert.equal(clock(remaining(paused, 9999999)), '24:00');
  const running = toggleFocus(paused, 9999999);
  assert.equal(remaining(running,9999999), 24*60000);
  assert.equal(clock(remaining(running, running.end + 20000)), '00:00');
  assert.equal(beginFocus(5, 0, 'break').duration, 300000);
});
