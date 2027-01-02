export type Life = {
  energy: number;
  curiosity: number;
  affection: number;
  boredom: number;
  mischief: number;
  concentration: number;
  now: number;
  lastActAt: number;
  lastAct?: Act;
};

export type Act =
  | 'wave'
  | 'read'
  | 'nap'
  | 'music'
  | 'ball'
  | 'stretch'
  | 'peek'
  | 'proud'
  | 'pout'
  | 'coffee'
  | 'groom'
  | 'yawn';

export type LifeInput = {
  now: number;
  male: boolean;
  energy: number;
  bond: number;
  busy: boolean;
  focus: boolean;
  near: boolean;
  hour?: number;
  event?: 'pat' | 'poke' | 'drop' | 'land' | 'done';
};

const IDLE_COOLDOWN = 40_000;
const MAX_STEP = 60_000;
const NIGHT: Act[] = ['yawn', 'nap', 'read', 'stretch', 'peek', 'groom'];
const SCIENTIST: Act[] = ['wave', 'read', 'coffee', 'stretch', 'peek', 'groom'];
const CONDUCTOR: Act[] = ['wave', 'music', 'nap', 'proud', 'ball', 'stretch', 'peek', 'groom', 'pout'];

const clamp = (n: number): number =>
  Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;

const n = (v: number): number => (Number.isFinite(v) ? v : 0);

export function createLife(now: number, male: boolean): Life {
  const t = n(now);
  return {
    energy: male ? 68 : 64,
    curiosity: male ? 58 : 62,
    affection: male ? 46 : 54,
    boredom: male ? 30 : 26,
    mischief: male ? 42 : 34,
    concentration: male ? 40 : 44,
    now: t,
    lastActAt: t,
    lastAct: undefined,
  };
}

function pick(life: Life, input: LifeInput, acts: Act[]): Act {
  const scored = acts
    .map((a, i) => ({ a, s: score(life, input, a) + 18 * Math.sin(life.now / 13000 + i * 3.75) }))
    .filter(({ a }) => a !== life.lastAct)
    .sort((x, y) => y.s - x.s);
  return scored[0]?.a ?? acts[0];
}

function score(life: Life, input: LifeInput, act: Act): number {
  const { energy, curiosity, affection, boredom, mischief, concentration } = life;
  const bond = clamp(n(input.bond));
  const near = input.near ? 1 : 0;
  const focus = input.focus ? 1 : 0;
  switch (act) {
    case 'nap':
      return (100 - energy) * 1.1 + focus * 12 + (isNight(input.hour) ? 33 : 0);
    case 'read':
      return curiosity * 0.7 + concentration * 0.5 + focus * 18
        + (input.male || isNight(input.hour) ? 0 : 8);
    case 'peek':
      return curiosity * 0.6 + near * 14 + (input.male ? 4 : 6);
    case 'ball':
      return energy * 0.3 + mischief * 0.25 + boredom * 0.2 + (1 - focus) * 6;
    case 'music':
      return 30 + affection * 0.35 + curiosity * 0.3 + bond * 0.15;
    case 'wave':
      return affection * 0.4 + near * 20 + energy * 0.2;
    case 'stretch':
      return boredom * 0.5 + energy * 0.3;
    case 'proud':
      return 49 + concentration * 0.25 + affection * 0.16 + bond * 0.1;
    case 'pout':
      return boredom * 0.6 + mischief * 0.3 + (100 - bond) * 0.2;
    case 'coffee':
      return 35 + curiosity * 0.3 + (100 - energy) * 0.2;
    case 'groom':
      return 46 + affection * 0.2 + boredom * 0.17;
    case 'yawn':
      return (isNight(input.hour) ? 68 : 38) + (100 - energy) * 0.4;
  }
}

function isNight(hour?: number) {
  return hour !== undefined && Number.isInteger(hour) && hour >= 0 && hour <= 23
    && (hour >= 22 || hour < 6);
}

// Focus has its own clock. Its coffee cue becomes a quiet stretch overnight,
// or a lapel adjustment for the conductor.
export function workBreak(male: boolean, hour: number) {
  return isNight(hour) ? 'stretch' : male ? 'groom' : 'coffee';
}

