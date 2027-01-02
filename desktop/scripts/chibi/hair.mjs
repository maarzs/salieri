import {BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, MeshStandardMaterial, Vector3} from 'three';
import {group, mesh} from './forms.mjs';

// Keep the fibers and their highlights attached to the curved lock as the
// head turns. No additional render pass, textures or per-frame JS updates.
function satin() {
  const material = new MeshStandardMaterial({vertexColors:true, roughness:.8});
  material.onBeforeCompile = shader => {
    const varying = 'varying vec4 vComb;\n';
    shader.vertexShader = 'attribute vec4 comb;\n' + varying + shader.vertexShader
      .replace('#include <color_vertex>', `#include <color_vertex>
        vComb = vec4(mat3(modelViewMatrix) * comb.xyz, comb.w);`);
    shader.fragmentShader = varying + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Superpose three independent clumps of wavy, tapered fibers.
        // Filter each octave before it crosses the display's Nyquist limit.
        float g = vComb.w;
        float footprint = fwidth(g);
        float broad = sin(g * 4.4 + 1.3 * sin(1.73 * g));
        float fine = sin(g * 15.21 + 1.9 * sin(3.96 * g));
        float strand = sin(g * 39.37 + 1.3 * sin(11.6 * g));
        float textureGrain = broad * .075 * (1. - smoothstep(.17,.57,footprint))
                           + fine * .129 * (1. - smoothstep(.058,.199,footprint))
                           + strand * .137 * (1. - smoothstep(.015,.081,footprint));
        diffuseColor.rgb *= 1. + textureGrain;`)
      .replace('#include <opaque_fragment>', `
        // Shift a pair of anisotropic lobes in opposite directions along
        // the fibers. All vectors, including the scene lights, are view-space.
        vec3 flow = normalize(vComb.xyz + vec3(.00001));
        vec3 eye = isOrthographic ? vec3(0.,0.,1.) : normalize(vViewPosition);
        float edge = 1. - max(0., dot(normal,eye));
        float dark = 1. - smoothstep(.045,.52,diffuseColor.g);
        float fuzz = edge * edge * mix(edge,.75+.25*edge,dark);
        vec3 tint = sqrt(max(diffuseColor.rgb,vec3(0.)));
        for(int i=0; i<NUM_DIR_LIGHTS; ++i){
          vec3 L = directionalLights[i].direction;
          vec3 H = normalize(L + eye + vec3(.00001));
          float nL = max(0.,dot(normal,L));
          float nH = max(0.,dot(normal,H));
          float axis = dot(flow,H);
          float offset = axis + nH*.13 + textureGrain*.08;
          float band = exp(-29.*offset*offset);
          float second = exp(-68.*(axis-.17)*(axis-.17));
          vec3 lobe = mix(vec3(1.),tint,.4) * (.032*band + .018*second);
          vec3 rim = fuzz * (.024 + .084*nL) * (.66 + .34*tint);
          rim *= 1. + dark * (.29 + 1.58 * smoothstep(-.23,.61,-dot(L,eye)));
          lobe *= mix(.67,1.09,dark);
          outgoingLight += directionalLights[i].color * (1.+textureGrain)
                         * (lobe * nL * nH + rim);
        }
        #include <opaque_fragment>`);
  };
  return material;
}

