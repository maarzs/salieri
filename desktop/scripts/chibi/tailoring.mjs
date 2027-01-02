import {BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MeshStandardMaterial} from 'three';
import {mesh, ball, line} from './forms.mjs';
import {fabricMaterial} from './textile.mjs';

const tau = 2*Math.PI;
const mix = (a,b,t) => a + (b-a)*t;
const gilt = '#dfab59', brass = '#99603c';

// One indexed surface per outfit. Seams have their own normals, while each
// continuous cloth panel gets a smooth curve and baked fold shading.
function cutCloth(metal=false){
  const positions=[], colors=[], indices=[];
  function grid(color,cols,rows,sample,side=1){
    const base=positions.length/3, stride=cols+1, tint=new Color(color);
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const [x,y,z,k=1]=sample(i/cols,j/rows,j,i);
      positions.push(x*side,y,z);
      colors.push(tint.r*k,tint.g*k,tint.b*k);
      if(i===cols || j===rows)continue;
      const a=base+j*stride+i,b=a+stride;
      if(side===1)indices.push(a,b,a+1,a+1,b,b+1);
      else indices.push(a,a+1,b,a+1,b+1,b);
    }
  }
  // Pairs of points describe the two edges of a folded strip from the
  // neckline toward the hem. The middle stands slightly above the crease.
  function facing(color,side,rows,roll=.016){
    grid(color,5,rows.length-1,(u,v,j)=>{
      const [x,y,z,X,Y,Z,shade=1]=rows[j];
      return [mix(x,X,u),mix(y,Y,u),mix(z,Z,u)+roll*Math.sin(Math.PI*u),
        shade*(.84+.16*Math.sin(Math.PI*u))];
    },side);
  }
  function finish(body){
    const geo=new BufferGeometry();
    geo.setAttribute('position',new Float32BufferAttribute(positions,3));
    geo.setAttribute('color',new Float32BufferAttribute(colors,3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    mesh(body,geo,metal
      ? new MeshStandardMaterial({vertexColors:true,roughness:.37,metalness:.39,side:DoubleSide})
      : fabricMaterial());
  }
  return {grid,facing,finish};
}

// The shirt and waistcoat are a continuous core behind the open jacket.
function lining({grid,facing},scientist){
  const core=scientist?'#39412a':'#433a40';
  grid(core,32,10,(u,v)=>{
    const a=tau*u, w=.255+.071*Math.sin(Math.PI*.825*v)+.035*v;
    const points=scientist?0:.059*v**6*Math.cos(6*a);
    return [w*Math.sin(a),(scientist?1.38:1.44)-v*(scientist?.64:.83)+points,
      (.247+.051*Math.sin(Math.PI*.74*v))*Math.cos(a),.68+.28*Math.sin(Math.PI*v)];
  });
  if(!scientist)return;
  for(const side of [-1,1]){
    facing('#fff2dc',side,[
      [0,1.45,.24,.18,1.445,.192,.72],
      [0,1.302,.278,.131,1.305,.243],
      [0,1.104,.313,.002,1.107,.31],
    ]);
    facing('#ebe0ce',side,[
      [.008,1.39,.27,.108,1.42,.236,.68],
      [.043,1.32,.288,.145,1.356,.24],
      [.08,1.22,.303,.081,1.221,.304],
    ]);
    facing('#253321',side,[
      [.167,1.375,.239,.198,1.357,.226],
      [.112,1.267,.27,.159,1.262,.255],
      [0,1.099,.312,0,1.035,.302],
    ],.006);
  }
  grid('#2a3122',112,2,(u,v)=>{
    const a=tau*u,rib=Math.cos(54*a);
    return [(.357+.002*rib)*Math.sin(a),.816-.073*v,(.302+.003*rib)*Math.cos(a),(1-v*.32)*(.84+.16*rib)];
  });
  grid('#443637',96,6,(u,v)=>{
    const a=tau*u, fold=Math.cos(14*a+.22*v), scale=1+.064*fold*v;
    return [(.324+.125*v)*Math.sin(a)*scale,.754-v*(.411+.009*fold),
      (.253+.088*v)*Math.cos(a)*scale,(.55+.33*v)*(1+.34*fold)];
  });
}

// Each row gives the front seam (y, x, z), side radius, back depth and
// trailing hem offset. The silk lining is inset from the outside surface.
function coat({grid},scientist,side){
  const pattern=scientist?[
    [1.445,.13,.18,.205,.202,0], [1.377,.17,.207,.318,.245,0],
    [1.238,.16,.278,.378,.299,0], [1.117,.16,.295,.386,.31,0],
    [.91,.178,.302,.39,.321,0], [.769,.198,.302,.419,.341,0],
    [.603,.21,.338,.46,.378,0], [.425,.22,.355,.522,.402,0],
    [.27,.234,.363,.571,.414,.004], [.209,.242,.369,.579,.417,.007],
    [.174,.25,.368,.576,.416,.008], [.157,.264,.36,.567,.41,.009],
  ]:[
    [1.468,.116,.206,.181,.194,0],[1.378,.164,.235,.308,.257,0],
    [1.304,.175,.252,.382,.29,0],[1.12,.136,.296,.38,.31,0],
    [.97,.086,.32,.365,.319,0],[.82,.032,.331,.36,.325,0],
    [.732,.124,.319,.39,.34,-.036],[.65,.252,.293,.443,.345,-.065],
    [.582,.405,.244,.555,.353,-.065],[.52,.561,.191,.65,.357,-.08],
    [.454,.671,.146,.733,.355,-.09],[.384,.748,.094,.783,.351,-.088],
    [.301,.776,.051,.803,.343,-.074],[.217,.773,.018,.788,.338,-.057],
  ];
  const cloth=scientist?'#f0decb':'#302b34';
  const liningColor=scientist?'#bda18d':'#331f29';
  function point(u,j,inset){
    const [y,x,z,r,back,drop]=pattern[j],start=Math.asin(x/r);
    const angle=mix(start,Math.PI,u), fan=Math.min(1,u*4);
    const depth=angle<Math.PI/2 ? z/Math.cos(start) : back;
    const drape=Math.sin(5*angle+.42*y)**2, dart=Math.sin(12*angle-.5*y)**2;
    const crease=1-(.046*drape+.016*dart)*fan;
    const shade=(.55+.45*Math.min(1,j/3))*(1-.10*fan-.16*drape-.067*dart);
    // Split the conductor's lower coat into tails that part around the legs.
    const vent=scientist?0:Math.max(0,.63-y)**2;
    return [Math.sin(angle)*(r-inset)*crease+1.35*vent*u**3,
      y+drop*fan+vent*u*u,Math.cos(angle)*(depth-inset)*crease,shade];
  }
  const end=pattern.length-1;
  grid(cloth,36,end,(u,v,j)=>point(u,j,0),side);
  grid(liningColor,24,end,(u,v,j)=>point(1-u,j,.024),side);
  grid(cloth,1,end,(u,v,j)=>point(0,j,.024*(1-u)),side);
  grid(cloth,24,1,(u,v)=>point(u,end,v*.024),side);
  // Narrow topstitched facing, sitting proud of the rolled front edge.
  grid(scientist?'#d4bfa7':'#50434a',1,end,(u,v,j)=>point(.012+u*.006,j,-.004),side);
  grid(scientist?'#fff1d7':'#4e3c43',1,end,(u,v,j)=>point(.003+u*.007,j,-.004),side);
  if(!scientist)grid(cloth,1,end,(u,v,j)=>point(1,j,.024*u),side);
}

function scientistDetails(body,{facing},hardware,s){
  const linen='#ffead3';
  facing(linen,s,[
    [.123,1.415,.23,.229,1.43,.139,.58],
    [.146,1.354,.264,.29,1.316,.214,.82],
    [.154,1.262,.31,.302,1.242,.244],
    [.176,1.199,.313,.212,1.19,.285,.8],
  ]);
  facing('#f8e3cc',s,[
    [.154,1.243,.296,.296,1.177,.256,.72],
    [.159,1.17,.315,.338,1.12,.228],
    [.173,1.058,.334,.282,.998,.286],
    [.198,.774,.337,.203,.768,.333,.78],
  ]);
  facing('#e9d0b8',s,[
    [.305,.649,.325,.469,.596,.22],
    [.303,.503,.378,.508,.467,.271],
    [.313,.394,.358,.507,.37,.239,.94],
    [.321,.377,.357,.499,.349,.229,.86],
    [.355,.359,.329,.482,.336,.223,.64],
  ],.032);
  facing(linen,s,[
    [.295,.658,.333,.469,.612,.224,.72],
    [.295,.611,.341,.479,.56,.245],
    [.303,.598,.343,.479,.55,.248,.83],
  ],.042);
  line(body,'#cbb29d',.005,[[s*.31,.572,.35],[s*.323,.402,.359],[s*.344,.384,.359],[s*.455,.358,.285]]);
  if(s<0)return;
  // Four-point enamel badge. Each triangular facet catches the light.
  const star=(r,a)=>[.264+r*Math.sin(a),1.112+1.22*r*Math.cos(a),.322];
  for(let i=0;i<8;i++){
    const p=star(i%2?.027:.074,i*tau/8),q=star(i%2?.074:.027,(i+1)*tau/8);
    hardware.facing(i%2?brass:'#ffda8a',1,[[.264,1.112,.356,.264,1.112,.356],[...p,...q]],0);
  }
  line(body,'#332d2e',.021,[[.34,.902,.262],[.365,1.041,.247]]);
  line(body,gilt,.008,[[.341,.925,.283],[.359,1.012,.27]]);
  ball(body,gilt,.365,1.042,.246,.021,.011,.021,0);
  facing('#edd6be',1,[
    [.263,.95,.328,.392,.921,.232],
    [.275,.912,.337,.399,.882,.225],
    [.303,.79,.306,.395,.78,.154,.68],
  ]);
}

function button({grid},x,y,z,r){
  grid('#b87840',12,5,(u,v,j)=>{
    const a=u*tau, [w,d,shade]=[[1,.04,.5],[1,.36,1.1],[.87,.56,1.5],[.69,.49,.72],[.52,.59,1.1],[.001,.66,1.3]][j];
    return [x+r*w*Math.sin(a),y+r*w*Math.cos(a),z+r*d,shade];
  });
}

function conductorDetails(body,{facing},hardware,s){
  // The cutaway continues around the hip and curves back into the tails.
  // A small roll along this transition keeps the lining inside at three-quarter angles.
  facing('#352f38',s,[
    [.113,.753,.331,.371,.793,.075,.81],
    [.19,.685,.318,.417,.711,.06],
    [.259,.624,.286,.503,.636,.028],
    [.399,.537,.255,.61,.551,.012],
    [.53,.471,.216,.707,.481,-.024],
    [.641,.395,.157,.778,.402,-.037],
    [.719,.318,.108,.807,.314,-.025],
    [.753,.267,.081,.792,.242,-.011,.91],
    [.764,.22,.041,.775,.215,.014,.76],
  ],.04);
  const fold=[
    [.106,1.447,.251,.203,1.427,.216,.68],
    [.124,1.351,.286,.305,1.317,.221],
    [.131,1.294,.319,.23,1.283,.267,.75],
    [.132,1.27,.319,.355,1.214,.235],
    [.101,1.129,.351,.251,1.084,.308],
    [.088,1.014,.366,.197,.991,.34],
    [.031,.865,.358,.035,.856,.361,.73],
  ];
  facing('#40373d',s,fold,.024);
  facing('#b5834c',s,fold.map(([x,y,z])=>[x,y,z+.006,x+.008,y,z+.011]),.002);
  const edge=fold.map(([x,y,z,X,Y,Z])=>[s*X,Y,Z+.005]);
  line(body,'#c9945a',.009,edge.slice(0,2));
  line(body,'#c9945a',.009,edge.slice(1,3));
  line(body,'#c9945a',.009,edge.slice(2,4));
  line(body,'#c9945a',.009,edge.slice(3));
  for(const [x,y,z] of [[.218,.921,.287],[.318,.703,.244]]){
    button(hardware,s*x,y,z,.035);
  }
}

function cravat(body,{grid},hardware){
  grid('#821928',26,3,(u,v)=>[.181*Math.sin(u*tau),1.49-.19*v,.256*Math.cos(u*tau),1-.23*v]);
  // Narrow pleats open out into a scalloped silk fan below the knot.
  grid('#b01f34',38,12,(u,v)=>{
    const a=6*Math.PI*u+.62*v, ripple=Math.cos(a);
    return [(u*2-1)*(.051+.182*v)-.022*v,1.329-v*(.211+.071*Math.sin(Math.PI*u)+.017*ripple),
      .351+.083*v+(.009+.04*v)*ripple,(.73+.29*ripple)*(1-.34*(1-v)**4)];
  });
  grid('#741628',38,2,(u,v)=>{
    const ripple=Math.cos(6*Math.PI*u+.62);
    return [(u*2-1)*.233-.022,1.118-.071*Math.sin(Math.PI*u)-.017*ripple-.006*v,
      .434+.049*ripple-.039*v,(1-.57*v)*(.86+.39*ripple)];
  });
  ball(body,'#8e1424',0,1.339,.359,.094,.064,.064,0);
  ball(body,'#ac2231',-.013,1.344,.402,.054,.056,.035,0);
  // Two catenaries, the outer one caught again at the second waist button.
  for(const [sag,width] of [[.101,.213],[.163,.261]]){
    hardware.grid('#eab868',32,5,(u,v,j,i)=>{
      const a=tau*v, arch=4*u*(1-u);
      const radius=(i%2?.009:.0065);
      const y=.992-.071*u-sag*arch;
      const slope=sag*(8*u-4)-.071, d=radius*Math.cos(a)/Math.hypot(slope,.138+width);
      return [mix(-.138,width,u)-slope*d,y+(.138+width)*d,
        .384-.087*u+.06*arch+radius*Math.sin(a),i%2?1.27:.56];
    });
  }
  button(hardware,-.138,.995,.38,.029);
  button(hardware,.005,.696,.323,.022);
}

export function tailoring(body,scientist){
  const cloth=cutCloth(),hardware=cutCloth(true);
  lining(cloth,scientist);
  for(const side of [-1,1]){
    coat(cloth,scientist,side);
    if(scientist)scientistDetails(body,cloth,hardware,side);
    else conductorDetails(body,cloth,hardware,side);
  }
  if(!scientist)cravat(body,cloth,hardware);
  cloth.finish(body);
  hardware.finish(body);
}
