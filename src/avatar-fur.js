import * as T from 'three'

// Solid ribbons and masked face cards are different components in the Born set.
// Keep the original path, widths and tangents. Resolve subpixel coverage in
// view space and encode the undirected strand angle for the existing lens.
const vOut=`
struct Ribbon {
 @builtin(position) pos:vec4f,
 @location(0) st:vec2f,
 @location(1) @interpolate(perspective,centroid) tangent:vec3f,
 @location(2) @interpolate(perspective,centroid) normal:vec3f,
 @location(3) @interpolate(perspective,centroid) state:vec3f,
 @location(4) @interpolate(perspective,centroid) screen:vec2f,
 @location(5) @interpolate(perspective,centroid) towardsEye:vec3f
};`
const attributes=['position','normal','uv','skinIndex','skinWeight','extraSkin','hairBend','hairEdge']
const transform={
 vert:true,bytes:336,textures:[[0,'boneTexture','sampler2D',false]],
 attrs:attributes.map((a,i)=>[i,a,['vec3','vec3','vec2'][i]||'vec4',null]),
 table:[['modelViewMatrix','mat4',0,0],['projectionMatrix','mat4',16,0],['bindMatrix','mat4',32,0],['bindMatrixInverse','mat4',48,0],['viewMatrix','mat4',64,0],['pixelStep','vec2',80,0],['clipToTexture','float',82,0],['card','float',83,0]],
 code:vOut+`
 struct Transforms { mv:mat4x4f, proj:mat4x4f, bind:mat4x4f, inv:mat4x4f, camera:mat4x4f, stepXY:vec2f, flip:f32, card:f32 };
 @group(0) @binding(0) var<uniform> u:Transforms;
 @group(1) @binding(0) var joints:texture_2d<f32>;
 fn matrix(i:u32)->mat4x4f{
  let size=textureDimensions(joints,0).x;
  let loc=vec2i(vec2u(i*4u%size,i*4u/size));
  return mat4x4f(textureLoad(joints,loc,0),textureLoad(joints,loc+vec2i(1,0),0),
                 textureLoad(joints,loc+vec2i(2,0),0),textureLoad(joints,loc+vec2i(3,0),0));
 }
 @vertex fn main(@location(0) pos:vec3f,@location(1) normal:vec3f,@location(2) uv:vec2f,
 @location(3) bi:vec4u,@location(4) weight:vec4f,@location(5) extra:vec4u,@location(6) bend:vec4f,@location(7) edge:vec4f)->Ribbon{
  var out:Ribbon;
  var skin=matrix(bi.x)*weight.x;
  if(weight.y>0.){skin+=matrix(bi.y)*weight.y;}
  if(weight.z>0.){skin+=matrix(bi.z)*weight.z;}
  if(weight.w>0.){skin+=matrix(bi.w)*weight.w;}
  let tail=vec2f(extra.zw)/65535.;
  skin=skin*(1.-tail.x-tail.y);
  if(extra.z>0u){skin+=matrix(extra.x)*tail.x;}
  if(extra.w>0u){skin+=matrix(extra.y)*tail.y;}
  let local=u.mv*u.inv*skin*u.bind;
  var P=local*vec4f(pos,1.);
  let T=normalize((local*vec4f(bend.xyz,0.)).xyz+vec3f(0.,1.e-7,0.));
  let N=normalize((local*vec4f(normal,0.)).xyz+vec3f(0.,0.,1.e-7));
  let invView=transpose(mat3x3f(u.camera[0].xyz,u.camera[1].xyz,u.camera[2].xyz));
  out.tangent=invView*T;
  out.normal=invView*N;
  out.st=uv;
  out.state=vec3f(bend.w,abs(edge.w),0.);
  out.screen=T.xy;
  out.towardsEye=invView*(-P.xyz);
  if(u.card<.5&&edge.w!=0.){
   let off=(local*vec4f(edge.xyz*.18,0.)).xyz;
   let width=length(off);
   let center=P.xyz-off;
   let pixel=max(.00001,-center.z*u.stepXY.y/u.proj[1].y);
   let lateral=normalize(cross(T,normalize(-center))+vec3f(1.e-7,0.,0.));
   let taper=smoothstep(0.,.32,abs(edge.w));
   let halfWidth=max(.0001,max(width,min(width*1.55,pixel*.41))*mix(.54,1.,taper));
   let paired=lateral*sign(edge.w)*halfWidth;
   P=vec4f(center+paired,1.);
   out.state.z=width/max(.00001,halfWidth);
  }
  let clip=u.proj*P;
  out.pos=vec4f(clip.x,clip.y*u.flip,(clip.z+clip.w)*.5,clip.w);
  return out;
 }`
}
// The scene sun, local shelter and hemisphere drive the fibre lobes. Face
// coverage and strand IDs share UV0, while their occlusion comes from UV1.
const common=`
 vec3 T=normalize(strandDir);
 vec3 N=normalize(strandNormal);
 float axial=dot(T,solarDir);
 float ribbon=sqrt(max(0.,1.-axial*axial));
 float incidence=max(0.,dot(N,solarDir));
 float exposure=clamp(state.x,0.,1.);
 float occlusion=mix(1.,min(1.,exposure+sheen.z),sheen.w);
 vec3 sky=mix(groundFlux,skyFlux,clamp(.5+.5*N.y,0.,1.));
 vec3 fill=sky*mix(.54,1.,shelter.g)*occlusion;
 vec3 ray=solarFlux*((.55+.45*shelter.b)*ribbon*incidence);
 vec3 lighting=(fill+ray*sqrt(occlusion))*.31830988618;
 vec2 axis=screenDir*sign(screenDir.y+.0000001);
 `
