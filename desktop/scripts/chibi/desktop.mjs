import * as T from 'three';
import {batchFigure,lightStage} from './forms.mjs';
import {figure} from './figure.mjs';
import {wardrobe} from './wear.mjs';
import {heldProps} from './props.mjs';
import {enableStudioShadows,portraitPass,shadeFigure} from './studioLight.mjs';

// A single transparent WebGL surface feeds the app's existing 2D canvases.
// The visible pixels remain available for native click-through and postcards.
let engine,pass,releaseTimer;
const rigs=new Set();
function makeEngine(){
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('webgl2',{alpha:true,antialias:false});
  if(!context)throw Error('WebGL 2 unavailable');
  const renderer=new T.WebGLRenderer({canvas,context,alpha:true});
  renderer.setSize(500,500,false);
  enableStudioShadows(renderer);
  pass=portraitPass(renderer);
  const wake=()=>{
    if(engine===renderer)for(const rig of rigs)rig.wake?.();
  };
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    wake();
  });
  canvas.addEventListener('webglcontextrestored',wake);
  return renderer;
}
function collectResources(rig,resources){
  rig.scene.traverse(o=>{
    if(o.isLight&&o.shadow)resources.add(o.shadow);
    if(o.geometry)resources.add(o.geometry);
    for(const material of Array.isArray(o.material)?o.material:[o.material]){
      if(!material)continue;
      resources.add(material);
      if(material.map)resources.add(material.map);
    }
  });
}
function scheduleClean(){
  clearTimeout(releaseTimer);
  let next=Infinity;
  for(const rig of rigs)if(!rig.busy)next=Math.min(next,rig.releasedAt+12000);
  if(next!==Infinity)releaseTimer=setTimeout(clean,Math.max(0,next-performance.now()));
}
function clean(){
  const now=performance.now(),discarded=[],retained=new Set(),resources=new Set();
  for(const rig of rigs){
    if(!rig.busy&&rig.releasedAt+12000<=now)discarded.push(rig);
    else collectResources(rig,retained);
  }
  for(const rig of discarded){
    collectResources(rig,resources);
    rigs.delete(rig);
  }
  for(const resource of resources)if(!retained.has(resource))resource.dispose();
  if(!rigs.size){
    pass?.dispose();pass=undefined;
    engine?.dispose();
    engine?.forceContextLoss();
    engine=undefined;
  }
  scheduleClean();
}
// Keep the original page alignment while letting the arms pass in front of
// the work surface. Camera-space units match the 500px transparent canvas.
const units=3.76/500;
function deskPlane(camera,image){
  const map=new T.Texture(image);
  map.colorSpace=T.SRGBColorSpace;
  map.needsUpdate=true;
  const plane=new T.Mesh(new T.PlaneGeometry(360*units,240*units),
    new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));
  plane.quaternion.copy(camera.quaternion);
  plane.position.set(0,(250-366)*units,.46).applyQuaternion(camera.quaternion);
  plane.position.y+=1.67;
  return plane;
}
function studio(male){
  const scene=new T.Scene();
  lightStage(scene);
  const model=figure(scene,male?'maestro':'scientist');
  batchFigure(model.root);
  const wear=wardrobe(model.head,model.body,!male);
  const props=heldProps(model.body);
  return {male,scene,model,wear,props};
}
function select(male,f){
  if(f.held)return ['carry'];
  if(f.show)return [male&&f.show==='music'?'perform':'idle'];
  if(f.gait==='walk'&&!f.still)return ['walk'];
  if(f.pose.asleep||f.activity==='nap')return ['sleep'];
  if(f.job)return ['idle',f.job];
  if(f.special)return ['idle'];
  switch(f.activity){
    case 'pat':return ['pat'];
    case 'wave':return ['wave'];
    case 'music':return [male?'perform':'wave'];
    case 'tea':case 'coffee':return male?['idle','cup']:['perform'];
    case 'cake':case 'berry':case 'ball':return ['idle',f.activity];
    case 'read':return ['idle','book'];
    default:return ['idle'];
  }
}
export function acquire(male,wake){
  if(!engine)engine=makeEngine();
  const rig=[...rigs].find(r=>!r.busy&&r.male===male)||studio(male);
  rigs.add(rig);
  rig.busy=true;rig.wake=wake;
  scheduleClean();
  let released=false;
  const {scene,model,wear,props}=rig;
  const camera=new T.OrthographicCamera(-1.88,1.88,1.88,-1.88,.1,25);
  camera.position.set(0,2.51,10);camera.lookAt(0,1.67,0);
  const grip=new T.Vector3();
  let last=-1,turn=0,height=0;
  return {
    paint(ctx,f){
      if(engine.getContext().isContextLost())return false;
      const [action,item]=select(male,f);
      const snap=f.still||last<0||f.time-last>.6;
      const dt=snap?1:Math.min(.12,Math.max(0,f.time-last));
      last=f.time;
      const clock=f.still?1.2:f.time;
      const t=f.still?1.47:f.show?f.showAge:(f.activity||f.special)?f.age:clock;
      const seat=f.gait==='perch'&&!f.held;
      const target=action==='walk' ? f.direction*.96 : seat ? .26 : 0;
      turn+=(target-turn)*(snap?1:1-Math.exp(-dt*11));
      model.root.rotation.y=turn+(f.angle??0)*Math.PI/180;
      if(f.show==='spin'&&!f.still&&!f.held) {
        const progress=Math.min(1,t/1.55);
        model.root.rotation.y+=(male?-1:1)*Math.PI*(1-Math.cos(progress*Math.PI));
      }
      const lift=seat ? .027 : f.held ? .095 : 0;
      height+=(lift-height)*(snap?1:1-Math.exp(-dt*(f.held?14:26)));
      model.root.position.y=height;
      const headgear=!!f.outfit?.head;
      model.root.scale.setScalar(headgear ? .936 : 1);
      wear(f.outfit);
      const object=props(item,t,f.still,f.pose.sip);
      if(f.desk){
        if(!rig.desk){
          rig.desk=deskPlane(camera,f.desk.image);
          scene.add(rig.desk);
        }
        const {pen}=f.desk;
        grip.set((pen.x+20-250)*units,(250-pen.y+13)*units,.664).applyQuaternion(camera.quaternion);
        grip.y+=1.67;
      }
      if(rig.desk)rig.desk.visible=!!f.desk;
      model.update(action,t,clock,dt,f.pose.x,f.pose.y,{...f,item,object,seat,snap,grip});
      shadeFigure(model.root);
      pass.render(scene,camera);
      if(engine.getContext().isContextLost())return false;
      ctx.clearRect(0,0,500,500);
      ctx.drawImage(engine.domElement,0,0,500,500);
      return true;
    },
    release(){
      if(released)return;
      released=true;
      rig.busy=false;rig.wake=undefined;rig.releasedAt=performance.now();
      scheduleClean();
    },
  };
}
