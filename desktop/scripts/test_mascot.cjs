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
  vm.runInNewContext(outputText, { exports, Image:class {},require: id=>{
    assert.equal(id,'./focusPlan');
    return load('../utils/focusPlan');
  } }, { filename: file });
  return exports;
}

const { motion } = load('rigMotion');
const { perform, gaitAt } = load('puppet');
const { hitsRig, edgePeek, footContacts } = load('mascotRig');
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

test('a parked cursor releases attention without losing the next movement', () => {
  const step = motion(false, () => .4);
  const near = {...idle, x: .64, y: -.29, near: true};
  assert.ok(step(0,near).x > .5);
  for (let n=1;n<80;n++) step(n/20,near);
  const calm = step(4,near);
  assert.ok(!calm.near && !calm.fast && Math.abs(calm.x)<.1 && Math.abs(calm.y)<.05);
  const moved = step(4.1,{...near,x:-.68});
  assert.ok(moved.near && moved.fast && moved.x<-.4);
  assert.equal(step(4.2,{...near,still:true}).fast,false);
  const thinking=step(4.3,{...near,status:'thinking'});
  assert.ok(thinking.curious && thinking.y<-.5);
});

test('a poke earns a side glance without forcing a happy expression',()=>{
  const scientist=motion(false,()=>.4);
  const tap={...idle,near:true,pokeAt:0,pokes:1};
  assert.equal(scientist(.11,tap).shocked,false);
  assert.ok(scientist(.95,tap).x<-.2);
  assert.equal(motion(true,()=>.4)(.11,tap).shocked,true);
  const reaction=male=>motion(male,()=>.4)(.91,{...idle,pokeAt:0,pokes:1});
  assert.ok(reaction(false).x<0 && reaction(true).x>0);
  assert.equal(reaction(false).happy,false);
  assert.equal(reaction(true).happy,false);
});

test('repeated pokes narrow the eyes before a full pout', () => {
  const stages=[1,2,3].map(pokes=>motion(false,()=>.4)(.32,{...idle,pokeAt:0,pokes}));
  assert.deepEqual(stages.map(p=>p.grumpy),[false,false,true]);
  assert.ok(stages[0].closed<stages[1].closed && stages[1].closed<stages[2].closed);
  assert.ok(stages[0].smile>stages[1].smile && stages[1].smile>stages[2].smile);
});

test('a perch peek looks below the ledge, alternates sides and defers to interaction', () => {
  const base=motion(false,()=>.4)(0,idle);
  const left={...base},right={...base};
  assert.equal(edgePeek({...base},.3),false);
  assert.equal(edgePeek(left,2.15),true);
  assert.equal(edgePeek(right,20.15),true);
  assert.ok(left.x<-.7 && right.x>.7 && left.y>.8 && left.nod>base.nod);
  assert.equal(edgePeek({...base,near:true},2.15),false);
  assert.equal(edgePeek({...base,asleep:true},2.15),false);
});

test('footfall cues follow displacement, not frames, and reset between walks', () => {
  const contact=footContacts();
  const {walkSample}=load('../utils/stride');
  for (const direction of [-1,1]) {
    let count=0;
    for(let i=0;i<101;i++) {
      const frame=walkSample(direction*184*.32,0,i/100,1);
      count+=Number(contact(frame.passing));
      assert.equal(contact(frame.passing),false);
    }
    assert.equal(count,2);
    assert.equal(contact(),false);
  }
  contact(-.6);
  contact();
  assert.equal(contact(.8),false);
});

