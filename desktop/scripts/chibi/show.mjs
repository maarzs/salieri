const TAU = Math.PI * 2;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const wave = (t, period, phase = 0) => Math.sin((t / period) * TAU + phase);

/** Apply a silent local performance gesture to an existing rig pose. */
export function showPose(p, kind, show, age, level) {
  if (!p || (kind !== 'scientist' && kind !== 'maestro')) return p;
  const t = Number.isFinite(age) ? Math.max(0, age) : 0;
  const energy = clamp(Number.isFinite(level) ? level : 0, 0, 1);
  const s = Math.sin(t * (kind === 'scientist' ? 3.8 : 4.7));
  const c = Math.cos(t * (kind === 'scientist' ? 3.8 : 4.7));
  const maestro = kind === 'maestro';

  if (show === 'music' && maestro) {
    // Maestro's musical identity starts from a conducting/performance stance.
    p.bounce = 0.018 + Math.max(0, c) * (0.025 + energy * 0.018);
    p.sway = s * 0.035; p.lean = c * 0.055; p.yaw = s * 0.065;
    p.tilt = c * 0.05; p.nod = Math.abs(s) * 0.05;
    p.armL = 1.02 + wave(t, 1.72) * 0.2;
    p.armR = 1.30 + s * 0.38;
    p.liftL = 0.1 + wave(t, 1.72, 0.8) * 0.06;
    p.liftR = 0.34 + (Math.sin(t * 4.7 + 0.55) * 0.5 + 0.5) * 0.42;
    p.legL = s * 0.065; p.legR = -s * 0.065;
    p.stepL = Math.max(0, c) * 0.03; p.stepR = Math.max(0, -c) * 0.03;
    p.smile = 0.63 + energy * 0.1; p.blush = 0.3;
    p.hair = s * 0.1; p.turn = s * 0.13;
    return p;
  }

  if (show === 'tired') {
    p.bounce = 0.006 + Math.sin(t * 1.2) * 0.004;
    p.sway = s * 0.008; p.lean = -0.065; p.tilt = 0.1;
    p.nod = 0.13 + Math.max(0, Math.sin(t * 1.1)) * 0.025;
    p.armL = 0.13; p.armR = 0.11; p.liftL = 0; p.liftR = 0.01;
    p.legL = 0; p.legR = 0; p.stepL = 0; p.stepR = 0;
    p.blink = 1; p.smile = 0.2; p.blush = 0.2; p.hair = s * 0.025;
    return p;
  }

  if (show === 'bow') {
    const dip = Math.sin(Math.min(1, t / 2.3) * Math.PI);
    p.bounce = 0.012; p.lean = (maestro ? 0.035 : -0.035) - dip * 0.13;
    p.tilt = dip * 0.12; p.nod = dip * 0.36; p.yaw = s * 0.018;
    p.armL = maestro ? 0.22 : 0.32; p.armR = maestro ? 0.22 : 0.32;
    p.liftL = 0.02; p.liftR = 0.02; p.smile = 0.58;
  } else if (show === 'sing' || show === 'hum') {
    const beat = Math.sin(t * (show === 'hum' ? 3.1 : 4.2));
    p.bounce = 0.018 + Math.abs(beat) * 0.02 + energy * .025;
    if (show === 'hum' || (t > 1 && Math.sin(t * 1.8) > .4)) p.blink = 1;
    p.sway = beat * (maestro ? 0.025 : 0.04);
    p.lean = (maestro ? 0.025 : -0.02) + beat * 0.025;
    p.tilt = beat * 0.045; p.nod = Math.max(0, beat) * 0.075;
    p.armL = maestro ? 0.82 : 0.31; p.armR = maestro ? 1.15 : 0.31;
    p.liftL = maestro ? 0.12 : 0.1; p.liftR = maestro ? 0.28 : 0.1;
    p.smile = show === 'hum' ? 0.53 : 0.68;
    p.blush = maestro ? 0.28 : 0.32; p.hair = beat * 0.06;
  } else if (show === 'dance' || show === 'music') {
    const beat = t * (maestro ? 4.6 : 5.4), step = Math.sin(beat), accent = Math.max(0, Math.cos(beat));
    p.bounce = 0.02 + accent * 0.045; p.sway = step * 0.065;
    p.lean = step * 0.045; p.yaw = Math.cos(beat) * 0.075;
    p.tilt = step * 0.065; p.nod = Math.abs(step) * 0.055;
    p.turn = step * 0.12;
    p.armL = (maestro ? 0.9 : 0.65) + Math.sin(beat + 0.5) * 0.34;
    p.armR = (maestro ? 1.05 : 0.7) + Math.sin(beat + 2) * 0.38;
    p.liftL = 0.18 + (Math.sin(beat + 0.8) + 1) * 0.2;
    p.liftR = 0.18 + (Math.sin(beat + 2.3) + 1) * 0.2;
    p.legL = step * 0.22; p.legR = -step * 0.22;
    p.stepL = Math.max(0, Math.cos(beat)) * 0.075;
    p.stepR = Math.max(0, -Math.cos(beat)) * 0.075;
    p.smile = 0.76; p.blush = 0.4; p.hair = step * 0.11;
  } else if (show === 'joke') {
    const bounce = Math.max(0, Math.sin(t * 4.8));
    p.bounce = 0.02 + bounce * 0.055; p.sway = s * 0.025;
    p.lean = (maestro ? 0.04 : -0.04) + bounce * 0.035;
    p.tilt = (maestro ? -1 : 1) * (0.045 + bounce * 0.035);
    p.nod = bounce * 0.11; p.armL = 0.42 + bounce * 0.2;
    p.armR = 0.42 + bounce * 0.2; p.liftL = 0.12; p.liftR = 0.12;
    p.smile = 0.84; p.blush = 0.36;
  } else if (show === 'spin') {
    // Deliberately no yaw/turn assignment: the caller owns spin rotation.
    p.bounce = 0.025 + Math.abs(s) * 0.025; p.sway = s * 0.045;
    p.tilt = s * 0.045; p.nod = Math.abs(s) * 0.04;
    p.armL = 0.72; p.armR = 0.72; p.liftL = 0.3; p.liftR = 0.3;
    p.legL = s * 0.1; p.legR = -s * 0.1; p.stepL = 0.03; p.stepR = 0.03;
    p.smile = 0.72;
  }
  return p;
}
