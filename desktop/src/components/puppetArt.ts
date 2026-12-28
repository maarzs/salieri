import { drawJob, type JobProp } from './pocketArt';
import { heads } from './mascotRig';
import armUrl from '../assets/mascots/arms.png';
import outfitUrl from '../assets/mascots/outfits.png';
import hairUrl from '../assets/mascots/female/hair.png';
import { drawBook } from './bookArt';
import { armPose, legPose, readingPose, type Arm, type Gesture, type Leg, type Point } from './puppet';
import type { Pose } from './rigMotion';

type Pen = CanvasRenderingContext2D;
type Rect = [number,number,number,number];

function image(url:string) {
  const img=new Image();
  img.src=url;
  return img;
}
const arms=image(armUrl), outfits=image(outfitUrl), hair=image(hairUrl);
export const puppetImages=(male:boolean)=>male ? [arms,outfits,heads] : [arms,outfits,hair,heads];

// Each atlas rectangle includes a transparent gutter. Keep the decoded
// sources shared between desktop, companion panel, call and chat views.
function part(ctx:Pen,img:HTMLImageElement,src:Rect,x:number,y:number,w:number,h:number) {
  ctx.drawImage(img,...src,x,y,w,h);
}
const armRegions:Rect[][]=[
  [[74,47,211,375],[415,46,238,378],[774,77,217,352],[1100,60,280,343],[1480,101,226,294]],
  [[76,479,218,376],[414,480,242,371],[774,509,223,340],[1094,494,289,341],[1475,523,235,304]]
];
const clothes:Rect[][]=[
  [[174,3,401,430],[745,96,147,280],[1085,95,144,285],[1396,154,220,196]],
  [[179,438,380,449],[732,515,164,310],[1075,522,157,302],[1377,601,250,191]]
];
function segment(ctx:Pen,img:HTMLImageElement,src:Rect,a:Point,b:Point,width:number,cap:number,overlap:number,flip:number,taper=false) {
  const dx=b.x-a.x, dy=b.y-a.y;
  ctx.save();
  ctx.translate(a.x,a.y);
  ctx.rotate(-Math.atan2(dx,dy));
  ctx.scale(flip,1);
  if (taper) {
    // Blend the top of the trouser cuff into the narrower thigh.
    ctx.beginPath();
    ctx.moveTo(-15,-5);
    ctx.lineTo(15,-5);
    ctx.quadraticCurveTo(22,4,21,18);
    ctx.lineTo(22,92);
    ctx.lineTo(-22,92);
    ctx.quadraticCurveTo(-22,2,-15,-5);
    ctx.clip();
  }
  part(ctx,img,src,-width/2,-cap,width,Math.hypot(dx,dy)+cap+overlap);
  ctx.restore();
}

export function drawArm(ctx:Pen,male:boolean,arm:Arm,portrait?:HTMLImageElement,layer:'all'|'sleeve'='all') {
  const [upper,lower]=armRegions[Number(male)];
  const {shoulder,elbow,wrist,side}=arm;
  segment(ctx,arms,upper,shoulder,elbow,male?34:29,14,11,side);
  if (layer!=='sleeve') drawHand(ctx,male,arm,portrait);
  segment(ctx,arms,lower,elbow,wrist,male?38:33,12,3,side);
}

function drawHand(ctx:Pen,male:boolean,arm:Arm,portrait?:HTMLImageElement) {
  const [,,rest,wave,grip]=armRegions[Number(male)];
  const {wrist,angle,side,hand}=arm;
  ctx.save();
  ctx.translate(wrist.x,wrist.y);
  ctx.rotate(-angle);
  if (hand==='present' && portrait) {
    // The signature open glove faces up. Its wrist sits at (156, 260).
    ctx.rotate(-2.37);
    ctx.translate(-156,-260);
    ctx.clip(new Path2D('M109 206H167L163 248L164 254L152 265L116 237Z'));
    ctx.drawImage(portrait,0,0,500,500);
  } else if (hand==='wave') {
    ctx.rotate(Math.PI);
    ctx.scale(-side,1);
    part(ctx,arms,wave,-18,-37,36,42);
  } else if (hand==='grip') {
    ctx.scale(-side,1);
    part(ctx,arms,grip,-14,-6,28,34);
  } else {
    ctx.scale(side,1);
    part(ctx,arms,rest,male?-15:-11,-6,male?30:22,male?43:35);
  }
  ctx.restore();
}

