export type Trip='walk'|'perch';
export interface Bounds {
  x:number; y:number; w:number; h:number;
  left:number; top:number; width:number; height:number;
  ledge:[number,number,number]|null;
}

// All coordinates are physical, including on monitors left of the primary display.
export function destination(b:Bounds, trip:Trip, seat:number, scale:number) {
  const right=b.left+Math.max(0,b.width-b.w), bottom=b.top+Math.max(0,b.height-b.h);
  const clamp=(x:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,x));
  const y=clamp(b.y,b.top,bottom);
  const x=clamp(b.x,b.left,right);
  if (trip==='perch' && b.ledge) {
    const [l,t,r]=b.ledge;
    const start=Math.max(b.left,l+45*scale-b.w/2), end=Math.min(right,r-45*scale-b.w/2);
    const target=t-seat;
    if (start<=end && target>=b.top && target<=bottom) {
      return {x:Math.round(clamp(x,start,end)),y:Math.round(target),window:true};
    }
  }
  const step=(x-b.left>right-x ? -1 : 1)*145*scale;
  return {x:Math.round(clamp(x+step,b.left,right)),y:trip==='perch'?bottom:y,window:false};
}
