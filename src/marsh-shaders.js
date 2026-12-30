import {brazierLight} from './marsh-braziers.js'
import * as T from 'three'
import {cascadeStream as stream} from './marsh-atmos.js'
import {terrainVertex,terrainVariant} from './ice-shaders.js'

// HFS01 reuses the same light, caster depth and UV conventions as the lake.
// Each expression is compiled for both the native WGSL and GLSL backends.
const camera=`
 vec3 eye=cameraPosition*.01-p;
 float distM=length(eye);
 vec3 V=eye/max(.001,distM);
 vec3 L=normalize(vec3(sunSlope.x,1.,sunSlope.y));
 if(cameraPosition.y<-1.&&p.y<-.015){discard;}
`

// Decode the source frame and irradiance in UE coordinates. Keep all light
// settings tied to the original local CLSLightData (marsh-list bank).
function atmosphere(l){
 const scalar=x=>Number(x).toFixed(9),rgb=a=>'vec3('+a.map(scalar).join(',')+')'
 const [c,s]=l.frame.map(scalar),sh=l.sh.map(rgb)
 const world=n=>'vec3(-'+s+'*'+n+'.x-('+c+')*'+n+'.z,('+c+')*'+n+'.x-'+s+'*'+n+'.z,'+n+'.y)'
 const skyIrradiance=`
 vec3 axisN=${world('faceN')};
 vec3 sh0=.282094792*${sh[0]};
 vec3 sh1=.325735008*(${sh[2]}*axisN.z-${sh[1]}*axisN.y-${sh[3]}*axisN.x);
 vec3 sh2=.273137108*(${sh[4]}*axisN.x*axisN.y-${sh[5]}*axisN.y*axisN.z-${sh[7]}*axisN.x*axisN.z);
 sh2+=.078847891*${sh[6]}*(3.*axisN.z*axisN.z-1.)+.136568554*${sh[8]}*(axisN.x*axisN.x-axisN.y*axisN.y);
 vec3 irradiance=max(sh0*${scalar(l.minOcclusion)},sh0+sh1+sh2);
 vec3 ambient=skyFlux.xyz*(skyFlux.w/.235)*irradiance;
 // Convert the source indirect term to a single diffuse bounce in this forward renderer.
 // Only the patches that receive incident sunlight pick up the warm ground response.
 vec3 sunTransfer=vec3(1.18500,1.00000,0.83900)*(1.+(${scalar(l.indirect)}-1.)*0.29984);
 ambient*=vec3(1.36951,1.37363,1.26374);
 `
 const haze=`
 float path=min(${scalar(l.volumeRange)},distM);
 float fogDensity=${scalar(l.extinction*l.density*.1)}*exp2(-max(0.,p.y)*${scalar(l.falloff*.1)});
 float trans=exp(-path*fogDensity);
 float phase=${scalar(l.phase)};
 float angle=dot(-V,L);
 float mie=(1.-phase*phase)/pow(1.+phase*phase-2.*phase*angle,1.5);
 vec3 air=(skyFlux.xyz*skyFlux.w*${scalar(l.skyScatter)}+sunFlux.xyz*sunFlux.w*(${scalar(l.scatter)}*mie))*${rgb(l.rayleigh)}/*tint*/*vec3(1.08400,1.00000,0.80700);
 if(optics.w<.5){col=mix(air,col,trans);}
 `
 const canopy=`
 vec3 ray=normalize(p-cameraPosition*.01);
 vec3 skyRay=${world('ray')};
 vec2 skyUV=vec2(${scalar(.5-l.skyYaw/360)}+atan(skyRay.y,skyRay.x)*.159154943,.5-.318309886*asin(clamp(skyRay.z,-1.,1.)));
 vec3 cloud=sampleField(skyUV).rgb;
 vec3 V=-ray;
 float distM=length(p-cameraPosition*.01);
 vec3 L=normalize(vec3(sunSlope.x,1.,sunSlope.y));
 vec3 col=pow(cloud,vec3(2.2))*skyFlux.xyz*(skyFlux.w/.235)*vec3(7.6000,6.4000,6.1600);
 ${haze}
 vec4 resultColor=vec4(col,1.);
 `
 return {skyIrradiance,haze,canopy}
}
const cut=`
 float cutout=sampleMask(st).r;
 // HFS leaf depth passes #85443 and #95967 use the same alpha cut.
 if(cutout<.3333){discard;}
`
const detail=`
 vec2 uvx=dFdx(st);
 vec2 uvy=dFdy(st);
 vec3 dx=dFdx(p);
 vec3 dy=dFdy(p);
 float hand=sign(uvx.x*uvy.y-uvx.y*uvy.x);
 vec3 dU=(dx*uvy.y-dy*uvx.y)*hand;
 vec3 dV=(dy*uvx.x-dx*uvy.x)*hand;
 vec3 tang=dU-faceN*dot(faceN,dU);
 tang=tang*inversesqrt(max(dot(tang,tang),1e-20));
 vec3 perp=cross(faceN,tang);
 vec3 bitan=perp*sign(dot(dV,perp));
 vec2 bump=sampleBump(st).xy-vec2(.5);
 faceN=normalize(faceN+(tang*bump.x+bitan*bump.y)*biome.z*1.62);
`
// SM5 #85444/#96006 reverse the shaded normal on the opposite face.
// Express the winding through screen derivatives to cover reflected passes,
// both local scale signs, and either backend's clip-space orientation.
const twoSided=`
 vec3 cardNormal=cross(dFdx(p),dFdy(p));
 faceN*=mix(-1.,1.,step(0.,dot(cardNormal,faceN)*dot(cardNormal,V)));
`
const leafBump=detail.replace('sampleBump','sampleFoliar').replace('biome.z','detail.w')
const bed=`
 vec2 grainUV=p.xz*vec2(.352,-.352);
 vec2 bump=sampleBump(grainUV).xy-vec2(.5);
 vec3 soil=sampleGrain(grainUV).rgb;
 faceN=normalize(faceN+vec3(bump.x,0.,bump.y)*1.46);
 base=base*(vec3(.72)+soil*1.46);
`
const diffuse=`
 vec3 base=sampleBase(st).rgb;
 vec3 faceN=normalize(N);
`
// SM5 table 24808, normalised CPD offsets for HSV contrast, gamma then dye.
// Positive saturation expands existing chroma in HSV, preserving the maximum.
const grade=`
 vec3 lin=pow(max(base,vec3(.000001)),vec3(2.2));
 float peak=max(lin.r,max(lin.g,lin.b));
 float chroma=1.-min(lin.r,min(lin.g,lin.b))/max(.000001,peak);
 float amount=1.+biome.y*(1.-chroma*(1.-step(biome.y,0.)));
 vec3 graded=max(mix(vec3(peak),lin,amount),vec3(.000001));
 vec3 dye=pow(graded*props.w,vec3(biome.x))*props.xyz;
 float occlusion=1.;
`
const packed=ao=>`
 vec3 roughAO=sampleChart(st).rgb;
 occlusion=mix(${Number(ao).toFixed(5)},1.,roughAO.b);
`
const growth=`
 // The cooked ZBlend range is contracted symmetrically at its two ends.
 // The height term on this vegetation layer is saturated by CPD slot 17.
 vec2 topCoord=st*detail.x;
 vec3 mossBase=sampleGrowth(topCoord).rgb;
 vec3 roughTop=sampleRha(topCoord).rgb;
 vec2 nf=sampleMossN(topCoord).xy*2.-vec2(1.);
 float slope=1.-clamp(N.y,0.,1.);
 float axis=.5+.5*faceN.y*(.9+.1*slope*slope*slope);
 float low=max(1.-detail.z,0.);
 float high=min(2.-detail.z,1.);
 float lowZ=mix(low,high,detail.w*.5);
 float highZ=mix(high,low,detail.w*.5);
 float zLayer=clamp((axis-lowZ)/max(highZ-lowZ,.000001),0.,1.);
 vec3 patchN=normalize(faceN+tang*nf.x+bitan*nf.y);
 vec3 tintMoss=pow(mossBase,vec3(2.2))*(1.5-.75*max(0.,dot(patchN,V)));
 dye=mix(dye,tintMoss,zLayer);
 faceN=normalize(mix(faceN,patchN,zLayer));
 occlusion=mix(occlusion,roughTop.b,zLayer);
`
const shade=`
 float NL=dot(faceN,L);
 float light=max(.0,NL)+biome.w*max(.0,-NL)*detail.x;
 vec3 key=sunTransfer*sunFlux.xyz*sunFlux.w*lightFactor/(.228*3.14159265);
 float damp=(1.-biome.w)*(1.-smoothstep(.07,.82,p.y));
 float glint=pow(clamp(dot(normalize(V+L),faceN),0.,1.),mix(13.,39.,damp));
 vec3 lampDelta=lampPose.xyz-p;
 float lampDist=length(lampDelta);
 float radius=max(lampPose.w,.1);
 float facing=max(dot(faceN,lampDelta/max(lampDist,.01)),0.);
 float atten=1.-smoothstep(0.,radius,lampDist);
 vec3 lamp=lampFlux.xyz*lampFlux.w*atten*atten*(.25+.75*facing);
 vec3 col=dye*(ambient*occlusion+key*light+lamp)*mix(1.02,.68,damp);
 col+=key*light*glint*detail.y*mix(.08,.272,damp);
 ${brazierLight}
`

