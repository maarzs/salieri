import * as T from 'three';
import {group,ball,drum,line,lock,mesh} from './forms.mjs';
import {face} from './face.mjs';
import {hair} from './hair.mjs';
import {pose} from './motion.mjs';

const coat='#e4ccb1',coal='#302c38',red='#c32937',gold='#edb044',skin='#ffe1cb';

// Alternating radii give the fabric real folds, including on the back of the figure.
function foldedBand(parent,color,y,top,bottom,height,folds,depth){
  const geometry=new T.CylinderGeometry(top,bottom,height,folds*2);
  const points=geometry.attributes.position;
  for(let i=0;i<points.count;i++){
    const angle=Math.atan2(points.getX(i),points.getZ(i));
    if(Math.cos(angle*folds)<0)points.setXYZ(i,points.getX(i)*depth,points.getY(i),points.getZ(i)*depth);
  }
  geometry.computeVertexNormals();
  return mesh(parent,geometry,color,0,y,0);
}

function starPin(body){
  const gem=new T.ConeGeometry(1,1,8);
  const points=gem.attributes.position;
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),z=points.getZ(i);
    if(Math.abs(x*z)>.3)points.setXYZ(i,x*.396,points.getY(i),z*.396);
  }
  const star=mesh(body,gem.toNonIndexed(),gold,.222,1.214,.386,.043);
  star.geometry.computeVertexNormals();
  star.rotation.x=Math.PI/2;
  star.scale.set(.098,.073,.123);
}

