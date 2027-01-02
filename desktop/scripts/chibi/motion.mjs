const TAU = Math.PI * 2;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const wave = (t, period, phase = 0) => Math.sin((t / period) * TAU + phase);
const pulse = (t, period, width = 0.5) => {
  const k = ((t % period) + period) % period / period;
  return k < width ? Math.sin((k / width) * Math.PI) : 0;
};
const blinkAt = (clock, rate = 1) => {
  const period = 3.7 / rate;
  const k = ((clock % period) + period) % period;
  if (k < 0.16) return Math.sin((k / 0.16) * Math.PI);

  return 0;
};

function base(kind, clock) {
  const breathe = wave(clock, kind === 'scientist' ? 4.7 : 3.7);
  const isScientist = kind === 'scientist';
  return {
    bounce: 0.012 + breathe * 0.007, sway: wave(clock, 6.1, 0.4) * 0.012,
    lean: wave(clock, 6.1, 0.1) * 0.018 + (isScientist ? -0.015 : 0.015), yaw: wave(clock, 8.3, 1.3) * 0.05,
    tilt: wave(clock, 4.9, 0.8) * 0.035, nod: wave(clock, 3.1, -0.6) * 0.02,
    turn: wave(clock, 7.4, 0.2) * 0.06, armL: 0.05 + wave(clock, 3.4, 0.5) * 0.025,
    armR: 0.05 + wave(clock, 3.4, 0.9) * 0.025, liftL: 0.02,
    liftR: 0.02, legL: 0,
    legR: 0, stepL: 0,
    stepR: 0, blink: blinkAt(clock),
    smile: isScientist ? 0.12 : 0.53, blush: 0.055 + wave(clock, 9.0) * 0.025,
    hair: wave(clock, 4.2, 0.7) * 0.05,
  };
}

function walk(p, kind, t, clock) {
  const stride = 0.34;
  const cycle = (t / 0.72) * TAU;
  const s = Math.sin(cycle);
  const c = Math.cos(cycle);
  p.bounce = Math.abs(Math.sin(cycle)) * 0.035 + 0.018; p.sway = s * 0.035;
  p.lean = s * 0.045; p.yaw = c * 0.07;
  p.tilt = -s * 0.04; p.nod = Math.abs(c) * 0.035;
  p.turn = -c * 0.08; p.armL = 0.16 + s * stride * 0.78;
  p.armR = 0.16 - s * stride * 0.78; p.liftL = -s * 0.22;
  p.liftR = s * 0.22; p.legL = s * stride * 1.05;
  p.legR = -s * stride * 1.05; p.stepL = Math.max(0, c) * 0.105;
  p.stepR = Math.max(0, -c) * 0.105; p.hair = -s * 0.12 + wave(clock, 2.1) * 0.03;
  p.blink = blinkAt(clock, 1.2); p.smile = (kind === 'scientist' ? 0.46 : 0.52) + s * 0.04;
}

function pat(p, kind, t, clock) {
  const squish = pulse(t, 1.55, 0.28);
  const hop = Math.max(0, pulse(t, 1.55, 0.2));
  p.bounce = 0.02 + hop * 0.085; p.sway = pulse(t, 1.55, 0.2) * 0.018;
  p.lean = -pulse(t, 1.55, 0.28) * 0.055; p.yaw = pulse(t, 1.55, 0.28) * 0.08;
  p.tilt = wave(t, 1.55) * 0.085; p.nod = squish * 0.13 - Math.max(0, pulse(t, 1.55, 0.15)) * 0.04;
  p.turn = wave(t, 2.4) * 0.07; p.armL = 0.08 + squish * 0.28;
  p.armR = 0.08 + squish * 0.28; p.liftL = squish * 0.12;
  p.liftR = squish * 0.12; p.legL = wave(t, 1.55) * 0.07;
  p.legR = -wave(t, 1.55) * 0.07; p.stepL = Math.max(0, wave(t, 1.55)) * 0.025;
  p.stepR = Math.max(0, -wave(t, 1.55)) * 0.025; p.blink = 1;
  p.smile = 0.78 + Math.max(0, pulse(t, 1.55, 0.6)) * 0.17; p.blush = 0.42 + Math.max(0, pulse(t, 1.55, 0.6)) * 0.18;
  p.hair = wave(clock, 3.1) * 0.06 + squish * 0.1;
}