// Loft a curved lock through sections [x, y, z, half-width, half-depth].
// The section plane follows the tangent while its broad axis stays parallel
// to the scalp. Width and thickness are independent at every control point.
function sculpt(material) {
  let seed = 0;
  return function lock(parent, tone, path, side=1, tilt=0, rings=14, steps=4, horizontal=false) {
    const line = new CatmullRomCurve3(path.map(([x,y,z])=>new Vector3(x*side,y,z)),false,'catmullrom');
    const shape = new CatmullRomCurve3(path.map(([,,,w,d])=>new Vector3(w,d,0)),false,'catmullrom');
    const sweep = (path.length-1)*steps;
    const geo = new BufferGeometry();
    const positions=[], colors=[], comb=[], indices=[];
    const base = new Color(tone), out=new Vector3(0,tilt,1).normalize();
    const center=new Vector3(), axis=new Vector3(), broad=new Vector3(), thick=new Vector3();
    const r=new Vector3(), p=new Vector3();
    const phase = ++seed * 1.618;
    const density = Math.min(.29,Math.max(...path.map(row=>row[3])))*17;
    const previous = new Vector3();
    for(let i=0; i<=sweep; i++){
      const t = i/sweep;
      line.getPoint(t,center);
      // Keep the scalp ellipses horizontal even where the dome slopes
      // forward at the crown so they cannot break through the part.
      if(horizontal)axis.set(0,-1,0);
      else line.getTangent(t,axis);
      shape.getPoint(t,r);
      broad.crossVectors(out,axis);
      if(broad.lengthSq()<.005) {
        if(!i)previous.set(1,0,0);
        broad.copy(previous).addScaledVector(axis,-axis.dot(previous));
      }
      if(previous.dot(broad)<0)broad.negate();
      previous.copy(broad.normalize());
      thick.crossVectors(axis,broad).normalize();
      for(let j=0; j<rings; j++){
        const a = j*2*Math.PI/rings;
        const u=Math.cos(a), v=Math.sin(a);
        p.copy(center).addScaledVector(broad,u*Math.max(.0005,r.x))
          .addScaledVector(thick,v*Math.max(.0005,r.y));
        positions.push(p.x,p.y,p.z);
        // Softer values at the roots, a brushed highlight along each crown.
        const tuft = .5+.5*Math.cos(9*t+u*.85+phase);
        const occlusion = .55 + .45*Math.min(1,t*4.2);
        const value = (.61 + .30*v*v + .041*Math.sin(phase+u*14) + .107*tuft)*occlusion;
        colors.push(base.r*value,base.g*value,base.b*value);
        comb.push(axis.x,axis.y,axis.z,phase+density*(u+.035*Math.sin(phase+4*t+u)));
        if(i<sweep) {
          const a=i*rings+j, b=i*rings+(j+1)%rings;
          indices.push(a,b,a+rings,b,b+rings,a+rings);
        }
      }
    }
    geo.setAttribute('position',new Float32BufferAttribute(positions,3));
    geo.setAttribute('color',new Float32BufferAttribute(colors,3));
    geo.setAttribute('comb',new Float32BufferAttribute(comb,4));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    mesh(parent,geo,material);
  };
}

const olive = ['#1e251d','#2b3123','#363a2a','#434532'];
const silver = ['#a79699','#c7b9bd','#e7dbd8','#f8eeea'];

