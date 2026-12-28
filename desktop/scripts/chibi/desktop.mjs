import * as T from 'three';
import {figure} from './figure.mjs';
import {wardrobe} from './wear.mjs';
import {heldProps} from './props.mjs';

// A single transparent WebGL surface feeds the app's existing 2D canvases.
// The visible pixels remain available for native click-through and postcards.
let engine,releaseTimer;
const rigs=new Set();
function makeEngine(){
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
  if(!context)throw Error('WebGL 2 unavailable');
  const renderer=new T.WebGLRenderer({canvas,context,alpha:true,antialias:true});
  renderer.setSize(384,384,false);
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
function clean(){
  if([...rigs].some(r=>r.busy))return;
  const resources=new Set();
  for(const rig of rigs)rig.scene.traverse(o=>{
    if(o.geometry)resources.add(o.geometry);
    if(o.material){
      resources.add(o.material);
      if(o.material.map)resources.add(o.material.map);
    }
  });
  for(const r of resources)r.dispose();
  rigs.clear();
  engine?.dispose();
  engine?.forceContextLoss();
  engine=undefined;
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
  const key=new T.DirectionalLight(0xfff3e3,1.87);key.position.set(-4,7,4);
  const rim=new T.DirectionalLight(0xfff4ff,2.12);rim.position.set(4,5,-4);
  scene.add(key,rim,new T.HemisphereLight(0xfffaff,0xffd6bd,1.97));
  const model=figure(scene,male?'maestro':'scientist');
  const wear=wardrobe(model.head,model.body,!male);
  const props=heldProps(model.body);
  return {male,scene,model,wear,props};
}
function select(male,f){
  if(f.held)return ['carry'];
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
  clearTimeout(releaseTimer);
  const rig=[...rigs].find(r=>!r.busy&&r.male===male)||studio(male);
  rigs.add(rig);
  rig.busy=true;rig.wake=wake;
  const {scene,model,wear,props}=rig;
  const camera=new T.OrthographicCamera(-1.88,1.88,1.88,-1.88,.1,25);
  camera.position.set(0,2.51,10);camera.lookAt(0,1.67,0);
  const grip=new T.Vector3();
  let last=-1,turn=0;
  return {
    paint(ctx,f){
      if(engine.getContext().isContextLost())return false;
      const [action,item]=select(male,f);
      const snap=f.still||last<0||f.time-last>.6;
      const dt=snap?1:Math.min(.12,Math.max(0,f.time-last));
      last=f.time;
      const clock=f.still?1.2:f.time;
      const t=f.still?1.47:f.activity?f.age:clock;
      const seat=f.gait==='perch'&&!f.held;
      const target=action==='walk' ? f.direction*.96 : seat ? .26 : 0;
      turn+=(target-turn)*(snap?1:1-Math.exp(-dt*11));
      model.root.rotation.y=turn+(f.angle??0)*Math.PI/180;
      model.root.position.y=seat ? .027 : f.held ? .095 : 0;
      const headgear=!!f.outfit?.head;
      model.root.scale.setScalar(headgear ? .936 : 1);
      wear(f.outfit);
      const object=props(item,t,f.still);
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
      engine.render(scene,camera);
      if(engine.getContext().isContextLost())return false;
      ctx.clearRect(0,0,500,500);
      ctx.drawImage(engine.domElement,0,0,500,500);
      return true;
    },
    release(){
      rig.busy=false;rig.wake=undefined;
      clearTimeout(releaseTimer);
      releaseTimer=setTimeout(clean,12000);
    },
  };
}
