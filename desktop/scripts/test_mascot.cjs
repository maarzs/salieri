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
    if(id==='../assets/mascots/heads.png')return {default:'heads.png'};
    assert.equal(id,'./focusPlan');
    return load('../utils/focusPlan');
  } }, { filename: file });
  return exports;
}

const { motion } = load('rigMotion');
const { armPose, holdOffset, legPose, reachTo, readingPose, perform, gaitAt } = load('puppet');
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
    drawActivity(ctx, false, activity, time, still, (pen,kind,x,y,size)=>{
      assert.equal(kind,activity);
      assert.ok(size>0);
      pen.drawImage(kind,x,y,size);
    },armPose(false,1,0,0,{activity,time,still}).wrist);
    assert.equal(stack.length, 0);
    assert.equal(ctx.globalAlpha, .76);
    return commands;
  }
  for (const kind of ['pat','poke','wave','coffee','tea','berry','cake','ball']) {
    assert.deepEqual(frame(kind, .18, true), frame(kind, 3, true));
    assert.deepEqual(frame(kind, 2.8), frame(kind, 2.8));
    assert.notDeepEqual(frame(kind, .23), frame(kind, 2.8));
    for (const t of [0,.12,.25,.46,1.99,2,2.12,2.45,3.65,3.99,4]) frame(kind,t);
  }
  assert.ok(frame('ball',2.15).length > frame('ball',1.85).length);
});

const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

test('both sleeves stay joined at the elbow through a wave and still mode holds its pose',()=>{
  for (const male of [true,false]) {
    const wave=(time,still=false)=>armPose(male,1,0,0,{activity:'wave',time,still});
    assert.deepEqual(wave(.1,true),wave(3.9,true));
    const sweep=Array.from({length:60},(_,i)=>wave(1+i/30).wrist.x);
    assert.ok(Math.max(...sweep)-Math.min(...sweep)>18);
    for (let i=0;i<=120;i++) {
      const {shoulder,elbow,wrist,hand}=wave(i/30);
      assert.ok(Math.abs(distance(shoulder,elbow)-46)<1e-6);
      assert.ok(Math.abs(distance(elbow,wrist)-45)<1e-6);
      if(i>=24 && i<=96) assert.equal(hand,'wave');
      if(i===0 || i===120) assert.equal(hand,'rest');
    }
    const bite=armPose(male,1,0,0,{activity:'tea',time:2.4,still:false});
    assert.equal(bite.hand,'grip');
    assert.ok(Math.abs(bite.wrist.x-35-(male?238:235))<10);
    const rimY=bite.wrist.y-(male?21:23)+10-17;
    assert.ok(Math.abs(rimY-(male?198:173))<6);
  }
});

test('inverse kinematics clamps unreachable targets and keeps a consistent elbow bend',()=>{
  const shoulder={x:209,y:225};
  for (const aim of [shoulder,{x:180,y:300},{x:500,y:600}]) {
    for (const side of [-1,1]) {
      const {elbow,wrist}=reachTo(shoulder,aim,side);
      assert.ok(Math.abs(distance(shoulder,elbow)-47)<1e-6);
      assert.ok(Math.abs(distance(elbow,wrist)-47)<1e-6);
      if (aim.x===180) assert.ok(distance(aim,wrist)<1e-6);
    }
  }
});

test('walk lifts one foot during passing and perched knees sit higher',()=>{
  for (const male of [true,false]) for (const side of [-1,1]) {
    const rest=legPose(male,side,0,false);
    const lifted=legPose(male,side,0,false,side);
    assert.ok(rest.ankle.y-lifted.ankle.y>10);
    assert.deepEqual(rest,legPose(male,side,0,false,-side));
    assert.ok(legPose(male,side,0,true).knee.y<rest.knee.y-20);
  }
});

test('reading tracks the turning page and grips stay on the outside edges',()=>{
  for (const male of [false,true]) {
    const base=motion(male,()=>.4)(0,idle);
    const read=time=>({activity:'read',time,still:false});
    assert.ok(perform(base,read(.78)).x<0);
    assert.ok(perform(base,read(1.78)).x>0);
    assert.ok(perform(base,read(2.3)).x<0);
    for(let frame=24;frame<98;frame++){
      const g=read(frame/30);
      const book=readingPose(male,g);
      const pose=perform(base,g);
      assert.ok(pose.y>.85 && pose.nod>5);
      for (const side of [-1,1]) {
        const arm=armPose(male,side,0,0,g);
        assert.equal(arm.hand,'grip');
        assert.ok(arm.elbow.y-arm.shoulder.y>42);
        const dx=arm.wrist.x-book.x,dy=arm.wrist.y-book.y;
        const edge=side*(dx*Math.cos(book.roll)+dy*Math.sin(book.roll));
        assert.ok(Math.abs(edge-book.width-5)<.01);
      }
    }
    const still=time=>({...read(time),still:true});
    assert.deepEqual(readingPose(male,still(.1)),readingPose(male,still(3.9)));
    assert.deepEqual(perform(base,still(.1)),perform(base,still(3.9)));
  }
});

test('gestures return to rest without jumping between frames',()=>{
  for (const male of [false,true]) for (const side of [-1,1]) {
    const rest=armPose(male,side,0,0);
    for (const activity of ['wave','read','tea']) {
      let previous=rest;
      for(let frame=0;frame<=240;frame++){
        const arm=armPose(male,side,0,0,{activity,time:frame/60,still:false});
        assert.ok(distance(previous.wrist,arm.wrist)<8,activity+' wrist at frame '+frame);
        assert.ok(distance(previous.elbow,arm.elbow)<4,activity+' elbow at frame '+frame);
        previous=arm;
      }
      assert.deepEqual(previous,rest);
    }
  }
});

test('each raised shoe moves toward screen left while the supporting shoe moves right',()=>{
  for (const male of [false,true]) for (const side of [-1,1]) {
    const mid=side===1 ? .8 : .4;
    const foot=(t,which)=>{
      const {stride,passing}=gaitAt(t,false);
      return legPose(male,which,stride,false,passing).ankle;
    };
    assert.ok(foot(mid,side).y<foot(mid,-side).y);
    assert.ok(foot(mid+.1,side).x<foot(mid-.1,side).x);
    assert.ok(foot(mid+.1,-side).x>foot(mid-.1,-side).x);
  }
  assert.equal(gaitAt(.5,true).stride,1);
});

test('shoes stay separated through a full gait and return to the starting pose',()=>{
  for (const male of [false,true]) {
    for (let i=0;i<=240;i++) {
      const {stride,passing}=gaitAt(i/60,false);
      const feet=[-1,1].map(side=>legPose(male,side,stride,false,passing).ankle);
      assert.ok(feet[1].x-feet[0].x>34);
      assert.ok(Math.max(feet[0].y,feet[1].y)>=(male?443:451));
    }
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

test('holding an object keeps both hands on the prop beyond the four-second gesture cycle',()=>{
  for(const male of [false,true])for(const side of [-1,1])for(const time of [0,.5,3,4.1,60]){
    const hand=armPose(male,side,0,0,{activity:'hold',time,still:false});
    assert.equal(hand.hand,'grip');
    assert.equal(hand.wrist.x,250+side*48);
    assert.equal(hand.wrist.y,300+holdOffset(time,false));
  }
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
