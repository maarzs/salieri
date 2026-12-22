export type RareKind = 'butterfly' | 'comet' | 'sneeze';

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (x: number) => 0.5 - 0.5 * Math.cos(clamp(x, 0, 1) * Math.PI);
const fade = (t: number, t0: number, t1: number) => {
  if (t <= t0 || t >= t1) return 0;
  const p = (t - t0) / (t1 - t0);
  return Math.min(1, p * 8) * Math.min(1, (1 - p) * 8);
};
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function butterfly(ctx: CanvasRenderingContext2D, t: number) {
  const life = fade(t, 0.05, 3.95);
  if (life <= 0) return;
  const p = clamp(t / 4, 0, 1);
  // Path: from lower right, flutter up to hair, linger, then leave top left.
  let x: number, y: number;
  if (p < 0.42) {
    const q = ease(p / 0.42);
    x = 412 + (320 - 412) * q;
    y = 305 + (62 - 305) * q;
  } else if (p < 0.68) {
    const q = (p - 0.42) / 0.26;
    x = 320 + Math.sin(q * Math.PI) * 14;
    y = 62 - Math.sin(q * Math.PI * 2) * 10;
  } else {
    const q = ease((p - 0.68) / 0.32);
    x = 320 + (95 - 320) * q;
    y = 62 + (55 - 62) * q;
  }
  x += Math.sin(t * 7.5) * 6;
  y += Math.cos(t * 6.2) * 5;
  const beat = Math.abs(Math.sin(t * 13));
  const wing = 0.25 + beat * 0.75;
  const angle = -0.35 + Math.sin(t * 3) * 0.25;

  ctx.save();
  ctx.globalAlpha = life;
  ctx.translate(x, y);
  ctx.rotate(angle);
  // glow
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
  glow.addColorStop(0, 'rgba(255,236,170,.42)');
  glow.addColorStop(1, 'rgba(255,236,170,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, TAU);
  ctx.fill();

  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.scale(dir * wing, 1);
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.bezierCurveTo(14, -26, 36, -24, 38, -6);
    ctx.bezierCurveTo(39, 6, 22, 12, 8, 6);

    ctx.closePath();
    const g = ctx.createLinearGradient(0, -24, 36, 8);
    g.addColorStop(0, '#fff1b8');
    g.addColorStop(0.55, '#ffb86b');
    g.addColorStop(1, '#f07ea2');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(120,70,40,.55)';
    ctx.stroke();
    // lower wing
    ctx.beginPath();
    ctx.moveTo(2, 4);
    ctx.bezierCurveTo(16, 10, 26, 22, 18, 30);
    ctx.bezierCurveTo(10, 34, 2, 22, 0, 8);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,214,150,.92)';
    ctx.fill();
    ctx.stroke();
    // wing spots
    ctx.beginPath();
    ctx.arc(24, -10, 3.2, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(14, 16, 2.1, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fill();
    ctx.restore();
  }
  // body
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.4, 9, 0, 0, TAU);
  ctx.fillStyle = '#5a3a2c';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -10, 2.6, 0, TAU);
  ctx.fillStyle = '#4a2e22';
  ctx.fill();
  // antennae
  ctx.strokeStyle = 'rgba(90,58,44,.8)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-1, -11);
  ctx.quadraticCurveTo(-5, -18, -8, -19);
  ctx.moveTo(1, -11);
  ctx.quadraticCurveTo(5, -18, 8, -19);
  ctx.stroke();
  ctx.restore();
}

