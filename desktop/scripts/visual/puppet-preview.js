// Standalone offline proof of the same two rigs the app mounts.
import female from '../../src/assets/mascots/female/portrait.png';
import male from '../../src/assets/mascots/male/portrait.png';
import { makeRig } from '../../src/components/mascotRig';
import { armPose,legPose,perform,gaitAt,envelope } from '../../src/components/puppet';
import { drawBody,puppetImages } from '../../src/components/puppetArt';
import { motion } from '../../src/components/rigMotion';
import { drawActivity } from '../../src/components/petActivity';
import { careImage,paintItem } from '../../src/components/careArt';

const $=id=>document.getElementById(id);
const portraits=[female,male].map(src=>Object.assign(new Image(),{src}));
const [arms,clothes,hair,heads]=puppetImages(false);
const canvas=$('character'), ctx=canvas.getContext('2d');
const sheet=$('parts').getContext('2d');
let boy=false, draw, last=0, time=1.1, playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
const input={status:'idle',mood:'neutral',x:0,y:0,near:false,drag:0,pokes:0,pokeAt:-100,still:true};

function select(){
  boy=$('model').value==='male';
  const portrait=portraits[Number(boy)];
  draw=makeRig(ctx,portrait,boy,drawBody);
  const stamp=document.createElement('canvas');
  stamp.width=stamp.height=500;
  const head=makeRig(stamp.getContext('2d'),portrait,boy,(_ctx,_boy,_pose,_move,_img,paint)=>paint());
  head(motion(boy,()=>.4)(0,input));
  sheet.clearRect(0,0,600,500);
  sheet.drawImage(stamp,93,0,310,263,12,4,248,210);
  if (!boy) {
    sheet.drawImage(hair,34,6,947,1244,283,7,155,207);
    sheet.drawImage(hair,987,214,222,695,482,29,54,168);
  } else {
    sheet.drawImage(portrait,284,532,132,117,310,50,112,100);
    sheet.drawImage(portrait,661,1105,125,113,451,55,113,102);
  }
  sheet.drawImage(clothes,130,boy?437:0,1520,435,6,216,588,151);
  sheet.drawImage(arms,0,boy?453:0,1774,433,21,369,552,123);
  frame();
}

function chain(points){
  ctx.beginPath();
  points.forEach(p=>ctx.lineTo(p.x,p.y));
  ctx.lineJoin='round';
  ctx.strokeStyle='#103941';ctx.lineWidth=6;ctx.stroke();
  ctx.strokeStyle='#8dfbe1';ctx.lineWidth=2.6;ctx.stroke();
  for(const p of points){
    ctx.beginPath();ctx.arc(p.x,p.y,5,0,Math.PI*2);
    ctx.fillStyle='#ffda77';ctx.fill();ctx.strokeStyle='#103941';ctx.lineWidth=2;ctx.stroke();
  }
}

function frame(){
  const activity=$('action').value;
  const walking=activity==='walk', seated=activity==='perch';
  const {stride,passing}=walking || seated ? gaitAt(time,seated) : {stride:0,passing:0};
  const gesture={activity,time,still:false};
  // Reconstruct the spring state from the start so scrubbing backward and
  // playing forward always yield the same frame.
  const sample=motion(boy,()=>.4);
  const live={...input,still:false};
  for(let i=0;i<time*30;i++) sample(i/30,live);
  const base=sample(time,live);
  const phase=time*Math.PI/2;
  base.rise=1.9*Math.sin(phase);
  if (activity==='stretch') {
    base.reach=envelope(gesture,1.55,1.75);
    base.closed=Math.max(base.closed,base.reach);
    base.nod-=4*base.reach;
    base.rise+=5*base.reach;
  }
  base.happy=activity==='wave';
  const pose=perform(base,gesture,stride,passing,seated);
  const hand=draw(pose,undefined,0,{stride,passing,gesture,seated});
  drawActivity(ctx,boy,activity,time,false,paintItem,hand);
  if ($('bones').checked) {
    ctx.save();
    ctx.translate(0,seated?-7:0);
    for(const side of [-1,1]){
      const {shoulder,elbow,wrist}=armPose(boy,side,pose.reach,stride,gesture);
      const {hip,knee,ankle}=legPose(boy,side,stride,seated,passing);
      ctx.save();
      ctx.translate(250-5*passing,355-pose.rise*.56);
      ctx.rotate(pose.angle*.095);
      ctx.translate(-250,-355);
      chain([shoulder,elbow,wrist]);
      ctx.restore();
      chain([hip,knee,ankle]);
    }
    ctx.restore();
  }
  $('clock').textContent=time.toFixed(2)+' s';
  $('scrub').value=time;
  $('toggle').textContent=playing?'Pause':'Play';
}

function tick(now){
  if (playing && last) {
    time=(time+Math.min(70,now-last)/1000)%4;
    frame();
  }
  last=now;
  requestAnimationFrame(tick);
}

Promise.all([...portraits,arms,clothes,hair,heads,careImage].map(img=>img.decode())).then(()=>{
  $('model').onchange=select;
  $('action').onchange=()=>{time=1.12;frame()};
  $('bones').onchange=frame;
  $('toggle').onclick=()=>{playing=!playing;frame()};
  $('scrub').oninput=e=>{playing=false;time=Number(e.target.value);frame()};
  select();
  document.body.dataset.ready='yes';
  requestAnimationFrame(tick);
});
