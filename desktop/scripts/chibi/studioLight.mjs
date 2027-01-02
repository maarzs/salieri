import * as T from 'three';

export function enableStudioShadows(renderer){
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
}

function lightMesh(node){
  if(!node.isMesh || node.material.transparent || node.material.isMeshBasicMaterial)return;
  node.castShadow=node.receiveShadow=true;
}

// Called after a pose update, as the player, props and outfit can be lazy.
export function shadeFigure(root){
  root.traverseVisible(lightMesh);
}

// One render target is shared by the desktop models. At 2x resolution a
// bilinear resolve covers four samples per output pixel, including alpha.
export function portraitPass(renderer){
  const size=1000;
  const target=new T.WebGLRenderTarget(size,size,{
    depthTexture:new T.DepthTexture(size,size,T.UnsignedIntType),
    type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType
  });
  const camera=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const scene=new T.Scene();
  const material=new T.ShaderMaterial({
    depthTest:false,depthWrite:false,
    uniforms:{
      image:{value:target.texture},surface:{value:target.depthTexture},
      depthSpan:{value:0},width:{value:0},texel:{value:1/size}
    },
    vertexShader:`
      varying vec2 pixel;
      void main(){
        pixel=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      varying vec2 pixel;
      uniform sampler2D image;
      uniform sampler2D surface;
      uniform float depthSpan,width,texel;
      // Recover the tangent in view space using the neighbour closest to
      // the surface. Silhouettes must not occlude the transparent desktop.
      float z(vec2 p){ return texture2D(surface,p).x * depthSpan; }
      float slope(vec2 p,vec2 delta,float center){
        float a=z(p-delta)-center,b=center-z(p+delta);
        return abs(a)<abs(b)?a:b;
      }
      float contact(vec2 uv){
        vec2 center=uv+texel*.5;
        float here=z(center);
        if(here>depthSpan-.001)return 0.;
        vec3 normal=normalize(vec3(-slope(center,vec2(texel,0.),here),
          -slope(center,vec2(0.,texel),here),width*texel));
        // Opposed pairs on a spiral suppress bias on sloping surfaces.
        vec2 ray=vec2(.85,.52678);
        float total=0.;
        for(int j=0;j<10;j++){
          float r=(float(j)+1.)*.1;
          vec2 d=ray*(.004+.164*r*r);
          vec2 sampleUV=d/width;
          for(int k=0;k<2;k++){
            vec3 v=vec3(d,here-z(center+sampleUV));
            float dist=length(v);
            float facing=dot(v,normal)/dist;
            total+=max(0.,facing-.11)*(1.-smoothstep(.07,.31,dist));
            sampleUV=-sampleUV;d=-d;
          }
          ray=mat2(-.73737,.67549,-.67549,-.73737)*ray;
        }
        return min(.54,total*.084);
      }
      void main(){
        vec4 src=texture2D(image,pixel);
        if(src.a<.001){gl_FragColor=vec4(0.);return;}
        vec3 c=src.rgb/src.a;
        float occlusion=contact(pixel);
        c*=1.-occlusion*vec3(.85,1.,1.05);
        // Gently roll the highlights to preserve texture in pale fabric.
        vec3 top=max(c-.71,0.);
        c=min(c,vec3(.71))+.29*(1.-exp(-top/.29));
        gl_FragColor=vec4(c,src.a);
        #include <colorspace_fragment>
        gl_FragColor.rgb*=gl_FragColor.a;
      }`
  });
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;
  scene.add(quad);
  return {
    render(stage,view){
      material.uniforms.depthSpan.value=view.far-view.near;
      material.uniforms.width.value=(view.right-view.left)/view.zoom;
      renderer.setRenderTarget(target);
      try{renderer.render(stage,view);}finally{renderer.setRenderTarget(null);}
      renderer.render(scene,camera);
    },
    dispose(){
      target.dispose();quad.geometry.dispose();material.dispose();
    }
  };
}
