import { holdOffset } from './puppet';

// Hand-held props for the puppet rig. All coordinates live in the 500 x 500
// illustration space; the hands close over the prop at (250 +/- 45, 300).
export type JobProp = 'parcel' | 'picture' | 'paper' | 'packed' | 'oops' | 'clock';

const C = {
  ink: '#2b2126',
  inkSoft: '#6a5560',
  warm: '#ffe3bf',
  cream: '#fff6e6',
  kraft: '#d69a5f',
  kraftDark: '#b67840',
  kraftLight: '#efc28c',
  tape: '#f6ecd2',
  red: '#d4595f',
  redDark: '#a83e49',
  gold: '#f4cb78',
  goldDark: '#b9853c',
  steel: '#c8d4e0',
  sky: '#bcdcf5',
  leaf: '#8cc57f',
  cloud: '#ffffff',
};

export function drawJob(
  ctx: CanvasRenderingContext2D,
  prop: JobProp,
  t: number,
  still: boolean,
  male: boolean,
) {
  const time = still ? 0 : t;
  const bob = holdOffset(time,still);
  const tilt = still ? 0 : Math.sin(time * 1.7) * 0.022;
  const lift = still ? 0 : Math.sin(time * 2.4 + 0.6) * 1.2;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.translate(250, 300 + bob);
  ctx.rotate(tilt);

  // Ground contact shadow keeps every prop anchored in front of the torso.
  ctx.save();
  ctx.globalAlpha *= 0.22;
  ctx.fillStyle = male ? '#1c1018' : '#10201f';
  ctx.beginPath();
  ctx.ellipse(0, 47, 42, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  switch (prop) {
    case 'parcel':
      drawParcel(ctx, time, still);
      break;
    case 'packed':
      drawPacked(ctx, time, still);
      break;
    case 'picture':
      drawPicture(ctx, time, still);
      break;
    case 'paper':
      drawPaper(ctx, time, still, lift);
      break;
    case 'clock':
      drawClock(ctx, time, still);
      break;
    case 'oops':
      drawOops(ctx, time, still);
      break;
  }

  ctx.restore();
}

// --- shared cel-shading helpers -------------------------------------------

function shape(
  ctx: CanvasRenderingContext2D,
  path: Path2D,
  fill: string | CanvasGradient,
  stroke: string = C.ink,
  width = 2,
) {
  ctx.fillStyle = fill;
  ctx.fill(path);
  if (width > 0) {
    ctx.lineWidth = width;
    ctx.strokeStyle = stroke;
    ctx.stroke(path);
  }
}

function outline(ctx: CanvasRenderingContext2D, path: Path2D, color = C.ink, width = 2) {
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke(path);
}

function sparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color = C.gold,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.22, -r * 0.22, r, 0);
  ctx.quadraticCurveTo(r * 0.22, r * 0.22, 0, r);
  ctx.quadraticCurveTo(-r * 0.22, r * 0.22, -r, 0);
  ctx.quadraticCurveTo(-r * 0.22, -r * 0.22, 0, -r);
  ctx.fill();
  ctx.restore();
}

function glint(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save();
  ctx.globalAlpha *= 0.85;
  sparkle(ctx, x, y, r, '#ffffff');
  ctx.restore();
}

// --- parcel: kraft package, tied with string and folded flaps ----------------

