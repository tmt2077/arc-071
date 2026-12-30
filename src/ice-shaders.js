import * as T from 'three'
import {penumbra,shelter,flash,microfacet,probeGL,probeGPU,integrate,feetGL,feetGPU} from './ice-optics.js'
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
 ${penumbra}
 vec3 coord=sunUV.xyz/sunUV.w;
 float people=1.;
 if(max(max(abs(coord.x-.5),abs(coord.y-.5)),abs(coord.z-.5))<.498){
  vec2 px=actorTexel*1.24;
  people=.25*(testDepth(coord.xy+px,coord.z-.00046)+testDepth(coord.xy-px,coord.z-.00046)+testDepth(coord.xy+vec2(px.x,-px.y),coord.z-.00046)+testDepth(coord.xy+vec2(-px.x,px.y),coord.z-.00046));
 }
 float lightFactor=sunlit*people;
`
// Original PSKX positions, per-wedge UVs, and exported tangent normals.
// Project the gradients onto the smooth normal so a mirrored chart or an
// anisotropic instance keeps the orientation of its own stone face.
const stoneSurface=`
 vec2 uvx=dFdx(st);
 vec2 uvy=dFdy(st);
 vec3 dx=dFdx(p);
 vec3 dy=dFdy(p);
 float hand=sign(uvx.x*uvy.y-uvx.y*uvy.x);
 vec3 dU=(dx*uvy.y-dy*uvx.y)*hand;
 vec3 dV=(dy*uvx.x-dx*uvy.x)*hand;
 vec3 tang=dU-faceN*dot(faceN,dU);
 tang=tang*inversesqrt(max(dot(tang,tang),1e-22));
 vec3 perp=cross(faceN,tang);
 vec3 bitan=perp*sign(dot(dV,perp));
 vec3 packMask=sampleLeaf(st).rgb;
 float dressed=1.-smoothstep(.05,.5,abs(detail.x-1.));
 float plain=smoothstep(1.2,1.8,detail.x);
 float nearDetail=1.-smoothstep(7.,39.,distM);
 vec2 groundUV=vec2(.76*p.x+.65*p.z,.76*p.z-.65*p.x)+p.y*vec2(.36,.88);
 vec3 weights=faceN*faceN;
 vec3 chipX=sampleStrata(p.zy*.377).rgb;
 vec3 chipZ=sampleStrata(p.xy*.377).rgb;
 vec3 chipY=sampleStrata(groundUV*.354).rgb;
 vec3 chip=chipX*weights.x+chipY*weights.y+chipZ*weights.z;
 vec3 chisel=(vec3(0.,chipX.g-.5,chipX.r-.5)*weights.x+vec3(chipZ.r-.5,chipZ.g-.5,0.)*weights.z+vec3(chipY.r-.5,0.,chipY.g-.5)*weights.y);
 vec3 veins=sampleStrata(p.zy*.109+vec2(.32,.16)).rgb*weights.x+sampleStrata(groundUV*.113).rgb*weights.y+sampleStrata(p.xy*.115).rgb*weights.z;
 vec3 mineral=sampleStrata(p.zy*.694).rgb*weights.x+sampleStrata(p.xz*.63).rgb*weights.y+sampleStrata(p.xy*.71).rgb*weights.z;
 vec3 perturb=tang*bump.x+bitan*bump.y;
 vec2 tile=groundUV*.51;
 vec3 detailSnow=sampleSnowGrain(tile).rgb;
 vec3 smallSnow=sampleSnowGrain(tile*2.244+vec2(.31,.178)).rgb;
 vec2 powders=(detailSnow.xy-vec2(.5))+(smallSnow.xy-vec2(.5))*.48;
 vec3 erosion=vec3(sampleSnowGrain(p.zy*.377).b,sampleSnowGrain(p.xy*.377).b,sampleSnowGrain(groundUV*.377).b);
 float pits=dot(erosion,weights.xzy);
 float granite=clamp(dot(chip.rg-vec2(.5),vec2(-.85,.83))*.81+(.065-pits)*.63,-.32,.19);
 float grit=clamp((mineral.b-.533)*.52+dot(mineral.rg-vec2(.5),vec2(-1.14,.886))+(veins.b-.53)*.36,-.44,.29);
 vec3 etched=chisel*(2.41-.88*dressed);
 vec3 grains=vec3(.76*powders.x-.65*powders.y,0.,.65*powders.x+.76*powders.y);
 vec3 surfaceN=normalize(faceN+perturb*(mix(1.65,.96,dressed)*detail.y)+etched*nearDetail);
 float fleck=sampleWinter(groundUV*.61).r;
 float powder=sampleWinter(groundUV*.113).r;
 float graininess=(rough+dry-.94)*.18+(grain-.45)*.21+.16*(chip.b-.5)+.109*(powder-.5)+.094*(fleck-.5);
 float slope=mix(faceN.y,surfaceN.y,.19)-pits*.14;
 float melt=1.-smoothstep(.01,.30,p.y+.13*(powder-.51)+.065*(mineral.b-.53));
 float rim=mix(.65,.405,dressed);
 float cover=smoothstep(rim-.156,rim+.157,slope+graininess*.83)*(1.-.77*plain)*.964*(1.-.36*melt);
 vec3 capN=normalize(faceN+perturb*.345+grains*(.405*nearDetail)+chisel*.45+vec3(0.,.194,0.));
 faceN=normalize(mix(surfaceN,capN,cover));
 float ao=clamp(packMask.b*1.11,.24,1.);
 vec3 baked=pow(max(albedo,vec3(.002)),vec3(2.*detail.w))*detail.z;
 float luma=dot(baked,vec3(.2126,.7152,.0722));
 vec3 bare=mix(vec3(luma),baked,mix(.29,.82,dressed))*vec3(.943,.98,1.017);
 bare=bare*ao*(1.+.21*(chip.b-.52)+(granite*.94+grit*mix(1.3,.67,dressed))*nearDetail);
 bare*=mix(.78,1.,dressed);
 vec3 driftSnow=vec3(.632,.687,.781)*(.9+.17*(powder-.5)+.188*(fleck-.4)+.13*(chip.b-.44)+.18*powders.x*nearDetail);
 vec3 stone=mix(bare,driftSnow,cover)*mix(ao,1.,.73)*(1.-.41*melt);
 float terrainRough=clamp(packMask.r*.72+.16,.48,.94);
