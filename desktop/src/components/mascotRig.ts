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

function fill(ctx: Pen, path: string, color: string | CanvasGradient) {
  ctx.fillStyle = color;
  ctx.fill(new Path2D(path));
}

function oval(ctx: Pen, x: number, y: number, rx: number, ry: number, color: string | CanvasGradient) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function pivot(ctx: Pen, x: number, y: number, angle: number, dx = 0, dy = 0) {
  ctx.translate(x + dx, y + dy);
  ctx.rotate(angle);
  ctx.translate(-x, -y);
}

// The open eyes are part of the illustration. Move the painted irises inside
// the lash lines, then draw the lids and mouth in the head's local coordinates.
type Eye = {
  cx:number; cy:number; axis:number; radius:number;
  opening:string; skin:string; side:1|-1; width:number;
};
const emerald:Eye[]=[
  {cx:205,cy:144,axis:-.035,radius:11,side:-1,width:18,
    opening:'M187 141Q201 137 215 140L215 151Q204 158 193 153Z',
    skin:'M180 134L188 126Q202 121 211 127L221 143L219 156Q202 161 192 157L186 146Z'},
  {cx:270,cy:139,axis:-.055,radius:12,side:1,width:20,
    opening:'M251 136Q269 131 286 134L284 143Q277 153 261 150L253 144Z',
    skin:'M246 136Q251 116 274 121L294 128L287 145L281 153Q267 156 255 153Z'},
];
const garnet:Eye[]=[
  {cx:270,cy:159,axis:-.22,radius:12,side:1,width:21,
    opening:'M250 161Q261 152 287 150L283 160Q279 171 259 170L251 167Z',
    skin:'M242 164L250 147Q270 137 289 140L298 145L290 162L282 172Q265 174 251 172Z'},
];

function eyeRenderer(ctx:Pen, sprite:HTMLImageElement, male:boolean, eye:Eye) {
  const {cx,cy,axis,radius,side,width}=eye;
  const aperture=new Path2D(eye.opening);
  const socket=new Path2D(eye.skin);
  const scale=sprite.naturalWidth/500;
  const ink=male?'#340e17':'#211421';
  const skin=ctx.createLinearGradient(0,-15,0,15);
  skin.addColorStop(0,male?'#ffddc4':'#ffdcca');
  skin.addColorStop(.61,male?'#ffe5cf':'#ffdecb');
  skin.addColorStop(1,'#ffc4ae');

  return (p:Pose)=>{
    const closed=Math.min(1,p.closed);
    const dx=p.x*3.6, dy=p.y*2.25;
    if (closed<.95 && (Math.abs(dx)+Math.abs(dy)>.25 || p.shocked)) {
      ctx.save();
      ctx.clip(aperture);
      ctx.fillStyle='#fff8f6';
      ctx.fillRect(cx-26,cy-16,52,32);
      const r=radius*(p.shocked ? .78 : 1);
      ctx.beginPath();
      ctx.ellipse(cx+dx,cy+dy,r,r*1.19,axis,0,Math.PI*2);
      ctx.clip();
      ctx.drawImage(sprite,(cx-radius)*scale,(cy-15)*scale,radius*2*scale,30*scale,cx+dx-r,cy+dy-15,2*r,30);
      ctx.restore();
    }
    const lid=Math.max(closed,p.grumpy ? .38 : p.hurt ? .16 : 0);
    if (lid<.02) return;
    ctx.save();
    ctx.clip(socket);
    ctx.translate(cx-side*2,cy);
    ctx.rotate(axis);
    ctx.scale(side,1);
    const y=-7+lid*14;
    const arch=closed*(p.happy?-10:7);
    const tilt=p.grumpy?6:p.hurt?-4:0;
    ctx.fillStyle=skin;
    ctx.beginPath();
    ctx.moveTo(-33,-31);
    ctx.lineTo(33,-31);
    ctx.lineTo(33,y-tilt);
    ctx.lineTo(width,y-tilt);
    ctx.quadraticCurveTo(0,y+arch,-width,y+tilt);
    ctx.lineTo(-33,y+tilt);
    ctx.closePath();
    ctx.fill();
    if (closed>.62) {
      ctx.globalAlpha=Math.min(1,(closed-.62)/.28);
      ctx.fillRect(-32,-30,64,60);
      ctx.globalAlpha=1;
    }
    ctx.restore();

    ctx.save();
    ctx.translate(cx-side*2,cy);
    ctx.rotate(axis);
    ctx.scale(side,1);
    ctx.beginPath();
    ctx.moveTo(-width,y+tilt);
    ctx.quadraticCurveTo(0,y+arch-4,width+3,y-tilt-3);
    ctx.quadraticCurveTo(0,y+arch+4,-width,y+tilt);
    ctx.fillStyle=ink;
    ctx.fill();
    ctx.restore();
  };
}