test('a short drag carries momentum and promptly settles after release', () => {
  const {carrySpring}=load('../utils/gestures');
  for(const sign of [-1,1]){
    const move=carrySpring();
    let angle=0;
    for(let t=0;t<=100;t+=10) angle=move(t,1600*sign,true);
    assert.ok(angle*sign>.05 && Math.abs(angle)<=.2);
    for(let t=110;t<=850;t+=10) angle=move(t,0,false);
    assert.ok(Math.abs(angle)<.001);
  }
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

test('food and drink props use the same sip phase as the eyes and mouth',()=>{
  const base=motion(false,()=>.3)(0,idle);
  for(const activity of ['coffee','tea','cake','berry']){
    const pose=(time,still=false)=>perform(base,{activity,time,still});
    assert.equal(pose(.8).sip,0);
    const atMouth=pose(2.25);
    assert.equal(atMouth.sip,1);
    assert.equal(atMouth.closed,1);
    assert.ok(atMouth.jaw>.1);
    assert.equal(pose(3.5).sip,0);
    assert.equal(pose(2.25,true).sip,0);
  }
  assert.equal(perform(base,{activity:'read',time:1,still:false}).sip,0);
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

test('focus restart and late recovery credit one block and preserve the original break deadline',()=>{
  const {beginFocus,advance,restore,todayStats,remaining,toggleFocus} = load('../utils/focus');
  const now = new Date(2026,10,4,11).getTime();
  const minute = 60000;
  const active = {...beginFocus(25,now),taskId:7};
  const raw = JSON.stringify({active,blocks:[]});
  const recovered = restore(raw,now+2*minute);
  assert.equal(remaining(recovered.active,now+2*minute),23*minute);
  const paused = toggleFocus(active,now+minute);
  assert.equal(restore(JSON.stringify({active:paused,blocks:[]}),now+86400000).active.paused,24*minute);
  const atEnd = advance(recovered,active.end);
  assert.equal(atEnd.active.phase,'break');
  assert.equal(atEnd.active.duration,5*minute);
  assert.equal(atEnd.active.taskId,7);
  const late = restore(raw,active.end+minute);
  assert.equal(remaining(late.active,active.end+minute),4*minute);
  const again = restore(JSON.stringify(late),active.end+2*minute);
  assert.equal(again.active.end,active.end+5*minute);
  const expired = restore(JSON.stringify(again),active.end+6*minute);
  assert.equal(expired.active,null);
  assert.equal(todayStats(expired,now).minutes,25);
  assert.equal(todayStats(expired,now+86400000).minutes,0);
  assert.equal(restore(raw,active.end+7*minute).active,null);
  assert.equal(restore('broken storage',now).blocks.length,0);
});

test('weekDays: local midnight boundaries, sorting, and routine counts', () => {
  const { weekDays } = load('../utils/week');
  const today = new Date(2024, 0, 10, 0, 0);
  const days = weekDays([
        { end: new Date(2024, 0, 9, 23, 59).getTime(), minutes: 5 },
        { end: new Date(2024, 0, 10, 0, 0).getTime(), minutes: 60 },
        { end: new Date(2024, 0, 10, 0, 1).getTime(), minutes: 10 }
      ],
      today,
      [
        { id: 1, title: 'Alpha', week: [true, true, true, true, true, true, true] },
        { id: 2, title: 'Beta', week: [false, null, true, false, null, true, false] }
      ]);

  assert.equal(days.length, 7);
  assert.deepEqual(Array.from(days,d => d.iso), [
    '2024-01-04', '2024-01-05', '2024-01-06', '2024-01-07',
    '2024-01-08', '2024-01-09', '2024-01-10'
  ]);
  assert.equal(days[5].minutes, 5);
  assert.equal(days[6].minutes, 70);
  assert.equal(days[6].scheduled, 2);
  assert.equal(days[6].completedRoutines, 1);
});

test('weekDays: null not scheduled vs pending vs missed', () => {
  const { weekDays } = load('../utils/week');
  const today = new Date(2024, 0, 10, 12, 0);
  const days = weekDays([],
    today,
    [
      { id: 1, title: 'Null', week: [null, null, null, null, null, null, null] },
      { id: 2, title: 'Pending', week: [false, false, false, false, false, false, false] },
      { id: 3, title: 'Missed', week: [false, false, false, false, false, false, false] }
    ]);

  const nullRow = days[6].routineRows.find(r => r.title === 'Null');
  const pendingRow = days[6].routineRows.find(r => r.title === 'Pending');
  const missedRow = days[0].routineRows.find(r => r.title === 'Missed');

  assert.equal(nullRow.status, 'not scheduled');
  assert.equal(pendingRow.status, 'pending');
  assert.equal(missedRow.status, 'missed');
  assert.equal(days[6].scheduled, 2);
  assert.equal(days[6].completedRoutines, 0);
});

test('reaction particles respect still mode, timelines and canvas isolation', () => {
  const {drawActivity} = load('petActivity');
  function frame(activity, time, still = false) {
    const commands = [], stack = [];
    const ctx = new Proxy({
      globalAlpha: .76,
      save() { stack.push(this.globalAlpha); },
      restore() { this.globalAlpha = stack.pop(); },
    }, {
      get(target, key) {
        if (key in target) return target[key];
        return (...args) => {
          assert.ok(args.every(v => typeof v !== 'number' || Number.isFinite(v)));
          commands.push([key, ...args]);
        };
      },
      set(target, key, value) {
        if (key === 'globalAlpha') assert.ok(value >= 0 && value <= 1.000001, key);
        target[key] = value;
        return true;
      }
    });
    drawActivity(ctx, false, activity, time, still);
    assert.equal(stack.length, 0);
    assert.equal(ctx.globalAlpha, .76);
    return commands;
  }
  for (const kind of ['music','nap','poke']) {
    assert.deepEqual(frame(kind, .18, true), frame(kind, 3, true));
    assert.deepEqual(frame(kind, 2.8), frame(kind, 2.8));
    assert.notDeepEqual(frame(kind, .23), frame(kind, 2.8));
    for (const t of [0,.12,.25,.46,1.99,2,2.12,2.45,3.65,3.99,4]) frame(kind,t);
  }
});

test('walking preview is periodic and the seated preview keeps both feet down',()=>{
  for(let i=0;i<60;i++){
    const t=i/60;
    assert.ok(Math.abs(gaitAt(t,false).stride-gaitAt(t+.8,false).stride)<1e-10);
    assert.equal(gaitAt(t,true).passing,0);
  }
});

test('reading scans each page and respects still mode',()=>{
  for (const male of [false,true]) {
    const base=motion(male,()=>.4)(0,idle);
    const read=time=>({activity:'read',time,still:false});
    assert.ok(perform(base,read(.78)).x<0);
    assert.ok(perform(base,read(1.78)).x>0);
    assert.ok(perform(base,read(2.3)).x<0);
    const still=time=>({activity:'read',time,still:true});
    assert.deepEqual(perform(base,still(.1)),perform(base,still(3.9)));
  }
});

test('the end of a gesture restores the resting pose',()=>{
  const base=motion(false,()=>.4)(0,idle);
  for(const activity of ['wave','tea','read','cake']){
    assert.deepEqual({...perform(base,{activity,time:4,still:false})},{...base});
  }
});

test('a planned gesture suppresses the independent idle stretch',()=>{
  const sample=motion(false,()=>.3);
  for(const time of [0,7.1,8.4]) assert.equal(sample(time,{...idle,engaged:true}).reach,0);
});

test('multi-round plans never count unattended rounds, even after restart',()=>{
  const {startPlan,advance,restore,toggleFocus}=load('../utils/focus');
  const min=60000;
  const first=startPlan({work:15,rest:3,rounds:2},0,45);
  const log={active:first,blocks:[]};
  const rest=advance(log,15*min);
  assert.equal(rest.active.phase,'break');
  assert.equal(rest.active.end,18*min);
  const waited=advance(rest,18*min);
  assert.equal(waited.active.round,2);
  assert.equal(waited.active.waiting,true);
  assert.equal(waited.active.paused,15*min);
  assert.equal(waited.active.taskId,45);
  for(const snapshot of [log,rest,waited]){
    const wake=restore(JSON.stringify(snapshot),500*min);
    assert.equal(wake.blocks.length,1);
    assert.equal(wake.active.paused,15*min);
    const resumed=toggleFocus(wake.active,501*min);
    assert.equal(resumed.end,516*min);
    const done=advance({...wake,active:resumed},530*min);
    assert.equal(done.blocks.length,2);
    assert.equal(done.active,null);
  }
  const corrupt=restore(JSON.stringify({...log,active:{...first,round:999}}),60*min);
  assert.equal(corrupt.active,null);
  assert.equal(corrupt.blocks.length,1);
});

test('a landing settles and a pout clears even when the last poke count stays high',()=>{
  const pose=motion(false,()=>.35);
  for(let i=0;i<180;i++){
    const p=pose(i/30,{...idle,drag:i<10?1:0,pokeAt:0,pokes:4});
    assert.ok(Number.isFinite(p.angle+p.lag+p.rise+p.nod));
    if(i===16)assert.ok(p.grumpy);
    if(i>120)assert.equal(p.grumpy,false);
  }
});