`

const rock=special=>`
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
 ${special?stoneSurface:`
 float graininess=(rough+dry-.94)*.41+(grain-.45)*.55+dot(bump,vec2(.77,-.53))*biome.w;
 float cover=smoothstep(props.x,props.x+props.y,faceN.y+graininess)*props.z;
 vec3 bare=mix(vec3(.132,.145,.16),albedo*albedo*1.12,biome.x);
 vec3 stone=mix(bare,vec3(.75,.773,.83)*(.84+.16*bare.r),cover);
`}
 vec3 V=-ray/max(.0001,distM);
 vec3 L=normalize(vec3(sunSlope.x,1.,sunSlope.y));
 float nl=clamp(dot(faceN,L)${special?'':'+dot(bump,vec2(.44,-.36))*biome.z'},0.,1.);
 ${integrate}
 ${flash}
 float roughness=mix(${special?'terrainRough':'clamp(.65+.34*(dry-.46),.42,.91)'},.73,cover);
 float f0=mix(.037,.021,cover);
 ${microfacet}
 float openSky=clamp(faceN.y*.5+.5,.0,1.);
 vec3 ambient=skyPower*(.675+.5*openSky)*openness;
 // Indirect irradiance reflected off the bright lake reaches the underside
 // of overhangs and shaded masonry, and falls off inside narrow gaps.
 float bounce=(1.-.86*openSky)*(.27+.73*openness)*(1.-.73*smoothstep(2.,21.,p.y));
 float skyWindow=clamp(dot(faceN,normalize(vec3(-.12,.77,1.))),0.,1.);
 vec3 iceReturn=vec3(.67,.703,.742)*bounce*clamp(irradiance.g*3.68,.21,1.72);
 vec3 overcast=vec3(1.28,1.255,1.242)*skyWindow*irradiance.b;
 vec3 indirect=ambient+iceReturn+overcast;
 vec3 direct=sunPower*(lightFactor*nl)+incident*cosLamp;
 vec3 highlight=specSun*lightFactor*sunPower+specEvent*incident;
 vec3 lit=(stone*(indirect+direct)+highlight*(.4+.6*openness))*props.w;
 vec3 scatter=vec3(.96,.978,1.)*(.017+.107*cover)*irradiance.b*skyWindow;
 lit+=scatter*props.w;
 float farMix=smoothstep(58.,455.,distM);
 float high=exp(-max(p.y,0.)/(112.+32.*broad));
 float bankMist=(.15+.32*haze)*(1.-smoothstep(.08,.36,abs(skyDirection.y-.082)+.07*broad));
 float mist=clamp(.019+distM*.00014+farMix*(.04+.39*high+.155*broad-.105*smoothstep(.1,.57,abs(skyDirection.x))+bankMist),0.,.91);
 vec3 tint=mix(vec3(.213,.282,.394),vec3(.416,.486,.626),high);
 float lum=dot(lit,vec3(.2126,.7152,.0722));
 vec3 alpine=mix(vec3(lum),lit,.39)*vec3(.847,.905,1.);
 vec3 col=mix(mix(lit,alpine,farMix),tint,mist);
 vec4 resultColor=vec4(col*footContact(p),1.);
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
 float snow=smoothstep(.185,.375,g.a+.052*frost.g+.037*(c.a-.38));
 float F=pow(max(0.,1.-abs(normalize(eye).y)),props.y);
 vec3 raw=(.42+g.x*props.z+c.r*props.w+n.x*.52)*vec3(.185,.219,.252);
 vec3 lines=raw+vec3(smoothstep(.29,.52,c.r)*.21+(1.-smoothstep(.06,.158,c.r))*.095);
 vec3 broken=mix(lines,vec3(.88,.93,1.),snow)*(.88+.28*sampleBase(a*4.5).r);
 vec3 V=normalize(eye);
 vec2 ripples=sampleBump(a*1.89).rg-vec2(.5);
 vec2 fracture=st*detail.x;
 float seams=abs(sampleSeamA(fracture).a-sampleSeamB(fracture).a);
 float pits=smoothstep(.6,.96,g.a*1.4+frost.g*.38+response.g*.12);
 vec2 slope=(ripples*2.+n.xy*(.55+.4*depth))*optics.x;
 vec3 faceN=normalize(vec3(slope.x,1.,-slope.y));
 vec3 L=normalize(vec3(sunSlope.x,1.,sunSlope.y));
 ${shelter}
 ${flash}
 float rangeM=length(eye);
 float farIce=smoothstep(9.,76.,rangeM);
 float groundFrost=smoothstep(.068,.205,g.a+.065*(c.a-.4));
 float roughness=clamp(mix(.097+response.r*.56+.054*depth+.064*seams+.10*groundFrost,optics.w,max(pits,snow)),optics.z,detail.w);
 float f0=.041*optics.y;
 ${microfacet}
 // Perturb the reflected ray less than the local lighting normal. The
 // authored RT flatten value is independent of the crack normal strength.
 vec2 refCoord=clipUV.xy/clipUV.z*vec2(.5,-.5)+vec2(.5);
 vec2 rUV=refCoord+slope*detail.z*vec2(.081,.218)*(.32+.68*smoothstep(.04,.56,V.y));
 float blur=clamp(1.18+(roughness-.13)*9.35+.52*seams+2.42*farIce,1.32,6.25);
 vec3 reflection=blurMirror(clamp(rUV,vec2(.001),vec2(.999)),blur).rgb;
 float edge=1.-smoothstep(.478,.5,max(abs(rUV.x-.5),abs(rUV.y-.5)));
 vec3 reflected=mix(vec3(.355,.452,.592),reflection,edge);
 // Keep the thin crack network below the top sheen. Coarse pixels on
 // the far side of the lake average the embedded detail.
 float vein=abs(sampleSeamA(fracture+parallax).a-sampleSeamA(fracture-parallax).a);
 float line=smoothstep(.335,.49,c.r)*.265+smoothstep(.37,.54,c.r)*.39+(1.-smoothstep(.044,.119,c.r))*.23;
 float iceDust=mix(.009,.034,smoothstep(.47,.86,c.a))*response.b;
 vec3 cracks=vec3(.52,.68,.81)*(line*.35+.034*vein+.008*seams)*(1.-.82*farIce);
 vec3 glaze=broken*broken*.58+vec3(.021,.036,.043)+iceDust*vec3(.44,.57,.64)+cracks;
 float fresnel=mix(F,pow(1.-nv,5.),.51);
 float clarity=(1.-.94*snow)*(1.-.28*seams)*(1.-.52*groundFrost)*(1.-.55*roughness);
 // Lift just the local, visible returning light. Distant silhouettes,
 // the sun lobe and the snow cover keep their previous response.
 float localSheen=1.+.15*(1.-farIce)*(1.-.65*groundFrost);
 float reflectance=clamp(.047+.137*biome.y+fresnel*.35,.03,.31)*localSheen*clarity*(1.-.67*farIce);
 vec3 shade=skyPower*(.65*openness)+sunPower*(.645*nlSun*lightFactor);
 vec3 baseLit=glaze*shade+vec3(.009,.013,.017)*(.82+.36*farIce);
 vec3 glass=mix(baseLit,reflected*vec3(.88,.963,1.05),reflectance);
 glass+=sunPower*lightFactor*(specSun/(1.+1.8*specSun))*(1.-snow*.82)*(.61-.36*farIce);
 glass+=incident*(glaze*(cosLamp+.18)+vec3(specEvent/(1.+.23*specEvent)));
 // Reuse the lake height-grid horizon so the rock meets the ice
 // without drawing a constant-width rim around the island.
 glass*=1.-.27*smoothstep(.104,.59,1.-openness);
 // The light haze at the foot of the ridge is shared with the ice. Only
 // the outer fog receives this attenuation, never the player's ice sheet.
 vec2 groundUV=p.xz*vec2(.0041,.0095)+vec2(.3,.52);
 float blown=sampleGrain(groundUV).r;
 float drift=sampleGrain(p.xz*vec2(.024,.042)+vec2(.31,.74)).r;
 float dust=sampleMist(p.xz*.0048+vec2(.51,.13)).r;
 float scatter=smoothstep(.635,.841,blown+.19*(drift-.4))*(.128+.15*drift);
 float outer=smoothstep(53.,115.,rangeM);
 float layer=1.-exp(-.0163*max(0.,rangeM-46.)*(.7+.44*blown+.27*dust));
 float lowMist=layer*layer*(1.-smoothstep(.029,.18,abs(V.y)));
 vec3 shelf=mix(glass,vec3(.462,.57,.684),outer*(scatter+.055*dust));
 vec3 horizon=mix(shelf,vec3(.53,.662,.924)*(.86+.19*blown+.094*dust),.94*lowMist);
 vec4 resultColor=vec4(horizon*footContact(p),1.);