function scientistHair(head,loose,tuft,lock){
  const [shade,deep,brown,light]=olive;
  // The back curtain stays behind the shoulder blades and narrows at the hem.
  lock(loose,shade,[
    [0,.67,-.34,.21,.09],[0,.24,-.38,.87,.53],[0,-.43,-.41,.92,.55],
    [0,-1.11,-.44,1.02,.495],[0,-1.58,-.41,.85,.39],[0,-1.74,-.41,.25,.055],
    [0,-1.745,-.41,0,0]
  ],1,0,24);
  for(const s of [-1,1]){
    for(let n=0;n<3;n++){
      const x=.15+n*.27, z=-.95+n*n*.055;
      lock(loose,n===1?deep:brown,[
        [x*.1,.924,.047,.052,.063],[x*.28,.938,-.204,.104,.063],[x*.54,.814,z*.61,.179,.124],
        [x*.81,.594,z*.938,.196,.122],[x,.26,z-.062,.23,.164],[x+.064,-.35,z,.205,.147],
        [x-.07,-.87,z+.028,.215,.123],[x+.125,-1.36,z+.067,.239,.15],
        [x+.024,-1.68,z+.21,.14,.09],[x-.157,-1.742+n*.038,z+.33,0,0]
      ],s,0,12,3);
    }
    // Layered silhouette: an open S, a loop by the jaw, two kicked-out hooks.
    lock(loose,deep,[
      [.63,.61,-.22,.12,.13],[.89,.11,-.24,.211,.30],[.85,-.37,-.32,.232,.32],
      [1.01,-.92,-.25,.192,.285],[1.11,-1.38,-.18,.177,.217],[1.06,-1.61,-.1,.109,.139],
      [.85,-1.72,-.049,0,0]
    ],s);
    lock(loose,brown,[
      [.745,.39,.13,.118,.12],[.92,-.24,.107,.17,.176],[.836,-.61,.075,.165,.19],
      [.952,-.84,.143,.17,.185],[1.136,-.91,.184,.098,.085],[1.284,-.88,.208,.042,.029],[1.344,-.81,.199,0,0]
    ],s);
    lock(loose,brown,[
      [.53,-.324,.006,.137,.108],[.842,-.625,.168,.215,.164],[.874,-1.006,.144,.229,.173],
      [1.092,-1.39,.111,.117,.108],[1.16,-1.615,.086,.057,.045],[1.123,-1.716,.079,0,0]
    ],s);
    lock(loose,light,[
      [.58,-.53,.123,.088,.077],[.647,-.926,.196,.128,.088],[.797,-1.178,.254,.095,.072],
      [.963,-1.236,.241,.043,.034],[1.097,-1.184,.236,0,0]
    ],s);
    lock(loose,deep,[
      [.626,-.647,-.057,.115,.111],[.689,-1.185,.115,.235,.164],[.806,-1.53,.132,.197,.129],
      [.732,-1.743,.057,.121,.089],[.528,-1.79,.061,0,0]
    ],s);
    lock(head,brown,[
      [.29,.846,.136,.115,.111],[.711,.657,.253,.18,.121],[.931,.244,.19,.159,.115],
      [1.075,-.123,.17,.095,.08],[1.061,-.409,.19,.052,.045],[.994,-.574,.226,0,0]
    ],s);
    lock(head,light,[
      [.013,.939,.111,.02,.019],[.124,1.011,.323,.092,.078],[.396,.912,.489,.17,.097],[.691,.682,.533,.181,.097],
      [.861,.417,.57,.138,.082],[1.067,.285,.554,.081,.063],[1.224,.347,.483,0,0]
    ],s);
    // A temple layer joins the inner fringe to the side profile.
    lock(head,deep,[
      [.53,.714,.226,.102,.096],[.798,.367,.232,.173,.204],
      [.855,-.011,.229,.152,.215],[.798,-.357,.227,.098,.156],
      [.714,-.54,.204,.025,.049]
    ],s);
    lock(head,deep,[
      [.31,.762,.362,.092,.08],[.557,.486,.53,.172,.111],[.652,.106,.514,.175,.109],
      [.71,-.274,.471,.088,.078],[.793,-.413,.382,0,0]
    ],s);
    lock(head,brown,[
      [.138,.947,.261,.097,.081],[.527,.694,.542,.19,.167],[.715,.303,.589,.185,.152],
      [.781,-.082,.541,.163,.145],[.71,-.29,.575,.099,.08],[.563,-.371,.665,0,0]
    ],s,.1,18);
    lock(head,deep,[
      [.561,.401,.459,.08,.057],[.753,-.049,.432,.183,.124],[.687,-.473,.348,.137,.109],
      [.824,-.711,.222,0,0]
    ],s);
  }
  // A split fringe, deliberately cut across the ends. The final tiny section
  // turns under to close the surface without a jagged row of pointed tips.
  const bangs=[
    [-.56,-.585,.036,.115],[-.391,-.431,.039,.094],[-.283,-.274,.073,.05],
    [-.147,-.128,.06,.096],[-.054,.018,.064,.042],[.131,.211,.078,.102],
    [.312,.408,.065,.096],[.462,.553,.08,.071]
  ];
  for(const [x,tip,y,w] of bangs){
    const z=.803-.515*tip*tip;
    lock(head,Math.abs(x)<.18?light:brown,[
      [x*.14,.949,.047,.026,.022],[x*.25,1.025,.208,.083,.062],[x*.43,.941,.482,.119,.095],[x*.69,.745,.641-.24*x*x,w+.053,.093],
      [x,.427,.792-.43*x*x,w+.046,.084],[tip-.024,y+.13,z+.025,w+.017,.057],
      [tip,y,z,w,.026],[tip,y+.007,z-.029,0,0]
    ],1,.43,16);
  }
  lock(tuft,brown,[
    [-.028,-.103,.26,.025,.024],[-.154,.076,.319,.071,.057],[-.163,.234,.321,.075,.052],[-.113,.335,.323,.068,.044],
    [.038,.417,.33,.062,.041],[.215,.354,.334,.038,.032],[.327,.235,.323,.021,.018],[.46,.217,.33,0,0]
  ],1,0,14,5);
}

