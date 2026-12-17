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
  uniforms:{scatterMap:{value:fireMap.texture},burst:{value:0},
   cuePosition:{value:new T.Vector4()},cueCurve:{value:new T.Vector4()},cueGrade:{value:new T.Vector4()},cueStrike:{value:new T.Vector4()},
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
    if(burst>.5)c=finishCast(c,distanceZ);
    }
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }
  `
 })
 const lens=new T.Mesh(new T.PlaneGeometry(2,2),mat)
 lens.frustumCulled=false;scene.add(lens)
 function draw(c){
  if(s.quality===0&&!r.native){r.render(s.scene,s.camera);s.info={...r.info.render};return}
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
  mat.uniforms.burst.value=cast?1:0
  if(cast){
   const u=mat.uniforms
   u.cuePosition.value.copy(surge.focus);u.cueCurve.value.copy(surge.tone)
   u.cueGrade.value.copy(surge.echo);u.cueStrike.value.copy(surge.power)
   if(fireMap.width!==Math.ceil(size.x/2)||fireMap.height!==Math.ceil(size.y/2))fireMap.setSize(Math.ceil(size.x/2),Math.ceil(size.y/2))
   firePass.uniforms.pitch.value.copy(u.invSize.value)
   lens.material=firePass
   r.setRenderTarget(fireMap);r.render(scene,camera);lens.material=mat
  }
  const layers=accumulate||s.eye>.01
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
