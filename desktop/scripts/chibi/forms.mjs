import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
export const vec=(x,y,z)=>new T.Vector3(x,y,z);
export function group(p,x=0,y=0,z=0){
  const g=new T.Group();p.add(g);g.position.set(x,y,z);return g;
}
const materials=new Map();
const rigid=new WeakSet();
const shell=new T.MeshBasicMaterial({color:0x321e22,side:T.BackSide});
function paint(color){
  if(typeof color!=='string')return color;
  if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.76}));
  return materials.get(color);
}
export function mesh(p,geo,col,x=0,y=0,z=0,edge=0){
  const m=new T.Mesh(geo,paint(col));p.add(m);m.position.set(x,y,z);
  if(typeof col==='string'||col.vertexColors)rigid.add(m);
  if(edge){
    const outline=new T.Mesh(geo,shell);outline.scale.setScalar(1+edge);m.add(outline);
  }
  return m;
}
const unit=new T.SphereGeometry(1,32,22);
const detail=new T.SphereGeometry(1,14,10);
export function ball(p,col,x,y,z,w,h,d,edge=.025){
  const m=mesh(p,Math.max(w,h,d)<.24?detail:unit,col,x,y,z,edge);m.scale.set(w,h,d);return m;
}
export function drum(p,col,x,y,z,r1,r2,height,depth=1,edge=.027){
  const m=mesh(p,new T.CylinderGeometry(r1,r2,height,Math.max(r1,r2)<.23?16:28),col,x,y,z,edge);m.scale.z=depth;return m;
}
export function line(p,col,r,points){
  const c=new T.CatmullRomCurve3(points.map(a=>vec(...a)));
  return mesh(p,new T.TubeGeometry(c,Math.max(8,points.length*4),r,8,false),col);
}
// A tapered elliptical sweep with a moving frame. The fourth coordinate is radius.
export function lock(p,col,pts,depth=.58,edge=.012){
  const curve=new T.CatmullRomCurve3(pts.map(a=>vec(...a)),false,'catmullrom',.5);
  const radii=new T.CatmullRomCurve3(pts.map((a,i)=>vec(i,a[3],0)),false,'catmullrom',.5);
  const n=pts.length*4, sides=12, pos=[],idx=[];
  let back=vec(0,0,1);
  for(let i=0;i<=n;i++){
    const t=i/n,v=curve.getPoint(t),f=curve.getTangent(t);
    const across=back.clone().cross(f).normalize();
    back=f.clone().cross(across).normalize();
    const r=Math.max(.001,radii.getPoint(t).y);
    for(let j=0;j<sides;j++){
      const a=j*Math.PI*2/sides;
      const q=v.clone().addScaledVector(across,Math.cos(a)*r).addScaledVector(back,Math.sin(a)*r*depth);
      pos.push(...q.toArray());
      if(i<n){
        const l=i*sides+j,h=i*sides+(j+1)%sides;
        idx.push(l,h,l+sides,h,h+sides,l+sides);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
  const m=mesh(p,g,col);
  if(edge){
    const hull=g.clone(),v=hull.attributes.position,u=g.attributes.normal;
    for(let i=0;i<v.count;i++)v.setXYZ(i,v.getX(i)+edge*u.getX(i),v.getY(i)+edge*u.getY(i),v.getZ(i)+edge*u.getZ(i));
    m.add(new T.Mesh(hull,shell));
  }
  return m;
}
export function bloom(p,r,color,opacity){
  const c=document.createElement('canvas');c.width=c.height=128;
  const ctx=c.getContext('2d'),gradient=ctx.createRadialGradient(64,64,0,64,64,64);
  gradient.addColorStop(0,'white');gradient.addColorStop(1,'transparent');ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  const map=new T.CanvasTexture(c);
  const m=mesh(p,new T.PlaneGeometry(r,r),new T.MeshBasicMaterial({map,color,opacity,transparent:true,depthWrite:false}));
  m.rotation.x=-Math.PI/2;return m;
}
// Bake only solid pieces that share a joint. Keep the facial texture, moving
// effects, and groups like fingers/props out of the merge. The shared sphere
// primitives must stay immutable for the next character and their accessories.
const fabric=new T.MeshStandardMaterial({vertexColors:true,roughness:.7});
export function batchFigure(joint){
  const batches=new Map();
  function add(material,geometry){
    if(!batches.has(material))batches.set(material,[]);
    batches.get(material).push(geometry);
  }
  for(const part of [...joint.children]){
    if(part.isGroup){batchFigure(part);continue;}
    if(!rigid.has(part)||!part.geometry.index||part.children.some(c=>c.material!==shell))continue;
    part.updateMatrix();
    const geo=part.geometry.clone().applyMatrix4(part.matrix);
    geo.deleteAttribute('uv');
    if(part.material.vertexColors){
      add(part.material,geo);
    }else{
      const data=new Float32Array(geo.attributes.position.count*3);
      for(let i=0;i<data.length;i+=3)part.material.color.toArray(data,i);
      geo.setAttribute('color',new T.BufferAttribute(data,3));
      add(fabric,geo);
    }
    for(const edge of part.children){
      edge.updateMatrix();
      const hull=edge.geometry.clone().applyMatrix4(part.matrix.clone().multiply(edge.matrix));
      hull.deleteAttribute('uv');
      hull.deleteAttribute('normal'); // Unlit ink shells only need positions.
      add(shell,hull);
    }
    joint.remove(part);
  }
  for(const [material,geometries] of batches){
    const combined=geometries.length===1?geometries[0]:mergeGeometries(geometries);
    joint.add(new T.Mesh(combined,material));
  }
}

// Work in the doll's standing frame. Key and window direction stay constant
// through head turns, walking and sitting. Only the key needs a depth pass.
export function lightStage(scene){
  const key=new T.DirectionalLight(0xffeedc,2.08);
  key.target.position.set(0,1.7,0);
  key.position.set(-3.5,6,5.9);
  key.castShadow=true;
  const {shadow}=key;
  shadow.mapSize.set(1024,1024);
  // Allow for the projected height of the tilted head and an extended baton.
  Object.assign(shadow.camera,{left:-2.2,right:2.2,bottom:-2.5,top:2.5,near:4,far:12});
  shadow.camera.updateProjectionMatrix();
  shadow.bias=-.00045;
  shadow.normalBias=.013;
  shadow.radius=4;
  shadow.intensity=.73;

  // Warm backlight defines curls against both pale and dark surfaces.
  // Cool sky and reflected desk light keep the coat and eye sockets readable.
  const rim=new T.DirectionalLight(0xffdda1,4.25);
  rim.position.set(-4.1,3.2,-4.8);
  const bounce=new T.DirectionalLight(0xffe2ce,.57);
  bounce.position.set(4,-2,4);
  scene.add(key,key.target,rim,bounce,new T.HemisphereLight(0xeaf1ff,0xffd2b8,1.44));
}
