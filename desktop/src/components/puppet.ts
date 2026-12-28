import type { Pose } from './rigMotion';

// All joints are in the 500 × 500 illustration space. Positive angles turn
// from down toward screen right. A child starts exactly at its parent's tip.
export type Point = { x: number; y: number };
export type Side = -1 | 1;
export type Hand = 'rest' | 'wave' | 'grip' | 'present';
export type Gesture = { activity?: string; time: number; still: boolean };
export type Arm = {
  shoulder: Point; elbow: Point; wrist: Point; side: Side;
  hand: Hand; angle: number;
};
export type Leg = { hip: Point; knee: Point; ankle: Point; side: Side; angle: number };

const mix = (a:number, b:number, t:number) => a + (b-a)*t;
const smooth = (v:number) => {
  const t=Math.min(1,Math.max(0,v));
  return t*t*(3-2*t);
};
function tip(p:Point, length:number, angle:number):Point {
  return {x:p.x+length*Math.sin(angle), y:p.y+length*Math.cos(angle)};
}

// Two-link inverse kinematics. Keep the elbow on the outside, including
// near a straight reach. Clamp targets before taking the square root.
export function reachTo(shoulder:Point, aim:Point, side:Side, length=47) {
  const dx=aim.x-shoulder.x, dy=aim.y-shoulder.y;
  const dist=Math.hypot(dx,dy);
  const ux=dist ? dx/dist : 0, uy=dist ? dy/dist : 1;
  const half=Math.min(length,Math.max(5,dist/2));
  const offset=side*Math.sqrt(Math.max(0,length*length-half*half));
  return {
    elbow:{x:shoulder.x+half*ux+offset*uy, y:shoulder.y+half*uy-offset*ux},
    wrist:{x:shoulder.x+2*half*ux,y:shoulder.y+2*half*uy}
  };
}

// Use the same eased four-second beat for the prop, grip and gaze.
export function envelope(g:Gesture, enter=.62, leave=.65) {
  return g.still ? 1 : smooth(Math.min(g.time/enter,(4-g.time)/leave));
}

export function readingPose(male:boolean,g:Gesture) {
  const t=g.still ? 0 : g.time;
  const amount=envelope(g,.78,.72);
  const turn=g.still ? 0 : smooth((t-1.72)/.61);
  return {
    amount,turn,
    x:245+amount*1.6*Math.sin(t*2.7),
    y:(male?283:262)+48*(1-amount)+1.8*Math.sin(t*3.4),
    roll:amount*(.028*Math.sin(t*2.1)-.065*Math.sin(turn*Math.PI)),
    width:51+8*amount,
  };
}

export function gaitAt(t:number,seated:boolean) {
  // The sprites face left. Advance the raised foot toward the toes.
  const phase=t*Math.PI*(seated ? 1 : -2.5);
  return {stride:Math.sin(phase),passing:seated ? 0 : Math.cos(phase)};
}

// Pose accents are evaluated from the gesture clock, including when scrubbing.
export function perform(base:Pose, g?:Gesture, stride=0, passing=0, seated=false):Pose {
  const p={...base};
  const t=g?.still ? 0 : g?.time ?? 0;
  if (!seated) {
    p.rise+=3.6*passing*passing;
    p.angle+=.03*passing;
    p.lag+=.032*passing+.026*stride;
    p.nod+=1.7*stride*stride;
  }
  if (!g) return p;
  const k=envelope(g);
  if (g.activity==='read') {
    const scan=g.still ? 0 : 2*smooth((t-.52)/1.26)-1-2*smooth((t-1.8)/.46)+2*smooth((t-2.26)/1.19);
    p.y=mix(p.y,.92,k);
    p.x=mix(p.x,.61*scan,k);
    p.nod+=6*k;
    p.angle=mix(p.angle,.035*scan-.025,k);
    p.lag=mix(p.lag,.02*scan,k);
    if(!g.still) p.closed=Math.max(p.closed,Math.max(0,1-Math.abs(t-2.05)*9));
  } else if (g.activity==='wave') {
    const lean=g.still ? 0 : Math.sin(t*6.8)*.018;
    p.angle-=k*(.095+lean);
    p.lag-=k*(.075-lean);
    p.rise+=k*(g.still ? 0 : 1.7+1.6*Math.sin(t*6.8-.6));
    p.smile=mix(p.smile,1,k);
  } else if (['coffee','tea','cake','berry'].includes(g.activity ?? '')) {
    const sip=g.still ? 0 : smooth((t-1.2)/.85)*smooth((3.33-t)/.75);
    p.y=mix(p.y,.58,k);
    p.nod+=k*2-sip*4;
    p.closed=Math.max(p.closed,sip);
    p.angle+=.055*sip;
    p.jaw=Math.max(p.jaw,.34*sip*Math.abs(Math.sin(t*9)));
  }
  return p;
}