function carry(p, kind, t, clock) {
  const c = Math.cos(t * 2.7);
  p.bounce = 0.014 + Math.abs(c) * 0.014; p.sway = c * 0.02;
  p.lean = c * 0.03; p.yaw = c * 0.045;
  p.tilt = c * 0.035; p.nod = Math.abs(c) * 0.02;
  p.turn = c * 0.05; p.armL = 0.34;
  p.armR = 0.34; p.liftL = 0.2;
  p.liftR = 0.2; p.legL = c * 0.06;
  p.legR = -c * 0.06; p.stepL = Math.max(0, c) * 0.03;
  p.stepR = Math.max(0, -c) * 0.03; p.blink = blinkAt(clock, 1.4);
  p.smile = 0.44 + c * 0.04; p.blush = 0.2;
  p.hair = c * 0.07;
}

function perform(p, kind, t, clock, sipAmount) {
  if (kind === 'scientist') {
    const sip = sipAmount ?? pulse(t, 3.2, 0.36);
    const hold = 0.16 + Math.sin(t * 1.8) * 0.02;
    p.armL = 0.28;
    p.armR = 0.28;
    p.liftL = hold;
    p.liftR = hold;
    p.bounce = 0.02 + sip * 0.016;
    p.lean = -sip * 0.055 + wave(t, 3.2) * 0.018;
    p.tilt = -sip * 0.065;
    p.nod = Math.max(0, sip) * 0.16 - 0.02;
    p.turn = wave(t, 5.1) * 0.08;
    p.yaw = wave(t, 5.1, 0.6) * 0.05;
    p.blink = blinkAt(clock, 0.8);
    p.smile = 0.6 + sip * 0.12;
    p.blush = 0.24;
    p.hair = wave(clock, 4.4) * 0.06 - sip * 0.04;
    return;
  }
  const beat = (t / 0.86) * TAU;
  const s = Math.sin(beat);
  const c = Math.cos(beat);
  const accent = Math.pow(Math.max(0, c), 3);
  p.bounce = 0.018 + accent * 0.032; p.sway = s * 0.03;
  p.lean = c * 0.06; p.yaw = s * 0.07;
  p.tilt = c * 0.055; p.nod = Math.abs(s) * 0.045;
  p.turn = s * 0.16; p.armL = 1.05 + wave(t, 1.72) * 0.26;
  p.armR = 1.36 + s * 0.47; p.liftL = 0.08 + wave(t, 1.72, 0.8) * 0.07;
  p.liftR = 0.32 + (Math.sin(beat + 0.55) * 0.5 + 0.5) * 0.52; p.legL = s * 0.08;
  p.legR = -s * 0.08; p.stepL = Math.max(0, c) * 0.035;
  p.stepR = Math.max(0, -c) * 0.035; p.blink = blinkAt(clock, 1.1);
  p.smile = 0.62 + accent * 0.14; p.blush = 0.3 + accent * 0.1;
  p.hair = s * 0.12 + wave(clock, 3.6) * 0.04;
}

function sleep(p, kind, t, clock) {
  const breath = Math.sin((clock / 4.8) * TAU);
  p.bounce = 0.008 + breath * 0.006; p.sway = 0;
  p.lean = -0.06 + breath * 0.012; p.yaw = -0.08;
  p.tilt = 0.11 + Math.sin((clock / 4.8) * TAU + 0.5) * 0.02; p.nod = 0.14 + breath * 0.015;
  p.turn = 0.06; p.armL = 0.16;
  p.armR = 0.1; p.liftL = 0.02;
  p.liftR = 0.04; p.legL = 0.02;
  p.legR = -0.02; p.stepL = 0;
  p.stepR = 0; p.blink = 1;
  p.smile = 0.22 + breath * 0.04; p.blush = 0.28;
  p.hair = breath * 0.05;
}

