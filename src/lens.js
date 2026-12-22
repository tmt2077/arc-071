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
    vec4 tap155=textureLod(src,at+pitch*delta,0.); vec3 raw=tap155.rgb*smoothstep(.005,.09,tap155.a);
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
uvec4 waveSlot106(int t){
 switch(t){
 case 0:return uvec4(0x7f3e111bu,0x7e793f1du,0x7baf7f1fu,0x77df9621u);
 case 1:return uvec4(0x6fe19e23u,0x65d99625u,0x56d18d27u,0x43c98429u);
 case 2:return uvec4(0x2bc07b2bu,0x0db7722du,0x5eae6a2fu,0x94a46130u);
 case 3:return uvec4(0xa69b5932u,0xb0925034u,0xb4884836u,0x987e4038u);
 case 4:return uvec4(0x0075393au,0x006b313cu,0x0062293eu,0x00592240u);
 case 5:return uvec4(0x00501b42u,0x00471444u,0x003e0d45u,0x00360647u);
 case 6:return uvec4(0x002f0049u,0x0027004bu,0x0021004du,0x001a004fu);
 case 7:return uvec4(0x00150051u,0x00100053u,0x000c0055u,0x00080057u);
 case 8:return uvec4(0x00050059u,0x0003005bu,0x0001005cu,0x0000005eu);
 default:return uvec4(0u);
 }
}
uvec4 waveLo106(int t){
 switch(t){
 case 0:return uvec4(0x7c79accau,0xb09f8f83u,0x4146578du,0x5c5e3c33u);
 case 1:return uvec4(0x7c87d4fdu,0xb2847a5fu,0x242646a1u,0x6462200cu);
 case 2:return uvec4(0xa080aac9u,0x816f7a96u,0x0f203470u,0x7c6e1e00u);
 case 3:return uvec4(0xa9a3bfb3u,0x948490abu,0x284178a2u,0x87612213u);
 case 4:return uvec4(0x9695a495u,0x90828395u,0x59596687u,0x8e7d5a51u);
 case 5:return uvec4(0x85858f8cu,0x86807c83u,0x6e6e7483u,0x8682716au);
 case 6:return uvec4(0x80818584u,0x82807e7fu,0x7a7a7c81u,0x81807b79u);
 case 7:return uvec4(0x7f808080u,0x807f7f7fu,0x7f7f7f80u,0x80807f7fu);
 default:return uvec4(0u);
 }
}
uvec4 waveHi106(int t){
 switch(t){
 case 0:return uvec4(0xab907e56u,0xf6d7b1dau,0x5e777facu,0x873c293du);
 case 1:return uvec4(0xe7a7995eu,0xffffc5ffu,0x35777796u,0x70000000u);
 case 2:return uvec4(0xac7b826cu,0xffff9be5u,0x79c9e0e0u,0x5b0b132fu);
 case 3:return uvec4(0x8d74898au,0xf4f580a4u,0x68727ca2u,0x602f4554u);
 case 4:return uvec4(0x9f91978cu,0xbac088abu,0x5c616983u,0x6b505653u);
 case 5:return uvec4(0x92878680u,0xa0a38697u,0x6f747784u,0x78686a6bu);
 case 6:return uvec4(0x86828280u,0x898c8287u,0x7a7c7d80u,0x7d787879u);
 case 7:return uvec4(0x80808080u,0x81818080u,0x7f7f7f80u,0x7f7f7f7fu);
 default:return uvec4(0u);
 }
}
uint waveWord106(int t){return waveSlot106(t>>2)[t&3];}
uint waveChannel106(uvec4 lo,uvec4 hi,int i){return i<16?lo[(i>>2)&3]:hi[(i>>2)&3];}
   void main(){
    float distanceZ=distanceAt(at);
    vec3 c=screenSample(at);
    if(passId!=2&&(zPFront.x==-3.0||zrEnabled69< -3.0)){
     vec2 aspect148=vec2(invSize.y/invSize.x,1.0);
     if(zrEnabled69< -8.0 && zrVortex69.z>0.001){
      vec2 line148=(zrFlow69.xy-zrColumn69.xy)*aspect148;
      vec2 pos148=(at-zrColumn69.xy)*aspect148;
      float along148=clamp(dot(pos148,line148)/max(0.000001,dot(line148,line148)),0.0,1.0);
      float width148=max(0.006,mix(zrColumn69.z,zrFlow69.z,along148));
      float fade148=1.0-smoothstep(0.12,1.5,length(pos148-line148*along148)/width148);
      if(fade148>0.001){
       vec2 motion148=zrVortex69.xy*(0.25+0.75*along148);
       vec3 span148=vec3(0.0);
       for(int tap148=0;tap148<9;tap148++){
        vec2 addr148=clamp(at+(float(tap148)-2.0)*0.125*motion148,vec2(0.0),vec2(1.0));
        span148+=min(vec3(7.0),screenSample(addr148));
       }
       c=mix(c,span148/9.0,fade148*zrVortex69.z*0.92);
      }
     }
     for(int layer148=0;layer148<2;layer148++){
      vec3 site148=zPVortex;
      float gain148=zPZenith.x;
      float sign148=1.0;
      if(layer148==1){site148=zPFlow;gain148=zPZenith.y;sign148=zPZenith.z;}
      if(zrEnabled69== -4.0){
       site148=zrFront69;gain148=zrZenith69.x;sign148=1.0;
       if(layer148==1){site148=zrColumn69;gain148=zrZenith69.y;sign148=zrZenith69.z;}
      }
      if(zrEnabled69< -8.0){site148=zrFront69;gain148=zrZenith69.x;if(layer148==1){gain148=0.0;}}
      if(gain148>0.001&&site148.z>0.005){
       vec2 delta148=at-site148.xy;
       vec2 axis148=delta148*aspect148/site148.z;
       float d148=length(axis148);
       if(d148<1.0){
        vec2 p148=axis148*0.5+vec2(0.5);
        vec4 noise148=textureLod(zPtable,p148,0.0);
        vec2 flow148=(noise148.rg-vec2(0.50196))*2.0/aspect148;
        float mask148=smoothstep(0.035,0.24,d148)*(1.0-smoothstep(0.65,1.0,d148));
        float wave148=(0.16+0.84*noise148.b)*mask148;
        float ratio148=min(1.0,gain148)*mask148;
        vec2 blur148=sign148*flow148*min(site148.z,0.87)*(0.25+0.24*noise148.b);
        if(zrEnabled69< -8.0){
         float flare148=1.0-smoothstep(0.0,0.35,zrZenith69.y);
         float edge148=1.0-smoothstep(0.65,1.0,zrZenith69.y);
         ratio148=min(1.0,gain148*1.57)*edge148*(0.25+0.75*mask148);
         blur148=flow148*min(site148.z,0.9)*(0.12+0.24*flare148);
         vec2 chroma148=blur148*(0.034+0.038*flare148);
         vec3 split148=vec3(screenSample(clamp(at+chroma148,vec2(0.0),vec2(1.0))).r,c.g,screenSample(clamp(at-chroma148,vec2(0.0),vec2(1.0))).b);
         c=mix(c,split148,ratio148*0.92);
         c+=vec3(0.6458334,0.83429444,1.0)*gain148*flare148*noise148.b*0.125;
        }
        vec3 total148=vec3(0.0);
        for(int j148=0;j148<9;j148++){
         vec2 q148=clamp(at+blur148*((float(j148)-1.0)*0.125),vec2(0.0),vec2(1.0));
         total148+=min(vec3(8.0),screenSample(q148));
        }
        c=mix(c,total148/9.0,0.81*ratio148)+vec3(0.117,0.133,0.152)*wave148*ratio148;
       }
      }
     }
    }


// ShockwaveRing 104. The two sides of the crest displace in opposite
// directions. Zero displacement at the centre and no additive term.
if(passId!=2&&burst<1.5&&zPFront.z<-.0001&&zPFront.x>6.&&distanceZ>6.){
 vec3 waveScale104=zPFront.xyz;
 vec3 up104=zPZenith.xyz;
 vec3 site104=zPVortex.xyz;
 float radius104=waveScale104.x;
 float pressure104=clamp(-waveScale104.z,0.,1.);
 float pitch104=max(.001,waveScale104.y);
 vec2 ratio104=vec2(pitch104,-pitch104/(invSize.y/invSize.x));
 vec2 uv104=vec2(at.x,1.-at.y);
 vec3 ray104=vec3(1.,(uv104-.5)*ratio104);
 vec3 surface104=ray104*distanceZ;
 vec3 point104=surface104-site104;
 float height104=dot(point104,up104);
 vec3 ground104=point104-up104*height104;
 float span104=min(.28*radius104,clamp(18.+.06*radius104,12.,62.));
 float square104=dot(ground104,ground104);
 bool groundCrest113=abs(height104)<42.&&square104<(radius104+1.33*span104)*(radius104+1.33*span104)&&square104>(radius104-1.33*span104)*(radius104-1.33*span104);
 vec3 view113=normalize(ray104);
 float plane113=dot(view113,site104);
 vec3 radial113=view113*plane113-site104;
 float chord113=sqrt(max(0.,radius104*radius104-dot(radial113,radial113)));
 float side113=(plane113>chord113)?1.:-1.;
 float range113=plane113-side113*chord113;
 vec3 hit113=view113*range113;
 vec3 shell113=hit113-site104;
 float rise113=dot(shell113,up104);
 float gap113=distanceZ-hit113.x;
 bool dome113=chord113>.1&&hit113.x>18.&&rise113>3.&&gap113>3.;
 if(groundCrest113||dome113){
  vec3 azimuth113=groundCrest113?ground104:shell113-up104*rise113;
  float reach104=max(.001,length(azimuth113));

  // Source 80008801. Time and signed azimuth are world locked. The 400 B
  // transfer uses two recorded distortion weights, refraction and shell slope.
  
  vec3 worldX106=zPFlow.xyz;
  float axisLen106=length(worldX106);
  worldX106/=max(.00001,axisLen106);
  vec3 worldY106=cross(up104,worldX106);
  vec2 dir106=vec2(dot(azimuth113,worldX106),dot(azimuth113,worldY106))/reach104;
  float time106=clamp((axisLen106-1.)*60.,0.,35.);
  int row106=int(floor(time106));
  uint first106=waveWord106(row106);
  uint last106=waveWord106(min(35,row106+1));
  vec4 low106=vec4(float(first106&255u),float((first106>>8u)&255u),float((first106>>16u)&255u),float(first106>>24u));
  vec4 high106=vec4(float(last106&255u),float((last106>>8u)&255u),float((last106>>16u)&255u),float(last106>>24u));
  vec4 strength106=mix(low106,high106,fract(time106))/255.;
  float scan106=time106*.2;
  int rowMask106=int(floor(scan106))*8;
  int nextMask106=min(rowMask106+8,56);
  float angle106=fract(1.+atan(dir106.y,dir106.x)*.159154943)*32.-.5;
  int colA106=(int(floor(angle106))+32)&31;
  int colB106=(colA106+1)&31;
  uint sa106=uint((colA106&3)*8);
  uint sb106=uint((colB106&3)*8);
  uvec4 loA106=waveLo106(rowMask106>>3),hiA106=waveHi106(rowMask106>>3);
  uvec4 loB106=waveLo106(nextMask106>>3),hiB106=waveHi106(nextMask106>>3);
  vec2 ma106=vec2(float((waveChannel106(loA106,hiA106,colA106)>>sa106)&255u),float((waveChannel106(loA106,hiA106,colB106)>>sb106)&255u));
  vec2 mb106=vec2(float((waveChannel106(loB106,hiB106,colA106)>>sa106)&255u),float((waveChannel106(loB106,hiB106,colB106)>>sb106)&255u));
  vec2 pair106=mix(ma106,mb106,fract(scan106));
  float seam106=mix(pair106.x,pair106.y,fract(angle106))*(2./255.)-1.;
  float edge104=clamp((reach104-radius104)/span104-seam106*.32,-1.,1.);
  float phase106=.43*strength106.y+.77*strength106.z+.72*strength106.w;
  float jet106=(.76+.32*phase106)*(1.+.24*seam106);

  if(groundCrest113){
  float fall104=1.-edge104*edge104;
  float slope104=2.87*edge104*fall104*fall104;
  vec3 sight104=normalize(ray104);
  vec3 normal104=normalize(-sight104+ground104*(slope104/reach104));
  // M_Shockwave_FresnelBaseOnSphere_Inst. RefractionIntensity 1.1, depth bias 0.
  vec3 shift104=refract(sight104,normal104,1./1.1)-sight104;
  float path106=sqrt(max(1.,span104*(2.*radius104-span104)));
  float depth106=path106*jet106*(.72+.51*strength106.w);
  float groundGate104=1.-smoothstep(9.,29.,abs(height104));
  vec3 probe104=surface104+shift104*(depth106*pressure104*groundGate104);
  vec2 step104=(probe104.yz/max(probe104.x,1.)-ray104.yz)/ratio104;
  float stride104=length(step104*vec2((invSize.y/invSize.x),1.));
  step104*=min(1.,.012/max(.000001,stride104));
  vec2 to104=uv104+step104;
  if(stride104>.00001&&min(to104.x,to104.y)>.002&&max(to104.x,to104.y)<.998){
   float tap104=distanceAt(vec2(to104.x,1.-to104.y));
   vec3 incident104=vec3(1.,(to104-.5)*ratio104)*tap104;
   float tilt104=abs(dot(incident104-surface104,up104));
   float edgeKeep104=(1.-smoothstep(4.,14.,tilt104))*(1.-smoothstep(22.,62.,abs(tap104-distanceZ)));
   c=mix(c,screenSample(vec2(to104.x,1.-to104.y)),edgeKeep104);
   // Reorient the direct winter sun term only at the measured snow crest.
   // Existing RGB is multiplied by a scalar. No emissive colour, flat plane,
   // modified depth, blur kernel, fringe, or writes to the footprint pages.
   float sun106=dot(dir106,vec2(-.51,.75));
   float lean106=slope104*(.16+strength106.x*.44+.12*phase106)*jet106*pressure104;
   float normalLight106=(.44-lean106*sun106)/sqrt(1.+lean106*lean106);
   float snow106=smoothstep(.068,.246,min(c.r,min(c.g,c.b)));
   float onFloor106=1.-smoothstep(6.,18.,abs(height104));
   float direct106=clamp((normalLight106-.44)*.82,-.31,.26);
   c*=1.+direct106*snow106*onFloor106*edgeKeep104;
  }
  }else{
   // Source IOR 1.1. Bend the colour ray at the pressure front. There is no
   // additive term. One sample direction for all RGB and only if visible.
   float mu113=clamp(chord113/radius104,0.,1.);
   float ridge113=mu113+.042*seam106;
   float feather113=smoothstep(.04,.27,ridge113)*(1.-smoothstep(.41,.97,ridge113));
   float heightFade113=smoothstep(3.,max(16.,span104),rise113);
   float visible113=smoothstep(3.,42.,gap113)*smoothstep(18.,111.,hit113.x);
   float layer113=smoothstep(.02,.18,mu113)*feather113*heightFade113*visible113;
   vec3 bent113=refract(view113,shell113*(side113/radius104),1./1.1)-view113;
   float distance113=min(radius104*.29,sqrt(radius104*span104)*.75);
   float warp113=distance113*jet106*(.58+.37*strength106.y)*pressure104*layer113;
   vec3 through113=hit113+bent113*warp113;
   vec2 step113=(through113.yz/max(through113.x,1.)-ray104.yz)/ratio104;
   float stride113=length(step113*vec2((invSize.y/invSize.x),1.));
   step113*=min(1.,.014/max(.000001,stride113));
   vec2 to113=uv104+step113;
   if(stride113>.00001&&min(to113.x,to113.y)>.002&&max(to113.x,to113.y)<.998){
    float tap113=distanceAt(vec2(to113.x,1.-to113.y));
    float clear113=smoothstep(3.,42.,tap113-hit113.x);
    float front113=min(tap113,distanceZ)-hit113.x;
    float relative113=abs(tap113-distanceZ)/max(80.,min(tap113,distanceZ));
    float edge113=1.-smoothstep(.16,.78,relative113)*(1.-smoothstep(44.,181.,front113));
    c=mix(c,screenSample(vec2(to113.x,1.-to113.y)),clear113*edge113);
   }
  }
 }
}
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
    c*=exp2(mix(mix(ev,portraitEV,portrait)+envBoost,-1.49,sky));
    c*=mix(vec3(.90,.94,1.),vec3(1.),structure);
    c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,mix(.924,.857,max(sky,farLayer)));
    c*=1.-.135*dot(at-.5,at-.5);
    if(burst>1.5)c=zpBloom(c);else if(burst>.5)c=finishCast(c,distanceZ);
    }
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>

    // Display-space adjustment on lit surfaces, once, after ACES. No HUD or sky.
    if(passId!=1 && distanceZ<29500.0){
      vec3 day153=gl_FragColor.rgb;
      float key153=dot(day153,vec3(0.2126,0.7152,0.0722));
      float mask153=1.0-smoothstep(11200.0,29500.0,distanceZ);
      float light153=smoothstep(0.587,0.702,key153)*(1.0-smoothstep(0.86,0.984,key153));
      float shade153=smoothstep(0.06,0.35,key153)*(1.0-smoothstep(0.515,0.673,key153));
      vec3 cool153=day153*mix(vec3(1.0),vec3(0.911,0.964,1.024),shade153);
      vec3 lit153=mix(vec3(key153),day153,0.9025)*1.05;
      gl_FragColor.rgb=mix(day153,mix(mix(vec3(dot(cool153,vec3(0.2126,0.7152,0.0722))),cool153,1.0-0.07*shade153),lit153,light153),mask153);
    }

    if(passId!=1 && distanceZ>480000.0){
      vec3 sky155=gl_FragColor.rgb;
      float y155=dot(sky155,vec3(0.2126,0.7152,0.0722));
      float edge166=smoothstep(0.861,0.908,y155);
      float gap155=smoothstep(0.904,0.944,y155);
      vec3 core166=vec3(195.0,200.0,202.0);
      vec3 fringe166=mix(core166,vec3(231.0,228.0,224.0),edge166);
      vec3 rgb155=mix(fringe166,vec3(233.0,246.0,250.0),gap155);
      vec3 chroma155=(rgb155-vec3(dot(rgb155,vec3(0.2126,0.7152,0.0722))))/255.0;
      float height155=min(y155,0.931)+0.025*(1.0-exp(-max(y155-0.931,0.0)*40.0));
      float natural155=1.0-smoothstep(0.048,0.173,max(sky155.r,max(sky155.g,sky155.b))-min(sky155.r,min(sky155.g,sky155.b)));
      gl_FragColor.rgb=mix(sky155,vec3(height155)+chroma155,natural155*smoothstep(0.59,0.75,y155));
    }
    if(passId==2&&zrEnabled69>.5)gl_FragColor.rgb=zrGrade69(gl_FragColor.rgb,distanceZ,vec2(at.x,1.-at.y));
    if(passId==2&&burst>1.5)gl_FragColor.rgb=zpGrade(gl_FragColor.rgb,distanceZ,vec2(at.x,1.-at.y));
   }
  `
 })
 const lens=new T.Mesh(new T.PlaneGeometry(2,2),mat)
 lens.frustumCulled=false;scene.add(lens)
 const blasts141=[3.1310096, 6.4301705, 9.163257, 11.986657],pre141=[6.416708,9.123103,11.968418]
 const front141=[1,[0.0,0.05967927,0.18027352,0.32808962,0.4694346,0.5706153,0.6015325,0.60919535,0.6168582,0.624521,0.63218385,0.6398467,0.6475096,0.6551724,0.66283524,0.6704981,0.6781609,0.68582374,0.6934866,0.7011494,0.70881224,0.71647507,0.7241379,0.73180073,0.73946357,0.7471264,0.75478923,0.7624521,0.7701149,0.7777778,0.78544056,0.79310346,0.8007663,0.8084291,0.81609195,0.8237548,0.83141756,0.83908045,0.8467433,0.8544061,0.86206895,0.8697318,0.8773946,0.88505745,0.8927203,0.9003831,0.908046,0.9157088,0.9233716,0.93103445,0.93869734,0.9463601,0.954023,0.9616858,0.96934867,0.9770115,0.98467433,0.99233717,1.0]],alpha141=[0.99770105,[2.0,1.9553283,1.9106568,1.8659852,1.8213135,1.7766418,1.7319703,1.6872987,1.642627,1.5979555,1.5532838,1.5086122,1.4639406,1.419269,1.3745973,1.3299258,1.285254,1.2405825,1.1959108,1.1512392,1.1065676,1.061896,1.0172243,0.9725528,0.9278811,0.88320947,0.83853793,0.79386616,0.7491946,0.7045231,0.65985143,0.6151799,0.5705081,0.5258366,0.48765853,0.45901012,0.4312359,0.4043349,0.37830573,0.35314745,0.32885855,0.30543822,0.28288502,0.26119784,0.24037555,0.22041711,0.20132107,0.18308634,0.16571179,0.14919627,0.13353866,0.11873755,0.10479197,0.09170064,0.07946253,0.06807628,0.057540834,0.04785493,0.0390175,0.031027287,0.023883164,0.017583877,0.012128353,0.007515371,0.0037437081,0.0008122623,-0.001280129,-0.0025347471,-0.002952695]],reverse141=[1,[1.0,0.977356,0.91832894,0.8362762,0.7445553,0.65652347,0.5855383,0.54411507,0.5146343,0.48512575,0.45567882,0.42638293,0.39732754,0.36860216,0.34029615,0.31249905,0.2853002,0.25878906,0.23305514,0.20818791,0.18427673,0.16141108,0.13968042,0.11917421,0.099981844,0.08219287,0.06589657,0.051182568,0.038140178,0.026858985,0.017428279,0.009937525,0.004476309,0.0011339784,0.0]],fade141=[0.99770105,[1.0,0.981249,0.9624979,0.94374686,0.9249958,0.90624475,0.8874937,0.86874264,0.8499916,0.83124053,0.8124895,0.7937385,0.7749874,0.7562363,0.7374853,0.71873426,0.69998324,0.68123215,0.66248107,0.64373004,0.624979,0.60622793,0.5874769,0.5687258,0.5499748,0.5312238,0.5124727,0.49370807,0.4740893,0.453345,0.43162152,0.40906537,0.38582274,0.36204004,0.33786362,0.31343985,0.28891513,0.2644357,0.24014807,0.21619847,0.19273329,0.16989893,0.14784175,0.12670803,0.1066443,0.08779663,0.070311606,0.054335505,0.040014774,0.027495623,0.0169245,0.0084477365,0.0022117496,-0.0016372204,-0.002952695]]
 const look141=(data,x)=>{
  const a=data[1],j=Math.min(1,Math.max(0,x/data[0]))*(a.length-1)
  const i=j|0;return a[i]+(a[Math.min(i+1,a.length-1)]-a[i])*(j-i)
 }
// Project the unbound emitter once per event and keep its world location.
// The two phases have independent clocks and coexist during the transits.
 const opticsMap148=new T.DataTexture(Uint8Array.from(atob('gYAA/4GAAP+BgAD/gYAA/4KBAP+CgQL/iYkC/5iZAv+cngX/m58F/5qfBf+anwX/mp8F/5qgBf+boAL/mqAC/5igAv+YoAL/mKAC/5ihAv+ZogL/mKIC/5ahAv+VoQL/laIA/5ajAP+XpAD/laMA/5OiAP+TowL/lKQC/5SlAv+UpQL/kaMC/5CjAv+RpQX/kqYI/5GmCP+PpAj/jqQI/46mCP+Ppwj/jqcI/4ylCP+MpgX/jagF/42pBf+LpwX/iaYF/4qoBf+KqQX/iagF/4enBf+HqAX/h6oF/4epBf+EpwX/hKgF/4WqBf+EqwX/gqgF/4KoBf+CqgX/gqoF/4CoBf9/qAX/f6oF/3+rBf9+qQX/fKgF/3ypBf98qgX/e6kF/3qnBf96qAX/eqkF/3mqBP93pwT/d6cE/3epBP93qgT/dacE/3SmBP90pwT/dKkF/3OoAv9ypQL/cqUC/3GnAv9xqAL/caYC/3CkAv9vpQX/b6YF/2+nBf9upQL/bqMC/22jAv9spAD/bKUA/2ylAP9sogD/a6IA/2qiAP9qowD/aqQA/2mjAP9poQD/aaAA/2ihAP9oogD/Z6IA/2eiAP9noQD/Z58A/2efAP9mnwD/ZaAA/2WgAv9loAL/aZkC/3WNAv99gQL/goEC/4GAAP+BgAD/gYAA/4GAAP+BgAD/gYAA/4GAAP+BgAD/goEA/4mJAv+UmQL/nJ0C/52fBf+cnwX/m58F/5qfBf+anwX/mp8F/5qgBf+boAX/maAF/5igAv+XoAL/mKEC/5ihAv+ZogL/l6IC/5ahAv+VoQL/laIC/5ajAv+WpAL/lKMC/5OiAv+TowL/lKUC/5SlAv+SpAL/kKMF/5ClBf+Spgj/kqcI/5ClCP+OpAj/jqYI/4+nCP+Ppwj/jaUI/4ymBf+NqAX/jakF/4unBf+JpgX/iqgF/4qpBf+JqQX/h6cF/4eoBf+HqgX/h6oF/4WoBf+EqAX/hakF/4SrBf+CqAX/gqgF/4KqBf+CqgX/gKgF/3+oBf9/qgX/f6sF/36pBf98qAX/fKoF/3yrBf97qQX/eqcF/3qpBf96qgX/eakE/3enBP93qAT/d6kE/3apBP91pgT/dKYE/3SoBP90qQX/c6cF/3KlBf9ypgL/cagC/3GoAv9wpQX/b6QF/2+lBf9vpwX/b6YF/26kBf9towL/bKQC/2ylAv9spgD/bKMA/2yiAP9qogD/aqMA/2qkAP9qpAD/aaIA/2mgAP9ooAD/aKEA/2eiAP9nogD/Z6EA/2egAP9nnwD/Zp8A/2agAP9loAL/ZaEC/2WgAv9lnQL/aZkF/3WNBf99gQL/gYAA/4GAAP+BgAD/gYAA/4GAAP+BgAD/gYAA/4KBAP+NjQD/mJkA/5ydAv+cnQL/nJ4F/52fBf+cnwX/m58F/5qfBf+anwX/mqAF/5ugBf+boAX/maAF/5igBf+XoAX/l6EC/5miAv+ZogL/lqEC/5WhAv+VogL/lqMC/5ekAv+VowL/k6IC/5OiAv+UpAL/lKUC/5SlBf+RowX/kKMF/5GlCP+Spgj/kaYK/46kDf+OpQ3/jqcK/5CoCv+Npgj/jKYI/4ynCP+NqAj/jKgI/4mmCP+JqAj/iqkI/4mpCP+Hpwj/h6gI/4eqCP+Hqgj/hagK/4SoCv+Fqgr/hKsK/4OoCv+CqAr/gqoK/4KqCv+AqAr/f6gK/3+qCv9/qwr/fagK/3yoCv98qgr/fKsK/3uoCP96pwj/eqkI/3qqCP94qAj/d6cI/3eoCP93qQj/dqgI/3WmCP90pwj/dKgI/3SpBf9zpgX/cqUF/3KnBf9xqAX/caYF/3CkBf9vpAX/b6YI/2+nCP9upQX/bqMF/22jAv9spQL/bKUC/2ykAP9sogD/a6IA/2qiAP9qpAD/aqQA/2qiAP9poAD/aKAA/2ihAP9nogD/Z6MA/2ehAP9noAD/Z58A/2afAP9mnwD/ZaAC/2WhAv9loAX/ZZ8F/2WdBf9lnQX/aZkF/3WNAv99ggD/gYAA/4GAAP+BgAD/gYAA/4GAAP+CgQD/jYwA/5iZAP+cnQD/nJ0C/5ydAv+cngX/nZ4F/52fBf+cnwj/mp8I/5qfCP+anwj/mqAI/5ugCP+aoAj/mKAI/5egBf+XoAL/mKEC/5miAv+YogL/lqEF/5WhAv+VogL/lqMC/5ekAv+UowX/k6IF/5OjBf+UpQX/laUF/5KkBf+Qowj/kaUI/5KmCv+Spw3/j6UQ/46lEP+OphD/kKgN/46nDf+Mpgj/jKcI/42oCP+MqAj/iqcI/4mnCP+KqAj/iqoI/4inCP+Hpwj/h6kI/4eqCP+FqAr/hKgK/4WpCv+Fqwr/g6kK/4KoCv+Cqgr/gqoK/4CoCv9/qAr/f6oK/3+rCv99qAr/fKgK/3yqCv98qwr/e6gI/3qoCP96qQj/eqoI/3ioCP93pwj/d6kI/3eqCP92qAj/dKYI/3SnCP90qAj/c6gI/3KlCP9ypgj/cqcI/3GoCP9wpQj/b6QI/2+lCP9vpwj/b6cI/26kCP9uowX/baQF/2ylBf9spQL/bKMC/2uiAP9qogD/aqMA/2qkAP9qowD/aaEA/2igAP9ooQD/Z6IA/2eiAP9nogD/Z6AA/2efAP9mnwD/Zp8A/2WgAP9loQX/ZaAF/2WeBf9lngj/ZZ0I/2WdBf9lnQX/aZkC/3SOAP99ggD/gYAA/4GAAP+CgQD/goEA/42MAP+ZlwD/npwA/56dAv+cnQL/nJ0C/5ydBf+cngX/nZ4I/5yfCP+bnwr/mp4K/5qeCv+anwr/m6AI/5uhCP+aoAj/mKAI/5egCP+YoQj/mKII/5miCP+XoQX/laEF/5WhBf+WowX/l6QF/5ajBf+UogX/k6IF/5OkCP+UpQj/lKUI/5GjCP+RpBD/kaYQ/5KnEP+RphX/jqUQ/46mEP+PpxD/j6cQ/42mEP+MphD/jagQ/42pEP+KpxD/iqcQ/4qpEP+KqhD/iKgN/4eoDf+HqQ3/h6oN/4apEP+FqBD/haoQ/4WrEP+DqRD/gqkQ/4KqEP+CqxD/gKkQ/3+pEP9/qhD/f6sQ/32pEP98qRD/fKoQ/3yqEP96qA3/eqgN/3qqDf95qg3/eKgN/3eoDf93qQ3/d6kN/3WnDf90pw3/dKgN/3SpDf9zpw3/cqUI/3KnCP9xqAj/cacI/3CkCP9vpA3/b6YN/2+nDf9upQ3/bqMI/22kCP9spQX/bKYF/2ykAv9soQL/a6EC/2qjAv9qpAL/aqQC/2qhAv9poAL/aKAA/2iiAP9nowD/Z6IA/2egAP9nnwD/Zp8A/2afAP9loAX/ZaEF/2WgCP9lngj/ZZ0I/2SdCP9kngj/Y54F/2OfBf9jngL/Z5gA/3SMAP99gAD/goAA/4KBAP+JiAD/mZcA/52bAP+fnAD/n50A/52dAv+cnQL/nJ0F/5ydBf+cngj/nZ4I/52fCv+bng3/mp4N/5meDf+anw3/m6AN/5uhDf+ZoAr/l6AK/5egCP+YoQj/maII/5miBf+WoQX/laEF/5WiBf+WowX/l6QF/5WjBf+Togj/k6MI/5SkCP+VpQj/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ZaC6/2Weuv9knrv/Y5+7/2Odu/9inLD/YZ6l/2Gdmv9hm4//YJuE/1+cef9fm3n/X5l5/1+Zef9dmnv/XZp7/12Ye/9dl3v/XZZ5/1yXef9bl27/W5du/1uWY/9clFr/XJRS/1uUSv9alTz/WpU2/1qVMf9alDH/WpMp/1uRI/9bkR3/WpEd/1qRGP9ZkhL/WZIS/1mSDf9Zkgr/WZEK/1qQBf9ajwX/p44C/6iOAv+ojgX/qI4F/6ePCP+mjwj/pY8K/6WPDf+lkBD/ppAS/6aQFf+nkBj/p5Eh/6eRIf+mkSb/pZEr/6SSMf+kkjb/pZI8/6aTQv+nlEL/pZRH/6SUTP+jlFL/o5VS/6SVV/+lll3/pJZd/6KWZf+ilmX/opdl/6OYa/+imG3/oJht/6CZc/+hmnP/oJp7/56agP+em4b/npyM/52clP+bnJz/m52k/5mcrf+ZnbL/mJ23/5adt/+Wnr3/lJ3C/5KeyP+Sns7/kJ7O/4+e2/+OnuH/jZ7n/4ye5/+Kn+f/iZ/n/4if5/+Gn+f/hZ/h/4Sf5/+Dn+f/gZ/n/4Cf6f9+n+n/fZ/p/3yf6f97n+z/eZ/v/3mf7P93n+z/dp/s/3Sf7P9zn+n/cp/p/3Gf5/9vn+f/b5/k/26f4f9sn97/a57Y/2qf0/9pns7/Z57G/2afwP9lnsD/ZZ7A/2Oexv9jncb/Ypy7/2GdsP9hnKX/YZua/2Cbj/9fm4//X5qE/1+ZhP9emYT/XZmE/12ZjP9dl4z/XZaM/12WjP9bl4T/W5d5/1uWbv9clWP/XJRa/1uUUv9alEr/WpVK/1qVPP9alDb/WpIx/1uSMf9bkSn/WpEj/1qSHf9akh3/WZIY/1mSEv9ZkRL/WZEN/1qPCv9bjgr/W44K/1qOBf+ljgL/po4C/6eOBf+njgX/qI4I/6iPCP+ojwr/p48N/6aPEP+ljxL/pZAV/6aQGP+mkSH/p5Eh/6eRJv+nkSv/ppAx/6WRNv+kkjz/pJNC/6WTQv+mk0f/ppRM/6WUUv+klFr/o5Ra/6SVXf+klmD/pJZj/6OWaP+ilm3/opdt/6KYc/+imHP/oJhz/6CZeP+gmoT/oJuE/56aif+em47/npuU/5ybmf+bnJ//mpyl/5ibrf+XnLX/lpy9/5Wcvf+Uncb/kp3L/5Kd0P+Qndb/kJ3e/42d4/+Nnen/i57v/4qd7P+Jnuz/h57s/4ee5/+Fnuf/g57s/4Ke7P+Bnuz/gJ7v/36e7/99nu//fJ7v/3ue7/95nu//eJ7v/3ee7/92nu//dJ7s/3Oe7P9ynun/cZ7p/2+e6f9unuP/bZ7j/2ye3v9qntj/ap7T/2idzv9onsb/Zp3G/2Wdxv9knsv/ZJ3G/2Kcxv9hnbr/YZy1/2Gaof9fm6H/X5uU/1+ZlP9fmJT/XZmU/12alP9dmJT/Xpac/12WnP9cl47/W5iO/1uXc/9clXP/XJRq/1uUYv9alVL/WpVM/1qVR/9alEL/WpM8/1uRNv9akTH/WpEx/1mSK/9Zkib/WZIh/1mSIf9ZkRj/WZAV/1qPEP9bjhD/Wo4N/1qOCP9Zjgj/WY4I/6WNAv+ljQL/pY0F/6aOBf+njgj/p44I/6iOCv+ojg3/qI4Q/6eOEv+mjhX/pY8Y/6WPIf+lkCH/ppEm/6eRK/+okDH/qJA2/6aQPP+lkUL/pJFC/6SSR/+lk0z/ppNS/6aUWv+llFr/o5Rg/6OUY/+klWj/pJZo/6SWbf+ilnP/opZz/6KXeP+imHj/oZh+/6CYhP+gmYT/oJmJ/56Zjv+dmpT/nJqZ/5uan/+amqX/mZut/5ebtf+Xm73/lZu9/5Sbxv+Tm8v/kpvQ/5Cb1v+QnN7/jpzj/42c6f+LnO//i5zx/4mc8f+InfH/h53s/4Wd7P+Dnez/gp3x/4Gd8f+Ane//fp3v/32d8f98nfH/e53x/3md8f94nfH/d53v/3Wd7/90ne//c53s/3Kd7P9xnen/b53p/26d4/9tnd7/bJze/2qc2P9pnNP/aJzO/2icy/9mnMv/ZZzQ/2Sc0P9jnMb/YZ3A/2Gbuv9hmrX/X5uh/1+bof9fmaH/X5ih/12Zn/9dmar/XZeq/12Wn/9clpz/W5ec/1uXjv9bloD/XJRz/1uUav9alGL/WpRa/1qVUv9alEz/WpNH/1uRQv9akTz/WZE2/1mSNv9ZkjH/WZIr/1mSJv9ZkSH/WpAh/1qPGP9ajhX/WY4S/1mOEP9Yjg3/WI4K/1iPCP9Yjwj/qIwC/6eMBf+mjAX/pY0F/6WNCP+ljQj/po4K/6eODf+njhD/qI4V/6mOGP+ojhj/p44h/6aPIf+ljyb/pZAr/6aQMf+nkDb/qJA8/6iQQv+mkUL/pZFH/6SRTP+kklL/pZNa/6aTXf+mlGD/pJRj/6OUaP+jlG3/pJVt/6SWc/+jlnj/opZ4/6KXfv+imIT/opiE/6CYif+fmI7/n5mO/52ZlP+cmZn/m5mf/5qZpf+Zmq3/mJq1/5aavf+Wmr3/lJrG/5Oay/+SmtD/kJvW/4+b3v+Om+P/jZvp/4ub7/+Lm/H/iZvx/4ib8f+HnPH/hZzx/4Sc8f+CnPH/gZzx/4Cc8f9+nPT/fZz0/3yc9P97nPT/eZz0/3ic8f93nPH/dpzv/3Sc7/9znOz/cpzs/3Gc6f9vm+n/bpvj/22b3v9snN7/apvY/2mb0/9om9P/Z5vQ/2ab1v9lm9b/ZJvQ/2Kbxv9imsD/YZq6/2Catf9fmq//X5mv/16Yr/9dma//XZi1/12Xtf9dlqr/XJeq/1uXnP9blo7/XJWA/1yUc/9blGr/WpRi/1qUWv9alFr/WpNS/1uRTP9akUf/WZFC/1mSPP9Zkjz/WZI2/1mSMf9ZkSv/Wo8m/1qPIf9ZjyH/WY4Y/1iOGP9YjxL/WI8Q/1iQDf9YkAr/WI8I/1iOCP+pjAL/qYwF/6mMBf+ojAX/p4wI/6aMCv+mjQ3/po0Q/6aOEP+njhX/p44Y/6iOGP+pjiH/qI4m/6eOJv+mjiv/pY8x/6WQNv+mkDz/ppBC/6iRR/+okUz/ppFS/6WRUv+kklr/pJJd/6WTYP+mk2P/ppRo/6SUbf+jlHP/o5Rz/6SWeP+kln7/opaE/6GWhP+il4n/oZeJ/5+Xjv+emJT/npiZ/5yYmf+bmKX/mpil/5mZrf+XmbX/lpm9/5WZvf+Vmcb/kpnL/5KZ0P+Qmtb/kJre/46a6f+Nmun/i5rv/4qb8f+Jm/H/iJvx/4eb8f+Fm/H/hJvx/4Kb8f+Bm/H/gJv0/36b9P99m/T/fJv0/3ub9P95m/T/eJv0/3eb8f92m+//dJvv/3Ob7/9ym+z/cJvp/2+b6f9um+P/bZve/2ya3v9qmtj/aZrY/2ia2P9mmtb/ZprW/2Sa1v9kmtD/YprG/2GawP9gmrr/YJq6/1+Yvf9emL3/XZm9/12Yvf9dlrX/XZa1/1uXqv9bl5//XJWO/1yUgP9blHP/WpVz/1qVYv9alGL/WpNa/1uSWv9akVL/WZJM/1mSR/9ZkkL/WZJC/1mRPP9ZkDb/WpAx/1mPK/9Zjyv/WI8m/1iPIf9Yjxj/WI8Y/1iPFf9YjxD/WI4N/1mNCv9ZjQj/WowI/6eMBf+ojAX/qIwF/6iMBf+pjAj/qIwK/6iMDf+njBD/powQ/6aNFf+mjRv/p44b/6eOIf+ojib/qI4r/6iOK/+ojjH/p442/6aPPP+lj0L/pZBK/6aQSv+nkU//p5FU/6aQWv+lkV//pJJl/6SSa/+lkmv/ppNw/6WUdf+klHX/o5R7/6OVgP+kloD/o5aG/6GWjP+gloz/oJeR/56Wlv+dl5z/nJec/5uXpP+al6z/mZi1/5eXtf+XmLr/lpjA/5SYzv+TmM7/kpnT/5GY2P+QmeP/jpnp/42Z7/+Mme//ipn3/4mZ9/+Imvf/hpr3/4Wa9/+Emvf/gpr3/4Ga9/+Amvf/fpr3/32a9/97mvf/epr3/3ma9/94mvT/dpr0/3Wa8f9zmvH/cprv/3Ga7/9wmen/b5np/26Z4/9tmd7/a5ne/2qZ3v9pmd7/aJne/2eZ3v9lmdj/ZJnT/2SYzv9imcv/YZnG/2CYxv9fmMb/XpnG/12Yxv9el8b/XZa7/1yXrf9bl63/XJaf/1yUkf9clIT/WpV7/1qVc/9alWv/WpNj/1uSXf9akVf/WZJS/1mTVP9Zk0//WZJK/1mRSv9ZkET/Wo8+/1mPOf9Yjzn/WJAx/1iQK/9YkCb/WJAh/1iPG/9YjhX/WI0V/1mNEP9ajA3/WYwK/1mMCP9ZjAj/posF/6aLBf+niwX/p4wI/6iMCP+pjAr/qYwN/6mMEP+pjBX/qIwV/6eMG/+mjBv/po0h/6aNJv+njiv/p44x/6iOMf+pjjb/qI48/6eOQv+mjkr/pY9P/6WPVP+mkFT/p5Ba/6iQX/+nkGX/pZFr/6SRcP+kknD/pZJ1/6WTe/+lk3v/o5SA/6OUhv+jlYz/o5WM/6CVkf+flZb/n5Wc/56VnP+claT/m5ak/5qVrP+ZlrX/mJa6/5eWwP+Wlsb/lJfO/5OXzv+Sl9P/kZfY/4+X4/+Ol+n/jZjv/4yY7/+LmPf/iZj3/4iY9/+GmPf/hZj3/4OZ9/+Cmff/gZn3/3+Z9/9+mff/fZn3/3uZ9/96mff/eZj3/3eY9/92mPT/dZj0/3OY8f9ymO//cZjv/3CY6f9umOn/bZjj/2yY4/9rmOH/apjh/2mY4f9omOH/Zpfe/2WY2P9kl9P/Y5fO/2KYy/9hl8v/YJfL/1+Xy/9el8b/XpbG/12Wxv9clrv/XJat/1yUn/9clJH/W5SE/1qVe/9alHP/WpNr/1uSa/9akWP/WZJd/1mTV/9Zk1f/WZFU/1mRT/9akE//Wo9K/1mPRP9Yjz7/WJA5/1iQOf9YkDH/WI8r/1iOJv9YjiH/WY0h/1mMG/9ZjBX/WIwQ/1iMDf9YjAr/V4wK/1eMCP+nigX/pooF/6aKBf+miwj/p4sK/6eLDf+ojA3/qIwQ/6iMFf+pjBX/qYwb/6mMIf+ojCH/p4wm/6aMK/+mjTH/po0x/6eNNv+ojjz/qY5C/6mOSv+ojk//p45U/6aPWv+lj1r/pZBf/6aQZf+nkGv/p5Fw/6WRdf+kkXX/pJJ7/6WSgP+lk4b/pJOM/6OTjP+ilJH/oZSW/6CUlv+elJz/npSk/5yUpP+blKz/mpWs/5mVtf+Ylbr/l5XA/5aVxv+Vls7/k5bT/5KW0/+Rltj/kJbj/46W6f+Nl+//jJfv/4uX9/+Jl/f/iJf3/4aX+f+Fl/n/g5f5/4KX+f+Bl/n/f5f5/36X+f99l/n/e5f5/3qY9/94l/f/d5f3/3aX9P91l/T/c5fx/3KX8f9xl+//cJfp/26X6f9tl+n/bJfj/2uX5P9ql+T/aZfk/2iX3v9nl97/ZZbY/2SX0/9jl87/YpbQ/2GW0P9gltD/X5bQ/16Wxv9clsb/XJa7/1yVsP9clJ//W5SR/1qUhP9alIT/WpNz/1uSc/9akmv/WZJr/1iTY/9YkmP/WZFd/1mQV/9aj1T/WY9U/1iPT/9YkEr/WJBK/1iQRP9Yjz7/WI85/1iOMf9YjSv/WYwr/1iMJv9YjCH/WI0b/1eNFf9XjRD/V40Q/1eNDf9XjQr/V40I/6qJBf+piQX/qIkF/6iJCP+nigr/p4oN/6eKEP+nixD/p4sV/6iLFf+oixv/qYwh/6mMJv+qjCv/qYwr/6iMMf+njDb/pow8/6aNQv+mjUL/p45K/6iOT/+pjlT/qI5a/6iOX/+mj2X/pY9r/6WPa/+mkHD/p5F1/6aRe/+lkXv/pJGG/6SRhv+kkoz/o5KM/6KTkf+gk5b/oJOc/5+TnP+ek6T/nJOs/5yUrP+ak7X/mZS6/5iUwP+XlMb/lpTG/5SVzv+TldP/kpXY/5GV3v+QleP/jpXp/42W7/+Mlu//ipb3/4mW9/+Ilvn/hpb5/4WX+f+Dl/n/gpf5/4GX+f9/l/n/fpf5/32X+f97l/n/epb3/3iW9/93lvf/dpb3/3WW9P9zlvT/cpbx/3GW7/9wlu//bpbp/22W6f9slun/apbn/2mW5/9oluH/aJbe/2aV2P9lldj/ZJXT/2OV0/9hltb/YZXQ/2CV0P9flcv/XZbG/1yVu/9clLD/XJSl/1qUkf9alJH/WpOE/1uShP9akXP/WZJz/1mSa/9Zkmv/WZFj/1mQY/9Zj13/WY9d/1iPWv9XkFT/V5BU/1ePT/9Yj0r/WI5E/1iNPv9ZjTn/WIwx/1iMMf9YjSv/WI0m/1eNIf9XjRv/V40V/1eNEP9XjBD/V4wK/1eLCP9Yiwj/qYkF/6mJBf+qiQj/qokI/6mJCP+piQ3/qIkS/6iJEv+nihj/p4oY/6eKHf+niyP/qIsp/6iMKf+pjC7/qYwz/6qMOf+pjD7/qIw+/6eMRP+njEr/po1P/6aNVP+njlr/qI5j/6iOY/+ojmj/p49t/6WOc/+lj3j/pZB+/6aQhP+mkYz/pZGM/6ORkf+jkZb/opKc/6GSnP+gkqH/n5Kn/56Srf+dkq3/m5K1/5uTtf+Zkr3/mJPF/5eTxf+Wk83/lZPW/5OU1v+SlNv/kZTh/5CU5/+OlOf/jZXx/4yV8f+Klff/iZX5/4iV+f+Glfn/hZX8/4OV/P+Clfz/gJb8/3+W/P9+lvz/fJb8/3uW/P96lfn/eJX5/3eV+f91lff/dZX3/3OV9P9ylfT/cJXx/2+V8f9ulez/bZXs/2yV7P9rlen/aZXj/2iU3v9nlN7/ZpXY/2WU2P9klNj/Y5XY/2KUzv9glM7/X5TO/1+Uw/9elLX/XZOq/1uUn/9alJT/W5OM/1uRhv9bkYD/WZF7/1mSdf9ZknD/WZBw/1qPa/9Zj2j/WY9o/1iQY/9XkGP/V5Bd/1ePV/9Yjlf/WI1S/1mMSv9YjET/WIw+/1eMPv9XjTH/V40x/1eNK/9XjSb/V40h/1eMG/9XixX/WIoQ/1iKDf9ZiQr/WYkI/1mJCP+niQX/qIkF/6iJCP+piQj/qYkN/6mJDf+qiRL/qokS/6qJGP+piR3/qIkd/6iJI/+niin/p4ou/6eLM/+nizP/qIs5/6mLPv+pjET/qYxK/6mMSv+ojE//p4xU/6eMWv+mjWP/po1o/6eObf+ojnP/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W46c/1qPnP9Zj5H/WI+M/1iPjP9Yjoz/WY2E/1mNfv9YjXj/V414/1aNc/9WjW3/Vo1t/1eMaP9XjGP/WIpa/1iKUv9YilL/V4pC/1aKQv9Wijz/Vos2/1aLMf9Wiyv/Vosm/1aLIf9Wihj/VooV/1aJEv9XiBD/V4gN/1iHCv9Yhwj/WYcI/6iGCP+phgj/qYYI/6mGCv+qhhD/qoYQ/6qGEv+rhhX/q4YY/6qGHf+qhiP/qYYp/6mGLv+ohjP/qIcz/6iHOf+oiEL/qIhH/6iITP+oiUz/qYhS/6qIV/+qiF3/qohj/6mJa/+piXD/qIl1/6eJe/+ninv/p4qD/6eLi/+ni4v/p4qU/6WKnP+ki6T/o4uk/6KLrf+hi7X/oIu9/5+Lvf+ejMb/nYzG/5yMzv+bjNb/mozW/5iM1v+Xjd7/lo3e/5WN5/+Tjef/ko3s/5GO8f+Qjvf/jo73/42O+f+Mjvn/i478/4mO/P+Hjvz/ho78/4SO//+Cjv//go7//4CO//9/jv//fY7//3yO//97jv//eo/8/3iO/P92j/z/dY78/3SO/P9yjvz/cY78/3CO+f9vjvf/bY73/2yO9P9rjvH/ao7v/2iO6f9njuP/Zo7e/2WO3v9kjtj/Y47T/2KNzv9hjsX/YI69/1+Otf9ejbX/XY2t/1uNp/9ajqH/WY6c/1mOlv9ZjZH/WYyM/1iMjP9XjYT/V42E/1aNfv9WjXj/V4xz/1iLbf9Yimj/WIpj/1eKWv9Xilr/VopS/1aKSv9Wi0L/Vos8/1aLNv9WijH/Voor/1aJJv9XiCH/V4gh/1eHGP9YhxX/WIcQ/1eHEP9Xhw3/V4cI/1eHCP9Xhwj/p4YI/6eGCP+nhgj/qIYK/6iGEP+phhD/qYYS/6mGGP+qhhj/qoYd/6qGI/+qhin/q4Yu/6uGM/+qhjn/qoY5/6qGQv+phkf/qIZM/6iHUv+oh1L/qIdX/6iIXf+oiGP/qIhr/6mJcP+piXX/qYl7/6mJe/+piYP/qImL/6eJlP+mipT/pYqc/6SKpP+kiq3/o4qt/6GKtf+gi73/n4vG/56Lzv+di87/nIvW/5uL1v+ai97/mIve/5eM5/+WjOf/lYzn/5OM7P+SjPH/kY3x/5CN9/+Ojfn/jY35/4yN/P+Ljfz/iI38/4eN/P+Gjf//hY3//4ON//+Cjf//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qIMI/6iDCP+ohAz/qYMQ/6mDEP+pgxX/qYMY/6mDGP+qgx3/qoMj/6qDKf+qgzH/q4Mx/6uDNv+rgzz/q4NC/6uDR/+rg0z/q4NS/6uDWv+rg1//qoNf/6qDZf+pg2v/qYRw/6mEdf+phHv/qIWE/6iFif+nhY7/p4WU/6aFnP+lhaT/pIWs/6SFtf+jhbX/oYW9/6CFxf+fhs7/nobW/52G2/+chuH/m4bn/5qG7P+ZhvH/l4fx/5aH9/+Vh/n/lIf5/5OH/P+Sh/z/kYj8/4+H/P+NiP//i4j//4mI//+IiP//h4f//4aH//+Eh///g4f//4KH//+Ah///f4f//32H//98h///e4f//3qH//94h///d4j//3WI//90iP//coj//3GI/P9viPz/boj8/2yI/P9riPn/aoj5/2mI9/9oiPT/Z4jx/2aI7/9liOf/Y4jn/2KI4f9iiNv/YIjW/1+Izf9eiMX/XYi9/1yItf9biK//Woiq/1mIpf9Zh5z/WIeW/1eHkf9Xh4z/VoeE/1aHfv9Vh3j/VYdz/1WHa/9Vh2X/VYdf/1aGWv9WhlL/VoZS/1aFSv9XhUL/V4VC/1eFPP9XhTb/V4Ux/1eFKf9WhSP/VoUj/1aFHf9WhBj/VoQV/1WEEP9VhBD/VYUN/1WFCP9VhQj/VYQI/6mCCP+pggj/qIII/6iCDP+oghD/qIIQ/6iCFf+oghj/qIMY/6iDHf+pgyP/qYMp/6mDMf+pgzH/qYM2/6mDPP+pg0L/qYNH/6mDTP+pg1L/qoNa/6qDX/+qg1//qoNl/6qDa/+qg3D/qoN1/6qDe/+qg4T/qoOJ/6mDjv+ng5T/p4Sc/6WEpP+khKz/o4S1/6KEvf+hhMX/oITF/5+Ezv+ehdb/nYXb/5yF4f+bhef/moXs/5iF8f+Yhff/loX3/5WG+f+Uhvz/k4b8/5KG/P+Qhvz/j4b8/42G//+Lhv//iob//4iG//+Hhv//hob//4SG//+Dhv//gob//4CG//9/hv//fYb//3yG//97hv//eob//3iG//93hv//dYb//3SG//9yhv//cYb8/2+G/P9uhvz/bIb8/2uG+f9qhvn/aYb3/2iG9P9nhvH/Zobv/2WH5/9jh+f/Yofh/2KH2/9ghtb/X4bN/16Gxf9dhr3/XIa1/1uGr/9ahqr/WYal/1iHnP9Wh5b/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dXn//3R5//9yefz/cXn8/295/P9uevf/bHn3/2t69P9qevH/aXrv/2d66f9meun/ZXrj/2R73v9je97/YnvY/2F70/9ge87/X3vC/157vf9de73/XHuv/1t8qv9afKX/WXyl/1d8nP9WfZT/Vn2M/1V9jP9VfYP/VX17/1V9e/9VfXP/VX1t/1V9aP9VfWj/Vn1j/1Z9Wv9WfVT/Vn1P/1Z9Sv9WfUL/Vn1C/1Z9PP9XfTb/V30x/1d9K/9XfSb/V30h/1d9G/9XfRX/Vn0V/1d9EP9XfQ3/Vn4K/1Z+CP9Wfgj/qnsI/6l7CP+pewj/qXsN/6p7EP+qexD/qXsU/6l7GP+pex3/qXsj/6l7Kf+oeyn/qHsx/6h7Nv+oejz/qHpC/6h6Qv+oeUf/qHlM/6l5Uv+peFr/qnhf/6p4Zf+qeGv/qnhr/6l4cP+peHX/qXh7/6h4hP+oeIn/p3iO/6Z4lP+ld5z/pXeh/6R3p/+jd63/one1/6F3uv+gd8D/n3fG/553zv+cd9b/m3fe/5t33v+Zd+f/mHfs/5d38f+Wd/f/lXf3/5R3+f+Td/z/kXf8/5B3/P+Od/z/jXf//4x4//+KeP//iHf//4d4//+GeP//hXj//4N4//+CeP//gHj//394//99eP//fHj//3t4//95eP//d3j//3Z4//91eP//dHj//3J3/P9xd/z/b3f8/2549/9sePf/a3j0/2p48f9peO//Z3jp/2Z56f9leeP/ZHne/2N52P9iedP/YXnT/2B5zv9fesj/XXrC/116vf9berX/Wnqv/1p6qv9ZeqX/WHqc/1d6lP9Xeoz/V3qM/1d7g/9We3v/Vnt7/1V7c/9VfG3/VHxo/1R8aP9UfGP/VH1a/1R9VP9UfU//VH1K/1V9Qv9VfUL/VX08/1V9Nv9VfTH/VX0r/1V9Jv9VfSH/Vnwb/1Z8Ff9WfBX/VnwQ/1Z8Df9XfAr/V3wI/1d8CP+oewj/qHsI/6h7CP+oew3/qHsQ/6h7EP+oehT/qHoY/6h6Hf+oeiP/qHkp/6h5Kf+peTH/qXg2/6p4PP+qeEL/qnhC/6p4R/+qeEz/qnhS/6p4Wv+peF//qXhl/6h4Zf+oeGv/qHhw/6h4df+od3v/qHaE/6h2if+odo7/p3aU/6Z2nP+ldqH/pHan/6N2rf+idrX/oHa6/592wP+fdsb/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b3D3/25w9P9tcPT/a3Dx/2pw7/9pcen/aHHp/2dx6f9mceP/ZHLe/2Ny1v9ics7/YXLG/2Byvf9fcrL/XnKt/11zrf9bc6T/W3Oc/1pznP9Zc5z/WHSU/1d0lP9XdIz/V3SM/1d1if9YdYT/WHWE/1h1hP9Xdnv/VnZz/1Z2c/9Vd2v/VXdj/1V3Y/9Vd1r/VXdS/1Z3Sv9Wd0H/V3c5/1d3Mf9Xdyv/V3cm/1d4If9XeCH/VnkY/1V5Ff9VeRD/VXkQ/1V6Df9Vegj/VXoI/1V6CP+odgX/qXYF/6l2CP+qdQj/qnUN/6l1Df+pdRL/qXUS/6l1GP+odR3/qHUj/6h2I/+ndin/p3Uu/6d0M/+ndDn/qHNC/6hyQv+pckf/qXJM/6lyWv+oclr/p3Ji/6Zzav+mcnP/p3F7/6dwg/+ocIz/p3CU/6ZwnP+lcJz/pXCl/6Vvtf+kbrX/o2/A/6Jvy/+hb9b/oG/b/59v4f+eb+f/nW/p/5tv6f+bb+//mm/v/5hv6f+Xb+n/lm/p/5Vu6f+Ubun/km7p/5Fu6f+Qbun/j27v/45u7/+NbvT/i270/4pu9/+Ibvf/h273/4Zu9/+Fbff/g233/4Ft9/+Abff/f275/35u+f98bvn/em75/3lu/P93bvz/dm78/3Vu/P90bvf/cm73/3Fv9/9vb/T/bm/x/21v8f9rb/H/am/s/2lw6f9ocOn/Z3Dj/2Zw4/9lcN7/Y3He/2Jx0/9hcc7/YHHD/19xuP9eca3/XXGt/1xypP9acpz/WXKc/1lylP9Zcoz/WXKM/1hzhv9XdID/VnR7/1Z0e/9WdHX/VnR1/1d0a/9YdGv/WHVr/1h1Zf9XdVr/VnZa/1Z2Uv9Vd1L/VXdC/1V3Qv9Vdzz/VXc2/1Z3Mf9Wdyv/V3cm/1d3If9Xdxj/WHcV/1d3Ev9XeBD/V3gK/1Z4CP9WeQj/VnkI/6l2Bf+pdgX/qXYI/6h2CP+pdg3/qHYN/6h2Ev+odhL/p3YY/6d1Hf+ndR3/p3Qj/6hzKf+ocy7/qXIz/6lyOf+pckL/qHJC/6hyR/+nc0z/pnNa/6ZyWv+mcWL/p3Bq/6hvc/+ob3v/p2+D/6ZwjP+lcJT/pW+c/6ZunP+mbqX/pW21/6RuwP+jbsD/om3L/6Ft1v+gbeH/n27h/55t5/+dben/m23p/5pt6f+Zben/mW3p/5dt4/+WbeP/lW3j/5Rt4/+SbeP/kW3j/5Bt6f+Pbe//jWzv/4xs8f+LbPT/imz0/4hs9P+HbPT/hmz3/4Vs9/+DbPf/gWz3/4Bs9/9/bPn/fWz5/3xs+f96bPn/eWz8/3ds+f92bPn/dW35/3Rt9/9ybff/cW33/29t9P9ubfH/bW3x/2tu8f9qbuz/aW7p/2hu6f9nbuP/Zm/j/2Vv3v9jb97/Ym/Y/2Fv0/9gb87/X3DD/15wuP9dcK3/XHCk/1twnP9acJT/WXGU/1hxjP9YcYb/WHGG/1hygP9Zcnv/WHN1/1dzcP9WdHD/VnRr/1Z0Zf9WdF//VnRf/1d0Wv9YdFL/WHVS/1h1Sv9XdUL/VnZC/1V2PP9Vdzb/Vncx/1Z3K/9Wdyb/Vnch/1Z3GP9WdxX/V3cS/1d3EP9Ydwr/WHcI/1h3CP9Ydwj/qHYF/6h2Bf+odgj/p3YI/6d2Df+ndQ3/p3US/6d0Ev+ndBj/qHMY/6hzHf+pcyP/qXMp/6lyLv+ocjP/qHM5/6dzQv+nc0L/p3JM/6dxUv+ncFr/qHBi/6hwav+ocHP/p3B7/6Vwe/+lb4P/pW+M/6ZulP+mbZT/pW2c/6Rupf+kbbX/pGzA/6Nsy/+ibdb/oW3b/59s4f+fbOH/nmzn/51s6f+bbOn/mmzp/5ls4/+YbOP/l2zj/5Zs3v+VbN7/lGze/5Jr4/+Ra+P/kGvp/49r7/+Na+//jGvv/4tr7/+Ka/H/iGvx/4dr8f+Ga/T/hWv0/4Nr9P+Ca/T/gGv0/39r9P99a/T/fGv5/3pr+f95a/n/d2v5/3Zr9/91a/f/dGz3/3Js9/9xbPT/b2z0/25s8f9tbfH/a23s/2pt7P9pben/aG3p/2du4/9mbt7/ZW7e/2Nu3v9ibtj/YW7Y/2Bvzv9fb87/Xm7D/11vrf9cb6T/Wm+c/1pvnP9ab5T/WnCM/1lxhv9XcYD/V3F7/1dxdf9YcXD/WHJw/1lya/9Yc2X/V3Nf/1ZzWv9WdFr/VXRS/1Z0Uv9WdEr/V3RK/1h0Qv9YdDz/WHU2/1h1Mf9XdSv/VnYm/1Z2If9WdyH/VncY/1Z3Ff9WdxL/VncQ/1Z3Cv9Xdwj/V3cI/1h3CP+mdgX/pnYF/6Z2CP+ndQj/p3QI/6hzDf+ocw3/qHMS/6lzGP+pcxj/qXMd/6hzI/+ocyn/p3Mu/6ZzM/+mcjn/p3FC/6dxR/+ncEz/qHBS/6hwWv+ncGL/pnBq/6Zwav+lb3P/pm57/6Zte/+mbYP/pW2M/6RulP+kbZz/pGyl/6Rrtf+ka8D/omzL/6Jr1v+ha9v/oGvh/55s4f+da+H/nWvj/5tr4/+aa+P/mWve/5hr3v+Xa97/lmve/5Vr3v+Tat7/kmre/5Fq4/+Qaun/j2rv/41q7/+Mau//i2rv/4pq7/+Iau//h2rv/4Zq7/+Eau//gmrx/4Fq8f+AavT/f2r0/31q9P98avT/emr0/3lq9/93avf/dmr3/3Vq9/90a/T/cmv0/3Fr9P9va/H/bmvx/21r7P9sa+z/amzs/2ps6f9obOn/Z2zj/2Zs3v9lbd7/Y23Y/2Jt2P9hbdP/YW7O/19uzv9ebsP/XW64/11urf9bbqT/Wm+c/1lvlP9Zb4z/WW+G/1pwgP9ZcHv/WHF1/1dxcP9XcWv/V3Fr/1hyX/9Ycl//WXJa/1hyWv9YdFL/V3RK/1Z0Sv9WdEL/VnQ8/1Z0Nv9XdDb/V3Qx/1h0K/9YdCb/WHUh/1h1If9Xdhj/VnYV/1Z2EP9WdhD/VncK/1Z3CP9Wdwj/VncI/6d0Bf+ndAX/qHMF/6hzCP+pcgr/qXIN/6lyDf+ochD/qHMV/6dzG/+ncxv/pnMh/6ZzKf+mci7/p3Ez/6dwOf+obz7/qG9E/6dvSv+ncEr/pnBX/6VwXf+mb2P/pm5j/6dta/+nbXb/pm12/6Rugf+kbZT/pGyU/6Vrof+ka6//o2y9/6Nrxf+ias3/omrW/6Fq3v+fa97/nmre/55q3v+cat7/m2re/5pq3v+Zat7/mGrY/5Zq2P+Vatj/lGnY/5Nq2/+SaeH/kWnn/49p5/+Oae//jWnp/4xp6f+Kaen/imnp/4hp6f+Haen/hWnp/4Rp6f+Cae//gWnv/4Bp7/9/ae//fWnv/3xp7/96ae//eWnx/3dp8f92afH/dWrx/3Rq7/9yau//cWrv/3Bq7/9uau//bWrp/2xr6f9ra+n/aWrn/2hr5/9na+H/Zmvh/2Vs3v9jbNj/Y2zT/2Js0/9gbM7/X2zO/19tyP9dbcL/XGy9/1ttsv9bbZz/W26c/1lukf9Yb4b/WG97/1lve/9Zb3P/WXBt/1hwaP9YcWP/V3Fa/1dyWv9XclT/WHJP/1hySv9Zckr/WHJE/1dzPv9WdDn/VnQz/1Z0Lv9WdCn/VnQp/1d0I/9XdB3/WHQY/1h0GP9YdBL/WHUS/1h1Df9Xdgj/VnYI/1Z2CP9WdwX/qXMF/6lzBf+ocwX/qHMI/6hyCv+ocgr/p3IN/6dzEP+mcxX/pnIV/6ZyG/+ncSH/p3Ap/6hwLv+ocDP/qHA5/6dvPv+mcET/pnBK/6ZvSv+mblL/pm1X/6dtXf+mbWP/pm1r/6Rua/+kbXb/pGyB/6VrlP+la5T/pGuh/6Nrr/+jasX/o2nN/6Jp1v+hatb/oGne/59o3v+ead7/nWne/5xo2P+baNj/mmjY/5lo2P+YaNj/lmjT/5Vo0/+UaNP/k2jb/5Jo4f+RaOf/j2jn/45o6f+NaOn/jGjj/4po4/+JZ+P/iGfp/4dn6f+FZ+n/hGfp/4Jn6f+BZ+n/gGfp/39n7P98Z+z/fGjs/3po7/95aPH/d2jx/3Zo8f91aPH/dGjv/3Jo7/9xaO//cGns/29p6f9taen/bGnp/2tp4/9qaeH/aGrh/2dq4f9mauH/ZWre/2Rq2P9iatP/YmrO/2Frzv9fa8j/XmvI/11rwv9dbL3/W2yy/1psp/9abJz/W22R/1puhv9Zbnv/WG97/1hvc/9Yb23/WW9o/1lvY/9ZcFr/WHFa/1dxVP9XcU//V3JK/1dyRP9Ycj7/WHI5/1lyM/9YczP/V3Mu/1Z0Kf9WdCP/VnQd/1Z0Hf9WdBj/V3MS/1dzEv9YdA3/WHQN/1l0CP9ZdQj/WHUF/1h1Bf+ocwX/qHMF/6dzBf+ncwj/pnMI/6ZzCv+mcw3/pnIQ/6ZxFf+ncBX/qHAb/6hwIf+ocCn/p3Ap/6dwM/+mcDP/pnA5/6ZvPv+mbkT/pm1K/6dtUv+mbVL/pm1X/6RtXf+kbWv/pGxr/6Vrdv+laoH/pGuU/6Nrof+jaq//o2m9/6Npxf+iac3/oWnW/6Fn1v+hZ9b/n2jW/55o1v+dZ9b/nGfT/5to0/+aZ9P/mWfT/5dn0/+WZ9P/lWfT/5Rn0/+TZ9v/kWfh/5Fn5/+PZ+f/jmfp/4xn4/+LZ97/imfe/4lm4/+HZuP/hmbj/4Vm4/+EZuP/gmbp/4Fm6f+AZun/f2bp/3xm6f98Zun/embp/3ln7P93Z+z/dmfs/3Vn7P90Z+z/cmfs/3Fn6f9wZ+n/b2jp/21o6f9saOP/a2jj/2po4f9oaeH/Z2nb/2Zp2/9lad7/ZGnY/2Np0/9ias7/YGrI/2BqyP9easL/XWq9/1xqvf9ca73/XGuy/1psp/9abJz/WmyR/1pthv9abnv/WW5z/1hvbf9Yb2j/WG9j/1lvWv9ab1T/WXBP/1hwSv9XcUr/V3FE/1dxPv9Xcjn/V3Ez/1hxLv9Zcin/WXIp/1lzI/9Xcx3/VnMY/1Z0GP9WcxL/VnMS/1ZzDf9Xcw3/V3QI/1h0CP9YdAX/WXQF/6Z0Av+mdAX/pnMF/6ZzBf+mcgj/pnEK/6dwDf+ncBD/qHAV/6hwFf+ncBv/p3Ah/6ZwKf+mcCn/pnAu/6ZvM/+mbjn/pm0+/6dtPv+mbUT/pm1S/6RtUv+kbVf/pGxd/6Vra/+lanb/pGqB/6RrjP+ja5T/o2mh/6Nor/+jaL3/oWnF/6Fozf+hZs3/oWbN/59nzv+fZs7/nmbO/51mzv+bZ9P/m2bT/5pm0/+ZZtP/mGbO/5Zmzv+VZs7/lGbT/5Jm2/+RZuH/kGbn/49m5/+OZuP/jGbe/4tm3v+KZt7/iWXe/4dl3v+GZd7/hWXe/4Rl3v+CZeP/gWXj/4Bl4/9/Zuf/fWbn/3tm5/96Zuf/eWbn/3dm5/92Zuf/dWbn/3Rm5/9yZuf/cWbn/3Bm5/9vZ+P/bWfj/2xn3v9rZ97/amjb/2ho2/9naNb/ZmjW/2Vo2P9kaNP/YmjT/2Jozv9hacj/X2nC/15pvf9eab3/XGq9/1tqsv9carL/XGun/1tsnP9abJH/WWyG/1pse/9bbXP/Wm1t/1luaP9Yb2P/WG9a/1hvVP9Yb0//WW9K/1pwRP9ZcD7/WHE5/1dxOf9XcTP/V3Eu/1dxKf9YcSn/WHId/1lyHf9Zchj/WXIY/1dzEv9Wcw3/VnMN/1ZzCP9XdAj/V3QF/1d0Bf9XdAX/pXMC/6VyBf+mcQX/p3AF/6hwCP+ocAr/qHAN/6dwEP+ncBX/p3AV/6ZxG/+lcCH/pXAh/6ZuJv+mbSv/p20x/6dtNv+mbTb/pm08/6RuQv+kbUr/pGxK/6VrVf+mamD/pWpz/6Rrc/+ja4D/o2qO/6Ropf+kaK3/omm1/6Jpvf+iaMX/ombO/6Fmzv+gZ87/oGbI/59lyP+eZs7/nWbO/5xlzv+aZs7/mWbO/5hlzv+XZcv/lWXL/5Vl0P+TZdb/k2Xb/5Fl5/+QZef/j2Xh/45k3v+MZNj/i2TY/4pk2P+JZN7/h2Te/4Zk2P+FZN7/hGTe/4Jk3v+BZN7/gGTe/39k3v99ZN7/fGTe/3pk3v95Zd7/d2Xe/3Zl3v91Zd7/dGXe/3Jl3v9xZd7/cGbe/29l3v9tZt7/bGbe/2tm2P9qZtb/aGfW/2dm1v9mZ9b/ZWbO/2Rnzv9jaM7/YWfO/2Fnxv9gaMb/Xmi9/15otf9daa3/XWqt/1tqrf9baqf/XGqc/1xrlP9bbIz/WmyE/1lsc/9abGv/Wm1j/1puY/9ablr/WG9S/1hvSv9Yb0r/WG9C/1lvPP9Zbzb/WXAx/1hwMf9XcSv/V3Em/1dyIf9XciH/V3Ib/1hyFf9ZchX/WXIQ/1lyDf9Zcwr/WHMI/1dzCP9XdAX/V3QF/1d0Bf+ncAL/p3AC/6hwBf+ocAX/p3AI/6dwCP+mcQ3/pnEQ/6VxEP+lcBX/pW8V/6ZuG/+mbSH/p20m/6dtJv+mbSv/pW0x/6RuNv+kbTz/pGxC/6VrSv+malX/pWpV/6RrYP+ja3P/o2qA/6Rpjv+kaJz/o2il/6Jptf+iaL3/oma9/6Jmxf+gZsX/oGbF/6Blxf+gZML/nmXC/51kyP+dZMj/nGTI/5pkzv+ZY8j/mGTI/5djy/+WY8v/lGTQ/5Rj1v+SZOH/kWPh/5Bj4f+PY9v/jmPY/4xj0/+LY9P/imPY/4hj2P+HY9j/hmPT/4Vj2P+DY9j/gmPb/4Fj3v+AY97/f2Pe/31j3v98Y9j/emPY/3lj2P93Y9j/dmTY/3Vk2P90ZN7/cmTY/3Fk2P9wZN7/b2Te/21k3v9sZN7/a2XY/2pl1v9oZc3/Z2XN/2Zlzf9lZs7/Y2bF/2Nmxf9iZsX/YGbG/2Bmvf9fZ73/Xme1/11nrf9daK3/XWmn/1xqof9bapz/W2qU/1xqjP9cbIT/Wmx7/1lsc/9ZbGv/WWxj/1ptWv9bbVL/Wm5K/1hvSv9Yb0L/WG88/1hvNv9ZbzH/Wm8r/1pwK/9ZcCb/WHEh/1dxG/9XcRv/V3EV/1dyEP9YcRD/WHIN/1lyCv9acgj/WnII/1lzBf9YcwX/V3MC/6hwAv+ncAL/p3AF/6ZwBf+mcQj/pXEI/6VxCv+lcA3/pW8Q/6ZuFf+nbRX/p20b/6ZtIf+mbSH/pW0m/6RtK/+kbTH/pGw2/6VrPP+ma0L/pWtK/6RrVf+ja2D/o2tr/6Npc/+kaID/pGiO/6JpnP+iaa3/ome1/6Jmtf+iZr3/oGa9/6Bmvf+gZL3/oGS9/55kvf+eY8L/nWPC/5xjyP+bY8j/mmPI/5ljyP+YY8L/l2PG/5Vjy/+UYtD/k2PW/5Ji4f+RYuH/kGLb/49i1v+NYtP/jGLT/4ti0/+KYtj/iWLY/4di0/+GYtP/hWLT/4Ni1v+CYtj/gWLY/4Bi2P9/Ytj/fWLY/3xi0/96YtP/eWLT/3di0/92YtP/dWLT/3Rj0/9yY9P/cWPT/3Bj0/9vZNj/bWPY/2xk2P9rZNP/amTN/2hkzf9oZMX/ZmTF/2Zkxf9kZb3/Y2W9/2Jlvf9hZb3/X2W9/19mtf9fZ7X/Xmet/11np/9dZ6H/XWmc/1xplP9bapT/WmqM/1tqhP9ca3v/XGtz/1psa/9ZbGP/WWxa/1lsUv9abUr/W21K/1puQv9Ybzz/WG82/1hvMf9Ybyv/WW8m/1lvIf9abyH/WnAb/1hwFf9XcRX/V3EQ/1dxDf9XcQ3/WHII/1hyCP9ZcgX/WnIF/1pyAv9acgL/pnAC/6ZwAv+lcQX/pXEF/6VxCP+lcAj/pW8K/6ZuDf+nbhD/p20Q/6ZuFf+mbhv/pW4h/6RtIf+kbSb/pG0r/6VrMf+mazb/pWs8/6RrQv+ja0r/o2tV/6NpYP+kaWv/pGhz/6NogP+iaY7/omic/6Jmrf+iZq3/oWa1/6Bmtf+gZbX/oGS1/59ktf+eZbX/nmO9/55ivf+dY8L/nGLC/5xhwv+aYsL/mWLC/5hhwv+XYsb/lWHL/5Rh1v+TYdb/kmHb/5Fi1v+QYdb/j2HW/41hzv+MYc7/i2HT/4ph0/+JYdP/h2HO/4Zhzv+FYc7/g2HW/4Jh1v+BYdb/gGHW/39h0/99YdP/fGHT/3phzv95Ys7/d2LO/3Zizv91Ys7/dGLO/3Jizv9xYs7/cGLO/29izv9tYtP/bGLT/2tj0/9qY83/aGPF/2djvf9nZL3/ZWS9/2Rktf9jZLX/YWS1/2Fltf9gZbX/X2Wt/15lrf9fZ6f/Xmen/11nnP9cZ5z/XWiU/11pjP9caoT/WmqE/1pqe/9banP/XGtr/1trY/9abFr/WWxS/1lsSv9abEr/Wm08/1ttNv9abjH/WW4x/1hvK/9Ybyb/WG8h/1lvIf9Zbxv/Wm8V/1pwFf9ZcBD/WHEN/1dxCv9XcQj/V3EI/1hyBf9YcgX/WXIC/1lyAv+kcQL/pHEC/6RwBf+lbwX/pm4I/6ZuCP+nbgr/pm4N/6ZtEP+mbRL/pW4V/6RuGP+kbh3/pGwj/6VrI/+mayn/pWox/6VqOf+kazn/o2tB/6NqUv+kaF3/pGho/6Roc/+iaYT/ommM/6JnlP+iZpz/omWl/6Fnpf+gZ6X/oGWl/6Fkp/+fZK3/nmWt/55jrf+fYrf/nWO9/5xivf+cYL3/m2HA/5lhwP+ZYMD/mGHA/5Zhxf+VYM3/lGHW/5Ng1v+SYc7/kGDO/5Bgzv+OYMX/jmDL/4tgy/+LYND/iWDW/4hgzv+GYMj/hmDI/4RgyP+DYND/gmDQ/4Fg0P9/YND/fmDO/3xgzv97YM7/emDO/3lgxv93YMb/dmHG/3Vhxv90YM7/cmHO/3Fhxf9wYcX/b2HI/21iyP9sYc7/a2LO/2phxv9pYsb/Z2K9/2Zitf9mYq3/ZGKt/2Njrf9iZK3/YGOl/2Fkpf9hZaX/X2Wl/15lnP9fZpz/X2ec/11nlP9cZ4z/XGeM/11pg/9canv/W2lz/1ppc/9aaWr/XGpi/1xrWv9bbFL/WWxK/1lsQv9ZbDn/Wmw5/1ttM/9bbS7/Wm4p/1luI/9Ybx3/WG8d/1hvGP9ZbxX/WW8S/1pvEP9acA3/WnAK/1hxCP9YcQj/WHEF/1hxBf9YcQL/WHIC/6RwAv+lbwL/pm4C/6duBf+nbgj/pm4I/6ZuCP+lbg3/pW4Q/6RuEP+kbRX/pGwY/6VrHf+mayP/pWsj/6VrKf+kazH/o2w5/6NqQf+jaUr/pGhS/6RoXf+jaGj/omlz/6JohP+iZ4z/o2aU/6JmnP+gZ5z/oGac/6BknP+gY5z/n2Sh/55kp/+eYq3/nmKt/51jsv+cYrf/nWC9/5thvf+aYLr/mV+6/5hguv+XYMD/l1/F/5Vgzf+UX9b/k1/N/5Jfzv+QX8X/j1/F/45fxf+NX8b/i1/L/4tf0P+JX9D/iF/I/4ZfyP+FX8L/hF/I/4Nfy/+CX9D/gV/Q/39fy/9+X8j/fF/I/3tfyP96X8j/eV/G/3dfwP92X8D/dV/A/3Rgxf9yYMX/cWDF/3Bgxf9vYML/bmDC/2xgyP9sYMj/amHG/2hhvf9oYbX/ZmG1/2Zhrf9kYqT/Y2Gk/2NipP9iY6X/YGOc/2BjnP9hZZz/X2Wc/15llP9eZZT/X2eU/15njP9cZ4P/XGd7/11oe/9daXP/XGlq/1ppav9aaWL/W2pa/1xqUv9ca0r/WmxC/1lsOf9ZbDP/WWwu/1psKf9bbSn/W20j/1puHf9Zbh3/WG8Y/1hvFf9ZbxD/WW8Q/1lvDf9abwr/W3AI/1twCP9ZcAX/WHEF/1hxAv9YcQL/pm4C/6duAv+mbgL/pm4F/6ZuCP+lbgj/pG4I/6RuCv+kbRD/pGwQ/6VrFf+laxj/pWsd/6VrHf+kayP/o2sp/6NrMf+jaTn/o2hB/6NoSv+jaFL/omhd/6JpaP+iZ3P/omaE/6NmjP+hZpT/oGaU/6BllP+gZJT/oGOU/59knP+eZKH/nmKh/55ip/+dYq3/nGKy/51gt/+bYLf/mmG3/5tftf+ZX7X/mF+6/5dewP+WXs3/lV7N/5Rezf+TX8X/kl7F/5Bevf+PXr3/jl69/4xexv+LXsv/il7Q/4le0P+HXsj/hl7C/4Vdwv+EXsL/g13L/4Fey/+BXcv/f17G/35ewv98XsL/e17C/3pewv95XsD/d166/3Zeuv91Xrr/dF+9/3Jfvf9xX73/cF+9/29fvf9tX73/bGC9/2tfwv9rYL3/aGC9/2hgtf9mYK3/ZWCk/2VhpP9jYZz/YmGc/2NilP9iY5T/YGOU/2BjlP9hZJT/X2WM/15ljP9eZYz/X2aD/15ng/9cZ3v/XGdz/1xoav9daGr/XGli/1tpWv9aalr/WmpS/1tqSv9ca0L/XGs5/1psM/9ZbC7/WWwp/1psKf9abCP/W20d/1ttGP9abhX/WW4S/1hvEP9YbxD/WG8N/1lvCP9abwj/W28I/1tvBf9bcAX/WnAC/1lxAv+mbgD/pm4C/6VuAv+lbgX/pG4I/6RvCP+kbgj/pG0K/6VrEP+laxD/pWsS/6VrGP+kax3/o2sd/6NrI/+jain/o2gx/6NoOf+jaEH/o2lK/6JpUv+iaF3/omdz/6Jmc/+iZoT/oWaE/6BmhP+gZYz/oGOM/6BjjP+fZJT/nmSU/55inP+eYqH/nWKh/5xip/+dYK3/nGCy/5phsv+aX7L/ml61/5hftf+YXrr/l17G/5Zezf+VXcX/lF7F/5Ndvf+SXbX/kF21/49dtf+OXb3/jV3G/4tdy/+KXdD/iV3L/4hdwv+GXb3/hV29/4Rdwv+DXcb/gV3G/4Fdxv9/Xcb/fV29/3xdvf97Xb3/el29/3lduv93XbX/dl61/3Vdtf90XrX/cl61/3Fetf9wXrX/b169/21evf9tXr3/a1+9/2tfvf9pX7X/Z1+1/2dfrf9mYKT/ZGCc/2RhlP9jYZT/YmGM/2NijP9iY4z/YGOM/2BjhP9hZIT/YGWE/15lhP9eZXv/X2Z7/19nc/9dZ3P/XGdq/1xnYv9daFr/XWla/1xqUv9aakr/WmpK/1tqQv9cajn/XGsz/1trLv9abCn/WWwj/1lsHf9abB3/Wm0Y/1ttFf9cbRL/Wm4Q/1luEP9Ybwr/WG8I/1hvCP9Zbwj/Wm8F/1pvBf9bbwL/W3AC/6VuAP+kbwL/o28C/6NvBf+jbgX/pGwI/6VrCP+mawj/pWsN/6VrEv+kaxL/o2sY/6NsGP+jah3/o2kj/6RoKf+kaDH/o2g8/6JpR/+iaUf/omha/6JmYv+jZmr/omZz/6Fne/+gZnv/oGR7/6Fje/+gY4P/nmWL/55ki/+eYpT/n2GU/51jnP+cYpz/nWCl/5xgrf+aYa3/ml+t/5perf+ZX63/mF61/5ddvf+WXcb/llzG/5Vcxv+TXbj/k1y4/5FdrP+QXKz/j1ys/45ctf+NW8D/i1zG/4pbxv+JXMb/iFu9/4Zct/+FW73/hFy9/4NcwP+BXMb/gFzA/39cwP9+XL3/fFy9/3tcvf96XLf/eVy1/3dcr/92XK//dVyv/3Rdtf9yXbX/cV21/3Bdtf9vXbX/bV21/21dtf9rXrX/aV21/2letf9nXqz/Z16k/2ZfnP9lX5T/ZF+U/2VhjP9jYYT/YmGE/2JihP9iY4T/YGN7/2Bje/9hZHv/YGVz/15lc/9dZXP/XmZz/19nav9eZ2P/XGdj/1xnWv9daFL/XmhK/11pSv9bakT/W2o+/1tqOf9bajP/XGou/1xrKf9bbCH/Wmwh/1lsG/9ZbBX/WmwQ/1ptEP9bbRD/W20N/1tuCP9Zbgj/WW8F/1lvBf9ZbwX/WW8C/1pvAv9abwL/pG8A/6NvAv+jbQL/pGwF/6VrBf+lawj/pWsI/6RrCP+kaw3/o2wN/6NrEv+jaxj/o2kY/6RoHf+kaCP/pGkp/6NoMf+iaTz/omhH/6JnUv+jZlr/omZi/6Fmav+gZmr/oGZz/6Bkc/+hY3P/oGR7/55lg/+eY4P/nmGL/55hi/+dY5T/nGKU/51gnP+cYKX/mmGn/5pfrf+aXq3/mV+t/5herf+YXbX/l129/5Zdxv+WW7j/lFy4/5Nbqv+SW6r/kVuk/5BapP+PW6z/jlq1/41bwP+LW8b/ilvG/4hbwP+IWrf/hlu3/4Vat/+EW73/g1rA/4FbwP+AW7r/f1u6/35bt/98W7f/e1u3/3pbsv95W6//d1uv/3Zbqv91W6r/dFus/3JcrP9xW6z/cFys/29crP9uXKz/bFys/2xcrP9qXKz/aVys/2lerP9nXaT/Zl6c/2ZflP9kX4z/ZF+E/2VhhP9iYXv/YmF7/2Jie/9iY3P/YGNz/19jc/9gZGv/YGVq/15lav9dZWr/XmZi/19mY/9eZ1r/XGdS/1xnUv9cZ0r/XWhE/11pPv9caj7/W2o5/1tqM/9bai7/W2op/11qIf9cayH/W2wb/1lsFf9abBD/WmwQ/1psDf9bbQr/XG0I/1xtCP9bbgX/Wm4F/1lvBf9ZbwL/WW8C/1lvAv+kbQD/pGwC/6VrAv+lawX/pGsF/6RrBf+kawj/o2wI/6NsDf+jaw3/o2oS/6NpGP+kaBj/pGkd/6NpI/+iaSn/omkx/6JoPP+iZkf/omZS/6JmWv+hZmL/oGZi/6BlYv+hZGv/oWNr/6Bkc/+fZHP/nmN7/55hg/+eYYP/nWKD/5xijP+dYJT/nF+c/5thnP+aX6H/ml6n/5lep/+YX6f/mF2t/5ddtf+WXb3/llu9/5RcuP+UXKr/k1qc/5JbnP+QWpz/kFqk/49apP+OWaz/jFq6/4pZxv+KWsD/iFq6/4hasv+GWrL/hVq3/4Rat/+DWbr/gVq6/4BZuv9/WrX/flqy/3xasv97WrL/elqy/3lar/93Wqr/dlql/3Vbpf90WqT/cluk/3FapP9xW6T/bluk/25bpP9tW6T/a1uk/2tcpP9pXKT/aV2k/2henP9mXZT/Zl6M/2ZfhP9kX4T/ZGB7/2Rhc/9iYXP/YmFz/2Nia/9iY2v/YGNr/19jY/9hZGL/YWVi/15lYv9eZVr/XmVa/19mWv9eZ1L/XWdK/1xnSv9cZ0T/XWg+/15oOf9daTP/W2ou/1tqKf9bain/W2oh/1xqG/9daxv/XGsV/1psEP9abBD/WmwN/1psCv9abAj/W20I/1xtBf9cbgX/W24F/1puAv9ZbwL/WW8C/6VrAP+lawL/pWsC/6VsAv+kbAX/o2wF/6JsCP+ibAj/o2oN/6NpDf+kaRL/pGkS/6NpGP+iaR3/omkj/6JpKf+iZzH/omY8/6JmR/+iZlL/oWZa/6BmWv+gZVr/oGRa/6FkY/+gZGv/n2Rr/59jc/+eYXv/nmF7/51ie/+cYoP/nWCM/5xfjP+bYJT/m2Cc/5peof+aXqH/mF+h/5hdp/+YXK3/ll21/5Zctf+WW7X/lFyq/5RanP+TWpz/klqc/5BZnP+PWpz/jlmk/45ZrP+MWbr/ilnA/4pZuv+IWbX/iFmy/4ZZsv+FWbL/hFm3/4NZuv+BWbr/gFm1/39Ztf9+Wa3/fFmt/3tZrf96Wa3/eVmq/3dZpf92WaX/dVql/3NZnP9zWqT/cVmk/3FanP9vWpz/bVqc/21bnP9rWpz/bFyc/2pcnP9pXJz/aV2c/2ddlP9mXYz/Zl+E/2VfhP9kX3P/ZGBz/2Rha/9iYWv/YWFj/2NiY/9iY2P/YGNj/19jWv9hZFr/YWVa/19lWv9eZVL/XmVS/15lSv9fZkr/XmdE/1xnPv9cZzn/XWc5/11oM/9daS7/XGop/1tqKf9baiH/W2ob/1tqFf9cahX/XWsQ/1xrDf9abA3/WmwK/1psCP9abAX/W2wF/1ttBf9dbgL/XG4C/1tuAv9abgD/pWsA/6VrAv+kawL/o2wC/6JtBf+ibAX/omsI/6NqCP+kaQ3/pGkN/6RpEv+jaRL/omoY/6FqHf+haCP/omYp/6NmNv+iZjz/oWdC/6BnQv+gZkz/oGRM/6FkUv+gZFL/n2Ri/55lYv+eY2v/n2Fr/59hc/+dY3P/nWJz/51ge/+dX4P/m2GL/5tglP+bXpT/ml2c/5hfnP+YXpz/mFyl/5ddrf+WXK3/llut/5Rcov+UW5z/k1qR/5Jakf+RWZH/kFmX/49al/+OWKL/jVmt/4xYtf+LWLX/iVi1/4lXr/+IWKr/hVev/4VYr/+DV7X/g1i1/4FYtf+AWKz/f1is/35Yp/98WKf/e1in/3pYp/95WKX/eFmc/3ZYnP91WZz/c1ic/3NZnP9xWZz/cFmc/3BanP9uWZz/bluc/2xbnP9rWpz/a1yc/2lcnP9oXJT/aV2M/2ZdjP9mXYP/Zl97/2Vfa/9jX2v/ZGBl/2RhX/9iYVr/YWFa/2JiWv9iY1T/YGJS/19iUv9gY0z/YWVM/19lSv9eZUr/XmVK/15lQf9fZkL/Xmc8/1xnNv9cZzH/XWcp/11oKf9daCn/XWkj/1xqIf9bahv/W2oV/1tqFf9cahD/XWsN/11rCv9bbAj/WmwI/1psBf9abAX/WmwF/1ttAv9cbQL/XG0C/1xuAP+kawD/o2wC/6JtAv+ibQL/omsF/6NqBf+kaQj/pGkI/6RpDf+jaQ3/omkS/6FpEv+haRj/omcd/6NmI/+iZin/omY2/6FnNv+gZzz/oGZC/6FkR/+hZEf/oGRM/59kUv+eZVr/nmNi/59hYv+eYmL/nWNr/5xia/+dYHP/nV97/5tgg/+bYYv/m16L/5pdlP+ZX5T/mF6U/5hcnP+XXKX/ll2t/5Zbrf+VW6L/lFyX/5Rakf+SWob/kVqG/5FYhv+QWYz/jlmX/45Yov+NWa3/jFev/4tYtf+JV6//iVeq/4dXqv+FVqr/hVev/4NWr/+DV7X/gVas/4BXrP9/V6T/fleh/3xXof97Vqf/elin/3hXpf94WJz/dleU/3VYlP90WJb/cliW/3JZlv9wWJb/cFqU/25ZlP9tWZT/bVuU/2talP9rW5T/alyU/2hblP9pXIz/aF2D/2Zde/9mXnP/Z19r/2RfZf9jX1//ZGBf/2RhWv9hYVT/YWFU/2JiT/9iYkz/YGJM/19iR/9gY0f/YWRB/2BlQf9eZUH/XmVB/15lPP9fZjb/Xmc2/11nMf9cZyn/XGcp/11oI/9daB3/XWkb/1xqG/9bahX/W2oQ/1tqEP9cag3/XWoK/15rCP9cbAj/W2wF/1psBf9abAX/WmwC/1psAv9bbQL/XG0A/6JtAP+ibQD/omsC/6NqAv+kaQX/pGkF/6RpCP+jaQj/omkN/6FqDf+haRL/oWgS/6JmGP+iZh3/omYj/6FnKf+hZzH/oGc2/6BlNv+gZDz/oWRC/6BkR/+fZEz/nmRS/55iWv+fYlr/nmJa/51iWv+cYmP/nWBj/51fa/+cYHv/m2GD/5teg/+bXYv/mV6L/5hfjP+YXJT/mFyc/5Zdpf+WXK3/llqi/5Rcl/+UW4z/k1mG/5Jahv+RWYb/kFiG/49ajP+OV4z/jViX/4xYov+LV6//iliv/4lWqv+JV6X/h1el/4VWqv+FV6r/g1av/4NXrP+BVqz/gFak/39WnP9+Vpz/fFac/3tWof96V6H/eFal/3hXnP92V5T/dVeM/3RYkf9yV5H/clmR/3BYkf9wWYz/b1mM/21ZjP9uWoz/bFqM/2tajP9rXIz/aVyM/2hbg/9pXYP/Z117/2Zdc/9nXmv/Zl9l/2RfX/9jX1r/ZWBU/2NhT/9hYU//YWFK/2NiR/9iYkf/YGJC/19iQv9gY0H/YWQ5/2BlOf9eZTn/XmU2/15lNv9fZjH/X2cx/11nKf9cZyP/XGcj/11oHf9daBv/XmgV/11pFf9cahD/W2oN/1tqDf9bagr/XGoI/11qCP9eawX/XGwF/1tsAv9abAL/WmwC/1psAP9bbAD/omwA/6JqAP+jaQL/pGkC/6RpBf+jaQX/omkF/6JqCP+hag3/oWkN/6FnEv+iZxj/omYY/6JnHf+hZyP/oWcp/6BnMf+gZTH/oGQx/6BkNv+gZEL/n2RC/55kR/+eYkz/n2JS/55iUv+dYlL/nWJS/51gY/+dYGP/nGBr/5thc/+aX3v/m12D/5peg/+ZX4P/mF2M/5hclP+XXZz/llyl/5Zaov+VW5f/lFyM/5RajP+TWnv/kVp7/5FYe/+QWXv/j1mM/45XjP+NWJf/jFei/4tXqv+KWKX/iVal/4lXpf+GVqX/hVal/4VXqv+DVqr/g1ek/4BWpP+AVpz/f1ac/35WnP98Vpz/e1ac/3pXof94Vpz/eFeU/3ZXjP91Voz/dViM/3JXjP9yWIz/cViM/3BYjP9wWYz/blmE/21ZhP9tW4T/a1qE/2tbhP9rXIT/aFuD/2hce/9pXXv/Zl1z/2VdZf9nX1//ZV9a/2NfWv9jX0//ZWBK/2NhSv9hYUr/YWFC/2NiQv9iYkL/YGJC/2BjOf9gYzn/YWQx/2BlMf9eZTH/XmUx/15lMf9fZjH/YGcp/15nI/9dZx3/XGcd/11oFf9daBX/X2gQ/15pEP9dag3/W2oN/1tqCv9bagj/XGoF/1xqBf9eawX/XWwC/1xsAv9abAL/WmwA/1psAP+jaQD/pGkA/6RpAv+jaQL/o2kC/6JqBf+hagX/oWoI/6FoDf+iZg3/omYS/6FmEv+iZhv/oWce/6BoIf+gZiH/oWQm/6FkK/+gZDH/n2Qx/59lOf+eZEL/n2JC/59iQv+fYkr/nWNK/5xiSv+dYEr/nWBV/5xgYP+bYWv/m19r/5tec/+aXnv/mF97/5hde/+ZXIb/l1yR/5ZdnP+WW5z/llqM/5RcjP+TWn7/k1lw/5Jbc/+RWXP/kVhz/49Zc/+PWH7/jleJ/41ZlP+MVpT/i1ec/4lXnP+JVpz/iFec/4ZWn/+GVqX/hFel/4NVpf+DV5z/gFWc/4BWlP9/VpT/flWU/31XlP97VZz/e1ec/3lWnP94VpH/d1eR/3VWhv92WIT/c1eE/3JXhP9yWYT/cFiE/3BZhP9vWYT/bVmE/25ahP9sWoT/alqE/2tce/9qXHv/aFt7/2lcc/9oXmv/Zl1j/2ZdWv9mX1L/ZV9S/2NfSv9kX0r/ZGBE/2NhPv9hYDn/YmE5/2JiOf9iYzP/YGMx/2BjMf9gYzH/YGQr/2BlKf9fZSn/XmUp/15lKf9fZiH/X2Yh/19nHv9dZxv/XGcV/1xoEv9daBD/XmgQ/19pDf9eagr/XGoI/1tqCP9bagX/XGoF/1xqBf9dagL/XmsA/11sAP9bbAD/W2wA/6RpAP+jaQD/o2kC/6JqAv+hagL/oWsF/6FpBf+iaAj/o2YN/6JmDf+hZhL/oWcS/6BoGP+gaBv/oGYe/6BkIf+hZCb/oGQr/59kK/+eZTH/nmQ5/59iOf+fYjn/nmI5/51jQf+cYkH/nGBB/51gSv+cYFX/m2Fg/5tga/+bXmv/m15z/5lfc/+YXnP/mFx7/5hchv+WXZH/llyc/5Zakf+VW4z/k1x+/5NZcP+TWXD/kVpt/5FYbf+QWG3/j1lz/45Xc/+OWH7/jFiJ/4xWlP+LWJb/iVeW/4lWlv+IV5b/hlWZ/4ZWn/+EVp//g1Wf/4JXnP+AVZT/gFaU/39WjP99VYz/fVeU/3tVlP97V5z/eVac/3dWkf93V4b/dVaG/3VXfv90WH7/cld+/3JZfv9wWH7/b1h+/29afv9tWX7/bVl7/21ae/9rWnv/alp7/2tce/9pW3P/aFtz/2lda/9nXWP/Zl1a/2ZdUv9mX0r/ZF9K/2NfRP9kXz7/ZGE+/2NhOf9hYDn/YmEz/2JiM/9iYzH/YGMr/2BjK/9gYyb/YWQp/2FlI/9fZSP/XmUj/15lIf9fZR7/X2Yb/19nGP9eZxX/XGcS/1xnEP9daBD/XmgN/19oCv9fagj/XWoI/1tqBf9bagX/XGoC/1xqAv9dagD/XmsA/11rAP9cbAD/o2kA/6JqAP+iagL/oWsC/6FqAv+haAX/omcF/6JnCP+hZg3/oWcN/6FnEv+gaBL/oGcY/6BlGP+hZBv/oGQe/6BkIf+fZSb/nmUr/55jMf+fYjH/n2Ix/55iMf+dYzH/nGI5/5xgOf+dYEH/nGBK/5thVf+bYGD/m15g/5pea/+ZXmv/mF5r/5ldc/+YXHv/l12G/5Zckf+WWpH/llqG/5Rcfv+TWnD/k1lj/5JaY/+RWWj/kVho/5BZaP+PWG3/jldz/41Yfv+MV4n/jFaU/4tYkf+JVpH/iVaR/4dXkf+GVZn/hleZ/4RWmf+DVZn/gleU/4BVlP+AVoz/f1aE/31VhP99V4z/e1WU/3tWlP95Vpz/d1WR/3hXhv91Vnv/dVZ4/3RYeP9yVnj/c1h4/3FYeP9vV3j/cFl4/25Zc/9tWHP/blpz/2xac/9qWnP/a1tz/2pcc/9oW2v/aFxj/2ldY/9nXVr/Zl1S/2ZeSv9mX0T/ZF8+/2RfPv9kXzn/ZWEz/2NhM/9iYC7/YmEu/2NiK/9iYyb/YGMm/2BjJv9gYyP/YWQj/2FlHf9fZR3/XmUb/15lG/9fZRj/X2YY/2BnFf9eZxD/XWcQ/11nEP9dZwr/XWgI/19oCP9faQj/XWoF/1xqBf9bagL/W2oC/1xqAP9cagD/XWoA/15rAP+iagD/oWoA/6FqAv+haQL/omgC/6JnBf+iZwX/omcI/6FnCP+gaA3/n2gN/59nEv+gZRj/oWQY/6BkG/+gZR7/n2Uh/55lJv+eYyb/nmIr/59iKf+eYin/nWMp/5xiMf+cYDH/nWA5/5xgQf+cYEr/m2BV/5teVf+aXmD/ml5g/5hfY/+YXWP/mFxz/5hde/+WXYb/lluG/5Zahv+VXHv/k1tw/5NZY/+TWWP/kVpj/5FYY/+RWGP/j1lj/49YaP+OV3P/jVl+/4xWfv+MVon/iliM/4lWjP+IVoz/h1eR/4ZVlP+FV5T/g1WU/4NVlP+CV4z/gFWM/4BWhP9/VoT/fVWE/31XhP97VYz/e1aU/3pXnP93VZH/eFeG/3ZWe/91VnP/dVhz/3JWc/9yV3P/cllz/29Xc/9vWHP/b1pz/21Ya/9tWWv/bVpr/2taa/9qWmv/a1xr/2lbY/9oW2P/aVxa/2hdUv9mXUr/Zl1K/2dfRP9mXz7/ZF85/2RfOf9kYDP/ZWEu/2JhLv9iYCn/YmEm/2NiJv9iYyH/YGMh/2BjHf9gYx3/YWQd/2FkGP9gZRj/XmUY/15lGP9fZRj/X2YS/2FnEP9fZxD/XWcQ/11nCv9dZwj/XWgI/15oCP9faQX/X2kF/11qAv9bagL/W2oA/1xqAP9cagD/XWoA/6FqAP+haQD/oWgC/6JnAv+iZwL/omcF/6JnBf+hZwj/oGgK/59oCv+gZg3/oWQQ/6FkEv+gZBX/n2QY/55lGP+eZSH/nmMh/59iIf+fYiH/nmIj/51jI/+cYyn/nGAp/51gMf+dYDn/m2FB/5tgSv+bXkz/m15S/5peUv+YX1L/mF5a/5hcZf+YXHD/ll57/5Zce/+WWnv/lVt7/5Rcbf+UWmP/k1la/5JaWv+RWVr/kVha/5BZWv+PWVr/jldj/45Ya/+MWHP/jFZ7/4tXe/+KV4P/iFWD/4hXg/+GVoz/hlWM/4VXjP+DVYz/g1WM/4JWhP+AVIT/gFZ7/39We/99VYH/fVeB/3tVgf97VYz/eleU/3hVif94V37/d1dz/3RWbf91WG3/c1dt/3JWbf9zWGv/cFhr/29Xa/9wWWv/bllr/21Ya/9tWmv/bFpl/2paY/9rW2P/a1xj/2lbXf9oW1r/aV1S/2ddSv9mXUL/Zl1C/2ZfPP9lXzb/ZF8x/2RfMf9kYCv/ZGEr/2JhJv9iYSH/YmEh/2NiIf9iYx7/YGMY/2BjGP9gYxj/YWQY/2JkEv9gZRL/XmUS/15lEv9fZRD/X2YQ/2BnDf9gaAr/XmcI/11nCP9dZwX/XWgF/15oAv9faAL/X2kC/11qAv9cagD/XGoA/1xqAP9cagD/oWkA/6JoAP+iZwL/omcC/6JnAv+hZwX/oGgF/6BoCP+gaAj/oGUK/6FkDf+gZBD/oGQQ/59lFf+eZhj/nmUY/59jG/+fYhv/nmIb/55iIf+dYx3/nWMd/51gI/+dYCn/nGAx/5thOf+bYUH/m19B/5teR/+aXkz/mV9M/5heUv+ZXFr/mFxl/5ddcP+WXXv/llp7/5Zabf+UXG3/lFtf/5RZWv+TWVL/kVtS/5FYUv+RWFL/kFpS/45YWv+OV1r/jVhj/4xXa/+MVnP/i1h7/4lXe/+IVXv/iFeD/4ZVg/+GVYz/hVeM/4NUhv+DVYb/glaE/4BUe/+AVnP/f1Zz/31Udv9+Vnb/e1WB/3tVjP96V5T/eFWJ/3hWfv93V3P/dVZt/3VXaP90WGj/clZo/3NYa/9xWGv/b1dr/3BZZf9vWWX/bVhl/21ZZf9tW1//a1pd/2taXf9rW13/aVxX/2hbUv9oXFL/aV1K/2ddQv9mXTz/Zl02/2ZfNv9lXzH/ZF8r/2RfK/9kYCb/ZGEm/2JhIf9iYR7/YmEe/2NiG/9jYxj/YGMY/2BjFf9gYxX/YWMS/2JlEv9gZRL/X2US/15lEP9fZQ3/X2YN/2BmCv9gZwj/XmcI/11nBf9dZwX/XWcC/15oAv9faAL/X2kC/15pAP9dagD/XGoA/1xqAP+iZwD/omcA/6JnAv+hZwL/oWcC/6BoBf+gaAX/oGcF/6BlCP+hZAr/oGQN/6BlDf+fZRD/nmYS/55lFf+eYhX/n2IV/55iFf+eYhX/nWMb/5xjGP+dYB3/nWAd/5xgKf+bYTH/m2Ex/5tfOf+bXkH/ml5C/5lfQv+YXkf/mFxM/5hcWv+XXWX/ll1w/5ZbcP+WWm3/lVtf/5RcX/+UWVL/k1lS/5JaUv+RWkr/kVhK/5BYSv+PWVL/jldS/45XWv+NWWP/jFZr/4tWa/+KWHP/iVZz/4hVe/+IV3v/hlWD/4ZVhv+FV4b/g1SA/4NVgP+CVnv/gFRz/4BWc/9/Vmv/fVRr/35Wdv97VXb/e1WB/3tXif94VYn/eFV+/3hXc/91Vmj/dVZj/3RYY/9yVmP/cldl/3JZZf9wV2X/cFhf/3BaX/9tWF//bVha/21aWv9sWlf/a1pX/2taV/9rXFL/aFtS/2hbSv9oXEr/aF5C/2ZdPP9mXTb/Zl4x/2ZfMf9kXyv/ZF8m/2RfJv9kYCH/ZGEe/2JhG/9iYRv/YmEY/2NiFf9jYxX/YGMS/2BjEv9gYxL/YWMN/2JlDf9hZQ3/X2UN/15lCv9fZQr/X2UK/2BmCP9hZwj/X2cF/11nBf9dZwL/XWcC/11oAv9eaAL/X2gA/15pAP9daQD/XGoA/6JnAP+hZwD/oWcC/6BoAv+gaAL/oGcF/6BmBf+gZQX/oGQI/6BlCP+fZQr/n2UN/55mEP+eZBD/nmIQ/55iEv+eYhD/nmMQ/5xjEP+cYxX/nGAY/51gGP+cYB3/nGEj/5thMf+bXzH/m145/5peOf+ZX0L/mF9C/5hdQv+YXEf/mF1a/5ZeZf+WXHD/lltl/5ZbX/+UXF//lFpS/5RZUv+TWkr/kVtK/5FYSv+RWEr/kFlK/45YSv+OV1L/jlhS/4xYY/+MVmP/i1Zr/4pXa/+IVXP/iFZz/4dXe/+GVXv/hlaA/4VXgP+DVHv/g1V7/4JWc/+AVHP/gFZr/39Wa/99VGv/flZr/3tWdv97VIH/e1aJ/3hWif94VX7/eFdz/3ZWY/90VmP/dVhj/3NXY/9yV1//c1hf/3BYX/9wV1//cFla/25ZWv9tWVr/bVla/21bV/9rWlL/a1pS/2tbUv9qXEr/aFtK/2hcQv9pXUL/aF02/2ZdMf9mXTH/Zl4x/2ZfJv9kXyb/ZF8h/2RfIf9lYRv/ZGEb/2JhGP9iYRj/YmIV/2NiEv9jYxD/YGMQ/2BjDf9gYw3/YWMN/2JlDf9hZQr/X2UK/15lCP9fZQj/X2YI/2BmCP9hZwX/X2cF/15nAv9dZwL/XWcC/11oAv9eaAD/X2gA/15pAP9eaQD/oWcA/6FoAP+gaAD/oGgA/6BnAv+gZgL/oWUF/6BlBf+gZAj/n2UI/55mCP+eZgj/nmQN/59iDf+fYhD/nmIQ/55jEP+cZBD/nGMQ/5xhEP+dYBX/nGAV/5xhG/+aYiH/m2Am/5teK/+aXjH/ml8x/5lgNP+YXTT/mFw//5hdSv+XXVL/ll1a/5ZbWv+WW1r/lVxS/5RcUv+UWUf/k1lH/5NbQv+RWkL/kVhC/5BYQv+PWkH/jldB/45XSv+NWEr/jFhS/4xVWv+LV2P/iVdj/4lVav+JVmr/h1dz/4ZVc/+GVnv/hFd7/4NUcP+DVnD/glZr/4BUa/+AVmL/f1Zi/31UaP9+Vmj/fFZz/3tUc/97V4T/eVaE/3hVef94V27/dlZa/3VWWv91V1r/dFda/3JWWv9zWFr/cVha/3BXWv9wWFL/b1pS/21ZUv9tWVL/blpK/2xaSv9rWkr/a1pK/2tcQv9pW0L/aFtC/2lcPP9pXTH/Z10x/2ZdK/9mXib/Z14h/2ZfIf9kXx7/ZF8b/2RfGP9lYRj/Y2EV/2JhFf9iYRD/YmEQ/2NiEP9jYw3/YWMN/2BjDf9gYwr/YWQK/2JlCP9iZQj/YGUI/15lCP9fZQj/X2UF/2BmBf9hZwX/YGcC/15nAv9dZwL/XWcC/11oAP9eaAD/XmgA/19pAP+gaAD/oGgA/6BoAP+gZgD/oGUC/6FlAv+gZQX/oGUF/59lCP+eZwj/nmYI/55kCP+fYgr/n2IK/55iDf+dYw3/nGQN/5xjDf+cYQ3/nWAQ/5xgFf+cYRX/mmIb/5pgIf+bXib/ml4r/5pfK/+ZYCv/mF40/5lcNP+YXD//l11K/5ZeUv+WW1r/llta/5VbUv+UXEf/lFpH/5NZPP+TWjz/kVs8/5FYPP+RWDz/kFk8/49ZOf+OV0H/jldB/41ZSv+MV1L/jFZS/4pYWv+JVlr/iVVi/4hXav+GVmr/hlVz/4ZWcP+EVnD/g1Rw/4NWZf+BVmv/f1Ri/4BWWv9/Vlr/flRd/35WXf98Vmj/e1Rz/3tWef95VoT/eFV5/3hWY/92V1r/dVZU/3VXVP90WFT/clZU/3JXVP9yWVT/cFdU/29XUv9wWUz/bllM/21ZTP9tWUr/bVtK/2taRP9rWkT/a1tC/2pcQv9oWzz/aFw2/2lcMf9oXiv/Zl0r/2ZdJv9nXiH/Z18e/2VfG/9kXxv/ZF8Y/2RgFf9lYRL/Y2ES/2JhEP9iYRD/Y2EN/2NjDf9jYwr/YWMK/2BjCP9hYwj/YWQI/2JlCP9iZQj/YGUF/19lBf9fZQX/X2UF/2BmBf9hZgL/YGcC/15nAv9dZwL/XWcA/11nAP9eaAD/XmgA/6BoAP+gZwD/oGYA/6BlAP+hZQL/oGUC/6BlBf+fZgX/nmcF/55lCP+eZAj/n2II/59iCP+eYgj/nWMI/5xkCP+cYwj/nWEK/51gDf+cYA3/nGEQ/5piFf+aYBv/m14h/5teIf+aXyb/mV8m/5hfJv+ZXSn/mFw0/5hdP/+WXUr/llxS/5ZbUv+WW0r/lVxK/5RbPP+UWTz/k1k8/5JbMf+RWjb/kVg2/5FYNv+QWjb/j1g5/45XOf+OWEH/jFhB/4xWSv+MVlL/ilhS/4lVUv+JVVr/iFdi/4ZWav+GVWr/hldw/4RWZf+DVGX/g1Zl/4FWYv9/VFr/gFZa/39WWv9+VFL/flZd/3xWXf97VGj/e1Z5/3lWef94VXn/eFZj/3dXWv91Vk//dVZP/3VYT/9yVk//clZP/3NYT/9wWE//b1dM/3BYR/9vWkf/bVlH/21ZRP9uWkT/bFo+/2taPv9qWjz/bFw8/2lcNv9oWzb/aFwx/2ldK/9oXSb/Zl0m/2ZdIf9nXh7/Z18b/2VfGP9kXxX/ZF8S/2VgEP9lYRD/Y2EN/2JhDf9iYQ3/Y2EK/2RjCP9jYwj/YWMI/2BjCP9gYwj/YWQF/2NkBf9iZQX/YGUF/19lBf9fZQX/X2UF/2BmAv9hZgL/YGcC/19nAv9dZwD/XWcA/11nAP9daAD/oGYA/6BlAP+gZQD/oGUA/6BlAv+fZQL/nmYF/55mBf+eZQX/nmMF/59iBf+eYgj/nmMI/51jCP+cZAj/nGMI/5xhCP+dYAj/nGEK/5xhDf+aYhD/mmEV/5pfG/+aXhv/ml8h/5lfIf+YXyH/mF0h/5hcKf+YXTT/l10//5ZdSv+WW0r/lltK/5VbQv+UXEL/lFo8/5NZMf+SWjH/klsx/5FZMf+RWDH/kFkx/49ZMf+OVzH/jlc5/41YOf+MV0H/jFZK/4tXSv+KWEr/iVVS/4lVWv+IV1r/hlVi/4ZVav+GV2X/g1Va/4NUWv+DVlr/gVZa/39UUv+AVlL/f1ZS/31UUv9+VlL/fFZd/3tUaP97VW7/eldu/3hVbv94VWP/eFdU/3VWSv91Vkr/dVhK/3NXSv9yVkr/c1hK/3FYSv9vV0f/b1hC/3BaQv9uWUL/bVk+/25ZOf9tWzn/a1o5/2paNv9rWzb/a1wx/2lcMf9oXCv/aVwm/2ldJv9nXSH/Zl0e/2ZdG/9nXhj/Z18Y/2RfEv9kXxD/ZF8Q/2VgEP9lYQ3/Y2EK/2JhCv9iYQj/Y2II/2RjCP9jYwj/YWMI/2BjBf9gYwX/YWMF/2NkBf9iZQX/YGUF/19lAv9fZQL/X2YC/19mAv9hZgL/YWcC/19nAP9eZwD/XWcA/11nAP+gZQD/oWUA/6BlAP+gZQD/n2YC/55mAv+eZgL/nmUC/59jBf+fYgX/nmIF/55jBf+dZAX/nGUF/5xjBf+dYQX/nWAF/5xgCv+cYQr/mmMQ/5phDf+bXxL/m14Y/5pfGP+ZXxv/mGAb/5heG/+YXSH/mF0p/5ddMf+WXTn/llxC/5ZbQv+WWzf/lF03/5RbN/+UWSn/k1op/5JbKf+RWin/kVgp/5FYKf+QWin/jlgp/45XKf+OVzH/jVk5/4xWOf+MVjz/i1hC/4lXQv+JVUL/iVZK/4dXUv+GVVr/hlVa/4VXUv+DVVL/g1VS/4NWUv+BVUr/gFRK/4BWSv9/Vkr/flRJ/35VSf99VlL/e1VS/3tVY/96V2P/eFVj/3hVWv94V0r/dVZB/3VWQf91V0H/dFdC/3JXQv9zV0L/cllC/3BYOf9wWDn/cFk5/29ZOf9tWTn/bVk5/21aOf9tWjH/a1ox/2taMf9rXCv/alwr/2hcKf9pXCn/aVwj/2leHf9mXRj/Zl0Y/2deFf9nXxL/Zl8Q/2RfEP9kXw3/ZWAN/2VgCP9lYQj/Y2EI/2JhCP9iYQj/Y2IF/2RjBf9jZAX/YWMF/2BjBf9gYwX/YWQF/2JkAv9iZQL/YWUC/19lAv9fZQL/X2UC/19mAv9gZgL/YWcA/19nAP9eZwD/XWcA/6BlAP+gZQD/oGUA/59mAP+eZgL/nmUC/55kAv+eYwL/n2IF/55iBf+eYwX/nWQC/5xlAv+cYwL/nWEF/51gBf+cYAX/nGEF/5pjCv+aYgr/m18N/5teEv+aXxL/mV8S/5hgFf+YXhX/mV0b/5hdIf+YXSn/ll4x/5ZcOf+WWzn/lls3/5VcN/+UXCz/lFos/5NZI/+TWiP/klsj/5FZI/+RWCP/kVkj/49aI/+OVyn/jlcp/45YKf+MWDH/jFYx/4xWNv+KWDb/iVY8/4lVQv+JVkr/h1dK/4ZVUv+GVVL/hVdS/4NVSf+DVUn/g1ZJ/4FVSv+AVEH/gFZB/39WQf9+VEH/flVB/31WSf97VVL/e1Va/3pXY/94VWP/eFVS/3hXSv92VkH/dVY5/3VXOf90WDn/clc5/3JXOf9zWDn/cVg5/3BYM/9wWDP/cFoz/21ZMf9tWTH/bVkx/21bMf9rWiv/a1or/2tbJv9rXCb/aVwj/2hcI/9pXB3/aV0d/2hdGP9mXRX/Zl0V/2deEv9oXxD/Zl8N/2RfDf9kXwr/ZGAI/2ZhCP9lYQj/YmEI/2JhBf9iYQX/Y2IF/2RjBf9jYwX/YWMF/2BjBf9gYwX/YWMC/2JkAv9iZQL/YWUC/19lAv9fZQL/X2UC/19mAv9gZgD/YWcA/19nAP9eZwD/oGUA/59lAP+fZgD/n2YA/55lAv+eZAL/n2MC/59jAv+eYgL/nmMC/51kAv+cZAL/nGIC/51hAv+dYAL/nGAF/5xhBf+bYwX/mmIK/5pgCv+bXg3/ml8N/5pfDf+YYBL/mF8Q/5hdFf+YXRX/l10h/5dfKf+WXSn/llsx/5ZbMf+WWyz/lF0s/5RbIf+UWSH/k1od/5JbHf+RWh3/kVgd/5FYHf+QWh3/j1kd/45XI/+OVyH/jVkp/4xXKf+MVin/i1cx/4pYMf+JVTb/iVU8/4hXQv+GV0r/hlVK/4ZVSv+FV0n/g1VB/4NVQf+DVkH/gVVB/4BUOf+AVjn/f1Y5/35UOf9+VUH/fVdB/3tVSf97VVL/e1da/3hWWv94VVL/eFZB/3dXOf91Vjn/dVYx/3VYMf9zVzH/clcx/3NYMf9xWDP/cFgu/3BYLv9wWS7/blkp/21ZKf9tWSn/bVsp/2xaJv9rWib/a1om/2xbIf9qXB3/aFwd/2lcHf9pXBj/al0Y/2ddFf9mXRD/Z14Q/2deDf9oYA3/ZV8K/2RfCP9kXwj/ZWAI/2ZhCP9kYQj/YmEF/2JhBf9iYQX/Y2IF/2VjBf9jYwL/YWMC/2BjAv9hYwL/YWQC/2JkAv9iZQL/YWUC/19lAv9fZQL/X2UC/19mAP9gZgD/YWcA/19nAP+fZgD/n2YA/59lAP+fZQD/n2QC/59jAv+fYwL/nmMC/55jAv+dZAL/nGQC/5xjAv+dYQL/nWAC/5xgAv+cYQX/m2MF/5piBf+aYAr/m14K/5pfDf+aXw3/mWAN/5hgDf+YXRD/mF0Q/5hdFf+XXhv/ll4p/5ZcKf+WWyn/llsp/5VcIf+UXCH/lFkh/5RaIf+TWhj/klsY/5FZGP+RWBj/kVkY/49aGP+OWB3/jlcd/45YIf+NWSH/jFYh/4xWKf+LVzH/ilgx/4lVMf+JVTb/iFdC/4ZWQv+GVUL/hlZC/4VXQf+DVTn/g1U5/4NXOf+BVTn/gFQx/4BWMf9/VjH/flQ5/35VOf99Vzn/e1VB/3tVSv97VlL/eVZS/3hVSv94VkH/d1c5/3VWMf91VjH/dlgp/3NXKf9yVyn/c1cp/3JZLv9wWC7/cFgp/3BYKf9wWin/bVkh/21ZIf9tWiH/blsh/2taIf9rWiH/a1sh/2xcHf9pXB3/aVwY/2lcGP9qXRX/aV4S/2ZdEP9mXRD/Zl4N/2hfCv9nYAj/ZV8I/2RfCP9kXwj/ZWAI/2ZhCP9kYQX/YmEF/2JhBf9iYQL/ZGIC/2VjAv9jYwL/YWMC/2FjAv9hYwL/YWQC/2JkAv9iZQL/YWUC/19lAv9fZQL/X2UA/19mAP9gZgD/YWYA/59mAP+fZQD/n2QA/59jAP+fYwD/n2MA/55jAP+dZAD/nWQA/51kAP+dYwD/nWEA/51hAv+cYQL/nGEC/5tiAv+aYgX/mmAF/5tfCP+aXwj/ml8I/5lgCP+YYAj/mF4I/5hdDf+YXRL/l14Y/5ZfGP+WXSH/llsh/5ZbIf+VXCH/lF0Y/5RaGP+UWhj/k1oY/5JbGP+RWhj/kFgY/5BYGP+QWRj/j1oY/45XGP+OVxj/jlgb/4xYIf+MViH/jFYh/4tYI/+JVyn/iVUp/4lWKf+IVzP/hlU5/4ZVOf+GVjn/hFcx/4NVMf+DVTH/g1cx/4FVMf+AVTH/gVYr/39WK/9+VTH/flUx/31XMf97VTn/e1U//3tWSv95Vkr/eFU//3dWOf93VzH/dVYp/3VWKf92Vyn/dFgp/3NXKf9zVyn/c1gp/3FYKf9wWCP/cFgj/3FZIf9uWSH/bVkh/25ZIf9uWxv/bFob/2taG/9rWxv/a1sY/2tcGP9pXBL/aVwS/2lcEP9pXhD/aF4N/2ddDf9nXQj/Z14I/2hfCP9nYAj/ZF8F/2RfBf9lYAX/ZWAF/2ZiAv9kYQL/YmEC/2JhAv9jYQL/ZGIC/2RjAv9jYwL/YWMC/2FjAv9hYwL/YWQC/2JkAP9iZQD/YWUA/2BlAP9fZQD/X2UA/19mAP9gZgD/n2UA/59kAP+fYwD/n2MA/55jAP+eYwD/nWQA/51kAP+dZAD/nWIA/51hAP+dYQD/nGEA/5xhAv+bYgL/mmIC/5pgBf+bXwX/ml8F/5pfCP+ZYAj/mGEI/5heCP+YXQj/mF0N/5hdDf+WXxL/ll0Y/5ZbG/+WWxv/lVwb/5RdFf+UXBj/lFoS/5NaEv+TWhL/klsS/5FZEv+QWBL/kFkS/5BaEv+OWBL/jlcS/45XGP+NWRX/jFgb/4xWG/+LVxv/ilgd/4lWI/+JVSP/iVYp/4hXLv+GVTP/hlUz/4ZXM/+EVjH/g1Ur/4NVK/+DVyv/gVUr/4BVJv+BVib/f1Ym/35VKf9+VSn/fVcx/3tVMf97VTT/e1Y//3lXP/94VT//d1Yx/3hXKf92Vin/dVYh/3ZXI/91WCP/c1cj/3NXI/9zWCP/clkj/3BYHf9wWB3/cVkb/29aG/9tWRv/blkb/25aG/9tWxX/a1oV/2taFf9rWxL/a1wS/2pcEv9pXBL/aVwQ/2ldDf9pXg3/Z10K/2ddCP9nXQj/Z14I/2hgBf9mXwX/ZF8F/2VfBf9lYAL/ZmAC/2ZiAv9kYQL/YmEC/2NhAv9jYQL/ZGIC/2RjAv9jYwL/YWMC/2FjAv9hYwL/YmQA/2JkAP9iZQD/YGUA/19lAP9fZQD/X2UA/19mAP+fYwD/n2MA/59jAP+eYwD/nmMA/51kAP+dZAD/nWMA/51iAP+dYQD/nWEA/5xhAP+cYQD/m2IC/5piAv+aYQL/m18C/5pfBf+aXwX/mWAF/5hhBf+YXwX/mF0F/5hdCP+YXQ3/l18N/5ZfEv+WXBj/llsV/5ZbFf+VXBX/lF0V/5RaEv+UWg3/k1oN/5JbDf+RWg3/kFgN/5BZDf+QWQ3/j1oN/45XDf+OVxL/jlgS/41ZFf+MVhX/jFYV/4tXG/+KWBj/iVYd/4lWHf+JVyP/h1cp/4ZVLv+GVS7/hlcu/4RWJv+DVSb/g1Um/4NXJv+BVSb/gFUh/4FWIf9/ViH/flUh/35VIf99Vyn/e1Up/3tVNP97VjT/elc0/3hVNP93VjH/eFcp/3ZXIf91ViH/dlYd/3VYHf9zVx3/c1cd/3NXHf9yWR3/cFgd/3BYGP9wWBv/cFoV/25ZFf9tWRX/bVkV/25bFf9sWxX/a1oQ/2tbEv9sWxL/a10N/2lcDf9pXA3/aVwN/2pdCv9pXgr/Z10I/2ddCP9nXQX/aF8F/2hgBf9lXwX/ZF8C/2VfAv9lYAL/ZmEC/2ViAv9jYQL/Y2EC/2NhAv9jYQL/ZGIC/2RjAP9iYwD/YWMA/2FjAP9hYwD/YmQA/2JkAP9hZQD/YGUA/19lAP9fZQD/X2UA/55jAP+fYwD/nmMA/55jAP+dZAD/nWQA/51jAP+dYgD/nWEA/51hAP+cYQD/nGEA/5tiAP+bYgL/m2EC/5tfAv+aXwL/ml8C/5lgBf+ZYQX/mF8F/5hdBf+YXQX/mF0I/5deDf+WXw3/ll0S/5ZbEv+WWxD/lVwQ/5RdEP+UWxD/lFoN/5NaDf+TWw3/klwN/5FZDf+QWA3/kFkN/5BaDf+PWQ3/jlcN/45XDf+OWQ3/jFkQ/4xWEP+MVhX/i1gV/4pXGP+JVhj/iVYY/4lXHf+HVyn/hlUp/4ZVKf+GVyn/hFYh/4NVIf+DVSH/g1ch/4FVIf+BVSH/gVYh/39WIf9+VSH/flUh/35XIf97VSH/e1Up/3tWKf96VzT/eFUp/3dWKf94VyH/d1ch/3VWIf92Vhj/dlgY/3RXGP9zVxj/c1cY/3NYGP9xWBj/cFgY/3BYFf9xWRX/b1oQ/25ZEP9tWRD/bloQ/21bEP9rWhD/a1sN/2tbDf9sXA3/alwN/2lcCv9pXAr/aVwI/2peCP9oXgj/Z10F/2ddBf9nXgX/aF8F/2hgAv9lXwL/ZF8C/2RgAv9lYAL/Z2EC/2ViAv9jYQL/Y2EC/2NhAP9jYQD/ZGMA/2RjAP9iYwD/YWMA/2BjAP9hYwD/YmQA/2JkAP9hZQD/YGUA/19lAP9fZQD/mWcA/51kAP+dZAD/nWQA/51kAP+dYwD/nWIA/51hAP+dYAD/nGEA/5xiAP+bYgD/m2IA/5thAP+bXwD/m18A/5pfAv+ZYAL/mWEC/5hgAv+ZXgL/mF0F/5hdBf+XXgj/ll8K/5ZdDf+WWw3/llsN/5ZcCv+UXQr/k1wK/5NaCv+TWgj/k1oI/5JcCP+RWwj/kVgI/5FYCP+QWQj/j1oI/49YCP+OVwj/jlgI/41ZCP+MWA3/jFYQ/4xXEP+LWBD/iVcS/4lWEv+JVhj/iFcY/4ZWG/+GVSH/hlYh/4VXIf+DVRv/g1Ub/4NWG/+CVxv/gVUY/4FVGP+BVhj/f1YY/35VGP9+VRj/flcY/3xWGP97VSD/e1Yp/3pXKf94VSn/d1Uh/3hWG/93VxX/dVYV/3ZWEv92VxL/dFgS/3NXEv9yVxL/c1gS/3JZEv9wWBL/cFgQ/3FZEP9wWhD/blkQ/25ZDf9uWg3/blsN/21bDf9rWgj/a1oI/2xbCP9sXQj/alwI/2lcCP9pXAj/al0I/2peBf9oXQX/Z10F/2deBf9nXgL/aGAC/2dgAv9lXwL/ZV8A/2VfAP9mYAD/ZmEA/2VhAP9jYQD/Y2EA/2NhAP9jYgD/ZGIA/2NjAP9iYwD/YWMA/2FjAP9hYwD/YWQA/2JlAP9iZQD/YmUA/2hoAP+JdgD/mWsA/51kAP+dZAD/nWIA/51hAP+dYQD/nWEA/5xhAP+cYgD/m2IA/5tiAP+bYQD/m18A/5tfAP+aXwD/ml8C/5lhAv+ZYAL/mF4C/5hdAv+YXQL/mF4F/5ZfCP+WXwj/llwK/5ZbCv+WXAr/lVwK/5ReCv+TWwr/k1oK/5NaCP+SWwX/klwF/5FZCP+RWQX/kVkF/5BaCP+PWgj/j1cI/45XCP+OWAj/jVkI/4xWCv+MVg3/jFcN/4pYDf+JVg3/iVYS/4lWEv+IWBL/hlUV/4ZVG/+GVhv/hVcV/4NVFf+DVRX/g1YV/4JWFf+BVRL/gVUS/4FWEv9/VhL/flUS/35VEv9+VhL/fFYY/3tVGP97VSD/e1cg/3hVIP93VRv/eFYV/3hYFf92VhD/dlYS/3ZXEv91WBL/c1cN/3JXDf9yWA3/c1kN/3BYDf9wWA3/cFgN/3FaDf9vWQ3/blkK/25ZCv9uWgr/blsK/2taCP9rWgj/bFsI/2xdCP9rXQj/aVwI/2lcBf9pXAX/al4F/2leBf9nXQX/Z10F/2ddAv9oXwL/aGAC/2ZfAv9lXwD/ZV8A/2VfAP9mYAD/ZmIA/2RhAP9jYQD/Y2EA/2NhAP9kYgD/ZGMA/2NjAP9iYwD/YWMA/2FjAP9hYwD/YmUA/2JlAP9oaAD/dHQA/4J+AP+JdgD/lWcA/51kAP+dYQD/nWEA/51hAP+cYQD/nGIA/5tiAP+bYgD/m2EA/5tfAP+bXwD/ml8A/5pfAP+ZYQD/mWAA/5leAP+ZXQD/mF0C/5hdAv+XXwX/ll8F/5ZdCP+WWwj/llwI/5VcCP+UXgX/k1wF/5NaBf+TWgX/k1sF/5JcBf+RWwX/kVkF/5FZBf+RWgX/j1sF/49YBf+PVwX/jlgI/45ZCP+MWQj/jFYI/4xWCP+LWAr/ilgK/4lWDf+JVg3/iVcN/4hXEv+GVRX/hlUV/4ZWFf+FVxX/g1UQ/4NVEP+DVhD/glYQ/4FVEv+BVQ3/gVYN/39WDf9+VQ3/flUS/35WEv98VhL/e1UY/3tVGP97Vxj/eVYY/3dVFf94VhX/eFgQ/3ZWEP92Vg3/dlcN/3ZYDf9zVw3/clcN/3JXDf9zWQ3/cVgN/3BYCv9wWAr/cVkK/3BaCP9uWQj/blkI/25aCP9vWwj/bFsI/2taCP9rWwj/bFsF/2xdBf9qXAX/aVwF/2lcBf9pXQX/a14C/2heAv9nXQL/Z10C/2deAv9oXwL/Z2AA/2ZfAP9lXwD/ZV8A/2VgAP9mYAD/ZWEA/2RhAP9jYQD/Y2EA/2NhAP9kYgD/ZGMA/2NjAP9hYwD/YWMA/2FjAP9iZQD/aGgA/3R0AP+AgAD/gn4A/4J+AP+NcgD/mWcA/5xhAP+dYQD/nGEA/5xhAP+bYgD/m2EA/5tgAP+bYAD/m18A/5pfAP+aXwD/mWAA/5lhAP+ZXwD/mV0A/5hdAP+YXQL/l14C/5ZfBf+WXQX/llsI/5ZbCP+WXAj/lV0I/5NdBf+TWwX/k1oF/5NaBf+SWwL/kVwC/5FaAv+RWQL/kVkC/5BbAv+PWgX/j1gF/45XBf+OWAX/jVoF/4xYBf+MVgj/jFcI/4tYCP+KWAj/iVYI/4lWDf+JVw3/iFcN/4ZVEP+GVRD/hlcQ/4VXEP+DVRD/g1UQ/4NWEP+CVxD/gVUN/4FVDf+BVg3/f1YN/35VDf9+VQ3/flcN/3xWDf97VRD/e1UQ/3tXGP95Vhj/d1UV/3dWEP95VxD/dlcQ/3ZWDf92Vgj/dlgI/3RYCP9yVwj/clcI/3NYCP9yWQj/cFgI/3BYCP9xWQj/cVoI/25ZCP9uWQj/blkI/29bCP9uWwX/a1oF/2taBf9sWwX/bVwF/2tdBf9pXAX/aVwC/2ldAv9qXQL/al8C/2hdAv9nXQL/Z10C/2deAP9oYAD/Z18A/2VfAP9lXwD/ZV8A/2ZgAP9mYAD/ZWEA/2RhAP9jYQD/Y2EA/2NhAP9kYgD/ZGMA/2NjAP9hYwD/YWMA/2hoAP90dAD/gHwA/4CAAP+BgAD/gYAA/4J+AP+NcwD/mGYA/5xiAP+cYgD/nGIA/5thAP+bYQD/m18A/5tfAP+aXwD/ml8A/5lgAP+ZYAD/mV8A/5ldAP+YXQD/mF0A/5deAP+WXwL/ll4F/5ZcBf+WWwX/llwF/5VdBf+UXgX/lFwF/5RaAv+TWgL/k1sC/5JcAP+RWwD/kVkA/5FZAP+RWgL/kFsC/45ZAv+OWAL/jlgC/45ZBf+NWgX/jFcF/4xXBf+MVwX/i1kF/4lXCP+JVgj/iVYI/4lYCP+HVwj/hlUN/4ZWDf+GVw3/hFcN/4NVCv+DVQr/g1cK/4JXCv+AVQj/gFUI/4BWCP9/Vgj/flUI/35VCP9+Vwj/fVYI/3tVDf97VQ3/e1cQ/3pXEP94VRD/eFYN/3lXCv93Vwj/dlYI/3ZWCP92WAj/dVgI/3NXCP9zVwj/c1gI/3NaCP9wWAj/cFgI/3BYBf9xWgX/b1oF/25ZBf9uWQX/bloF/29cBf9sWwX/a1oF/2tbBf9sWwL/bV0C/2pcAv9pXAL/aVwC/2pdAv9rXgL/aV4C/2ddAP9nXQD/Z14A/2hfAP9oYAD/ZmAA/2VfAP9lXwD/ZWAA/2ZgAP9mYQD/ZWEA/2NhAP9jYQD/Y2EA/2NiAP9kYwD/ZGMA/2RjAP9oZwD/dHQA/31+AP+BgAD/gYAA/4GAAP+BgAD/gYAA/4J+AP+NdgD/lGoA/5xiAP+cYgD/m2AA/5tfAP+bXwD/ml8A/5pfAP+ZYAD/mWAA/5lfAP+ZXgD/mF0A/5hdAP+XXgD/l18A/5ZfAv+WXQL/llsC/5ZbAv+VXAL/lF4C/5RdAv+UWgL/lFoC/5NaAv+SXAL/klwA/5FaAP+RWQD/kVkA/5BaAv+PWwL/jlgC/45YAv+OWAL/jVoC/4xZAv+MVwL/jFcF/4xYBf+KWQX/iVYF/4lWBf+JVwX/iFgI/4ZWCP+GVQj/hlYK/4ZXCv+EVgj/g1UK/4NVCv+DVwr/glYK/4BVCP+AVQj/gFcF/39XBf9+VQX/flUF/35XCP99Vwj/e1UK/3tVCv97Vw3/elcN/3hVDf94Vgr/eVcI/3dYCP92VgX/dlYF/3ZXBf92WQX/c1cF/3NXBf9zWAX/c1kF/3FYBf9wWAX/cFgF/3FaBf9wWwX/blkC/25ZAv9uWgL/b1sC/25bAv9rWgL/a1oC/2tbAv9tXAL/a10C/2lcAv9pXAL/aVwC/2pdAv9qXwL/aF4A/2ddAP9nXgD/Z14A/2hfAP9nYAD/Zl8A/2VfAP9lXwD/ZWAA/2ZgAP9lYQD/ZGEA/2NhAP9jYQD/Y2EA/2RjAP9kYwD/aGcA/3RzAP99fAD/gYAA/4GAAP+BgAD/gYAA/4GAAP+BgAD/gYAA/4J+AP+JdgD/lGoA/5xiAP+bXwD/m18A/5pfAP+aXwD/mWAA/5lgAP+ZXwD/mV4A/5ldAP+YXQD/mF4A/5dfAP+WXwD/ll0C/5ZcAv+WXAL/llwC/5RdAv+UXQL/lFsC/5RaAv+TWgD/k1sA/5JcAP+RWwD/kVkA/5FZAP+RWgD/kFsA/49aAP+OWAL/jlgC/45ZAv+NWgL/jFgC/4xXAv+MVwL/i1gC/4pYAv+JVgX/iVYF/4lXBf+IWAX/hlYI/4ZVCP+GVgj/hlgI/4RWCP+DVQX/g1UF/4NXBf+CVgX/gFUF/4BVBf+AVwX/f1cC/35VBf9+VQX/flcF/31XBf97VQj/e1UI/3tXCv96Vwr/eFYK/3hWCP95Vwj/eFgI/3ZWBf92VgX/dlcF/3ZZBf90VwX/c1cF/3NXBf90WQX/clkF/3BYBf9wWAL/cVkC/3FbAv9vWgL/blkC/25ZAv9vWgL/b1wC/2xbAv9rWgL/a1sC/2xbAv9tXQL/alwC/2lcAv9pXAL/al0A/2peAP9pXgD/aF0A/2ddAP9nXgD/Z14A/2hfAP9nYAD/ZV8A/2VfAP9lXwD/ZmAA/2ZgAP9lYQD/ZGEA/2NhAP9jYQD/ZGMA/2hnAP90cwD/fHsA/4GAAP+BgAD/gYAA/4GAAP+BgAD/gYAA/4GAAP+BgAD/gn4A/4J+AP+JdgD/lGYA/5pfAP+aXwD/ml8A/5pgAP+ZYAD/mV8A/5leAP+ZXQD/mF0A/5hdAP+XXgD/l18A/5ZeAP+WXAD/llwA/5ZcAP+VXQD/lF4A/5RcAP+UWwD/lFoA/5NbAP+SXAD/klwA/5FaAP+RWQD/kVkA/5FaAP+PWwD/jlkA/45YAP+OWAD/jlkA/41aAP+MVwL/jFcC/4xYAv+LWQL/iVgC/4lWAv+JVgL/iVcF/4hYBf+GVgX/hlYI/4ZWCP+GWAj/hFYI/4NVBf+EVgX/g1gF/4JWBf+AVQX/gFUC/4BXAv9/VwL/flUC/35VAv9+VwX/fVcF/3tVCP97VQj/e1cI/3tYCP94Vgj/eFYI/3lXCP94WQj/dlYF/3ZWBf92VwL/dlkC/3RYAv9zVwL/c1cC/3NYAv9zWgL/cFgC/3BYAv9wWQL/cVoC/3BaAv9uWQL/blkC/25aAP9vWwD/bVsA/2taAP9rWwD/a1sA/21cAP9sXQD/aVwA/2lcAP9pXAD/al0A/2teAP9pXgD/Z10A/2ddAP9nXgD/aF8A/2hgAP9mYAD/ZV8A/2VfAP9lYAD/ZmAA/2ZhAP9lYQD/Y2EA/2NhAP9oZwD/dHMA/4GAAP+BgAD/gYAA/4GAAP+BgAD/gYAA/w=='),s=>s.charCodeAt(0)),128,128,T.RGBAFormat,T.UnsignedByteType)
 opticsMap148.magFilter=opticsMap148.minFilter=T.LinearFilter
 opticsMap148.needsUpdate=true
 const axScale148=[1.0017489,[0.0,0.16770577,0.39079422,0.62572646,0.82896376,0.95696735,0.99570704,1.0249629,1.0528466,1.0793909,1.1046286,1.1285925,1.1513155,1.1728303,1.1931698,1.2123668,1.2304541,1.2474644,1.2634306,1.2783856,1.292362,1.3053929,1.3175107,1.3287486,1.3391391,1.3487154,1.35751,1.3655556,1.3728852,1.3795319,1.385528,1.3909063,1.3957002,1.3999419,1.4036646,1.4069009,1.4096835,1.4120456,1.4140196,1.4156384,1.4169351,1.4179423,1.4186927,1.4192193,1.4195547,1.419732,1.4197838]],axAlpha148=[1,[1.0,0.99998426,0.9999318,0.99983484,0.9996856,0.99947613,0.9991987,0.99884546,0.9984086,0.99788034,0.9972528,0.9965182,0.9956687,0.99469644,0.9935937,0.9923526,0.9909653,0.989424,0.9877209,0.9858481,0.9837979,0.98156244,0.97913384,0.9765043,0.97366613,0.97061133,0.9673321,0.96382076,0.9600694,0.9560702,0.95181525,0.9472969,0.94250727,0.9374385,0.9320828,0.92643225,0.92047924,0.91421574,0.90763414,0.90072644,0.89348483,0.8859016,0.87796885,0.86967874,0.86102366,0.85199547,0.8425865,0.83278894,0.82259506,0.8119969,0.80098665,0.78955644,0.77769864,0.7654053,0.7526686,0.7394808,0.725834,0.71172035,0.6971321,0.68206143,0.66650057,0.6504415,0.63387644,0.6167979,0.5991978,0.5810683,0.56240165,0.54318976,0.5234252,0.50310016,0.48220652,0.46073663,0.4386825,0.41603667,0.39279103,0.3689378,0.34446925,0.31937742,0.2936545,0.26729292,0.24028462,0.21262187,0.18429667,0.15530139,0.1256283,0.09526938,0.06421697,0.032463014,0.0]]
 const emitter148=[0,1].map(()=>({id:null,e:-1,at:new T.Vector3(),screen:new T.Vector3(),value:0}))
 const prev148=new T.Vector3(),tip148=new T.Vector3(),root148=new T.Vector3()
 let lastTime148=-1,lastAct148=null
 function project148(q,o,radius){
  o.copy(q).applyMatrix4(s.camera.matrixWorldInverse)
  const z=-o.z
  if(z<=s.camera.near){o.set(.5,.5,0);return false}
  o.applyMatrix4(s.camera.projectionMatrix)
  o.set(.5+.5*o.x,.5+.5*o.y,.5*s.camera.projectionMatrix.elements[5]*radius/z)
  return true
 }
 function radial148(unit,seq,slot,back=false){
  const clock=unit?.action,st=emitter148[slot],t=clock?.t
  st.value=0;st.screen.set(.5,.5,0)
  const dur=back?1:.7
  let start=-1
  for(const e of seq)if(t>=e&&t<e+dur)start=e
  if(start===-1){st.e=-1;return}
  if(st.id!==clock||st.e!==start||st.time>t){
   const q=unit.rig.pin('spine_02')
   st.id=clock;st.e=start;st.at.set(q.y,q.z+(back?0:100),-q.x)
  }
  st.time=t
  const phase=(t-start)/dur
  const radius=1000*look141(back?reverse141:front141,phase)
  if(project148(st.at,st.screen,radius)&&st.screen.z>.006)st.value=look141(back?fade141:alpha141,phase)
 }
 function update141(c,wave){
  const a=c?.p?.action,t=a?.t,u=mat.uniforms
  if(__TEST__){s.radial141=null;s.ax148=null}
  if(!c||s.eye>.01)return
  if(a?.name==='Storm'||a?.name==='Storm60'){
   radial148(c.p,blasts141,0)
   if(t<5)radial148(c.echo,[0.12539124],1)
   else radial148(c.p,pre141,1,true)
   const [x,y]=emitter148
   if(x.value<.001&&y.value<.001)return
   const post=s.surge?.post63
   if(post?.active){
    // An early key light can coexist with the air rings. The late volume
    // reads zPtable only for a signed advancing crest, which keeps priority.
    if((post.Front.y<-.0001&&post.Front.z>.0001)||u.zrEnabled69.value!==0)return
    u.zrEnabled69.value=-4
    u.zrFront69.value.copy(x.screen)
    u.zrColumn69.value.copy(y.screen)
    u.zrZenith69.value.set(x.value,y.value,t<5?1:-1)
   }else{
    u.zPFront.value.set(-3,-1,-2)
    u.zPVortex.value.copy(x.screen)
    u.zPFlow.value.copy(y.screen)
    u.zPZenith.value.set(x.value,y.value,t<5?1:-1)
   }
   u.zPtable.value=opticsMap148
   if(__TEST__)s.radial141=[t,x.e,...x.screen.toArray(),x.value,y.e,...y.screen.toArray(),y.value]
   return
  }
  if(s.surge?.post63?.active)return
  const swing=a?.name==='Heavy'&&t>1.79&&t<2.24
  if((!swing&&!(wave&&wave.age<1))||u.zrEnabled69.value!==0){lastAct148=null;return}
  u.zrEnabled69.value=-10
  const h=u.zrColumn69.value,v=u.zrVortex69.value,b=u.zrFlow69.value,loc=u.zrFront69.value,env=u.zrZenith69.value
  loc.set(.5,.5,0);env.set(0,0,0);v.set(0,0,0)
  if(swing){
   const bone=c.p.rig.bones[33].matrixWorld
   tip148.set(42.1278991699,5.42420082e-8,132.2054290771).applyMatrix4(bone)
   root148.setFromMatrixPosition(bone)
   const dt=t-lastTime148
   if(project148(tip148,b,42)&&project148(root148,h,11)){
    if(lastAct148===a&&dt>0&&dt<.14){
     const shutter=Math.min(.012/dt,.96),x=(b.x-prev148.x)*shutter,y=(b.y-prev148.y)*shutter
     const dist=Math.hypot(x*s.camera.aspect,y),k=.067/Math.max(.067,dist)
     v.set(x*k,y*k,Math.min(1,dist*63))
    }
    prev148.copy(b);lastAct148=a;lastTime148=t
   }else lastAct148=null
  }
  if(wave&&wave.age>=0&&wave.age<1){
   const q=wave.at
   if(project148(root148.set(q.y,q.z,-q.x),loc,1120*look141(axScale148,wave.age))){
    env.set(.5*look141(axAlpha148,.5*wave.age),wave.age,wave.amplitude)
    u.zPtable.value=opticsMap148
   }
  }
  if(__TEST__)s.ax148=[t,...loc.toArray(),...env.toArray(),...v.toArray(),...b.toArray()]
 }

 function draw(c){
  const crest104=c?.fx?.skid104?.wave?.()
  const wave104=crest104&&crest104.radius>6&&crest104.amplitude>.0001&&s.eye<.01?crest104:null
  if(s.quality===0&&!r.native&&!(c?.p?.action?.name==="Heavy"&&c.p.action.t>1.79&&c.p.action.t<2.24)&&!wave104&&!s.surge?.post63?.active&&!s.surge?.beam?.enabled){r.render(s.scene,s.camera);s.info={...r.info.render};return}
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
  // The storm volume exclusively owns these channels when active. A negative
  // pressure tag is reserved for the physical Heavy impact and cleared next draw.
  if(!projection63){
   const u104=mat.uniforms,tag104=u104.zPFront.value
   if(wave104&&!use69){
    const point104=wave104.at
    const x104=point104.y-m[12],y104=point104.z-m[13],z104=-point104.x-m[14]
    u104.zPVortex.value.set(-x104*m[8]-y104*m[9]-z104*m[10],
       x104*m[0]+y104*m[1]+z104*m[2],x104*m[4]+y104*m[5]+z104*m[6])
    u104.zPZenith.value.set(-m[9],m[1],m[5])
    const ax106=1+wave104.age
    u104.zPFlow.value.set(ax106*m[10],-ax106*m[2],-ax106*m[6])
    tag104.set(wave104.radius,2/f[0],-Math.min(1,wave104.amplitude)*(.73+.17*(1-Math.min(1,wave104.amplitude))))
   }else if(tag104.z<0)tag104.set(0,0,0)
  }
  update141(c,wave104)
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
  const tail109=fx.storm109?.carry?fx.storm109:null
  const source109=tail109?.source||fx.collapse
  const cast=tail109?.owner||c.p.action,series=cast?.name==='Storm'||cast?.name==='Storm60'
  const t=tail109?.tick??(series?cast.t:0),clock=c.time
  if(last>clock||series&&cast!==previous){hit=-Infinity}
  last=clock;previous=cast
  if(series&&source109?.pt && clock>=source109.at && source109.at>hit){
   touch.copy(source109.pt);hit=source109.at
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
  if(tail109)anchor.copy(tail109.eye)
  else bone(anchor,rig,series&&cue>=0&&cue<4.9?100:99)
  bone(stem,rig,6)
  project(focus,0,anchor)
  project(focus,2,hotNow?touch:tail109?tail109.eye:series?bone(a,rig,100):stem)
  const falling=cut(F,67,81)
  contact.copy(age>=0&&age<2.6?touch:series?c.p.p:c.e.p)
  cameraSpace(q.Vortex,contact,true)
  stem.z+=107;contact.z+=381
  cameraSpace(q.Column,stem.lerp(contact,falling),true)
  q.Cut.set(2/s.camera.projectionMatrix.elements[0],falling,F*.0333333)
  // Let the existing low haze recede after the main strike. A later
  // generic flash cannot borrow the sword-storm's stored ground anchor.
  const ownedImpact=fx.storm109?.owner===cast&&Math.abs((fx.storm109?.at??-Infinity)-hit)<.001
  const finish=(series&&ownedImpact) ? .11*span(age,.10,.46,1.90,2.38) : 0
  const density=finish>0 ? cl(power+finish) : power
  const fogTail=span(F,95,112,140,154)
  q.Density.set(density,finish>0?fogTail*cut(density,.002,.115):fogTail,hot)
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
  const yaw109=tail109?.yaw??c.p.yaw
  cameraSpace(q.Flow,axis.set(Math.cos(yaw109),Math.sin(yaw109),0),false)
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

