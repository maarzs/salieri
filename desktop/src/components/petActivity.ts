import type {Activity} from '../utils/pet';

type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;
const HAND = {x: 330, y: 262};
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

/** burst of crumbs / sparkles behind a point */
function burst(
  ctx: Ctx,
  x: number,
  y: number,
  p: number,
  color: string,
  count: number,
  seed: number,
) {
  const a = 1 - p;
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha *= a;
  for (let i = 0; i < count; i++) {
    const ang = rnd(seed + i) * TAU;
    const dist = (16 + rnd(seed + i * 3.3) * 26) * p;
    const px = x + Math.cos(ang) * dist;
    const py = y + Math.sin(ang) * dist - p * 8;
    if (i % 2 === 0) dot(ctx, px, py, 2.6 + rnd(seed + i) * 2, color);
    else star(ctx, px, py, 5 + rnd(seed + i) * 3, color, rnd(i) * 2);
  }
  ctx.restore();
}

/** Vignettes ---------------------------------------------------------- */

function drawCup(ctx: Ctx, kind: 'tea' | 'coffee') {
  const warm = kind === 'tea' ? '#f4b475' : '#b9794a';
  const steam = kind === 'tea' ? '#8ec9a8' : '#c9a486';
  // saucer
  blob(ctx, 0, 20, 30, 8, '#efe4d3');
  // cup body
  ctx.beginPath();
  ctx.moveTo(-22, -14);
  ctx.lineTo(22, -14);
  ctx.quadraticCurveTo(20, 22, 0, 22);
  ctx.quadraticCurveTo(-20, 22, -22, -14);
  ctx.closePath();
  ctx.fillStyle = '#fffaf2';
  ctx.fill();
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  // drink surface
  blob(ctx, 0, -13, 21, 6.5, warm);
  // handle
  ctx.beginPath();
  ctx.arc(24, -2, 11, -1.4, 1.5);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#fffaf2';
  ctx.lineWidth = 4.4;
  ctx.stroke();
  // stripe + highlight
  ellipse(ctx, -8, 6, 4, 9, 0.3);
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha *= 0.75;
  ctx.fill();
  ctx.globalAlpha /= 0.75;
  // steam
  ctx.beginPath();
  for (let i = 0; i < 2; i++) {
    ctx.moveTo(-8 + i * 16, -22);
    ctx.quadraticCurveTo(-14 + i * 16, -32, -6 + i * 16, -40);
    ctx.quadraticCurveTo(0 + i * 16, -47, -7 + i * 16, -54);
  }
  ctx.strokeStyle = steam;
  ctx.lineWidth = 4;
  ctx.globalAlpha *= 0.85;
  ctx.stroke();
  ctx.globalAlpha /= 0.85;
}

function drawCake(ctx: Ctx) {
  // plate
  blob(ctx, 0, 22, 34, 8, '#f2e7d8');
  // slice body
  ctx.beginPath();
  ctx.moveTo(-24, 20);
  ctx.lineTo(-14, -10);
  ctx.lineTo(20, -10);
  ctx.lineTo(22, 20);
  ctx.closePath();
  ctx.fillStyle = '#fbd9a0';
  ctx.fill();
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  // cream band
  ctx.beginPath();
  ctx.moveTo(-18, 3);
  ctx.quadraticCurveTo(0, 10, 19, 2);
  ctx.lineTo(20, -6);
  ctx.quadraticCurveTo(0, 2, -16, -5);
  ctx.closePath();
  ctx.fillStyle = '#fff4e2';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  // frosting swirl
  blob(ctx, -1, -16, 21, 9, '#ffb3c7');
  blob(ctx, 3, -26, 10, 6, '#ffc8d6');
  // strawberry
  blob(ctx, 12, -32, 8, 7.5, '#ef4a5e');
  ctx.beginPath();
  ctx.moveTo(6, -38);
  ctx.lineTo(12, -45);
  ctx.lineTo(18, -38);
  ctx.closePath();
  ctx.fillStyle = '#63b96a';
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.stroke();
}

