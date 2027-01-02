// Add bounded, deterministic gestures to the current frame's pose.
// Special ages are measured in seconds and fade back to the underlying pose.
const envelope = (age, duration) => age > 0 && age < duration
  ? Math.sin(Math.PI * age / duration) : 0;

export function gesture(p, kind, action, t, clock, frame) {
  if (!frame || frame.still || frame.held || frame.seat || frame.gait === 'perch' ||
      frame.desk || frame.object || frame.item) return;

  const special = frame.special;
  const q = frame.pose || {};
  if (action === 'pat') {
    // Settle into the pat rather than bouncing away from it.
    const content = envelope(t, 4);
    p.bounce *= .45;
    const scientist=kind==='scientist';
    p.nod += (scientist ? .04 : -.12) * content;
    p.sway += .055 * (q.x || 0) * content;
    if(!q.hurt&&!q.grumpy)p.smile = Math.max(p.smile, (scientist ? .64 : .73) * content);
    return;
  }
  if (action !== 'idle') return;
  if (!special) {
    // Listening is already signalled by the rig; add only a small response.
    if (q.grumpy) {
      p.turn -= .13;
      p.nod -= .065;
      p.armL += .18;
      p.armR += .18;
    } else if (q.listening) {
      p.nod += .025 * Math.sin(clock * 2);
      p.lean -= .025;
    }
    return;
  }
  if (special === 'stretch' || special === 'peek') return;
  const age = Number.isFinite(frame.age) ? frame.age : t;
  if (!Number.isFinite(age)) return;
  const short = special === 'puzzled' || special === 'attend';
  const e = envelope(age, short ? 1.5 : 4);
  if (!e) return;
  const scientist = kind === 'scientist';

  switch (special) {
    case 'groom': {
      const sweep = Math.sin(age * 4) * e;
      if (scientist) {
        p.armR += 1.65 * e;
        p.liftR += .65 * e + .12 * sweep;
        p.tilt -= .12 * e;
        p.hair += .08 * sweep;
      } else {
        p.armR += .8 * e;
        p.liftR += .85 * e + .08 * sweep;
        p.nod += .08 * e;
      }
      break;
    }
    case 'yawn':
      p.armL += 1.35 * e;
      p.liftL += .8 * e + .1 * Math.sin(age * 5) * e;
      p.nod += .17 * e + .035 * Math.sin(age * 3) * e;
      p.tilt += .09 * e;
      p.blink = Math.max(p.blink, .8 * e);
      break;
    case 'admire':
      p.nod += .2 * e;
      p.turn += .16 * Math.sin(age * 1.8) * e;
      p.armL += .35 * e;
      p.armR += .35 * e;
      p.liftL += .26 * e;
      p.liftR += .26 * e;
      break;
    case 'proud':
      // She checks her result twice. He accepts an imaginary ovation.
      if(scientist){
        p.nod += (.085*Math.sin(age*5)-.052)*e;
        p.turn -= .17*e;
        p.liftL += .28*e;
      }else{
        p.nod -= .113*e;
        p.lean += .027*e;
        p.armL += .83*e;
        p.liftL += .3*e;
        p.turn += .23*e;
      }
      if (!q.grumpy && !q.hurt) p.smile = Math.min(.74, p.smile + (scientist?.5:.16) * e);
      break;
    case 'welcome':
      p.armR += (scientist ? 1.49 + .12*Math.sin(age*4.1) : 1.94 + .22*Math.sin(age*6)) * e;
      p.liftR += (.54 + .09 * Math.sin(age * 6)) * e;
      p.tilt += (scientist ? -.066 : .102) * e;
      if (!q.grumpy && !q.hurt) p.smile = Math.min(.74, p.smile + (scientist?.46:.21) * e);
      break;
    case 'puzzled':
      p.tilt += (scientist ? -.2 : .2) * e;
      p.turn += .1 * e;
      p.smile -= .75 * e;
      p.armL += .35 * e;
      p.liftL += .25 * e;
      break;
    case 'attend':
      p.nod -= .06 * e;
      p.turn *= 1 - e;
      p.tilt += .08 * e;
      p.armL += .18 * e;
      break;
    case 'pout':
      p.tilt += .14 * e;
      p.turn -= .1 * e;
      p.armL += .3 * e;
      p.armR += .3 * e;
      p.smile -= .25 * e;
      break;
  }
  // Local contact points move with the head as it nods and tilts. Slide the
  // hand along a lock of hair, the lapel, or the cheek below the closed eye.
  const amount = Math.min(1, e * 1.5);
  if (special === 'yawn') {
    return {side:-1, head:true, amount, x:-.34 + .04 * Math.sin(age * 12), y:-.27, z:.72};
  }
  if (special === 'groom') {
    if (scientist) return {side:1, head:true, amount, x:.72, y:-.34 + .11 * Math.sin(age * 4), z:.51};
    return {side:1, head:false, amount, x:.16, y:1.21 + .095 * Math.sin(age * 4), z:.46};
  }
}