const shading=` // Kajiya-Kay longitudinal response with the two source shifts. The
 // specular strengths of the base instance stay disabled. Use the normal
 // variation and the material family's separate view-dependent highlight.
 vec3 V=normalize(towardsEye);
 vec3 H=normalize(solarDir+V);
 float normalTerm=clamp(dot(N,H),0.,1.);
 float facing=clamp(dot(N,V),0.,1.);
 float direction=dot(T,H);
 float skyReflect=1.-abs(dot(T,V));
 float gg=pow(max(0.,skyReflect),3.);
 float shift=(variation-.5)*.24+(normalMap-.5)*.11;
 float a1=dot(normalize(T+N*(cuticle.x+shift)),H);
 float a2=dot(normalize(T+N*(cuticle.y+shift)),H);
 float glint=pow(max(0.,1.-a1*a1),.5*cuticle.z);
 float soft=pow(max(0.,1.-a2*a2),.5*cuticle.w);
 float scatter=pow(max(0.,1.-direction*direction),.5/sheen.y/sheen.y);
 float diffuseRoll=pow(normalTerm,2.);
 float front=clamp(.28+incidence*.72,0.,1.);
 float volume=clamp(exposure*exposure*1.65,.21,1.);
 vec3 direct=solarFlux*(.08*front*volume);
 vec3 skyTerm=sky*(.0028+.004*gg)*(.4+.6*exposure);
 float broad=diffuseRoll*(.032*scatter+.012);
 float highlight=(glint*.154+soft*.081)*(.32+.68*normalTerm);
 vec3 reflection=hue.rgb/max(.001,hue.g);
 float graze=pow(max(0.,1.-facing),4.);
 vec3 sheenRGB=(direct*(broad+highlight)+skyTerm*(.62+.62*normalTerm+graze*.5))*reflection*sheen.x;
`
const fibre=`
 vec3 tone=sampleDiffuse(st).rgb;

 float edgeGain=mix(.92,1.,clamp(state.z,0.,1.));
 vec3 colour=hue.rgb*tone*hue.a*lighting*edgeGain*mix(.84,1.16,variation)*mix(.86,1.14,normalMap)+sheenRGB*edgeGain;
 float alpha=.58+.08912677*atan(axis.x,max(.00001,axis.y));
 `
