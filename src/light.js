import * as T from 'three'
import {all,v,view,clamp,mix} from './loader.js'

import {influences} from './skin.js'
// The reference exposure is measured on the courtyard's horizontal snow.
const header=`
uniform highp sampler2DShadow actorsDepth;
uniform vec4 contactA[6];
uniform vec4 contactB[6];
uniform vec2 actorTexel;
varying vec4 actorCoord;
varying vec4 radianceField;
varying vec3 worldSample;
float contactShadow(){
 vec3 wp=vec3(-worldSample.z,worldSample.x,worldSample.y);
 float darkness=0.;
 for(int k=0;k<6;k++){
  vec3 delta=wp-contactA[k].xyz;
  float d2=dot(delta,delta);
  if(d2<16900.){
   vec3 ab=contactB[k].xyz-contactA[k].xyz;
   vec3 gap=delta-ab*clamp(dot(delta,ab)/max(dot(ab,ab),.1),0.,1.);
   gap.z*=1.4;
   float r2=dot(gap,gap)*contactA[k].w;
   darkness=max(darkness,(.63*exp(-.82*r2)+.27*exp(-.122*r2))*contactB[k].w);
  }
 }
 return 1.-darkness;
}
float visibilityNow(){
 vec3 p=actorCoord.xyz/actorCoord.w;
 if(any(greaterThan(abs(p-.5),vec3(.499))))return 1.;
 vec2 d=actorTexel;
 float occlusion=texture(actorsDepth,p+vec3(-.75*d.x,.34*d.y,0.));
 occlusion+=texture(actorsDepth,p+vec3(.34*d.x,.75*d.y,0.));
 occlusion+=texture(actorsDepth,p+vec3(.75*d.x,-.34*d.y,0.));
 occlusion+=texture(actorsDepth,p+vec3(-.34*d.x,-.75*d.y,0.));
 return .25*occlusion;
}
`
const projection=`
uniform mat4 sunMatrix;
varying vec4 actorCoord;
varying vec4 radianceField;
varying vec3 worldSample;
`
const afterVertex=`
vec4 wPosition=vec4(transformed,1.);
#ifdef USE_INSTANCING
 wPosition=instanceMatrix*wPosition;
#endif
wPosition=modelMatrix*wPosition;
worldSample=wPosition.xyz;
actorCoord=sunMatrix*wPosition;
`
const response=`
vec4 fRadiance=radianceField;
float fSky=fRadiance.g;
float fAo=fRadiance.r;
float fBounce=fRadiance.a;
float fVis=visibilityNow();
float selfShade=contactShadow();
reflectedLight.indirectDiffuse*=selfShade;
reflectedLight.directDiffuse*=selfShade;
float fSolar=mix(.32,1.,smoothstep(.0,.92,fRadiance.b));
float fFloor=mix(.2,1.,pow(fAo,1.15));
vec3 fAmbient=mix(vec3(.46,.39,.36),vec3(.95,1.,1.08),fSky);
fAmbient+=fBounce*vec3(.28,.27,.28);
reflectedLight.indirectDiffuse*=fAmbient*fFloor*mix(.67,1.,fVis);
reflectedLight.indirectSpecular*=mix(.23,1.,fAo)*mix(.44,1.,fSky);
reflectedLight.directDiffuse*=mix(vec3(.24,.29,.39),vec3(1.),fVis)*fSolar;
reflectedLight.directSpecular*=fVis*fSolar*fFloor;
#ifdef CARVED_BASE
 // Bounce off the snow banks immediately below the carved platform.
 float fromGround=1.-.6*dot(normal,mat3(viewMatrix)*vec3(0.,1.,0.));
 reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.46,.45,.42)*fromGround*(.41+.59*fAo);
 reflectedLight.indirectSpecular*=1.22;
#endif
`
const actorResponse=`
float fVis=visibilityNow();
float fSky=radianceField.g;
reflectedLight.indirectDiffuse*=mix(vec3(.55,.565,.6),vec3(1.04,1.065,1.10),fSky)*mix(.78,1.,fVis);
reflectedLight.indirectSpecular*=.55+.45*fSky;
reflectedLight.directDiffuse*=mix(.55,1.,fVis)*(.64+.36*radianceField.b);
reflectedLight.directSpecular*=mix(.25,1.,fVis);
`
function connect(mat,key,apply){
 const before=mat.onBeforeCompile,base=mat.customProgramCacheKey()
 mat.customProgramCacheKey=()=>base+'|'+key
 mat.onBeforeCompile=function(shader,renderer){before.call(this,shader,renderer);apply(shader)}
 return mat
}