`
const film=`
 vec2 t=(st-vec2(.5))*props.z+vec2(.5)+props.xy;
 float m=sampleBase(t).r;
 float softEdge=1.-smoothstep(.23,.50,length(st-vec2(.5)));
 float d=length(p-cameraPosition*.01);
 float q=smoothstep(.375+(.40-props.w)*.37,.71,m+.218*(sampleBase(t*3.19).r-.5));
 float alpha=softEdge*q*(.82+biome.x*.18)*(.52+.57*sampleBase(t*7.62).r);
 vec3 faceN=vec3(0.,1.,0.);
 ${flash}
 vec3 snowTint=mix(vec3(.245,.342,.493),vec3(.731,.77,.855),lightFactor)*(.865+.22*m);
 snowTint+=incident*(cosLamp*.47);
 vec4 resultColor=vec4(snowTint*footContact(p),alpha*(1.-smoothstep(130.,580.,d)));
`
const valley=fieldLookup+`
 // Use the original card transforms with depth fading where a layer meets a cliff.
 float density=sampleBase(st).r;
 float edge=1.-smoothstep(.19,.50,length(st-vec2(.5)));
 float behind=field.a*7.96875+5.-log2(radius);
 float contact=smoothstep(.01,.205,behind);
 float mist=mix(1.,contact,smoothstep(.03,.1,field.a)*(1.-smoothstep(.93,.98,elevation)));
 vec4 resultColor=vec4(.649,.747,.949,edge*density*.438*mist*(1.-.9*smoothstep(.067,.286,p.y/radius)));