function drawBerry(ctx: Ctx) {
  blob(ctx, 0, 4, 24, 26, '#ef4a5e');
  // seeds
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.4;
    dot(ctx, Math.cos(a) * 12, 5 + Math.sin(a) * 14, 1.9, '#ffe9a6', false);
  }
  // leaves
  ctx.beginPath();
  for (let i = -2; i <= 2; i++) {
    ctx.moveTo(0, -20);
    ctx.quadraticCurveTo(i * 9 - 3, -34, i * 12, -22);
  }
  ctx.closePath();
  ctx.fillStyle = '#63b96a';
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  // stem
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.lineTo(2, -32);
  ctx.strokeStyle = '#3f8f4c';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.stroke();
}

const FOOD_DRAW: Record<'tea' | 'coffee' | 'cake' | 'berry', (c: Ctx) => void> = {
  tea: (c) => drawCup(c, 'tea'),
  coffee: (c) => drawCup(c, 'coffee'),
  cake: drawCake,
  berry: drawBerry,
};

const FOOD_COLOR: Record<'tea' | 'coffee' | 'cake' | 'berry', string> = {
  tea: '#f4b475',
  coffee: '#b9794a',
  cake: '#ffb3c7',
  berry: '#ef4a5e',
};

function drawFood(ctx: Ctx, male: boolean, kind: 'tea' | 'coffee' | 'cake' | 'berry', t: number, still: boolean) {
  const mouthX = 240;
  const mouthY = male ? 222 : 201;
  const u = still ? 0.14 : phase(t, 0, 4);
  // lift 0..0.55, bite 0.55..0.7, crumb fade 0.7..1
  const lift = u < 0.55 ? u / 0.55 : 1;
  const ease = 1 - Math.pow(1 - lift, 2.2);
  const retreat = u > 0.7 ? (u - 0.7) / 0.3 : 0;
  const k = ease * (1 - retreat);
  const x = HAND.x + (mouthX - HAND.x) * k;
  const y = HAND.y + (mouthY - HAND.y) * k - Math.sin(k * Math.PI) * 26;
  const scale = 0.72 + 0.3 * k;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.14 * k + (still ? 0 : Math.sin(t * 5) * 0.03));
  ctx.scale(scale, scale);
  if (still) {
    // mid-lift, slightly tipped toward the mouth
    ctx.rotate(-0.18);
  }
  ctx.globalAlpha *= 0.35 + 0.65 * k;
  FOOD_DRAW[kind](ctx);
  ctx.restore();

  // crumbs / sparkles at the mouth after the bite
  if (!still) {
    const p = u > 0.6 ? Math.min(1, (u - 0.6) / 0.32) : 0;
    if (p > 0) {
      burst(ctx, mouthX + 4, mouthY + 8, p, FOOD_COLOR[kind], 6, 3.6);
      if (kind === 'tea' || kind === 'coffee') {
        ctx.save();
        ctx.globalAlpha *= 1 - p;
        star(ctx, mouthX - 22, mouthY - 22 - p * 14, 7, '#ffffff', p * 2);
        ctx.restore();
      }
    }
  }
}

function drawBook(ctx: Ctx, male: boolean, t: number, still: boolean) {
  const bob = still ? 0 : Math.sin(t * 2.2) * 3;
  ctx.save();
  ctx.translate(240, (male ? 292 : 272) + bob);
  ctx.rotate(-0.05);
  // cover
  ctx.beginPath();
  const w = 74;
  const h = 52;
  ctx.moveTo(-w, -h + 8);
  ctx.quadraticCurveTo(-w * 0.4, -h - 4, 0, -h + 8);
  ctx.quadraticCurveTo(w * 0.4, -h - 4, w, -h + 8);
  ctx.lineTo(w, h - 8);
  ctx.quadraticCurveTo(w * 0.4, h - 20, 0, h - 8);
  ctx.quadraticCurveTo(-w * 0.4, h - 20, -w, h - 8);
  ctx.closePath();
  ctx.fillStyle = '#7bb4e8';
  ctx.fill();
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  // pages
  ctx.beginPath();
  ctx.moveTo(-w + 10, -h + 16);
  ctx.quadraticCurveTo(-w * 0.4, -h + 4, 0, -h + 16);
  ctx.quadraticCurveTo(w * 0.4, -h + 4, w - 10, -h + 16);
  ctx.lineTo(w - 10, h - 16);
  ctx.quadraticCurveTo(w * 0.4, h - 26, 0, h - 16);
  ctx.quadraticCurveTo(-w * 0.4, h - 26, -w + 10, h - 16);
  ctx.closePath();
  ctx.fillStyle = '#fffaf0';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  // spine
  ctx.beginPath();
  ctx.moveTo(0, -h + 8);
  ctx.lineTo(0, h - 8);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;
  ctx.stroke();
  // text lines
  ctx.strokeStyle = '#a8b8c9';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  for (let s = -1; s <= 1; s += 2) {
    for (let i = 0; i < 3; i++) {
      const y = -h + 24 + i * 13;
      ctx.beginPath();
      ctx.moveTo(s * 14, y);
      ctx.lineTo(s * 48, y + 3);
      ctx.stroke();
    }
  }
  // page highlight
  ctx.beginPath();
  ctx.moveTo(-w + 14, -h + 20);
  ctx.lineTo(-w + 14, h - 22);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.globalAlpha *= 0.6;
  ctx.stroke();
  ctx.restore();

  if (still) star(ctx, 300, 226, 9, '#ffd86b', 0.3);
}

