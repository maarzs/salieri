import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3, Group, Vector3} from 'three';
import {batchFigure} from './forms.mjs';
import {makeViolin} from './violin.mjs';
import {bowDistance, violinPlayer} from './bowing.mjs';
import {makeMusicBox} from './musicBox.mjs';

test('clockwork lid, spindle and key follow media time and respect Still',()=>{
  const {root,left,right,update}=makeMusicBox(new Group());
  const [lid,spindle,key]=root.children.filter(c=>c.isGroup);
  assert.ok(left.x<0 && right.x>0 && left.z>0 && right.z>0);
  assert.ok(key.position.z>.28,'key must stand proud of the front panel');
  update({},0,false);
  assert.equal(spindle.visible,false);
  update({},1.1,false);
  assert.ok(lid.rotation.x < -1.4 && spindle.visible);
  const pose=()=>[lid.rotation.x,spindle.scale.y,key.rotation.z];
  const first=pose();
  update({},11.99,false);
  assert.equal(spindle.visible,false);
  update({},1.1,false);
  assert.deepEqual(first,pose());
  update({},.2,true);
  const frozen=pose();
  update({},9,true);
  assert.deepEqual(frozen,pose());
});

function near(actual, expected, tolerance, label) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected} ± ${tolerance}, got ${actual}`);
}

function bounds(object, label) {
  const box = new Box3().setFromObject(object, true);
  assert.ok(!box.isEmpty(), `${label} has geometry`);
  assert.ok([...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite),
    `${label} bounds are finite`);
  for (const size of box.getSize(new Vector3()).toArray()) {
    assert.ok(size > 0, `${label} has nonzero extent along every axis`);
  }
  return box;
}

test('violin and bow are independently poseable siblings with identity transforms', () => {
  const parent = new Group();
  parent.position.set(2, 3, 4);
  parent.rotation.y = .4;
  const {instrument, bow} = makeViolin(parent);
  assert.notEqual(instrument, bow);
  for (const part of [instrument, bow]) {
    assert.ok(part.isGroup);
    assert.equal(part.parent, parent);
    assert.equal(part.position.length(), 0);
    assert.equal(part.quaternion.angleTo(new Group().quaternion), 0);
    assert.deepEqual(part.scale.toArray(), [1, 1, 1]);
  }

  parent.updateMatrixWorld(true);
  const initialBow = bow.matrixWorld.clone();
  const initialInstrument = instrument.matrixWorld.clone();
  instrument.position.set(.3, -.2, .4);
  instrument.rotateZ(.5);
  parent.updateMatrixWorld(true);
  assert.ok(!instrument.matrixWorld.equals(initialInstrument));
  assert.ok(bow.matrixWorld.equals(initialBow));

  const movedInstrument = instrument.matrixWorld.clone();
  bow.position.y += .25;
  bow.rotateX(.3);
  parent.updateMatrixWorld(true);
  assert.ok(!bow.matrixWorld.equals(initialBow));
  assert.ok(instrument.matrixWorld.equals(movedInstrument));
});

test('violin and bow fit their model-space envelopes', () => {
  const {instrument, bow} = makeViolin(new Group());
  const violin = bounds(instrument, 'instrument');
  // Allow room for fittings and the rim around the nominal silhouette.
  near(violin.min.x, -.35, .06, 'tail end');
  near(violin.max.x, .94, .09, 'scroll end');
  near(violin.min.y, -.21, .05, 'lower outline');
  near(violin.max.y, .21, .05, 'upper outline');
  near(violin.max.z, .13, .08, 'front extent');
  assert.ok(violin.max.z - violin.min.z < .32, 'instrument remains shallow');

  const stick = bounds(bow, 'bow');
  near(stick.min.y, 0, .07, 'grip end');
  near(stick.max.y, 1.16, .06, 'tip end');
  for (const axis of ['x', 'z']) {
    near(stick.min[axis], 0, .12, `bow min ${axis} near hair axis`);
    near(stick.max[axis], 0, .12, `bow max ${axis} near hair axis`);
  }
});

test('batchFigure preserves the footprint of each prop batched at its own pivot', () => {
  const {instrument, bow} = makeViolin(new Group());
  for (const [label, part] of [['instrument', instrument], ['bow', bow]]) {
    const before = bounds(part, label);
    batchFigure(part);
    const after = bounds(part, `batched ${label}`);
    for (const end of ['min', 'max']) {
      for (const axis of ['x', 'y', 'z']) {
        near(after[end][axis], before[end][axis], .002, `${label} ${end}.${axis}`);
      }
    }
  }
});

test('the hair stays on the strings through each attack and lifts during the tail', () => {
  for (const scientist of [true, false]) {
    const player = violinPlayer(new Group(), scientist);
    const [instrument, bow] = player.root.children;
    const contact = new Vector3();
    for (let frame = 0; frame <= 560; frame++) {
      const t = frame / 60;
      player.update({blink:0}, t, false);
      player.root.updateMatrixWorld(true);
      contact.set(.048, 0, .13);
      bow.worldToLocal(instrument.localToWorld(contact));
      near(Math.hypot(contact.x, contact.z), 0, .00001, 'hair on string');
      assert.ok(contact.y > .12 && contact.y < 1.145);
      assert.ok(player.left.equals(bow.position));
    }
    player.update({blink:0}, 10.5, false);
    bow.worldToLocal(instrument.localToWorld(contact.set(.048, 0, .13)));
    assert.ok(Math.hypot(contact.x, contact.z) > .25);
  }
});

test('a skipped frame or replay lands on the same grip at the same media position', () => {
  const player = violinPlayer(new Group(), false);
  player.update({blink:0}, 6.25, false);
  const grip = player.left.clone();
  player.update({blink:0}, 11.9, false);
  player.update({blink:0}, 6.25, false);
  assert.ok(grip.equals(player.left));
  for (const t of [.75, 1.25, 3.98, 5.99, 6.25, 8.23, 8.52]) {
    const at = bowDistance(t);
    assert.ok((bowDistance(t-.04)-at)*(bowDistance(t+.04)-at)>0, 'reverse at '+t);
  }
  assert.equal(bowDistance(3.13), bowDistance(3.25));
  assert.equal(bowDistance(9.5), bowDistance(11.95));
});