// COLOR0.r and COLOR0.a are carried only by authored foliage sections.
// Extend the linked vertex pair once, leaving other meshes and other scenes intact.
const canopyShaders=new WeakMap()
const leafyVertex=terrainVertex.replace('void main(){','attribute vec2 flora; varying vec2 paint; void main(){paint=flora;')
function painted(program){
 if(canopyShaders.has(program))return canopyShaders.get(program)
 const [vertex,fragment]=program.pair
 const addPaint=code=>code.replace('@location(4) clipUV:vec3f','@location(4) clipUV:vec3f, @location(5) paint:vec2f')
 const vs={...vertex,attrs:[...vertex.attrs,[7,'flora','vec2',null]],code:addPaint(vertex.code)
  .replace('c3:vec4f)->Varyings','c3:vec4f,@location(7) flora:vec2f)->Varyings')
  .replace('return o;','o.paint=flora;return o;')}
 const fs={...fragment,code:addPaint(fragment.code).replace('textureSample(texMask,smpMask,q)','textureSampleBias(texMask,smpMask,q,-2.)').replace('let st=i.st;','let paint=i.paint;let st=i.st;')}
 const shader={vertex:leafyVertex,gl:'varying vec2 paint;\n'+program.gl.replace('texture2D(texMask,q)','texture2D(texMask,q,-2.)'),pair:[vs,fs]}
 canopyShaders.set(program,shader)
 return shader
}
// Compare each original centimetre depth before filtering. A distant leaf
// beside a sunlit stone must not turn into a new opaque wall between them.
function sunFilter(angle){
 const taps=[[0,0],[1,0],[0,1],[1,1]]
 const gather=taps.map(([x,y],i)=>`
 float z${i}=dot(sampleTerrain((texel+vec2(${x}.5,${y}.5))/2048.).rg,vec2(255.,65280.));
 float shade${i}=smoothstep(12.,45.,z${i}-p.y*100.)*step(.5,z${i});
 `).join('')
 const wide=[[-1,-1],[2,-1],[2,2],[-1,2],[0,-2],[3,0],[1,3],[-2,1]].map(([x,y],i)=>`
 float ringZ${i}=dot(sampleTerrain((texel+floor(vec2(${x}.,${y}.)*softWidth)+vec2(.5))/2048.).rg,vec2(255.,65280.));
 ring+=smoothstep(15.,49.,ringZ${i}-p.y*100.)*step(.5,ringZ${i});
 `).join('')
 return `
 vec2 horizonXZ=p.xz-p.y*sunSlope;
 float rangeSun=max(abs(horizonXZ.x),abs(horizonXZ.y));
 vec2 subpix=locationUV*2048.-vec2(.5);
 vec2 texel=floor(subpix);
 vec2 part=fract(subpix);
 ${gather}
 float occluded=mix(mix(shade0,shade1,part.x),mix(shade2,shade3,part.x),part.y);
 float blocker=max(max(z0,z1),max(z2,z3))-p.y*100.;
 float diskR=blocker*${(Math.tan(angle*Math.PI/360)*.01*2048/160).toFixed(10)}*length(vec3(sunSlope.x,1.,sunSlope.y));
 if(diskR>.25){
  float softWidth=clamp(diskR*.5,.65,4.);
  float ring=0.;
  ${wide}
  occluded=mix(occluded,ring*.125,.82*smoothstep(.25,1.,diskR));
 }
 if(rangeSun>76.){
  vec2 distantHeight=sampleHorizon(horizonXZ/320.+vec2(.5)).rg;
  float distantDelta=dot(distantHeight,vec2(255.,65280.))-p.y*100.;
  float farShade=smoothstep(25.,89.,distantDelta)*(1.-smoothstep(153.,159.,rangeSun));
  occluded=mix(occluded,farShade,smoothstep(76.,78.,rangeSun));
 }
 lightFactor=people*(1.-occluded);
 `
}
const foliageLight=`
 // Merged HFS foliage packs transmission in BA. Its alpha is a colour
 // channel and was linearized before the per-material fitting planes.
 vec3 sub=pow(sampleBump(st).rgb,vec3(2.2))*biome.z*props.w;
 sub=pow(max(sub,vec3(.000001)),vec3(biome.x))*props.xyz;
 vec3 backSky=skyFlux.xyz*(skyFlux.w/.235)*max(sh0*.5,sh0-sh1+sh2);
 float wrap=clamp((.5-NL)/2.25,0.,1.);
 float scatterDot=clamp(dot(-V,L),0.,1.);
 float rough=1.-.64*scatterDot*scatterDot;
 float scatter=.36/(3.14159265*rough*rough);
 col+=sub*(backSky*occlusion*.867+key*wrap*scatter*1.47);
`

