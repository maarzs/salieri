import deskUrl from '../assets/illustrations/desk.webp';

// The desktop and the focus panel share one desk texture.
export const deskImage=new Image();
deskImage.src=deskUrl;

// The hand and nib use the same page coordinates (500 × 500 canvas).
export function deskPose(t:number,still:boolean){
  const w=still ? 0 : t;
  const phase=(w%6)/6;
  const tracing=phase<.78;
  const lift=tracing ? 0 : Math.sin(Math.PI*(phase-.78)/.22);
  const x=tracing ? phase/.78 : .5+.5*Math.cos(Math.PI*(phase-.78)/.22);
  return {x:260+41*x,y:335+(tracing?Math.sin(w*20)*3:-lift*9),lift,w};
}

// The furniture is behind the 3D hands. Steam and pen details are in front.
export function drawDesk(ctx:CanvasRenderingContext2D,pen:ReturnType<typeof deskPose>,live:boolean):void{
  ctx.save();
  ctx.translate(10,24);
  const {w}=pen;
  const ink = '#3b2a20';
  const line = (width: number, color = ink) => { ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = width; ctx.strokeStyle = color; };
  // The notebook spans x=160–320 in the rig. Keep the pen, ink
  // and steam live so they can pause independently of the furniture.
  if(!live)ctx.drawImage(deskImage,60,222,360,240);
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

  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(196, 303 + i * 6);
    ctx.lineTo(196 + 33 * (i === 3 ? 0.5 : 1), 303 + i * 6);
    line(1.8, 'rgba(90,70,55,.52)'); ctx.stroke();
  }
  const x=pen.x-10, y=pen.y-24;
  const end=pen.lift>0?291:x;
  ctx.beginPath();
  for(let u=246;u<=end;u+=2)ctx.lineTo(u,313+Math.sin(u*1.13)*1.35);
  line(1.6,'rgba(45,51,64,.65)');ctx.stroke();
  if(live){
    ctx.beginPath();ctx.moveTo(x+15,y-34);ctx.lineTo(x,y);
    line(6,'#44302b');ctx.stroke();line(3,'#e8b04a');ctx.stroke();
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-1,y+3);
    line(2,'#2d3340');ctx.stroke();
  }
  ctx.restore();
}
