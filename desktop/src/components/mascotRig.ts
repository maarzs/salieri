import atlas from '../assets/mascots/heads.png';
import type { drawBody, Movement } from './puppetArt';
import type { Pose } from './rigMotion';

type Pen = CanvasRenderingContext2D;

/** Read the composited pixel, so a moving hand is clickable and the gaps stay transparent. */
export function hitsRig(root: Element, x: number, y: number): boolean {
  const canvas = root.querySelector('canvas');
  if (!canvas || canvas.hidden) return !!root.querySelector('img')?.complete;
  const r = canvas.getBoundingClientRect();
  const u = Math.floor((x - r.left) * canvas.width / r.width);
  const v = Math.floor((y - r.top) * canvas.height / r.height);
  if (!(u >= 0 && v >= 0 && u < canvas.width && v < canvas.height)) return false;
  return (canvas.getContext('2d')?.getImageData(u, v, 1, 1).data[3] ?? 0) > 16;
}

export const heads = new Image();
heads.src = atlas;

function oval(ctx:Pen,x:number,y:number,w:number,h:number,fill:string|CanvasGradient){
  ctx.beginPath();
  ctx.ellipse(x,y,w,h,0,0,Math.PI*2);
  ctx.fillStyle=fill;
  ctx.fill();
}

function eye(ctx:Pen,p:Pose,boy:boolean,side:number){
  const ink=boy?'#391e30':'#241d29';
  const lid=p.grumpy?.58:p.hurt?.32:p.asleep?1:0;
  const opening=1-Math.min(1,Math.max(lid,p.closed));
  const slant=p.grumpy?-7:p.hurt?6:p.curious && side===1?5:0;
  const radius=p.shocked?11:16;
  ctx.save();
  ctx.translate(249+side*(boy?35:34),boy?151:129);
  ctx.scale(side,1);
  ctx.lineCap='round';
  ctx.strokeStyle=ink;
  ctx.lineWidth=3;
  ctx.beginPath();
  const brow=-24-(p.shocked?6:p.curious?4:0)+lid*9;
  ctx.moveTo(-12,brow-slant*.6);
  ctx.quadraticCurveTo(-2,brow-5,11,brow+slant);
  ctx.stroke();
  const top=9-opening*(p.shocked?29:24);
  const arch=opening<.08 ? (p.happy?-18:9) : -10*opening;
  const outer=top+slant;
  const inner=top-slant;
  if(opening>.08){
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-20,inner);
    ctx.quadraticCurveTo(1,top+arch,21,outer);
    ctx.bezierCurveTo(21,27,-21,27,-20,inner);
    ctx.clip();
    ctx.fillStyle='#fff8f2';ctx.fillRect(-24,-32,48,66);
    const x=-2+p.x*side*5, y=p.y*4;
    const iris=ctx.createLinearGradient(0,-12,0,19);
    iris.addColorStop(0,ink);
    iris.addColorStop(.5,boy?'#932b46':'#116759');
    iris.addColorStop(1,boy?'#ff8961':'#a5ed96');
    oval(ctx,x,y,radius,19,ink);
    oval(ctx,x,y,radius-1.8,17.2,iris);
    oval(ctx,x,y-3,radius*.57,13,ink);
    oval(ctx,x-6*side,y-7,4.8,5.1,'#fffefa');
    oval(ctx,x+7*side,y+7,2.5,2.5,'#fffbe7');
    ctx.restore();
  }
  ctx.lineWidth=opening<.08?4.3:5.6;
  ctx.beginPath();ctx.moveTo(-20,inner);
  ctx.quadraticCurveTo(0,top+arch,21,outer);
  if(!boy)ctx.lineTo(24,outer-4);
  ctx.stroke();
  ctx.restore();
}

function expression(ctx:Pen,p:Pose,boy:boolean) {
  if(!boy)eye(ctx,p,false,-1);
  eye(ctx,p,boy,1);
  ctx.save();
  ctx.translate(249,boy?184:160);
  if(p.blush>0){
    ctx.globalAlpha=Math.min(1,p.blush);
    for(const x of [-41,41]){
      const blush=ctx.createRadialGradient(x,-8,0,x,-8,23);
      blush.addColorStop(0,'#ff647895');blush.addColorStop(1,'#ff789900');
      oval(ctx,x,-8,23,12,blush);
    }
    ctx.globalAlpha=1;
  }
  const open=Math.max(p.jaw,p.shocked&&!p.talking?.56:0);
  ctx.strokeStyle='#632834';ctx.lineCap='round';ctx.lineWidth=3;
  if(open>.07){
    const w=(p.shape==='round'||p.shocked?5:p.shape==='wide'?12:8)+open*3;
    const height=2+open*11;
    oval(ctx,0,2,w,height,'#672338');
    ctx.clip();oval(ctx,0,height+2,w*.86,height*.65,'#ff9999');
    if(p.shape==='wide')oval(ctx,0,2-height,w,3.5,'#fff9e9');
  }else{
    const bend=p.grumpy?-6:p.hurt?-5:p.happy?12:p.asleep?0:4+p.smile*5;
    const w=p.asleep?4:p.happy?12:8;
    ctx.beginPath();ctx.moveTo(-w,-bend*.2);
    if(!boy && !p.grumpy && !p.hurt && !p.asleep){
      ctx.quadraticCurveTo(-5,bend,0,0);ctx.quadraticCurveTo(5,bend,w,-bend*.2);
    }else ctx.quadraticCurveTo(0,bend,w,-bend*.2-(boy && !p.hurt && !p.grumpy?2:0));
    ctx.stroke();
  }
  ctx.restore();
}

// Keep the old 500-unit joint space for props and gait. Use the chin as the
// head pivot so the new silhouettes stay joined to the collar on every frame.
export function makeRig(ctx:Pen,sprite:HTMLImageElement,male:boolean,body:typeof drawBody){
  const neck=male?214:190;
  const dim=male?276:257;
  const pivot=male?418:458;
  const left=249-pivot*dim/887, top=neck-(male?785:784)*dim/887;
  return (p: Pose, decorate?: () => void, tilt=0, movement:Movement={}) => {
    ctx.setTransform(ctx.canvas.width / 500, 0, 0, ctx.canvas.height / 500, 0, 0);
    ctx.clearRect(0,0,500,500);
    ctx.save();
    if(movement.mirror){ctx.translate(500,0);ctx.scale(-1,1);}
    ctx.translate(250,90+(movement.seated?-7:0));
    ctx.rotate(tilt);ctx.translate(-250,-90);
    ctx.translate(250,490);ctx.scale(.95,.843);ctx.translate(-250,-490);
    const hand=body(ctx,male,p,movement,sprite,()=>{
      ctx.save();
      ctx.translate(249+p.x*3,neck+p.nod-p.rise*.33);
      ctx.scale(1/.95,1/.843);
      ctx.rotate(p.angle);
      ctx.translate(-249,-neck);
      ctx.drawImage(heads,male?887:0,0,887,887,left,top,dim,dim);
      expression(ctx,p,male);
      decorate?.();
      ctx.restore();
    });
    ctx.restore();
    return hand;
  };
}
