import * as T from 'three';
import {figure} from './figure.mjs';
import {bloom,group} from './forms.mjs';

const $=s=>document.querySelector(s);
function start(){
  const host=$('#stage'),scene=new T.Scene();
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));host.append(renderer.domElement);
  const camera=new T.OrthographicCamera(-4,4,2,-2,.01,45);
  const key=new T.DirectionalLight(0xfff3e3,1.87);key.position.set(-4,7,4);
  const rim=new T.DirectionalLight(0xfff4ff,2.12);rim.position.set(4,5,-4);
  scene.add(key,rim,new T.HemisphereLight(0xfffaff,0xffd6bd,1.97));
  const models=['scientist','maestro'].map(kind=>{
    const holder=group(scene),rig=figure(holder,kind),shadow=bloom(holder,2.6,0x672c19,.32);
    shadow.scale.y=.54;
    const contact=bloom(holder,1.47,0x512719,.48);contact.scale.y=.61;
    return {holder,kind,...rig,shadow,contact,raised:0,px:0,py:0,pat:0};
  });
  const cast=$('#cast'),spin=$('#spin'),pause=$('#pause');
  let action='perform',clock=1.38,elapsed=1.38,angle=0,pitch=.115,zoom=1,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  let reset=false,pointer=null,spinning=false,gx=0,gy=0,lookX=0,lookY=0,dirty=true;
  function resize(){
    const w=host.clientWidth,h=host.clientHeight,both=cast.value==='both';
    renderer.setSize(w,h,false);
    const half=Math.max(2.045,(both?3.18:1.77)*h/w)/zoom;
    camera.top=half;camera.bottom=-half;camera.left=-half*w/h;camera.right=-camera.left;
    camera.updateProjectionMatrix();
    models.forEach((m,i)=>{
      m.holder.visible=both||m.kind===cast.value;
      m.holder.position.x=both?(i===0?-1.39:1.39):0;
    });
    dirty=true;
  }
  const updateCast=()=>{
    const perform=$('[data-id=perform]');
    if(perform)perform.textContent=cast.value==='both'?'Coffee & baton':cast.value==='scientist'?'Coffee':'Conduct';
    resize();
  };
  new ResizeObserver(resize).observe(host);cast.onchange=updateCast;resize();
  function run(on){playing=on;pause.textContent=on?'Pause':'Play';dirty=true;}
  run(playing);pause.onclick=()=>run(!playing);
  const rotate=b=>{spinning=b;if(b)reset=false;spin.setAttribute('aria-pressed',b);if(b)run(true);};
  spin.onclick=()=>rotate(!spinning);
  $('#home').onclick=()=>{reset=playing;if(!reset){angle=0;pitch=.115;}zoom=1;rotate(false);resize();};
  const labels={idle:'Idle',perform:'Coffee & baton',walk:'Walk',wave:'Wave',pat:'Head pats',carry:'Lift',sleep:'Doze'};
  function select(id){
    action=id;elapsed=0;
    for(const b of document.querySelectorAll('nav button'))b.setAttribute('aria-pressed',b.dataset.id===id);
    for(const m of models)m.pat=0;

  }
  for(const [id,label] of Object.entries(labels)){
    const b=document.createElement('button');b.textContent=label;b.dataset.id=id;b.setAttribute('aria-pressed',id===action);
    b.onclick=()=>{select(id);run(true);};$('nav').append(b);
  }
  const el=renderer.domElement;
  const ndc=e=>{const box=el.getBoundingClientRect();return new T.Vector2((e.clientX-box.left)/box.width*2-1,1-(e.clientY-box.top)/box.height*2);};
  const ray=new T.Raycaster();
  el.onpointerdown=e=>{
    if(pointer)return;
    el.setPointerCapture(e.pointerId);
    ray.setFromCamera(ndc(e),camera);
    const m=models.find(q=>q.holder.visible&&ray.intersectObject(q.root).some(hit=>{for(let o=hit.object;o;o=o.parent)if(!o.visible)return false;return true;}));
    reset=false;pointer={x:e.clientX,y:e.clientY,angle,pitch,m,drag:false,id:e.pointerId};
    rotate(false);
  };
  el.onpointermove=e=>{
    const v=ndc(e);gx=v.x;gy=-v.y;
    if(!pointer||pointer.id!==e.pointerId)return;
    const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
    if(Math.hypot(dx,dy)>4)pointer.drag=true;
    if(!pointer.drag)return;
    if(pointer.m){
      const scale=2*camera.top/host.clientHeight;
      pointer.m.px=T.MathUtils.clamp(dx*scale,-1.4,1.4);
      pointer.m.py=T.MathUtils.clamp(-dy*scale+.15,.075,.29);
      run(true);
    }else{
      angle=pointer.angle+dx*.011;pitch=T.MathUtils.clamp(pointer.pitch+dy*.006,-.36,.75);
    }
    dirty=true;
  };
  el.onpointerleave=()=>{gx=gy=0;};
  el.onpointerup=el.onlostpointercapture=el.onpointercancel=e=>{
    if(pointer?.id!==e.pointerId)return;
    if(pointer.m&&!pointer.drag&&e.type==='pointerup'){pointer.m.pat=clock+1.65;run(true);}
    pointer=null;
  };
  el.onwheel=e=>{e.preventDefault();zoom=T.MathUtils.clamp(zoom*Math.exp(-e.deltaY*.001),.66,1.65);resize();};
  let last=0;
  function render(now){
    if(document.hidden||(!dirty&&!playing)||(!dirty&&now-last<1000/48))return;
    const dt=playing?Math.min((now-last)*.001,.083):0;
    dirty=false;last=now;clock+=dt;elapsed+=dt;
    if(spinning)angle+=dt*.56;
    if(reset){
      const ease=Math.exp(-dt*6.8);
      angle=Math.atan2(Math.sin(angle),Math.cos(angle))*ease;
      pitch=.115+(pitch-.115)*ease;
      if(Math.abs(angle)+Math.abs(pitch-.115)<.001){angle=0;pitch=.115;reset=false;}
    }
    camera.position.set(0,1.67+10*Math.sin(pitch),10*Math.cos(pitch));camera.lookAt(0,1.67,0);
    const smooth=1-Math.exp(-dt*11);
    lookX+=(gx-lookX)*smooth;lookY+=(gy-lookY)*smooth;
    for(const m of models){
      if(!m.holder.visible)continue;
      const held=pointer?.drag&&pointer.m===m;
      const act=held?'carry':clock<m.pat?'pat':action;
      if(!held){m.px*=1-smooth;m.py*=1-smooth;}
      m.raised+=((act==='carry' && !held ? .24 : 0)-m.raised)*smooth;
      const y=m.raised+m.py;
      m.root.position.set(m.px,y,0);
      m.root.rotation.y=angle;
      m.shadow.position.x=m.contact.position.x=m.px;
      m.shadow.material.opacity=.32/(1+y);m.contact.material.opacity=.48*Math.max(0,1-y*4);
      const local=clock<m.pat?clock-m.pat+1.65:elapsed;
      m.update(act,local,clock,dt,lookX,lookY);
    }
    renderer.render(scene,camera);
  }
  renderer.setAnimationLoop(render);
}
try{start();}catch(error){$('#error').textContent='Unable to draw the stage. Open in a browser with WebGL 2 enabled.';console.error(error);}