function drawBall(ctx: Ctx, t: number, still: boolean) {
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

  ctx.save();
  ctx.translate(bx, y);
  ctx.scale(squash, 2 - squash);
  ctx.rotate(spin);
  dot(ctx, 0, 0, r, '#ff8a5c', true);
  // panels
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.quadraticCurveTo(0, -12, r, 0);
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(-12, 0, 0, r);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.fillStyle = '#ffd86b';
  ctx.beginPath();
  ctx.arc(-r * 0.2, -r * 0.1, r * 0.34, 0, TAU);
  ctx.fill();
  ellipse(ctx, -r * 0.35, -r * 0.42, r * 0.3, r * 0.17, -0.5);
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha *= 0.8;
  ctx.fill();
  ctx.globalAlpha /= 0.8;
  ctx.restore();

  if (!still && bounce < 0.18) {
    ctx.save();
    ctx.globalAlpha *= 1 - bounce / 0.18;
    star(ctx, bx - 40, floor - 12, 7, '#ffd86b', 0.4);
    star(ctx, bx + 42, floor - 20, 6, '#ffe9a6', 0.8);
    ctx.restore();
  }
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
  const cx = 300;
  const cy = male ? 168 : 150;
  for (let i = 0; i < 4; i++) {
    const p = still ? 0.3 + i * 0.16 : phase(t + i * 0.55, 0, 2.2);
    const ang = -0.9 + i * 0.42;
    const x = cx + Math.cos(ang) * (34 + p * 30);
    const y = cy + Math.sin(ang) * (26 + p * 24) - p * 10;
    ctx.save();
    ctx.globalAlpha *= still ? 0.95 : Math.min(1, (1 - p) * 2.2, p * 6 + 0.3);
    heart(ctx, x, y, 0.72 + i * 0.06 + p * 0.16, i % 2 ? '#ff8fb1' : '#ff5c7a', Math.sin(i * 2.1) * 0.25);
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
  // little burst stars
  star(ctx, 84, -66, 11, '#ff8fb1', 0.4);
  star(ctx, -96, 16, 9, '#a78bfa', 0.1);
  star(ctx, 92, 22, 8, '#ffd86b', 0.7);
  ctx.restore();
}

function drawWave(ctx: Ctx, male: boolean, t: number, still: boolean) {
  const hx = 344;
  const hy = male ? 236 : 232;
  // motion arc + stars
  ctx.save();
  const p = still ? 0.5 : phase(t, 0, 1.4);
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
    const q = still ? 0.35 + i * 0.24 : phase(t + i * 0.4, 0, 1.6);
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
): void {
  ctx.save();
  try {
    switch (activity) {
      case 'tea':
      case 'coffee':
      case 'cake':
      case 'berry':
        drawFood(ctx, male, activity, t, still);
        break;
      case 'read':
        drawBook(ctx, male, t, still);
        break;
      case 'ball':
        drawBall(ctx, t, still);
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
        drawWave(ctx, male, t, still);
        break;
    }
  } finally {
    ctx.restore();
  }
}
