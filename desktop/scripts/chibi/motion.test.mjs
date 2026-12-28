import test from 'node:test';
import assert from 'node:assert/strict';
import {toss} from './props.mjs';
import {pose} from './motion.mjs';

const KEYS = ['bounce','sway','lean','yaw','tilt','nod','turn','armL','armR','liftL','liftR','legL','legR','stepL','stepR','blink','smile','blush','hair'];
const RANGES = {
  bounce:[-0.6,0.6], sway:[-0.6,0.6], lean:[-1,1], yaw:[-1.5,1.5], tilt:[-1,1], nod:[-1,1], turn:[-1.5,1.5],
  armL:[-0.5,2.6], armR:[-0.5,2.7], liftL:[-0.5,2.6], liftR:[-0.5,2.6],
  legL:[-0.5,1.6], legR:[-0.5,1.6], stepL:[-0.1,1], stepR:[-0.1,1],
  blink:[0,1], smile:[-1,1], blush:[0,1], hair:[-1.5,1.5],
};
const KINDS = ['scientist','maestro'];
const ACTIONS = ['idle','walk','pat','carry','perform','sleep','wave'];
const at = (kind, action, t = 0, clock = t) => pose(kind, action, t, clock);

function check(kind, action, t, clock) {
  const p = pose(kind, action, t, clock);
  assert.deepEqual(Object.keys(p).sort(), [...KEYS].sort(), `${kind}/${action} key set`);
  for (const k of KEYS) {
    assert.equal(typeof p[k], 'number', `${kind}/${action} ${k} number`);
    assert.ok(Number.isFinite(p[k]), `${kind}/${action} ${k} finite: ${p[k]}`);
    const [lo, hi] = RANGES[k];
    assert.ok(p[k] >= lo && p[k] <= hi, `${kind}/${action} ${k}=${p[k]} in [${lo},${hi}]`);
  }
  return p;
}

test('every kind/action returns finite in-range pose across time', () => {
  for (const kind of KINDS)
    for (const action of ACTIONS)
      for (const [t, clock] of [[0,0],[0.25,0.25],[1.1,7.3],[5.7,120.4],[100,9999.9]]) check(kind, action, t, clock);
});

test('deterministic: same inputs give same pose', () => {
  for (const kind of KINDS)
    for (const action of ACTIONS) {
      assert.deepEqual(at(kind, action, 1.37, 42.5), at(kind, action, 1.37, 42.5));
      check(kind, action, 1.37, 42.5);
    }
});

test('actions are distinguishable from each other', () => {
  for (const kind of KINDS) {
    const poses = ACTIONS.map((a) => at(kind, a, 0.6, 3.2));
    for (let i = 0; i < ACTIONS.length; i++)
      for (let j = i + 1; j < ACTIONS.length; j++) {
        const diff = KEYS.some((k) => Math.abs(poses[i][k] - poses[j][k]) > 1e-3);
        assert.ok(diff, `${kind}: ${ACTIONS[i]} vs ${ACTIONS[j]} should differ`);
      }
  }
});

test('idle blinks periodically', () => {
  for (const kind of KINDS) {
    let min = 1, max = 0, sawOpen = false;
    for (let clock = 0; clock < 8; clock += 0.02) {
      const b = check(kind, 'idle', 0, clock).blink;
      min = Math.min(min, b); max = Math.max(max, b);
      if (b < 0.2) sawOpen = true;
    }
    assert.ok(sawOpen, `${kind}: idle eyes open at some point`);
    assert.ok(max > 0.8, `${kind}: idle blinks closed (max ${max})`);
    assert.ok(min < 0.2, `${kind}: idle eyes reopen (min ${min})`);
  }
});

test('walk alternates legs and feet out of phase', () => {
  for (const kind of KINDS) {
    let sawReach = 0, sawLift = 0, legRange = 0, stepRange = 0;
    for (let t = 0; t < 3; t += 0.05) {
      const p = check(kind, 'walk', t, t);
      if (Math.abs(p.legL - p.legR) > 0.15) sawReach++;
      if (Math.abs(p.stepL - p.stepR) > 0.05) sawLift++;
      legRange = Math.max(legRange, Math.abs(p.legL - p.legR));
      stepRange = Math.max(stepRange, Math.abs(p.stepL - p.stepR));
    }
    assert.ok(sawReach > 2, `${kind}: legs alternate`);
    assert.ok(sawLift > 2, `${kind}: feet alternate`);
    assert.ok(legRange > 0.2, `${kind}: leg swing visible (${legRange})`);
    assert.ok(stepRange > 0.05, `${kind}: foot lift visible (${stepRange})`);
  }
});
test('a toss settles in alternating hands and never crosses the eyes',()=>{
  assert.deepEqual(toss(0),toss(4));
  assert.deepEqual(toss(.1,true),toss(2.2,true));
  for(let i=0;i<4;i++){
    const start=toss(i),end=toss(i+1),apex=toss(i+.5);
    assert.equal(start.x,-end.x);
    assert.ok(Math.abs(apex.x)<1e-6 && apex.y>start.y+.32);
    let last=start;
    for(let j=1;j<=120;j++){
      const f=toss(i+j/120);
      assert.ok(f.y<1.56 && f.y>1);
      assert.ok(Math.hypot(last.x-f.x,last.y-f.y,last.z-f.z)<.023);
      assert.ok(Math.abs(last.spin-f.spin)<.04);
      last=f;
    }
  }
});
