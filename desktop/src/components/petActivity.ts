import type {Activity} from '../utils/pet';

type Ctx = CanvasRenderingContext2D;
type PaintItem = typeof import('./careArt').paintItem;

const TAU = Math.PI * 2;
type Point = { x:number; y:number };
const OUTLINE = '#3b2a20';

/** Small helpers ------------------------------------------------------- */

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot, 0, TAU);
}

/** filled + outlined + soft highlight blob */
function blob(
  ctx: Ctx,
  x: number,
  y: number,
  rx: number,
  ry: number,
  fill: string,
  glow = '#ffffff',
  rot = 0,
) {
  ellipse(ctx, x, y, rx, ry, rot);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  if (glow) {
    ellipse(ctx, x - rx * 0.3, y - ry * 0.34, rx * 0.34, ry * 0.24, rot - 0.4);
    ctx.fillStyle = glow;
    ctx.globalAlpha *= 0.7;
    ctx.fill();
    ctx.globalAlpha /= 0.7;
  }
}

function dot(ctx: Ctx, x: number, y: number, r: number, fill: string, stroke = true) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
  }
}

/** 4-point sparkle */
function star(ctx: Ctx, x: number, y: number, r: number, fill: string, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const rr = i % 2 === 0 ? r : r * 0.34;
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.restore();
}

/** thick rounded stroke with a hard outline, then a highlight pass */
function stroke2(ctx: Ctx, draw: () => void, fill: string, width = 6) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = width + 3.4;
  draw();
  ctx.strokeStyle = fill;
  ctx.lineWidth = width;
  draw();
  ctx.globalAlpha *= 0.55;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1, width * 0.28);
  ctx.translate(0, -width * 0.18);
  draw();
  ctx.translate(0, width * 0.18);
  ctx.globalAlpha /= 0.55;
}

