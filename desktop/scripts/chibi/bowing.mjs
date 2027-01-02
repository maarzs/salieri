import * as T from 'three';
import {ball,batchFigure,group} from './forms.mjs';
import {makeViolin} from './violin.mjs';

// Measured attacks in stage/chamber.wav, in seconds. The second value is
// travel along the stroke. Close successive values make a rest.
const strokes = [
  [0,.28],[.06,.28],[.40,.65],[.49,.65],[.75,.26],[.99,.56],
  [1.25,.20],[1.50,.53],[1.96,.29],[2.24,.58],[2.52,.21],[2.75,.49],
  [3.12,.26],[3.27,.26],[3.51,.49],[3.71,.24],[3.98,.55],[4.50,.19],
  [4.75,.47],[5.16,.20],[5.28,.20],[5.50,.42],[5.99,.22],[6.25,.65],
  [6.56,.39],[7.03,.65],[7.24,.42],[7.73,.67],[7.96,.38],[8.23,.62],
  [8.52,.24],[8.84,.54],[8.98,.54],[9.46,.19],
];
const smooth=(a,b,t)=>T.MathUtils.smoothstep(t,a,b);
export function bowDistance(t){
  for(let i=1;i<strokes.length;i++){
    const [end,to]=strokes[i];
    if(t>end)continue;
    const [start,from]=strokes[i-1];
    // Nearly constant bow speed through a stroke with eased reversals.
    const u=T.MathUtils.clamp((t-start)/(end-start),0,1);
    return T.MathUtils.lerp(from,to,.55*u+.45*smooth(0,1,u));
  }
  return strokes.at(-1)[1];
}

export function violinPlayer(body,scientist){
  const root=group(body);
  const {instrument,bow}=makeViolin(root);
  // Curl the fingertips over the strings, even when viewed from the front.
  const fingers=[-1,0,1].map(i=>{
    const joint=group(instrument);
    ball(joint,scientist?'#ffe1cb':'#382730',0,0,0,.031,.059,.032);
    joint.rotation.z=-.25+i*.08;
    return joint;
  });
  // A chibi-length bow keeps the tip below the eyes at the frog.
  bow.scale.y=.79;
  batchFigure(root);
  const neck=new T.Vector3(),frog=new T.Vector3(),contact=new T.Vector3();
  return {root,right:neck,left:frog,update(p,t,still){
    const distance=bowDistance(t)+.10;
    const release=smooth(9.38,10.12,t);
    const lower=smooth(9.92,11.45,t);
    const settle=smooth(0,.16,t)*(1-lower);
    const stroke=distance-.52;
    const rock=Math.sin(3.14*t+.35)*settle;
    const flourish=Math.sin(Math.PI*release);
    const focus=1-lower;
    // The tilt and the arm reach share the same moving shoulder reference.
    instrument.rotation.set(.20+.05*rock,-.09-.08*lower,
      -.59+.06*rock+.08*stroke+.32*lower,'ZYX');
    instrument.position.set(.028+.03*rock,1.44+.025*rock-.28*lower,.56+.05*settle);
    const shift=.54+.038*rock;
    for(let i=0;i<fingers.length;i++){
      const lift=.5+.5*Math.cos(i*2.1+stroke*13);
      fingers[i].position.set(shift+(i-1)*.05,.017+.036*lift,.132+.012*lift);
    }
    neck.set(shift,-.048,.047).applyQuaternion(instrument.quaternion).add(instrument.position);
    contact.set(.048,0,.13).applyQuaternion(instrument.quaternion).add(instrument.position);
    bow.quaternion.copy(instrument.quaternion);
    bow.rotateX(.065+.085*rock);
    bow.rotateZ(-.11-.045*rock+1.08*release);
    // Slide along the bow's own axis so the hair stays on the bridge.
    bow.position.set(0,-distance,0).applyQuaternion(bow.quaternion).add(contact);
    bow.position.x-=.61*release;
    bow.position.y+=.035*flourish-.30*lower;
    bow.position.z+=.12*flourish;
    frog.copy(bow.position);
    p.smile=scientist?.56:.39;
    p.tilt=-.14*focus+.04*rock;
    p.nod=.085*focus+.06*stroke+.14*Math.sin(Math.PI*lower);
    p.turn=.11*focus;
    if(still)return;
    p.sway=(scientist?.044:.029)*rock;
    p.lean=(scientist?.035:.024)*rock-.065*stroke;
    p.yaw=-.09*focus+.045*rock;
    p.bounce=(scientist?.026:.016)*Math.abs(rock);
    p.hair=-.072*rock;
    const close=(a,b)=>smooth(a,a+.16,t)-smooth(b,b+.21,t);
    p.blink=Math.max(p.blink,scientist?close(1.03,2.1)+close(5.95,7.1):close(2.7,3.86)+close(7.97,9.62),close(10.36,10.81));
    p.blush=scientist?.38:.20;
  }};
}
