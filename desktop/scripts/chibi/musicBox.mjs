import * as T from 'three';
import {ball,drum,line,batchFigure,vec} from './forms.mjs';

const walnut='#74342a',edge='#472124',coral='#cd5150',brass='#f5b647',inside='#9c2944';

export function makeMusicBox(parent){
  const root=new T.Group();
  root.position.set(0,1.03,.62);
  parent.add(root);

  // Rounded, shallow walnut case with a fine brass perimeter and coral front panel.
  drum(root,walnut,0,0,0,.38,.37,.237,.70);
  drum(root,edge,0,-.124,0,.37,.33,.051,.70);
  drum(root,coral,0,.004,0,.383,.38,.135,.71);
  for(const y of [-.099,.095])drum(root,brass,0,y,0,.384,.384,.024,.715);
  drum(root,inside,0,.122,0,.336,.34,.018,.69);
  for(const x of [-.22,.22])for(const z of [-.14,.14])
    ball(root,brass,x,-.15,z,.048,.039,.042,.004);

  const lid=new T.Group();root.add(lid);lid.position.set(0,.132,-.243);
  ball(lid,walnut,0,.028,.245,.383,.054,.259);
  ball(lid,brass,0,-.004,.245,.364,.036,.25,0);
  ball(lid,inside,0,-.032,.245,.331,.024,.222,0);
  for(const x of [-.194,.194]){
    ball(lid,brass,x,-.057,.299,.024,.012,.024,0);
    ball(lid,brass,x*.65,-.053,.384,.012,.008,.012,0);
  }

  // A telescoping pin lets the star fold into the case as the lid comes down.
  const spindle=new T.Group();root.add(spindle);
  spindle.position.set(0,.127,.073);
  drum(spindle,brass,0,.059,0,.015,.026,.118,1,0);
  const starShape=new T.Shape();
  for(let i=0;i<10;i++){
    const a=Math.PI/2+i*Math.PI/5,r=i%2?.068:.137,x=Math.cos(a)*r,y=Math.sin(a)*r;
    if(i===0)starShape.moveTo(x,y);else starShape.lineTo(x,y);
  }
  starShape.closePath();
  const star=new T.Mesh(new T.ExtrudeGeometry(starShape,{depth:.012,bevelEnabled:true,bevelSize:.003,bevelThickness:.003,bevelSegments:1}),new T.MeshStandardMaterial({color:brass,metalness:.17,roughness:.3}));
  spindle.add(star);star.position.set(0,.218,0);

  const key=new T.Group();root.add(key);key.position.set(0,0,.296);
  ball(key,edge,0,0,-.017,.082,.082,.026);
  ball(key,brass,0,0,0,.042,.042,.042);
  for(const x of [-.072,.072]){
    ball(key,brass,x,0,.034,.059,.043,.024,0);
    ball(key,walnut,x,0,.055,.033,.019,.009,0);
  }

  batchFigure(root);
  const left=vec(-.34,.969,.72),right=vec(.34,.969,.72);
  function update(p,t,still){
    const time=still?1.5:Math.max(0,Number.isFinite(t)?t:0);
    const open=T.MathUtils.smoothstep(time,0,.7)*(1-T.MathUtils.smoothstep(time,11.04,11.95));
    const pulse=Math.sin(time*4*Math.PI);
    lid.rotation.x=-1.78*open;
    spindle.scale.y=Math.max(.001,T.MathUtils.smoothstep(open,.5,.95)*(1+.055*pulse));
    spindle.visible=open>.5;
    star.rotation.y=time*Math.PI;
    star.rotation.z=.125*pulse;
    key.rotation.z=-time*2*Math.PI;
    p.tilt=.065*Math.sin(time*Math.PI);
    p.turn=0;p.nod=.16-.076*open+.021*pulse;
    p.smile=.60;
    if(!still){
      p.sway=.035*Math.sin(time*Math.PI);
      p.lean=p.sway*.85;
      p.yaw=.042*Math.sin(time*Math.PI*.5);
      p.hair=-p.sway*2;
      p.bounce=.01+.007*pulse;
      p.blink=Math.max(p.blink,T.MathUtils.smoothstep(Math.cos((time-5.7)*1.5),.79,.93));
    }
  }
  update({},0,true);
  return {root,left,right,update};
}
