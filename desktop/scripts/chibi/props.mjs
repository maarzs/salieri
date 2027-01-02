import * as T from 'three';
import {ball,drum,line,batchFigure} from './forms.mjs';

const kinds=['cup','parcel','picture','paper','packed','oops','clock','book','cake','berry','ball'];
const paperW='#f5e8cb',ink='#3a2a33',cream='#fff3d6',wood='#bd8a55',kraft='#c99b62',tape='#e9d7ac';

// Rounded slab: a shallow extruded rectangle centered on its own origin.
function slab(p,col,w,h,d,r=.02){
  const g=new T.Shape(),x=w/2-r,y=h/2-r;
  g.moveTo(-x,-h/2);g.lineTo(x,-h/2);g.quadraticCurveTo(w/2,-h/2,w/2,-y);
  g.lineTo(w/2,y);g.quadraticCurveTo(w/2,h/2,x,h/2);
  g.lineTo(-x,h/2);g.quadraticCurveTo(-w/2,h/2,-w/2,y);
  g.lineTo(-w/2,-y);g.quadraticCurveTo(-w/2,-h/2,-x,-h/2);
  const geo=new T.ExtrudeGeometry(g,{depth:d,bevelEnabled:true,bevelSize:.012,bevelThickness:.012,bevelSegments:2,curveSegments:5});
  geo.translate(0,0,-d/2);
  const m=new T.Mesh(geo,new T.MeshStandardMaterial({color:col,roughness:.78}));
  p.add(m);return m;
}

