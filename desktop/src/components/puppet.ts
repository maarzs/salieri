import type { Pose } from './rigMotion';

export type Gesture = { activity?: string; time: number; still: boolean };
const mix = (a:number, b:number, t:number) => a + (b-a)*t;
const smooth = (v:number) => {
  const t=Math.min(1,Math.max(0,v));
  return t*t*(3-2*t);
};
export function envelope(g:Gesture, enter=.62, leave=.65) {
  return g.still ? 1 : smooth(Math.min(g.time/enter,(4-g.time)/leave));
}

export function gaitAt(t:number,seated:boolean) {
  // Match the forward step used by the desktop walk in the preview.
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
    // Both the mouth and the 3D prop must reach the sip on the same frame.
    p.sip=sip;
    p.y=mix(p.y,.58,k);
    p.nod+=k*2-sip*4;
    p.closed=Math.max(p.closed,sip);
    p.angle+=.055*sip;
    p.jaw=Math.max(p.jaw,.34*sip*Math.abs(Math.sin(t*9)));
  }
  return p;
}
