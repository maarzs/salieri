import test from 'node:test';
import assert from 'node:assert/strict';
import {Group} from 'three';
import {heldProps,toss} from './props.mjs';
import {pose} from './motion.mjs';
import {gesture} from './gestures.mjs';
import {followThrough} from './follow.mjs';
import {armRig,lowerBody,coffeeCup,wand} from './limbs.mjs';
import {batchFigure} from './forms.mjs';
import {hair} from './hair.mjs';
import {tailoring} from './tailoring.mjs';

test('both sculpts stay compact and bend in place during repeated grips',()=>{
  for(const scientist of [true,false]){
    const body=new Group(),head=new Group();
    body.add(head);
    const {loose,tuft}=hair(head,scientist);
    assert.ok(loose.isGroup && tuft.isGroup && loose!==tuft);
    tailoring(body,scientist);
    if(scientist)coffeeCup(body);else wand(body);
    const arms=[-1,1].map(s=>{
      lowerBody(body,scientist,s);
      return armRig(body,scientist,s);
    });
    batchFigure(body);
    const initial=new Map();
    let triangles=0;
    body.traverse(m=>{
      if(!m.isMesh)return;
      const geo=m.geometry;
      initial.set(m,geo.attributes.position.array);
      triangles+=(geo.index?.count??geo.attributes.position.count)/3;
    });
    // Fiber layers, inset cuffs and eight independently posed fingers.
    assert.ok(triangles<56000 && initial.size<=32,
      `idle model before face: ${triangles} triangles in ${initial.size} meshes`);
    for(let step=0;step<90;step++){
      for(const [i,arm] of arms.entries()){
        const side=i?1:-1;
        arm.goal.set(side*(.55+.35*Math.cos(step/13)),1+.45*Math.sin(step/7),.6);
        arm.bendAt.set(side*.57,.89,.14);
        arm.solve(1,step%2===0,.14);
        assert.ok(arm.hand.position.distanceTo(arm.goal)<1e-6);
      }
      body.traverse(m=>{
        if(!m.isMesh)return;
        const {position,normal}=m.geometry.attributes;
        assert.equal(initial.get(m),position.array);
        if(step===0||position.version>0){
          assert.ok(position.array.every(Number.isFinite));
          if(normal)assert.ok(normal.array.every(Number.isFinite));
        }
      });
    }
  }
});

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

test('rest and greetings retain the two distinct silhouettes',()=>{
  for(let i=0;i<42;i++){
    const age=i/5;
    const scientist=at('scientist','idle',age),maestro=at('maestro','idle',age);
    assert.ok(scientist.nod>0 && maestro.nod<0);
    assert.ok(scientist.smile<maestro.smile && scientist.tilt<maestro.tilt);
    assert.ok(at('scientist','wave',age).armR < at('maestro','wave',age).armR+.07);
  }
  assert.ok(at('scientist','pat',.1).smile<at('scientist','pat',1).smile);
});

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

test('special gestures share the activity clock and settle on time',()=>{
  for(const kind of KINDS){
    for(const special of ['groom','yawn','welcome','admire','proud','puzzled','attend','pout']){
      const duration=['puzzled','attend'].includes(special)?1.5:4;
      const baseline=pose(kind,'idle',0,5);
      for(const age of [0,duration/2,duration,duration+.5]){
        const p={...baseline};
        const touch=gesture(p,kind,'idle',age,5,{special,age});
        if(age===duration/2){
          assert.notDeepEqual(p,baseline,special);
          if(special==='groom'){
            assert.equal(touch.head,kind==='scientist','brush hair or straighten lapel');
            assert.equal(touch.side,1);
          }
          if(special==='yawn')assert.ok(touch.head && touch.side===-1 && p.blink>=.8);
        }else{
          assert.deepEqual(p,baseline);
          assert.equal(touch,undefined);
        }
      }
    }
  }
});

test('idle gestures leave existing prop, desktop and reduced motion poses alone',()=>{
  for(const constraint of [{desk:{}},{seat:true},{held:true},{object:{}},{still:true},{gait:'perch'}]){
    const p=pose('scientist','idle',2,5), before={...p};
    assert.equal(gesture(p,'scientist','idle',2,5,{special:'groom',...constraint}),undefined);
    assert.deepEqual(p,before);
  }
  const p=pose('scientist','idle',2,5),before=p.turn;
  gesture(p,'scientist','idle',2,5,{pose:{grumpy:true,shocked:true}});
  assert.ok(p.turn<before);
});

test('carrying swings hair and legs behind the drag, releasing compresses and settles',()=>{
  for(const dt of [1/60,1/15,.12]){
    const run=followThrough();
    const drag={action:'carry',tilt:1,dt};
    const initial=run(drag);
    for(let i=0;i<Math.ceil(.4/dt);i++)run(drag);
    const trailing=run(drag);
    assert.ok(trailing.swing<initial.swing && trailing.hair<initial.hair);
    const land=run({action:'idle',dt});
    assert.ok(land.squash>0 && land.squash<=.05);
    let hop=0,rest;
    for(let i=0;i<Math.ceil(2/dt);i++){
      rest=run({action:'idle',dt});
      hop=Math.max(hop,rest.hop);
      assert.ok(Object.values(rest).every(Number.isFinite));
    }
    assert.ok(hop>0 && hop<.025);
    assert.ok(Object.values(rest).every(v=>v===0));
  }
});

test('springs reset for reduced motion, pooled rigs and constrained poses',()=>{
  for(const constraint of ['still','snap','desk','seat']){
    const run=followThrough();
    run({action:'carry',tilt:-1,dt:.1});
    const resting=run({action:'idle',dt:.1,[constraint]:true});
    assert.ok(Object.values(resting).every(v=>v===0));
    assert.deepEqual(run({action:'idle',dt:.1}),resting);
  }
});

test('the same sip drives the scientist, conductor and snack props',()=>{
  const props=heldProps(new Group());
  for(const item of ['cup','cake','berry']){
    const resting=props(item,.5,false,0).y;
    const lifted=props(item,2.2,false,1).y;
    assert.ok(lifted>resting+.4);
    assert.equal(props(item,3.65,false,0).y,resting);
    assert.equal(props(item,.5,true,0).y,resting);
  }
  const sip=pose('scientist','perform',2.2,2.2,1);
  assert.ok(sip.nod>pose('scientist','perform',.5,.5,0).nod+.1);
});