function comet(ctx: CanvasRenderingContext2D, t: number) {
  const life = fade(t, 0.05, 3.95);
  if (life <= 0) return;
  const p = clamp(t / 3.2, 0, 1);
  const x = 70 + p * 340;
  const y = 62 - Math.sin(p * Math.PI) * 26 + p * 12;
  const ang = Math.atan2(-Math.sin(p * Math.PI) * 26 + 12, 340);

  ctx.save();
  ctx.globalAlpha = life;
  // trail
  const tail = ctx.createLinearGradient(x, y, x - Math.cos(ang) * 150, y - Math.sin(ang) * 150);
  tail.addColorStop(0, 'rgba(255,248,200,.95)');
  tail.addColorStop(0.35, 'rgba(255,200,110,.55)');
  tail.addColorStop(1, 'rgba(180,190,255,0)');
  ctx.strokeStyle = tail;
  ctx.lineCap = 'round';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - Math.cos(ang) * 150, y - Math.sin(ang) * 150);
  ctx.stroke();

  // head glow
  const g = ctx.createRadialGradient(x, y, 1, x, y, 22);
  g.addColorStop(0, 'rgba(255,255,240,1)');
  g.addColorStop(0.35, 'rgba(255,226,140,.85)');
  g.addColorStop(1, 'rgba(255,226,140,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, 22, 0, TAU);
  ctx.fill();
  // star core
  ctx.fillStyle = '#fffdf0';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 9 : 2.6;
    const a = (i / 8) * TAU - Math.PI / 2;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();

  // sparkling particles behind the head
  for (let i = 0; i < 22; i++) {
    const seed = hash(i + 1);
    const lag = 0.15 + seed * 0.95;
    const pp = clamp(p - lag * 0.35, 0, 1);
    const px = 70 + pp * 340 + (hash(i * 3.1) - 0.5) * 20;
    const py = 62 - Math.sin(pp * Math.PI) * 26 + pp * 12 + (hash(i * 7.7) - 0.5) * 26;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 6 + i * 1.3));
    const r = 1 + hash(i * 2.3) * 2.2;
    ctx.globalAlpha = life * tw * (1 - lag * 0.6);
    ctx.fillStyle = i % 3 === 0 ? '#ffe9a0' : '#fff8e6';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, TAU);
    ctx.fill();
    if (i % 4 === 0) {
      ctx.strokeStyle = 'rgba(255,245,200,.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px - r * 2.2, py);
      ctx.lineTo(px + r * 2.2, py);
      ctx.moveTo(px, py - r * 2.2);
      ctx.lineTo(px, py + r * 2.2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function sneeze(ctx: CanvasRenderingContext2D, t: number) {
  const life = fade(t, 0.05, 3.95);
  if (life <= 0) return;
  const cx = 282;
  const cy = 210;
  // puff expands shortly after start near the character's side (not over the face)
  const puff = clamp((t - 0.35) / 1.1, 0, 1);
  if (puff > 0 && puff < 1) {
    const r = 10 + ease(puff) * 44;
    const a = (1 - puff) * 0.55;
    ctx.save();
    ctx.globalAlpha = life;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const ox = cx + 18 + i * 10 + puff * 16;
      const oy = cy - 8 + Math.sin(i * 2 + puff * 5) * 8;
      ctx.moveTo(ox + r * 0.5, oy);
      ctx.arc(ox, oy, r * (0.42 - i * 0.06), 0, TAU);
    }
    ctx.fill();
    ctx.restore();
  }
  // little bouncing sneeze sparks
  for (let i = 0; i < 6; i++) {
    const t0 = 0.15 + i * 0.08;
    const dt = t - t0;
    if (dt < 0 || dt > 1.6) continue;
    const q = dt / 1.6;
    const dir = i % 2 === 0 ? 1 : -1;
    const vx = dir * (38 + hash(i + 5) * 34);
    const x = cx + vx * q + 10;
    const bounce = Math.abs(Math.sin(q * Math.PI * 2.2)) * (1 - q) * 26;
    const y = cy - 6 - bounce;
    const s = (1 - q) * 1.1;
    const a = (1 - q) * (0.55 + 0.45 * Math.abs(Math.sin(dt * 16 + i)));
    ctx.save();
    ctx.globalAlpha = life * a;
    ctx.translate(x, y);
    ctx.rotate(q * 2.4 * dir + i);
    ctx.fillStyle = i % 2 === 0 ? '#ffe06a' : '#ff9fb5';
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const rr = (k % 2 === 0 ? 7 : 2.4) * s;
      const aa = (k / 8) * TAU;
      ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export function drawRare(
  ctx: CanvasRenderingContext2D,
  kind: RareKind,
  t: number,
  still: boolean,
): void {
  const time = still ? 1.35 : Number.isFinite(t) ? clamp(t, 0, 4) : 0;
  ctx.save();
  if (kind === 'butterfly') butterfly(ctx, time);
  else if (kind === 'comet') comet(ctx, time);
  else if (kind === 'sneeze') sneeze(ctx, time);
  ctx.restore();
}