function conductorHair(head,loose,tuft,lock){
  const [shade,mist,snow,gleam]=silver;
  // Half-up tie on the viewer's right. The entire ribbon follows the ponytail.
  lock(loose,mist,[
    [.311,-.177,-.63,.175,.186],[.579,-.427,-.525,.229,.213],
    [.696,-.585,-.311,.142,.133],[.782,-.628,-.167,.074,.088]
  ]);
  lock(loose,snow,[
    [.782,-.598,-.188,.061,.077],[.88,-.853,-.131,.165,.151],
    [.8,-1.156,-.09,.161,.122],[.844,-1.321,-.055,.086,.063],[1.009,-1.304,-.025,0,0]
  ]);
  lock(loose,mist,[
    [.778,-.628,-.182,.063,.046],[.744,-.996,-.045,.133,.083],
    [.688,-1.184,.015,.061,.056],[.78,-1.312,.017,0,0]
  ]);
  lock(loose,gleam,[
    [.777,-.619,-.097,.041,.023],[.922,-.894,-.018,.066,.029],
    [.886,-1.154,.013,.054,.028],[.924,-1.206,.012,0,0]
  ]);
  lock(loose,'#802037',[
    [.689,-.764,.037,.026,.024],[.753,-.612,.018,.082,.054],
    [.891,-.556,.02,.065,.051],[1.04,-.637,.056,.079,.058],[1.093,-.765,.073,0,0]
  ]);
  lock(loose,'#871529',[
    [.812,-.584,.071,.054,.023],[.972,-.773,.122,.062,.033],
    [.993,-.956,.105,.052,.023],[.96,-1.109,.111,.046,.017],[.939,-1.112,.114,0,0]
  ]);
  lock(loose,'#aa2637',[
    [.713,-.606,.044,.018,.015],[.786,-.642,.087,.087,.065],[.854,-.65,.04,0,0]
  ],1,0,14,7);

  for(const s of [-1,1]){
    // Fan the nape layers around the back, exposing the gathering point.
    for(let j=0;j<4;j++){
      const a=.18+j*.402;
      const x=Math.sin(a), z=-Math.cos(a);
      const end=(s===1?-.561:-.677)+.082*Math.sin(j*2);
      lock(loose,j%2?mist:snow,[
        [x*.22,1.014,z*.238,.074,.058],[x*.448,.906,z*.583,.163,.122],[x*.717,.614,z*.907,.221,.183],
        [x*.939+.053,.172,z*.982,.224,.174],[x*.923,-.234,z*.932,.206,.159],
        [x*.8,-.462,z*.807,.135,.09],[x*.596,end,z*.586,0,0]
      ],s,0,12,3);
    }
    lock(loose,mist,[
      [.662,.404,-.17,.15,.141],[.891,-.052,-.226,.208,.169],
      [.827,-.367,-.188,.134,.135],[.928,-.46,-.195,.056,.079],[1.034,-.422,-.148,0,0]
    ],s);
    lock(loose,snow,[
      [.79,.113,.196,.165,.14],[.885,-.134,.094,.156,.136],
      [.765,-.429,.114,.151,.131],[.649,-.523,.121,.079,.073],[.58,-.483,.086,0,0]
    ],s);
    lock(head,snow,[
      [.405,.802,.081,.044,.048],[.795,.63,.169,.171,.158],
      [.94,.217,.25,.177,.151],[1.041,-.019,.304,.077,.079],[1.142,.007,.261,0,0]
    ],s);
    lock(head,gleam,[
      [.642,.585,.188,.072,.064],[.851,.297,.474,.148,.159],[.901,-.072,.416,.156,.116],
      [.982,-.269,.376,.065,.079],[.958,-.391,.352,0,0]
    ],s);
    // Ends curve back toward the cheeks below the eyes.
    lock(head,snow,[
      [.578,.655,.338,.11,.082],[.756,.342,.525,.179,.154],[.831,.034,.522,.163,.118],
      [.742,-.23,.514,.111,.089],[.59,-.294,.576,.042,.033],[.495,-.298,.603,0,0]
    ],s);
    lock(head,gleam,[
      [.011,.882,.084,.047,.028],[.124,.966,.312,.146,.088],[.419,.847,.458,.212,.122],[.67,.645,.592,.174,.119],
      [.842,.525,.583,.11,.093],[1.001,.52,.543,.067,.059],[1.088,.633,.49,0,0]
    ],s);
    lock(head,snow,[
      [.008,.85,.22,.052,.046],[.088,.927,.363,.137,.072],[.409,.73,.573,.184,.13],[.658,.443,.603,.172,.133],
      [.849,.273,.551,.138,.096],[1.011,.224,.495,.072,.049],[1.163,.27,.461,0,0]
    ],s);
    lock(head,snow,[
      [.051,.733,.369,.041,.023],[.106,.818,.491,.092,.072],[.356,.732,.642,.155,.125],[.569,.403,.705,.162,.114],
      [.736,.164,.672,.128,.102],[.94,.055,.581,.077,.06],[1.083,.062,.492,0,0]
    ],s,.12);
  }
  // Off-center part, one long curl reaching down between the eyebrows.
  lock(head,mist,[
    [.126,.872,.194,.097,.094],[.036,.67,.626,.229,.15],[-.037,.438,.76,.204,.162],
    [-.046,.158,.793,.125,.116],[-.096,-.012,.774,.055,.061],[-.189,-.055,.773,0,0]
  ],1,.28,18);
  lock(head,gleam,[
    [.151,.873,.149,.037,.027],[.06,.905,.53,.146,.104],[-.04,.744,.724,.177,.136],[-.127,.406,.855,.176,.124],
    [-.061,.097,.852,.126,.096],[-.061,-.052,.829,.068,.047],[-.131,-.155,.795,0,0]
  ],1,.23,18,5);
  lock(head,snow,[
    [.075,.911,.249,.105,.094],[-.259,.768,.599,.197,.159],[-.452,.459,.688,.167,.122],
    [-.59,.252,.692,.107,.073],[-.727,.174,.631,.072,.047],[-.844,.158,.554,0,0]
  ],1,.23);
  lock(head,gleam,[
    [.112,.897,.214,.074,.065],[.335,.832,.515,.167,.135],[.526,.642,.683,.205,.147],
    [.696,.473,.654,.135,.111],[.872,.404,.534,.065,.059],[1.005,.457,.405,0,0]
  ],1,.18);
  lock(head,snow,[
    [.14,.863,.348,.077,.076],[.293,.696,.636,.166,.127],[.418,.491,.737,.115,.073],
    [.574,.368,.707,.065,.055],[.686,.389,.673,0,0]
  ],1,.26);
  lock(tuft,snow,[
    [.066,-.038,.252,.038,.029],[.132,.156,.134,.068,.045],
    [.034,.371,.106,.06,.044],[-.283,.405,.12,.052,.042],[-.582,.231,.172,0,0]
  ],1,0,14,5);
}

