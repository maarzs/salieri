import * as T from 'three';
import {group,ball,drum,line,batchFigure} from './forms.mjs';

// Real 3D wearable accessories layered on the Tiny Stage head/body groups.
// Everything is built once on first request and only toggled afterwards.
export function wardrobe(head,body,green){
  const shadow=green?'#c98f78':'#e4a79b';
  const gold=green?'#d7ab4a':'#f4cd69';
  const brass=green?'#9c6f2c':'#c8923a';
  function buildEars(){
    const g=group(head,0,.748,.22);
    for(const side of [-1,1]){
      const ear=group(g,side*.44,.28,-.05);
      ear.rotation.z=-side*.24;
      ear.rotation.x=-.16;
      ear.rotation.y=side*.34;
      ball(ear,green?'#4a4230':'#f3eee6',0,0,0,.185,.24,.12,.03);
      ball(ear,shadow,0,-.015,.062,.105,.15,.062,.012);
      drum(ear,green?'#2e2a20':'#d9d2c6',0,-.185,.01,.1,.086,.12,.72,.022);
      ball(ear,green?'#d9c98b':'#ffd7d0',side*.02,.05,.055,.045,.055,.03);
    }
    line(g,green?'#c69a3c':'#f0c257',.026,[[-.4,.02,.02],[-.2,.075,.09],[0,.09,.11],[.2,.075,.09],[.4,.02,.02]]);
    return g;
  }

  function buildCrown(){
    const g=group(head,-.08,1.013,.22);
    g.rotation.z=.13;
    drum(g,gold,0,.034,0,.31,.287,.102,.91);
    for(let i=0;i<7;i++){
      const a=Math.PI*2*i/7;
      const x=Math.sin(a)*.267,z=Math.cos(a)*.25;
      drum(g,gold,x,.126,z,.02,.132,.177);
      ball(g,gold,x,.222,z,.041,.041,.041);
      ball(g,i%2?'#49bd96':'#d43c55',x*1.19,.054,z*1.19,.046,.048,.046);
    }
    drum(g,brass,0,0,0,.314,.306,.032,.92);
    return g;
  }
  // Spectacles are placed on the face plane so they track head tilt and the clean eye area.
  function buildGlasses(){
    const g=group(head,0,-.224,.799);
    const lens=new T.MeshStandardMaterial({color:green?'#e9f4ef':'#f2f7ff',roughness:.12,transparent:true,opacity:.11,depthWrite:false,side:T.DoubleSide});
    const frame=new T.MeshStandardMaterial({color:green?'#2b2c26':'#3a2430',roughness:.42,metalness:.2});
    for(const side of [-1,1]){
      const rim=new T.Mesh(new T.TorusGeometry(.21,.022,12,36),frame);
      rim.position.set(side*.376,.01,0);
      rim.scale.set(1.06,.86,1);
      g.add(rim);
      const glass=new T.Mesh(new T.CircleGeometry(.191,32),lens);
      glass.position.set(side*.376,.01,.012);
      glass.scale.set(1.06,.86,1);
      g.add(glass);
      const hinge=new T.Mesh(new T.TorusGeometry(.045,.022,8,20),frame);
      hinge.position.set(side*.555,.055,-.01);
      g.add(hinge);
      line(g,frame,.02,[[side*.5,.06,-.02],[side*.63,.075,-.16],[side*.685,.06,-.33],[side*.68,.02,-.5]]);
      ball(g,frame,side*.34,.185,.01,.045,.028,.045,.012);
    }
    line(g,frame,.03,[[-.155,.055,.02],[-.06,.085,.035],[.06,.085,.035],[.155,.055,.02]]);
    return g;
  }

  // A small flower or ribbon on the right lapel of the coat.
  function buildPin(kind){
    const g=group(body,-.3,1.1,.32);
    g.rotation.z=.12;
    if(kind==='flower'){
      const petal=green?'#f7f0d6':'#fff2f4';
      const heart=green?'#ffd257':'#ffcf6a';
      for(let i=0;i<5;i++){
        const a=i*Math.PI*2/5-.2;
        const p=ball(g,petal,Math.cos(a)*.082,Math.sin(a)*.082,0,.07,.07,.048,.02);
        p.rotation.z=a;
      }
      ball(g,heart,0,0,.04,.052,.052,.042,.018);
      line(g,green?'#3f7a45':'#4c8b52',.017,[[-.02,-.03,-.03],[-.07,-.14,-.05],[-.14,-.2,-.02]]);
      const leaf=ball(g,green?'#5ea364':'#6fb673',-.1,-.16,-.02,.07,.034,.03,.014);
      leaf.rotation.z=-.5;
    }else{
      const ribbon=green?'#9c4b5b':'#c04b64';
      const dark=green?'#7a3444':'#96324c';
      for(const side of [-1,1]){
        const loop=ball(g,ribbon,side*.1,0,0,.1,.078,.04,.022);
        loop.rotation.z=side*.38;
        ball(g,dark,side*.09,.005,.022,.036,.05,.03,.014);
        const tail=ball(g,dark,side*.075,-.075,.005,.05,.085,.03,.018);
        tail.rotation.z=side*.3;
      }
      ball(g,ribbon,0,0,.012,.042,.046,.04,.018);
      ball(g,'#ffe2e8',0,0,.038,.02,.02,.016);
    }
    return g;
  }

  const builders={ears:buildEars,crown:buildCrown,glasses:buildGlasses,
    flower:()=>buildPin('flower'),bow:()=>buildPin('bow')};
  const pieces=new Map();
  return outfit=>{
    for(const key of Object.keys(builders)){
      const on=outfit?.head===key || outfit?.face===key || outfit?.pin===key;
      if(on&&!pieces.has(key)){
        const piece=builders[key]();
        batchFigure(piece);
        pieces.set(key,piece);
      }
      if(pieces.has(key))pieces.get(key).visible=on;
    }
  };
}
