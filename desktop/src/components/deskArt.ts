import { drawArm } from './puppetArt';
import { armPose, reachTo } from './puppet';
import deskUrl from '../assets/illustrations/desk.webp';

// Share one decoded sprite between the desktop and companion renderers.
export const deskImage=new Image();
deskImage.src=deskUrl;

// Standalone focused-work desk overlay for body doubling. 500x500 canvas.
export function drawDesk(ctx: CanvasRenderingContext2D, male: boolean, t: number, still: boolean, tiny=false): void {
  ctx.save();
  ctx.translate(10,tiny?24:0);
  const w = still ? 0 : t;
  const ink = '#3b2a20';
  const line = (width: number, color = ink) => { ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = width; ctx.strokeStyle = color; };
  // The notebook spans x=160–320 in the rig. Keep the pen, arms, ink
  // and steam live so they can pause independently of the furniture.
  ctx.drawImage(deskImage,60,222,360,240);
  const cupX=114, cupY=304;
  for (let i = 0; i < 3; i++) {
    const sx = cupX - 10 + i * 10;
    ctx.beginPath();
    for (let k = 0; k <= 10; k++) {
      const u = k / 10;
      const yy = cupY - 16 - u * (26 + i * 5);
      const xx = sx + Math.sin(u * 7 + w * 2.2 + i * 1.7) * (4 + u * 5);
      k === 0 ? ctx.moveTo(xx, yy) : ctx.lineTo(xx, yy);
    }
    line(2.6, 'rgba(255,245,225,.78)'); ctx.stroke();
  }

  const writePhase = (w % 6) / 6;
  const writing = !still && writePhase < 0.78;
  const dwell = still ? 0.5 : Math.min(1, (writePhase % 0.26) * 7);
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(174, 303 + i * 6);
    ctx.lineTo(174 + 54 * (i === 3 ? 0.5 : 1), 303 + i * 6);
    line(1.8, 'rgba(90,70,55,.52)'); ctx.stroke();
  }
  const penX = 250 + Math.min(writePhase,.78) * 52;
  const penY = 311 + (writing ? Math.sin(w * 20)*3 : -3);
  ctx.beginPath(); ctx.moveTo(penX, penY - 22); ctx.lineTo(penX + 2, penY); line(6, '#44302b'); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(penX, penY - 22); ctx.lineTo(penX + 2, penY); line(3, '#e8b04a'); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(penX + 2, penY); ctx.lineTo(penX + 1, penY + 4); line(2, '#2d3340'); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(246, penY + 1); ctx.lineTo(penX + 1, penY + 1); line(2, 'rgba(45,51,64,.65)'); ctx.stroke();

  const lift = writing ? Math.sin(writePhase * 30) * 3 * dwell : 2.4;
  if(!tiny)for (const side of [-1,1] as const) {
    const arm=armPose(male,side,0,0);
    const shoulder={x:arm.shoulder.x-10,y:arm.shoulder.y};
    const target={x:side<0 ? 173 : penX+16,y:300-lift};
    drawArm(ctx,male,{
      side, shoulder, ...reachTo(shoulder,target,side),
      hand:side<0?'rest':'grip',angle:-side*1.45
    });
  }
  ctx.restore();
}