// Hands and object travel together through the catch, dip and recovery.
export function holdOffset(t:number,still:boolean) {
  if(still)return 0;
  const beat=Math.min(1,Math.max(0,t/.64));
  return Math.sin(t*2.4)*2 + 13*Math.sin(beat*Math.PI*2)*(1-beat);
}

export function armPose(male:boolean, side:Side, reach:number, stride:number, gesture?:Gesture):Arm {
  const shoulder={x:(male?248:249)+side*(male?42:38), y:male?244:225};
  const presenting=male && side===-1;
  const swing=side*stride;
  const upper=(presenting ? -.56 : side*.34)+side*.72*reach-.105*swing;
  const lower=presenting ? -2.37+.26*reach-.08*swing : side*(.14+1.60*reach)-.12*swing;
  const elbow=tip(shoulder,46,upper);
  const wrist=tip(elbow,45,lower);
  const arm:Arm={side,shoulder,elbow,wrist,angle:lower,hand:presenting?'present':'rest'};
  if (!gesture) return arm;

  const {activity,still}=gesture;
  const t=still ? 1.1 : gesture.time;
  const amount=envelope(gesture);
  if (!amount && activity!=='hold') return arm;
  if (activity==='hold') {
    const wrist={x:250+side*48,y:300+holdOffset(t,still)};
    const elbow={x:shoulder.x+side*28,y:shoulder.y+53};
    return {...arm,wrist,elbow,angle:-side*1.64,hand:'grip'};
  }
  if (activity==='wave' && side===1) {
    const beat=(t-.57)*6.8;
    const sway=still ? 0 : Math.sin(beat)*smooth((t-.48)/.32)*smooth((3.52-t)/.39);
    const lift=mix(upper,1.14+.09*sway,envelope(gesture,.46,.73));
    const bend=mix(lower,2.68+.31*sway,envelope(gesture,.66,.55));
    arm.elbow=tip(shoulder,46,lift);
    arm.wrist=tip(arm.elbow,45,bend);
    arm.hand=amount>.31?'wave':'rest';
    arm.angle=bend+amount*(.26+(still?0:.23*Math.sin(beat-.63)));
  } else if (side===1 && activity && ['tea','coffee','cake','berry'].includes(activity)) {
    // Bring the prop to the lips after raising the forearm. Interpolate
    // angles first to avoid an elbow flip as the hand crosses the shoulder.
    const bite=still ? .38 : smooth((t-.38)/1.7)*smooth((3.85-t)/1.05);
    const bend=mix(lower,-1.86-.74*bite,amount);
    arm.elbow=tip(shoulder,46-21*bite,mix(upper,1.08-.56*bite,amount));
    arm.wrist=tip(arm.elbow,45+6*bite,bend);
    arm.angle=mix(lower,-1.86,amount);
    arm.hand=amount>.22?'grip':'rest';
  } else if (activity==='read') {
    const book=readingPose(male,gesture);
    const dx=side*(book.width+5);
    const aim={x:book.x+dx*Math.cos(book.roll)-14*Math.sin(book.roll),
      y:book.y+14*Math.cos(book.roll)+dx*Math.sin(book.roll)};
    // The hands are in front of the chest. Projecting the whole length of
    // each forearm onto the screen would push the elbows up to the shoulders.
    const lift=book.amount;
    const restElbow={x:shoulder.x+side*37,y:shoulder.y+52};
    arm.elbow={x:mix(elbow.x,restElbow.x,lift),y:mix(elbow.y,restElbow.y,lift)};
    const bend=Math.atan2(aim.x-restElbow.x,aim.y-restElbow.y);
    const arc=presenting && bend>0 ? bend-2*Math.PI : bend;
    const length=Math.hypot(aim.x-restElbow.x,aim.y-restElbow.y);
    arm.wrist=tip(arm.elbow,mix(45,length,lift),mix(lower,arc,lift));
    const grip=-side*1.78-book.roll-(presenting ? 2*Math.PI : 0);
    arm.angle=mix(lower,grip,lift);
    if(lift>.54) arm.hand='grip';
  }
  return arm;
}

export function legPose(male:boolean,side:Side,stride:number,seated:boolean,passing=0):Leg {
  const hip={x:(male?240:248)+side*(male?19:20),y:male?320:338};
  const step=side*stride;
  if (seated) {
    const knee=tip(hip,28,side*.52+step*.065+.055);
    const ankle=tip(knee,50,-side*.09+step*.22+.04);
    return {hip,knee,ankle,side,angle:step*.13};
  }
  // Use depth for the stride. A planted foot stays on the ground while
  // the passing foot travels in an arc, on its own side of the body.
  const lift=Math.max(0,side*passing)**2;
  const knee=tip(hip,(male?62:53)-lift*5,side*.075+(male ? .09 : .04)+.07*step-.11*lift);
  const ankle={
    x:(male?248:250)+side*(male?26:24)+6*step+4*lift,
    y:(male?445:453)-lift*17-2*step
  };
  return {hip,knee,ankle,side,angle:.045*step+.22*lift};
}
