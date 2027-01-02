import {DoubleSide,MeshStandardMaterial} from 'three';

// Object-space warp, weft and a soft nap. Moving sleeves supply their rest
// positions so the cloth follows the elbow without sliding or stretching.
const fibres = `
  varying vec3 yarn;
  float fibreHash(vec2 cell) {
    vec3 p = fract(cell.xyx * vec3(.1031, .1030, .0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y)*p.z);
  }
  float fleece(vec2 point) {
    vec2 p = floor(point);
    vec2 t = smoothstep(0., 1., fract(point));
    return mix(mix(fibreHash(p),fibreHash(p+vec2(1.,0.)),t.x),
               mix(fibreHash(p+vec2(0.,1.)),fibreHash(p+1.),t.x),t.y)-.5;
  }
  float thread(vec2 p) {
    // Band-limit each scale separately for the chat header and tray preview.
    float footprint = max(length(dFdx(p)),length(dFdy(p)));
    float weft = fleece(p*vec2(35.,56.));
    float warp = fleece(p*vec2(111.,77.));
    vec2 bias = mat2(.8,-.6,.6,.8)*p;
    float twill = cos(294.*bias.x+weft*1.7) * sin(152.*bias.y+warp);
    return .32*weft*(1.-smoothstep(.009,.028,footprint))
         + .48*warp*(1.-smoothstep(.006,.015,footprint))
         + .13*twill*(1.-smoothstep(.006,.013,footprint));
  }
`;

export function fabricMaterial(deforming=false){
  const material=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.91});
  material.customProgramCacheKey=()=>deforming?'twill-sleeve':'twill-coat';
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 yarn;\n'+(deforming?'attribute vec3 weave;\n':'')
      +shader.vertexShader.replace('#include <color_vertex>',
        '#include <color_vertex>\n yarn = '+(deforming?'weave':'position')+';');
    shader.fragmentShader=fibres+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        // Bias the projection so the weave reaches around the sleeve.
        float nap = mix(.68,.33,smoothstep(.12,.5,diffuseColor.g));
        float grain = thread(yarn.xy + yarn.z*vec2(.49,.19))*nap;
        float silk = smoothstep(.04,.18,diffuseColor.r - diffuseColor.g*1.45);
        diffuseColor.rgb *= 1. + grain*mix(1.,.44,silk);
      `)
      .replace('#include <opaque_fragment>',`
        float grazing = 1.-abs(dot(normal,normalize(vViewPosition)));
        vec3 pile = mix(vec3(.22,.16,.13),diffuseColor.rgb,.68);
        outgoingLight += pile * (.30+grain*.33) * grazing*grazing;
        #include <opaque_fragment>
      `);
  };
  return material;
}
