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
  // At mascot size a trilinear blend washes out the pupil glints.
  tex.minFilter=T.LinearMipmapNearestFilter;
  const g=new T.PlaneGeometry(1,1,64,40),v=g.attributes.position;
  for(let i=0;i<v.count;i++){
    const a=v.getX(i)*2.56,b=v.getY(i)*1.92;
    v.setXYZ(i,.854*Math.sin(a)*Math.cos(b),.759*Math.sin(b),.734*Math.cos(a)*Math.cos(b));
  }
  mesh(head,g,new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));
  // Reuse the ink contours across gaze, mouth and blink redraws.
  const contours=new Map();
  function shape(path,col,w=0){
    if(!contours.has(path))contours.set(path,new Path2D(path));
    const p=contours.get(path);
    if(w){ctx.lineWidth=w;ctx.strokeStyle=col;ctx.stroke(p);}
    else{ctx.fillStyle=col;ctx.fill(p);}
    return p;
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
      const blush=ctx.createRadialGradient(66,75,4,66,75,84);
      blush.addColorStop(0,'rgba(255,110,99,'+(.19+p.blush*.68)+')');
      blush.addColorStop(1,'rgba(255,144,116,0)');
      oval(66,76,88,55,blush);
      shape('M39 75l9 17 M59 72l10 17 M80 69l10 17','#df705eac',4);
      const raised=green && sign===1;
      const lift=q?.shocked?28:q?.curious && sign===1?22:raised?11:0;
      ctx.save();ctx.translate(0,-99-lift);
      if(q?.hurt)ctx.rotate(.61);
      else if(q?.grumpy)ctx.rotate(-.19);
      if(raised||q?.curious&&sign===1)shape('M-77 19 Q-27 -29 72 -19 Q46 -13 -29 17 Q-62 28 -77 19Z',ink);
      else if(green)shape('M-81 5 Q-61 33 1 12 Q48 -2 75 -16 Q22 -6 -81 5Z',ink);
      else shape('M-83 14 Q-62 34 -10 8 Q42 -15 76 -22 Q19 -23 -83 14Z',ink);
      ctx.restore();
      if(b>.84){
        shape(s>.6?'M-81 14 Q0 -70 87 1 Q4 -49 -81 14':'M-84 -3 Q-4 61 92 -16 Q10 33 -84 -3',ink,12);
      }else{
        ctx.translate(0,18*b);
        ctx.scale(1,(1-b*.91)*(q?.shocked?1.26:q?.grumpy ? .76 : green ? 1 : .91));
        if(!green)ctx.rotate(-.11);
        const eye=shape('M-84 -24 C-82 93 68 101 87 -36 Q6 -75 -84 -24Z','#fffaf2');
        ctx.save();ctx.clip(eye);
        ctx.translate(-5+sign*gazeX*20,gazeY*14);
        const iris=ctx.createLinearGradient(0,-42,0,62);
        const colors=green?['#37211b','#706122','#ceab30','#ffe46c']:['#3b1220','#891832','#e63848','#ffa07c'];
        colors.forEach((col,i)=>iris.addColorStop([0,.5,.8,1][i],col));
        oval(0,-6,67,76,ink);oval(0,-6,62,71,iris);
        oval(0,-5,40,47,green?'#ead85c42':'#f3606c40');
        oval(0,-7,25,36,green?'#422918':'#571127');
        shape('M-41 29l8 3 5 11 -9 -2Z M-21 43l8 1 4 10 -8 -1Z M7 43l9 -4 -4 14 -7 1Z M30 32l13 -4 -9 13 -9 1Z',
          green?'#fff5ad88':'#ffb8a6aa');
        // Anchor reflections in screen space and keep the primary below the lid.
        oval(-sign*19,-9,14,14,'#fffefa');oval(sign*32,-14,8,7,'#fff9e67d');
        oval(sign*27,36,6,6,'#fff5ce');
        ctx.restore();
        shape('M-88 -17 Q-40 -77 68 -59 Q87 -56 100 -71 L91 -30 Q10 -58 -60 -22 L-81 -7Z',ink);
        shape('M56 -48 L70 -71 L76 -45Z M69 -41 L108 -56 L85 -21Z',ink);
        shape('M-53 40 Q-15 76 36 49',green?'#8b512e':'#772431',3.5);
      }
      ctx.restore();
    }
    ctx.save();ctx.translate(0,181);ctx.scale(1.21,1.21);
    if(mouth>.06 || q?.talking){
      const width=q.shape==='round'?20:q.shape==='wide'?48:33;
      if(mouth>.06 && q.shape!=='closed'){
        oval(0,1,width,5+mouth*38,'#722234');
        if(mouth>.3)oval(0,mouth*21,width*.68,mouth*12,'#f78883');
      }else shape('M-24 0 Q0 7 24 0','#883831',7);
    }else if(q?.shocked)oval(0,0,17,20,'#802836');
    else if(q?.grumpy)shape('M-34 2 Q-24 -9 -13 -2 Q0 5 13 -2 Q24 -9 34 2','#81352f',8);
    else if(s<0)shape('M-26 9 Q0 -15 26 9','#853732',8);
    else if(s>.75){
      shape('M-41 -4 Q-13 12 40 -5 Q26 48 0 44 Q-31 46 -41 -4','#762439');
      shape('M-25 18 Q0 3 26 18 Q0 57 -25 18','#f78779');
    }else if(q?.curious)shape('M-16 2 Q-1 -6 17 3','#873232',7);
    else if(s<.28)oval(0,0,13,9,'#a74b41');
    else shape(green?'M-37 -6 Q-23 15 -1 -4 Q19 14 36 -8':'M-33 -4 Q-2 20 34 -11','#873232',8);
    ctx.restore();tex.needsUpdate=true;
  };
}