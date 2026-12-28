import * as T from 'three';
export const vec=(x,y,z)=>new T.Vector3(x,y,z);
export function group(p,x=0,y=0,z=0){
  const g=new T.Group();p.add(g);g.position.set(x,y,z);return g;
}
const materials=new Map();
const shell=new T.MeshBasicMaterial({color:0x321e22,side:T.BackSide});
function paint(color){
  if(typeof color!=='string')return color;
  if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.76}));
  return materials.get(color);
}
export function mesh(p,geo,col,x=0,y=0,z=0,edge=0){
  const m=new T.Mesh(geo,paint(col));p.add(m);m.position.set(x,y,z);
  if(edge){
    const outline=new T.Mesh(geo,shell);outline.scale.setScalar(1+edge);m.add(outline);
  }
  return m;
}
const unit=new T.SphereGeometry(1,26,18);
export function ball(p,col,x,y,z,w,h,d,edge=.025){
  const m=mesh(p,unit,col,x,y,z,edge);m.scale.set(w,h,d);return m;
}
export function drum(p,col,x,y,z,r1,r2,height,depth=1,edge=.027){
  const m=mesh(p,new T.CylinderGeometry(r1,r2,height,28),col,x,y,z,edge);m.scale.z=depth;return m;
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