// The work timer remains authoritative. Skip missed gestures after sleep or a pause.
export function focusGesture(previous: number, elapsed: number, remaining: number) {
  if (previous < 0 || elapsed <= previous || elapsed - previous > 30000 || remaining < 60000) return;
  const interval = 8 * 60000;
  const slot = Math.floor(elapsed / interval);
  if (slot <= Math.floor(previous / interval)) return;
  return slot % 2 ? 'stretch' : 'coffee';
}

export function advanceLife(life: Life, input: LifeInput): { life: Life; act?: Act } {
  const prev = n(life.now);
  const now = Math.max(prev, n(input.now));
  const dt = Math.min(Math.max(0, now - prev), MAX_STEP);
  const sec = dt / 1000;
  const hardEnergy = clamp(n(input.energy));
  const bond = clamp(n(input.bond));
  const near = input.near;
  const focus = input.focus;

  let energy = life.energy;
  let curiosity = life.curiosity;
  let affection = life.affection;
  let boredom = life.boredom;
  let mischief = life.mischief;
  let concentration = life.concentration;

  // Smooth drift: energy follows the pet and drains while active.
  energy += (hardEnergy - energy) * Math.min(1, sec / 30) - sec * (focus ? 0.05 : 0.02);
  if (near) {
    affection += sec * 0.12;
    boredom -= sec * 0.08;
  } else {
    affection -= sec * 0.03;
    boredom += sec * 0.05;
  }
  if (focus) {
    concentration += sec * 0.25;
    curiosity -= sec * 0.04;
    boredom -= sec * 0.05;
  } else {
    concentration -= sec * 0.08;
    curiosity += sec * 0.06;
    mischief += sec * 0.03;
  }
  if (boredom > 70) mischief += sec * 0.05;

  const affect = (delta: number) => {
    affection = clamp(affection + delta);
  };

  let lastAct = life.lastAct;
  let lastActAt = life.lastActAt;
  let act: Act | undefined;

  // Special interactions always resolve immediately.
  switch (input.event) {
    case 'pat':
      affect(8 + bond * 0.04);
      mischief = clamp(mischief - 3);
      boredom = clamp(boredom - 5);
      act = input.male ? 'proud' : 'stretch';
      lastAct = act;
      lastActAt = now;
      break;
    case 'poke':
      mischief = clamp(mischief + 8);
      boredom = clamp(boredom - 4);
      affect(-1);
      act = input.male ? 'ball' : 'pout';
      lastAct = act;
      lastActAt = now;
      break;
    case 'drop':
      energy = clamp(energy - 10);
      boredom = clamp(boredom + 6);
      act = 'peek';
      lastAct = act;
      lastActAt = now;
      break;
    case 'land':
      energy = clamp(energy + 4);
      curiosity = clamp(curiosity + 5);
      act = 'wave';
      lastAct = act;
      lastActAt = now;
      break;
    case 'done':
      concentration = clamp(concentration + 8);
      affection = clamp(affection + 6);
      act = input.male ? 'proud' : 'music';
      lastAct = act;
      lastActAt = now;
      break;
  }

  if (!act && !input.busy && !focus && now - lastActAt >= IDLE_COOLDOWN) {
    // Missing or invalid hours retain a deterministic daytime default; callers
    // supply local time explicitly rather than consulting the system clock here.
    const idle = isNight(input.hour) ? NIGHT : input.male ? CONDUCTOR : SCIENTIST;
    act = pick(
      { ...life, energy, curiosity, affection, boredom, mischief, concentration, lastAct },
      input,
      idle
    );
    lastAct = act;
    lastActAt = now;
    if (act === 'nap') energy = clamp(energy + 6);
    if (act === 'read') curiosity = clamp(curiosity - 4);
    if (act === 'ball') { energy = clamp(energy - 5); boredom = clamp(boredom - 6); }
    if (act === 'pout') boredom = clamp(boredom - 3);
  }

  return {
    life: {
      energy: clamp(energy),
      curiosity: clamp(curiosity),
      affection: clamp(affection),
      boredom: clamp(boredom),
      mischief: clamp(mischief),
      concentration: clamp(concentration),
      now,
      lastActAt,
      lastAct,
    },
    act: input.busy ? undefined : act,
  };
}
