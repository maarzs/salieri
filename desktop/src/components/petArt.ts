import type {Outfit} from '../utils/pet';

import { paintItem } from './careArt';

const INK = '#3a2a24';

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

export const drawOutfit = (ctx: CanvasRenderingContext2D, male: boolean, outfit: Outfit): void => {
  const hairY = male ? 43 : 33;
  const eyeY = male ? 159 : 142;

  ctx.save();
  if (outfit.head === 'ears') catEars(ctx, hairY);
  else if (outfit.head === 'crown') paintItem(ctx,'crown',240,hairY+12,88);

  if (outfit.face === 'glasses') {
    ctx.save();
    ctx.translate(male?236:237,eyeY);
    ctx.rotate(male?-.17:-.066);
    ctx.translate(-240,-eyeY);
    glasses(ctx, eyeY);
    ctx.restore();
  }

  const templeX = 318;
  const templeY = male ? 116 : 99;
  if (outfit.pin) {
    ctx.translate(templeX,templeY);
    ctx.rotate(.32);
    paintItem(ctx,outfit.pin,0,0,68);
  }
  ctx.restore();
};