function drawParcel(ctx: CanvasRenderingContext2D, time: number, still: boolean) {
  const w = 44;
  const h = 33;

  // Back flap peeking above the box.
  shape(
    ctx,
    new Path2D(`M${-w + 6} ${-h} L0 ${-h - 13} L${w - 6} ${-h} Z`),
    C.kraftDark,
    C.ink,
    1.8,
  );

  // Box body with cel-shaded planes.
  const body = new Path2D(`M${-w} ${-h} H${w} V${h} H${-w} Z`);
  const paper = ctx.createLinearGradient(-w, -h, w, h);
  paper.addColorStop(0, C.kraftLight);
  paper.addColorStop(0.55, C.kraft);
  paper.addColorStop(1, C.kraftDark);
  shape(ctx, body, paper, C.ink, 2.2);

  // Upper light catch + lower shadow band (cel steps).
  ctx.save();
  ctx.clip(body);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(-w, -h);
  ctx.lineTo(w, -h);
  ctx.lineTo(w, -h + 9);
  ctx.lineTo(-w, -h + 13);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(120,70,30,0.22)';
  ctx.beginPath();
  ctx.moveTo(-w, h - 8);
  ctx.lineTo(w, h - 12);
  ctx.lineTo(w, h);
  ctx.lineTo(-w, h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Folded side flaps meeting the seam.
  shape(
    ctx,
    new Path2D(`M${-w} ${-h} L0 ${-h + 8} L${-w} ${-h + 20} Z`),
    C.kraftLight,
    C.inkSoft,
    1.5,
  );
  shape(
    ctx,
    new Path2D(`M${w} ${-h} L0 ${-h + 8} L${w} ${-h + 20} Z`),
    C.kraft,
    C.inkSoft,
    1.5,
  );
  // Centre seam shadow.
  ctx.strokeStyle = 'rgba(120,70,30,0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -h + 8);
  ctx.lineTo(0, h);
  ctx.stroke();

  // String cross: vertical + horizontal, with a bow knot.
  ctx.strokeStyle = C.redDark;
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(0, -h);
  ctx.lineTo(0, h);
  ctx.stroke();
  ctx.strokeStyle = C.red;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -h);
  ctx.lineTo(0, h);
  ctx.stroke();
  ctx.strokeStyle = C.redDark;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-w, -2);
  ctx.lineTo(w, -2);
  ctx.stroke();
  ctx.strokeStyle = C.red;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(-w, -2);
  ctx.lineTo(w, -2);
  ctx.stroke();

  // Bow loops.
  shape(
    ctx,
    new Path2D('M0 -2 C-14 -18 -22 -8 -11 -1 C-7 1 -2 0 0 -2 Z'),
    C.red,
    C.redDark,
    1.6,
  );
  shape(
    ctx,
    new Path2D('M0 -2 C14 -18 22 -8 11 -1 C7 1 2 0 0 -2 Z'),
    C.red,
    C.redDark,
    1.6,
  );
  shape(ctx, new Path2D('M-3 -3 H3 V3 H-3 Z'), C.redDark, C.ink, 1.4);
  // Tails.
  ctx.strokeStyle = C.redDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-2, 2);
  ctx.quadraticCurveTo(-8, 9, -10, 15);
  ctx.moveTo(2, 2);
  ctx.quadraticCurveTo(8, 9, 10, 15);
  ctx.stroke();
  ctx.strokeStyle = C.red;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-2, 2);
  ctx.quadraticCurveTo(-8, 9, -10, 15);
  ctx.moveTo(2, 2);
  ctx.quadraticCurveTo(8, 9, 10, 15);
  ctx.stroke();

  // Shipping label.
  shape(
    ctx,
    new Path2D(`M${-w + 6} 8 H-6 V22 H${-w + 6} Z`),
    C.cream,
    C.inkSoft,
    1.1,
  );
  ctx.strokeStyle = C.inkSoft;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-w + 10, 13);
  ctx.lineTo(-10, 13);
  ctx.moveTo(-w + 10, 17);
  ctx.lineTo(-14, 17);
  ctx.stroke();

  // Tape strip along the top edge.
  shape(
    ctx,
    new Path2D(`M-12 ${-h + 4} H12 V${-h + 11} H-12 Z`),
    'rgba(190,140,80,0.45)',
    'transparent',
    0,
  );

  if (!still) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.6);
    ctx.save();
    ctx.globalAlpha *= 0.5 + 0.45 * pulse;
    glint(ctx, 26, -h - 2, 3 + pulse * 1.6);
    ctx.restore();
  }
}

// --- packed: closed little box with a star sticker ---------------------------