// Low-frequency indirect return and sky specular in the missing reflection
// lobe. Per-family transfer measured in scene-linear RGB. Light direction,
// occlusion, surface roughness and the two radiance hemispheres drive the response.
function diffuseReturn(kind){
 if(kind==='hall')return `
  float overhang=smoothstep(.04,.61,-faceN.y);
  float indirectPortion=1.-lightFactor*max(0.,dot(L,faceN));
  vec3 undercroft=mix(vec3(1.11,1.15,.82),vec3(1.52,1.465,.706),overhang);
  ambient+=skyFlux.xyz*(skyFlux.w/.235)*sh0*undercroft*(1.43+1.04*overhang)*indirectPortion;
 `
 if(kind==='rock')return `
  sunTransfer*=1.+.05*(1.-exp(-distM*.02));
  ambient*=1.08;
 `
 if(kind==='timber')return 'ambient*=1.09;'
 if(kind==='leaf')return 'ambient*=1.05; sunTransfer*=.79;'
 return ''
}
function reflectedSky(kind,packed){
 if(kind==='leaf')return 'col=mix(col,vec3(dot(col,vec3(.2126,.7152,.0722))),.06);'
 if(kind==='hall')return `
  float nv=clamp(dot(faceN,V),0.,1.);
  float seeSky=clamp(2.*nv*faceN.y-V.y,0.,1.);
  float tileRough=clamp(${packed?'roughAO.r':'.73'},.15,1.);
  float fzero=detail.y*.08;
  float grazing=pow(1.-nv,5.)*(1.-tileRough);
  float fresnel=fzero+(1.-fzero)*grazing;
  float outdoor=smoothstep(.05,.84,normalize(N).y)*(.87+.13*seeSky);
  vec3 archLight=mix(vec3(.208,.216,.113),vec3(.81,1.04,1.061),outdoor);
  float brdf=mix(.69,1.16,seeSky);
  col+=archLight*brdf*min(.154,fresnel)*occlusion*(skyFlux.w/.188);
 `
 const weight={timber:.0011,rock:.0013}[kind]
 if(!weight)return ''
 return `
  float zenith=max(0.,faceN.y);
  col+=vec3(1.07,1.,.78)*occlusion*(.28+.72*zenith)*(skyFlux.w/.188)*${weight.toFixed(5)};
 `
}

