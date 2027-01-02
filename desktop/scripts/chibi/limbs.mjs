import * as T from 'three';
import {group,mesh,ball,line} from './forms.mjs';
import {fabricMaterial} from './textile.mjs';

const tau=2*Math.PI;
const down=new T.Vector3(0,-1,0);
const white='#f0decb', black='#302b34', brass='#c9945a';

// Elliptical garment / boot profiles. The centre of each slice can shift
// independently so pointed shoes and angled trousers keep a continuous seam.
function shape(parent,col,rows,count=20){
  const vertices=[],triangles=[];
  for(let j=0;j<rows.length;j++){
    const [y,w,d,z=0,x=0]=rows[j];
    for(let i=0;i<count;i++){
      const a=i*tau/count;
      vertices.push(x+w*Math.sin(a),y,z+d*Math.cos(a));
      if(j){
        const u=(j-1)*count+i,v=(j-1)*count+(i+1)%count;
        triangles.push(u,v,v+count,u,v+count,u+count);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setIndex(triangles);geo.computeVertexNormals();return mesh(parent,geo,col);
}

export function lowerBody(body,scientist,s){
  const leg=group(body,s*(scientist?.151:.173),.666,0);
  const spread=s*(scientist?.014:.158);
  const trousers=scientist?'#3d3036':'#2a252d';
  const leather=new T.MeshStandardMaterial({color:scientist?'#573828':'#2d2426',roughness:.47});
  const ankle=scientist?.111:.146;
  shape(leg,trousers,[
    [-.577,ankle*.9,.118,.006,spread],[-.475,ankle,.131,0,spread],
    [-.433,ankle+.014,.14,0,spread],[-.406,ankle-.01,.131,0,spread*.88],
    [-.258,ankle,.151,.014,spread*.53],[-.101,.146,.161,0,spread*.22],
    [.12,.173,.16,0,0]
  ]);
  if(!scientist)for(let k=-2;k<=2;k++){
    const a=k*.54;
    line(leg,'#56434a',.0033,[[spread+Math.sin(a)*.15,-.462,.133*Math.cos(a)],
      [.55*spread+Math.sin(a)*.146,-.24,.014+.154*Math.cos(a)],
      [.1*spread+Math.sin(a)*.16,.012,.162*Math.cos(a)]]);
  }
  const shoe=group(leg,spread,-.666,.032);
  shoe.rotation.y=s*(scientist?.064:.28);
  shape(shoe,'#261d20',[[0,.001,.001],[.003,.148,.225,.041],[.035,.157,.243,.044],[.053,.15,.244,.044]]);
  shape(shoe,leather,[[.042,.155,.24,.04],[.076,.16,.246,.046],[.116,.15,.228,.037],
    [.159,.126,.168,.003],[.181,.109,.132,-.016],[.194,.012,.01,-.015]]);
  line(shoe,scientist?'#734732':'#463239',.009,[[-.102,.122,.17],[0,.161,.166],[.102,.122,.17]]);
  return leg;
}

// A single soft sleeve follows three joints. The rings are written in place,
// including their normals. No skinning textures or per-frame geometry copies.
function sleeve(body,scientist){
  const n=32, rows=32;
  const geo=new T.BufferGeometry(),indices=[];
  const pos=new T.BufferAttribute(new Float32Array(n*(rows+1)*3),3).setUsage(T.DynamicDrawUsage);
  const nor=new T.BufferAttribute(new Float32Array(pos.array.length),3).setUsage(T.DynamicDrawUsage);
  const colors=[],radius=[],xs=[],zs=[],weave=[];
  const tint=new T.Color(scientist?white:black);
  for(let j=0;j<=rows;j++){
    const t=j/rows;
    const size=(scientist?.151:.129)*(1+.047*Math.sin(t*5*Math.PI)+.091*Math.sin(t*Math.PI));
    radius.push(size*Math.min(1,.045+Math.sqrt(t)*3.4));
    for(let i=0;i<n;i++){
      const a=tau*i/n,fold=Math.sin(a*3+t*5)*Math.sin(t*Math.PI);
      const pleat=t+.034*Math.sin(a*2+.2);
      const wrinkle=Math.exp(-((pleat-.63)**2)*280)+.86*Math.exp(-((pleat-.82)**2)*460);
      const light=.94+.076*fold-.19*wrinkle-.12*Math.exp(-((t-.54)**2)*230);
      weave.push(Math.cos(a)*size,t*.68,Math.sin(a)*size);
      colors.push(tint.r*light,tint.g*light,tint.b*light);
      const round=1+fold*.054-wrinkle*.092;
      xs.push(Math.cos(a)*round);zs.push(Math.sin(a)*round);
      const k=j*n+i,l=j*n+(i+1)%n;
      if(j<rows)indices.push(k,l,k+n,l,l+n,k+n);
    }
  }
  geo.setIndex(indices);geo.setAttribute('position',pos);geo.setAttribute('normal',nor);
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('weave',new T.Float32BufferAttribute(weave,3));
  // Dynamic surfaces stay out of the static joint batch.
  const skin=new T.Mesh(geo,fabricMaterial(true));
  body.add(skin);skin.frustumCulled=false;
  const center=new T.Vector3(),f=new T.Vector3(),cross=new T.Vector3(),up=new T.Vector3(),sample=new T.Vector3();
  return (start,control,end)=>{
    up.set(0,0,1);
    for(let j=0;j<=rows;j++){
      const t=j/rows,u=1-t;
      center.copy(start).multiplyScalar(u*u).addScaledVector(control,2*u*t).addScaledVector(end,t*t);
      f.subVectors(control,start).multiplyScalar(u).addScaledVector(end,t).addScaledVector(control,-t).normalize();
      if(Math.abs(up.dot(f))>.995)up.set(1,0,0);
      cross.crossVectors(up,f).normalize();up.crossVectors(f,cross).normalize();
      for(let i=0;i<n;i++){
        const k=j*n+i;
        sample.copy(cross).multiplyScalar(xs[k]).addScaledVector(up,zs[k]);
        pos.setXYZ(k,center.x+sample.x*radius[j],center.y+sample.y*radius[j],center.z+sample.z*radius[j]);
        // Keep the rolled sleeve highlights perpendicular to the local fold.
        const before=j===0?k:k-n,after=j===rows?k:k+n;
        const slope=(radius[Math.min(rows,j+1)]*Math.hypot(xs[after],zs[after])-
          radius[Math.max(0,j-1)]*Math.hypot(xs[before],zs[before]))*rows/1.36;
        sample.addScaledVector(f,-slope);
        sample.normalize();nor.setXYZ(k,sample.x,sample.y,sample.z);
      }
    }
    pos.needsUpdate=nor.needsUpdate=true;
  };
}

export function armRig(body,scientist,s){
  const wrist=group(body),hand=group(body);
  const bend=sleeve(body,scientist);
  const shade=scientist?'#f5c29e':'#362a31';
  const cloth=scientist?white:black;
  const r=scientist?.161:.137;
  shape(wrist,cloth,[[-.007,r*.76,r*.76],[-.021,r*.82,r*.82],[-.018,r*.93,r*.93],
    [.008,r,r],[.062,r*1.025,r*1.025],[.101,r*.99,r*.99],[.121,r*.91,r*.91],[.14,r*.8,r*.8]],28);
  shape(wrist,scientist?'#e2c8af':brass,[[.016,r*1.038,r*1.038],[.033,r*1.04,r*1.04]],32);
  shape(wrist,scientist?'#af8066':'#211c22',[[-.01,r*.76,r*.76],[.032,r*.65,r*.65],[.038,.001,.001]]);
  ball(hand,shade,0,0,0,.105,.115,.09,0);
  const fingers=[];
  for(let i=0;i<4;i++){
    // The rigid mesh batch can merge static parts of a finger, but the
    // knuckle itself must remain an articulated joint for waving.
    const part=group(hand);
    ball(part,shade,0,0,0,.077-i*.005,.037,.046,0);
    ball(part,shade,s*.039,-.004,-.021,.046,.036,.044,0);
    part.rotation.z=-s*(.12+i*.046);
    fingers.push(part);
  }
  ball(hand,shade,-s*.073,.042,.031,.057,.077,.06,0).rotation.z=-s*.57;
  const anchor=new T.Vector3(s*.294,1.347,-.015),w=new T.Vector3(),axis=new T.Vector3();
  const ctrl=new T.Vector3(),current=new T.Vector3(),goal=new T.Vector3(),bendAt=new T.Vector3();
  const at=new T.Vector3(),guide=new T.Vector3();
  return {hand,goal,bendAt,solve(smooth,held,palm){
    current.lerp(goal,smooth);ctrl.lerp(bendAt,smooth);
    axis.subVectors(current,ctrl).normalize();
    w.copy(current).addScaledVector(axis,-.099);
    wrist.position.copy(w);wrist.quaternion.setFromUnitVectors(down,axis);
    at.copy(w).addScaledVector(axis,-.062);
    guide.copy(ctrl).multiplyScalar(2).addScaledVector(anchor,-.5).addScaledVector(at,-.5);
    bend(anchor,guide,at);
    hand.position.copy(current);
    hand.rotation.set(0,s*(held?.14:-.32),palm);
    // Open the palm for a wave and curl it around props otherwise.
    for(let i=0;i<4;i++){
      const digit=fingers[i];
      digit.position.set(held?0:(i-1.5)*.05,held?(1.48-i)*.046:.117-.011*Math.abs(i-1),held?.068:.012);
      digit.rotation.z=held?-s*(.12+i*.046):1.57-(i-1.5)*.16;
    }
  }};
}

export function coffeeCup(body){
  const cup=group(body);
  const china=new T.MeshStandardMaterial({color:'#fff0d7',roughness:.24});
  // A rolled lip, a recessed liquid surface, and a delicate handle.
  shape(cup,china,[[-.136,.001,.001],[-.135,.088,.088],[-.118,.099,.099],[-.086,.126,.126],
    [-.022,.143,.143],[.108,.145,.145],[.117,.142,.142],[.116,.129,.129],[.081,.128,.128]],32);
  const coffee=new T.MeshStandardMaterial({color:'#703610',roughness:.25});
  shape(cup,coffee,[[.095,.129,.129],[.093,.121,.121],[.093,.001,.001]],32);
  line(cup,china,.021,[[-.128,.068,0],[-.203,.069,.008],[-.209,-.012,0],[-.129,-.054,0]]);
  const crema=new T.TorusGeometry(.113,.009,6,32);
  mesh(cup,crema,'#d19a61',0,.092,0).rotation.x=Math.PI/2;
  const swirl=Array.from({length:16},(_,i)=>{
    const a=i*.36,r=.081-i*.003;
    return [Math.cos(a)*r,.094,Math.sin(a)*r];
  });
  line(cup,'#cb9055',.004,swirl);
  return cup;
}
export function wand(body){
  const baton=group(body);
  shape(baton,'#e9b75e',[[-.177,.016,.016],[-.142,.029,.029],[.107,.025,.025],[.126,.02,.02]]);
  shape(baton,'#fff3dc',[[.121,.021,.021],[.728,.011,.011],[.735,.002,.002]]);
  return baton;
}