function drawPacked(ctx: CanvasRenderingContext2D, time: number, still: boolean) {
  const w = 39;
  const h = 32;

  // Lid seam visible at the top.
  shape(
    ctx,
    new Path2D(`M${-w - 3} ${-h - 1} H${w + 3} V${-h + 12} H${-w - 3} Z`),
    '#f0c9a0',
    C.ink,
    1.9,
  );
  // body.
  const body = new Path2D(`M${-w} ${-h + 11} H${w} V${h} H${-w} Z`);
  const grad = ctx.createLinearGradient(-w, -h, w, h);
  grad.addColorStop(0, '#f5d3ab');
  grad.addColorStop(0.6, '#e0ab74');
  grad.addColorStop(1, '#c88a52');
  shape(ctx, body, grad, C.ink, 2.2);

  ctx.save();
  ctx.clip(body);
  ctx.fillStyle = 'rgba(255,255,255,0.30)';
  ctx.beginPath();
  ctx.moveTo(-w, -h + 11);
  ctx.lineTo(-w + 16, -h + 11);
  ctx.lineTo(-w + 6, h);
  ctx.lineTo(-w, h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Tape band wrapping the middle.
  shape(
    ctx,
    new Path2D(`M-7 ${-h + 11} H7 V${h} H-7 Z`),
    'rgba(250,240,215,0.75)',
    'rgba(150,110,70,0.5)',
    1.1,
  );

  // Little star sticker.
  const sway = still ? 0 : Math.sin(time * 2.2) * 0.08;
  ctx.save();
  ctx.translate(-18 + 0.5, 6);
  ctx.rotate(sway);
  star(ctx, 0, 0, 9, 4.2, C.gold, C.goldDark);
  ctx.restore();

  // Corner shine.
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(w - 13, -h + 16);
  ctx.lineTo(w - 4, -h + 16);
  ctx.stroke();

  if (!still) {
    const p = 0.5 + 0.5 * Math.sin(time * 3.1 + 0.4);
    ctx.save();
    ctx.globalAlpha *= 0.4 + 0.5 * p;
    sparkle(ctx, 20, -h - 6, 2.4 + p * 1.4, '#fff3c4');
    ctx.restore();
  }
}

function star(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  fill: string,
  edge: string,
) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = edge;
  ctx.stroke();
}

// --- picture: mini framed landscape -----------------------------------------