function drawLeg(ctx:Pen,male:boolean,leg:Leg,portrait:HTMLImageElement) {
  const [,thigh,calf,shoe]=clothes[Number(male)];
  const {hip,knee,ankle,side,angle}=leg;
  segment(ctx,outfits,thigh,hip,knee,male?48:36,15,17,side);
  // The top ellipses on the unassembled trousers and socks are construction
  // guides. Hide the openings and overlap the fabric at the kneecap.
  const inset=male?57:56;
  const shin:Rect=[calf[0],calf[1]+inset,calf[2],calf[3]-inset];
  segment(ctx,outfits,shin,knee,ankle,male?42:30,male?3:-4,6,side,male);
  ctx.save();
  ctx.translate(ankle.x,ankle.y);
  ctx.rotate(-angle);
  if (side<0) {
    part(ctx,outfits,shoe,male?-45:-35,-11,male?66:51,male?46:41);
  } else {
    // The nearer foot points forward, preserving the three-quarter stance.
    ctx.translate(male?-286:-282,male?-446:-454);
    ctx.clip(new Path2D(male
      ? 'M265 446Q295 436 302 440L320 490H264Z'
      : 'M264 456Q273 437 293 448L305 490H257Z'));
    ctx.drawImage(portrait,0,0,500,500);
  }
  ctx.restore();
}

function jacket(ctx:Pen,male:boolean,front:boolean) {
  ctx.save();
  const [src]=clothes[Number(male)];
  const x=male?155:162,y=male?209:182,w=male?184:176,h=male?231:226;
  ctx.translate(x,y);
  ctx.scale(w/src[2],h/src[3]);
  ctx.translate(-src[0],-src[1]);
  if (front) {
    // Split at the hem. The lining stays behind the legs when they kick.
    ctx.clip(new Path2D(male
      ? 'M179 438H559V660L430 669L380 713L342 677L309 709L279 668L179 653Z'
      : 'M174 3H575V430H464L445 345Q360 372 269 345L258 430H174Z'));
  }
  part(ctx,outfits,src,...src);
  ctx.restore();
}

export type Movement = { job?: JobProp; mirror?:boolean; stride?:number; passing?:number; seated?:boolean; writing?:boolean; gesture?:Gesture };

export function drawBody(ctx:Pen, male:boolean, pose:Pose, move:Movement, portrait:HTMLImageElement, drawHead:()=>void) {
  const {stride=0,seated=false,passing=0,gesture,writing}=move;
  const swing=(pose.lag-pose.angle)*.24+pose.lag*.10;
  if (!male) {
    ctx.save();
    ctx.translate(250,115);
    ctx.rotate(swing);
    part(ctx,hair,[34,6,947,1244],-161,-93,329,424);
    ctx.restore();
  }
  ctx.save();
  const hips=ctx.getTransform();
  ctx.translate(250-5*passing,355-pose.rise*.56);
  ctx.rotate(pose.angle*.095);
  ctx.translate(-250,-355);
  jacket(ctx,male,false);
  ctx.save();
  ctx.setTransform(hips);
  for(const side of [-1,1] as const) drawLeg(ctx,male,legPose(male,side,stride,seated,passing),portrait);
  ctx.restore();
  const left=armPose(male,-1,pose.reach,stride,gesture);
  const right=armPose(male,1,pose.reach,stride,gesture);
  const reading=(gesture?.activity==='read' || gesture?.activity==='hold') && left.hand==='grip';
  if (!writing && male && left.hand!=='grip') drawArm(ctx,male,left,portrait);
  jacket(ctx,male,true);
  if (!writing && (!male || left.hand==='grip')) drawArm(ctx,male,left,portrait,reading?'sleeve':'all');
  if (!writing && right.hand==='rest') drawArm(ctx,male,right);
  if (!male) {
    ctx.save();
    ctx.translate(304,148);
    ctx.rotate(swing*1.6+pose.angle*.28);
    part(ctx,hair,[987,214,222,695],-23,-9,47,147);
    ctx.restore();
  }
  ctx.fillStyle=male?'#ffddc6':'#ffd2b6';
  ctx.beginPath();
  ctx.ellipse(249,male?211:186,12,16,0,0,2*Math.PI);
  ctx.fill();
  drawHead();
  if (!writing && right.hand!=='rest') drawArm(ctx,male,right,portrait,reading?'sleeve':'all');
  if (!writing && gesture && (gesture.activity==='read' || move.job)) {
    if (move.job) drawJob(ctx,move.job,gesture.time,gesture.still,male);
    else drawBook(ctx,male,readingPose(male,gesture));
    for (const arm of [left,right]) {
      if (arm.hand==='grip') drawHand(ctx,male,arm,portrait);
    }
  }
  const wrist=ctx.getTransform().transformPoint(right.wrist);
  wrist.x*=500/ctx.canvas.width;
  wrist.y*=500/ctx.canvas.height;
  ctx.restore();
  return wrist;
}
