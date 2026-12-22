import type { CompanionPack } from '../utils/packStore';
import type { Pose } from './rigMotion';

// Transparent overlays share the base canvas and registration point.
export function drawLayers(ctx:CanvasRenderingContext2D,pack:CompanionPack,p:Pose,tilt:number,stride:number){
  const art=pack.art;
  const base=art.base!;
  const s=458/Math.max(base.width,base.height);
  const width=s*base.width,height=s*base.height;
  function paint(img?:HTMLImageElement){
    if(img)ctx.drawImage(img,-width/2,-height,width,height);
  }
  ctx.clearRect(0,0,500,500);
  ctx.save();
  ctx.translate(250,250+height/2-2*p.rise+p.nod);
  ctx.rotate(tilt+.23*p.angle+.024*stride);
  paint(base);
  if(p.hurt || p.grumpy) paint(art.sad);
  else if(p.happy) {
    ctx.globalAlpha=Math.min(1,pack.expression.smile);
    paint(art.smile);
    ctx.globalAlpha=1;
  }
  if(p.blush || p.near) {
    ctx.globalAlpha=Math.min(1,pack.expression.blush);
    paint(art.blush);
    ctx.globalAlpha=1;
  }
  if(p.closed>.48 || p.asleep) paint(art.blink);
  if(p.jaw>.13 || p.shocked){
    const key=p.shocked?'round':p.shape;
    paint((key==='wide'||key==='round'?art[key]:undefined) || art.talk);
  }
  ctx.translate((p.lag-p.angle)*25,0);
  paint(art.hair);
  ctx.restore();
  return {x:310,y:313};
}
