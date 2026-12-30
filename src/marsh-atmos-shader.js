// Transport local Niagara card data into the two native render paths. The
// instance buffer carries the pose, source UVs and RGBA instead of a TRS matrix.
import * as T from 'three'

const vertexBody=`
 vec3 right=normalize(vec3(mv[0].x,mv[1].x,mv[2].x));
 vec3 up=normalize(vec3(mv[0].y,mv[1].y,mv[2].y));
 float roll=shape.z;
 vec2 heading=vec2(dot(right,travel),dot(up,travel));
 if(dot(heading,heading)>.00001){roll+=atan(-heading.x,heading.y);}
 if(tint.w==6.){right=vec3(1.,0.,0.);up=vec3(0.,0.,1.);}
 float sn=sin(roll);
 float cs=cos(roll);
 vec2 corner=(uv-vec2(.5,1.-shape.w))*shape.xy;
 vec3 wp=origin.xyz+right*(corner.x*cs-corner.y*sn)+up*(corner.x*sn+corner.y*cs);
 vec4 clip=proj*mv*vec4(wp,1.);
 vec2 cell=rect.zw/tile.yz;
 vec2 card=vec2(uv.x,1.-uv.y);
 vec2 local=mix(vec2(.022),vec2(.978),card);
 float f0=floor(tile.x);
 float f1=f0+1.;
 vec2 uv0=rect.xy+(local+floor(fract(vec2(f0,floor(f0/tile.y))/tile.yz)*tile.yz+vec2(.001)))*cell;
 vec2 uv1=rect.xy+(local+floor(fract(vec2(f1,floor(f1/tile.y))/tile.yz)*tile.yz+vec2(.001)))*cell;
 vec4 coords=vec4(uv0,uv1);
 vec4 info=vec4(card,fract(tile.x),tint.w);
 vec4 rgba=vec4(tint.xyz,origin.w);
 if(tint.w>=3.&&tint.w<=4.&&dot(mv[3].xyz,mv[1].xyz)>0.){rgba.a*=-1.;}
`
const fragBody=`
 vec4 a=lookup(coords.xy);
 vec4 b=lookup(coords.zw);
 vec4 sheet=mix(a,b,info.z);
 float role=floor(info.w+.5);
 float crest=step(7.5,role);
 role-=8.*crest;
 float alpha=sheet.a*abs(rgba.a);
 vec3 rgb=rgba.rgb;
 if(role==1.){
  alpha*=.910092;
  rgb*=vec3(.97,1.,.9961);
 }
 if(role==2.){rgb*=sheet.rgb;}
 if(role==3.){
  vec4 veil=mix(glow(coords.xy),glow(coords.zw),info.z);
  vec3 linear=mix(sheet.rgb/12.92,pow((sheet.rgb+vec3(.055))/1.055,vec3(2.4)),step(vec3(.04045),sheet.rgb));
  rgb*=pow(max(linear,veil.rgb*.18),vec3(.8));
  alpha=pow(sheet.a,1.5)*abs(rgba.a);
  alpha=max(alpha,veil.a*abs(rgba.a)*.0625);
 }
 if(role==4.){
  vec2 xy=info.xy*2.-vec2(1.);
  alpha*=max(0.,1.-dot(xy,xy))*sheet.r;
 }
 if(role==5.){rgb*=sheet.rgb;}
 if(role==7.){alpha*=sheet.r;}
 if(crest>.5&&role==1.){
  // M_WaterImpact_0Strand1_Inst is unlit. Preserve its spark mask and
  // compress Spec Brightness into the same linear range as the water.
  float shine=250.*pow(max(sheet.r,0.),4.);
  rgb=mix(rgb,vec3(1.),.73)+vec3(shine/(1.+shine));
 }else if(crest>.5&&role==2.){
  float glint=200.*pow(max(sheet.r,0.),4.);
  rgb+=vec3(glint/(1.+glint));
 }else if(role<2.5||role>5.5){
  // Water is lit spray. At the shoreline its three-metre contact fade
  // keeps a view-facing card from painting a bright disc over the basin.
  float contact=smoothstep(-.015,3.,altitude);
  float exposed=smoothstep(8.,28.,altitude);
  alpha*=mix(.16,.56,exposed)*contact;
  rgb*=mix(vec3(.14,.18,.19),vec3(.72,.84,.91),exposed);
 }
 if(rgba.a<0.){alpha*=.018;}
 if(altitude<-.015||alpha<.001){discard;}
 vec4 pixel=vec4(rgb,min(alpha,1.));
`
const glFields=`
 varying vec4 vCoords,vInfo,vRGBA;
 varying float vAltitude;
`
const vertexShader=glFields+`
 attribute vec3 travel,tile;
 void main(){
  mat4 mv=modelViewMatrix,proj=projectionMatrix;
  vec4 origin=instanceMatrix[0],shape=instanceMatrix[1],rect=instanceMatrix[2],tint=instanceMatrix[3];
  ${vertexBody}
  gl_Position=clip;
  vAltitude=wp.y;
  vCoords=coords;
  vInfo=info;
  vRGBA=rgba;
 }
`
const fragmentShader=glFields+`
 uniform sampler2D imageBank;
 vec4 lookup(vec2 q){return texture2D(imageBank,q);}
 vec4 glow(vec2 q){return textureLod(imageBank,q,4.);}
 void main(){
  vec4 coords=vCoords,info=vInfo,rgba=vRGBA;
  float altitude=vAltitude;
  ${fragBody}
  gl_FragColor=pixel;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }
`
// These expression-level substitutions match ice-shaders.js. Emit explicit
// bindings here because the particle pass does not sample terrain shadows.
const wg=s=>s.replace(/\b(?:vec[234]|float) (\w+)=/g,'var $1=').replace(/\b(vec[234])\(/g,'$1f(').replace(/\batan\(/g,'atan2(')
const varying=`
 struct Out {
  @builtin(position) pos:vec4f,
  @location(0) coords:vec4f,
  @location(1) info:vec4f,
  @location(2) rgba:vec4f,
  @location(3) altitude:f32,
 };
`
const vertex={
 vert:true,bytes:144,textures:[],
 attrs:[[0,'uv','vec2',null],[1,'travel','vec3',null],[2,'tile','vec3',null],...[0,1,2,3].map(i=>[i+3,'instanceMatrix','mat4',i])],
 table:[['modelViewMatrix','mat4',0,0],['projectionMatrix','mat4',16,0],['clipToTexture','float',32,0]],
 code:varying+`
 struct Transform {mv:mat4x4f,proj:mat4x4f,flip:f32};
 @group(0) @binding(0) var<uniform> frame:Transform;
 @vertex fn main(@location(0) uv:vec2f,@location(1) travel:vec3f,@location(2) tile:vec3f,
   @location(3) origin:vec4f,@location(4) shape:vec4f,@location(5) rect:vec4f,@location(6) tint:vec4f)->Out{
  let mv=frame.mv;
  let proj=frame.proj;
  ${wg(vertexBody)}
  return Out(vec4f(clip.x,clip.y*frame.flip,(clip.z+clip.w)*.5,clip.w),coords,info,rgba,wp.y);
 }
`
}
const fragment={
 vert:false,bytes:16,attrs:[],table:[],textures:[[0,'imageBank','sampler2D',true]],
 code:varying+`
 @group(2) @binding(0) var imageBank:texture_2d<f32>;
 @group(2) @binding(1) var bankSampler:sampler;
 fn lookup(q:vec2f)->vec4f {return textureSample(imageBank,bankSampler,q);}
 fn glow(q:vec2f)->vec4f {return textureSampleLevel(imageBank,bankSampler,q,4.);}
 @fragment fn main(i:Out)->@location(0) vec4f{
  let coords=i.coords;
  let info=i.info;
  let rgba=i.rgba;
  let altitude=i.altitude;
  ${wg(fragBody)}
  return pixel;
 }
`
}
export function atmosphereMaterial(image){
 const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:{imageBank:{value:image}},transparent:true,
  depthTest:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true})
 material.name='marsh-atmos'
 material.icePass=[vertex,fragment]
 return material
}