const card=`
 vec4 mask=sampleDiffuse(st);
 float a=mask.a;
 float id=mask.r;
 float edge=max(.075,.75*fwidth(a));
 float alpha=smoothstep(clipValue-edge,clipValue+edge,a);
 vec3 colour=hue.rgb*hue.a*lighting*mix(.107,.214,id)+sheenRGB*.74;
 if(alpha<.015){discard;}
 `
const inputs=`
 varying vec2 st;
 varying vec3 strandDir;
 varying vec3 strandNormal;
 varying vec3 state;
 varying vec2 screenDir;
 varying vec3 towardsEye;
`
const vertexShader=inputs+`
 #include <skinning_pars_vertex>
 attribute vec4 extraSkin,hairBend,hairEdge;
 uniform vec2 pixelStep;
 uniform float card;
 void main(){
  mat4 skin=getBoneMatrix(skinIndex.x)*skinWeight.x+getBoneMatrix(skinIndex.y)*skinWeight.y
      +getBoneMatrix(skinIndex.z)*skinWeight.z+getBoneMatrix(skinIndex.w)*skinWeight.w;
  vec2 tail=extraSkin.zw/65535.;
  skin*=1.-tail.x-tail.y;
  if(tail.x>0.)skin+=getBoneMatrix(extraSkin.x)*tail.x;
  if(tail.y>0.)skin+=getBoneMatrix(extraSkin.y)*tail.y;
  mat4 basis=modelViewMatrix*bindMatrixInverse*skin*bindMatrix;
  vec4 P=basis*vec4(position,1.);
  vec3 T=normalize(mat3(basis)*hairBend.xyz+vec3(0.,1.e-7,0.));
  vec3 N=normalize(mat3(basis)*normal+vec3(0.,0.,1.e-7));
  mat3 back=transpose(mat3(viewMatrix));
  strandDir=back*T;
  strandNormal=back*N;
  screenDir=T.xy;
  towardsEye=back*(-P.xyz);
  st=uv;
  state=vec3(hairBend.w,abs(hairEdge.w),0.);
  if(card<.5&&hairEdge.w!=0.){
   vec3 off=mat3(basis)*(hairEdge.xyz*.18);
   float width=length(off);
   vec3 center=P.xyz-off;
   float pixel=max(.00001,-center.z*pixelStep.y/projectionMatrix[1].y);
   vec3 lateral=normalize(cross(T,normalize(-center))+vec3(1.e-7,0.,0.));
   float taper=smoothstep(0.,.32,abs(hairEdge.w));
   float halfWidth=max(.0001,max(width,min(width*1.55,pixel*.41))*mix(.54,1.,taper));
   P=vec4(center+lateral*sign(hairEdge.w)*halfWidth,1.);
   state.z=width/max(.00001,halfWidth);
  }
  gl_Position=projectionMatrix*P;
 }`
