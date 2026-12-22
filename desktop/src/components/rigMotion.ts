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
  return (time: number, p: PoseInput) => {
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
    if (time > blink + .22) blink = time + (random() < .14 ? .14 : tuning ? tuning.blink*(.85+.3*random()) : 2 + random() * 4);
    const free=idle && !asleep && !p.near && !p.engaged && p.status==='idle';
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
    const grumpy = pokeAge < 2 && p.pokes >= 3;
    const shocked = p.mood === 'surprised' || pokeAge < .5 || !!p.drag;
    const hurt = p.mood === 'sad' || p.mood === 'concerned';
    const happy = !grumpy && (p.mood === 'happy' || (pokeAge < 1.7 && !male));
    const curious = thinking || p.mood === 'thinking';
    if (!free || pokeAge < 2) activity = -10;
    const actionTime = still ? 100 : time - activity;
    const yawn = action === 0 ? pulse(actionTime, 2.3) : 0;
    const stretch = action === 1 ? pulse(actionTime, 2.6) : 0;
    const look = action >= 2 ? pulse(actionTime, 2.9) * (action === 2 ? 1 : -1) : 0;
    const glance = Math.sin(t * 4.3) * .07;
    const reading = idle && !asleep && !p.near && (p.status === 'reading' || (action === 3 && actionTime < 5));
    const targetX = reading && !still ? ((t % 2.4)/2.4 - .5)*1.1 : still || asleep ? 0 : curious ? .62 : look || clamp(p.x + glance);
    const targetY = reading && !still ? .5 + .1*Math.sin(t) : still || asleep ? 0 : curious ? -.68 : look ? -.35 : p.y;
    x = ease(x, targetX, 19, dt);
    y = ease(y, clamp(targetY), 18, dt);
    drowsy = ease(drowsy, asleep ? 1 : 0, asleep ? 3 : 9, dt);
    smile = ease(smile, happy ? 1 : grumpy || hurt ? -1 : male ? .3 : -.2, 7, dt);
    const level = p.level ?? (.36 + .3 * Math.sin(t * 18));
    const opening = p.shape === 'closed' ? 0 : Math.min(1, Math.max(0, level * 1.24));
    jaw = ease(jaw, talking ? opening : 0, 32, dt);

    const breath = Math.sin(t * (asleep ? .92 : male ? 1.4 : 1.64));
    const impulse = still ? 0 : shocked ? pulse(age, .52) : happy ? pulse(age, .73) : 0;
    const sway = p.status === 'music' && !asleep ? Math.sin(t * 5.3) : 0;
    const tilt = (tuning?.sway ?? 1) * (.04 * sway + (listening ? -.095 : hurt ? -.06 : curious ? .055 : 0) + x * .055
      - .13 * drowsy + .06 * look + poke * .12 + p.drag * .12);
    angle = ease(angle, tilt, 6.8, dt);
    // Damped spring. Small integration steps also stay stable at the low idle rate.
    const goal = angle + p.drag * .145 + breath * .011*(tuning?.sway ?? 1);
    for (let rest = dt; rest > 0; rest -= .016) {
      const step = Math.min(.016, rest);
      velocity += ((goal - lag) * 106 - velocity * 13) * step;
      lag += velocity * step;
    }
    const closure = Math.min(1, Math.max(pulse(time - blink, .22) * 1.4, drowsy, yawn * 1.3, stretch * 1.12,
      pokeAge < .15 ? 1 : 0));
    return {
      talking, listening, grumpy, shocked, hurt, happy, curious, near: p.near,
      blush:happy || grumpy || hurt ? 1 : 0,
      x: still ? 0 : x, y: still ? 0 : y, angle: still ? 0 : angle, lag: still ? 0 : lag,
      rise: still ? 0 : (tuning?.bounce ?? 1)*(1.9 * breath + stretch * 4 + impulse * 2 + poke * 3),
      nod: still ? 0 : 4 * drowsy + Math.abs(sway)*3 + 2.7 * y - yawn * 4 - impulse * 4 - poke * 5
        + (talking ? Math.sin(t * 6) * 1.25 : 0),
      reach: still ? 0 : stretch + yawn * .38 + poke * .5 + (listening ? .19 : 0),
      closed: still ? Number(asleep) : closure, asleep, smile: still ? Number(happy) - Number(hurt) : smile,
      jaw: still ? (talking ? .45 : 0) : Math.max(jaw, yawn * .85),
      shape: still ? 'open' : (yawn || shocked) && !talking ? 'round' : p.shape,
      fast: !still && (talking || !!p.drag || p.near || pokeAge < 2 || age < .9 ||
        actionTime < 3 || Math.abs(time - blink) < .27 || Math.abs(x - targetX) > .06 ||
        Math.abs(y - targetY) > .06 || Math.abs(angle - tilt) > .01),
    };
  };
}

export type Pose = ReturnType<ReturnType<typeof motion>>;