export function lighting(s){
 const bank=all.get('l'),data=bank.data
 const bytes=bank.get(data.tex),pix=new Uint8Array(Math.ceil(bytes.length/8192)*8192)
 pix.set(bytes)
 const atlas=new T.DataTexture(pix,2048,pix.length/8192,T.RGBAFormat)
 atlas.minFilter=atlas.magFilter=T.NearestFilter;atlas.needsUpdate=true
 const size=2048
 const depth=new T.DepthTexture(size,size,T.UnsignedIntType)
 depth.minFilter=depth.magFilter=T.LinearFilter
 depth.compareFunction=T.LessEqualCompare
 const buffer=new T.WebGLRenderTarget(size,size,{depthTexture:depth,depthBuffer:true,stencilBuffer:false,generateMipmaps:false})
 const ortho=new T.OrthographicCamera(-1700,1700,1700,-1700,1500,9800)
 const transform=new T.Matrix4(),bias=new T.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1)
 const a=Array.from({length:6},()=>new T.Vector4(0,0,-999,1)),b=a.map(z=>z.clone())
 const common={contactA:{value:a},contactB:{value:b},sunMatrix:{value:transform},actorsDepth:{value:depth},actorTexel:{value:new T.Vector2(1/size,1/size)}}
 const override=new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide})
 override.onBeforeCompile=influences
 s.renderer.initRenderTarget(buffer)
 const sunDir=view(v(-.51,.75,.44)).normalize(),right=v().crossVectors(v(0,1),sunDir).normalize(),up=v().crossVectors(sunDir,right).normalize()
 ortho.layers.set(2)
 function shadow(c){
  const {renderer,scene}=s
  const center=view(c.p.p.clone().lerp(c.e.p,clamp(870/Math.max(c.gap,1),0,.48)))
  center.y+=185
  const span=clamp(850+c.gap*.55,1200,2460)
  const extent=Math.ceil(span/128)*128
  const step=extent*2/size
  if(extent!==ortho.right){
   ortho.left=ortho.bottom=-extent;ortho.right=ortho.top=extent;ortho.updateProjectionMatrix()
  }
  for(let axis of [right,up]){
   let x=center.dot(axis);center.addScaledVector(axis,Math.round(x/step)*step-x)
  }
  ortho.position.copy(center).addScaledVector(sunDir,5700);ortho.lookAt(center)
  ortho.updateMatrixWorld(true)
  transform.copy(bias).multiply(ortho.projectionMatrix).multiply(ortho.matrixWorldInverse)
  scene.overrideMaterial=override
  const update=renderer.shadowMap.autoUpdate
  renderer.shadowMap.autoUpdate=false;renderer.setRenderTarget(buffer)
  renderer.render(scene,ortho)
  renderer.setRenderTarget(null);scene.overrideMaterial=null
  renderer.shadowMap.autoUpdate=update
 }
 function probe(unit){
  let point=unit.p
  const qx=clamp((point.x+1200)/120,0,69.999),qy=clamp((point.y+2580)/120,0,42.999),qz=clamp((point.z+343)/120,0,18.999)
  const x=Math.floor(qx),y=Math.floor(qy),z=Math.floor(qz)
  const a=unit.rig.shade
  a.set(0,0,0,0)
  for(let j=0;j<8;j++){
   let i=x+(j&1),h=y+((j>>1)&1),k=z+(j>>2)
   const off=4*(data.probes+(i*44+h)*20+k)
   const w=(1-Math.abs(qx-i))*(1-Math.abs(qy-h))*(1-Math.abs(qz-k))/255
   a.x+=pix[off]*w;a.y+=pix[off+1]*w;a.z+=pix[off+2]*w;a.w+=pix[off+3]*w
  }
 }
 function actor(rig){
  rig.shade=new T.Vector4(1,1,1,0)
  for(let o of [rig.body,...rig.gear||[]])o.layers.enable(2)
  for(let mat of rig.mat)connect(mat,'body',shader=>{
   Object.assign(shader.uniforms,common,{probeLight:{value:rig.shade}})
   shader.vertexShader=projection+'uniform vec4 probeLight;\n'+shader.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\n'+afterVertex+'actorCoord.z-=.00052; radianceField=probeLight;')
   shader.fragmentShader=header+shader.fragmentShader.replace('#include <aomap_fragment>','#include <aomap_fragment>\n'+actorResponse)
  })
 }
 function surface(mat,kind='base',offset=0){
  const inst=kind==='base'||kind==='fine',fine=kind==='fine'||kind==='snow'
  return connect(mat,kind,shader=>{
   Object.assign(shader.uniforms,common,{visibilityField:{value:atlas},fieldBase:{value:offset}})
   shader.vertexShader=projection+'uniform highp sampler2D visibilityField;\n'+
    (inst?'attribute float sampleIndex;':'uniform int fieldBase;')+(fine?'attribute float referencePoint;':'')+'\n'+
    shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n'+afterVertex+
    'actorCoord.z-=.00014; int indexField='+(inst?'int(sampleIndex+.25)':'fieldBase')+'+'+(fine?'int(referencePoint+.25)':'gl_VertexID')+
    '; radianceField=texelFetch(visibilityField,ivec2(indexField & 2047,indexField >> 11),0);')
   shader.fragmentShader=header+shader.fragmentShader.replace('#include <aomap_fragment>','#include <aomap_fragment>\n'+response+(inst?`
    vec3 nSurface=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));
    float upNormal=clamp(dot(normal,nSurface),0.,1.);
    float cover=smoothstep(.04,.69,fSky);
    vec3 natural=mix(vec3(.58,.47,.412),vec3(.724,.71,.70),cover);
    vec3 lit=mix(natural,vec3(.94,.92,.89),upNormal*upNormal*cover);
    reflectedLight.indirectDiffuse*=lit;
    reflectedLight.directDiffuse*=lit;
    reflectedLight.directSpecular*=mix(.37,.89,cover);
    reflectedLight.indirectSpecular*=.53;
    ` : ''))
    .replace('#include <lights_physical_fragment>',`
      if(any(equal(floatBitsToUint(normal)&uvec3(0x7f800000u),uvec3(0x7f800000u)))||length(normal)<.05)normal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
      if(any(equal(floatBitsToUint(normal)&uvec3(0x7f800000u),uvec3(0x7f800000u))))normal=vec3(0.,0.,1.);
      #include <lights_physical_fragment>
    `).replace('#include <opaque_fragment>',`
     if(any(equal(floatBitsToUint(outgoingLight)&uvec3(0x7f800000u),uvec3(0x7f800000u))))outgoingLight=diffuseColor.rgb*.48;
     #include <opaque_fragment>
    `)
  })
 }
 function draw(c){
  probe(c.p);probe(c.e)
  let i=0
  for(let unit of [c.p,c.e]){
   for(let info of Object.values(unit.feet)){
    const {a:heel,b:toe,gain}=info
    if(heel&&toe&&i<6){
     a[i].set(heel.x,heel.y,heel.z,unit===c.p?1/206:1/490)
     b[i].set(toe.x,toe.y,toe.z,gain)
     i++
    }
   }
  }
  // Animation has updated the joints. Other moving nodes are shared by both views.
  s.scene.updateMatrixWorld()
  s.scene.matrixWorldAutoUpdate=false
  shadow(c)
  if(s.lens)s.lens.draw();else s.renderer.render(s.scene,s.camera)
  s.scene.matrixWorldAutoUpdate=true
 }
 return {data,actor,draw,surface,depth,ortho}
}