function make(kind){
  const g=new T.Group();
  switch(kind){
    case 'parcel':{
      const box=new T.Mesh(new T.BoxGeometry(.36,.31,.29),new T.MeshStandardMaterial({color:kraft,roughness:.86}));
      g.add(box);box.position.y=-.01;
      for(const z of [.147,-.147])line(g,tape,.021,[[-.1,.15,z],[.1,.15,z]]);
      for(const x of [-.183,.183])line(g,tape,.019,[[x,.11,0],[x,.03,.146]]);
      line(g,'#a8794a',.008,[[-.106,.15,.149],[.106,.15,.149]]);
      slab(g,cream,.13,.085,.006,.008).position.set(-.055,.015,.152);
      line(g,ink,.006,[[-.1,-.005,.157],[-.02,-.005,.157]]);
      line(g,ink,.006,[[-.1,-.028,.157],[-.04,-.028,.157]]);
      break;
    }
    case 'picture':{
      const frame=new T.Mesh(new T.BoxGeometry(.30,.37,.028),new T.MeshStandardMaterial({color:wood,roughness:.72}));
      g.add(frame);
      const art=slab(g,'#e8dcc0',.225,.295,.012,.01);art.position.z=.016;
      const sky=slab(g,'#8fc5d8',.18,.10,.008,.006);sky.position.set(0,.075,.024);
      const hill=slab(g,'#7ba86a',.18,.085,.008,.006);hill.position.set(0,-.055,.025);
      ball(g,'#f3c85a',.055,.115,.031,.032,.032,.008);
      ball(g,'#f6f0e0',-.03,-.06,.031,.022,.022,.008);
      line(g,'#5c4636',.007,[[.13,.09,.006],[.065,.045,.006]]);
      line(g,'#5c4636',.006,[[.13,-.03,.006],[.08,-.08,.006]]);
      break;
    }
    case 'paper':{
      const sheets=slab(g,paperW,.27,.36,.022,.014);sheets.position.set(0,-.005,0);
      const top=slab(g,'#fffaf0',.265,.355,.01,.012);top.position.set(.008,-.002,.017);top.rotation.z=-.035;
      for(let i=0;i<5;i++)line(g,'#a99b8c',.0065,[[-.09,.115-i*.052,.028],[.09-i*.012,.115-i*.052,.028]]);
      slab(g,'#d98572',.075,.075,.008,.008).position.set(.07,-.125,.025);
      line(g,'#c8b7a2',.004,[[.09,-.135,.03],[.09,-.155,.03]]);
      break;
    }
    case 'packed':{
      const wrap=new T.Mesh(new T.BoxGeometry(.33,.29,.25),new T.MeshStandardMaterial({color:'#d9cdb6',roughness:.88}));
      g.add(wrap);wrap.position.y=-.02;
      const fold=slab(g,'#efe4cc',.335,.07,.255,.008);fold.position.y=.125;
      line(g,'#b8484b',.018,[[0,.16,0],[0,-.16,0]]);
      line(g,'#b8484b',.018,[[0,.02,-.13],[0,.02,.13]]);
      ball(g,'#c9585a',0,.165,0,.075,.038,.075);
      const ear=slab(g,'#c9585a',.1,.05,.012,.008);ear.position.set(.032,.150,.068);ear.rotation.z=.5;

      const gift=slab(g,'#f0c8a2',.085,.06,.006,.008);gift.position.set(-.07,0,.128);
      break;
    }
    case 'oops':{
      const tear=new T.Shape();
      tear.moveTo(-.02,.18);tear.lineTo(.11,.06);tear.lineTo(.055,.02);tear.lineTo(.13,-.03);
      tear.lineTo(.06,-.08);tear.lineTo(.10,-.17);tear.lineTo(-.06,-.10);tear.lineTo(-.12,-.035);
      tear.lineTo(-.045,.0);tear.lineTo(-.11,.065);tear.lineTo(-.03,.11);tear.lineTo(-.02,.18);
      const shape=new T.ExtrudeGeometry(tear,{depth:.022,bevelEnabled:true,bevelSize:.008,bevelThickness:.008,bevelSegments:2});
      shape.translate(0,0,-.011);
      const m=new T.Mesh(shape,new T.MeshStandardMaterial({color:'#fbf3e0',roughness:.8,side:T.DoubleSide}));
      g.add(m);m.rotation.z=.12;
      ball(g,'#e6b64a',.0,-.005,.028,.028,.028,.01);
      line(g,'#c9bba6',.005,[[-.1,-.06,.022],[-.055,-.02,.022]]);
      line(g,'#c9bba6',.005,[[.085,.1,.022],[.045,.075,.022]]);
      line(g,'#c9bba6',.005,[[-.11,.08,.022],[-.06,.06,.022]]);
      slab(g,'#e7cfa0',.07,.07,.006,.006).position.set(-.085,-.115,.018);
      break;
    }
    case 'clock':{
      const rim=new T.Mesh(new T.CylinderGeometry(.155,.155,.05,34),new T.MeshStandardMaterial({color:'#b4544d',roughness:.62}));
      g.add(rim);rim.rotation.x=Math.PI/2;
      const dial=new T.Mesh(new T.CylinderGeometry(.128,.128,.062,32),new T.MeshStandardMaterial({color:cream,roughness:.7}));
      g.add(dial);dial.rotation.x=Math.PI/2;dial.position.z=.006;
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6;
        line(g,i%3?ink:'#a3403c',i%3?.005:.008,[[Math.sin(a)*.092,Math.cos(a)*.092,.036],[Math.sin(a)*.112,Math.cos(a)*.112,.036]]);
      }
      line(g,'#33262d',.007,[[0,0,.04],[0,.072,.04]]);
      line(g,'#33262d',.005,[[0,0,.042],[.055,-.012,.042]]);
      ball(g,'#b4544d',0,0,.043,.014,.014,.008);
      for(const [sx,sy] of [[-.09,.07],[.09,.07],[-.09,-.07],[.09,-.07]])ball(g,'#6d4a3a',sx,sy,.016,.012,.014,.035);
      break;
    }
    case 'book':{
      // Both inner page blocks point toward the reader on the negative Z side.
      for(const side of [-1,1]){
        const half=new T.Group();g.add(half);half.rotation.y=.33*side;
        slab(half,paperW,.208,.29,.045).position.set(side*.116,0,-.038);
        slab(half,'#347062',.229,.322,.018).position.x=side*.115;
        for(const y of [-.12,.12])slab(half,'#edb044',.136,.002,.004,.001).position.set(.11*side,y,.015);
      }
      drum(g,'#23493b',0,0,.017,.027,.027,.337);
      ball(g,'#edb044',.11,.012,.005,.038,.041,.013);
      break;
    }
    case 'cup':{
      drum(g,cream,0,0,0,.19,.16,.298);
      drum(g,'#854327',0,.15,0,.164,.164,.01,1,0);
      line(g,cream,.038,[[.166,.1,0],[.264,.081,0],[.27,-.055,0],[.159,-.09,0]]);
      break;
    }
    case 'cake':{
      const plate=new T.Mesh(new T.CylinderGeometry(.185,.16,.022,30),new T.MeshStandardMaterial({color:'#f4ead8',roughness:.4}));
      g.add(plate);plate.position.y=-.153;
      const base=new T.Mesh(new T.CylinderGeometry(.133,.14,.095,30),new T.MeshStandardMaterial({color:'#d9a35f',roughness:.82}));
      g.add(base);base.position.y=-.095;
      const cream=new T.Mesh(new T.CylinderGeometry(.137,.137,.05,30),new T.MeshStandardMaterial({color:'#fdeedb',roughness:.6}));
      g.add(cream);cream.position.y=-.03;
      for(let i=0;i<9;i++){
        const a=i*Math.PI*2/9;
        ball(g,'#fdeedb',Math.sin(a)*.135,-.03,Math.cos(a)*.135,.028,.032,.028,.012);
      }
      for(let i=0;i<5;i++){
        const a=i*Math.PI*2/5+.3;
        ball(g,'#d9525c',Math.sin(a)*.09,-.005,Math.cos(a)*.09,.023,.022,.023,.012);
      }
      const candle=new T.Mesh(new T.CylinderGeometry(.014,.016,.105,14),new T.MeshStandardMaterial({color:'#9ec7e6',roughness:.7}));
      g.add(candle);candle.position.set(0,.055,0);
      line(g,'#fff6e0',.005,[[0,.108,0],[0,.126,0]]);
      ball(g,'#ffcb52',0,.15,0,.026,.038,.026,.01);
      break;
    }
    case 'berry':{
      const body=new T.Mesh(new T.SphereGeometry(.115,24,18),new T.MeshStandardMaterial({color:'#c8353f',roughness:.5}));
      g.add(body);body.scale.set(1,.98,.98);
      for(let i=0;i<16;i++){
        const a=i*2.4, y=-.075+((i%5)/4)*.15, r=Math.sqrt(Math.max(.001,.0165-y*y*.92));
        ball(g,'#f0d9a0',Math.sin(a)*r,y,Math.cos(a)*r,.011,.009,.011,.004);
      }
      const cap=new T.Mesh(new T.CylinderGeometry(.075,.04,.038,12),new T.MeshStandardMaterial({color:'#5d8c42',roughness:.78}));
      g.add(cap);cap.position.y=.112;
      for(let i=0;i<6;i++){
        const a=i*Math.PI*2/6;
        const leaf=slab(g,'#6ca04a',.07,.048,.014,.016);
        leaf.position.set(Math.sin(a)*.062,.118,Math.cos(a)*.062);
        leaf.rotation.set(-.35,0,-a);
      }
      line(g,'#4f7a39',.008,[[0,.13,0],[.006,.19,0]]);
      break;
    }
    default:{ // ball
      const ballGeo=new T.SphereGeometry(.128,30,22);
      const m=new T.Mesh(ballGeo,new T.MeshStandardMaterial({color:'#ec505e',roughness:.55}));
      g.add(m);
      const stripe=new T.Mesh(new T.TorusGeometry(.127,.032,14,34),new T.MeshStandardMaterial({color:'#f3e7c8',roughness:.7}));
      g.add(stripe);stripe.rotation.y=Math.PI/2;
      const patch=new T.Mesh(new T.SphereGeometry(.05,18,14),new T.MeshStandardMaterial({color:'#f3e7c8',roughness:.7}));
      g.add(patch);patch.position.set(.096,.058,.058);
      const patch2=patch.clone();patch2.position.set(-.094,-.062,-.05);g.add(patch2);
      break;
    }
  }
  return g;
}