`
const variants=new Map()
function variant(kind,names,source){
 if(variants.has(kind))return variants.get(kind)
 const textures=[[0,'actorsDepth','sampler2DShadow',true]]
 let gl=glVaryings+`
 uniform vec4 props,biome,detail,sunFlux,skyFlux,lampPose,lampFlux,optics;
 uniform vec2 sunSlope,actorTexel;
 uniform highp sampler2DShadow actorsDepth;
 float testDepth(vec2 uv,float z){return texture(actorsDepth,vec3(uv,z));}
 `
 let gpu=`diagnostic(off, derivative_uniformity);`+varyings+`
 struct Inputs { camera:vec3f, pad:f32, props:vec4f, biome:vec4f, sunSlope:vec2f, actorTexel:vec2f, detail:vec4f, sunFlux:vec4f, skyFlux:vec4f, lampPose:vec4f, lampFlux:vec4f, optics:vec4f,
  contactA:array<vec4f,6>, contactB:array<vec4f,6>, lowContact:vec3f, highContact:vec3f };
 @group(0) @binding(1) var<uniform> u:Inputs;
 @group(2) @binding(0) var actorsDepth:texture_depth_2d;
 @group(2) @binding(1) var compareSampler:sampler_comparison;
 fn testDepth(q:vec2f,z:f32)->f32{return textureSampleCompareLevel(actorsDepth,compareSampler,q,z);}
 `
 for(const name of ['Terrain',...names]){
  const binding=textures.length*2
  textures.push([binding,'tex'+name,'sampler2D',true])
  gl+='uniform sampler2D tex'+name+';\n'
  gpu+='@group(2) @binding('+binding+') var tex'+name+':texture_2d<f32>; @group(2) @binding('+(binding+1)+') var smp'+name+':sampler;\n'
  if(name==='Probe'){
   gl+=probeGL
   gpu+=probeGPU
  }else if(name==='Mirror'){
   gl+='vec4 blurMirror(vec2 uv,float lod){return textureLod(texMirror,uv,max(0.,lod+log2(float(textureSize(texMirror,0).x)/1024.)));}\n'
   gpu+='fn blurMirror(uv:vec2f,lod:f32)->vec4f{return textureSampleLevel(texMirror,smpMirror,uv,max(0.,lod+log2(f32(textureDimensions(texMirror).x)/1024.)));}\n'
  }else if(name==='Shelter'){
   gl+='float topAt(vec2 xz){vec2 q=(xz*10.+vec2(720.5,480.5))/vec2(1441.,1701.);return dot(textureLod(texShelter,q,0.).rg,vec2(2.55,652.8));}\n'
   gpu+='fn topAt(xz:vec2f)->f32{let q=(xz*10.+vec2f(720.5,480.5))/vec2f(1441.,1701.);return dot(textureSampleLevel(texShelter,smpShelter,q,0.).rg,vec2f(2.55,652.8));}\n'
  }else if(name==='Pockets'){
    // A 16-texel border around each quadrant retains derivative continuity.
    gl+='vec4 samplePockets(vec2 q){vec2 scale=vec2(.99609375,.96);vec2 x=dFdx(q),y=dFdy(q);x.x-=round(x.x);y.x-=round(y.x);return textureGrad(texPockets,fract(q)*scale+vec2(.001953125,.02),x*scale,y*scale);}\n'
    gpu+='fn samplePockets(q:vec2f)->vec4f{let scale=vec2f(.99609375,.96);let x=dpdx(q);let y=dpdy(q);return textureSampleGrad(texPockets,smpPockets,fract(q)*scale+vec2f(.001953125,.02),vec2f(x.x-round(x.x),x.y)*scale,vec2f(y.x-round(y.x),y.y)*scale);}\n'
   }else if(name==='Field'||name==='Summit'||name==='Strata'){
   // The longitude wraps in the centre of the rear pass. Unwrap the
   // gradient to keep the same mip on both sides of this meridian.
   gl+='vec4 sample'+name+'(vec2 q){vec2 x=dFdx(q),y=dFdy(q);x.x-=round(x.x);y.x-=round(y.x);return textureGrad(tex'+name+',q,x,y);}\n'
   gpu+='fn sample'+name+'(q:vec2f)->vec4f{let x=dpdx(q);let y=dpdy(q);return textureSampleGrad(tex'+name+',smp'+name+',q,vec2f(x.x-round(x.x),x.y),vec2f(y.x-round(y.x),y.y));}\n'
   if(name!=='Strata'){
    gl+='vec4 low'+name+'(vec2 q,float level){return textureLod(tex'+name+',q,level);}\n'
    gpu+='fn low'+name+'(q:vec2f,level:f32)->vec4f{return textureSampleLevel(tex'+name+',smp'+name+',q,level);}\n'
   }
  }else{
   gl+='vec4 sample'+name+'(vec2 q){return texture2D(tex'+name+',q);}\n'
   gpu+='fn sample'+name+'(q:vec2f)->vec4f{return textureSample(tex'+name+',smp'+name+',q);}\n'
  }
 }
 const near=kind==='ice'||kind==='film'||kind==='rock'||kind==='stone'
 if(near){gl+=feetGL;gpu+=feetGPU}
 const expr=(kind==='valley'?'':kind==='alpine'?'float lightFactor=1.;':lighting)+source
 gl+='void main(){\n'+expr+`
  gl_FragColor=resultColor;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`
 gpu+=`
 @fragment fn main(i:Varyings)->@location(0) vec4f {
  let st=i.st;let p=i.p;let N=i.N;let sunUV=i.sunUV;let clipUV=i.clipUV;
  let cameraPosition=u.camera;let props=u.props;let biome=u.biome;let sunSlope=u.sunSlope;let actorTexel=u.actorTexel;let detail=u.detail;
  let sunFlux=u.sunFlux;let skyFlux=u.skyFlux;let lampPose=u.lampPose;let lampFlux=u.lampFlux;let optics=u.optics;
 `+expr.replace(/\binversesqrt\(/g,'inverseSqrt(').replace(/\b(?:vec[234]|float) (\w+)=/g,'var $1=').replace(/\b(vec[234])\(/g,'$1f(').replace(/\batan\(/g,'atan2(').replace(/\bdFdx\(/g,'dpdx(').replace(/\bdFdy\(/g,'dpdy(')+'\nreturn resultColor;}'
 const pair=[vertexGPU,{vert:false,code:gpu,table:[['cameraPosition','vec3',0,0],['props','vec4',4,0],['biome','vec4',8,0],['sunSlope','vec2',12,0],['actorTexel','vec2',14,0],['detail','vec4',16,0],['sunFlux','vec4',20,0],['skyFlux','vec4',24,0],['lampPose','vec4',28,0],['lampFlux','vec4',32,0],['optics','vec4',36,0],
   ...(near?[['contactA','vec4',40,6],['contactB','vec4',64,6],['lowContact','vec3',88,0],['highContact','vec3',92,0]]:[])],
  bytes:384,attrs:[],textures}]
 const linked={gl,pair}
 variants.set(kind,linked)
 return linked
}
export function surfaces(s,map,images,terrain,mirror,lights){
 const common={...lights,...s.illumination.contacts,...s.illumination.casters,sunSlope:{value:new T.Vector2(...map.light)},texTerrain:{value:terrain}}
 const tex=i=>images[i]??images[map.grain]
 const ridge=map.alpine
 common.texProbe={value:images[ridge.first+ridge.volume]}
 const extras=id=>images[ridge.first+id]
 return map.surface.map(([kind,id,b,n,k,l,m])=>{
  const transparent=kind==='snow'||kind==='fog'
  const uniforms={...common,props:{value:new T.Vector4()},biome:{value:new T.Vector4()},detail:{value:new T.Vector4()},optics:{value:new T.Vector4()}}
  const props=uniforms.props.value,biome=uniforms.biome.value
  let shader
  if(kind==='ice'){
   const names=['Base','Crack','Noise','Frost','Bump','Relief','SeamA','SeamB','Mirror']
   shader=variant('ice',[...names,'Shelter','Probe','Mist','Grain'],ice)
   names.forEach((name,i)=>{uniforms['tex'+name]={value:name==='Mirror'?mirror:tex(map.ice[i])}})
   const [intensity,crack,depth,reflect,normal,frequency,shift,phase]=map.iceResponse
   uniforms.texMist={value:tex(map.mist)}
   uniforms.texGrain={value:tex(map.grain)}
   const [normalPower,specular,minRoughness,dirtRoughness,flatten,maxRoughness]=ridge.iceMaterial
   uniforms.detail.value.set(frequency,phase,flatten,maxRoughness)
   uniforms.optics.value.set(normalPower,specular,minRoughness,dirtRoughness)
   props.set(map.tiling,map.fresnel,intensity,crack)
   biome.set(depth,reflect,normal,shift)
  }else if(transparent){
   const fog=kind==='fog'
   shader=fog?variant('valley',['Base','Field'],valley):variant('film',['Base','Probe'],film)
   uniforms.texBase={value:tex(fog?map.mist:id)}
   if(fog)uniforms.texField={value:extras(ridge.relief)}
   else props.set(b,n,k,l)
   biome.set(fog?.5:m,+fog,0,0)
  }else if(kind==='ridge'||kind==='coast'){
   shader=variant('alpine',['Base','Winter','Drift','Summit','Mist','Depths','Strata','Field','Pockets'],alpine)
   const painted=ridge.painted.includes(id)
   uniforms.texBase={value:painted?extras(ridge.summit):tex(id)}
   uniforms.texWinter={value:extras(ridge.winter)}
   uniforms.texDrift={value:extras(ridge.drift)}
   uniforms.texSummit={value:extras(ridge.summit)}
   uniforms.texDepths={value:extras(ridge.shadow)}
   uniforms.texField={value:extras(ridge.relief)}
   uniforms.texPockets={value:extras(ridge.pockets)}
   uniforms.texStrata={value:extras(ridge.strata)}
   uniforms.texMist={value:tex(map.mist)}
   uniforms.detail.value.x=+painted
   biome.set(+(id>=0),0,0,0)
  }else{
   const special=Array.isArray(k)
   if(special){
    shader=variant('stone',['Base','Bump','Leaf','Grain','Mist','Probe','Strata','Winter','SnowGrain'],rock(true))
    uniforms.texSnowGrain={value:tex(map.stoneGrain)}
    uniforms.detail.value.fromArray(k)
    uniforms.texStrata={value:extras(ridge.strata)}
    uniforms.texWinter={value:extras(ridge.winter)}
   }else shader=variant('rock',['Base','Bump','Leaf','Grain','Mist','Probe'],rock(false))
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

// The wetland uses this same terrain transform, shadow map and GL/WGSL linker.
export {vertexGL as terrainVertex,variant as terrainVariant}
