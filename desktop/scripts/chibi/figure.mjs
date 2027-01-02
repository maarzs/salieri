import * as T from 'three';
import {group} from './forms.mjs';
import {face} from './face.mjs';
import {hair} from './hair.mjs';
import {tailoring} from './tailoring.mjs';
import {armRig,lowerBody,coffeeCup,wand} from './limbs.mjs';
import {pose} from './motion.mjs';
import {gesture} from './gestures.mjs';
import {followThrough} from './follow.mjs';
import {showPose} from './show.mjs';
import {violinPlayer} from './bowing.mjs';
import {makeMusicBox} from './musicBox.mjs';

const lerp=T.MathUtils.lerp;
const clamp=x=>Math.min(1,Math.max(0,x));

// Both dolls share one body-space control system. The neutral poses, garment
// patterns, head sculpts, hairstyles and finger targets are character specific.
export function figure(stage,kind,faceScale=1){
  const scientist=kind==='scientist';
  const root=group(stage),body=group(root);
  const head=group(body,0,scientist?1.95:1.987,0);
  head.scale.x=scientist?1.034:1.083;
  const ink=face(head,scientist,faceScale);
  const {loose,tuft}=hair(head,scientist);
  tailoring(body,scientist);
  const sides=[-1,1].map(side=>({
    side,leg:lowerBody(body,scientist,side),arm:armRig(body,scientist,side)
  }));
  const signature=scientist?coffeeCup(body):wand(body);
  const follow=followThrough();
  let previous,player,box,fade=0,lookX=0,lookY=0;
  const crook=new T.Vector3(),target=new T.Vector3();
  function update(action,t,clock,dt,x=0,y=0,frame={}){
    const {pose:q={},still=false,desk,seat,object,held,special,item}=frame;
    const snap=frame.snap||still||!previous;
    const smooth=snap?1:1-Math.exp(-Math.min(.14,dt)*14);
    const show=held?undefined:frame.show;
    const performing=action==='perform';
    const standing=action==='idle'&&!desk&&!seat&&!object&&!item&&!held&&!show;
    const atEase=standing&&(!special||special==='proud'||special==='attend'||special==='puzzled');
    const drinking=scientist&&performing;
    const sip=drinking?(q.sip??Math.max(0,Math.sin(Math.min(1,(t%3.2)/1.152)*Math.PI))):0;
    const p=pose(kind,action,t,clock,sip);
    const spring=follow({action,clock,dt,tilt:frame.tilt??0,still,snap,desk:!!desk,seat:!!seat});
    if(frame.pose){
      p.blink=action==='sleep'?1:q.closed;
      p.tilt-=q.angle*.65+(frame.tilt||0)*.077;
      p.nod+=q.nod*.011;p.bounce-=q.rise*.005;
      p.hair-=q.lag*.51;
      p.blush=Math.max(p.blush,q.blush*.35);
      p.armL+=q.reach*.54;p.armR+=q.reach*.54;
    }
    if(action==='walk' && Number.isFinite(frame.stride)){
      const {stride,passing}=frame;
      p.legL=-stride*.48;p.legR=-p.legL;
      p.stepL=Math.max(0,-passing)*.137;p.stepR=Math.max(0,passing)*.137;
      p.liftL=stride*.4;p.liftR=-p.liftL;
      p.sway=stride*.031;p.lean=stride*.033;p.yaw=-passing*.061;
    }
    if(action==='carry'){
      const kick=still?0:Math.sin(t*8)*.225;
      p.legL=kick+spring.swing;p.legR=-kick+spring.swing;
      p.armL=1.27;p.armR=1.16;p.liftL=.52;p.liftR=.62;
      p.smile=-.42;
    }
    if(seat){p.legL=1.19;p.legR=1.16;p.stepL=p.stepR=.04;}
    if(atEase||performing){
      p.tilt+=scientist?.064:.074;
      p.turn+=scientist?-.014:-.04;
      if(!scientist)p.nod+=.046;
      else p.nod-=.088;
    }
    if(q.listening){p.tilt+=scientist?.127:-.086;p.turn+=.081;p.nod+=scientist?-.062:.09;}
    if(q.curious){p.tilt-=scientist?.095:.151;p.turn-=.085;}
    if(q.talking&&!show&&!still)p.nod+=(scientist?.04:-.055)*q.jaw;
    if(q.grumpy||q.hurt)p.smile=-.61;
    else if(q.happy)p.smile=scientist?.66:.79;
    if(item==='cup'||item==='berry')p.nod+=.083*(q.sip||0);
    if(item==='ball' && object && !still){
      x=object.x*2.4;y=.85-(object.y-1.1);p.nod+=.15*y;p.tilt+=.065*x;
    }
    const touch=gesture(p,kind,action,t,clock,frame);
    if(frame.expression){
      if(p.smile>0)p.smile=clamp(p.smile*frame.expression.smile);
      p.blush=clamp(p.blush*frame.expression.blush);
    }
    const playing=show==='violin'?(player??=violinPlayer(body,scientist)):
      show==='music_box'?(box??=makeMusicBox(body)):undefined;
    if(playing)playing.update(p,t,still);
    else if(show&&!still)showPose(p,kind,show,t,frame.level);
    if(player)player.root.visible=playing===player;
    if(box)box.root.visible=playing===box;
    if(still||desk)p.sway=p.yaw=p.lean=p.bounce=0;
    if(still)p.hair=0;
    if(!snap)for(const k of Object.keys(p))if(k!=='blink')p[k]=lerp(previous[k],p[k],smooth);
    previous=p;
    // The instrument timeline drives both wrists directly, avoiding the
    // frame of lag introduced by secondary motion on unconstrained joints.
    const attention=playing?.04:(action==='idle'||action==='wave')?1:.15;
    lookX=lerp(lookX,x*attention,smooth);lookY=lerp(lookY,y*attention,smooth);
    body.position.set(p.sway,(action==='walk'?-.52*(1-Math.cos(p.legL)):p.bounce)+spring.hop,0);
    body.rotation.set(0,p.yaw,(atEase?.28:1)*p.lean+spring.lean);
    body.scale.set(1+spring.squash*.4,1-spring.squash,1+spring.squash*.4);
    head.rotation.set(p.nod+lookY*.102,p.turn+lookX*.232,p.tilt,'YXZ');
    loose.rotation.z=p.hair*.73-p.tilt*.68+spring.hair;
    tuft.rotation.z=p.hair*1.87+spring.hair;
    ink(p,x*attention,y*attention,q,{clock,still,age:t,action,special});

    const withProp=(atEase||performing)&&!playing&&!desk&&!object&&!touch;
    fade=playing||desk||object?0:lerp(fade,+withProp,smooth);
    const accent=still?0:Math.sin(t*7.3);
    for(const {side:s,arm,leg} of sides){
      const left=s<0,k=left?'L':'R';
      leg.position.y=.666+p['step'+k];leg.rotation.x=-p['leg'+k];
      const {goal,bendAt}=arm;
      const angle=p['arm'+k],lift=p['lift'+k];
      const length=.713*Math.cos(lift);
      goal.set(s*(.353+length*Math.sin(angle)),1.289-length*Math.cos(angle),.058+.713*Math.sin(lift));
      bendAt.set(goal.x*.46+s*.234,goal.y*.45+.679,goal.z*.36);
      let open=false,palm=0,lock=false;
      if(playing){
        goal.copy(left?playing.left:playing.right);lock=true;
      }else if(desk){
        if(left)goal.set(-.57,1.107,.635);else goal.copy(frame.grip);
        body.worldToLocal(goal);lock=true;
      }else if(object){
        if(item==='ball'){
          const near=Math.max(0,s*object.x/.265);
          goal.set(s*(still?.18:.27+.04*(1-near)),still?1.06:.965+near*(object.y-1.15)+.105*Math.max(0,(object.y-1.15)/.395),.62+.04*near);
        }else goal.set(s*(item==='book'?.255:.204),object.y-.052,object.z+.079);
        lock=true;
      }else if(withProp && left){
        if(scientist){
          goal.set(-.345+.194*sip,.872+.665*sip,.493+.438*sip);
          bendAt.set(-.511-.047*sip,.817+.28*sip,.24+.28*sip);
        }else{
          const motion=performing?(p.armR-1.32)*.52:0;
          goal.set(-1.014+.07*motion,1.486+motion+.03*p.hair,.515+.059*accent*Number(performing));
          bendAt.set(-.737,1.189+.25*motion,.266);
          palm=.24;
        }
      }else if(withProp && !left){
        if(scientist){
          goal.set(.397,.542,.235);bendAt.set(.549,.841,.142);palm=-.51;
        }else{
          goal.set(.447,.895,.371);bendAt.set(.751,1.052,.107);palm=.43;
        }
      }else if(!left&&(action==='wave'||special==='welcome')){
        open=true;palm=-.28+.19*Math.sin(t*4.8);
        bendAt.x+=.16;bendAt.y-=.083;
        goal.x+=.09;goal.z+=.19;
      }
      if(lock){
        crook.set(s*.49,1.01,0);
        bendAt.copy(crook).lerp(goal,.38);
        bendAt.x+=s*.112;bendAt.y-=.074;
      }else if(touch?.side===s){
        target.set(touch.x,touch.y,touch.z);
        if(touch.head)target.applyQuaternion(head.quaternion).add(head.position);
        goal.lerp(target,touch.amount);
        bendAt.lerp(crook.set(s*.622,1.111,.296),touch.amount);
      }
      arm.solve(lock?1:smooth,!open,palm);
      arm.hand.scale.setScalar(scientist&&withProp&&!left?.67:1);
      if(left){
        signature.position.copy(arm.hand.position);
        if(scientist){
          signature.position.x+=.18;signature.position.y+=.011;signature.position.z+=.044;
          signature.rotation.x=.153-.43*sip;
        }else{
          signature.position.z+=.01;
          signature.rotation.z=.56+(performing?.39*accent:0);
        }
      }
    }
    signature.visible=fade>.04;signature.scale.setScalar(fade);
    return p;
  }
  return {root,head,body,update};
}