function faceRenderer(ctx:Pen, sprite:HTMLImageElement, male:boolean) {
  const eyes=(male?garnet:emerald).map(e=>eyeRenderer(ctx,sprite,male,e));
  return (p:Pose)=>{
    ctx.save();
    ctx.lineCap='round';
    for (const draw of eyes) draw(p);
    if (p.blush>0) {
      ctx.save();
      ctx.globalAlpha=Math.min(1,p.blush);
      for (const [x,y] of male?[[214,187],[272,177]]:[[203,161],[270,157]]) {
        const blush=ctx.createRadialGradient(x,y,0,x,y,18);
        blush.addColorStop(0,'#fa676c8c');
        blush.addColorStop(1,'#fa676c00');
        oval(ctx,x,y,18,8,blush);
        if(p.blush>1){ctx.globalAlpha=p.blush-1;oval(ctx,x,y,18,8,blush);ctx.globalAlpha=1;}
      }
      ctx.restore();
    }
    const open=Math.max(p.shocked && !p.talking ? .58 : 0,p.jaw);
    if (open>.06 || p.happy || p.hurt || p.grumpy || p.asleep || p.talking) {
      ctx.translate(male?238:235,male?198:173);
      ctx.rotate(male?-.185:-.04);
      oval(ctx,0,0,male?19:7,male?5:3,male?'#ffe1cd':'#ffddcb');
      if (open<.08) {
        const bend=p.asleep?0:p.smile*5;
        const w=p.asleep?4:p.happy?12:8;
        ctx.beginPath();
        ctx.moveTo(-w,-bend*.4);
        ctx.quadraticCurveTo(0,bend,w,-bend*.4);
        ctx.lineWidth=2.1;
        ctx.strokeStyle='#62252a';
        ctx.stroke();
      } else {
        const wide=p.shape==='wide';
        ctx.scale(p.shape==='round' ? .6 : wide ? 1.24 : 1,(.13+open)*(wide ? .72 : 1));
        fill(ctx,'M-10 -4 Q0 -8 10 -4 Q9 9 0 9 Q-9 9 -10 -4','#59242f');
        oval(ctx,0,5,5.7,2.8,'#ec898b');
        if (wide||p.happy) fill(ctx,'M-8 -4 Q0 -6 8 -4 L7 -1H-7Z','#fff4e9');
      }
    }
    ctx.restore();
  };
}

// Retain the painted face, gaze and fringe. The body renderer supplies
// the parent transform so the lashes, mouth and accessories move together.
export function makeRig(ctx: Pen, sprite: HTMLImageElement, male: boolean, body:typeof drawBody) {
  const layer = (path: string, x: number, y: number, w: number, h: number) => {
    const piece = document.createElement('canvas');
    piece.width = w;
    piece.height = h;
    const pen = piece.getContext('2d')!;
    pen.translate(-x, -y);
    pen.clip(new Path2D(path));
    pen.drawImage(sprite, 0, 0, 500, 500);
    return (px = 0, py = 0, angle = 0) => {
      ctx.save();
      pivot(ctx, px, py, angle);
      ctx.drawImage(piece, x, y);
      ctx.restore();
    };
  };
  const face=faceRenderer(ctx,sprite,male);
  const head=layer(male
    ? 'M80 0H410V200H345L334 219L307 220L293 228L269 212Q226 229 196 213L194 224L164 211H80Z'
    : 'M104 0H380V141Q343 124 342 176Q325 155 316 159Q304 174 296 187Q293 173 285 178Q232 206 194 181Q185 174 182 185Q166 176 158 148L121 180Z',
    80,0,330,230);
  const lock=male && layer('M210 0H290V40L268 53Q254 30 210 38Z',210,0,80,58);
  return (p: Pose, decorate?: () => void, tilt=0, movement:Movement={}) => {
    ctx.setTransform(ctx.canvas.width / 500, 0, 0, ctx.canvas.height / 500, 0, 0);
    ctx.clearRect(0,0,500,500);
    ctx.save();
    if(movement.mirror){ctx.translate(500,0);ctx.scale(-1,1);}
    pivot(ctx,250,85,tilt,0,movement.seated ? -7 : 0);
    const hand=body(ctx,male,p,movement,sprite,()=>{
      ctx.save();
      pivot(ctx,249,male?217:189,p.angle,p.x*2,p.nod-p.rise*.33);
      head();
      if (lock) lock(271,43,(p.lag-p.angle)*1.1+p.lag*.18);
      face(p);
      decorate?.();
      ctx.restore();
    });
    ctx.restore();
    return hand;
  };
}
