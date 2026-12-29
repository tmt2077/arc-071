import * as T from 'three'
import {alpine,fieldLookup} from './ice-alpine.js'

// One set of surface expressions drives the native GPU and GL backends.
// Coordinates used in the material expressions are in metres.
const glVaryings=`
 varying vec2 st;
 varying vec3 p;
 varying vec3 N;
 varying vec4 sunUV;
 varying vec3 clipUV;`
const vertexGL=glVaryings+`
 uniform mat4 sunMatrix;
 void main(){
  vec4 q=instanceMatrix*vec4(position,1.);
  vec4 wp=modelMatrix*q;
  vec3 a=instanceMatrix[0].xyz,b=instanceMatrix[1].xyz,c=instanceMatrix[2].xyz;
  N=normalize(normal.x*a/max(dot(a,a),.000001)+normal.y*b/max(dot(b,b),.000001)+normal.z*c/max(dot(c,c),.000001));
  p=wp.xyz*.01;
  st=uv;
  sunUV=sunMatrix*wp;
  gl_Position=projectionMatrix*modelViewMatrix*q;
  clipUV=gl_Position.xyw;
 }`
const varyings=`
 struct Varyings {
  @builtin(position) pos:vec4f,
  @location(0) st:vec2f, @location(1) p:vec3f, @location(2) N:vec3f,
  @location(3) sunUV:vec4f, @location(4) clipUV:vec3f
 };`