export function figure(stage,kind){
  const g=kind==='scientist',cloth=g?coat:coal;
  const root=group(stage),body=group(root),head=group(body,0,2.265,0);
  body.scale.y=.868;
  head.scale.set(1.084,1.09/.868,1.07);
  head.position.y=2.425;
  const draw=face(head,g),{loose,tuft}=hair(head,g);
  const limbs=[];
  drum(body,cloth,0,1.096,0,.316,.413,.798,.776);
  if(g)foldedBand(body,'#4e393e',.616,.365,.482,.254,20,.91).scale.z=.92;
  else drum(body,coal,0,.669,0,.416,.424,.185,.781);
  if(g){
    drum(body,'#fff4de',0,1.122,.062,.285,.314,.722,.91);
    drum(body,'#f1d9b9',0,.763,.078,.312,.32,.066,.92,0);
    for(const s of [-1,1]){
      lock(body,coat,[[s*.226,1.48,.25,.089],[s*.235,1.12,.291,.109],[s*.27,.771,.308,.142],[s*.273,.672,.326,.14]],.37);
      ball(body,'#edd7bb',s*.292,.848,.356,.097,.111,.044,.025);
      line(body,'#af856a',.017,[[s*.2,.926,.375],[s*.29,.92,.394],[s*.377,.918,.356]]);
    }
    starPin(body);
  }else{
    for(let i=0;i<21;i++){
      const a=i*Math.PI*2/21;
      line(body,'#817478',.006,[[.426*Math.sin(a),.582,.336*Math.cos(a)],[.319*Math.sin(a),1.498,.249*Math.cos(a)]]);
    }
    lock(body,red,[[0,1.61,.31,.081],[0,1.415,.335,.11],[-.021,1.141,.359,.077],[-.016,1.049,.37,.004]],.53);
    ball(body,'#e13a39',0,1.428,.392,.104,.091,.08);
    lock(body,'#a82431',[[-.055,1.35,.393,.035],[.025,1.27,.395,.045],[-.015,1.16,.39,.008]],.35,0);
    line(body,gold,.012,[[-.213,1.071,.293],[-.102,.96,.356],[.067,.924,.364],[.241,.995,.299],[.247,.878,.302]]);
    ball(body,gold,.247,.801,.318,.091,.106,.036,0);
    ball(body,'#fff1c2',.247,.801,.35,.069,.081,.012,0);
    line(body,'#79412c',.009,[[.233,.854,.362],[.247,.801,.365],[.286,.818,.362]]);
    for(let j=0;j<2;j++)ball(body,gold,.032,.673+j*.141,.349,.028,.034,.023,0);
  }
  for(const s of [-1,1]){
    const at=(x,y,z)=>[s*x,y,z];
    if(g){
      line(body,'#446030',.047,[at(.178,1.484,.283),at(.091,1.332,.321),at(.002,1.199,.357)]);
      line(body,'#634237',.026,[at(.162,1.505,.303),at(.155,1.015,.34),at(.171,.67,.36)]);
    }else{
      lock(body,'#48414b',[[s*.26,1.48,.22,.055],[s*.193,1.295,.296,.096],[s*.012,1.014,.35,.008]],.36,.009);
      line(body,gold,.011,[at(.23,1.48,.253),at(.265,1.319,.305),at(.141,1.157,.359),at(.012,1.014,.366)]);
      lock(body,'#752433',[[.251*s,1.213,-.227,.113],[.387*s,.746,-.25,.18],[.415*s,.42,-.301,.131],[.571*s,.391,-.263,.002]],.55);
    }
    const arm=group(body,...at(.353,1.377,0));
    const r=g?.174:.14;
    ball(arm,cloth,0,-.216,0,r,.326,r);
    drum(arm,cloth,0,g?-.327:-.349,0,r*.947,r,g?.221:.26);
    if(g){
      foldedBand(arm,'#f0dabe',-.492,r*1.08,r*.94,.126,17,.945);
    }else{
      drum(arm,red,0,-.433,0,r*1.02,r*1.02,.024,1,0);
      drum(arm,'#fff1da',0,-.532,0,r*.9,r*.89,.07);
      drum(arm,'#292333',0,-.479,0,r*1.02,r*1.04,.07);
    }
    const hand=group(arm,0,-.634,0);
    const glove=g?skin:'#382730';
    ball(hand,glove,0,0,0,.118,.13,.123,.035);
    ball(hand,glove,-.078*s,.007,.082,.057,.078,.055);
    const fingers=group(hand,0,-.068,0);
    if(s>0)for(let j=-1;j<=1;j++){
      const digit=ball(fingers,glove,j*.068,-.052,.014,.041,j?.077:.093,.058,0);
      digit.rotation.z=j*.24;
    }
    const leg=group(body,...at(.193,.677,0));
    drum(leg,coal,0,-.259,0,g?.144:.177,g?.114:.138,.516);
    const shoe=group(leg,0,-.555,.043);shoe.rotation.y=s*.12;
    ball(shoe,g?'#533024':'#493027',0,0,.042,.151,.126,.22,.049);
    ball(shoe,'#321f22',0,-.065,.045,.153,.059,.228);
    line(shoe,g?'#91604a':'#765044',.016,[[-.103,.058,.158],[0,.076,.196],[.103,.058,.158]]);
    limbs.push({arm,leg,hand,fingers,s});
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
    // Keep the cuffs beside the coat in the resting pose, leaving the hands visible.
    if(action==='idle'&&!frame?.desk&&!frame?.object){
      p.armL+=g?.21:.16;
      p.armR+=g?.16:.12;
      // Her quizzical tilt and his lifted chin also read at portrait size.
      p.tilt+=g?.045:-.029;
      p.nod+=g?.012:-.034;
      if(frame?.pose.listening){
        p.turn+=g?.032:-.042;
        p.liftL+=.22;
      }
    }
    const a=frame?.snap ? 1 : 1-Math.exp(-dt*13);
    if(action==='carry'){p.smile=-.5;p.blush=.65;p.armL=p.armR=1.14;p.liftL=p.liftR=.92;p.legL=Math.sin(t*10)*.4;p.legR=-p.legL;}
    if(action==='perform'&&!g)p.liftR=.28+.17*Math.sin(t*7.3);
    waving=T.MathUtils.lerp(waving,+(action==='wave'),a);
    if(action==='wave'){
      p.liftR=.49;
      p.armR=2.29+.27*Math.sin(t*6.3);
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
      else if(q.happy)p.smile=Math.max(p.smile,.87);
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
    for(const {arm,leg,s,hand,fingers} of limbs){
      const side=s<0?'L':'R';
      const hold=g?weight:0;
      if(s>0){
        fingers.visible=waving>.05;
        fingers.scale.y=waving;
        hand.rotation.z=waving*.64;
      }
      arm.position.z=s>0?waving*.277:0;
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