export function hair(head,scientist) {
  const loose=group(head), tuft=group(head,0,.924,.064);
  const lock=sculpt(satin());
  lock(head,scientist?olive[1]:silver[1],[
    [0,1.044,.065,.001,.001],[0,.997,-.009,.32,.347],
    [0,.838,-.123,.642,.626],[0,.551,-.212,.856,.631],[0,.183,-.134,.931,.805],
    [0,-.145,-.188,.882,.813],[0,-.371,-.182,.652,.594],[0,-.473,-.158,.003,.002]
  ],1,0,28,4,true);
  if(scientist)scientistHair(head,loose,tuft,lock);
  else conductorHair(head,loose,tuft,lock);
  // Separate flyaways cross the silhouette in profile. These taper along
  // the same moving parents as the broader locks so they cannot drift.
  for(const side of [-1,1]){
    const arc=(parent,col,points)=>lock(parent,col,points,side,0,7,3);
    if(scientist){
      arc(head,olive[2],[
        [.017,.987,.402,.031,.043],[.296,.982,.253,.117,.077],[.581,.765,.094,.168,.115],
        [.681,.614,-.082,.144,.061],[.773,.477,-.169,0,0]
      ]);
      arc(head,olive[2],[
        [.148,.948,.362,.022,.014],[.464,.934,.422,.044,.032],[.783,.667,.443,.045,.032],
        [.986,.38,.483,.019,.013],[1.12,.313,.489,.007,.006],[1.209,.369,.48,0,0]
      ]);
      arc(head,olive[1],[
        [.823,.445,.288,.031,.038],[1.066,.062,.217,.04,.043],
        [1.159,-.307,.228,.033,.022],[1.102,-.492,.261,.014,.01],[1.025,-.534,.253,0,0]
      ]);
      arc(head,olive[2],[
        [.155,.847,.548,.035,.029],[.439,.676,.69,.042,.029],[.57,.314,.698,.037,.022],
        [.613,.134,.66,.022,.013],[.629,.031,.61,0,0]
      ]);
      arc(head,olive[2],[
        [.39,.892,.164,.025,.018],[.717,.79,.185,.041,.025],
        [.958,.497,.211,.021,.016],[1.035,.118,.236,0,0]
      ]);
      arc(loose,olive[2],[
        [.829,-.255,-.105,.058,.04],[.958,-.64,-.003,.072,.039],
        [1.159,-.821,.143,.061,.044],[1.28,-.845,.168,.022,.013],[1.354,-.81,.173,0,0]
      ]);
      arc(loose,olive[2],[
        [.735,-.517,.096,.055,.027],[.707,-.879,.28,.083,.041],
        [.778,-1.128,.323,.048,.021],[.938,-1.252,.312,.025,.02],[1.088,-1.188,.289,0,0]
      ]);
      arc(loose,olive[2],[
        [.971,-.631,-.14,.045,.051],[1.173,-.936,-.137,.066,.049],
        [1.241,-1.33,-.089,.058,.047],[1.134,-1.624,-.051,.019,.012],[1.053,-1.679,.005,0,0]
      ]);
      arc(loose,olive[2],[
        [.864,-.878,.193,.051,.026],[.908,-1.309,.221,.091,.042],
        [.917,-1.574,.229,.06,.036],[.822,-1.715,.193,.035,.015],[.675,-1.749,.158,0,0]
      ]);
    }else{
      arc(head,silver[2],[
        [.027,.981,.197,.056,.044],[.25,1.014,.132,.133,.076],[.519,.842,.076,.174,.097],
        [.711,.688,.091,.108,.086],[.859,.536,.107,0,0]
      ]);
      arc(head,silver[2],[
        [.116,.928,.143,.041,.038],[.38,.972,.331,.071,.034],[.696,.829,.36,.084,.063],
        [.894,.713,.382,.041,.032],[1.019,.741,.363,0,0]
      ]);
      arc(head,silver[3],[
        [.273,.822,.565,.037,.025],[.588,.731,.653,.05,.034],[.791,.522,.667,.051,.031],
        [.979,.478,.558,.023,.015],[1.105,.583,.521,0,0]
      ]);
      arc(head,silver[2],[
        [.47,.618,.631,.047,.035],[.643,.386,.703,.057,.035],[.835,.257,.633,.059,.046],
        [1.039,.296,.529,.022,.019],[1.13,.367,.49,0,0]
      ]);
      arc(head,silver[3],[
        [.705,.18,.56,.041,.028],[.777,.017,.596,.066,.026],[.694,-.221,.581,.056,.031],
        [.579,-.322,.64,.031,.016],[.467,-.31,.64,0,0]
      ]);
      arc(loose,silver[2],[
        [.624,.114,-.309,.055,.044],[.831,-.075,-.258,.121,.086],[.918,-.362,-.247,.081,.044],
        [.912,-.568,-.198,.034,.021],[.835,-.635,-.152,0,0]
      ]);
      arc(loose,silver[1],[
        [.217,.624,-.852,.06,.05],[.419,.229,-.96,.181,.092],[.505,-.11,-.947,.167,.098],
        [.499,-.417,-.75,.144,.093],[.261,-.563,-.667,.088,.057],[.135,-.54,-.625,0,0]
      ]);
    }
  }
  return {loose,tuft};
}
