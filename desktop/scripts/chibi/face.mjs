import * as T from 'three';
import {mesh} from './forms.mjs';

// Horizontal cross sections of the head. The jaw rolls forward into a wide
// shallow chin and the temples curve in behind the fringe.
const rings=[
  [-.577,.005,.01,.18],[-.571,.31,.33,.16],[-.557,.493,.494,.119],
  [-.539,.595,.569,.095],[-.508,.685,.623,.062],[-.461,.753,.673,.034],[-.404,.789,.706,.016],
  [-.337,.807,.734,.008],[-.24,.818,.752,0],[-.11,.825,.763,0],
  [.045,.829,.764,0],[.189,.823,.75,0],[.301,.797,.714,0],
  [.45,.732,.64,-.015],[.58,.62,.544,-.044],[.69,.39,.35,-.057],[.728,.005,.01,-.067]
];
function portrait(){
  const pts=[],uv=[],idx=[],segments=56;
  rings.forEach(([y,w,d,cz],i)=>{
    for(let k=0;k<=segments;k++){
      const a=(k/segments-.5)*Math.PI*2, u=Math.sin(a),f=Math.cos(a);
      const x=u*w,z=cz+d*f*(1+.27*u*u);
      pts.push(x,y,z);
      // Project ink onto the cheek itself. Rear vertices sample an unpainted margin.
      uv.push(.5+(f<0?(a<0?-.91:.91):x)/1.84,(y+.64)/1.38);
      if(k<segments&&i){
        const j=(i-1)*(segments+1)+k;
        idx.push(j,j+1,j+segments+2,j,j+segments+2,j+segments+1);
      }
    }
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(idx);g.computeVertexNormals();
  return g;
}

const cap=x=>Math.min(1,Math.max(0,x));
const snap=(x,n)=>Math.round(x*n)/n;
export function face(head,scientist,scale=1){
  const canvas=document.createElement('canvas');
  canvas.width=1024*scale;canvas.height=768*scale;
  const c=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.minFilter=T.LinearMipmapNearestFilter;
  // A partially self-lit porcelain surface keeps the eye colors legible in
  // profile. The skin and the facial animation share a single opaque draw.
  const material=new T.MeshStandardMaterial({map:texture,color:0xc2bdc1,roughness:.96,
    emissive:0xfff9f8,emissiveMap:texture,emissiveIntensity:.38});
  mesh(head,portrait(),material).scale.x=1.047;
  const ellipse=(x,y,w,h,paint)=>{
    c.fillStyle=paint;c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fill();
  };
  function stroke(color,width){
    c.lineWidth=width;c.strokeStyle=color;c.stroke();
  }
  function wash(x,y,w,h,color){
    c.save();c.translate(x,y);c.scale(w,h);
    const grad=c.createRadialGradient(0,0,0,0,0,1);
    grad.addColorStop(0,color);grad.addColorStop(1,'rgba(191,96,77,0)');
    ellipse(0,0,1,1,grad);c.restore();
  }
  const skin=c.createLinearGradient(0,-300,0,318);
  // All canvas coordinates below are in the same 1024px design space.
  skin.addColorStop(0,'#eca886');skin.addColorStop(.51,'#fbd1ba');
  skin.addColorStop(.74,'#ffdecd');skin.addColorStop(.88,'#ffddc9');skin.addColorStop(1,'#e8ad91');
  const ink=scientist?'#321f1e':'#32191e';
  const brown=scientist?'#463028':'#705354';
  const iris=c.createLinearGradient(0,-48,0,64);
  (scientist?['#26271d','#585429','#b6aa51']:['#35121f','#822236','#e85248'])
    .forEach((col,i)=>iris.addColorStop([0,.51,1][i],col));
  function eye(side,op,gx,gy,curiosity,brow,blush,angry,soft){
    const raised=!scientist && side===1;
    c.save();c.translate(side*201,scientist?119:115);c.scale(side,1);
    wash(46,65,141,59,'rgba(236,112,85,'+(.07+blush*.34)+')');
    wash(9,52,121,40,'rgba(156,83,62,.09)');
    c.save();c.translate(0,(scientist?-97:-116)-brow-(raised?14:0)-curiosity*(side===1?29:0));
    if(angry)c.rotate(-.26);
    if(soft)c.rotate(.18);
    c.beginPath();
    if(scientist){
      if(side===1&&!soft&&!angry)c.rotate(-.1);
      c.moveTo(-79,-1);c.bezierCurveTo(-44,-4,40,-15,96,3);
      c.bezierCurveTo(21,-4,-60,21,-79,-1);
    }else if(raised){
      c.moveTo(-95,30);c.bezierCurveTo(-62,32,22,-30,51,-30);
      c.quadraticCurveTo(72,-30,102,-10);c.quadraticCurveTo(67,-20,49,-16);
      c.bezierCurveTo(9,-5,-71,58,-95,30);
    }else{
      c.moveTo(-93,9);c.quadraticCurveTo(-37,7,26,-13);
      c.quadraticCurveTo(72,-22,95,-15);c.quadraticCurveTo(66,-14,29,1);
      c.quadraticCurveTo(-64,31,-93,9);
    }
    c.fillStyle=brown;c.fill();c.restore();
    c.rotate(scientist?-.014:raised?-.12:-.07);
    const h=scientist?45:52;
    const y=h-(scientist?74:85)*op;
    const curve=(1-op)*28+op*(scientist?-2:-9);
    if(op<.09){
      c.beginPath();c.moveTo(-102,8);c.quadraticCurveTo(0,53,113,-3);stroke(ink,12);
      c.restore();return;
    }
    const tip=y-(scientist?2:11)*op;
    // Moving lid masks a fixed-size iris so blinks never squash the pupil.
    c.save();c.beginPath();c.moveTo(-106,y+7);c.quadraticCurveTo(-5,y+curve,110,tip);
    c.bezierCurveTo(85,h+21,-87,h+32,-106,y+7);c.closePath();c.clip();
    c.fillStyle='#fff9f1';c.fillRect(-120,-130,242,245);
    c.save();c.translate(-3+side*gx*35,gy*18+(scientist?0:1));
    ellipse(0,-3,64,69,ink);ellipse(0,-4,60,67,iris);
    c.save();c.beginPath();
    for(let i=0;i<23;i++){
      const a=.16+i*.129, dx=Math.cos(a),dy=Math.sin(a);
      const inner=31+6*Math.cos(i*4.5);
      c.moveTo(dx*inner,dy*inner);c.lineTo(dx*54,dy*57);
    }
    stroke(scientist?'#fff49a31':'#ffce9f31',1.65);
    c.restore();
    ellipse(0,1,scientist?12:11,scientist?15:22,scientist?'#392c19':'#451321');
    ellipse(3,46,35,11,scientist?'#efcb613a':'#ff988538');
    ellipse(-side*36,21,8,5,'#fff3d9e3');ellipse(side*42,12,3.5,3.5,'#fff6e8bf');
    if(op>1.2)ellipse(-side*28,-25,12,11,'#fff5eeeb');
    c.restore();
    const shadow=c.createLinearGradient(0,y,0,y+42);
    shadow.addColorStop(0,'#311523a0');shadow.addColorStop(1,'#61353200');
    c.fillStyle=shadow;c.fillRect(-120,y-18,245,64);c.restore();
    c.beginPath();c.moveTo(-100,y+5);c.quadraticCurveTo(-88,h+22,15,h+11);
    c.quadraticCurveTo(91,h+7,110,tip);stroke('#7c4746aa',3);
    c.beginPath();c.moveTo(-95,y-15);c.quadraticCurveTo(0,y-37+curve,92,tip-22);
    stroke('#ae615843',3);
    c.beginPath();
    c.moveTo(-113,y+5);
    c.bezierCurveTo(-79,y-10,-10,y-14+curve,68,tip-16);
    c.quadraticCurveTo(106,tip-18,126,tip-29);
    c.quadraticCurveTo(119,tip-5,106,tip+7);
    c.quadraticCurveTo(-6,y+curve+15,-96,y+10);
    c.lineTo(-115,y+9);c.lineTo(-102,y+4);
    const lash=c.createLinearGradient(0,y-17,0,y+11);
    lash.addColorStop(0,scientist?'#46342e':'#48262a');lash.addColorStop(.6,ink);lash.addColorStop(1,'#1c1115');
    c.fillStyle=lash;c.fill();
    c.restore();
  }
  let previous;
  return (p,x,y,q={},cue={})=>{
    const phase=cue.action==='idle'&&!cue.still&&!q.talking&&!q.listening&&!q.near?cue.clock%(scientist?6.8:7.5):0;
    const glance=cap(Math.min((phase-2)*8,(2.94-phase)*7));
    const strength=cue.special&&!cue.still?snap(Math.sin(Math.PI*cap(cue.age/(['attend','puzzled'].includes(cue.special)?1.5:4))),12):0;
    const puzzling=cue.special==='puzzled'||cue.special==='admire';
    const curious=q.curious?1:puzzling?strength:0;
    const yawn=cue.special==='yawn'?strength:0;
    const closed=snap(cap(p.blink+yawn*.13),20);
    const happy=snap(p.smile,16),jaw=snap(cap(Math.max(q.jaw||0,yawn*.8)),19);
    const blush=snap(cap(p.blush),10);
    const aloof=scientist && cue.action==='idle' && !cue.special && !q.near && !q.talking && !q.listening;
    const gx=snap((x||0)+(aloof?-.33:0)+glance*(scientist?1.06:.36),14);
    const gy=snap((y||0)+(scientist?-.05:.01),14);
    const surprised=q.shocked&&!q.grumpy;
    const op=(1-closed)*(surprised?1.78:q.grumpy?.7:1+curious*.26+(q.listening?.22:0));
    const key=[gx,gy,op,curious,happy,blush,jaw,q.shape,q.grumpy,q.hurt,surprised].join();
    if(key===previous)return;
    previous=key;
    c.setTransform(scale,0,0,scale,512*scale,412*scale);c.lineCap='round';
    c.fillStyle=skin;c.fillRect(-530,-430,1060,800);
    wash(0,-74,496,122,'rgba(134,71,54,.12)');
    for(const side of [-1,1])eye(side,op,gx,gy,curious,surprised?36:0,blush,q.grumpy,q.hurt);
    c.translate(0,scientist?218:212);
    const mouth=q.shape==='closed'?0:jaw;
    if(mouth>.055||surprised){
      const height=surprised?23:3+mouth*36;
      const width=q.shape==='wide'?49:q.shape==='round'?18:26;
      ellipse(0,0,width,height,'#662837');
      if(height>17)ellipse(0,height*.55,width*.64,height*.33,'#e18d84');
    }else{
      c.beginPath();
      if(happy<0||q.hurt||q.grumpy){c.moveTo(-25,5);c.quadraticCurveTo(0,-13,25,5);}
      else if(scientist){
        c.moveTo(-23,1);c.quadraticCurveTo(0,happy>.5?13:1,22,happy>.5?-3:0);
      }else if(happy<.31){
        c.moveTo(-25,2);c.lineTo(23,0);
      }else{
        c.moveTo(-70,9);c.bezierCurveTo(-20,5,45,9,69,-20-(happy-.5)*31);
      }
      stroke('#803838',scientist?7:6.5);
    }
    texture.needsUpdate=true;
  };
}