const vertexGPU={
 vert:true,textures:[],bytes:272,
 attrs:[[0,'position','vec3',null],[1,'uv','vec2',null],[2,'normal','vec3',null],...[0,1,2,3].map(i=>[i+3,'instanceMatrix','mat4',i])],
 table:[['modelMatrix','mat4',0,0],['modelViewMatrix','mat4',16,0],['projectionMatrix','mat4',32,0],['sunMatrix','mat4',48,0],['clipToTexture','float',64,0]],
 code:varyings+`
 struct Transform {
  model:mat4x4f, mv:mat4x4f, proj:mat4x4f, sun:mat4x4f, flip:f32
 };
 @group(0) @binding(0) var<uniform> u:Transform;
 @vertex fn main(@location(0) position:vec3f, @location(1) uv:vec2f,
   @location(2) normal:vec3f, @location(3) c0:vec4f, @location(4) c1:vec4f,
   @location(5) c2:vec4f,@location(6) c3:vec4f)->Varyings {
  let q=mat4x4f(c0,c1,c2,c3)*vec4f(position,1.);
  let wp=u.model*q;
  let a=c0.xyz;
  let b=c1.xyz;
  let c=c2.xyz;
  var o:Varyings;
  o.N=normalize(normal.x*a/max(dot(a,a),.000001)+normal.y*b/max(dot(b,b),.000001)+normal.z*c/max(dot(c,c),.000001));
  o.p=wp.xyz*.01;
  o.st=uv;
  o.sunUV=u.sun*wp;
  let clip=u.proj*u.mv*q;
  o.pos=vec4f(clip.x,clip.y*u.flip,(clip.z+clip.w)*.5,clip.w);
  o.clipUV=clip.xyw;
  return o;
 }`
}
const lighting=`
 vec2 locationUV=(p.xz-p.y*sunSlope)/160.+vec2(.5);
 vec2 ht=sampleTerrain(locationUV).rg;
 float delta=dot(ht,vec2(255.,65280.))-p.y*100.;
 float border=1.-smoothstep(.487,.499,max(abs(locationUV.x-.5),abs(locationUV.y-.5)));
 float sunlit=1.-border*smoothstep(13.,47.,delta);
 vec3 coord=sunUV.xyz/sunUV.w;
 float people=1.;
 if(max(max(abs(coord.x-.5),abs(coord.y-.5)),abs(coord.z-.5))<.498){
  vec2 px=actorTexel*1.24;
  people=.25*(testDepth(coord.xy+px,coord.z-.00046)+testDepth(coord.xy-px,coord.z-.00046)+testDepth(coord.xy+vec2(px.x,-px.y),coord.z-.00046)+testDepth(coord.xy+vec2(-px.x,px.y),coord.z-.00046));
 }
 float lightFactor=sunlit*people;
`
const rock=`
 vec3 atEye=cameraPosition*.01;
 vec3 ray=p-atEye;
 float distM=length(ray);
 vec3 faceN=normalize(N);
 vec2 rockUV=p.xz+vec2(.41,.86)*p.y;
 float rough=sampleGrain(rockUV*.0071).r;
 float dry=sampleGrain(rockUV*.021).r;
 float grain=sampleGrain(rockUV*.102).r;
 vec3 albedo=sampleBase(st).rgb;
 float leaf=sampleLeaf(st).g;
 vec2 bump=sampleBump(st).rg-vec2(.5);
 float broad=sampleGrain((p.xy+vec2(p.z*.17))*.00068).r;
 vec2 skyDirection=normalize(ray).xy;
 float haze=sampleMist(vec2(.5+skyDirection.x*.69,.83-1.96*skyDirection.y)).r;
 if((atEye.y<0.&&p.y<-.02)||(biome.y>.5&&leaf<.4)){discard;}
 float graininess=(rough+dry-.94)*.41+(grain-.45)*.55+dot(bump,vec2(.77,-.53))*biome.w;
 float cover=smoothstep(props.x,props.x+props.y,faceN.y+graininess)*props.z;
 vec3 bare=mix(vec3(.132,.145,.16),albedo*albedo*1.12,biome.x);
 vec3 stone=mix(bare,vec3(.75,.773,.83)*(.84+.16*bare.r),cover);
 vec3 L=normalize(vec3(sunSlope.x,1.,sunSlope.y));
 float nl=clamp(dot(faceN,L)+dot(bump,vec2(.44,-.36))*biome.z,0.,1.);
 vec3 indirect=vec3(.406,.48,.582)*(.80+.2*faceN.y);
 vec3 lit=stone*(indirect+vec3(1.56,1.63,1.735)*nl*lightFactor)*props.w;
 float farMix=smoothstep(58.,455.,distM);
 float high=exp(-max(p.y,0.)/(112.+32.*broad));
 float bankMist=(.15+.32*haze)*(1.-smoothstep(.08,.36,abs(skyDirection.y-.082)+.07*broad));
 float mist=clamp(.019+distM*.00014+farMix*(.04+.39*high+.155*broad-.105*smoothstep(.1,.57,abs(skyDirection.x))+bankMist),0.,.91);
 vec3 tint=mix(vec3(.213,.282,.394),vec3(.416,.486,.626),high);
 float lum=dot(lit,vec3(.2126,.7152,.0722));
 vec3 alpine=mix(vec3(lum),lit,.39)*vec3(.847,.905,1.);
 vec3 col=mix(mix(lit,alpine,farMix),tint,mist);
 vec4 resultColor=vec4(col,1.);
`
const ice=`
 vec3 eye=cameraPosition*.01-p;
 vec2 a=st*props.x;
 vec4 g=sampleBase(a);
 vec4 response=sampleRelief(a*1.13);
 float depth=pow(max(.001,response.a),biome.x);
 vec2 parallax=normalize(eye).xz*(depth-detail.y)*biome.w;
 vec4 c=sampleCrack(a*1.13+parallax);
 vec3 frost=sampleFrost(st).rgb;
 vec3 n=(sampleNoise(a+parallax).rgb-vec3(.5))*biome.z;
 float snow=smoothstep(.16,.51,g.a*.52+frost.g*.11);
 float F=pow(max(0.,1.-abs(normalize(eye).y)),props.y);
 vec3 raw=(.48+g.x*props.z+c.r*props.w+n.x*.64)*vec3(.185,.219,.252)+F*vec3(.134,.155,.17);
 vec3 lines=raw+vec3(smoothstep(.29,.52,c.r)*.21+(1.-smoothstep(.06,.158,c.r))*.095);
 vec3 broken=mix(lines,vec3(.88,.93,1.),snow)*(.88+.28*sampleBase(a*4.5).r);
 vec2 ripples=sampleBump(a*1.89).rg-vec2(.5);
 vec2 rUV=clipUV.xy/clipUV.z*vec2(.5,-.5)+vec2(.5)+vec2(.038,.19)*(ripples+n.xy*.46);
 vec3 reflection=sampleMirror(rUV).rgb;
 float edge=1.-smoothstep(.45,.5,max(abs(rUV.x-.5),abs(rUV.y-.5)));
 vec3 reflected=mix(vec3(.26,.33,.44),reflection,edge);
 vec2 fracture=st*detail.x;
 float seams=abs(sampleSeamA(fracture).a-sampleSeamB(fracture).a);
 float glint=(.018+(1.-response.r)*.028)*(1.-.52*depth+.12*seams);
 vec3 glaze=broken*broken*.58+vec3(.021,.028,.034)+glint*vec3(.54,.7,.84);
 float reflectance=clamp(.166+F*2.7,0.,1.)*(1.-snow*.88);
 vec3 glass=glaze+reflectance*(vec3(.023,.028,.033)+biome.y*reflected);
 vec3 shade=mix(vec3(.47,.59,.78),vec3(1.),lightFactor);
 vec3 horizon=mix(glass*shade,vec3(.371,.436,.59),smoothstep(110.,665.,length(eye)));
 float lowMist=smoothstep(98.,365.,length(eye))*(1.-smoothstep(.025,.15,abs(normalize(eye).y)));
 horizon=mix(horizon,vec3(.677,.778,.966),lowMist*.95);
 vec4 resultColor=vec4(horizon,1.);
`
const film=`
 vec2 t=(st-vec2(.5))*props.z+vec2(.5)+props.xy;
 float m=sampleBase(t).r;
 float softEdge=1.-smoothstep(.23,.50,length(st-vec2(.5)));
 float d=length(p-cameraPosition*.01);
 float q=smoothstep(.33+(.40-props.w)*.34,.77,m+.12*(sampleBase(t*3.19).r-.5));
 float alpha=softEdge*q*(.68+biome.x*.16)*(.52+.55*sampleBase(t*7.62).r);
 vec3 snowTint=mix(vec3(.245,.342,.493),vec3(.731,.77,.855),lightFactor)*(.865+.22*m);
 vec4 resultColor=vec4(snowTint,alpha*(1.-smoothstep(130.,580.,d)));
`
const valley=fieldLookup+`
 // Use the original card transforms with depth fading where a layer meets a cliff.
 float density=sampleBase(st).r;
 float edge=1.-smoothstep(.19,.50,length(st-vec2(.5)));
 float behind=field.a*7.96875+5.-log2(radius);
 float contact=smoothstep(.01,.205,behind);
 float mist=mix(1.,contact,smoothstep(.03,.1,field.a)*(1.-smoothstep(.93,.98,elevation)));
 vec4 resultColor=vec4(.649,.747,.949,edge*density*.48*mist);
`
const variants=new Map()
function variant(kind,names,source){
 if(variants.has(kind))return variants.get(kind)
 const textures=[[0,'actorsDepth','sampler2DShadow',true]]
 let gl=glVaryings+`
 uniform vec4 props,biome,detail;
 uniform vec2 sunSlope,actorTexel;
 uniform highp sampler2DShadow actorsDepth;
 float testDepth(vec2 uv,float z){return texture(actorsDepth,vec3(uv,z));}
 `
 let gpu=`diagnostic(off, derivative_uniformity);`+varyings+`
 struct Inputs { camera:vec3f, pad:f32, props:vec4f, biome:vec4f, sunSlope:vec2f, actorTexel:vec2f, detail:vec4f };
 @group(0) @binding(1) var<uniform> u:Inputs;
 @group(2) @binding(0) var actorsDepth:texture_depth_2d;
 @group(2) @binding(1) var compareSampler:sampler_comparison;
 fn testDepth(q:vec2f,z:f32)->f32{return textureSampleCompareLevel(actorsDepth,compareSampler,q,z);}
 `
 for(const name of ['Terrain',...names]){
  const binding=textures.length*2
  textures.push([binding,'tex'+name,'sampler2D',true])
  gl+='uniform sampler2D tex'+name+'; vec4 sample'+name+'(vec2 q){return texture2D(tex'+name+',q);}\n'
  gpu+='@group(2) @binding('+binding+') var tex'+name+':texture_2d<f32>; @group(2) @binding('+(binding+1)+') var smp'+name+':sampler;\n'+
   'fn sample'+name+'(q:vec2f)->vec4f{return textureSample(tex'+name+',smp'+name+',q);}\n'
 }
 const expr=lighting+source
 gl+='void main(){\n'+expr+`
  gl_FragColor=resultColor;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`
 gpu+=`
 @fragment fn main(i:Varyings)->@location(0) vec4f {
  let st=i.st;let p=i.p;let N=i.N;let sunUV=i.sunUV;let clipUV=i.clipUV;
  let cameraPosition=u.camera;let props=u.props;let biome=u.biome;let sunSlope=u.sunSlope;let actorTexel=u.actorTexel;let detail=u.detail;
 `+expr.replace(/\b(?:vec[234]|float) (\w+)=/g,'var $1=').replace(/\b(vec[234])\(/g,'$1f(').replace(/\batan\(/g,'atan2(').replace(/\bdFdx\(/g,'dpdx(').replace(/\bdFdy\(/g,'dpdy(')+'\nreturn resultColor;}'
 const pair=[vertexGPU,{vert:false,code:gpu,table:[['cameraPosition','vec3',0,0],['props','vec4',4,0],['biome','vec4',8,0],['sunSlope','vec2',12,0],['actorTexel','vec2',14,0],['detail','vec4',16,0]],bytes:80,attrs:[],textures}]
 const linked={gl,pair}
 variants.set(kind,linked)
 return linked
}
export function surfaces(s,map,images,terrain,mirror){
 const common={...s.illumination.casters,sunSlope:{value:new T.Vector2(...map.light)},texTerrain:{value:terrain}}
 const tex=i=>images[i]??images[map.grain]
 const ridge=map.alpine
 const extras=id=>images[ridge.first+id]
 return map.surface.map(([kind,id,b,n,k,l,m])=>{
  const transparent=kind==='snow'||kind==='fog'
  const uniforms={...common,props:{value:new T.Vector4()},biome:{value:new T.Vector4()},detail:{value:new T.Vector4()}}
  const props=uniforms.props.value,biome=uniforms.biome.value
  let shader
  if(kind==='ice'){
   const names=['Base','Crack','Noise','Frost','Bump','Relief','SeamA','SeamB','Mirror']
   shader=variant('ice',names,ice)
   names.forEach((name,i)=>{uniforms['tex'+name]={value:name==='Mirror'?mirror:tex(map.ice[i])}})
   const [intensity,crack,depth,reflect,normal,frequency,shift,phase]=map.iceResponse
   uniforms.detail.value.set(frequency,phase,0,0)
   props.set(map.tiling,map.fresnel,intensity,crack)
   biome.set(depth,reflect,normal,shift)
  }else if(transparent){
   const fog=kind==='fog'
   shader=fog?variant('valley',['Base','Field'],valley):variant('film',['Base'],film)
   uniforms.texBase={value:tex(fog?map.mist:id)}
   if(fog)uniforms.texField={value:extras(ridge.relief)}
   else props.set(b,n,k,l)
   biome.set(fog?.5:m,+fog,0,0)
  }else if(kind==='ridge'||kind==='coast'){
   shader=variant('alpine',['Base','Bump','Winter','Drift','Summit','Mist','Depths','Strata','Field'],alpine)
   const [,normal=-1,color=-1,profile=0]=ridge.bind.find(row=>row[0]===id)||[]
   uniforms.texBase={value:color>=0?extras(color):tex(id)}
   uniforms.texBump={value:normal>=0?extras(normal):tex(n)}
   uniforms.texWinter={value:extras(ridge.winter)}
   uniforms.texDrift={value:extras(ridge.drift)}
   uniforms.texSummit={value:extras(ridge.summit)}
   uniforms.texDepths={value:extras(ridge.shadow)}
   uniforms.texField={value:extras(ridge.relief)}
   uniforms.texStrata={value:extras(ridge.strata)}
   uniforms.texMist={value:tex(map.mist)}
   uniforms.detail.value.set(+(profile===2),profile,0,0)
   biome.set(+(id>=0),0,+(n>=0||normal>=0),0)
  }else{
   shader=variant('rock',['Base','Bump','Leaf','Grain','Mist'],rock)
   uniforms.texBase={value:tex(id)}
   uniforms.texBump={value:tex(n)}
   uniforms.texLeaf={value:tex(b)}
   uniforms.texGrain={value:tex(map.grain)}
   uniforms.texMist={value:tex(map.mist)}
   const roof=kind==='roof',plant=kind==='plants'
   props.set(plant?.93:roof?.22:kind==='tree'?.49:.34,roof?.33:.29,plant?.34:roof?.89:.83,plant?.59:1.)
   biome.set(+(id>=0),+(plant&&b>=0),+(n>=0),n<0?0:.28)
  }
  const mat=new T.ShaderMaterial({vertexShader:vertexGL,fragmentShader:shader.gl,uniforms,side:T.DoubleSide,forceSinglePass:true,transparent,depthWrite:!transparent})
  mat.icePass=shader.pair
  mat.name=kind
  return mat
 })
}
