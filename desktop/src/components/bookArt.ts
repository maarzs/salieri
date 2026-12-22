import type { readingPose } from './puppet';

// The viewer sees the binding. The flyleaves and turning page rise just
// above the far edge, facing the reader.
export function drawBook(ctx:CanvasRenderingContext2D,male:boolean,book:ReturnType<typeof readingPose>) {
  const {x,y,roll,width:w,amount,turn}=book;
  if (amount<=.27) return;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(roll);
  ctx.globalAlpha*=Math.min(1,(amount-.27)/.46);
  ctx.scale(1,.62+.38*amount);
  const ink=male?'#301321':'#152423';
  const gold='#f3cd82';
  const paint=(d:string,color:string|CanvasGradient,line=ink,width=2)=>{
    const path=new Path2D(d);
    ctx.fillStyle=color;
    ctx.fill(path);
    ctx.lineWidth=width;
    ctx.strokeStyle=line;
    ctx.stroke(path);
  };
  ctx.lineJoin='round';
  const flip=Math.sin(turn*Math.PI);
  if(flip>0) {
    const edge=(w-6)*Math.cos(turn*Math.PI);
    paint(`M0 -24 Q${edge*.6} ${-34-26*flip} ${edge} ${-34-14*flip} L${edge} 0H0Z`,'#ffefcd','#ae8a56',1.3);
  }
  for(const side of [-1,1]) {
    ctx.save();
    ctx.scale(side,1);
    paint(`M0 -21 Q26 -40 ${w-5} -36 L${w} -25 L0 -12Z`,'#fff2d3','#674635',2);
    const leather=ctx.createLinearGradient(0,0,w,42);
    leather.addColorStop(0,male?'#43152a':'#0d3230');
    leather.addColorStop(.47,male?'#9d394c':'#29706a');
    leather.addColorStop(1,male?'#5d233c':'#173f43');
    paint(`M2 -24 L${w} -33 V24 L2 36Z`,leather);
    ctx.strokeStyle=gold;
    ctx.lineWidth=1.55;
    ctx.stroke(new Path2D(`M11 -20L${w-5} -27V19L11 29Z`));
    paint('M34 -15L46 -3L34 13L22 2Z','transparent',gold,1.55);
    paint('M34 -10Q35 -3 41 -1Q35 1 34 8Q33 2 27 1Q33 -2 34 -10Z',gold,gold,1);
    ctx.restore();
  }
  paint('M-20 30V49L-15 45L-9 49V29Z',male?'#e5a957':'#bf4857',ink,1.3);
  paint('M-7 -25Q0 -27 7 -25V35Q0 39 -7 35Z',male?'#491127':'#0c3332');
  ctx.fillStyle=gold;
  for(const y of [-20,-15,22,27]) ctx.fillRect(-6,y,12,2);
  ctx.restore();
}