function make(isCard){
 const names=isCard?['Diffuse']:['Diffuse','Norm','Scatter']
 const textures=names.map((k,i)=>[2*i,'tex'+k,'sampler2D',true])
 let gl=inputs+`
  uniform vec3 solarDir,solarFlux,skyFlux,groundFlux;
  uniform vec4 hue,shelter,cuticle,sheen;
  uniform float clipValue;
 `,wg=vOut+`
 struct Params { solarDir:vec3f, clipValue:f32, solarFlux:vec3f, skyFlux:vec3f, groundFlux:vec3f, hue:vec4f, shelter:vec4f,cuticle:vec4f,sheen:vec4f };
 @group(0) @binding(1) var<uniform> u:Params;
 `
 names.forEach((k,i)=>{
  gl+='uniform sampler2D tex'+k+';\nvec4 sample'+k+'(vec2 uv){return texture2D(tex'+k+',uv);}\n'
  wg+='@group(2) @binding('+2*i+') var t'+k+':texture_2d<f32>; @group(2) @binding('+(2*i+1)+') var s'+k+':sampler;\n'
  wg+='fn sample'+k+'(uv:vec2f)->vec4f{return textureSample(t'+k+',s'+k+',uv);}\n'
 })
 const base=isCard?' float variation=sampleDiffuse(st).r;float normalMap=.5;\n':' float variation=sampleScatter(st).b;float normalMap=sampleNorm(st).x;\n'
 const code=common+base+shading+(isCard?card:fibre)
 gl+='void main(){\n'+code+'gl_FragColor=vec4(colour,alpha);\n}'
 wg+=`@fragment fn main(input:Ribbon)->@location(0) vec4f{
  let towardsEye=input.towardsEye;let cuticle=u.cuticle;let sheen=u.sheen;
  let strandDir=input.tangent;let strandNormal=input.normal;
  let screenDir=input.screen;let st=input.st;let state=input.state;
  let solarDir=u.solarDir;let solarFlux=u.solarFlux;let skyFlux=u.skyFlux;
  let groundFlux=u.groundFlux;let hue=u.hue;let shelter=u.shelter;let clipValue=u.clipValue;
 `+code.replace(/\b(?:vec[234]|float) (\w+)=/g,'let $1=').replace(/\batan\(/g,'atan2(')+
 'return vec4f(colour,alpha);}'
 const fragment={vert:false,bytes:128,code:wg,textures,
  table:[['solarDir','vec3',0,0],['clipValue','float',3,0],['solarFlux','vec3',4,0],['skyFlux','vec3',8,0],['groundFlux','vec3',12,0],['hue','vec4',16,0],['shelter','vec4',20,0],['cuticle','vec4',24,0],['sheen','vec4',28,0]]}
 return {gl,pair:[transform,fragment]}
}
const passes=[make(false),make(true)]
export function hairLayer(rig,s,tint,maps,[brightness,clipValue,isCard]){
 const pass=passes[isCard]
 const hemi=s.scene.children.find(o=>o.isHemisphereLight),sol=s.sun
 const light=(color,intensity)=>new T.Vector3(color.r,color.g,color.b).multiplyScalar(intensity)
 const uniforms={
  solarDir:{value:new T.Vector3()},solarFlux:{value:light(sol.color,sol.intensity)},
  skyFlux:{value:light(hemi.color,hemi.intensity)},groundFlux:{value:light(hemi.groundColor,hemi.intensity)},
  shelter:{value:rig.shade},hue:{value:new T.Vector4(...tint,brightness)},clipValue:{value:clipValue},
  cuticle:{value:new T.Vector4(.1,.813298,1000,100)},sheen:{value:new T.Vector4(1,.35,isCard?.75:0,isCard?1:.9)},
  card:{value:isCard},texDiffuse:{value:maps[0]},texNorm:{value:maps[1]},texScatter:{value:maps[2]}
 }
 if(!s.renderer.native)uniforms.pixelStep={value:new T.Vector2(2/1440,2/810)}
 const m=new T.ShaderMaterial({vertexShader,fragmentShader:pass.gl,uniforms,side:T.DoubleSide,
  transparent:false,depthWrite:true,alphaToCoverage:!!isCard,forceSinglePass:true})
 m.icePass=pass.pair
 m.refreshHair=()=>{
  uniforms.solarDir.value.copy(sol.position).sub(sol.target.position).normalize()
  uniforms.skyFlux.value.set(hemi.color.r,hemi.color.g,hemi.color.b).multiplyScalar(hemi.intensity)
  uniforms.groundFlux.value.set(hemi.groundColor.r,hemi.groundColor.g,hemi.groundColor.b).multiplyScalar(hemi.intensity)
  uniforms.solarFlux.value.set(sol.color.r,sol.color.g,sol.color.b).multiplyScalar(sol.intensity)
 }
 m.refreshHair()
 if(!s.renderer.native)m.onBeforeRender=r=>{const frame=r.getRenderTarget()??r.domElement;uniforms.pixelStep.value.set(2/frame.width,2/frame.height)}
 return m
}
