import type {Activity} from '../utils/pet';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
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

/** progress 0..1 across the 4s window, wraps so loops restart cleanly */
function phase(t: number, start: number, dur: number) {
  const u = (t - start) / dur;
  return u - Math.floor(u);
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
      case 'music':
        drawMusic(ctx, t, still);
        break;
      case 'nap':
        drawNap(ctx, male, t, still);
        break;
      case 'poke':
        drawPoke(ctx, male, t, still);
        break;
    }
  } finally {
    ctx.restore();
  }
}