export function woodland(s,map,images,lights){
 const {skyIrradiance,haze,canopy}=atmosphere(map.lighting)
 const lightFactor=map.horizon?sunFilter(map.lighting.angle):''
 const common={...lights.uniforms,...s.illumination.contacts,...s.illumination.casters}
 function surface(kind,shader,uniforms,transparent=false){
  const mat=new T.ShaderMaterial({vertexShader:shader.vertex||terrainVertex,fragmentShader:shader.gl,uniforms,side:T.DoubleSide,forceSinglePass:true,transparent,depthWrite:!transparent})
  mat.icePass=shader.pair
  mat.name=kind
  return mat
 }
 const tex=i=>({value:images[i]??images[map.grain]})
 const param=v=>({value:new T.Vector4(...v)})
 const materials=map.surface.map(([kind,id,b,a,tint,[gamma,sat,sss=0,spec=.5,cover=0,contrast=.7,tile=1,ao=0,strength=+(b>=0)],chart=-1,foliar=-1])=>{
  const leaf=kind==='leaf',river=kind==='foam'||kind==='falls',land=kind==='bed'
  const useTransmission=leaf&&b>=0
  const uniforms={...common,props:param(tint),biome:param([gamma,sat,useTransmission?sss:strength,+(leaf||kind==='foam')]),detail:param([leaf?(useTransmission?0:sss):tile,spec,cover,leaf?strength:contrast]),
   texBase:tex(id),texBump:tex(b),texMask:tex(a),texGrain:tex(map.grain)}
  const names=['Base']
  if(map.horizon)names.push('Horizon')
  if(leaf||river)names.push('Mask')
  if(!leaf||useTransmission)names.push('Bump')
  const hasFoliar=leaf&&foliar>=0
  if(hasFoliar){names.push('Foliar');uniforms.texFoliar=tex(foliar)}
  if(land)names.push('Grain')
  const useMoss=cover>0&&!leaf&&!land&&!river&&!!map.top
  const useChart=chart>=0&&!river&&!leaf&&!land
  const paintLayer=leaf&&chart>=0&&map.horizon
  if(useChart||paintLayer){names.push('Chart');uniforms.texChart=tex(chart)}
  if(useMoss){
   names.push('Growth','Rha','MossN')
   uniforms.texGrowth=tex(map.top[0]);uniforms.texMossN=tex(map.top[1]);uniforms.texRha=tex(map.top[2])
  }
  const paintMix=paintLayer?'base=pow(mix(pow(base,vec3(2.2)),pow(sampleChart(st).rgb,vec3(2.2)),paint.y),vec3(.45454545));':''
  const ambientOcclusion=leaf&&map.horizon?'occlusion=mix('+ao.toFixed(5)+',1.,paint.x);':useChart?packed(ao):''
  const expr=river?stream:((leaf?cut:'')+diffuse+paintMix+(leaf?(hasFoliar?twoSided+leafBump:twoSided):land?bed:detail)+grade+ambientOcclusion+(useMoss?growth:'')+skyIrradiance+diffuseReturn(kind)+shade+(useTransmission?foliageLight:'')+reflectedSky(kind,useChart))
  const source=camera+lightFactor+expr+haze+'vec4 resultColor=vec4(col,'+(river?'blend':'1.')+');'
  const program=terrainVariant('marsh-'+kind+(useChart?'A'+ao:'')+(useMoss?'M':'')+(map.horizon?'H':'')+(paintLayer?'VC':'')+(useTransmission?'SSS':'')+(hasFoliar?'Norm':''),names,source)
  return surface(kind,leaf&&map.horizon?painted(program):program,uniforms,river)
 })
 const shader=terrainVariant('marsh-sky',['Field'],canopy)
 const sky=new T.InstancedMesh(new T.SphereGeometry(260,48,28),surface('marsh-sky',shader,{...common,props:param([]),biome:param([]),detail:param([]),texField:tex(map.sky)}),1)
 sky.renderOrder=-30
 sky.layers.enable(4)
 return {materials,sky}
}
