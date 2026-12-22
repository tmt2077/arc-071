import * as T from 'three'
import {temporal} from './resolve.js'
import {indirectLight} from './gpu-indirect.js'

export function optics(s){
 const r=s.renderer
 if(!r.extensions.has('EXT_color_buffer_float'))return null
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const target=new T.WebGLRenderTarget(1,1,{
  type:T.HalfFloatType,format:T.RGBAFormat,
  depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),samples:4,
  generateMipmaps:false,stencilBuffer:false
 })
 const size=new T.Vector2(),film=temporal(s),nearLight=r.native?indirectLight(s):null
 const graded=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,format:T.RGBAFormat,depthBuffer:false,stencilBuffer:false})
 // Track a robust log average of the ungraded floating-point render. The camera
 // state stays on the GPU. One small mip chain integrates the 2,304 probes.
 const buffers=[0,1].map(()=>new T.WebGLRenderTarget(16,16,{type:T.HalfFloatType,
  format:T.RGBAFormat,depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter}))
 let current=0,lastTime=0
 // Downsample only transient highlights. A half-resolution HDR pyramid avoids
 // a full-resolution multi-tap glare pass and remains independent of exposure.
 const fireMap=new T.WebGLRenderTarget(8,8,{type:T.HalfFloatType,
  format:T.RGBAFormat,depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
 const firePass=new T.ShaderMaterial({
  depthWrite:false,depthTest:false,toneMapped:false,
  uniforms:{src:{value:target.texture},pitch:{value:new T.Vector2()}},
  vertexShader:`varying vec2 at;
    void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`
   varying vec2 at;
   uniform sampler2D src;
   uniform vec2 pitch;
   vec3 brightTap(vec2 delta){
    vec3 raw=textureLod(src,at+pitch*delta,0.).rgb;
    float peak=max(raw.r,max(raw.g,raw.b));
    if(!(peak>1.06&&peak<7000.))return vec3(0.);
    return max(raw,vec3(0.))*(min(12.,max(0.,peak-1.06))/peak);
   }
   void main(){
    vec3 v=brightTap(vec2(-.50,.50))+brightTap(vec2(.50,.50))
          +brightTap(vec2(.50,-.50))+brightTap(vec2(-.50,-.50));
    gl_FragColor=vec4(v*.25,1.);
   }
  `
 })
 const meter=new T.ShaderMaterial({
  depthWrite:false,depthTest:false,toneMapped:false,
  uniforms:{frame:{value:target.texture},history:{value:buffers[1].texture},dt:{value:0}},
  vertexShader:`varying vec2 at;
   void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`
   varying vec2 at;
   uniform sampler2D frame,history;
   uniform float dt;
   void main(){
    vec3 total=vec3(0.);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
     vec2 uv=at+vec2(x,y)/48.;
     vec3 c=textureLod(frame,uv,0.).rgb;
     float y0=dot(c,vec3(.2126,.7152,.0722));
     float l=y0>=0.&&y0<500.?clamp(y0,.012,2.6):.18;
     total+=vec3(log2(l),smoothstep(.44,1.25,l),l);
    }
    total/=9.;
    vec3 prev=textureLod(history,vec2(.5),4.).rgb;
    float gain=dt>=1.?1.:1.-exp(-dt*4.85);
    gl_FragColor=vec4(mix(prev,total,gain),1.);
   }
  `
 })
 function measure(){
  const n=performance.now()*.001
  meter.uniforms.dt.value=lastTime>0?n-lastTime:1
  lastTime=n
  meter.uniforms.history.value=buffers[current].texture
  current=1-current
  lens.material=meter
  r.setRenderTarget(buffers[current]);r.render(scene,camera)
  lens.material=mat
  mat.uniforms.exposureStats.value=buffers[current].texture
 }
 async function inspect(){
  const samples=new Uint16Array(16*16*4),values=[0,0,0,0]
  if(r.native){
   const d=r.device,commands=d.createCommandEncoder(),texture=r.images.frame(buffers[current]).target.tex
   const out=d.createBuffer({size:4096,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
   commands.copyTextureToBuffer({texture},{buffer:out,bytesPerRow:256},[16,16])
   d.queue.submit([commands.finish()])
   await out.mapAsync(GPUMapMode.READ)
   const raw=new Uint16Array(out.getMappedRange())
   for(let y=0;y<16;y++)samples.set(raw.subarray(128*y,128*y+64),64*y)
   out.unmap();out.destroy()
  }else r.readRenderTargetPixels(buffers[current],0,0,16,16,samples)
  for(let i=0;i<samples.length;i++)values[i%4]+=T.DataUtils.fromHalfFloat(samples[i])/256
  return values
 }
 const mat=new T.ShaderMaterial({
  depthTest:false,depthWrite:false,
  uniforms:{...uniforms63(buffers[0].texture),scatterMap:{value:fireMap.texture},burst:{value:0},
   zrFront69:{value:new T.Vector3()},zrColumn69:{value:new T.Vector3()},zrZenith69:{value:new T.Vector3()},zrFlow69:{value:new T.Vector3()},zrVortex69:{value:new T.Vector3()},zrEnabled69:{value:0},cuePosition:{value:new T.Vector4()},cueCurve:{value:new T.Vector4()},cueGrade:{value:new T.Vector4()},cueStrike:{value:new T.Vector4()},
   exposureStats:{value:buffers[0].texture},lensY:{value:1},passId:{value:0},radiance:{value:target.texture},zAtlas:{value:target.depthTexture},
   station:{value:new T.Vector3()},airGrid:{value:s.air},viewBasis:{value:new T.Matrix3()},eyeLevel:{value:0},sunAxis:{value:s.dome.material.uniforms.dir.value},
   invSize:{value:new T.Vector2()},portrait:{value:0},subject:{value:420},planes:{value:new T.Vector2()}},
  vertexShader:`
   varying vec2 at;
   void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}
  `,
  fragmentShader:`
   uniform int passId;
   uniform sampler2D exposureStats;
   uniform float lensY;
   uniform sampler2D radiance;
   uniform highp sampler2D zAtlas;
   uniform vec2 invSize;
   uniform vec2 planes;
   uniform mat3 viewBasis;
   uniform vec3 sunAxis;
   uniform float eyeLevel;
   uniform vec3 station;
   uniform highp sampler3D airGrid;
   // Integrate scattering below the eaves. The RG volume stores unblocked
   // sunlight and sky from the same opaque high-poly acceleration structure.
   vec3 colonnade(vec3 raw,vec3 ray){
    vec3 dir=vec3(-ray.z,ray.x,ray.y);
    float march=min(15400.,length(dir));
    vec3 delta=normalize(dir)*march;
    vec3 endPoint=station+delta;
    if(max(station.x,endPoint.x)<5160.||min(station.z,endPoint.z)>4700.||abs(endPoint.y)>8550.)return raw;
    vec3 scaled=delta/vec3(16384.,9216.,5120.);
    vec3 origin=(station+vec3(1600.,4608.,320.))/vec3(16384.,9216.,5120.);
    float trans=1.;vec3 inscattered=vec3(0.);
    const int taps=12;
    float stride=march/float(taps);
    for(int k=0;k<taps;k++){
     float t=(float(k)+.5)/float(taps);
     vec3 pos=station+t*delta;
     vec2 vis=textureLod(airGrid,origin+t*scaled,0.).rg;
     float entry=smoothstep(4920.,7710.,pos.x)*(1.-smoothstep(2470.,4860.,pos.z))*(1.-smoothstep(3660.,4560.,abs(pos.y)));
     float interior=smoothstep(7630.,8440.,pos.x);
     float weight=entry*(.000046+.000192*interior)*stride;
     float hit=1.-exp(-weight);
     vec3 glow=mix(vec3(.045,.030,.019),vec3(.053,.033,.018),interior)+vis.x*vec3(.124,.078,.043)+vis.y*vec3(.018,.016,.014);
     inscattered+=trans*glow*hit;
     trans*=1.-hit;
    }
    return raw*trans+inscattered;
   }
   uniform float portrait;
   uniform float subject;
   varying vec2 at;
   float distanceAt(vec2 coord){
    float depth=textureLod(zAtlas,coord,0.).r;
    return planes.x*planes.y/max(planes.x,planes.y*(1.-depth)+planes.x*depth);
   }
   // Recover the tangent plane from same-side depth neighbours. Each tap
   // subtends a physical disk around the surface, bounded in screen space.
   // Keep the sample pattern stationary to avoid shimmer in motion.
   float nearOcclusion(float z,float material){
    bool tissue=material>.065&&material<.19;
    if(z>10800.||(!tissue&&material<.94)||z<42.)return 1.;
    vec2 axis=(at*2.-1.)*vec2(invSize.y/invSize.x,1.)/lensY;
    vec3 P=vec3(axis,-1.);
    float scale=2.*invSize.y/lensY,cm=scale*z;
    vec2 u=vec2(invSize.x,0.),v=vec2(0.,invSize.y);
    vec2 za=vec2(distanceAt(at+u),distanceAt(at+v))-z;
    vec2 zb=z-vec2(distanceAt(at-u),distanceAt(at-v));
    vec2 dz=mix(za,zb,lessThan(abs(zb),abs(za)));
    vec3 normal0=cross(vec3(cm,0.,0.)+P*dz.x,vec3(0.,cm,0.)+P*dz.y);
    vec3 N=normal0*inversesqrt(max(dot(normal0,normal0),1e-10));
    float R=clamp(12.+z*.016,17.,62.);
    if(tissue)R=clamp(2.+z*.019,3.2,8.25);
    float pixels=min(R/cm,tissue?77.:46.);
    float occ=0.;
    vec2 delta=vec2(.551,.835);
    for(int i=0;i<12;i++){
     float t=(float(i)+1.)*.0833333;
     vec2 offset=round(delta*max(1.62,pixels*t*t));
     float sampleZ=distanceAt(at+invSize*offset);
     vec3 hit=vec3(offset*(scale*sampleZ),0.)+(sampleZ-z)*P;
     float len=dot(hit,hit);
     float weight=1.-smoothstep(.014,1.,len/(R*R));
     float horizon=(dot(hit,N)-.026*cm)*inversesqrt(max(.0001,len));
     occ+=weight*max(0.,horizon-.078);
     delta=mat2(-.73737,-.67549,.67549,-.73737)*delta;
    }
    return 1.-min(tissue?.38:.49,occ*(tissue?.126:.151))*(1.-smoothstep(5900.,10800.,z));
   }
   bool invalidColor(vec3 c){return any(equal(floatBitsToUint(c)&uvec3(0x7f800000u),uvec3(0x7f800000u)))||any(greaterThan(abs(c),vec3(3200.)));}
   vec3 screenSample(vec2 coord){
    vec3 c=textureLod(radiance,coord,0.).rgb;
    if(invalidColor(c)){
     c=texelFetch(radiance,clamp(ivec2(coord/invSize),ivec2(0),textureSize(radiance,0)-ivec2(1)),0).rgb;
     if(invalidColor(c))c=textureLod(radiance,coord+invSize*vec2(1.9,2.8),0.).rgb;
     if(invalidColor(c))c=vec3(.095,.09,.085);
    }
    return clamp(c,vec3(0.),vec3(34.));
   }
   uniform sampler2D scatterMap;
   uniform float burst;
   uniform vec4 cuePosition,cueCurve,cueGrade,cueStrike;
   vec3 bloom(vec2 p,float lod){
    vec2 d=exp2(lod)*invSize*1.29;
    vec3 h=textureLod(scatterMap,p+vec2(d.x,d.y),lod).rgb;
    h+=textureLod(scatterMap,p+vec2(-d.x,d.y),lod).rgb;
    h+=textureLod(scatterMap,p-vec2(d.x,d.y),lod).rgb;
    h+=textureLod(scatterMap,p+vec2(d.x,-d.y),lod).rgb;
    return h*.25;
   }

   uniform vec3 zPColumn,zPCut,zPDensity,zPFront,zPVortex,zPZenith,zPFlow;
   uniform sampler2D zPtable,zPcurl,zPnoise,zPpyro;
   float zpSat(float x){return clamp(x,0.,1.);}
   vec3 zpRead(vec2 p){
    vec3 value=screenSample(clamp(vec2(p.x,1.-p.y),.5*invSize,1.-.5*invSize));
    #ifdef TONE_MAPPING
     value=toneMapping(value);
    #endif
    return linearToOutputTexel(vec4(value,1.)).rgb;
   }
   vec3 zpGrade(vec3 InputScene,float zDepth,vec2 zpTop){
    vec3 Anchor=vec3(cuePosition.xy,cueStrike.w),Center=vec3(cuePosition.zw,cueCurve.w);
    vec3 Curve=cueCurve.xyz,Grade=cueGrade.xyz,Pulse=cueStrike.xyz;
vec2 zCoord=zpTop;
vec3 color=InputScene.rgb;
vec2 aspect=vec2(invSize.y/invSize.x,1.);
vec2 delta=zCoord-Anchor.xy;
float radial=length(delta*aspect);
vec2 wave=zCoord-Center.xy;
float r=length(wave*aspect);
float weight=Pulse.y,mag=Pulse.x;
float slope=Curve.x;
float throb=Curve.y;
float range=Curve.z;
float gate=Grade.z;
float pulse=gate==0.?max(0.,-Curve.y):0.;
if(pulse>.001&&radial<.052){
 vec2 bend=delta*pulse*.15*exp(-radial*radial*2180.);
 vec2 lensUV=(zCoord+bend);
 color=mix(color,zpRead(lensUV),pulse*.58*(1.-smoothstep(.031,.052,radial)));
}
float shock=Grade.y;
float a0=abs(r-(.69-1.58*shock))*17.;
float width=exp(-a0*a0)*shock;
float a1=abs(r-(.08+min(.82,Pulse.z*2.2)))*19.;
float result=exp(-a1*a1)*weight;
vec2 cursor=mix(delta,wave,weight);
float border=smoothstep(.145,.72,radial);
float axial=gate*slope*(.25+.75*smoothstep(.075,.43+range*.48,radial));
float zoom=.76*axial+gate*smoothstep(64.,71.,zPCut.z*30.)*(1.-smoothstep(77.,84.,zPCut.z*30.))*.017*smoothstep(.019,.505,r)+gate*mag*(.041+.011*zPCut.y)*smoothstep(.06,.48,r)+weight*.102*smoothstep(.045,.55,r)+Anchor.z*.015*border;
vec2 offset=wave/max(.092,r)*(.015*width+.009*result);
if(abs(zoom)>.0009||width+result>.014){
 vec3 mixColor=vec3(0.);
 vec3 sum=vec3(0.);
 int count=abs(zoom)>.043?32:abs(zoom)>.018?13:6;
  for(int i=0;i<count;i++){
  float t=(float(i)+.5)/float(count);
  vec3 w=1.-abs(vec3(.31,.50,.69)-t)*1.3;
  vec2 tap=zCoord+offset-cursor*zoom*(t-.13);
  vec2 sceneUV=(tap);
  mixColor+=w*zpRead(sceneUV);
  sum+=w;
 }
 float blending=min(.81,abs(zoom)*12.+(width+result)*.73);
 color=mix(color,mixColor/sum,blending);
}
float shadow=gate*(.088+.268*mag+.082*throb);
float vignette=(1.-Center.z)*gate*.314;
float depthK=smoothstep(925.,4380.,zDepth);
float lum=dot(color,vec3(.2126,.7152,.0722));
float ember=smoothstep(.025,.29,color.r-max(color.g,color.b));
color=mix(color,lum*vec3(.89,.955,1.04),(.187+.156*mag)*gate*depthK*(1.-ember));
float vivid=smoothstep(.62,.997,max(color.r,max(color.g,color.b)));
float ion=gate*ember*mag;
color*=mix(vec3(1.),vec3(1.146,.653,.574),ion*(1.-.9*smoothstep(.67,1.,lum)));
shadow*=1.-.955*vivid;
vignette*=1.-.832*vivid;
color*=max(.24,1.-shadow*(.61+.34*depthK)-vignette*border);
color*=max(.73,1.-gate*(Grade.x-1.)*border*.22);
color+=vec3(1.,.068,.023)*(result*.044+width*.14+exp(-12.*r*r)*weight*.073);
// Integrate a soft, finite plume along the view ray. Depth terminates the integral.
if(zPDensity.x>.002&&zPColumn.x>64.){
 vec3 preScatter67=color;
 float clipFrame67=zPCut.z*30.;
 float gateX67=max(64.,zPCut.x*zPColumn.x);
 float visible67=mix(8350.,7484.,smoothstep(17.,69.,clipFrame67));
 visible67=mix(visible67,5710.,smoothstep(68.,79.,clipFrame67));
 float imageScale67=clamp(gateX67/visible67,.085,1.);
 vec2 axis67=zPColumn.yz/gateX67;
 vec2 point67=vec2(zCoord.x-.5,(.5-zCoord.y)/aspect.x)-axis67;
 float bloomPeak67=smoothstep(36.,46.,clipFrame67)*(1.-smoothstep(54.,72.,clipFrame67));
 float pinch67=smoothstep(34.2,37.7,clipFrame67)*(1.-smoothstep(38.5,41.4,clipFrame67));
 float width67=mix(19.,12.,bloomPeak67);
 vec2 shape67=point67*vec2(.922,1.257);
 float lobe67=exp2(-width67*dot(shape67,shape67));
 vec3 ray=vec3(1.,(zCoord.x-.5)*zPCut.x,(.5-zCoord.y)*zPCut.x/aspect.x);
 float falling=zPCut.y;
 float phase=zPCut.z;
 vec3 axis=mix(vec3(2180.,2590.,1540.),vec3(1610.,1350.,1120.),falling);
 axis*=imageScale67;
 vec3 o=zPColumn.xyz/axis;
 vec3 rd=ray/axis;
 float f=dot(rd,rd);
 float start=dot(o,rd)/f;
 float within=min(zDepth,26000.)-start;
 vec3 foot=o-rd*start;
 float fade=smoothstep(-1.05,.73,within*sqrt(f));
 float thick=smoothstep(0.,470.,start)*exp2(-1.23*dot(foot,foot))*fade;
 vec2 scroll=vec2(.17,.3)*phase;
 vec2 coord=foot.yz+vec2(.43,-.33)*foot.x;
 vec4 c0=texture(zPnoise,coord*.32+scroll*.05);
 vec4 c1=texture(zPnoise,coord*.75-scroll*.1+c0.gr*.12);
 float level=zpSat(1.5*c0.r+.75*c1.r);
 float rimLight=smoothstep(0.,2000.,zDepth);
 float air=exp2(-1.8*dot(foot.yz,foot.yz))*smoothstep(.0,.82,zDepth/max(start,150.));
 float surface=(1.-fade)*zpSat((zDepth-120.)/1270.)*exp2(-.8*dot(foot.yz,foot.yz));
 float p0=(thick+.69*surface+.116*air)*zPDensity.x*(.57+.357*level);
 float burstColor=clamp(zPDensity.z,0.,1.);
 float ampl=p0*(1.-.405*falling);
 float soften=smoothstep(.18,.91,lum);
 float bleach=smoothstep(.36,.96,color.r)*zpSat(ion*2.4);
 color*=1.-vec3(.025,.23,.29)*ampl*(1.-.83*vivid);
 float flashTime=phase*30.;
 float zTransient=(1.-smoothstep(63.,74.,flashTime))+.84*smoothstep(74.,99.,flashTime);
 float distMix=1.-smoothstep(93.,134.,flashTime);
 float frost=zpSat((.11+.51*zTransient)*zPDensity.x+.375*zPDensity.y);
 float chargeZ=smoothstep(8.,24.,flashTime)*(1.-smoothstep(57.,73.,flashTime));
 float pathFog=(.22+.44*smoothstep(0.,3600.,zDepth))*(1.-.94*vivid)*frost;
 float pulseZ=smoothstep(40.,47.,flashTime)*(1.-smoothstep(55.,65.,flashTime));
 vec3 lowerZ=foot-vec3(0.,.346,.457);
 float leftZ=exp2(-2.62*dot(lowerZ,lowerZ))*(.326+.661*level);
 float burstZ=smoothstep(18.,34.,flashTime)*(1.-smoothstep(52.,63.,flashTime));
 vec3 horizontalZ=(foot-vec3(0.,0.,-.31))*vec3(.8,.51,1.39);
 float lateralZ=exp2(-2.16*dot(horizontalZ,horizontalZ))*(.48+.712*level)*burstZ;
 pathFog*=1.-.265*chargeZ;
 color*=1.-vec3(.132,.151,.135)*pulseZ*(1.-.82*vivid);
 vec3 frostTint=mix(vec3(.704,.682,.721),vec3(.94,.887,.903),zpSat(falling+zPDensity.y));
 color=mix(color,frostTint,pathFog*.825);
 color+=ampl*(1.-.89*vivid)*vec3(.28,.079,.08)*(1.-.244*chargeZ);
 color+=vec3(.224,.026,.014)*leftZ*pulseZ*(1.-.82*vivid);
 color+=vec3(.14,.024,.019)*lateralZ*(1.-.72*vivid);
 // Long-path attenuation in blowing snow. Falloff is evaluated zCoord the
 // projection of the live charge / strike, and truncated by the scene depth.
 float rise48=smoothstep(20.,48.,flashTime)*(1.-smoothstep(56.,63.,flashTime));
 float heat48=smoothstep(47.,51.,flashTime)*(1.-smoothstep(54.,60.,flashTime));
 float ground48=smoothstep(71.,80.,flashTime)*(1.-smoothstep(102.,128.,flashTime));
 float clear48=smoothstep(90.,106.,flashTime)*(1.-smoothstep(129.,146.,flashTime));
 float sweep48=exp2(-.638*dot(foot,foot))*(.672+.409*level)*smoothstep(.05,.87,zDepth/max(150.,start));
 float source48=zpSat((.59*rise48+.823*ground48+.36*clear48)*zPDensity.x);
 float v48=(1.-.82*vivid);
 vec3 mix48=mix(vec3(.699,.733,.851),vec3(.963,.81,.826),ground48*.86+.11*rise48);
 float lift48=zpSat(.667*fade+.55*surface+.16*air);
 color=mix(color,mix48,v48*lift48*(.321*source48+.328*clear48*zPDensity.y)*(1.-.22*chargeZ));
 float overZ=smoothstep(86.,107.,flashTime)*(1.-smoothstep(126.,153.,flashTime));
 vec3 canopyZ=foot-vec3(0.,.184,-.612);
 float hazeZ=exp2(-1.63*dot(canopyZ,canopyZ))*overZ*(.47+.62*level);
 color+=vec3(.275,.025,.031)*hazeZ*(1.-.51*vivid);
 color+=vec3(.193,.061,.066)*sweep48*source48*(1.-.77*vivid);
 vec3 field48=foot-vec3(0.,.258,.416);
 float bloom48=exp2(-3.17*dot(field48,field48))*zPDensity.x*lift48;
 color+=vec3(.29,.032,.027)*bloom48*(heat48+.265*rise48)*(.54+.59*level);
 // Never hide the fully resolved stroke underneath a larger highlight.
 color.gb+=vec2(.093,.121)*vivid*zPDensity.x*(.44*rise48+.72*ground48+.61*clear48);

 float lineK=exp2(-foot.z*foot.z*86.)*exp2(-foot.y*foot.y*2.1);
 float hit=smoothstep(78.,85.,flashTime)*(1.-smoothstep(96.,119.,flashTime));
 color+=lineK*hit*vec3(.164,.22,.193)*(1.-.71*vivid)*fade;
 color.g+=.092*mag*ember*(1.-falling);
 color.b+=.081*mag*ember*(1.-falling);
 color.gb*=1.-bleach*vec2(.24,.20)*(1.-smoothstep(.63,.9,lum));
 // Keep detail in the red core and lift the halo as the source recedes.
 float tail=zPDensity.y*gate;
 color+=vec3(.18,.225,.24)*tail*(1.-lum);
 float local=exp2(-4.*dot(foot,foot))*(1.-vivid);
 color*=1.-vec3(.17,.31,.29)*local*zPDensity.x*falling;
 color=mix(color,color.bgr*vec3(1.,.92,1.05),.019*ampl);
 
 float floorNear=zpSat((start-zDepth+1890.)/2500.);
 float touch=smoothstep(57.,77.,flashTime)*(1.-smoothstep(94.,134.,flashTime));
 float albedo=smoothstep(.57,.86,lum)*(1.-.89*vivid);
 float lightLoss=smoothstep(.018,.29,zPCut.y+.21*zPDensity.x);
 float shadowK=exp2(-.31*dot(foot,foot));
 color*=1.-vec3(.13,.19,.21)*lightLoss*floorNear*shadowK*zpSat(.59+albedo)*(1.-vivid);
 float defocus=exp2(-dot(foot,foot)*.27)*(1.-smoothstep(.37,.99,vivid));
 float grayLift=defocus*zPDensity.x*(.109+.18*falling)*smoothstep(1130.,4400.,zDepth);
 color=mix(color,mix(vec3(.594,.669,.737),vec3(.883,.75,.790),touch),grayLift);
 color*=1.-falling*.18*exp2(-dot(foot,foot)*.36)*(1.-burstColor*.68)*(1.-vivid);

 // Hold the cold snow zCoord the rim. A volume cannot illuminate an opaque
 // object between the lens and its source. The same projected depth is used
 // in both directions. Tone and white-core compression happen only once.
 float breakup67=clamp(.831+.71*(level-.62),.51,1.147);
 float lens67=.023+.977*lobe67;
 float light67=(.465+.464*bloomPeak67+.163*falling)*(1.-.84*pinch67);
 float wall67=smoothstep(.075,.88,zDepth/max(64.,zPColumn.x));
 float glow67=zpSat(light67*lens67*breakup67*wall67);
 color=mix(preScatter67,color,glow67);
 // Recover the weapon light and its finite in-scatter. The compact red
 // response is measured in the supplied sequence relative to the much
 // longer parent emission. It never fills a camera-facing polygon.
  if(zPFront.x<-.5&&zPFront.z==0.&&zPVortex.x>64.){
  float aperture77=zPCut.x*zPVortex.x;
  float cap77=clamp(aperture77/visible67,.066,1.);
  float radius77=1300.*cap77;
  float atRay77=dot(ray,zPVortex.xyz)/max(.001,dot(ray,ray));
  vec3 to77=(ray*atRay77-zPVortex.xyz)/radius77;
  float depth77=(zDepth-atRay77)/radius77;
  float guard77=smoothstep(-.92,.27,depth77)*smoothstep(145.,675.,atRay77);
  guard77*=smoothstep(.13,.82,zDepth/max(64.,atRay77));
  float lamp77=zpSat(zPFront.y/1124.558);
  float shape77=dot(to77,to77);
  float core77=exp2(-8.4*shape77);
  float spread77=exp2(-.975*shape77);
  float source77=exp2(-.57*shape77);
  float fibers77=clamp(.734+.494*c0.r+.221*c1.r+.132*c0.g,.67,1.18);
  // Relative to take 53, the dark shoulder is visible on source frames
  // 25184..25188. The 120 Hz lamp envelope controls its actual exposure.
  float shoulder77=smoothstep(43.63,45.04,clipFrame67)*(1.-smoothstep(46.35,51.3,clipFrame67));
  float swell77=smoothstep(19.,34.,clipFrame67)*(1.-smoothstep(63.,73.,clipFrame67));
  float rise77=smoothstep(37.9,40.4,clipFrame67)*(1.-smoothstep(41.1,44.1,clipFrame67));
  float fall77=smoothstep(53.6,59.2,clipFrame67)*(1.-smoothstep(67.4,71.,clipFrame67));
  float retain77=(1.-.78*vivid)*guard77;
  float smoke77=lamp77*shoulder77*(1.-.47*core77)*spread77*fibers77;
  float gust77=source77*(.091*swell77+.132*lamp77+.098*fall77)*fibers77;
  float absorb77=zpSat(.806*smoke77+gust77)*retain77;
  color*=1.-vec3(.073,.97,1.)*absorb77;
  color+=vec3(.089,.006,.005)*swell77*source77*(1.-.65*core77)*fibers77*retain77;
  color+=vec3(.133,.152,.135)*rise77*spread77*(1.-.43*core77)*retain77;
  color+=vec3(.18,.147,.132)*core77*fall77*retain77;

  // The lamp and the stroke heat the same ash. Per-wavelength extinction
  // uses the native 120 Hz light, never the display or simulation tick.
  vec2 wind81=vec2(.091,-.137)*phase;
  vec2 adv81=to77.yz+vec2(.46,-.22)*to77.x;
  vec2 spiral81=textureLod(zPcurl,adv81*.367+wind81,.91).rg;
  vec2 billow81=textureLod(zPcurl,adv81*.922+wind81-.186*spiral81.gr,1.19).rg;
  vec2 offset81=vec2(.22,.29)*(spiral81-.37)+.169*(billow81-.33);
  vec3 cloud81=to77+vec3(0.,offset81);
  cloud81*=vec3(.91,.814,1.037);
  float outer81=exp2(-.531*dot(cloud81,cloud81));
  float shape81=clamp(.572+.704*spiral81.g+.628*billow81.r+.117*c0.g,.529,1.51);
  float hold81=smoothstep(43.1,45.1,clipFrame67)*(1.-smoothstep(46.03,49.21,clipFrame67));
  float seed81=smoothstep(7.,21.,clipFrame67)*(1.-smoothstep(53.2,65.5,clipFrame67));
  float lift81=smoothstep(46.3,47.55,clipFrame67);
  float fog81=guard77*outer81*(1.-.789*vivid);
  float ash81=lamp77*hold81*zpSat(shape81*shape81*.938);
  float ashMask81=(1.-core77*(.56+.423*lift81))*fog81;
  float absorb81=zpSat(ashMask81*(.746*ash81+.234*seed81*shape81));
  color*=1.-vec3(.183,.878,.907)*absorb81;
  color+=vec3(.062,.002,.002)*seed81*shape81*ashMask81*(1.-hold81);
  float hot77=smoothstep(45.53,46.28,clipFrame67)*(1.-smoothstep(46.47,49.64,clipFrame67));
  color+=vec3(.174,.317,.307)*lamp77*hot77*exp2(-23.*shape77)*guard77*(1.-.47*vivid);
 }

}
// Branch halo. Two radii in the scene buffer zSample actual red energy.
// Clamp coordinates to this eye view and never put a flare across the HUD.
if(gate>.001&&zPDensity.x>.0008){
 vec2 anchorUV=mix(Anchor.xy,Center.xy,zPCut.y);
 vec2 pos=zCoord-anchorUV;
 vec2 unit=pos*aspect*inversesqrt(max(.0001,dot(pos*aspect,pos*aspect)));
 vec2 tangent=vec2(-unit.y,unit.x)/aspect;
 vec2 along=unit/aspect;
 vec2 angular=tangent*(.5+.9*smoothstep(.09,.71,length(pos*aspect)));
 float narrowLobe=0.,broadLobe=0.;
 vec3 soft=vec3(0.);
  for(int j=0;j<4;j++){
  float sgn=(j&1)==0?-1.:1.;
  vec2 dir=(j<2?angular:.615*angular+along*.72)*sgn;
  vec2 uv0=(zCoord+dir*.0031);
  vec2 uv1=(zCoord+dir*.0137);
  vec3 nearC=zpRead(uv0);
  vec3 farC=zpRead(uv1);
  float low=zpSat(nearC.r-.63*nearC.g-.37*nearC.b-.062);
  float farL=zpSat(farC.r-.63*farC.g-.37*farC.b-.074);
  narrowLobe+=low*.25;
  broadLobe+=farL*.25;
  soft+=nearC*.25;
 }
 float rawRed=zpSat(InputScene.r-.65*InputScene.g-.35*InputScene.b);
 float m=zPDensity.x;
 float fringe=zpSat((max(rawRed,narrowLobe)-.038)*3.2);
 float haze=max(0.,narrowLobe*.67+broadLobe*.54-rawRed*.44-.048);
 vec3 contrast=soft-InputScene.rgb;
 color+=clamp(contrast,-.6,.6)*fringe*m*(.14-.108*zPCut.y);
 color+=vec3(.58,.083,.105)*haze*(.3+m);
 vec3 spread=vec3(1.,.13,.10)*zpSat(.41*broadLobe+.14*narrowLobe)*fringe*(1.-smoothstep(.5,.95,narrowLobe));
 color+=spread*.44;
 float fringe48=zpSat((.63*broadLobe+.79*narrowLobe)*1.19)*(1.-.46*rawRed);
 color+=m*fringe48*vec3(.173,.047,.055);
 color+=m*fringe48*clamp(contrast,-.33,.27)*.213;
 float stage81=zPCut.z*30.;
 float reach81=smoothstep(71.,77.,stage81)*(1.-smoothstep(97.,119.,stage81));
 float edge81=zpSat((broadLobe*.673+narrowLobe*1.047-.013)*2.72);
 float flare81=reach81*edge81*(1.-.86*vivid)*smoothstep(.05,.37,length(pos*aspect));
 color*=1.-vec3(.011,.209,.241)*flare81;
 color+=vec3(.196,.005,.003)*flare81*(1.-.737*rawRed);

}

// Volumetric contribution of the hot wake, smoke and displaced snow.
// World-space, centered zCoord the hit test, clipped against resolved scene depth.
// The LUT has 23 radial samples, 24 heights and 65 time samples.
// Each cell is extinction and emission per metre. Reconstruct depth here.
 if(zPFront.y<-.0001 && zPFront.z>.0001 && zPVortex.x>0.){
 vec3 d=normalize(vec3(1.,(zCoord.x-.5)*zPCut.x,(.5-zCoord.y)*zPCut.x/aspect.x));
 vec3 dz=normalize(zPZenith.xyz);
 vec3 dx=normalize(cross(dz,zPFlow.xyz));
 vec3 dy=cross(dx,dz);
 float span67=5635.+263.*smoothstep(78.,116.,zPCut.z*30.);
 float space67=clamp(span67/max(64.,zPCut.x*zPVortex.x),1.,12.);
 vec3 L=zPVortex.xyz*space67;
 vec3 dv=vec3(dot(d,dx),dot(d,dy),dot(d,dz));
 vec3 off=-vec3(dot(L,dx),dot(L,dy),dot(L,dz));
 float t0=dot(d,L);
 vec3 gap=d*t0-L;
 float q=clamp(zPCut.z*30.-71.,.0001,63.998);
 float clock=(q-5.)/30.;
 float a=dot(dv.xy,dv.xy);
 float b=dot(off.xy,dv.xy);
 float c=dot(off.xy,off.xy)-2208.*2208.;
 float h=b*b-a*c;
 float nearT=max(12.,(-b-sqrt(max(h,0.)))/max(a,.00001));
 float maxT=min(48000.,zDepth*space67)/max(.0001,d.x);
 float farT=min(maxT,(-b+sqrt(max(h,0.)))/max(a,.00001));
 float ib=1./(abs(dv.z)>.00001?dv.z:.00001);
 float head=(1980.-off.z)*ib;
 float floorT=(-46.-off.z)*ib;
 nearT=max(nearT,min(head,floorT));
 farT=min(farT,max(head,floorT));
  if(h>0.&&farT>nearT){
  vec3 emission=vec3(0.);
  float trans=1.;
  float stepT=(farT-nearT)/31.;
  float jitter39=fract(52.982*.01+52.982*fract(dot(floor(zCoord*vec2(1280.,720.)),vec2(.06711056,.00583715))));
  vec3 pos=off+dv*(nearT+stepT*(.13+.74*jitter39));
  float timeA=floor(q);
  float hot=smoothstep(.5,6.,q)*(1.-smoothstep(21.,39.,q));
  float snow=smoothstep(7.,15.,q)*(1.-smoothstep(29.,52.,q));
  float pulse=smoothstep(3.,7.,q)*(1.-smoothstep(10.,18.,q));
  float key=clamp(abs(zPFront.y)*64.,0.,62.94);
  vec2 tileA=vec2(mod(floor(key),8.),floor(key*.125));
  vec2 tileB=vec2(mod(floor(key)+1.,8.),floor((key+1.)*.125));
  vec3 stepD=dv*stepT;
   for(int i=0;i<31;++i,pos+=stepD){
   if(trans<.008)break;
   float l=length(pos.xy);
   vec2 radial=pos.xy/max(19.,l);
   vec2 wind=vec2(.091,-.137)*clock;
   vec2 adv=pos.xy-radial*zPFront.x*.46;
   vec2 x=adv*vec2(.00091,.00068)+pos.z*vec2(.00057,-.00173)+wind;
   vec4 A=textureLod(zPcurl,x*.36,.91);
   A.a=A.r;
   vec4 B=textureLod(zPcurl,x*.95+wind-.19*A.ga,1.19);
   B.a=B.g;
   vec2 v=vec2(dot(adv,vec2(.62,.48))*.00136,.43-pos.z*.00136);
   vec2 sw=clamp(.5+v+.18*vec2(A.g,B.r)-.075,.03,.97);
   vec4 f0=textureLod(zPpyro,(sw+tileA)*.125,.05).rrrr;
   vec4 f1=textureLod(zPpyro,(sw+tileB)*.125,.05).rrrr;
   vec4 cell=mix(f0,f1,fract(key));
   float warp=(A.a*.6+B.r*.4-.352);
   float noise=(B.a*.74+A.r*.26-.36);
   float fine=clamp(.88+.252*cell.a+.69*warp+1.02*noise,.36,1.64);
   float rim=smoothstep(.05,.61,l/1152.);
   float drift=(.59+.81*rim)*1.44;
   vec2 coord=vec2(l+drift*(155.*warp+53.*noise),pos.z+drift*(116.*noise+39.*warp));
   float spread32=1.-.052*(1.-smoothstep(7.,12.,q))-.128*smoothstep(14.,21.,q);
   vec2 gx=clamp(vec2(coord.x*spread32/94.,(coord.y+42.)/92.),vec2(0.),vec2(22.,23.));
   vec2 uv=(gx+vec2(.5,timeA*24.+.5))/vec2(23.,1560.);
   vec4 nu=textureLod(zPtable,uv,0.);
   vec4 nv=textureLod(zPtable,uv+vec2(0.,1./65.),0.);
   vec4 coeff=mix(nu,nv,fract(q))*fine;
   float clip=(1.-smoothstep(1820.,2105.,l))*(1.-smoothstep(1610.,1880.,pos.z))*smoothstep(-44.,-7.,pos.z);
   float fit=stepT*.01*clip;
   float low32=1.-smoothstep(95.,267.,pos.z);

   float lag=smoothstep(8.,15.,q);
   float soft32=smoothstep(1.,6.,q)*(1.-smoothstep(14.,26.,q));
   float shell32=exp2(-1.72*pow(abs(l-zPFront.x*.71)/(149.+.14*zPFront.x),2.)-1.53*pow(abs(pos.z-327.-noise*175.)/238.,2.));
   float plume32=exp2(-2.31*pow(abs(l)/(293.+.39*zPFront.x),2.)-.93*pow(abs(pos.z-465.+warp*156.)/331.,2.));
   float ash32=(.062*shell32+.033*plume32)*clip*soft32*fine;
   float e32=1.+.23*soft32*(1.-low32);
   float ext=(coeff.r*e32*(1.+.47*soft32)+ash32)*fit;
   float toss39=smoothstep(9.,15.,q)*(1.-smoothstep(29.,44.,q));
   float shallow39=1.-smoothstep(85.,271.,pos.z);
   vec3 src=coeff.gba*fit*(1.-.66*shallow39*toss39);
   src*=1.-.26*smoothstep(310.,1011.,pos.z);
   ext*=1.-.61*shallow39*toss39;
   float heat32=smoothstep(8.,14.,q);
   float shellFade=exp2(-.68*pow(abs(pos.z-280.)/319.,2.));
   float heatMask=(1.-heat32)*shellFade;
   src*=1.-vec3(.502,.226,.219)*heatMask;
   src+=vec3(.076,.009,.012)*ash32*fit;
   float roll32=exp2(-2.25*pow(abs(pos.z-61.-153.*noise)/109.,2.)-1.38*pow(abs(l-zPFront.x*.72-201.*warp)/(91.+.132*zPFront.x),2.));
   float snow32=roll32*clip*max(.21,1.+1.77*warp+1.19*noise)*smoothstep(6.,14.,q)*(1.-smoothstep(27.,53.,q));
   ext+=snow32*.021*fit;
   src+=.147*snow32*vec3(.217,.188,.182)*fit;
   float t=exp2(-ext*1.442695);
   float w=ext<.003?1.-ext*.5:(1.-t)/ext;
   emission+=trans*w*src;
   trans*=t;
  }
  float redline=smoothstep(.20,.67,color.r-.5*(color.g+color.b));
  float white=smoothstep(.7,.921,min(color.r,color.g))*.76;
  float powder41=smoothstep(.59,.87,min(color.r,min(color.g,color.b)))*snow;
  float keep=clamp(redline*.85+white,.0,1.);
  vec3 result=color*trans+emission;
  vec3 pos0=off+dv*t0;
  float drop=smoothstep(-517.,140.,maxT-t0);
  float flare=exp2(-dot(gap,gap)/(635.*635.)*1.58)*drop;
  result.r+=flare*(.24*hot+.012*pulse);
  result.gb=result.gb*(1.-.16*hot*exp2(-dot(gap,gap)/(968.*968.)));
  result=mix(result,max(color,result),keep*vec3(.89,.67,.64));
  vec3 warm=result;
  warm=mix(warm,max(warm,color*vec3(1.,.897,.891)),.89*powder41);
  float core41=exp2(-dot(gap,gap)/(438.*438.)*1.52)*drop;
  float onset41=smoothstep(4.,7.,q)*(1.-smoothstep(12.,17.,q));
  warm+=core41*onset41*vec3(.59,.331,.275);
  vec3 excess39=max(vec3(.0),warm-vec3(.96,.89,.882));
  warm+=excess39/(1.+excess39*6.)-excess39;
  float hotGlow=exp2(-2.*dot(gap,gap)/(790.*790.))*hot*drop;
  warm.r+=.059*hotGlow;
  float cutOff=smoothstep(0.,292.,farT-nearT)*(1.-smoothstep(1510.,2050.,length(gap)));
  color=mix(color,warm,zPFront.z*cutOff);
 }
}

 if(zPFront.y>=0. && zPFront.z>.0001 && zPVortex.x>18. && gate>.001){
 vec3 az=vec3(1.,(zCoord.x-.5)*zPCut.x,(.5-zCoord.y)*zPCut.x/aspect.x);
 vec3 d=normalize(az);
 vec3 dz=normalize(zPZenith.xyz);
 vec3 dx=normalize(cross(dz,zPFlow.xyz));
 vec3 dy=cross(dx,dz);
 float lensEnd67=clamp(5898./max(64.,zPCut.x*zPVortex.x),1.,12.);
 vec3 end67=zPVortex.xyz*lensEnd67;
 float centerT=dot(d,end67);
 vec3 gap=d*centerT-end67;
 float q=zPCut.z*30.;
 float radius=zPFront.x;
 float ice=smoothstep(79.,86.,q)*(1.-smoothstep(96.,115.,q));
 float ash=smoothstep(73.9,76.3,q)*(1.-smoothstep(94.,116.,q));
 float bound=max(1220.,radius+551.+ice*350.);
 float reach=bound*bound-dot(gap,gap);
 float lim=min(30000.,zDepth*lensEnd67)/max(d.x,.001);
  if(reach>0. && lim>centerT-bound){
  float nearT=max(24.,centerT-sqrt(reach));
  float farT=min(lim,centerT+sqrt(reach));
  float dt=max(0.,farT-nearT)/17.;
  float grey=smoothstep(85.,116.,q);
  float energy=smoothstep(75.1,82.,q)*(1.-smoothstep(90.,109.,q));
  vec3 field=vec3(0.,0.,0.);
  float thru=1.;
  float key=clamp(zPFront.y*64.,0.,62.94);
  vec2 tileA=vec2(mod(floor(key),8.),floor(key*.125));
  vec2 tileB=vec2(mod(floor(key)+1.,8.),floor((key+1.)*.125));
  vec2 wind=vec2(.066,-.184)*(q-76.)/30.;
  vec3 sampleStep=vec3(dot(d,dx),dot(d,dy),dot(d,dz))*dt;
  vec3 entry=d*(nearT+dt*.5)-end67;
  vec3 sp=vec3(dot(entry,dx),dot(entry,dy),dot(entry,dz));
  float speed=smoothstep(74.,90.,q);
  float progression=smoothstep(75.,96.,q);
  float eruption=smoothstep(78.,85.,q);
  vec3 atHit=vec3(dot(gap,dx),dot(gap,dy),dot(gap,dz));
  vec2 scan=atHit.xz;
   for(int j=0;j<17;++j,sp+=sampleStep){
   if(sp.z< -100.||sp.z>1590.||thru<.016)continue;
   vec2 plane=sp.xy;
   float l=length(plane);
   vec2 outer=plane/max(l,9.);
   vec2 adv=plane-outer*radius*.43;
   vec2 vol=adv*vec2(.00072,.00059)+sp.z*vec2(.00035,-.00131)+wind;
   vec4 fleck=textureLod(zPnoise,vol,1.26);
   vec4 curl=textureLod(zPnoise,vol*3.41+fleck.ar*.124+wind,.8);
   float blend=fleck.a*.59+curl.a*.41;
   float f=blend-.37;
   vec2 tumble=vec2(dot(plane,vec2(.91,.31))*.00049,-.00116*(sp.z-321.-264.*speed));
   tumble.x+=.13*outer.y-.036*wind.x;
   vec2 spin=tumble+vec2(f*.278,.124*curl.r)-vec2(0.,.04);
   vec2 tc=clamp(vec2(.493,.516)+vec2(.906*spin.x-.424*spin.y,.424*spin.x+.906*spin.y),.026,.974);
   vec4 cellA=textureLod(zPpyro,(tc+tileA)*.25+vec2(0.,.75),.94).rgbb;
   vec4 cellB=textureLod(zPpyro,(tc+tileB)*.25+vec2(0.,.75),.94).rgbb;
   vec4 cell=mix(cellA,cellB,fract(key));
   float turbulence=clamp(.27+1.01*cell.a+1.44*f+.44*cell.g+.22*curl.r,.074,2.11);
   float L=max(0.,l+164.*f+89.*(cell.r-.4));
   float fraction=L/max(190.,radius);
   float altitude=sp.z-157.*f-71.*(cell.a-.41);
   float z0=220.+117.*speed+65.*cell.a;
   float h=(altitude-z0)/(226.+101.*speed);
   float band=(L-radius*(.34+.28*speed))/(176.+.209*radius);
   float density=exp2(-1.69*band*band-1.12*h*h);
   float rise=(altitude-380.-446.*speed)/(381.+251.*speed);
   float neck=L/(292.+.38*radius+.15*max(0.,altitude));
   float vortex=exp2(-1.59*neck*neck-1.36*rise*rise);
   float pool=exp2(-2.08*fraction*fraction-1.3*h*h);
   float low=smoothstep(-73.,49.,sp.z);
   float high=1.-smoothstep(945.,1555.,sp.z);
   float cinder=(.82*density+.89*pool+.71*vortex)*turbulence*ash*low*high;
   float radial=smoothstep(.025,.92,fraction);
   float heat=exp2(-2.52*neck*neck-.59*h*h);
   vec3 tint=mix(vec3(.45,.004,.001),vec3(.054,.018,.024),smoothstep(.08,.627,radial));
   tint=mix(tint,vec3(.048,.036,.051),smoothstep(.56,1.03,radial));
   tint+=vec3(.241,.181,.203)*grey;
   float midlife=smoothstep(79.,85.,q);
   float hood=max(223.,378.+325.*midlife);
   float climb=(altitude-127.-411.*midlife)/hood;
   float throat=exp2(-2.51*L*L/(hood*hood)-1.36*climb*climb);
   tint+=throat*vec3(.72,.006,.004)*(.45+.39*cell.r+.6*energy);
   tint+=vec3(1.043,.015,.009)*energy*zpSat(.12+.79*cell.r+.86*f)*(.27*pool+.83*vortex+.25*heat);
   float iceWidth=153.+61.*grey;
   float mantle=(L-radius*.799-123.-218.*f)/iceWidth;
   float height=(sp.z-41.-148.*f-51.*cell.r)/(86.+47.*grey);
   float frost=ice*turbulence*low*exp2(-1.47*mantle*mantle-1.67*height*height);
   frost*=zpSat(.73+.38*outer.x*outer.x);
   vec3 snow=mix(vec3(1.38,.649,.628),vec3(1.06,.893,.906),zpSat(grey+fraction*.65-.31));
   snow+=vec3(.188,.019,.004)*energy;
   float lead=smoothstep(79.,87.,q);
   float nearContact=1.-smoothstep(83.,92.,q);
   float shell=exp2(-1.66*pow(abs(L-radius*.757)/(92.+.149*radius),2.)-1.42*pow(abs(altitude-278.)/227.,2.));
   cinder+=.87*shell*low*ash*turbulence;
   float a=cinder*mix(.00165,.000534,lead);
   a*=1.-.52*smoothstep(88.,97.,q);
   a*=1.-.45*smoothstep(357.,824.,altitude);
   tint*=vec3(.79,.75,.69)+vec3(.23,.27,.26)*lead;
   tint+=vec3(.45,.009,.006)*lead*exp2(-2.27*neck*neck-.85*rise*rise)*ash;
   float b=frost*.00462;
   float extinction=a+b;
   float wt=1.-exp2(-extinction*dt*1.443);
   field+=thru*wt*(tint*a+snow*b)/max(.000001,extinction);
   thru*=1.-wt;
  }
  float channel=smoothstep(.058,.411,color.r-max(color.g,color.b));
  float burn=smoothstep(.652,1.16,color.r)*smoothstep(.021,.245,color.r-color.b);
  // Preserve the albedo of snow and white lightning behind the colored aerosol.
  float glint=smoothstep(.62,.95,max(color.g,color.b));
  vec3 response=color*thru+field;
  float hearth=exp2(-3.92*dot(gap,gap)/(381.*381.));
  float waveFall=1.-smoothstep(87.,112.,q);
  float bottom=exp2(-1.52*pow(abs(atHit.z)*.0041,2.)-.87*pow(abs(atHit.x)/(radius+127.),2.));
  float hotDepth=smoothstep(-123.,145.,lim-centerT);
  float mask=zpSat(glint*.73+.21*channel)*(.78+.22*energy);
  response=mix(response,max(color,response),mask);
  response+=(.16+.84*energy)*vec3(.88,.122,.066)*hearth*waveFall*hotDepth;
  response+=vec3(.269,.139,.138)*bottom*ice*hotDepth;
  response+=vec3(.34,.005,.003)*exp2(-1.83*dot(gap,gap)/(512.*512.))*ash*waveFall*hotDepth;
  float passR=zpSat(.61*channel+.49*burn);
  float warmth=exp2(-1.33*dot(gap,gap)/(1392.*1392.));
  float absorption=zpSat(warmth*(1.-.77*glint)*smoothstep(.065,.27,channel)*ash);
  response.gb*=1.-vec2(.28,.25)*absorption;
  response.r=mix(response.r,max(response.r,color.r),passR);
  response.gb=mix(response.gb,max(response.gb,color.gb),zpSat(.68*burn+.21*channel));
  float glintLoss=exp2(-2.83*dot(gap,gap)/(517.*517.))*ash;
  response.gb*=1.-vec2(.22,.28)*glintLoss*(1.-.41*glint);
  color=mix(color,response,zPFront.z);
 }
}
 
vec3 inRed=max(InputScene.rgb,0.);
float hotRed=zpSat((inRed.r-.56*inRed.g-.44*inRed.b-.068)*2.35);
float scaleRed=zPDensity.x*(.66+.34*smoothstep(.13,.49,hotRed));
color+=scaleRed*hotRed*vec3(.03,.006,.007);
color.gb*=1.-scaleRed*hotRed*vec2(.086,.091)*(1.-smoothstep(.61,.87,inRed.g));
return max(vec3(0.),color);

   }
   vec3 zpBloom(vec3 color){
    float strength=.15+.39*cueStrike.x+.51*cueStrike.y+.39*cueStrike.w;
    vec3 light=textureLod(scatterMap,at,1.45).rgb*.41
              +bloom(at,2.61)*.61+bloom(at,4.22)*.54+bloom(at,5.37)*.44;
    return color+light*(strength*.5);
   }

   uniform vec3 zrFront69,zrColumn69,zrZenith69,zrFlow69,zrVortex69;
   uniform float zrEnabled69;
   float zrSat69(float x){return clamp(x,0.,1.);}
   vec4 zrRead69(vec2 p,float mip){return textureLod(zPcurl,p,mip);}
   vec3 zrGrade69(vec3 color,float depth69,vec2 top69){
    vec2 aspect=vec2(invSize.y/invSize.x,1.);
    // The existing Web focus uses bottom-up NDC. Flip Y once for native UV.
    vec3 Anchor=vec3(cuePosition.x,1.-cuePosition.y,cueStrike.w);
    vec3 Curve=cueCurve.xyz;
    vec3 Front=zrFront69,Column=zrColumn69,Zenith=zrZenith69,Flow=zrFlow69,Vortex=zrVortex69;
    vec3 Cut=vec3(2.*aspect.x/max(.001,lensY),0.,0.);
    float gate=cueGrade.z;
if(gate==0.&&Curve.x<-.0001&&Curve.y<-.0001){
 vec2 axisEye=(Anchor.xy-.5)*aspect;
 vec2 planeEye=(top69-.5)*aspect;
 vec2 deltaEye=planeEye+axisEye*vec2(1.86,.64);
 vec2 smallEye=planeEye+axisEye*vec2(.73,.34);
 vec2 cuspEye=planeEye+axisEye*vec2(.29,.14);
 vec2 neckEye=planeEye-axisEye*vec2(.224,.227);
 float sensorEye=zrSat69(-Curve.x)*smoothstep(.001,.084,length(axisEye));
 float broadEye=exp2(-dot(deltaEye,deltaEye*vec2(26.,21.)));
 float warmEye=exp2(-dot(deltaEye,deltaEye*vec2(68.,58.)));
 float greenEye=exp2(-dot(smallEye,smallEye)*279.);
 float spikeEye=exp2(-dot(cuspEye,cuspEye*vec2(2800.,543.)));
 float sliverEye=exp2(-dot(neckEye,neckEye*vec2(4320.,996.)));
 vec2 opticEye=top69*vec2(3.,1.)+vec2(0.,.02);
 float noiseEye=zrRead69(opticEye,1.).r;
 vec3 glassEye=vec3(.342,.229,.047)*broadEye+vec3(.389,.245,.046)*warmEye;
 glassEye+=vec3(.074,.127,.017)*greenEye+vec3(.31,.183,.038)*(spikeEye+sliverEye);
 color.b*=1.-.22*sensorEye*warmEye*smoothstep(.39,.82,color.b);
 color+=sensorEye*glassEye*(.919+.21*noiseEye)*max(vec3(.25,.25,.25),vec3(1.)-.724*color);
}
// Laser02. The flare moves about the optical axis, independently of the weapon.
if(gate==0.&&Front.z==0.&&Front.x>.039&&abs(Front.y)>.5){
 float time58=Front.x-.1;
 float alt58=step(0.,-Front.y);
 vec2 film58=(top69-.5)*aspect;
 vec2 shaft58=(Anchor.xy-.5)*aspect;
 vec2 sub58=film58-shaft58;
 float aerialRay=alt58*smoothstep(.241,.505,time58);
 vec2 armRay=mix(vec2(2.41,1.78),vec2(2.04,1.61),alt58);
 armRay.x*=1.-.84*aerialRay;
 vec2 conjugate58=film58+shaft58*armRay;
 vec2 trace58=film58-shaft58*.76;
 vec2 position58=film58+shaft58*vec2(.82,1.31);
 vec2 glow58=conjugate58+mix(vec2(.004,-.013),vec2(.007,.008),alt58);
 float launch84=alt58*smoothstep(-.019,.009,time58)*(1.-smoothstep(.012,.113,time58));
 float near84=alt58*(1.-smoothstep(.039,.201,time58));
 float chase84=alt58*smoothstep(.179,.358,time58)*(1.-smoothstep(.367,.512,time58))*smoothstep(-.018,.039,shaft58.x);
 glow58.y+=.089*near84;
 glow58.x+=.182*chase84;
 float opening58=smoothstep(-.014,.032,time58)*(1.-smoothstep(.108,.377,time58));
 float head58=smoothstep(-.023,.018,time58)*(1.-smoothstep(.726,.994,time58));
 float noise58=zrRead69(top69*vec2(.87,.74)+vec2(0.,.17*time58),2.).g;
 float fall58=exp2(-dot(glow58,glow58)*35.);
 float spot58=exp2(-dot(glow58,glow58*vec2(75.,122.)));
 float scatter58=exp2(-dot(position58,position58)*103.);
 float glint58=exp2(-dot(trace58,trace58)*159.);
 float line58=exp2(-sub58.y*sub58.y*15326.)*exp2(-sub58.x*sub58.x*3.5);
 float lens58=head58*smoothstep(.026,.09,length(shaft58));
 float spectral58=(.266+.238*opening58+.043*alt58+.087*chase84)*lens58;
 float drift86=alt58*smoothstep(.207,.294,time58)*(1.-smoothstep(.374,.461,time58))*smoothstep(-.013,.048,shaft58.x);
 float shore86=(1.-alt58)*smoothstep(.324,.499,time58)*(1.-smoothstep(.57,.715,time58));
 spectral58*=1.-.171*opening58*(1.-alt58)-.341*drift86;
 vec3 colored58=mix(vec3(1.,.525,.236),vec3(1.,.584,.176),alt58)*(fall58*(.53+.155*near84)+spot58*(.75-.173*near84));
 colored58+=vec3(1.,.42,.076)*scatter58*.24+vec3(1.,.53,.172)*glint58*.37;
 // Retain colour on pale snow as well as on dark weapon metal.
 float whiteoutRay=spectral58*spot58*smoothstep(.53,.88,color.b)*(.422+.578*alt58);
 // The floor pass brings the opposite conjugate over the upper weapon.
 vec2 fringe74=glow58+shaft58*vec2(.08,.36);
 float halo74=exp2(-dot(fringe74,fringe74*vec2(61.,103.)));
 float warm74=(1.-alt58)*lens58*halo74*(.81+.19*noise58);
 color.b*=1.-.067*warm74;
 color+=vec3(.093,.046,.017)*warm74;
 float ignition78=opening58*(1.-alt58)*(1.-smoothstep(-.014,.047,shaft58.x));
 vec2 back78=film58+vec2(1.93*abs(shaft58.x),1.623*shaft58.y);
 float streak78=exp2(-dot(back78,back78*vec2(13.,43.)));
 float core78=exp2(-dot(back78,back78*vec2(49.,79.)));
 float first78=ignition78*(.527*streak78+.386*core78)*(.86+.25*noise58);
 color.b*=1.-.226*first78;
 color+=vec3(1.,.631,.188)*first78*max(vec3(.35,.239,.086),1.-.686*color);
 color.b*=1.-(.67-.29*near84)*whiteoutRay;
 if(launch84>.0001){
  vec2 spill84=sub58+vec2(.16*shaft58.x,.82*shaft58.y);
  vec2 shoulder84=film58+vec2(-.17*shaft58.x,1.59*shaft58.y);
  float flame84=exp2(-dot(spill84,spill84*vec2(15.,11.)));
  float spillMask84=exp2(-dot(shoulder84,shoulder84*vec2(4.6,32.)));
  float iris84=launch84*(.83+.29*noise58);
  color+=vec3(1.,.818,.513)*iris84*(flame84*.79+.379*fall58)*max(vec3(.21,.18,.105),1.-.603*color);
  color+=vec3(.724,.49,.079)*iris84*spillMask84*max(vec3(.22,.161,.025),1.-.68*color);
 }
 color+=colored58*spectral58*(.92+.16*noise58)*max(vec3(.37,.33,.23),1.-.70*color);
 // Integrate a thin halo along the actual shaft. Its apparent width
 // increases naturally as it passes the lens. Occlusion uses scene depth.
  if(Vortex.x>21.&&Vortex.y>.001&&Zenith.x>0.){
  vec3 sightRay=normalize(vec3(1.,(top69.x-.5)*Cut.x,(.5-top69.y)*Cut.x/aspect.x));
  vec3 unitRay=Flow.xyz;
  vec3 sourceRay=Zenith.xyz;
  float cosineRay=dot(sightRay,unitRay);
  float alongRay=clamp((cosineRay*dot(sightRay,sourceRay)-dot(sourceRay,unitRay))/max(1.-cosineRay*cosineRay,.00001),0.,Vortex.x);
  vec3 nearRay=sourceRay+unitRay*alongRay;
  vec3 deltaRay=nearRay-sightRay*dot(sightRay,nearRay);
  float squareRay=dot(deltaRay,deltaRay);
  float visibilityRay=smoothstep(72.,173.,nearRay.x)*smoothstep(-16.,15.,depth69-nearRay.x);
  visibilityRay*=smoothstep(0.,15.,alongRay)*(1.-smoothstep(.936,1.,alongRay/Vortex.x))*Vortex.y;
  float faceRay=smoothstep(.925,.999,-cosineRay);
  float pass84=alt58*(1.-faceRay)*smoothstep(.28,.82,Vortex.y);
  float warm84=smoothstep(.112,.279,time58)*(1.-smoothstep(.343,.476,time58))*(1.-faceRay);
  float veilRay=exp2(-squareRay/1271.)*(.026+.091*faceRay+.029*pass84+.048*warm84);
  float sheathRay=exp2(-squareRay/263.)*(.037+.067*faceRay+.071*pass84+.163*warm84);
  vec3 glowRay=vec3(1.,.701,.226)*veilRay+vec3(1.,.956,.786)*sheathRay;
  color+=glowRay*visibilityRay*(.87+.25*noise58);
  color+=vec3(.084,.059,.018)*faceRay*Vortex.y*exp2(-dot(sub58,sub58)*24.);
  // Inner core, twin filaments and amber gaps. The distance is in world cm.
  float reach69=clamp(alongRay/145.,.06,1.);
  float radius69=max(1.6,24.25*reach69*Vortex.y*(1.+.101*pass84));
  float dist69=sqrt(max(squareRay,0.))/radius69;
  float near69=smoothstep(17.,101.,alongRay);
  // Keep a thin aureole and a textured break between the two hot lines.
  // Sample in travelled centimetres. The signed perpendicular coordinate
  // prevents the two sides from receiving identical moving highlights.
   if(dist69<1.65&&visibilityRay>.001){
   vec3 side74=cross(unitRay,sightRay);
   float across74=dot(deltaRay,side74)/sqrt(max(dot(side74,side74),.00001))/radius69;
   vec2 drift74=vec2(alongRay*.00279-time58*.953,across74*.134+time58*.093);
   float mip78=clamp(2.86+.71*faceRay+.483*smoothstep(550.,1470.,alongRay),2.86,4.);
   vec2 currents74=zrRead69(drift74,mip78).rg;
   float wave74=clamp(currents74.x*.72+currents74.y*.46,0.,1.);
   float level74=.979+.081*(wave74-.53);
   float filament69=exp2(-pow(abs(dist69-level74)/.104,2.));
   float dark69=exp2(-pow(abs(dist69-.704)/.183,2.));
   float gap74=smoothstep(.307,.564,dist69)*(1.-smoothstep(.818,.982,dist69));
   float toe74=mix(.16,.265,alt58)+.072*faceRay;
   float ridge69=smoothstep(toe74,toe74+.162,dist69)*(1.-smoothstep(1.091,1.291,dist69));
   float hot69=smoothstep(.688,.924,color.r)*smoothstep(.368,.785,color.g);
   float grade69=zrSat69(visibilityRay*near69*hot69);
   float crest74=smoothstep(.18,.98,wave74);
   float patch69=clamp(1.073-.274*wave74-.097*crest74,.694,1.);
   float inset69=grade69*ridge69*patch69*(1.-.46*faceRay)*(1.-.361*alt58+.191*pass84)*(1.-.324*warm84);
   // Preserve the underlying sky, water and foliage in lower-energy gaps.
   color.b*=1.-inset69*(.347+.115*dark69-.161*filament69);
   color.g*=1.-inset69*(.084+.087*dark69-.073*filament69);
   color.r*=1.-inset69*gap74*(.158-.111*wave74);
   color.r+=inset69*(.021+.105*filament69);
   color.g+=inset69*filament69*.063;
   float pin74=exp2(-pow(abs(dist69-.438)/.071,2.));
   float flash74=(.154*filament69+.059*pin74+.019*gap74)*crest74;
   color+=vec3(1.,.932,.79)*grade69*(flash74+.07*faceRay*ridge69);
  }
  // Recover the amber afterimage as the physical ribbon width closes.
  // Scene depth still masks foreground geometry and the moving leading tip.
  float pinch78=(1.-smoothstep(.194,.678,Vortex.y))*smoothstep(.009,.077,Vortex.y);
  float tail78=pinch78*visibilityRay/max(Vortex.y,.062)*exp2(-squareRay/max(1.07,182.*Vortex.y*Vortex.y));
  float sliver78=tail78*near69*smoothstep(.592,.893,color.r);
  color.b*=1.-.407*sliver78;
  color.g*=1.-.132*sliver78;
  color+=vec3(.229,.071,.008)*sliver78;
  // The reflected lobe is a depth-gated camera response. Reconstruct the
  // surface height from this pixel's actual depth and camera local gravity.
  if(Vortex.z>1.&&dot(Column.xyz,Column.xyz)>.94&&dot(Column.xyz,Column.xyz)<1.06){
   vec3 local69=vec3(1.,(top69.x-.5)*Cut.x,(.5-top69.y)*Cut.x/aspect.x)*depth69;
   float plane69=dot(local69,Column.xyz)+Vortex.z;
   float surface69=1.-smoothstep(8.,65.,abs(plane69));
   vec2 spot69=film58-vec2(abs(shaft58.x)*1.68+.097,abs(shaft58.y)*1.16+.107);
   float ripple69=zrRead69(top69*vec2(5.7,19.)+vec2(-.18*time58,.17*time58),1.).r;
   spot69.x+=.017*(ripple69-.43);
   float high74=alt58*(1.-smoothstep(.224,.48,time58));
   // Direct and mirror glints have different persistence. Bring the
   // mirror return upward with camera elevation while retaining depth rejection.
   float shoreMask86=shore86*smoothstep(-.022,.054,shaft58.x);
   float mirror86=alt58*smoothstep(.174,.284,time58)*(1.-smoothstep(.383,.496,time58));
   spot69.y+=.036*mirror86+.009*shoreMask86;
   spot69.x-=.021*mirror86;
   vec2 spread74=vec2(146.,62.)+high74*vec2(89.,66.);
   float pool69=exp2(-dot(spot69,spot69*spread74));
   float glint69=smoothstep(.0,.047,time58)*(1.-smoothstep(.366,.739,time58));
   float reflect69=(.231+.415*opening58+.031*alt58)*(1.-.325*high74)*surface69*pool69*glint69;
   reflect69*=zrSat69(.30+1.27*ripple69)*smoothstep(87.,221.,depth69);
   float wake86=exp2(-dot(spot69,spot69*vec2(114.,214.)));
   float grain86=smoothstep(.221,.618,ripple69);
   reflect69*=1.-.208*opening58*(1.-alt58)-.102*alt58;
   float shard86=surface69*wake86*(.54+.91*grain86)*(.20*mirror86+.161*shoreMask86);
   reflect69+=shard86*smoothstep(87.,221.,depth69);
   color.b*=1.-.51*reflect69;
   color+=vec3(1.,.597,.183)*reflect69*max(vec3(.265,.21,.148),1.-.72*color);
  }
  color+=vec3(.30,.18,.059)*Vortex.y*exp2(-dot(sub58,sub58)*937.);
  float ember69=(1.-smoothstep(.765,.97,Vortex.y))*smoothstep(.003,.057,Vortex.y);
  color+=vec3(1.,.512,.076)*ember69*exp2(-dot(sub58,sub58)*6187.);
 }
 float eyeChargeRay=.68*opening58+head58*(1.-opening58)*.114;
 float brushRay=exp2(-dot(sub58,sub58*vec2(11.8,415.)))*eyeChargeRay;
 color+=vec3(.298,.187,.058)*brushRay;
 color+=vec3(1.,.413,.203)*line58*(.074+.083*opening58+.047*drift86)*head58;
 // Keep the highlight top69 the projected socket on both sides of a lateral sweep.
 float halo58=exp2(-dot(sub58,sub58)*172.);
 float star58=exp2(-dot(sub58,sub58)*1835.);
 float slit58=exp2(-dot(sub58,sub58*vec2(8700.,231.)));
 color+=vec3(1.,.71,.258)*(star58*.87+slit58*.27+halo58*.24)*(.22*head58+.586*opening58);
}



    return max(vec3(0.),color);
   }
   vec3 finishCast(vec3 color,float depth){
    // Source-specific timing drives the eye vignette and the back-socket pulse.
    // The impact centre is the measured world contact. HUD is painted afterwards.
    vec2 aspect=vec2(invSize.y/invSize.x,1.);
    vec2 seed=cuePosition.xy,delta=at-seed;
    float radial=length(delta*aspect);
    vec2 wave=at-cuePosition.zw;
    float r=length(wave*aspect);
    float weight=cueStrike.y,mag=cueStrike.x;
    float slope=cueCurve.x;
    float throb=cueCurve.y;
    float range=cueCurve.z;
    float gate=cueGrade.z;
    float pulse=gate==0.?max(0.,-cueCurve.y):0.;
    if(pulse>.001&&radial<.052){
     vec2 bend=delta*pulse*.15*exp(-radial*radial*2180.);
     color=mix(color,screenSample(at+bend),pulse*.58*(1.-smoothstep(.031,.052,radial)));
    }
    float shock=cueGrade.y;
    float width=exp(-pow(abs(r-(.69-1.58*shock))*17.,2.))*shock;
    float result=exp(-pow(abs(r-(.08+min(.82,cueStrike.z*2.2)))*19.,2.))*weight;
    vec2 cursor=mix(delta,wave,weight);
    float border=smoothstep(.145,.72,radial);
    float axial=gate*slope*(.25+.75*smoothstep(.075,.43+range*.48,radial));
    float zoom=axial+weight*.059*smoothstep(.065,.59,r)+cueStrike.w*.015*border;
    vec2 offset=wave/max(.092,r)*(.041*width+.012*result);
    if(abs(zoom)>.0009||width+result>.014){
     vec3 mixColor=vec3(0.);
     vec3 sum=vec3(0.);
     // Resolve 32 taps at the peak of the original radial blur. The central
     // figure is excluded by radius. Small motions require fewer taps.
     int count=abs(zoom)>.043?32:abs(zoom)>.018?13:6;
     for(int i=0;i<32;i++){
      if(i>=count)break;
      float t=(float(i)+.5)/float(count);
      vec3 rgb=1.-abs(vec3(.31,.50,.69)-t)*vec3(1.3);
      mixColor+=rgb*screenSample(at+offset-cursor*zoom*(t-.13));
      sum+=rgb;
     }
     float blending=min(.78,abs(zoom)*18.+(width+result)*.88);
     color=mix(color,mixColor/sum,blending);
    }
    float shadow=gate*(.097+.368*mag+.099*throb);
    float vignette=(1.-cueCurve.w)*gate*.42;
    float depthK=smoothstep(925.,4380.,depth);
    float lum=dot(color,vec3(.2126,.7152,.0722));
    color=mix(color,vec3(lum)*vec3(.86,.939,1.08),(.23+.21*mag)*gate*depthK);
    color*=max(.24,1.-shadow*(.58+.42*depthK)-vignette*border);
    color*=max(.73,1.-gate*(cueGrade.x-1.)*border*.22);
    float flare=(.15+.094*mag+.11*weight+.048*cueStrike.w);
    vec3 glare=textureLod(scatterMap,at,1.45).rgb*.41
              +bloom(at,2.61)*.61+bloom(at,4.22)*.54+bloom(at,5.37)*.44;
    color+=glare*flare;
    color+=vec3(1.,.068,.023)*(result*.044+width*.14+exp(-12.*r*r)*weight*.073);
    return color;
   }
   // The detached subsurface profile stores the diffuse mean free path in centimetres.
   // Evaluate a normalized two-exponential diffusion kernel in linear HDR. The actor
   // tag and scene depth keep the lobes out of the eye, brows and background.
   vec3 skinScatter(vec3 source,float depth,float a){
    if(depth>692.||a<.065||a>.19)return source;
    float cmPerPixel=2.*max(1.,depth)*invSize.y/lensY;
    float strength=1.-smoothstep(.14,.43,cmPerPixel);
    if(strength<.012)return source;
    vec3 base=vec3(.609375,.394274,.317383);
    vec3 mfp=.55*vec3(.890625,.157173,.060303);
    vec3 falloff=1.9-base+3.5*(base-.8)*(base-.8);
    vec3 d=mfp/falloff;
    vec3 sum=source*vec3(.92,1.35,1.58),norm=vec3(.92,1.35,1.58);
    vec2 dir=vec2(.927,.375);
    for(int i=0;i<12;i++){
     float ring=float(i/4);
     float r=(.69+ring*(.616+.28*ring))*cmPerPixel;
     vec2 addr=at+dir*(r/cmPerPixel)*invSize;
     vec4 tap=textureLod(radiance,addr,0.);
     float keep=1.-smoothstep(.028,.135,abs(a-tap.a));
     keep*=1.-smoothstep(.14,.46+r*2.6,abs(depth-distanceAt(addr)));
     float albedoEdge=dot(abs(source-tap.rgb),vec3(.3,.52,.18));
     keep*=1.-smoothstep(.12,.475,albedoEdge);
     vec3 e=exp(-r/(3.*d));
     vec3 weight=(e+e*e*e)*(.32+.043*ring)*keep;
     sum+=tap.rgb*weight;norm+=weight;
     dir=(i==3||i==7)?mat2(.73737,-.67549,.67549,.73737)*dir:vec2(dir.y,-dir.x);
    }
    vec3 result=sum/norm;
    return mix(source,result,vec3(.95,.857,.748)*strength);
   }
   vec3 fibreEdge(vec3 source,float depth,float a){
    if(depth>812.||a<.32||a>.94)return source;
    float angle=clamp((a-.58)*11.21997376,-1.5708,1.5708);
    vec2 along=vec2(sin(angle),cos(angle));
    vec2 across=vec2(along.y,-along.x);
    vec3 sum=source*1.32;
    float weight=1.32;
    // Resolve fine glints preferentially along the fibre. Reject skin,
    // scenery and large discontinuities in depth before accumulating.
    for(int i=0;i<8;i++){
     float side=(i%2==0)?1.:-1.;
     vec2 offset=i<2?along*1.08:i<4?along*2.24:
      i<6?.70*across+.39*along:.70*across-.39*along;
     vec2 uv=at+side*offset*invSize;
     vec4 tap=textureLod(radiance,uv,0.);
     float discontinuity=abs(distanceAt(uv)-depth);
     float keep=step(.315,tap.a)*step(tap.a,.94)*(1.-smoothstep(2.6,10.7,discontinuity));
     float coherence=max(.41,abs(cos((a-tap.a)*11.21997376)));
     float scale=keep*coherence*(i<2?1.:i<4?.53:.55);
     scale/=1.+1.67*abs(dot(tap.rgb-source,vec3(.22,.68,.1)));
     sum+=tap.rgb*scale;weight+=scale;
    }
    return mix(source,sum/weight,.92);
   }
   vec3 focusColor(vec3 source,float depth){
    if(portrait<.01)return source;
    float c=clamp(abs(subject-depth)/max(depth,1.),0.,1.);
    float blur=portrait*smoothstep(.12,.94,c);
    if(blur<.045)return source;
    vec2 radius=mix(.79,1.42,clamp((425.-subject)/142.,0.,1.))*invSize*blur;
    vec2 d=vec2(.25,.177);
    vec3 sum=source;
    float total=1.;
    for(int i=0;i<16;i++){
     vec2 uv=at+d*radius;
     float z=distanceAt(uv);
     float valid=smoothstep(subject*.98,subject*1.43,z);
     sum+=screenSample(uv)*valid;
     total+=valid;
     d=mat2(-.73737,-.67549,.67549,-.73737)*d;
     d*=sqrt(float(i+2)/float(i+1));
    }
    return mix(source,sum/total,blur);
   }
   void main(){
    float distanceZ=distanceAt(at);
    vec3 c=screenSample(at);
    if(passId==2){
     c=focusColor(c,distanceZ);
    }else{
    float materialAlpha=textureLod(radiance,at,0.).a;
    float structure=nearOcclusion(distanceZ,materialAlpha);
    c*=structure;
    if(distanceZ<812.){
     c=skinScatter(c,distanceZ,materialAlpha);
     c=fibreEdge(c,distanceZ,materialAlpha);
    }
    // The sky writes zero alpha, opaque terrain one. Resolve already gives
    // fractional edge coverage. Reserve near alpha for skin and hair.
    float sky=(1.-clamp(materialAlpha,0.,1.))*smoothstep(8900.,68000.,distanceZ);
    float farLayer=smoothstep(4200.,27000.,distanceZ);
    float closeField=smoothstep(160.,4400.,distanceZ);
    vec3 winterLight=mix(vec3(.026,.029,.035),vec3(.044,.056,.073),farLayer);
    // Low winter sun illuminates the suspended snow in front of the timber gallery.
    float mist=(1.-sky)*(.086+.775*closeField)*(1.-.93*farLayer);
    vec3 grade=mix(vec3(1.062,1.054,1.018),vec3(1.024,1.058,1.106),smoothstep(580.,3570.,distanceZ));
    grade=mix(grade,vec3(.976,1.025,1.067),max(sky,farLayer));
    float lum=dot(c,vec3(.2126,.7152,.0722));
    vec3 readings=textureLod(exposureStats,vec2(.5),4.).rgb;
    float ev=clamp(-.922*(readings.r+3.31)-.365*(readings.g-.14),-1.49,1.52);
    float ascend=smoothstep(2470.,5820.,station.x);
    if(ev>0.)ev=min(mix(.16,1.235,ascend),ev*mix(.69,.96,ascend));
    float exposure=mix(1.265,.89,sky);
    float portraitEV=clamp(-.16-.855*(readings.r+3.16),-.36,.253);
    c*=grade*exposure;
    c=mix(c,c*.94+winterLight,mist*(1.-.59*smoothstep(.04,.7,lum)));
    float ray=pow(clamp(1.-abs(at.y-.53)*1.6,0.,1.),1.5);
    c+=vec3(.004,.005,.007)*ray*mist;
    c+=vec3(.016,.019,.023)*(1.-sky)*smoothstep(1300.,2460.,distanceZ)*(1.-smoothstep(2950.,5620.,distanceZ));
    if(distanceZ>520.&&distanceZ<18700.){
     vec3 ray=viewBasis*vec3(2.*at-1.,1.)*distanceZ;
     float longitudinal=station.x-ray.z;
     // Under the timber gallery, block the extra broad camera fill.
     float shade=smoothstep(6500.,7550.,longitudinal)*(1.-smoothstep(8100.,10010.,longitudinal));
     float col=smoothstep(912.,1120.,station.z+ray.y)*(1.-smoothstep(3120.,5010.,station.z+ray.y));
     c*=mix(vec3(1.),vec3(.59,.52,.47),shade*col);
     c=colonnade(c,ray);
    }
    float envBoost=portrait*(.435*smoothstep(650.,2700.,distanceZ)+.04*smoothstep(4200.,12800.,distanceZ)+.102*sky);
    c*=exp2(mix(ev,portraitEV,portrait)+envBoost);
    c*=mix(vec3(.90,.94,1.),vec3(1.),structure);
    c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,mix(.924,.857,max(sky,farLayer)));
    c*=1.-.135*dot(at-.5,at-.5);
    if(burst>1.5)c=zpBloom(c);else if(burst>.5)c=finishCast(c,distanceZ);
    }
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    if(passId==2&&zrEnabled69>.5)gl_FragColor.rgb=zrGrade69(gl_FragColor.rgb,distanceZ,vec2(at.x,1.-at.y));
    if(passId==2&&burst>1.5)gl_FragColor.rgb=zpGrade(gl_FragColor.rgb,distanceZ,vec2(at.x,1.-at.y));
   }
  `
 })
 const lens=new T.Mesh(new T.PlaneGeometry(2,2),mat)
 lens.frustumCulled=false;scene.add(lens)
 function draw(c){
  if(s.quality===0&&!r.native&&!s.surge?.post63?.active&&!s.surge?.beam?.enabled){r.render(s.scene,s.camera);s.info={...r.info.render};return}
  r.getDrawingBufferSize(size)
  if(size.x!==target.width||size.y!==target.height){
   target.samples=size.x*size.y>3800000?2:4
   target.setSize(size.x,size.y)
   mat.uniforms.invSize.value.set(1/size.x,1/size.y)
  }
  mat.uniforms.planes.value.set(s.camera.near,s.camera.far)
  const m=s.camera.matrixWorld.elements,f=s.camera.projectionMatrix.elements
  mat.uniforms.lensY.value=f[5]
  mat.uniforms.viewBasis.value.set(m[0]/f[0],m[4]/f[5],-m[8],m[1]/f[0],m[5]/f[5],-m[9],m[2]/f[0],m[6]/f[5],-m[10])
  mat.uniforms.eyeLevel.value=m[13]
  mat.uniforms.station.value.set(-m[14],m[12],m[13])
  mat.uniforms.portrait.value=s.eye||0;mat.uniforms.subject.value=s.distance||415
  const accumulate=film.begin(c,size)
  r.setRenderTarget(target);r.render(s.scene,s.camera)
  const radiance=nearLight?.filter(target,accumulate)||target.texture
  if(accumulate)film.restore()
  s.info={...r.info.render}
  if(!(__TEST__&&window.review?.holdExposure))measure()
  // Scatter and grade the background before sampling the circle of confusion.
  // This keeps the raw mountain edge from bleeding into adjacent sky texels.
  const surge=s.surge
  const cast=!!(surge?.active&&s.eye<.01)
  const ray69=surge?.beam
  const use69=cast&&!surge?.post63?.active&&!!ray69?.enabled
  mat.uniforms.zrEnabled69.value=use69?1:0
  if(use69){
   const u=mat.uniforms
   u.zrColumn69.value.copy(ray69.column)
   u.zrFront69.value.copy(ray69.front)
   u.zrZenith69.value.copy(ray69.zenith)
   u.zrFlow69.value.copy(ray69.flow)
   u.zrVortex69.value.copy(ray69.vortex)
  }
  const projection63=cast&&surge.post63?.active
  upload63(mat.uniforms,surge?.post63)
  mat.uniforms.burst.value=projection63?2:cast?1:0
  if(cast){
   const u=mat.uniforms
   u.cuePosition.value.copy(surge.focus);u.cueCurve.value.copy(surge.tone)
   u.cueGrade.value.copy(surge.echo);u.cueStrike.value.copy(surge.power)
   if(fireMap.width!==Math.ceil(size.x/2)||fireMap.height!==Math.ceil(size.y/2))fireMap.setSize(Math.ceil(size.x/2),Math.ceil(size.y/2))
   firePass.uniforms.pitch.value.copy(u.invSize.value)
   lens.material=firePass
   r.setRenderTarget(fireMap);r.render(scene,camera);lens.material=mat
  }
  const layers=use69||projection63||accumulate||s.eye>.01
  mat.uniforms.passId.value=layers?1:0
  mat.uniforms.radiance.value=radiance
  if(layers){
   if(size.x!==graded.width||size.y!==graded.height)graded.setSize(size.x,size.y)
   r.setRenderTarget(graded);r.render(scene,camera)
   mat.uniforms.passId.value=2
   let image=graded
   if(accumulate){
    image=film.resolve(graded.texture,target.depthTexture)
    lens.material=film.material
    r.setRenderTarget(image);r.render(scene,camera)
    lens.material=mat
   }
   mat.uniforms.radiance.value=image.texture
  }
  r.setRenderTarget(null);r.render(scene,camera)
 }
 return {draw,inspect:__TEST__?inspect:null,get samples(){return target.samples}}
}

// Per-cast optics use the same clock, impact and projection as the simulation.
// Texture objects belong to the lens and can be reused until the scene is torn down.
export async function bindEmission63(fx,e,raw){
 const data=new DataView(raw.buffer,raw.byteOffset,raw.byteLength)
 if(data.getUint32(0,true)!==0x31505a46 || data.getUint32(4,true)!==287040)throw Error('Optical table mismatch')
 let off=20
 const take=n=>{
  const start=off
  off+=n
  if(off>data.byteLength)throw Error('Incomplete optical resource')
  return raw.subarray(start,off)
 }
 const density=take(287040)
 // The enclosing asset block can begin on an odd address.
 const table=new T.DataTexture(new Uint16Array(density.slice().buffer),23,1560,T.RGBAFormat,T.HalfFloatType)
 table.wrapS=table.wrapT=T.ClampToEdgeWrapping
 table.magFilter=table.minFilter=T.LinearFilter
 table.flipY=false;table.generateMipmaps=false;table.needsUpdate=true
 const decode=async(bytes,w,h)=>{
  const bm=await createImageBitmap(new Blob([bytes],{type:'image/webp'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'})
  if(bm.width!==w||bm.height!==h)throw Error('Unexpected optical map size')
  const t=new T.Texture(bm)
  t.colorSpace=T.NoColorSpace;t.flipY=false
  t.wrapS=t.wrapT=T.RepeatWrapping;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter
  t.generateMipmaps=true;t.needsUpdate=true
  return t
 }
 const [curl,noise,pyro]=await Promise.all([[600,600],[1024,512],[2048,2048]].map(([w,h],k)=>decode(take(data.getUint32(8+4*k,true)),w,h)))
 if(off!==data.byteLength)throw Error('Trailing optical resource data')
 return trackEmission63(fx,e,{table,curl,noise,pyro})
}

function trackEmission63(fx,e,maps){
 const s=fx.s
 const q=s.surge.post63={maps,active:false,frame:-1,cue:-1,age:-1,Column:new T.Vector3(),Cut:new T.Vector3(),Density:new T.Vector3(),
  Front:new T.Vector3(),Vortex:new T.Vector3(),Zenith:new T.Vector3(),Flow:new T.Vector3()}
 const cl=(x,l=0,h=1)=>Math.max(l,Math.min(h,x))
 const cut=(x,a,b)=>{const f=cl((x-a)/(b-a));return f*f*(3-2*f)}
 const span=(x,a,b,c,d)=>cut(x,a,b)*(1-cut(x,c,d))
 const origin77=e.wallFrame(19.581125)
 const keys77=new Float32Array([600.0000000,163.0401459,318.3247681,463.8009949,592.3162231,711.8178101,817.2403564,905.4304199,983.3488159,1042.1499023,1084.2148438,1114.8637695,1121.7277832,1124.5577393,1123.8457031,1122.2880859,1120.3580322,1117.9359131,1114.8143311,1111.3402100,1107.3122559,1102.7186279,1097.7923584,1092.2625732,1086.2888184,1080.0025635,1073.0749512,1065.8131104,1058.2257080,1050.0373535,1041.5793457,1032.7503662,1023.4379272,1013.8756714,1003.9093018,993.5645142,982.9899292,971.9902954,960.7052612,949.2103271,937.2814331,925.1479492,912.7933960,900.0706177,887.1807861,874.0532837,860.6460571,847.0917358,833.2952271,819.2954712,805.1685791,790.8073730,776.3070068,761.6996460,746.8776855,731.9688110,716.9556274,701.7942505,686.5686646,671.2509155,655.8448486,640.3945923,624.8764038,609.3176270,593.7346191,578.1201782,562.5007324,546.8770752,531.2702026,515.6819458,500.1182251,484.6145020,469.1494141,453.7496948,438.4410400,423.1908569,408.0592346,393.0377197,378.0946350,363.3351440,348.6925964,334.1583252,319.8652954,305.6936951,291.6877441,277.9377441,264.3290405,250.9556122,237.8404846,224.8866272,212.2498016,199.8615875,187.6545715,175.8583527,164.2888794,152.9521332,142.0692291,131.4104767,121.0705795,111.1704102,101.5143433,92.2754822,83.4499969,74.8885193,66.8547363,59.1958389,51.8208847,45.0962219,38.6958771,32.6649742,27.2882900,22.2384796,17.6728821,13.7186832,10.1113386,7.1152782,4.6754498,2.6024077,1.2800195,0.4466414])
 const lamp77=(clock)=>{
  const p=(clock-origin77)*120
  if(p<0||p>=120)return 0
  const k=Math.floor(p)
  return keys77[k]+(p-k)*((keys77[k+1]||0)-keys77[k])
 }
 const nativeStart=e.wallFrame(19.450756),nativePivot=e.wallFrame(20.016666)
 const curve=e.outerCurve()
 const w=new T.Vector3(),anchor=new T.Vector3(),stem=new T.Vector3(),touch=new T.Vector3(),contact=new T.Vector3(),a=new T.Vector3()
 const temp=new T.Vector3(),axis=new T.Vector3()
 let last=-1,hit=-Infinity,previous=null
 // UE X forward/Y right/Z up, with Three's world (Y,Z,-X).
 const cameraSpace=(out,src,point)=>{
  const m=s.camera.matrixWorld.elements
  const x=src.y-(point?m[12]:0),y=src.z-(point?m[13]:0),z=-src.x-(point?m[14]:0)
  return out.set(-m[8]*x-m[9]*y-m[10]*z,m[0]*x+m[1]*y+m[2]*z,m[4]*x+m[5]*y+m[6]*z)
 }
 const project=(dst,i,src)=>{
  cameraSpace(w,src,true)
  const f=s.camera.projectionMatrix.elements,scale=.5/Math.max(1,w.x)
  dst.setComponent(i,cl(.5+w.y*scale*f[0],-.12,1.12))
  dst.setComponent(i+1,cl(.5-w.z*scale*f[5],-.12,1.12))
 }
 const bone=(out,rig,i)=>{
  const m=rig.bones[i].matrixWorld.elements
  return out.set(-m[14],m[12],m[13])
 }
 return function updateEmission63(c){
  const cast=c.p.action,series=cast?.name==='Storm'||cast?.name==='Storm60'
  const t=series?cast.t:0,clock=c.time
  if(last>clock||series&&cast!==previous){hit=-Infinity}
  last=clock;previous=cast
  if(series&&fx.collapse?.pt && clock>=fx.collapse.at && fx.collapse.at>hit){
   touch.copy(fx.collapse.pt);hit=fx.collapse.at
  }
  if(!series&&!fx.collapse)hit=-Infinity
  const age=clock-hit,hotNow=age>=0&&age<1.501
  q.active=false;q.age=age;q.frame=-1;q.cue=-1
  q.Front.set(0,0,0);q.Density.set(0,0,0)
  if(!series&&!hotNow)return
  const wall=series?e.wallFrame(t):0
  const cue=series?wall-nativeStart:0
  const F=series?76+30*(wall-nativePivot):0
  q.cue=cue;q.frame=F
  const gate=series?span(cue,0,.4,3.2,4.4):0
  const power=series?span(F,5,22,90,119)*(.63+.25*span(F,26,41,54,66)):0
  const hot=hotNow?1-cut(age,.02,.53):0
  const state=s.surge,quick=state.power.w
  if(gate+hot+quick<.001)return
  const {tone,echo,focus}=state
  if(series){
   const offset=e.laterGrades(t)
   const keys=new Float32Array(e.memory.buffer,offset,6)
   tone.fromArray(keys);echo.set(keys[4],keys[5],gate,cue)
  }else{
   tone.set(0,0,1,1);echo.set(1,0,0,0)
  }
  state.power.set(power,hot,hotNow?age:0,quick)
  s.camera.updateMatrixWorld()
  const rig=c.p.rig
  bone(anchor,rig,series&&cue>=0&&cue<4.9?100:99)
  bone(stem,rig,6)
  project(focus,0,anchor)
  project(focus,2,hotNow?touch:series?bone(a,rig,100):stem)
  const falling=cut(F,67,81)
  contact.copy(age>=0&&age<2.6?touch:series?c.p.p:c.e.p)
  cameraSpace(q.Vortex,contact,true)
  stem.z+=107;contact.z+=381
  cameraSpace(q.Column,stem.lerp(contact,falling),true)
  q.Cut.set(2/s.camera.projectionMatrix.elements[0],falling,F*.0333333)
  q.Density.set(power,span(F,95,112,140,154),hot)
  const phase=series?span(F,71,75,121,135):0
  if(series&&F>5&&F<71&&!phase){
   q.Front.set(-1,lamp77(wall),0)
   cameraSpace(q.Vortex,rig.pin('a0'),true)
  }
  if(phase>0){
   const idx=cl(Math.floor(F)-71,0,40)
   const alpha=F>111?1:F-Math.floor(F)
   const contour=new Float32Array(e.memory.buffer,curve+idx*8,4)
   const radius=contour[0]+(contour[2]-contour[0])*alpha
   const sequence=contour[1]+(contour[3]-contour[1])*alpha
   q.Front.set(radius*(1.74-.235*cut(F,84,91)),-sequence,phase)
  }
  cameraSpace(q.Zenith,temp.set(0,0,1),false)
  cameraSpace(q.Flow,axis.set(Math.cos(c.p.yaw),Math.sin(c.p.yaw),0),false)
  q.active=true;state.active=true
 }
}

function uniforms63(fallback){
 const u={}
 for(const k of ['Column','Cut','Density','Front','Vortex','Zenith','Flow'])u['zP'+k]={value:new T.Vector3()}
 for(const k of ['table','curl','noise','pyro'])u['zP'+k]={value:fallback}
 return u
}
function upload63(uniforms,p){
 if(!p)return
 for(const k of ['table','curl','noise','pyro'])uniforms['zP'+k].value=p.maps[k]
 if(!p.active)return
 for(const k of ['Column','Cut','Density','Front','Vortex','Zenith','Flow'])uniforms['zP'+k].value.copy(p[k])
}

