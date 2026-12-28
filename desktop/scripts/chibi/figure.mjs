import * as T from 'three';
import {group,ball,drum,line,lock} from './forms.mjs';
import {face} from './face.mjs';
import {hair} from './hair.mjs';
import {pose} from './motion.mjs';

const coat='#dac8b9',coal='#302c38',red='#c32937',gold='#edb044',skin='#ffe1cb';
export function figure(stage,kind){
  const g=kind==='scientist',cloth=g?coat:coal;
  const root=group(stage),body=group(root),head=group(body,0,2.265,0);
  body.scale.y=.868;
  head.scale.set(1.084,1.09/.868,1.07);
  head.position.y=2.425;
  const draw=face(head,g),{loose,tuft}=hair(head,g);
  const limbs=[];
  drum(body,cloth,0,1.096,0,.316,.413,.798,.776);
  if(g)drum(body,'#473639',0,.637,0,.36,.465,.266,.92);
  else drum(body,coal,0,.669,0,.416,.424,.185,.781);
  if(g){
    drum(body,'#fff4de',0,1.102,.062,.285,.314,.761,.91);
    for(let i=-5;i<=5;i++){
      const a=i*.28;
      line(body,'#30222a',.009,[[.375*Math.sin(a),.736,.351*Math.cos(a)],[.464*Math.sin(a),.511,.431*Math.cos(a)]]);
    }
  }else{
    for(let i=0;i<21;i++){
      const a=i*Math.PI*2/21;
      line(body,'#817478',.006,[[.426*Math.sin(a),.582,.336*Math.cos(a)],[.319*Math.sin(a),1.498,.249*Math.cos(a)]]);
    }
    lock(body,red,[[0,1.61,.31,.081],[0,1.415,.335,.11],[-.021,1.141,.359,.077],[-.016,1.049,.37,.004]],.53);
    ball(body,'#e13a39',0,1.428,.392,.104,.091,.08);
    line(body,gold,.013,[[-.274,1.369,.219],[0,.938,.411],[.274,1.369,.219]]);
    ball(body,gold,0,.908,.409,.117,.12,.046);
    ball(body,'#8d4728',0,.908,.447,.084,.089,.012,0);
    ball(body,'#ffd35a',0,.908,.459,.052,.057,.014,0);
    for(let j=0;j<2;j++)ball(body,gold,.052,.68+j*.1,.351,.025,.027,.021);
  }
  for(const s of [-1,1]){
    const at=(x,y,z)=>[s*x,y,z];
    if(g){
      line(body,'#446030',.047,[at(.178,1.484,.283),at(.091,1.332,.321),at(.002,1.199,.357)]);
      line(body,'#524039',.032,[at(.198,1.505,.303),at(.196,1.015,.341),at(.216,.578,.337)]);
    }else{
      line(body,'#171623',.041,[at(.274,1.49,.204),at(.181,1.269,.293),at(.014,1.034,.343)]);
      lock(body,'#752433',[[.251*s,1.213,-.227,.113],[.387*s,.746,-.25,.18],[.415*s,.42,-.301,.131],[.571*s,.391,-.263,.002]],.55);
    }
    const arm=group(body,...at(.353,1.377,0));
    const r=g?.172:.129;
    ball(arm,cloth,0,-.255,0,r,.374,r);
    drum(arm,cloth,0,-.32,0,r*.862,r*1.086,.425);
    drum(arm,g?'#b39b90':red,0,-.522,0,r*1.07,r*1.087,.052);
    const hand=group(arm,0,-.634,0);
    ball(hand,g?skin:'#322531',0,0,0,.116,.124,.121,.052);
    ball(hand,g?skin:'#322531',-.062*s,.005,.081,.055,.073,.053);
    const leg=group(body,...at(.193,.677,0));
    drum(leg,coal,0,-.259,0,g?.144:.177,g?.114:.138,.516);
    const shoe=group(leg,0,-.555,.043);shoe.rotation.y=s*.12;
    ball(shoe,'#713f2b',0,0,.042,.151,.126,.22,.049);
    ball(shoe,'#321f22',0,-.065,.045,.153,.059,.228);
    line(shoe,'#ad6946',.016,[[-.103,.058,.158],[0,.076,.196],[.103,.058,.158]]);
    limbs.push({arm,leg,hand,s});
  }
  let waving=0;
  const down=new T.Vector3(0,-1,0),reach=new T.Vector3(),target=new T.Quaternion();
  const prop=group(g?body:limbs[1].hand);
  if(g){
    drum(prop,'#ffe4bc',0,0,0,.212,.177,.324);
    drum(prop,'#753921',0,.16,0,.182,.182,.012,1,0);
    line(prop,'#f7dbb0',.04,[[.192,.106,0],[.313,.118,0],[.331,-.051,0],[.174,-.103,0]]);
    for(const {s} of limbs){
      ball(prop,coat,s*.314,-.08,-.132,.14,.144,.224).rotation.y=-s*.55;
      ball(prop,skin,s*.203,-.012,.077,.093,.103,.077);
    }
  }else{
    const stick=group(prop);
    stick.rotation.z=-.934;
    drum(stick,'#542c24',0,.013,0,.037,.049,.26);
    drum(stick,gold,0,.17,0,.032,.042,.065);
    drum(stick,'#f1d9ae',0,.518,0,.008,.024,.682);
  }
  const effects=[];
  const heart=new T.Shape();
  heart.moveTo(0,-.09);heart.bezierCurveTo(-.2,.04,-.066,.136,0,.063);heart.bezierCurveTo(.066,.136,.2,.04,0,-.09);
  const heartGeo=new T.ExtrudeGeometry(heart,{depth:.019,bevelSize:.007,bevelThickness:.007,bevelSegments:2});
  const shineGeo=new T.OctahedronGeometry(.098);
  for(let j=0;j<4;j++){
    const m=new T.Mesh(j%2?heartGeo:shineGeo,new T.MeshStandardMaterial({color:j%2?'#fc5966':'#ffb823',emissive:j%2?'#891e3d':'#b57411'}));
    root.add(m);effects.push(m);
  }
  let prev,weight=1;
  function update(action,t,clock,dt,gx,gy,frame){
    const p=pose(kind,action,t,clock+(g?0:1.29));
    const a=frame?.snap ? 1 : 1-Math.exp(-dt*13);
    if(action==='carry'){p.smile=-.5;p.blush=.65;p.armL=p.armR=1.14;p.liftL=p.liftR=.92;p.legL=Math.sin(t*10)*.4;p.legR=-p.legL;}
    if(action==='perform'&&!g)p.liftR=.28+.17*Math.sin(t*7.3);
    waving=T.MathUtils.lerp(waving,+(action==='wave'),a);
    if(action==='wave'){
      p.liftR=1.01;
      p.armR=2.09+.34*Math.sin(t*6.3);
      p.smile=.84;
    }
    if(frame){
      const {pose:q,tilt,still,seat,stride,passing}=frame;
      if(action==='walk'){
        // Window displacement owns the stride. The feet must stop when Windows stops.
        p.legL=-stride*.46;p.legR=-p.legL;
        p.stepL=Math.max(0,-passing)*.13;p.stepR=Math.max(0,passing)*.13;
        p.liftL=stride*.34;p.liftR=-p.liftL;
        p.sway=stride*.035;p.lean=stride*.035;p.yaw=-passing*.08;
      }
      if(seat){p.legL=1.23;p.legR=1.17;p.stepL=p.stepR=.026;}
      p.blink=action==='sleep'||action==='pat'?1:q.closed;
      if(q.hurt||q.grumpy||action==='carry')p.smile=-.6;
      else if(q.happy)p.smile=Math.max(p.smile,.68);
      if(q.shocked || q.curious)p.smile=.12;
      p.tilt-=q.angle*.72+tilt*.08;p.lean-=tilt*.135;
      p.nod+=q.nod*.014;p.bounce-=q.rise*.006;
      p.hair-=q.lag*.58;
      p.blush=Math.max(p.blush,q.blush*.6);
      if(frame.expression){
        if(p.smile>0)p.smile=Math.min(1,p.smile*frame.expression.smile);
        p.blush=Math.min(1,p.blush*frame.expression.blush);
      }
      p.armL+=q.reach*.63;p.armR+=q.reach*.63;
      if(q.listening){p.tilt+=.11;p.turn+=.08;}
      if(q.curious){p.tilt-=.1;p.turn-=.06;}
      if(frame.item==='ball' && frame.object && !still){
        gx=frame.object.x*2.4;
        gy=.85-(frame.object.y-1.1);
        p.nod+=.16*gy;
        p.tilt+=gx*.06;
      }
      if(frame.desk){p.sway=p.yaw=p.lean=p.bounce=0;}
      if(still){p.sway=p.bounce=p.yaw=p.lean=p.hair=0;}
    }
    if(prev)for(const k of Object.keys(p))if(k!=='blink')p[k]=T.MathUtils.lerp(prev[k],p[k],a);
    prev=p;
    weight=T.MathUtils.lerp(weight,+(action==='perform'),a);
    const attention=action==='idle'||action==='wave'?1:.1;
    const footAngle=Math.min(p.stepL,p.stepR)+.56*(1-Math.cos(Math.max(Math.abs(p.legL),Math.abs(p.legR))));
    body.position.set(p.sway,action==='walk'?-.866*footAngle:p.bounce,0);
    body.rotation.set(0,p.yaw,p.lean);
    head.rotation.set(p.nod+gy*.115*attention,p.turn+gx*.24*attention,p.tilt,'YXZ');
    loose.rotation.z=p.hair*.75-p.tilt*.52;tuft.rotation.z=p.hair*2.7;
    draw(p,gx*attention,gy*attention,frame?.pose);
    prop.visible=weight>.02;prop.scale.setScalar(weight);
    if(g){
      const sip=Math.max(0,Math.sin(Math.min(1,(t%3.2)/1.152)*Math.PI));
      prop.position.set(0,1.239+sip*.527,.748+.166*sip);prop.rotation.x=-.35*sip;
    }else prop.rotation.z=-1.13+Math.sin(t*7.3+.7)*.33;
    for(const {arm,leg,s,hand} of limbs){
      const side=s<0?'L':'R';
      const hold=g?weight:0;
      arm.position.z=s>0?waving*.238:0;
      arm.position.x=s*(.353+(s>0?waving*.046:0));
      arm.rotation.set(-p['lift'+side],0,s*p['arm'+side],'ZXY');
      if(frame?.desk){
        if(s>0)reach.copy(frame.grip);
        else reach.set(-.57,1.107,.635);
        // Pin the hands to the notebook even with a tall hat or a tilted torso.
        body.worldToLocal(reach);
        reach.sub(arm.position);
        arm.scale.y=reach.length()/.634;
        arm.quaternion.setFromUnitVectors(down,reach.normalize());
        hand.visible=true;
        hand.scale.setScalar(1);
      }else if(frame?.object){
        const pos=frame.object;
        if(frame.item==='ball'){
          const near=Math.max(0,s*pos.x/.265);
          const height=frame.still ? 1.06 : .965+near*(pos.y-1.15)+.105*Math.max(0,(pos.y-1.15)/.395);
          reach.set(s*(frame.still ? .18 : .27+.04*(1-near)),height,.62+.04*near);
        }else{
          reach.set(s*(frame.item==='book' ? .249 : .194),pos.y-.052,pos.z+.08);
        }
        reach.sub(arm.position);
        arm.scale.y=reach.length()/.652;
        arm.quaternion.setFromUnitVectors(down,reach.normalize());
        hand.visible=true;hand.scale.setScalar(1);
      }else if(g){
        reach.set(s*.312,prop.position.y-.092,prop.position.z-.13).sub(arm.position);
        arm.scale.y=1+hold*(reach.length()/.536-1);
        target.setFromUnitVectors(down,reach.normalize());
        arm.quaternion.slerp(target,hold);
        hand.scale.setScalar(Math.max(.001,1-hold));hand.visible=hold<.97;
      }
      if(!g&&!frame?.object&&!frame?.desk)arm.scale.y=1;
      leg.rotation.x=-p['leg'+side];leg.position.y=.677+p['step'+side];
    }

    for(const [j,m] of effects.entries()){
      const love=action==='pat';
      m.visible=love||(!g&&action==='perform'&&j%2===0);
      if(!m.visible)continue;
      const u=(t*.89+j*.27)%1,sign=(j<=1?-1:1);
      m.position.set(sign*(1.02+.14*Math.sin(u*Math.PI)),2.13+u*1.12,.67);
      m.scale.set(j%2?1:.45,1,1).multiplyScalar(Math.sin(u*Math.PI));
      m.rotation.z=sign*.31*Math.sin(u*5);
    }
    return p;
  }
  return {root,head,body,update};
}