function drawPicture(ctx: CanvasRenderingContext2D, time: number, still: boolean) {
  const w = 37;
  const h = 30;

  // Wooden frame.
  const frame = new Path2D(`M${-w} ${-h} H${w} V${h} H${-w} Z`);
  const wood = ctx.createLinearGradient(-w, -h, w, h);
  wood.addColorStop(0, '#c98c55');
  wood.addColorStop(0.5, '#a86a3c');
  wood.addColorStop(1, '#8a5230');
  shape(ctx, frame, wood, C.ink, 2.2);

  // Inner mat.
  const mat = new Path2D(`M${-w + 6} ${-h + 6} H${w - 6} V${h - 6} H${-w + 6} Z`);
  shape(ctx, mat, C.cream, C.inkSoft, 1.2);

  // Canvas.
  const inner = new Path2D(`M${-w + 10} ${-h + 10} H${w - 10} V${h - 10} H${-w + 10} Z`);
  ctx.save();
  ctx.clip(inner);
  const sky = ctx.createLinearGradient(0, -h + 10, 0, h - 10);
  sky.addColorStop(0, '#9fd4f2');
  sky.addColorStop(0.6, C.sky);
  sky.addColorStop(1, '#f5e6c0');
  ctx.fillStyle = sky;
  ctx.fillRect(-w, -h, w * 2, h * 2);

  // Sun.
  ctx.fillStyle = '#ffd479';
  ctx.beginPath();
  ctx.arc(12, -10, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,90,0.7)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Distant hills.
  ctx.fillStyle = '#a8cf9e';
  ctx.beginPath();
  ctx.moveTo(-w, 4);
  ctx.quadraticCurveTo(-8, -8, 6, 6);
  ctx.quadraticCurveTo(20, 0, w, 8);
  ctx.lineTo(w, h);
  ctx.lineTo(-w, h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7dba76';
  ctx.beginPath();
  ctx.moveTo(-w, 12);
  ctx.quadraticCurveTo(-6, 4, 12, 14);
  ctx.quadraticCurveTo(24, 10, w, 16);
  ctx.lineTo(w, h);
  ctx.lineTo(-w, h);
  ctx.closePath();
  ctx.fill();

  // Little tree.
  ctx.fillStyle = '#6ea868';
  ctx.beginPath();
  ctx.arc(-16, 8, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5c8f57';
  ctx.fillRect(-17.5, 9, 3, 10);

  // Cloud drifting slowly when animated.
  const drift = still ? 0 : Math.sin(time * 0.9) * 4;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(-4 + drift, -12, 5, 0, Math.PI * 2);
  ctx.arc(2 + drift, -14, 6, 0, Math.PI * 2);
  ctx.arc(7 + drift, -11, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Frame bevel highlights.
  ctx.strokeStyle = 'rgba(255,240,210,0.55)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-w + 2, h - 6);
  ctx.lineTo(-w + 2, -h + 2);
  ctx.lineTo(w - 6, -h + 2);
  ctx.stroke();

  outline(ctx, frame, C.ink, 2.2);

  // Hanging string.
  ctx.strokeStyle = C.inkSoft;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-14, -h);
  ctx.lineTo(0, -h - 11);
  ctx.lineTo(14, -h);
  ctx.stroke();
  ctx.fillStyle = C.gold;
  ctx.beginPath();
  ctx.arc(0, -h - 11, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = C.goldDark;
  ctx.lineWidth = 1;
  ctx.stroke();

  if (!still) {
    const p = 0.5 + 0.5 * Math.sin(time * 2.3 + 1);
    ctx.save();
    ctx.globalAlpha *= 0.35 + 0.45 * p;
    glint(ctx, w - 2, -h + 1, 2.4 + p * 1.2);
    ctx.restore();
  }
}

// --- paper: lined note with a folded corner ---------------------------------

function drawPaper(ctx: CanvasRenderingContext2D, _time: number, still: boolean, lift: number) {
  const w = 34;
  const h = 38;
  const corner = 12;

  // Slight flutter.
  const flutter = still ? 0 : Math.sin(_time * 2.9) * 0.02;
  ctx.save();
  ctx.rotate(flutter);
  ctx.translate(0, lift * 0.4);

  // Page shadow.
  ctx.save();
  ctx.globalAlpha *= 0.18;
  ctx.fillStyle = C.ink;
  ctx.beginPath();
  ctx.moveTo(-w - 6, -h + 5);
  ctx.lineTo(w - 2, -h + 6);
  ctx.lineTo(w - 2, h + 2);
  ctx.lineTo(-w - 4, h + 3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const sheet = new Path2D(
    `M${-w} ${-h} H${w - corner} L${w} ${-h + corner} V${h} H${-w} Z`,
  );
  const paper = ctx.createLinearGradient(-w, -h, w, h);
  paper.addColorStop(0, '#ffffff');
  paper.addColorStop(0.7, '#fbf3e2');
  paper.addColorStop(1, '#e8dcc5');
  shape(ctx, sheet, paper, C.ink, 2);

  // Ruled lines.
  ctx.save();
  ctx.clip(sheet);
  ctx.strokeStyle = 'rgba(120,150,180,0.55)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const y = -h + 18 + i * 8;
    ctx.beginPath();
    ctx.moveTo(-w + 7, y);
    ctx.lineTo(w - 8, y);
    ctx.stroke();
  }
  // Red margin rule.
  ctx.strokeStyle = 'rgba(214,110,110,0.7)';
  ctx.beginPath();
  ctx.moveTo(-w + 12, -h + 6);
  ctx.lineTo(-w + 12, h - 4);
  ctx.stroke();
  // Handwriting strokes on the lines.
  ctx.strokeStyle = 'rgba(70,85,110,0.75)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    const y = -h + 17 + i * 8;
    const len = 12 + ((i * 7) % 9);
    ctx.beginPath();
    ctx.moveTo(-w + 16, y);
    ctx.quadraticCurveTo(-w + 16 + len * 0.45, y - 2.4, -w + 16 + len * 0.72, y);
    ctx.quadraticCurveTo(-w + 16 + len * 0.88, y + 1.8, -w + 16 + len, y - 0.6);
    ctx.stroke();
  }
  ctx.restore();

  // Folded corner flap.
  const fold = new Path2D(
    `M${w - corner} ${-h} L${w} ${-h + corner} L${w - corner} ${-h + corner} Z`,
  );
  const foldGrad = ctx.createLinearGradient(w - corner, -h, w, -h + corner);
  foldGrad.addColorStop(0, '#e6d9c0');
  foldGrad.addColorStop(1, '#cbbb9c');
  shape(ctx, fold, foldGrad, C.inkSoft, 1.4);

  outline(ctx, sheet, C.ink, 2);

  if (!still) {
    const p = 0.5 + 0.5 * Math.sin(_time * 2.1 + 0.8);
    ctx.save();
    ctx.globalAlpha *= 0.35 + 0.4 * p;
    glint(ctx, -w + 3, -h + 3, 2.2 + p * 1.1);
    ctx.restore();
  }
  ctx.restore();
}

// --- clock: gold twin-bell alarm clock --------------------------------------

function drawClock(ctx: CanvasRenderingContext2D, time: number, still: boolean) {
  const r = 31;

  // Legs.
  ctx.strokeStyle = C.goldDark;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-17, r - 2);
  ctx.lineTo(-22, r + 11);
  ctx.moveTo(17, r - 2);
  ctx.lineTo(22, r + 11);
  ctx.stroke();
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-17, r - 2);
  ctx.lineTo(-22, r + 11);
  ctx.moveTo(17, r - 2);
  ctx.lineTo(22, r + 11);
  ctx.stroke();

  // Bells.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 20, -r + 2);
    ctx.rotate(side * -0.5);
    const bell = new Path2D('M-12 0 A12 12 0 0 1 12 0 Z');
    const bellGrad = ctx.createLinearGradient(-12, -12, 12, 0);
    bellGrad.addColorStop(0, '#ffe29a');
    bellGrad.addColorStop(0.5, C.gold);
    bellGrad.addColorStop(1, C.goldDark);
    shape(ctx, bell, bellGrad, C.ink, 1.9);
    ctx.fillStyle = C.goldDark;
    ctx.beginPath();
    ctx.arc(0, -12, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Top handle.
  ctx.strokeStyle = C.goldDark;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, -r - 1, 5.5, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, -r - 1, 5.5, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();

  // Body casing.
  const case1 = new Path2D();
  case1.arc(0, 0, r + 5, 0, Math.PI * 2);
  const gold = ctx.createRadialGradient(-10, -12, 4, 0, 0, r + 8);
  gold.addColorStop(0, '#ffe7a6');
  gold.addColorStop(0.55, C.gold);
  gold.addColorStop(1, C.goldDark);
  shape(ctx, case1, gold, C.ink, 2.2);

  // Face.
  const face = new Path2D();
  face.arc(0, 0, r - 2, 0, Math.PI * 2);
  const dial = ctx.createRadialGradient(-8, -10, 3, 0, 0, r);
  dial.addColorStop(0, '#fffdf4');
  dial.addColorStop(1, '#f2e3c2');
  shape(ctx, face, dial, C.inkSoft, 1.6);

  // Hour ticks.
  ctx.strokeStyle = C.inkSoft;
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const inner = i % 3 === 0 ? r - 11 : r - 7.5;
    ctx.moveTo(Math.sin(a) * inner, -Math.cos(a) * inner);
    ctx.lineTo(Math.sin(a) * (r - 4.5), -Math.cos(a) * (r - 4.5));
  }
  ctx.lineWidth = 2;
  ctx.stroke();

  // Hands rotate with real elapsed time, but stay put when the scene is still.
  const seconds = still ? 0 : time;
  const minuteA = still ? Math.PI * 0.62 : seconds * 0.35;
  const hourA = still ? Math.PI * 0.2 : seconds * 0.08;
  const hand = (a: number, len: number, width: number, color: string) => {
    ctx.save();
    ctx.rotate(a);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(0, -len);
    ctx.stroke();
    ctx.restore();
  };
  hand(hourA, 14, 3.4, C.ink);
  hand(minuteA, 20, 2.6, C.ink);
  hand(minuteA, 20, 1.1, C.inkSoft);

  // Centre pin.
  ctx.fillStyle = C.goldDark;
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff2c0';
  ctx.beginPath();
  ctx.arc(-0.8, -0.8, 1.2, 0, Math.PI * 2);
  ctx.fill();

  // Glass glint.
  ctx.save();
  ctx.globalAlpha *= 0.5;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(-10, -13, 8, 4, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (!still) {
    // Small ringing ticks beside the bells.
    const ring = 0.5 + 0.5 * Math.sin(time * 9);
    ctx.save();
    ctx.globalAlpha *= 0.25 + 0.5 * ring;
    ctx.strokeStyle = '#fff1c0';
    ctx.lineWidth = 1.6;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * (r + 9), -r - 4);
      ctx.lineTo(side * (r + 14), -r - 8);
      ctx.moveTo(side * (r + 8), 0);
      ctx.lineTo(side * (r + 14), 0);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// --- oops: crumpled paper ball ----------------------------------------------

function drawOops(ctx: CanvasRenderingContext2D, time: number, still: boolean) {
  const r = 30;
  const wob = still ? 0 : Math.sin(time * 5.2) * 0.05;
  ctx.save();
  ctx.rotate(wob);

  // Crumpled silhouette: a bumpy cloud-like blob.
  const blob = new Path2D();
  blob.moveTo(-r, -4);
  blob.quadraticCurveTo(-r - 4, -r * 0.7, -r * 0.42, -r * 0.8);
  blob.quadraticCurveTo(-r * 0.2, -r * 1.2, r * 0.2, -r * 0.98);
  blob.quadraticCurveTo(r * 0.75, -r * 1.05, r * 0.86, -r * 0.4);
  blob.quadraticCurveTo(r * 1.14, -r * 0.1, r * 0.92, r * 0.42);
  blob.quadraticCurveTo(r * 0.9, r * 0.98, r * 0.3, r * 0.96);
  blob.quadraticCurveTo(r * 0.02, r * 1.2, -r * 0.34, r * 0.92);
  blob.quadraticCurveTo(-r * 0.92, r * 0.95, -r * 0.9, r * 0.32);
  blob.quadraticCurveTo(-r * 1.12, r * 0.05, -r, -4);
  blob.closePath();

  const grad = ctx.createRadialGradient(-10, -12, 4, 0, 0, r + 6);
  grad.addColorStop(0, '#fffefa');
  grad.addColorStop(0.55, '#f4ede0');
  grad.addColorStop(1, '#d8cdb8');
  shape(ctx, blob, grad, C.ink, 2.1);

  // Cel shadow crescent.
  ctx.save();
  ctx.clip(blob);
  ctx.fillStyle = 'rgba(120,105,90,0.22)';
  ctx.beginPath();
  ctx.ellipse(16, 18, 34, 26, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crease folds: long grounding strokes plus a few short kinks.
  ctx.strokeStyle = 'rgba(120,105,90,0.85)';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(-15, -14);
  ctx.quadraticCurveTo(-4, -6, -9, 4);
  ctx.quadraticCurveTo(-13, 12, -4, 19);
  ctx.moveTo(4, -19);
  ctx.quadraticCurveTo(11, -6, 5, 3);
  ctx.quadraticCurveTo(0, 10, 9, 17);
  ctx.moveTo(-19, 3);
  ctx.quadraticCurveTo(-10, 6, -2, 0);
  ctx.moveTo(13, -12);
  ctx.quadraticCurveTo(19, -3, 14, 6);
  ctx.stroke();

  // Kinks.
  ctx.strokeStyle = 'rgba(150,135,115,0.7)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-2, -10);
  ctx.lineTo(2, -5);
  ctx.lineTo(-1, 0);
  ctx.moveTo(9, 6);
  ctx.lineTo(13, 9);
  ctx.lineTo(11, 14);
  ctx.stroke();

  // Little sweat-drop or bounce for the "oops" feel.
  if (!still) {
    const p = 0.5 + 0.5 * Math.sin(time * 4.4);
    ctx.save();
    ctx.globalAlpha *= 0.55 + 0.35 * p;
    ctx.fillStyle = '#ffd9a3';
    ctx.beginPath();
    ctx.arc(24, -r - 6 - p * 3, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}