// A hand-to-hand toss with a brief catch. World units keep the apex below the face.
// Four throws fit the four-second reaction and finish back in the starting hand.
export function toss(time,still=false){
  if(still)return {x:0,y:1.18,z:.72,spin:0};
  const t=Math.min(4,Math.max(0,time));
  const cycle=Math.floor(t);
  const side=cycle%2===0 ? -1 : 1;
  const u=t-cycle;
  const flight=Math.max(0,Math.min(1,(u-.15)/.7));
  const lift=4*flight*(1-flight);
  const cushion=Math.max(0,1-Math.min(u,1-u)/.15);
  return {x:side*.265*(1-2*flight),y:1.15+.395*lift-.058*cushion*cushion,
    z:.705+.16*lift,spin:side*(flight-.5)*Math.PI};
}

export function heldProps(body){
  const root=new T.Group(),groups=new Map();
  body.add(root);
  let current;
  return (kind,time,still,sip)=>{
    if(!kinds.includes(kind)){root.visible=false;return;}
    if(!groups.has(kind)){
      const g=make(kind);
      batchFigure(g);
      root.add(g);
      groups.set(kind,g);
    }
    if(current!==groups.get(kind)){
      if(current)current.visible=false;
      current=groups.get(kind);current.visible=true;
    }
    root.visible=true;
    const t=still?0:time;
    if(kind==='ball'){
      const {x,y,z,spin}=toss(t,still);
      root.position.set(x,y,z);
      root.rotation.set(0,spin*.47,spin);
      root.scale.setScalar(1.24);
      return root.position;
    }
    const lift=kind==='cake' ? .46*(sip??0)
      : kind==='cup'||kind==='berry' ? .58*(sip??0) : .017*Math.sin(t*2.1);
    root.position.set(0,1.21+lift,.759+lift*.47);
    root.rotation.set(kind==='book'?-.22:-lift*.4,Math.sin(t*.9)*.03,Math.sin(t*1.3)*.035);
    root.scale.setScalar(kind==='book'?1.05:1.24);
    return root.position;
  };
}
