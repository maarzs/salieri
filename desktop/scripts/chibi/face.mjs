import * as T from 'three';
import {mesh,ball} from './forms.mjs';

// Facial ink wraps the ellipsoid, including the cheeks on side views.
export function face(head,green){
  const ink=green?'#38201e':'#381928';
  const cheeks=new T.MeshStandardMaterial({color:'#ecd4c7',roughness:1,emissive:'#ffdfcf',emissiveIntensity:.382});
  ball(head,cheeks,0,0,0,.85,.755,.73,.017);
  const c=document.createElement('canvas'); c.width=1024;c.height=768;
  const ctx=c.getContext('2d');
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
  const g=new T.PlaneGeometry(1,1,64,40),v=g.attributes.position;
  for(let i=0;i<v.count;i++){
    const a=v.getX(i)*2.56,b=v.getY(i)*1.92;
    v.setXYZ(i,.854*Math.sin(a)*Math.cos(b),.759*Math.sin(b),.734*Math.cos(a)*Math.cos(b));
  }
  mesh(head,g,new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));
  function shape(path,col,w=0){
    const p=new Path2D(path);
    if(w){ctx.lineWidth=w;ctx.strokeStyle=col;ctx.stroke(p);}
    else{ctx.fillStyle=col;ctx.fill(p);}
  }
  function oval(x,y,rx,ry,col){
    ctx.fillStyle=col;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();
  }
  let last='';
  return (p,gazeX,gazeY,q)=>{
    const b=Math.round(p.blink*10)/10,s=Math.round(p.smile*15)/15;
    const mouth=Math.round((q?.jaw||0)*12)/12;
    const key=[mouth,q?.shape,q?.talking,q?.shocked,q?.grumpy,q?.hurt,q?.curious,b,s,Math.round(p.blush*10),Math.round(gazeX*16),Math.round(gazeY*16)].join();
    if(key===last)return;
    last=key;
    ctx.resetTransform();ctx.clearRect(0,0,1024,768);ctx.translate(512,384);ctx.lineCap='round';
    for(const sign of [-1,1]){
      ctx.save();ctx.scale(sign,1);ctx.translate(171,79);ctx.scale(1.06,1.13);
      const blush=ctx.createRadialGradient(61,59,3,61,59,82);
      blush.addColorStop(0,'rgba(255,96,84,'+(.29+p.blush*.65)+')');blush.addColorStop(1,'rgba(255,122,96,0)');
      oval(61,60,85,58,blush);
      for(let j=0;j<3;j++){ctx.save();ctx.translate(35+j*20,57);shape('M0 0l10 17','#f28374',4);ctx.restore();}
      ctx.save();ctx.translate(0,-100-(sign===1?s*10:0)-(q?.shocked?38:q?.curious&&sign===1?32:0));
      if(q?.hurt)ctx.rotate(.55);
      if(q?.grumpy)ctx.rotate(-.22);
      shape(green?'M-85 14 Q-72 36 -35 29 L65 -2 L76 -27 Q20 -16 -85 14':'M-86 28 Q-50 -12 72 -30 Q-22 -4 -53 23Z',ink);
      ctx.restore();
      if(b>.84){
        shape(s>.6?'M-81 14 Q0 -70 87 1 Q4 -49 -81 14':'M-84 -3 Q-4 61 92 -16 Q10 33 -84 -3',ink,12);
      }else{
        ctx.translate(0,18*b);ctx.scale(1,(1-b*.91)*(q?.shocked?1.32:1));
        if(!green)ctx.rotate(-.13);
        const eye='M-82 -34 Q-83 48 -4 50 Q74 54 87 -42 Z';
        shape(eye,'#fffaf2');ctx.save();ctx.clip(new Path2D(eye));
        ctx.translate(-7+sign*gazeX*21,gazeY*16);
        const iris=ctx.createLinearGradient(0,-40,0,46);
        [green?'#342412':'#3b1220',green?'#78712a':'#9d1934',green?'#c3c34e':'#ed4951',green?'#f9ed99':'#ffac86'].forEach((a,i)=>iris.addColorStop([0,.56,.83,1][i],a));
        oval(0,-21,68,78,ink);oval(0,-21,62,73,iris);
        oval(0,-22,24,47,green?'#4d431b':'#591227');
        oval(-sign*36,-16,12,9,'#fffcec');oval(sign*31,22,6,5,'#fff8c5');
        ctx.restore();
        shape('M-88 -50 Q-9 -43 100 -64 L86 -24 Q-15 -12 -90 -23 Z',ink);
        shape('M-70 21 Q-41 63 14 50 Q71 42 81 1',green?'#8b512e':'#772431',4);
        if(!green)shape('M60 -35 L106 -38 L76 -12 Z',ink);
      }
      ctx.restore();
    }
    ctx.save();ctx.translate(0,174);ctx.scale(1.21,1.21);
    if(mouth>.06 || q?.talking){
      const width=q.shape==='round'?20:q.shape==='wide'?48:33;
      if(mouth>.06 && q.shape!=='closed'){
        oval(0,1,width,5+mouth*38,'#722234');
        if(mouth>.3)oval(0,mouth*21,width*.68,mouth*12,'#f78883');
      }else shape('M-24 0 Q0 7 24 0','#883831',7);
    }else if(s<0)shape('M-26 9 Q0 -15 26 9','#853732',8);
    else if(s>.75){
      shape('M-41 -4 Q-13 12 40 -5 Q26 48 0 44 Q-31 46 -41 -4','#762439');
      shape('M-25 18 Q0 3 26 18 Q0 57 -25 18','#f78779');
    }else if(s<.28)oval(0,0,13,9,'#a74b41');
    else shape(green?'M-34 -6 Q-18 19 0 -3 Q21 18 34 -7':'M-28 -5 Q-6 20 33 -11','#873232',8);
    ctx.restore();tex.needsUpdate=true;
  };
}