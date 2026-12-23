export type WalkSample = {direction: -1 | 1; stride:number; passing:number};

// One cycle covers about a third of a mascot width. Position comes from the
// desktop move itself, so easing and time spent waiting on Windows both count.
export function walkSample(dx:number,dy:number,progress:number,scale:number,size=184):WalkSample {
  const direction=dx>0 ? 1 : -1;
  const idle={direction,stride:0,passing:0} as const;
  if(![dx,dy,progress,scale,size].every(Number.isFinite) || scale<=0 || size<=0 ||
     progress<=0 || progress>=1) return idle;
  const distance=Math.hypot(dx,dy)/scale;
  if(!Number.isFinite(distance) || !distance) return idle;
  const cycle=size*.32;
  const phase=-2*Math.PI*distance*progress/cycle;
  const ramp=Math.min(1,Math.min(progress,1-progress)*distance/(cycle*.22));
  const power=ramp*ramp*(3-2*ramp);
  return {direction,stride:Math.sin(phase)*power,passing:Math.cos(phase)*power};
}
