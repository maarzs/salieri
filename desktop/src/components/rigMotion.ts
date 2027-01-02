export interface PoseInput {
  status: string;
  mood: string;
  level?: number;
  shape?: 'closed' | 'open' | 'round' | 'wide';
  x: number;
  y: number;
  near: boolean;
  drag: number;
  pokes: number;
  pokeAt: number;
  still: boolean;
  engaged?: boolean;
}

const clamp = (n: number, limit = 1) => Math.min(limit, Math.max(-limit, n));
const ease = (from: number, to: number, rate: number, dt: number) =>
  to + (from - to) * Math.exp(-rate * dt);
const pulse = (age: number, duration: number) =>
  age > 0 && age < duration ? Math.sin(Math.PI * age / duration) : 0;

/** One clock per character. Eyes lead the neck, trailing hair follows both. */
export function motion(male: boolean, random = Math.random, tuning?:{blink:number;sway:number;bounce:number}) {
  let last = -1, lastMood = '', reaction = 0, sleeping = false;
  let blink = 1.8, nextIdle = 7, activity = -10, action = 0;
  let x = 0, y = 0, angle = 0, lag = 0, velocity = 0, drowsy = 0, jaw = 0, smile = 0;
  let held = false, drag = 0, dragAt = -10, dropAt = -10, landing = 0, pout = 0, follow = 0;
  let gazeX = 0, gazeY = 0, gazeNear = false, gazeAt = -10;
  return (time: number, p: PoseInput) => {
    if (p.x !== gazeX || p.y !== gazeY || p.near !== gazeNear) {
      gazeX = p.x; gazeY = p.y; gazeNear = p.near;
      gazeAt = time;
    }
    // A stationary pointer should neither hold the eyes nor pin the high frame rate.
    const attention = Math.max(0, Math.min(1, 3 - (time - gazeAt)));
    const near = !p.still && p.near && attention > 0;
    const dt = last < 0 ? 1 : Math.min(.12, time - last);
    last = time;
    const talking = p.status === 'speaking';
    const listening = p.status === 'listening';
    const thinking = ['thinking', 'working', 'transcribing', 'synthesizing'].includes(p.status);
    const idle = !talking && !thinking && !listening && !p.drag;
    const asleep = idle && (p.status === 'sleeping' || p.mood === 'sleepy') && time - p.pokeAt > 2;
    if (asleep !== sleeping || p.mood !== lastMood) {
      reaction = time;
      sleeping = asleep;
      lastMood = p.mood;
    }
    if (time > blink + (male ? .19 : .26)) blink = time + (random() < .14 ? .14 : tuning ? tuning.blink*(.85+.3*random()) : 2 + random() * 4);
    const free=idle && !asleep && !near && !p.engaged && p.status==='idle';
    if (time > nextIdle) {
      nextIdle = time + 11 + random() * 16;
      if (free) {
        activity = time;
        action = Math.floor(random() * 4);
      }
    }
    const still = p.still;
    const t = still ? 0 : time;
    const age = still ? 100 : time - reaction;
    const pokeAge = still ? 100 : time - p.pokeAt;
    const poke = pulse(pokeAge, .48);
    // Successive pokes accumulate a pout; sampled from the poke count so it
    // cannot be dropped by a skipped frame or a large dt gap.
    const poutTarget = pokeAge >= 1.8 ? 0 : Math.min(1, Math.max(0, p.pokes - 1) * .42);
    pout = still ? 0 : ease(pout, poutTarget, poutTarget > 0 ? 12 : 5, dt);
    const wasDrag = held;
    const carrying = !still && !!p.drag;
    if (carrying && !wasDrag) dragAt = time;
    if (!carrying && wasDrag) {
      dropAt = time;
      landing = 1;
    }
    held = carrying;
    drag = ease(drag, carrying ? 1 : 0, carrying ? 18 : 12, dt);
    const pickup = pulse(time - dragAt, .34);
    const carry = drag * clamp(p.drag, 3);
    const settleAge = time - dropAt;
    landing = still || settleAge > .62 ? 0 : landing;
    const springLanding = landing ? Math.sin(settleAge * 26) * Math.exp(-settleAge * 7.5) * .55 : 0;
    const grumpy = (pokeAge < 2 && p.pokes >= 3) || pout > .72;
    const shocked = p.mood === 'surprised' || (pokeAge < .5 && (male || p.pokes >= 3)) || !!p.drag;
    const hurt = p.mood === 'sad' || p.mood === 'concerned';
    const happy = !grumpy && p.mood === 'happy';
    const curious = thinking || p.mood === 'thinking';
    if (!free || pokeAge < 2) activity = -10;
    const actionTime = still ? 100 : time - activity;
    const yawn = action === 0 ? pulse(actionTime, 2.3) : 0;
    const stretch = action === 1 ? pulse(actionTime, 2.6) : 0;
    const look = action >= 2 ? pulse(actionTime, 2.9) * (action === 2 ? 1 : -1) : 0;
    const glance = Math.sin(t * 4.3) * .07;
    const reading = idle && !asleep && !near && (p.status === 'reading' || (action === 3 && actionTime < 5));
    // A single tap gets a patient sidelong look, even if the pointer lingers.
    const sideEye = idle && (!near || !male) && !grumpy ? pulse(pokeAge-.34, 1.23) : 0;
    const targetX = sideEye ? sideEye * (male ? .56 : -.73) : reading && !still ? ((t % 2.4)/2.4 - .5)*1.1 : still || asleep ? 0 : curious ? .62 : look || clamp(p.x * attention + glance);
    const targetY = reading && !still ? .5 + .1*Math.sin(t) : still || asleep ? 0 : curious ? -.68 : look ? -.35 : p.y * attention;
    x = ease(x, targetX, 19, dt);
    y = ease(y, clamp(targetY), 18, dt);
    drowsy = ease(drowsy, asleep ? 1 : 0, asleep ? 3 : 9, dt);
    smile = ease(smile, happy ? 1 : grumpy || hurt ? -1 : male ? .3 : -.2, 7, dt);
    const level = p.level ?? (.36 + .3 * Math.sin(t * 18));
    const opening = p.shape === 'closed' ? 0 : Math.min(1, Math.max(0, level * 1.24));
    jaw = ease(jaw, talking ? opening : 0, 32, dt);

    const breath = Math.sin(t * (asleep ? .92 : male ? 1.58 : 1.26));
    const impulse = still ? 0 : shocked ? pulse(age, .52) : happy ? pulse(age, .73) : 0;
    const sway = p.status === 'music' && !asleep ? Math.sin(t * 5.3) : 0;
    const tilt = (tuning?.sway ?? 1) * (.04 * sway + (listening ? -.095 : hurt ? -.06 : curious ? .055 : 0) + x * .055
      - .13 * drowsy + .06 * look + poke * .12 + p.drag * .12);
    const carryTilt = carrying ? -carry * .085 + Math.sin(t * 2.6) * carry * .018 : 0;
    angle = ease(angle, tilt + carryTilt - pout * .025, 6.8, dt);
    // Damped spring. Small integration steps also stay stable at the low idle rate.
    const goal = angle + p.drag * .145 + carryTilt * .7 + breath * .011*(tuning?.sway ?? 1);
    for (let rest = dt; rest > 0; rest -= .016) {
      const step = Math.min(.016, rest);
      velocity += ((goal - lag) * 106 - velocity * 13) * step;
      lag += velocity * step;
    }
    const followTarget = angle * .55 + carryTilt * .45 + springLanding * .06;
    follow = ease(follow, followTarget, 3.4, dt);
    const closedByShock = pokeAge < .15 && shocked ? 1 : 0;
    const poutSquint = pout * .38;
    const closure = Math.min(1, Math.max(pulse(time - blink, male ? .19 : .26) * 1.4, drowsy, yawn * 1.3, stretch * 1.12,
      closedByShock, poutSquint));
    return {
      talking, listening, grumpy, shocked, hurt, happy, curious, near, sip:0,
      blush:happy || grumpy || hurt ? 1 : 0,
      x: still ? 0 : x, y: still ? 0 : y, angle: still ? 0 : angle + springLanding * .018,
      lag: still ? 0 : lag + follow * .15,
      rise: still ? 0 : (tuning?.bounce ?? 1)*(1.9 * breath + stretch * 4 + impulse * 2 + poke * 3
        - pickup * 3.4 + springLanding * 9 + carry * .45),
      nod: still ? 0 : 4 * drowsy + Math.abs(sway)*3 + 2.7 * y - yawn * 4 - impulse * 4 - poke * 5
        - pickup * 3.2 + springLanding * 14 + pout * 2.2 + (talking ? Math.sin(t * 6) * 1.25 : 0),
      reach: still ? 0 : stretch + yawn * .38 + poke * .5 + (listening ? .19 : 0) - pickup * .12 + pout * .08,
      closed: still ? Number(asleep) : closure, asleep,
      smile: still ? Number(happy) - Number(hurt) : clamp(smile - pout * .7),
      jaw: still ? (talking ? .45 : 0) : Math.max(jaw, yawn * .85),
      shape: still ? 'open' : (yawn || shocked) && !talking ? 'round' : p.shape,
      fast: !still && (settleAge < .65 || talking || !!p.drag || (near && time - gazeAt < .32) || pokeAge < 2 || age < .9 ||
        actionTime < 3 || Math.abs(time - blink) < .27 || Math.abs(x - targetX) > .06 ||
        Math.abs(y - targetY) > .06 || Math.abs(angle - tilt) > .01),
    };
  };
}

export type Pose = ReturnType<ReturnType<typeof motion>>;