function waveAction(p, kind, t, clock) {
  const swing = Math.sin(t * 5.2);
  const lift = 0.55 + swing * 0.16;
  p.bounce = 0.025 + Math.abs(Math.sin(t * 2.6)) * 0.022; p.sway = Math.sin(t * 2.6) * 0.022;
  p.lean = Math.sin(t * 2.6 + 0.4) * 0.035; p.yaw = Math.sin(t * 2.6 + 1.0) * 0.06;
  p.tilt = -Math.sin(t * 2.6) * 0.05; p.nod = 0.02 + Math.abs(Math.sin(t * 2.6)) * 0.02;
  p.turn = Math.sin(t * 2.6 + 0.5) * 0.08; p.armL = 0.1 + Math.sin(t * 2.6 + 0.6) * 0.06;
  p.armR = 1.63 + lift*1.25; p.liftL = 0.03;
  p.liftR = 0.2 + lift * 0.35; p.legL = Math.sin(t * 2.6) * 0.04;
  p.legR = -Math.sin(t * 2.6) * 0.04; p.stepL = Math.max(0, Math.sin(t * 2.6)) * 0.02;
  p.stepR = Math.max(0, -Math.sin(t * 2.6)) * 0.02; p.blink = blinkAt(clock, 1.15);
  p.smile = 0.7 + Math.abs(swing) * 0.12; p.blush = 0.26;
  p.hair = swing * 0.06;
}

const ACTIONS = { walk, pat, carry, perform, sleep, wave: waveAction };

/**
 * Pose for the standalone chibi preview. Units assume a 3.1-high character, +Y up.
 * Returns exactly the flat numeric pose fields consumed by the preview renderer.
 */
export function pose(kind, action, t, clock, sipAmount) {
  const k = kind === 'maestro' ? 'maestro' : 'scientist';
  const a = Object.hasOwn(ACTIONS,action) && ACTIONS[action];
  const p = base(k, clock);
  if (a) a(p, k, t, clock, sipAmount);
  const quiet = k === 'scientist';
  if (!a) {
    // A sideways glance and a small chin lift, then back to the cup.
    const beat = pulse(clock, quiet ? 8.6 : 7.4, .29);
    p.nod += quiet ? .048 - .016*beat : -.105 - .036*beat;
    p.tilt += quiet ? -.047 : .083;
    p.turn += quiet ? -.059 + .12*beat : -.1 + .12*beat;
    p.lean += quiet ? -.014 : .009;
    p.blink = blinkAt(clock, quiet ? .86 : 1.08);
  } else if (action === 'walk') {
    p.nod += quiet ? -.018 : -.086;
    p.smile = quiet ? .13 : .49;
  } else if (action === 'pat') {
    // She gradually leans into the pat. He starts with a little double take.
    const settle = Math.min(1, t/.9);
    p.bounce *= quiet ? .33 : .62;
    p.tilt += quiet ? -.09*settle : .09*(1-settle);
    p.nod += quiet ? .08*settle : -.12*(1-settle);
    p.smile = quiet ? .19+.44*settle : .58+.13*settle;
  } else if (action === 'wave') {
    p.smile = quiet ? .57 : .68;
    p.armR = quiet ? 1.95+.13*Math.sin(t*4.1) : 2.29+.27*Math.sin(t*6.3);
    p.liftR = .49;
    p.nod += quiet ? .06 : -.08;
  } else if (action === 'perform') {
    p.smile = quiet ? .56 : .71;
    if (!quiet) p.nod -= .068;
  }
  for (const key of ['blink','blush']) p[key]=clamp(p[key],0,1);
  return p;
}