/** deterministic pseudo-random in 0..1 */
function rnd(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** progress 0..1 across the 4s window, wraps so loops restart cleanly */
function phase(t: number, start: number, dur: number) {
  const u = (t - start) / dur;
  return u - Math.floor(u);
}

/** ballistic crumb / sip burst with staggered launches, trails and soft fade */
function burst(ctx: Ctx, x: number, y: number, p: number, kind: keyof typeof FOOD_COLOR) {
  if (p <= 0 || p >= 1) return;
  const drink = kind === 'tea' || kind === 'coffee';
  const seed = drink ? 7.1 : 3.6;
  const color = FOOD_COLOR[kind];
  for (let i = 0; i < 8; i++) {
    const delay = i * .038;
    const u = (p - delay) / (1 - delay);
    if (u <= 0) continue;
    const side = i % 2 ? -1 : 1;
    const vx = side * (45 + rnd(seed + i) * 65);
    const vy = -(56 + rnd(seed + i * 3.3) * 64);
    // Steam curls up and away. Solid crumbs follow an arc back down.
    const dx = (t: number) => vx * t + (drink ? Math.sin(t * 7) * 7 : 0);
    const dy = (t: number) => vy * t + (drink ? 0 : 185 * t * t);
    const px = x + dx(u), py = y + dy(u);
    const tail = Math.max(0, u - .08);
    ctx.save();
    ctx.globalAlpha *= Math.min(1, u * 7, (1 - u) * 2.5);
    ctx.beginPath();
    ctx.moveTo(x + dx(tail), y + dy(tail));
    ctx.lineTo(px, py);
    ctx.lineCap = 'round';
    ctx.strokeStyle = drink ? '#fff3d590' : color + '99';
    ctx.lineWidth = 3;
    ctx.stroke();
    if (i % 3 === 0) {
      star(ctx, px, py, 6 + Math.sin(u * Math.PI) * 4, '#ffeb9a', side * u * 2);
    } else if (drink) {
      const r = 3 + rnd(i) * 4;
      dot(ctx, px, py, r, '#fff1c98a', false);
      dot(ctx, px - 1, py - 2, r * .48, '#fff', false);
    } else {
      ctx.translate(px, py);
      ctx.rotate(rnd(i) * TAU + u * 5 * side);
      ctx.fillStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeStyle = OUTLINE;
      ctx.beginPath();
      ctx.roundRect(-5, -4, 10, 8, 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Vignettes ---------------------------------------------------------- */

const FOOD_COLOR: Record<'tea' | 'coffee' | 'cake' | 'berry', string> = {
  tea: '#f4b475',
  coffee: '#b9794a',
  cake: '#ffb3c7',
  berry: '#ef4a5e',
};

function drawFood(ctx: Ctx, male: boolean, kind: 'tea' | 'coffee' | 'cake' | 'berry', t: number, still: boolean, paint: PaintItem, wrist:Point) {
  const mouthX = male ? 238 : 235;
  const mouthY = male ? 211 : 187;
  const u = still ? 0.14 : phase(t, 0, 4);
  // lift 0..0.55, bite 0.55..0.7, crumb fade 0.7..1
  const lift = u < 0.55 ? u / 0.55 : 1;
  const ease = 1 - Math.pow(1 - lift, 2.2);
  const retreat = u > 0.7 ? (u - 0.7) / 0.3 : 0;
  const k = ease * (1 - retreat);
  const x = wrist.x-35;
  const y = wrist.y-(male?21:23);
  const scale = 0.72 + 0.3 * k;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.14 * k + (still ? 0 : Math.sin(t * 5) * 0.03));
  ctx.scale(scale, scale);
  if (still) {
    // mid-lift, slightly tipped toward the mouth
    ctx.rotate(-0.18);
  }
  ctx.globalAlpha *= still ? 1 : Math.min(1, u*12, (1-u)*8);
  paint(ctx,kind,0,10,kind==='berry'?63:78);
  ctx.restore();

  // crumbs / sips at the mouth after the bite (contact origin tracks food)
  if (!still) {
    const p = u > 0.6 ? Math.min(1, (u - 0.6) / 0.32) : 0;
    if (p > 0) {
      const drink = kind === 'tea' || kind === 'coffee';
      burst(ctx, mouthX + 4, mouthY + (drink ? 2 : 8), p, kind);
      if (drink) {
        ctx.save();
        ctx.globalAlpha *= (1 - p) * (1 - p);
        star(ctx, mouthX - 22, mouthY - 22 - p * 14, 6.5 * (1 - p * 0.5), '#ffffff', p * 2);
        ctx.restore();
      }
    }
  }
}

function drawBall(ctx: Ctx, t: number, still: boolean, paint:PaintItem) {
  const bx = 292;
  const floor = 336;
  const r = 26;
  const bounce = still ? 0.45 : Math.abs(Math.sin((t / 4) * Math.PI * 2));
  const y = floor - bounce * 96;
  const squash = 1 + (1 - bounce) * 0.18;
  const spin = still ? 0.6 : t * 4.2;

  // shadow
  ellipse(ctx, bx, floor + 4, r * (1.05 - bounce * 0.45), 7 - bounce * 3);
  ctx.fillStyle = 'rgba(59,42,32,0.16)';
  ctx.fill();

  // Dust travels outwards only after contact, never in reverse on descent.
  const impact = (t % 2) / .46;
  if (!still && impact < 1) {
    for (let i = 0; i < 8; i++) {
      const u = (impact - .03 * i) / (1 - .03 * i);
      if (u <= 0) continue;
      const side = i % 2 ? 1 : -1;
      const dx = side * (r * .7 + (34 + rnd(i + 4.2) * 45) * (1 - (1-u)**2));
      const dy = Math.sin(u * Math.PI) * (8 + rnd(i + 8.7) * 28);
      ctx.save();
      ctx.globalAlpha *= (1 - u * u);
      const size = 7 - u * 4;
      if (i < 2) star(ctx, bx + dx, floor - dy, size * 1.45, '#ffe9a6', u * 2);
      else dot(ctx, bx + dx, floor - dy, size, i % 3 ? '#ffeccc' : '#fa9579', false);
      ctx.restore();
    }
  }

  ctx.save();
  ctx.translate(bx, y);
  ctx.scale(squash, 2 - squash);
  ctx.rotate(spin);
  paint(ctx,'ball',0,0,r*2.35);
  ctx.restore();
}

function note(ctx: Ctx, x: number, y: number, color: string, flip: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip, 1);
  blob(ctx, 0, 0, 7.5, 5.5, color, '#ffffff', -0.45);
  ctx.beginPath();
  ctx.moveTo(6, -2);
  ctx.lineTo(6, -26);
  ctx.quadraticCurveTo(16, -24, 17, -14);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 5.4;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.8;
  ctx.stroke();
  ctx.restore();
}

function drawMusic(ctx: Ctx, t: number, still: boolean) {
  const colors = ['#a78bfa', '#ff8fb1', '#6fd0c4'];
  for (let i = 0; i < 3; i++) {
    const p = still ? 0.35 + i * 0.22 : phase(t + i * 0.9, 0, 2.6);
    const baseX = 268 + i * 30;
    const x = baseX + Math.sin((p + i) * Math.PI * 2) * 16;
    const y = 250 - p * 74 - (1 - p) * 8;
    ctx.save();
    ctx.globalAlpha *= still ? 0.95 : Math.min(1, (1 - p) * 2.2, p * 6 + 0.25);
    note(ctx, x, y, colors[i], i % 2 === 0 ? 1 : -1);
    ctx.restore();
  }
  if (still) star(ctx, 356, 196, 8, '#ffd86b', 0.5);
}

function drawNap(ctx: Ctx, male: boolean, t: number, still: boolean) {
  const baseX = 335;
  const baseY = (male ? 200 : 180) - 6;
  for (let i = 0; i < 3; i++) {
    const p = still ? 0.25 + i * 0.28 : phase(t + i * 0.7, 0, 2.4);
    const size = 12 + i * 5;
    const x = baseX + i * 16 + Math.sin((p + i * 0.4) * Math.PI * 2) * 8;
    const y = baseY - i * 18 - p * 22;
    ctx.save();
    ctx.globalAlpha *= still ? 0.9 : Math.min(1, (1 - p) * 2.4, p * 5 + 0.3);
    ctx.translate(x, y);
    ctx.rotate(0.12 + Math.sin((p + i) * 3) * 0.12);
    stroke2(ctx, () => {
      ctx.beginPath();
      ctx.moveTo(-size, -size);
      ctx.lineTo(size, -size);
      ctx.lineTo(-size, size);
      ctx.lineTo(size, size);
      ctx.stroke();
    }, '#a9c7e8', 5);
    ctx.restore();
  }
}

function heart(ctx: Ctx, x: number, y: number, s: number, fill: string, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.bezierCurveTo(-14, -2, -9, -14, 0, -6);
  ctx.bezierCurveTo(9, -14, 14, -2, 0, 8);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2.8 / s;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ellipse(ctx, -4, -5, 2.4, 1.6, -0.5);
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha *= 0.85;
  ctx.fill();
  ctx.restore();
}

function drawPat(ctx: Ctx, male: boolean, t: number, still: boolean) {
  // Small pairs fan out from the hair, with a squash and pop on release.
  for (let i = 0; i < 9; i++) {
    const u = still ? [.35,.54,.68][i] : (t - .31 * i) / 1.42;
    if (!(u > 0 && u < 1)) continue;
    const side = i % 2 ? -1 : 1;
    const x = 240 + side * (72 + 62 * u + 12 * Math.sin(6 * u + i));
    const y = (male ? 164 : 145) - 117 * u + 8 * Math.cos(i);
    const scale = (1 - Math.exp(-11*u) * Math.cos(20*u)) * (1.25 + rnd(i)*.55);
    ctx.save();
    ctx.globalAlpha *= Math.min(1, u * 9, (1-u) * 3);
    heart(ctx, x, y, scale, i % 2 ? '#ffa1bc' : '#ff6388', side * Math.sin(u * 5) * .35);
    star(ctx, x + side * 22, y + 12, 6 * Math.sin(u * Math.PI), '#ffe69e', u * 3);
    ctx.restore();
  }
}

function drawPoke(ctx: Ctx, male: boolean, t: number, still: boolean) {
  const cx = 248;
  const cy = male ? 176 : 150;
  const p = still ? 0.55 : phase(t, 0, 4);
  const pop = still ? 1 : p < 0.14 ? p / 0.14 : 1 - (p - 0.14) * 0.7;
  const a = still ? 0.9 : Math.min(1, p * 9, (1 - p) * 4 + 0.2);
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(cx, cy);
  ctx.scale(0.8 + pop * 0.3, 0.8 + pop * 0.3);
  // exclamation rings
  for (let i = 0; i < 3; i++) {
    const r = 34 + i * 15 + (still ? 0 : p * 14);
    ctx.beginPath();
    ctx.arc(0, 0, r, -1.15 + i * 0.1, -0.35 - i * 0.02);
    ctx.strokeStyle = i === 0 ? '#ffd86b' : '#ffe9a6';
    ctx.lineWidth = 6 - i;
    ctx.lineCap = 'round';
    ctx.globalAlpha *= 0.9;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0.35 + i * 0.02, 1.15 - i * 0.1);
    ctx.stroke();
    ctx.globalAlpha /= 0.9;
  }
  // surprise drop
  ctx.beginPath();
  ctx.moveTo(-82, -52);
  ctx.quadraticCurveTo(-66, -86, -46, -56);
  ctx.quadraticCurveTo(-62, -44, -82, -52);
  ctx.closePath();
  ctx.fillStyle = '#8fd3ff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  if (!still) {
    for (let i = 0; i < 7; i++) {
      const u = (t - .04 * i) / .78;
      if (u <= 0 || u >= 1) continue;
      const angle = i * TAU / 7 + .1;
      const r = 75 + 78 * (1 - (1-u)**3);
      ctx.save();
      ctx.globalAlpha *= 1 - u * u;
      star(ctx, r * Math.cos(angle), r * .67 * Math.sin(angle), 10 * (1-u) + 4,
        i % 2 ? '#ffe294' : '#ffadcc', i + u * 2);
      ctx.restore();
    }
  }
  // little burst stars
  star(ctx, 84, -66, 11, '#ff8fb1', 0.4);
  star(ctx, -96, 16, 9, '#a78bfa', 0.1);
  star(ctx, 92, 22, 8, '#ffd86b', 0.7);
  ctx.restore();
}

function drawWave(ctx: Ctx, wrist:Point, t: number, still: boolean) {
  if (!still && (t<.42 || t>3.6)) return;
  const hx = wrist.x;
  const hy = wrist.y-20;
  // motion arc + stars
  ctx.save();
  const p = still ? 0.5 : phase(t, .42, 1.4);
  ctx.beginPath();
  ctx.arc(hx, hy + 6, 46, -1.35, -0.2);
  ctx.strokeStyle = '#ffd86b';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.globalAlpha *= still ? 0.9 : 0.55 * Math.sin(p * Math.PI);
  ctx.stroke();
  ctx.restore();

  const starColors = ['#ffd86b', '#ff8fb1', '#8fd3ff'];
  for (let i = 0; i < 3; i++) {
    const q = still ? 0.35 + i * 0.24 : phase(t + i * 0.4, .42, 1.6);
    const ang = -1.9 + i * 0.55;
    const x = hx + Math.cos(ang) * (40 + q * 20);
    const y = hy + Math.sin(ang) * (40 + q * 20) - q * 10;
    ctx.save();
    ctx.globalAlpha *= still ? 0.95 : Math.min(1, q * 6 + 0.2, (1 - q) * 2.6);
    star(ctx, x, y, 8 + i * 2 + q * 3, starColors[i], q * 2.4 + i);
    ctx.restore();
  }
}

/** Entry point --------------------------------------------------------- */
export function drawActivity(
  ctx: CanvasRenderingContext2D,
  male: boolean,
  activity: Activity,
  t: number,
  still: boolean,
  paint: PaintItem,
  wrist:Point,
): void {
  ctx.save();
  try {
    switch (activity) {
      case 'tea':
      case 'coffee':
      case 'cake':
      case 'berry':
        drawFood(ctx, male, activity, t, still, paint, wrist);
        break;
      case 'ball':
        drawBall(ctx, t, still, paint);
        break;
      case 'music':
        drawMusic(ctx, t, still);
        break;
      case 'nap':
        drawNap(ctx, male, t, still);
        break;
      case 'pat':
        drawPat(ctx, male, t, still);
        break;
      case 'poke':
        drawPoke(ctx, male, t, still);
        break;
      case 'wave':
        drawWave(ctx, wrist, t, still);
        break;
    }
  } finally {
    ctx.restore();
  }
}
