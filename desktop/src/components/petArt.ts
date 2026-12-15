import type {Outfit} from '../utils/pet';

const INK = '#3a2a24';
const GOLD = '#f2b632';
const GOLD_HI = '#fff3b0';
const GOLD_LO = '#b97a12';

const line = (ctx: CanvasRenderingContext2D, width: number, color = INK) => {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
};

const ellipse = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot = 0,
) => {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
};

const fillStroke = (ctx: CanvasRenderingContext2D, fill: string | CanvasGradient, width: number, stroke = INK) => {
  ctx.fillStyle = fill;
  ctx.fill();
  line(ctx, width, stroke);
  ctx.stroke();
};

const catEars = (ctx: CanvasRenderingContext2D, y: number) => {
  ctx.save();
  for (const dir of [-1, 1]) {
    const cx = 240 + dir * 66;
    ctx.save();
    ctx.beginPath();
    ctx.translate(cx,y);
    ctx.scale(dir,1);
    ctx.moveTo(-36, 24);
    ctx.quadraticCurveTo(-14, -6, 18, -14);
    ctx.quadraticCurveTo(29, -13, 26, 52);
    ctx.quadraticCurveTo(5, 29, -36, 24);
    ctx.closePath();
    fillStroke(ctx, '#493943', 4);
    ctx.beginPath();
    ctx.moveTo(-16,18);
    ctx.quadraticCurveTo(-6,7,14,-2);
    ctx.lineTo(18,32);
    ctx.closePath();
    ctx.fillStyle = '#f9a6b0';
    ctx.fill();
    ellipse(ctx, 5, 11, 5, 2.6, -.6);
    ctx.fillStyle = '#ffd9cf';
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
};

const crown = (ctx: CanvasRenderingContext2D, y: number) => {
  ctx.save();
  const g = ctx.createLinearGradient(0, y - 10, 0, y + 36);
  g.addColorStop(0, GOLD_HI);
  g.addColorStop(0.45, GOLD);
  g.addColorStop(1, GOLD_LO);

  ctx.beginPath();
  ctx.moveTo(212, y + 34);
  ctx.lineTo(206, y + 6);
  ctx.lineTo(226, y + 20);
  ctx.lineTo(240, y - 8);
  ctx.lineTo(254, y + 20);
  ctx.lineTo(274, y + 6);
  ctx.lineTo(268, y + 34);
  ctx.closePath();
  fillStroke(ctx, g, 3.2);

  ctx.beginPath();
  ctx.moveTo(213, y + 29);
  ctx.quadraticCurveTo(240, y + 23, 267, y + 29);
  line(ctx, 2.2, 'rgba(255,255,255,.65)');
  ctx.stroke();

  for (const [x, r, fill] of [
    [206, 4.4, GOLD_HI],
    [240, 5.4, '#ff8f6b'],
    [274, 4.4, GOLD_HI],
  ] as const) {
    ellipse(ctx, x, y + (x === 240 ? 3 : 6), r, r);
    fillStroke(ctx, fill, 2.6);
  }
  ctx.restore();
};

const glasses = (ctx: CanvasRenderingContext2D, y: number) => {
  ctx.save();
  line(ctx, 3.4, '#c8891a');
  for (const x of [206, 275]) {
    ellipse(ctx, x, y, 25, 23);
    ctx.fillStyle = 'rgba(160,215,255,.22)';
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(231, y - 3);
  ctx.quadraticCurveTo(240.5, y - 9, 250, y - 3);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(181, y - 5);
  ctx.lineTo(164, y - 2);
  ctx.moveTo(300, y - 5);
  ctx.lineTo(316, y - 2);
  ctx.stroke();

  line(ctx, 1.6, 'rgba(255,255,255,.9)');
  for (const x of [206, 275]) {
    ctx.beginPath();
    ctx.arc(x, y, 17, Math.PI * 1.12, Math.PI * 1.42);
    ctx.stroke();
  }
  ctx.restore();
};

const flower = (ctx: CanvasRenderingContext2D, cx: number, cy: number) => {
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 5 - Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.bezierCurveTo(-12, -14, -15, -27, 0, -33);
    ctx.bezierCurveTo(15, -27, 12, -14, 0, -8);
    ctx.closePath();
    fillStroke(ctx, '#fffdf7', 2.6);

    ctx.beginPath();
    ctx.moveTo(-3, -15);
    ctx.quadraticCurveTo(-5, -22, -1, -27);
    line(ctx, 1.8, 'rgba(255,214,228,.95)');
    ctx.stroke();
    ctx.restore();
  }
  ellipse(ctx, 0, 0, 8.5, 8.5);
  fillStroke(ctx, GOLD, 2.8, '#9a6510');
  ellipse(ctx, -2.6, -2.6, 2.4, 2.4);
  ctx.fillStyle = GOLD_HI;
  ctx.fill();
  ctx.restore();
};

const bow = (ctx: CanvasRenderingContext2D, cx: number, cy: number) => {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(0.28);
  const g = ctx.createLinearGradient(-30, -18, 30, 18);
  g.addColorStop(0, '#ff9a8f');
  g.addColorStop(0.5, '#ef6f6c');
  g.addColorStop(1, '#c94a52');

  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(dir * 14, -22, dir * 34, -20, dir * 28, -4);
    ctx.bezierCurveTo(dir * 26, 10, dir * 14, 12, 0, 0);
    ctx.closePath();
    fillStroke(ctx, g, 3);

    ctx.beginPath();
    ctx.moveTo(dir * 6, -2);
    ctx.quadraticCurveTo(dir * 16, -12, dir * 24, -12);
    line(ctx, 2, 'rgba(255,255,255,.6)');
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(dir * 2, 3);
    ctx.quadraticCurveTo(dir * 12, 20, dir * 18, 30);
    ctx.lineTo(dir * 6, 26);
    ctx.closePath();
    fillStroke(ctx, '#e26364', 2.6);
  }

  ellipse(ctx, 0, 0, 7.5, 8.5);
  fillStroke(ctx, '#d14f57', 3);
  ellipse(ctx, -2, -2.6, 2.2, 2.2);
  ctx.fillStyle = 'rgba(255,255,255,.7)';
  ctx.fill();
  ctx.restore();
};

export const drawOutfit = (ctx: CanvasRenderingContext2D, male: boolean, outfit: Outfit): void => {
  const hairY = male ? 43 : 33;
  const eyeY = male ? 168 : 146;

  ctx.save();
  if (outfit.head === 'ears') catEars(ctx, hairY);
  else if (outfit.head === 'crown') crown(ctx, hairY);

  if (outfit.face === 'glasses') glasses(ctx, eyeY);

  const templeX = 318;
  const templeY = male ? 128 : 108;
  if (outfit.pin === 'flower') flower(ctx, templeX, templeY);
  else if (outfit.pin === 'bow') bow(ctx, templeX, templeY);
  ctx.restore();
};
