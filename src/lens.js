import * as T from 'three'
import {temporal} from './resolve.js'
import {marshAir} from './marsh-volume.js'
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
 let current=0,lastTime=0,lastMarsh=false
 const marshGrade={value:0}
 // Downsample only transient highlights. A half-resolution HDR pyramid avoids
 // a full-resolution multi-tap glare pass and remains independent of exposure.
 const fireMap=new T.WebGLRenderTarget(8,8,{type:T.HalfFloatType,
  format:T.RGBAFormat,depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
 const visibleLight187=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,format:T.RGBAFormat,depthBuffer:true,generateMipmaps:false})
 const depthQuad187=r.native?null:new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   uniforms:{z187:{value:target.depthTexture}},depthWrite:true,depthTest:true,depthFunc:T.AlwaysDepth,
   colorWrite:false,toneMapped:false,blending:T.NoBlending,
   vertexShader:`void main(){gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:`uniform highp sampler2D z187;
    void main(){
     ivec2 hi=textureSize(z187,0)-1,lo=ivec2(gl_FragCoord.xy)*2,e=min(hi,lo+ivec2(1));
     gl_FragDepth=min(min(texelFetch(z187,lo,0).x,texelFetch(z187,e,0).x),
                     min(texelFetch(z187,ivec2(e.x,lo.y),0).x,texelFetch(z187,ivec2(lo.x,e.y),0).x));
     gl_FragColor=vec4(0.);
    }`
 }))
 if(depthQuad187){depthQuad187.frustumCulled=false;depthQuad187.renderOrder=-1e6}
 else visibleLight187.depthOrigin187=target
 const localLight186=new T.Scene()
 localLight186.matrixWorldAutoUpdate=false
 localLight186.background=new T.Color(0)
 function gather186(o){
  if(o.visible===false)return
  const m=o.material
  if((o.isMesh||o.isPoints)&&m&&m.visible&&m.blending===T.AdditiveBlending&&(!o.isInstancedMesh||o.count>0)&&o.geometry.drawRange.count>0){
   localLight186.children.push(o)
   return
  }
  const kids=o.children
  for(let i=0;i<kids.length;i++)gather186(kids[i])
 }
 const firePass=new T.ShaderMaterial({
  depthWrite:false,depthTest:false,toneMapped:false,
  uniforms:{src:{value:visibleLight187.texture},pitch:{value:new T.Vector2()}},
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
  uniforms:{marshGrade,frame:{value:target.texture},history:{value:buffers[1].texture},dt:{value:0}},
  vertexShader:`varying vec2 at;
   void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`
   varying vec2 at;
   uniform sampler2D frame,history;
   uniform float marshGrade;
   uniform float dt;
   void main(){
    float weight=0.;vec3 total=vec3(0.);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
     vec2 uv=at+vec2(x,y)/48.;
     vec3 c=textureLod(frame,uv,0.).rgb;
     float y0=dot(c,vec3(.2126,.7152,.0722));if(marshGrade>.5)y0*=0.91000;
     float l=y0>=0.&&y0<500.?clamp(y0,.012,2.6):.18;
     float w=marshGrade>.5?max(0.,1.-4.*dot(uv-.5,uv-.5)):1.;
     weight+=w;
     total+=w*vec3(log2(l),smoothstep(.44,1.25,l),l);
    }
    total/=9.;weight/=9.;
    vec4 last=textureLod(history,vec2(.5),4.);
    vec3 prev=last.rgb/max(last.a,.0001);
    float speed=marshGrade>.5?(total.r>prev.r*weight?5.:3.):4.85;
    float gain=dt>=1.?1.:1.-exp(-dt*speed);
    gl_FragColor=vec4(dt>=1.?total:mix(prev*weight,total,gain),weight);
   }
  `
 })
 function measure(){
  const n=performance.now()*.001
  meter.uniforms.dt.value=lastTime>0&&lastMarsh===!!s.onMarsh?n-lastTime:1
  lastMarsh=!!s.onMarsh
  if(lastMarsh){const f=s.camera.projectionMatrix.elements;meter.uniforms.marshLens.value.set(s.camera.near,s.camera.far,1/f[0],1/f[5])}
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
  uniforms:{marshGrade,...uniforms63(buffers[0].texture),scatterMap:{value:fireMap.texture},burst:{value:0},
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
   uniform sampler2D shell181;
   float curve181(float u,float row,float scale){
    return dot(textureLod(shell181,vec2(u,(row+0.5)/256.0),0.0).gb,vec2(256.0,1.0))*(scale/257.0);
   }
   vec2 warp181(vec2 az181,float high181,float ax181,float mu181,float gap181,vec2 face181,vec2 uv181,vec2 pitch181,float fov181){

 float frame181=(clamp((ax181-1.0)*60.0,1.0,119.0)-0.5)/256.0;
 float dx181=curve181(frame181,0.0,2.0);
 float dy181=curve181(frame181,1.0,0.02);
 float dz181=curve181(frame181,2.0,1.0);
 float dw181=curve181(frame181,3.0,1.0);
 float opacity181=curve181(frame181,4.0,0.5);
 float uf181=fract(0.75-atan(az181.y,az181.x)*0.159154943092);
 float vf181=acos(clamp(high181,-1.0,1.0))*0.318309886184;
 float noise181=textureLod(shell181,vec2(uf181,vf181),0.0).r;
 float F181=max(1.0-mu181,0.0001);
 float A181=pow(F181,0.5+1.5*dx181);
 float B181=pow(F181,1.0-0.9*dw181);
 float C181=0.7*dz181-0.5;
 float roll181=max(0.0,1.0-mix(C181,1.0,B181));
 float depth181=clamp(gap181/mix(300.0,500.0,noise181),0.0,1.0);
 float weight181=(A181*(1.0+2.0*dy181)-2.0*dy181)*noise181*opacity181*2.0*roll181*roll181;
 float delta181=(1.1-1.0)*weight181*depth181*depth181*depth181;
 vec2 pixel181=floor(uv181/pitch181);
 float grain181=textureLod(shell181,(pixel181+vec2(0.5,0.5))/256.0,0.0).a;
 float seq181=pixel181.x+pixel181.y*2.0;
 float rand181=(grain181+seq181-5.0*floor(seq181/5.0))/6.0;
 float jitter181=abs(0.5*delta181);
 float magnitude181=(1.0+delta181)*mix(1.0+jitter181,1.0-jitter181,rand181)-1.0;
 vec2 offset181=face181*magnitude181;
 if(dot(offset181,offset181)<0.00001){return vec2(0.0,0.0);}
 return offset181*vec2(0.000230,-0.000230)*(2.0/(fov181*pitch181.x));
}

   uniform sampler2D mist167,marshGlow;
   uniform float marshGrade;
   float bias226(float ev){
    return -2.-1.5*clamp((ev+10.4)/5.1,0.,1.)+clamp((ev+5.3)/1.6,0.,1.)
     +clamp((ev+2.)/.9,0.,1.)+3.25*clamp((ev+1.1)/5.1,0.,1.);
   }
   vec3 look226(vec3 c){
    vec3 q=clamp(c,0.,1.)*15.;
    vec2 a=(q.rg+vec2(16.*floor(q.b)+.5,.5))/vec2(256.,16.);
    vec3 k=mix(textureLod(mist167,a,0.).rgb,textureLod(mist167,a+vec2(.0625,0.),0.).rgb,fract(q.b));
    return pow(max(mix(c,k,.35),vec3(0.)),vec3(1.06400));
   }
   vec3 grade226(vec3 c,vec2 uv,vec4 meter){
    float ev=meter.r/max(.0001,meter.a)-log2(.18);
    vec3 bloom226=textureLod(marshGlow,uv,0.).rgb*.50+textureLod(marshGlow,uv,1.5).rgb*.32+textureLod(marshGlow,uv,3.5).rgb*.18;
    c+=2.*.04*bloom226;
    c=mat3(.977485,.001576,.002782,-.033227,1.007525,.010018,-.005998,-.002208,1.111825)*c;
    c*=vec3(.802083,.891711,1.);
    float v=1.+.6*dot(uv-.5,uv-.5);
    return max(c,vec3(0.))*exp2(bias226(ev)-ev-0.18500*clamp(ev+1.6,-1.35,1.45)+(0.31494))/(v*v);
   }
   vec3 layer167(vec3 bg,vec3 o,vec3 ray,float z,vec3 C,vec3 U,vec3 V,vec3 N,vec3 tint,vec3 a,vec3 p){
    float denom=dot(ray,N);
    if(abs(denom)<0.000001)return bg;
    vec3 dr=o-C;
    float t=-dot(dr,N)/denom;
    if(t<=0. || t>=z)return bg;
    vec3 hit=dr+t*ray;
    vec2 st=vec2(dot(hit,U),dot(hit,V))+.5;
    if(any(lessThan(st,vec2(0.)))||any(greaterThan(st,vec2(1.))))return bg;
    vec4 data167=textureLod(mist167,st,0.);
    float opacity=clamp(clamp(data167.r*clamp((z-t)*a.x,0.,1.),0.,1.)*a.y,0.,1.)*clamp(t*a.z,0.,1.);
    vec3 c=tint*clamp(data167.g*p.x+p.y,0.,1.);
    return mix(bg,clamp(c,0.,1.)+c*p.z,opacity);
   }
   vec3 mountain167(vec3 rgb,float depth167,vec3 origin167,vec3 rd){
    if(depth167<9000.)return rgb;
    vec3 d167=vec3(-rd.z,rd.x,rd.y),c167=rgb;
  c167=layer167(c167,origin167,d167,depth167,vec3(180536.414,935470.075,214965.564),vec3(2.98410078e-06,-1.58798706e-06,4.10576461e-07),vec3(-6.34402468e-08,7.39997586e-07,3.32317805e-06),vec3(-0.481321699,-0.857492961,0.181756001),vec3(0.466841,0.466841,0.466841),vec3(0.000274335342,1.0,0.001),vec3(0.4,0.3,5.70354));
  c167=layer167(c167,origin167,d167,depth167,vec3(645485.01,1491.06592,271561.367),vec3(-4.80147817e-07,-2.43006942e-06,6.52049203e-07),vec3(-1.18880583e-07,8.17930391e-07,2.9607388e-06),vec3(-0.981512015,0.170704522,-0.0865686419),vec3(1.079574,1.2057915,1.5),vec3(4.28253273e-05,1.0,0.001),vec3(0.4,0.3,0.3));
  c167=layer167(c167,origin167,d167,depth167,vec3(366421.798,536081.758,63486.7276),vec3(3.00467441e-06,-1.10464483e-06,3.88832343e-07),vec3(-1.55043279e-07,6.86077373e-07,3.14718263e-06),vec3(-0.359948883,-0.915096474,0.181756001),vec3(0.335541969,0.412625354,0.466841),vec3(0.000274335342,1.0,0.001),vec3(0.4,0.3,8.45799));
  c167=layer167(c167,origin167,d167,depth167,vec3(323593.889,128143.18,58250.3834),vec3(2.64782005e-06,-6.06346409e-06,4.37122127e-07),vec3(-5.67776331e-07,3.26396456e-07,7.96679583e-06),vec3(-0.91405572,-0.402660794,-0.0486459243),vec3(10.78125,13.258005,15.0),vec3(6.27568835e-05,0.44,0.001),vec3(0.4,0.3,0.3));
  c167=layer167(c167,origin167,d167,depth167,vec3(245264.084,-227926.58,82361.777),vec3(4.07628539e-06,4.9607363e-06,-2.40807831e-06),vec3(-4.85683365e-07,-3.37517296e-06,-7.77513212e-06),vec3(-0.80210512,0.564472215,-0.194932024),vec3(4.84605112,5.34474121,5.69549892),vec3(0.000274335342,1.0,0.001),vec3(0.4,0.3,0.3));
  c167=layer167(c167,origin167,d167,depth167,vec3(267611.443,-146574.713,69347.4038),vec3(-2.64809671e-06,-4.31649652e-06,5.53365178e-07),vec3(3.83950333e-07,4.13498087e-07,5.06284237e-06),vec3(-0.850940289,0.524815265,0.0216693886),vec3(0.630208,0.847306,1.0),vec3(0.000274335342,1.0,0.001),vec3(0.4,0.3,0.3));
  c167=layer167(c167,origin167,d167,depth167,vec3(-115045.95,-134439.34,27356.7129),vec3(9.16364072e-06,2.92136963e-06,-8.44021764e-07),vec3(1.71510991e-06,-2.51737076e-06,9.90789675e-06),vec3(0.267985618,-0.921665646,-0.280563979),vec3(0.838542,0.933331,1.0),vec3(0.001,0.504,0.001),vec3(0.4,0.3,3.5));
  c167=layer167(c167,origin167,d167,depth167,vec3(-44496.821,-126799.748,36064.6523),vec3(-1.46313885e-05,-6.33519088e-06,-1.43892133e-06),vec3(8.64736812e-07,2.07340284e-06,-1.79215517e-05),vec3(0.402976204,-0.911163596,-0.0859713966),vec3(0.639268,0.681429,0.744792),vec3(0.000135836492,0.338667,0.001),vec3(0.4,0.3,6.331683));
  c167=layer167(c167,origin167,d167,depth167,vec3(-24900.9018,-132292.487,18292.4585),vec3(9.59370877e-06,6.83713277e-07,-8.44021764e-07),vec3(1.07478707e-06,-2.85019127e-06,9.90789675e-06),vec3(0.0436505932,-0.95884226,-0.280563979),vec3(0.639268,0.681429,0.744792),vec3(5.07162272e-05,0.402667,0.001),vec3(0.4,0.3,6.28284));
  c167=layer167(c167,origin167,d167,depth167,vec3(-102188.928,-81549.5624,5078.6202),vec3(1.811404e-05,-2.62004493e-06,-1.60612173e-06),vec3(9.02169126e-07,-6.14328217e-06,2.01962294e-05),vec3(-0.161724142,-0.946112655,-0.280563979),vec3(0.71875,0.883867,1.0),vec3(0.000274335342,0.2,0.001),vec3(0.4,0.3,2.510123));
  c167=layer167(c167,origin167,d167,depth167,vec3(-112760.966,27234.1858,-9204.994),vec3(6.22275835e-05,2.68709764e-05,8.23278889e-06),vec3(-1.23864623e-05,8.26849365e-06,6.66356353e-05),vec3(0.369466914,-0.911295208,0.181756001),vec3(0.585471015,0.672502027,0.779045),vec3(0.000274335342,1.0,0.001),vec3(0.4,0.3,0.0));
  c167=layer167(c167,origin167,d167,depth167,vec3(-104244.912,15232.6321,-13873.6052),vec3(5.31677622e-05,1.24586425e-05,1.67554584e-05),vec3(-1.67134236e-05,-2.08030472e-06,5.45812047e-05),vec3(0.219097049,-0.975244221,0.0299197614),vec3(0.335541969,0.412625354,0.466841),vec3(0.000274335342,1.0,0.001),vec3(0.4,0.3,0.0));
  c167=layer167(c167,origin167,d167,depth167,vec3(44136.0527,92580.8796,319.484021),vec3(-8.3867557e-06,9.43069931e-06,-4.85555465e-06),vec3(5.14995001e-06,-5.63978305e-06,-1.98491167e-05),vec3(-0.746119636,-0.665797299,-0.00440959208),vec3(8.00269881,10.7595186,12.698504),vec3(0.000274335342,1.0,0.001),vec3(0.4,0.3,0.3));
  c167=layer167(c167,origin167,d167,depth167,vec3(-92062.1157,-25827.2946,-10756.5379),vec3(1.68794323e-05,1.61842529e-05,5.27499855e-06),vec3(-3.15330379e-06,-9.33014142e-06,3.87160953e-05),vec3(0.705677721,-0.699759014,-0.11115879),vec3(2.586498,2.586498,2.586498),vec3(0.000274335342,1.0,0.001),vec3(0.4,0.3,0.3));
  c167=layer167(c167,origin167,d167,depth167,vec3(15930.5889,-70659.5043,33160.9486),vec3(1.59580359e-05,8.93728599e-06,-4.12140499e-06),vec3(-3.25290565e-06,-4.67504268e-06,-2.27330677e-05),vec3(-0.506244367,0.856141535,-0.103625832),vec3(1.10124597,1.15683233,1.37298182),vec3(0.000226609277,0.765333,0.001),vec3(0.4,0.3,0.3));
  c167=layer167(c167,origin167,d167,depth167,vec3(66258.1273,-26874.9023,16359.3007),vec3(6.9657251e-07,1.34019419e-05,-1.65979303e-06),vec3(-2.02661189e-06,-2.30106571e-06,-1.94303931e-05),vec3(-0.993343862,0.0635291917,0.0960833692),vec3(0.65632,0.830033,1.0),vec3(5.28929984e-05,0.712,0.001),vec3(0.4,0.3,0.3));
  c167=layer167(c167,origin167,d167,depth167,vec3(51777.1212,-38254.5467,12289.7803),vec3(1.10285746e-05,1.57637627e-05,-1.45938592e-06),vec3(1.21446372e-06,-3.12302157e-06,-2.45560593e-05),vec3(-0.819061798,0.562653515,-0.112066023),vec3(0.5041664,0.6778448,0.8),vec3(0.001,0.5,0.001),vec3(0.4,0.3,0.3));
  c167=layer167(c167,origin167,d167,depth167,vec3(19611.1972,-46889.9158,2335.96615),vec3(-1.22137225e-05,-1.04092078e-05,5.32035531e-06),vec3(6.97899882e-06,1.03241997e-06,1.80413193e-05),vec3(-0.590178489,0.7861846,0.183311555),vec3(0.703745081,0.946175595,1.116687),vec3(0.001,0.8,0.001),vec3(0.4,0.3,0.3));
 return c167;
}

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
   vec2 step113=warp181(dir106,rise113/radius104,axisLen106,mu113,gap113,shell113.yz*(side113/radius104),uv104,invSize,ratio104.x);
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
    if(marshGrade>.5){
     c=grade226(c,at,textureLod(exposureStats,vec2(.5),4.));
    }else{
    c=mountain167(c,distanceZ,station,viewBasis*vec3(2.*at-1.,1.));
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
    }
    if(burst>1.5)c=zpBloom(c);else if(burst>.5)c=finishCast(c,distanceZ);
    }
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>

    // Display-space adjustment on lit surfaces, once, after ACES. No HUD or sky.
    if(marshGrade>.5){
     if(passId!=1)gl_FragColor.rgb=look226(gl_FragColor.rgb);
    }else if(passId!=1 && distanceZ<29500.0){
      vec3 day153=gl_FragColor.rgb;
      float key153=dot(day153,vec3(0.2126,0.7152,0.0722));
      float mask153=1.0-smoothstep(11200.0,29500.0,distanceZ);
      float light153=smoothstep(0.587,0.702,key153)*(1.0-smoothstep(0.86,0.984,key153));
      float shade153=smoothstep(0.06,0.35,key153)*(1.0-smoothstep(0.515,0.673,key153));
      vec3 cool153=day153*mix(vec3(1.0),vec3(0.911,0.964,1.024),shade153);
      vec3 lit153=mix(vec3(key153),day153,0.9025)*1.05;
      gl_FragColor.rgb=mix(day153,mix(mix(vec3(dot(cool153,vec3(0.2126,0.7152,0.0722))),cool153,1.0-0.07*shade153),lit153,light153),mask153)*(1.0-0.07*mask153*smoothstep(0.674,0.797,key153)*(1.0-smoothstep(0.037,0.077,day153.b-day153.r))*(1.0-smoothstep(0.986,1.0,key153)));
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


 // Lens-only source fields for the impact dome. Independent of the floor crest.
 const shell181=(()=>{
  const src=Uint8Array.from(atob('ZWRiYWBgX19YWFdVVlNSUVBOTk1MS0tLSklJSUlISEhJSUpKTExMT01OUVJSV1lcXV9jZWVpbG5yd3t9goaJjJGVmp2hp6musLW5u8HDxsbLz8/R1dXZ2dnb29vb29vc29vb29nV1tbT0s/Qy8vIx8TEwL+9vLe2sbGwrKqppqWjoZ+bm5qZl5aVlJOUk5GRk5OTk5OTlZWYmJibnJygoKWlp6erq7GxtLS6usDAxMTJyc/P0djZ2d3d4uLl5Orq7Ozs7vHw8PLx8PLw8O7t7Ozr6Obj497c29bUz83JxcC+urizr6uppaCempiTkIuKhoSCf316d3ZycG5sbGhpZWhnZWRlX19fXVxZWVdWVFJSUE5PTUxNTUxLS0xLS0pKSUlKSkxMT09PT1FUVlhaXF9gY2Vmam5vc3h8foKFiY6Tlpqdo6eprrC1ub6/w8bIzMzQ0dTU2Nja2tvb29vc3Nvb29vZ2dbW1NTR0c3NysnGxsLAvr65ubWysLCsq6enpaOinp2bnJmZmJeWlZWUlJSUlpWWlZeXmpqcnJ6eoaGmpqiorKyxsbW1u7vAwMTEycnOztLY2Njd3eLi5eXq6uzs7+/x8fPy8/Lz8vLx7u3u7Ovp5uPi4dvZ1tPNy8nEwr69trKvq6eloJyal5OQjYmHhoKBfXt5eHRycG9sbWltamhnZWVlX2FfXFxcW1lYVVVTUlFQTk5OTk5NTk5OTk5OTk5MT09PUVJUV1hZW11gYmRmaGtvcHV6fICEh4qQk5aanaOmqq6ytLm+v8HEyszM0dHU1NjX2trb29vb293b29vb2dnW19TU0tHO0MzMyMjEwsC/vbu4tbSyrq2pqKelo6KfnZ2cmpqZmJeXlpWVmJeWmJiZmZuanZ2fn6Ojpqapqa2usbK2tru7wMDFxcnJzs7T2NjY3t7i4ubl6urs7O/v8fHz8/Tz9fPz8/Lv7+7s6+bm4+Hd2tfU0c7Mx8TAvbm2sq+qqKWgnJuVlJCMiYiEhIF/fX14d3VzcW9tbm1ramVlZWViYmBeXFpZWVhWVlVTU1JRT09PTk5OTk5OTk5OT09PT1NUVlhZWlteX2JlZ2lscHF1en2AhIeKjpOXmp2jpqqtsrS5vL/BxMfMzc3R09PX19rb29vb29vb29vb29nZ2dfW1tPT0M/NzcjJxsTCwb6+uLi2srCvrKqpp6Ojn5+enZybmpmYmJiYmJiXl5mYmpqbnZ2doaGkpKenqqqurbKytra8vMDAxcXJyc7O09fY2N/e4uLm5urq7PDv7/L09PP19Pb19vT08vDv7uvp5+Xi3d3a19PQzMnGw8C9uLSyrKqopaCdl5WSkI6MiIeEgn9/fXt3dXVyb3NybmxtamhmZ2RjYWNhX15bW1lYVlZVVVJSUlJQUFBRT1BQUVJUVFhWWFlcXF5fYmRlZmhsbnB0d3t8f4WIi4+TlpqcoaaorLCyuLy+wMTGy8vPz9PT1tfY2dva29vb29vb29vb29jY19fU1NHRzs7KycfHwsLAvry6uLSysK+uqqmopqSjoZ+em5ubm5uampqZmZqampubnp2dn6GkpKOlqamprrGxsba2u7zAwMbGycnQ0dPT2dnf4OHm5uvs7O7u8vL19fb29vb39vb19PTx8O/u6+rn5uTf3NrX1NHNycXCwLy4tLCuqqaloZ6bmZOTkY6KiIeEhIF/fnt5d3V3dXJwb21ta2lnZWVjYWFgYF1cW1lZWFZWVlVUVFRTUlNVVFVUVVVYV1hbXF1fYGJkZmdqa25xdXh7fYCFiIuPk5eanKKmqaywsri6vsLExsnKzs7R0dXV19jZ2tra29vb29vb29vZ2dfX1dXT0s7PzMzJycXEwcC+vLm3s7Kxr6yrqaempKOin56enJydnJubm5uam5ucnJ6enqCioqWlpqapqa6usbG2tru7wMDFxcnJz9DU1NnZ3t/f5ebp6+zu7vLy9PX29vf39/f39fX09fHw7+7s6ufm49/b2dfSz83JxcK/vLiysa2pp6agnpuYlZSRkIyJh4mCgX9+e3x4eXd3dXNxb21samhnZmRkY2FhX15cW1paV1hXVVVVVVRWVlVVVVdWWFdbW1xdX2FjZGZnamxtcXV3e3+ChYiKj5GWmp2jpaersLG1uLy/wcPJyczN0dDU1dbX2Nna2tvb29vb29vb2dnX19XV09PP0M3NysrHx8LBvr67ubezsbGurKmppqako6Gin56dnZ2cnJybm5ybnZ2enp6ho6KlpqeoqqqurrKytra7u8DAxMXJyc7O1NTZ2d7e3+Xm6err7u7y8vT19vb39/j39/f29PX08+/u7evp5uPj39vY1tHNy8jEwb67trOxrKeopaKbmpiYkpKQjIuJh4Z/gX99fH97e3l1dXNvbm5qamhmZWRjYmFhX19cXFpaWlpXWFhXV1dYWFhZV1lbW1xcXV9iZGVmZ2tsbnF2eXt+goWIi4+RlpqboaWnq66xtbi8v8DEx8fLzM/P1NPV1tjX2dnZ29vb29vb29ra19fW1tXU0dDOzsvKyMjEwsLAvru4t7Oyrq6sqqmnpqSjo6Ggnp6dnZ2dnJydnZ6en5+fo6SkpKaoqKirrq6usra2urrAwMTEycnNzdXV2dnd3t7k5ujp6u7u8vL09vb2+Pf5+Pj39vb29PTz8e/t7Ojm5OPd29jW0c3KycTBvru4tbGuq6aloZ+cmZaVk5COiYiHhoSEgn+CgH59fHp5eHNwb25tamhoZmVlY2FiYF9dXF1aXFtaWlpaWltcXFxcXV1eYWFhY2VmZ2lrbW9ydnh8foGEiIqOkZSYm56ipaqsr7O2uL6/wMPHyMrNzdHR1NXW19fa2tra2tvb29rZ2dfX19fV1dLSz8/MzMrJxsXBwL6+u7m2tLOwrayqqqiopqWjpKCenp6enp2enZ2enp+hoaGlpaWmqKmqq66vsrK0trq8v7/BxMfKzdDT1dfY3d/i4+bo6uzv8PLz9fb3+Pr6+vr6+vr6+Pb29PTx7ezr6Ofk4d7a19TQzsvIxMHAvLa0srCsqaekop+bmpmWlJGQjo6KiYaFhYKAfoF7enh2dnNvbm1raGZlZWRjY2BgX15eXFtbW1paW1pcXFxcXl1dYWFhYmVlZWhqa21vcnZ5e36BhIiKjJGUmJueoqWoq66xtri7v8DDxcjMzMzQ0NDV1tfW19nZ2dna2tvb2tnZ19fX1dbT09DQzs3LycfGwsHAvr27uLS1sbCwrKuoqKempKSjoaGfn56fn56fn5+goaKipaWmpqioqqqurrGxtLW5u76/wMPHyczO0tTX19ve4OPm5+nr7fDy8vT29/j5+vr6+vr6+vj29fT08e3t6+nn5eLf3NrW1NDOycfEwL29trS0rquopqSinZ+al5SZkI+Oi4mHhYiHhoOBgH95fHl2dHNwbm1saWhnZWRjY2FhYF9gX19eXF1bXFxcXl9dYWFhYWRkZWdoamxtcHN2eXt+gYOFiIyQkpeZnaClp6mrsLK2uL2+wMLFyMrKzs/Q0tTW1tbY2NjY2drZ2dnZ2NjY19bW09PS0c/OzMzIyMXCwMC/vbq3trSxsa+sqqiopqWlpaSko6CgoKChoKCgoaGioqWlpqanp6mpq62wsLO2ubq9v7/CxcjIzNHS1dfb3N7h5Obo6+3u8PH09fb3+Pn6+vr7+/r6+fn49/Xy8e/t6ubl4t7d2dbU0s7Kx8S/vru2tbKuq6qop6WioJ2XmZiWjpGQjo2MiomGgoGAf358eXh2c3FubWxraWdnZmZkYmFhYF9fXl9gXV9cXl5fYWFhYWRkZGVoaGpsbXB0dnl7fYGChYiMjpKVl5udoqWpq7CxtLi6vsDCxcjJyc3N0NHS1NXV1dfX19nZ2dnZ2djX19fX19TU09PPz8zMysjHxcLBv767uLe1sbGvraurqaimpqWlpaOhoaCgo6GgoqKioqKlpaWmp6epqaurr6+wtLe3u72/wcTHyM7O0dXW2dve4OTm6Onr7e/w8/X29/j5+fr8+/v6+vn5+Pf18vLw7ezo5uXh3d3Z19PPzsrHwsG/vLi0sa6rqaimo6GfnZmYl5WSkY+NkY6NiYiGhICBf318eHZ1c29ubmtqamZmZWRkY2FhYWFgYWFhYGFgYWBhYmNlZWVmZ2lqa25udHV5en1/gYSHio2QlJWbnKClp6issLC1t7y9v8HFx8vLys3O0NLT1NXX19fX19nZ2dnY2NjX1tfV1dPR0c/NzczKx8bEwr++vLu5trOysa+trKupp6empaWlo6OjoqKioaKhoqKjpKSlpaenp6eqra6xsLO2t7q9v8HExsnLzdDU1tnc3eHi5Ofp6+3v8PP29vb4+vr7/Pz8/fz7+vr49vX18e/v7efn4+Lf29fV0s7OycbCwL+8uLaysLCtq6inpqWgnJyZmJaUkpSRkI2OiomEhIF/fXx6eHZ0cm9ubGxqaGdnZWZlYmNhYWFhYmBhYGFhYWJjZWVlZmdoa2xubnJzeHh9fYCEhoiLj5CVmZucoaeoqa6wtLW6vb/Aw8bGysnNzs7S0dTU1dbW1tbZ2dnZ2djY2NfW1tbU09LPzc3LysjGxcTAv768u7i0tLKwr6yrqqiopqalpaSjo6KioqGioqKio6SkpaWlqKioqautsLKxtLW4vL6+wsPGyszP0dTW2tze4eLl5+vt7vDz9vb2+Pn6/Pz8/f38+/r6+Pb19PLv7uzq5+fj4t3b2dXS0M3JycTCwL26uLSysKywqKalpKKgnJ2bmZeYlJSQkI6LiYiGg4J/fHp4dnVzcG5ua2tpaGdlZWVjY2JhYmJhYWBhYWFiY2VlZWZnaGtsbm5ycnZ3e31/gYWIio2QlJWZm5+ipaiprrKytrq8vr/DxMnJysvMzs/Q0tPV1tXV1tbW19fX19fX1tbV1NTTz8/PzsvJx8bEw8DAvLu4t7SzsbCvq6qpp6empaWkpKOioqKhoqGioqKkpKSkpaWmqKmpq62xsbO1uLq8vr/CxsfLzNDT1tfb3eDi5Ofr7e7w8vT29vj5+fv8/Pz9/P37+vr59/b08vHx7evn5uTf3dvY1tLPzcvFxMPAvry6trOwsbCtpqeko6OhnZuZm5iXlJOQkIuKiISDg398fHl2dXNwbmxsamppZmZlZWVjYWJiYWJhYmFiY2NlZWVmZ2lpbG5tcHJ2dnp7foGDhoqLj5CXmJufoaWmqayvsrW4ury/wcLCyMnLzM3P0NLT1dXV1dXW1tfX19fX19bW1tbU09HPzs7MycfGxMPAv727ubi2s7GwrayqqainpqalpKOjoqKioaKhoqKioqOjpKWlpqaoqausrrGys7a4ury+wcPHyczO0NTW2dvf4eTn6uzt7/D09vb4+fn6/Pz8/f7++/r69/f28/Lx8O3s6ebm4t/d29jW0dDNy8fGw8C+vLq2s7Gxr6yrqaempqSfnKKdnJqXlZSQjoqIhoWDgX98eXh3dHFwbW1saWhmZmZmZmZlZWNjY2NiY2NkZWVlZWZoaGltbXBwc3Z4e36BgoKGioyOkZWXmZ2fpaeprK6wtLa4vL7AwcTFx8jLzM3O0NHT1NPV1dbW1tbX19bX19fU1NTT0M/PzMzHx8fEwb+/vru5t7WysrGwrKupqKiopaSko6OioqGhoaOfoKChoaOjpKWmp6ioqauvsbKztrm6vr/AxMjJzc7R1djb3N7i5eXq6+zw8fPz9vj5+fz8/P3+/fz8/Pr5+fj09PTs7Ozs4+Pj4tza2NfS0M3MysbFxcG/vbq5trWxsa+tq6mopqakop2cmpmVkpGOioiJhISBfnx6d3d0cXBubWxrZ2dmZ2ZlZWVjY2NkYmNjZGVlZWVmaGhpbGxvb3J2d3h9fYGBhIiKjpGTl5mbnaOlqauur7K2uLq9v8DDxMbIysvMzdDQ0dLS1NTV1tXW1tfW1tbX1NTV0tDPz83NzMfHxMK/v7+8ubi2s7Kxr66rqqmnqKakpKSjoqGgoZ+fn6CfoKKioqOjpKWmpqmprLCxsbO2uLu+v8LFyMvO0dLU2Nne4OTl5+vs7fHz8/b2+fn6/P39/fz8/Pv7+fj39/T08uzt7ejk5OTf3dzY1dPRzszLyMbDwb+8vLm4trawrqyuqKempqWin5yamZaTkY+NioeFg4F+fXp4dnNycG9sa2lpZmdmZWVlY2NkZGNjY2RlZWVlZmZpaWtrbm9wc3Z3e3yAgYOFioqNkJSVmZueoaSoqayvsbO2ubq+wL/DxcfIyszMz8/P0dLU1NTV1tbW1tbW1tXT09LQ0M/NzMvHx8bDwb++vLm5trKysa+uq6upp6empKSjo6GhoaGfn56enp+goaKhoqOkpaaop6msr7Cytba5vb/AwsXJy87R1NjZ3ODh5efp7O3u8vT29/n5+vv8/v39/fz7+/v69/f39PLy7u7p6ebl4eDc29fV09HOzcrIx8TBv8C+u7q3tbKtr66spqqopqShnpyZl5WRkY2JiIWEgX59enl2dXFvb2xramdoZmVlZWNkZGRjY2NkZWVlZWZmZmpqam1tcHJ0d3p6eoCAg4eIi4+QlZeZnZ+ipqiprK+ytbe5vL6/wcPFx8nKzM7Ozs7R09PU1dXV1dbW1tbU1NPT0NDNz8zKycfEw8LAvby6uba1sbGvrqyqqKenpaWjo6OfoJ+fnZ6dnp6enZ6fn6Cho6SkpaanqauusLGzt7m9v8DExcnLz9HU19ne4eXn6Ont7/Dz9vf4+vr7/f79/fz8+/v6+vf39vby8vLu6urq5uTj4N7a2dfU0M/Py8rJxMHDwL69uLezsrCuraqvq6mmo6Gfm5qYlJKPjYqHhIOAfnx4eHhycW5tbW1pamdmZWVlZGRkY2JiYmNkZGRmZWZmaGtra21vcXR2eHp9gICEh4uLj5GTlJebnqOmqKqsrbGztbq8vL+/wcTFxsjJzM3NztHR0tPT1NXU1dXV1dXT09HQzs7Ny8rJxsbBwb+9vLq3tLOxsK6qqqmopqalpaShoaCenp2dnJ2dnZydnJ2enp+hpKSlpqiprLCwsrS2ubzAwMTGysvO0dXX293d5OXm7Ozt7vT09fb4+vr6/Pz8/Pz8/Pz6+fj39/Py8uvr6+vl5OPh3NvZ2NXT0M7OzMvIxcTAv8C+u7m1tLKvsa2rp6eko5+bmpeUkY+LiYWEg4B9fHh4dXFxbW1tampnZmZlZWRkY2JiYmJiYmRjZWVmZmhoamptbnBxdXd5fH2AgoWJiYuOk5aYm5ygo6aoqqyvsbO3ury+vr/DxMbIx8vMzc3P0dHR0tPT1NTU09TT09LR0M7NzcvKx8bGwcG+vry5t7SzsbCtrKmpqKampaShoKGfnZ2dnZubm5ucnZycnZ2dnqGho6Smp6msra+ztLa6vb/AxMfKzNHR1dna3d/l5ubs7e7w9PX2+Pj6+vz8/Pz8/Pz7+vj39vb28fHv6+vr6Obl49/d29rY1dPR0M7MysjFxMDBv766uLe0sbOxrqyop6Wjn5uZl5SRjouIhoWCf315eXZ1cm9tbWpqZ2dmZWRkY2NiYmJiYmJjY2RkZWVnZ2lpbG1ub3F0d3l6fn+BhIeJio6RlZeZm52ho6Wnq62vsLO2uLu9v8DCw8bIycrMzc7P0NDR0dPS0tLR0dHR0NDNzczKysjGxsHAvry6uLe1s7GvrqyqqaimpqSioZ6enp2dnJubm5qampqampubnJyenaCio6Wnqaqsr7KzuLm9v8DDx8rOz9PX2d3e4Obm6O3u8PH19vj4+Pr8/Pz8/Pz8+/v5+Pj19fXw7+/r6+no5+Th4N7c29nW1dPR0M3MysrIxcLAv7y6uba1srCwq6qnpaKfnJmVk5KOioiGg4J/fXl4dnJwbW1ra2dnZWVkZGNjYmJiYmJiYmNjY2VlZmZmZ2prbG1xcnR3eXt+f4SFh4eKjpGTl5qbnqOkpqmrr7Cztre6u76/wcTFxsjJy8zNzs/P0NHS0tLS0dHR0dHOzc3MycjHxsbBwL69uri5tbOxr66rqqmop6WjoqGenp2cm5uampqYmJmYmJiZmZqbm5ydnaKjpaenqqyvsrS4uLy/wsbJzM/R1djd3+Di5ujo7vDx8vb4+Pj4/Pz8/Pz8+/v7+Pj49fX18+/v7+vs6ujn4+Ph39za2dbU0tHOzMzKysfFwsC/vLq3ure1sbCtqaeko5ycl5WSkIyKhoSBgX19d3Z0cG9ubGxpaGdmZWVjYmFhYGBhYWJiYmJkZGVlZWVnampqbXFycXV5enyCgoKCiI2QkZOWmpqdoKKlqKqrr7CytLi5u76/wMPDxsnKysvMz87Pz9DR0dDQ0dHNzc3Ny8nJyMbEwsC+vLq6trSzsa+uqqqopqalo6Cgn52dmpqZmJeXl5aWl5aYmJeYmZibnJyenqOlpaerrK6ytbW6vL/BxsfLzdHT19na3OLk5efs7e7v9PT19ff7+vn7+/v7+/n4+Pr39/fz7+/v6+jo6OXk4uLd29rZ2NXV0tHRzczLyMbEw8C+u766trWxr6yrpqSfnpqXlJOOjImHg4J9fXl3dXJubW1raWdnZmVkYmFhYWBgYGBhYWBgYmJiZGVkZmdpaWxscHBydXd6fICBgYeHi4yRlJaam52go6WmqquusrS2uLm7vr/AwcPHyMnKy8zOzs7Oz8/Pz8/Nzc3NzcrJycfFxMLAvr26uba1srCurKmqp6ajo6Ken5ybm5mZmJeWlZaVlJSSlJSUlZWWmJqanJ2eoaOlqKiqrrGxt7m7v8DHyMvM0dHZ2tzd5Obn6O3v7/D19fb39/r4+/v7+/v6+fj59/f38/Pv7+zs6enm5uTj4d/c29rY19XT0dHOzMvIx8TDwL2/vLi2s7CurKilop+bmJWUkI6JiIWCf356eHVxbm5ta2hnZmVkZGJhYWFgYGBgYGBgYGFhYWFjZGZmZmhramttcnR2d3t6gICGhoaIio+SlJmanJ+ho6epra6wsrW3uby+vsHCxMfHyMrLzM3Nzc7Oz83Nzc3NzMvKycfGxcTAwL28ubm2tbKwraypqaelo6KhnpybmpqYmJaVlJSTk5OSkpKSkpKUk5aXmJianJ6goqamqaqvsbS3uL2+w8bIzM7R09rc3d/m5+np7/Dw8fX29/f5+Pv7+/v6+vj4+Pf39/Pz7+/u7erq5+fm5eLh3t7b2tnX1dPS0c/MysfGw8K/wb67uLWzsa6pp6WinZuZlZGQi4mGhIB/e3h3c29ubGpoZmVlZGRhYWFhYGBgX19fX19gYGFhYWNlZWVlaWlqaW5vcnN5eXl/hISEhIqNkJKVl5qen6Olp6mqra6ysrW3vL2+wMLExcfIyMrKzM3Mzc3Nzc3NzcrKycfHxsTCv769vLm2tbOyrqyrqKinpaOinp2dmZmZlpaUk5GRkZGRkY+PkZGRkZGTk5WXl5mbnZ2ipKepq66wsri6vMDCxsrO0tPV3N7f4efp6erv8PHy9vf39/f3+Pr7+vj49/f39/fz8/Pv7+/v6+rp6Obm5OLg3Nzb2djW09PRzszKycbEwcK/vb23trGtqqmmpKGcmZeRj42KhoSBf3x5d3Vxb2xsaWhmZmRjYmFhYF5dXV1cXFxdXV1eYWBgY2NjY2VoaGhsb29vc3l4eX2CgoKGjIyMj5GVmZudoaOkp6irra+xtLa4u76/wMHDxsbHyMnKy8vKysvLysvJyMfGxcPBwL++vLq3trOysK2rqaimpaOhnpubmZmWlpOUkZKQkI6Njo2LjIyMjo6OkJGSk5OVl5mbnaCipaepra+ztrq8vcDFx8vP09Pb29zc5OXl5u7u7u7z8/X29/f39/v6+Pj39/f39/Pz8+/v7+vt7ejm5uTj4uDg3dza2NbU0tHQzs3Kx8bEwL+9ure0r6yqp6WinJuYk5GOioeEgX98end1cW5tbGhnZmVjYmFgYGBeXVxcXFtbW1xcXF1fX2BiYmJkZGdna2ttbnJyd3Z9fIGAhISLio+Rk5eZmZ2fo6anqqqtsbO0t7q7vr/AwcPFxsbHycrKycrKy8jIyMjGxcPCwb++vry6trWysbCtq6iopaWjoJ2bm5mYlpaTkpGQkI6MjIuKi4uLi4uLjI6OkJGSkZOXmZudn6Okp6qrsbG2uLu9w8bJzdDS09vc3N/l5ebo7u7u7/T19vf39/f6+Pf39/f29vb18/Pv7+/t7e3p6efl5OPh4N7d2tnX1tXS0c7NzMnHx8TAv7u4trKwrKmno52cmZWTj4uHhYF/fHp3dHBubWtoZmVlYmJhYF5dXFtbW1pbWlpZXFxcW11fX2FhY2NjZ2loaWxwcHB1enp6f4KCgoiJjY+SlZeZnZ+ipKapqayusrS3t7q8vsC/wsXFxcbHx8bHx8fHx8bHxcTCwr+/vru5t7WzsbGvrKmnpqWjoJ2dmpqYlZOTkJCPjYuMioqIiYiHiIiJiYqKi4yNjpGRk5WYm5ufoqSmqK6xtLS5vcDDxsvNzdPU3Nzf3+bm6Oju7u/w8ff39/f39/f39/f39vX19PPz7+/v7u3t6+ro5+bj4uLg39va29nW09PRz83LyMjFwb+9ure0sa+qqKSfnZuXk5CMioaEf3t5eHRwbWxqZ2ZlZGJhYGBdXFtaW1pZWVlZWVlaWlpaXV1dYWJiYmJnZmdnb29vb3h4eHiBgYGBiImNkJGUl5qbnZ+ipaeprK6xsrS2uby9v7+/wcTExcbGxsbHx8fExMPCwb++vru5t7W0srCurKqop6Wkop6dm5mZlpWRkY+OjIyJiYiGhoeFhYSGhoeGhoeIioqMjpGRk5eZm52gpaaprLCwtrm9wMLGy8vU1NXd39/f5ujo6O7w8PHz8/Pz8/f39/f29vX18/Pz8+/v7+/t7ezs6+jm5uPj4uDc29zb2NbU08/PzcrHxcLBv722s7CsqaejoZyblpKQjIqGg4J9end1cW9tamdmZWNiYGBcW1tbWlhYV1dXV1dXWVhYWFtbW1thYWFhY2VlZWhtbW1wdXZ3f3+AgIOGiYyOkZOXmZucn6Kkp6mrrrCwtLa4u72+v8DAwcTExcXExMTEwsLCv7+/vLu5uLW0srGwrauop6aio5+dnJmXlZWSkI6MjImJiIeFhISEhISEhISEhIaGh4iIiYuMjpKTlZibnaGjpairr7G0ur7AwcLDz8/Pz9vb29vk5OTk6+zt7+/w8fL19fTz9fT19fPz8vLt7e3t7e3t7enm5eXl5eHf397c3NnY1dXQzszMycfDwr++uLWxr6uppaGcm5aTkYyKhoKBfXp3dHBubGlnZWViYWBeXFtaWVlXVlZWVVZWVlVXV1dXWlpaXF5eXmJiZGRnZ2trb29zdHl9fX2ChYaJjI6QkZWYmZyfoqSnqautrrGztbi4u72+v7+/wL/BwcK/v7++vr++vru5ube1srKvrKuop6ajoaCem5mZlZOSkI2Mi4mIhoWFg4OCgoCCgICAgoKChISEhYeHiYmNjZKUmJqbnaKlqKyusbO4t8HCw8bPz8/S29vb3eTk5Ofs7u/w8fLz8/Tz8vPy9PPy8fHx7e3t7e3t7e3q6eXl5eXi4ODf3dza2NbV0tDNzMvIxMPAv7q2srGsqaajnZyXlZKMioaCgXx5d3RvbmtpZmVkYmBfXVtaWVdXVlVVVFRUVFRUVFRVVlZYWFpaXV1hYWBkZ2dmaW1tbXB2dXt7foCDhYqKjJCRlJiZnJ2go6Wnq6uusbG1t7e4ur6/vr++v7/BwL+/vr69vLm5ubazs7GvrqqpqKWkop+em5qXlZKSkI2Li4iHhYWCgoKAf39/fn19fn5/f4CAgYODhYeIioyNkZOWmZucoqWoq66wtre7wsTGxs/P0tPb293e5OTn5+fv7Ozu7+/z8O/y8PLw8fHx8O3t7e3t7e3t6+Xl5eXl4+Hi4N7d29rX1tPS0MzMycXDwb+7uLSxr6uopZ6cl5WSjImFgoB8eXZ0b21qaWVkY2JfXV1aWVhWVlZUVFNTU1NSVFRTU1VVVVdZWVlbYGBgYGZmZmVtbWxsdHR0eXx9gIOEiIiKjpGUlpmbnZ+jpaeorK6ws7S2t7i5vL69vr+/v8C/v76+u7q5t7azsrOvrq6qp6elop+enZqZl5OSkI+MiomHhYOCgICAfn5+fXx8fHt8fH1+fn6AgYODhYiIjI6RkZWXnJ6ipairsLO3ur7ExsfHz9LT1dvd3t/k5+fn5+zt7u/u8vDv8u/w7/Dw7+/t7e3t7e3t7eXl5eXl5eXi4+Df3dza2NfU09HMysjEwr++vbaxsauqpaOcm5aTkIyJhoOAfXp3c29ua2hmZGNhX11dW1dXVlVUUlJQUVBQUFBQUFBTU1NTVldYWV1dXV1hZGRkZmlpaW5zc3N5e31/gYSGiI2PkJGWl5mcn6Olp6irq66xsrO1t7i5ury6vLy8urq6ubm3t7SzsrCvrqurqaalop+dm5mXlJSSj42LiYiEhIKBgX9/e3t8enl7eHp4eHl5eXp7e35/gYGDhoiKjY+TlZeZnJ+kpqusrrS5ubrCw8XLzM7P2NjY2ODh4uPn5uvp7O3s6+3t7e3x8fHx8fHx8enp6enl5eXl5eXl3+Dg4Nzb2NjY0tHRzcvJxcO/v7q3sbGsqqajnZuWlJCMiIaCf3x5dnJvbWpoZmNhYV5cWlpXVlVUUlFPT05QT09PT09PUFFRUVVUVVRZXFtbX19iYmZmaWlubnFyd3l5fX+BhIWIjI2Nk5OXmZudoaOlp6irrK+xsrO2t7e4uLi4ubm5uLa2tLS0srGvq6uoqKajop6dm5mXlZKRj42LiYeEhIJ/fn58fHh4eHh3dXV2dXV1d3Z3eHh7fHx+gYODh4mLjpGTl5qcn6Slqq6xs7e7vMPFxMzOz9DY2Njc4eLj5uPp5uvp6+rs6+zr8fHx8fHx8fHp6enp5eXl5eXl4eDg4N3c29jY2NLRz83MysXEwL+7uLGxraumpJ6cl5SRjImFgn99eXVyb2xpZmViYWBcW1pYVlZUUlFPT09OTk5OTk5OTk9PT1BTUlJTV1daWl9fX2JlZWRpbGxsb3N4eHh9f4KChoaJi5CTk5eanJ+ho6anqaqtrrCwsbOztra2trW1t7a0s7OxsLCuq6mpqKako5+em5uXlpOSj4yLiYeEhIJ/fXx6enh2dnN2c3NxcXJ0cnRzdXZ4eHp7fH9/gYSGiYqMkZOVmp2foqiorrO1u7y8xcXGzs/Q0NjY3Nzc4+Ti6Obp5urp6+rr6fHx8fHx8fHx6enp6eXl5eXl5eLg4N7d3NrY2NjT0s/OzMrHxcG9vLqxsa2sp6WenZeVkoyIhYF/fHh0cG5qaWZlYWBfW1pYV1ZTUlFPTk5NTk5OTk1NTU1OTk5OUVFRUVZWVlldXV1dZGRkZGprampwcnJ1ent9f4SEhIiMjpCTlpianJ+jo6anqaqtrrCxsrGxs7KysrKysrCysLCuq6uop6alop+em5mZlZOSj4yKiYaEgoCAfXt6eXd1c3Jxb3BwcHBubm9wcHByc3R2eHh8fX2AgoSIio6Pk5ebm56lpqqssLu8vb7FxsfP0NDQ2Nzc3Nzg4OXj6OXl5uro6ebx8fHx8fHx8enp6enl5eXl5ePj4eDf3t3Z2NjY1NDPz8fFxcG+u7q1sK+tp6ShnpqXkpCJh4SCf3t3dHBta2lmZGJgX1taV1ZUU1FQTk5OTU5MTExMTExMTExMTE9PT09RVVVVWFlZWV9iYmFoaGhobHBwcnZ4en1/gYOGiYqNkJGVmJmcnaCjpaaoqausra6vr6+wsK+vr66trKurqqinp6WjoZ+bm5eXlpGRjouKiIWFg4B/f3t5d3Vzc3Bwbm5ubW5sa2xsbW1ubm5xc3N1d3l8fn9/g4aJi46RlJeanqKkqaurtLW2vr+/v8jKy8zU1dbX3Nze3eHh4+Pl5efl5Ojo6Ofm5ubk6OTk5ePj497e3d7c3drc2NjY1M7Ozs3HxsHBvru3trCvqqiloZualpKPioeEgH57d3RwbWtoZmRhX11aWVdVU1JQT05NTUxMTEtKSktLS0xMTExMT05OUFBTU1lZWlpdXWFhZGZmZ2trbnB0dXl6fX6Bg4aJio2QkpWYmZydn6Okpqepqaqrrq+vsLCvr6+urayrp6qnpqWjn52dm5mXlpOQjoyJiIeDgYB9fHx5d3RzcW9ubWxsa2pqamlqampra21tbW5wcXN1eHp+foGDhYeLjZGUmJueoqepq6y1trS+v7/BysvMzNXW19fZ3drf3+Hf4+Pn4+Tk5OTk5OTk5OTk5OPj4ODe3tzd2tzZ2tjY1NTOzs7Lx8fBwb+8t7axsKqopaCcm5eSj4qHhIB+enVyb2tqaGViYF1cWVlVVVJQT05OTUxLSkpKSUlJSUpKSkpKTExNTU9PT1FTVFVVXFtcYWJiZWVqaWpscHF0d3l8foKDhIeKi46Rk5WYmpuen6OjpaeoqampqampqampqKinp6ako6ShoJ2bmpiWlZKSjYuJh4WDgX99enl4dnRyb29ta2traWhoZ2hmZmdnaGhqa2tsbG5ucnR2eHp9gYKFhomOkZWYmZ6hpausrba0tb/AwcHLzMzNztfV1drY2trd2t7e4+Df39/k4eHh39/f39/e3t7e3t7a3Nnc2NnY1NTUzs7OysjBwcG/ubi2sa2rqKWenJuWko6Kh4SAfXl1cW5raWZkYV9dW1hYVVRQT09NTExLSkpJSEhJSEhISkpKSkxMS0xOTk5NVFVWV1tbWlthYWFkaWloaG1vcXN2eXx+gIOEiIqLjpGTlpianZ2foaGjpaepqampqampqamoqKempKKgnpybm5iWk5GQjouKh4aDgH9+fHl4dnJxb21ta2lpaGhmZWZmZWVmZmVmZ2doamtsbG5wcnd3enx/goSGi4yPlZecnZ+rrK2utLW2wMHBwczMzc7Q0NDY1tjY3djc3N7c29vf393c3d3f39vb3Nzc3N7e2drZ2tbY1NTU1M7OzsnDwb69uLa1squpp6aknJqWko+MioWCfnx5dXJubGpnZGJgXVxZV1VUT09NTUxLS0lISEdGR0ZGRUZGR0hKSklJTU1NTU9TU1NWWFpbXWFhYWdnZmdqbG9wdHZ4en6AgISGiYuOj5KTl5manJ2eoKGjoqOkpaWkpKOkoqGgoaGfnJubmZeVk5KQjIuIiIaEgH99enp2dHNwbWtramhnZ2VlZWVkZGRiZGRjZGVlZmZnaGttbm5ydHh6fH6AhIiKjJCTlZmdm6Wmpq+vs7W9vLu6xcXFxczOz9LU1tbW0tLb29nZ29vc3Nzc3Nra3NnZ4uLa2NbY1tbW1tDQ0NDIyMjIw8G/ubi2ta+rqqeioZyalpGOi4eEgn58d3RwbWpoZmRgXlxaV1VUUk9OTU1MSklIR0ZFRUVFRERFRUVFR0lJSEpMTExPT1JRU1ZWWVtbX19hZWVlaWptbXB0dnh8fn6AhIaIiYyPkpOVlpqbm5yeoKGio6SlpKSjo6Khn52dm5uamJeUkZKNjIuIh4WCf399eXd2dHJvbm1qaWZmZWVkYmNiYWJiYGBhYWFiYmJkZmZoaWtsbm90dnh8e4CDhYiMkJOVmZucpqaorLGxsby7ur3FxcXIysvNz83S1NLS1tbX1tbY2dfX2dfX2dnZ2eLi1tjW1tbW1s7Q0NDIyMjIwsLBu7q4trCvq6qkop+cmJaRjouGhYB8e3dyb2xqZ2ZiX15bWVZVU1FOTkxMSkpISEVEREREQ0NDREREREZFSEhJSUxMTk5OUFJTVVZbW1teYWFjZGdna21ucHN1enp8gIGEhYiJjI6QkpWYmJiampucnZ2fnZ2dnZ2cnJubmpmYlpWUkpCOjYqIh4WCgn19e3d1cnFvbmtpZ2ZmZGNjYWFgYF9gYF9fX2BfYGBhYmRkZmZoamxscHJ0eHl9f4OGiIyNk5WbnJ2mpaisr7Gxu7q9vcXFxcjHycvNzc3S0tLS0tLS1NXV1dXV1dXT2dDi4tPT0dPWzs7O0MvKycjIw8LCvby6uLGwr6unpaKem5iWkI6LhYR/fHp2cm5raGZkYl9cWVdVVFJQTk1MS0pIR0dERERDQ0NDQ0REQ0NFRUVISUlJS05OTU1PUVNVWVlZWWBgYGNkZGdpbG5wcnZ5en1/gYOEiIqLjZCRlJWYmpqbm5ydnZ2dnZ2dnJybmZmXlZWTkZCOjIqKhYSBgH99e3d3dHBtbWtpaGZmZGNiYWBfXl1dXVxbW1xdXV1eX2BhYmRlZWdpa2xucnV3e31/goaIipCRm5ydnaKlqKqxsbG6vb29xb/Bx8fJycvL0tLS0s3Pz8/Q0NDQ0NDS0tDQ4uLP0c/Pzs7OzszLysnIxcPBube2tbGvr6eopaKdmpiWkY2Kh4OCf3t4dHBubGdmZWFgXVtZVVRQUE5NTEpKSEVFRENDQ0NDQ0NCQkJCQ0NDQ0ZJSUhLS0tLTlJRUlVXWFhbXV9hYmRlZ2tsbXBzd3d6fX6AgoaIiIqMjZCRkpOUlZaXmJmZmJiXl5mYlpSUkpCRkIyMiIiHhYOBf318enh2cW9ua2loZWVlY2FhYF9cW1tbWlpaWllaW1tbXFxeXmBhYWNlZWZqbG1wcnZ5e3yCg4iMjJCSlJeboKSmqqqqqrKztLW7vsHBwMPEx8XJycnKyszKzc3Ly83Nzc3Ozs7OzMzMzMzKysjHxcTCwMC+vbm3tq+xsKmnpqOgnJqXk5CMiYeCgX55d3NvbWtnZWRhX1xaWFVTUE9NTUxKSEhFRUNDQ0NCQkJCQkJCQkNDQ0NFRUdISktLS05OUFFTVVVXWltdYWJiZWZmaWxtcHF2d3p8fYCChIeHiYqNjZCSk5SVlpiZmZmYl5aVlJSUk5KQkIyMiYaFhYKBf3x8enZ0cm9sa2pnZmRkY2FfX11bW1pZWFlYWFdXWFdZWVtbW1xcYGBiY2VlZ2lrb3B0d3l6foCFiIqKk5SXmZudpJ+qqqqrs7S1tru8vMDAwMLFxcXFxsjIxsnJyMrJycnIycnJycrIyMjIyMjFx8XEwsC/v7m5t7CvsKupp6Whn5uZlJKRjIiFgYF9eXdyb2xpZmVjYV5bWVdUU09PTUxLSUdGRURDQ0NDQkJCQkJCQkJDQ0NCRUVFR0lIS0tNTU9PUlJVVVhaXF1eYWJlZWZpam1vcXR2eXt+gIKDhYaIi4uMjo6QkJCRkZGRkZGTk5KRkI6Mi4yKiIiGg4GBf3x7eXh0cG5ubGhnZWRkYmFfXlxaW1hXV1dVVVVVVVRVVVZWV1pZW1xeXmBjZGVmaW1ucHN1eHx+gISGiouNlpWZm5+foaqqq6yttbO2uLi5vb6+wMDAwMHDw8PExMXFxMXFxcXFxcXFxcjFxcPDw8C/vr3Aubm5uLGwr6yqqaejnp2alpSSj4uIhYF+fHh2cW1saWVkY2BcWldVU1FPT0xLSklHRkREQkJDQ0FBQUFCQkJCQkJCQkRERERISEhLTU1NTlBRUlNWVllaXF9hYmRmZ2lsbW5xdXd6e35/gIKDhYiJjI2Oj5CQkJGRkZGRkZCQjo+Ni4qKiIaEhYOAf316eHZ0cG5sbGpmZWRjYV9dXFxZWFhXVlRTUlJTU1JTUlJVVVVVVlhZWltdYWBkZWVnbG5ucHZ6e36AgoqLjI6SlZibn6GiqqusrK2tsLGztra3uby8vLy9vb+/vsDAwMDAwMDAwMDAwcHBv7+/v7/Av7+9ubm5ua2sq6qopaSinpualZOQjouIhYJ/fXp2dG9ta2plZGNhXVtYWFRRUE9MTEpKSUZFRENDQ0JBQUBAQEBAQUJCQkJDQ0NDRkdJSUxMTExNT1BSVFdXWVpdYGBhZGVmam1tbnJ2dnh6e32AgYKDhIaHiYmKi4uMjIyMjIuLi4qKiYiGhoWCgYB+fHt6eHRzcG5ta2lnZWNiYl5eW1paV1ZWVVNTUlBQT09PT09RUVFUVFRUV1haW11gYmNjZWhpbG9wdXd7fX+ChIWIjo6Qk5aanJ6io6SmqKusr6+vr6+ytLe5s7Ozs7y8vLyzs7Ozu7u7u7u7u7u+vbq4ube3tbW0s7Gtq6ukp6WknJ2amZOTkIyIiISBfnx5dnNvbWpoZWRhX1xZWFdUUVBOTExJSUdFRENDQ0JBQUFAP0BAQD9AQUFBQ0NDREZFRUlJTEtLTU9QUVNWVlhZW15fYWNlZmdpbG1wcXV2eXp7fX2Bg4SGh4iJiouLi4yMjIyLi4uKiomHhoaEgoF/fnx7d3dzcW9sa2lnZWNhYGBbW1pYVlVUU1JSUU5PT09PT09OT09RUlFSU1VVWFpbXWBgYWNmaGhsb3Fzd3p7fISFh4aOkJORmJudmqKjpaKoqamvr6+vsrK0t7Ozs7O4tba4s7Ozs7m5u7m7ube0vby5uLm3trW1tLKrrKelo6efnpqbmJWTkY6KiIWDf317eHRybmxqZ2RjYV5bWldWU1BPTkxMSUlGRUNDQ0NBQUFBPz8/Pz8/QEBBQUJCQkJDRURGSUlKS01NT1BQUlNWVlhaXF9hYmRmZmprbm9xcnV4ent7fYCDgIKDhISEhYaGhoaGh4aFhIODg4KAf319e3l3dnNzb25ta2hnZWRjYV9dWlpXVlVUUVFOUE5NTU1NTU1MTE1NTk5PT1BSU1VXWFlcXF9iY2RnaG1ucHN2ent+gIeGh4mSkZKUnJqamqWgpaOmqKioqKysrKyzs7OzsbGysrOzs7O0tLS0t7SysK+vr6+xsK+ttK2rqqqmpaOgn52ampaTkJCLiYeEgn99endzcW5raWdkYmFeW1lWVVJQTk1MS0lJRUNDQ0NDQUBBQT8/Pz8/P0BAQEFCQkNDRERERUlJSUpLTE5OT1BSVFZYWVxdYWFjZWVlaWxtbnB0dXh6e3x+f4CBg4OEhIWGhoaGhoeGhYSEg4OCgH99fXt5d3ZxcGxsbGhmZWRiYF5cXFhXVlVSUU9PTk1NTU1NTU1NTExNTU5OTk5PUFJTVVZYW1xeYmFjZWhsa25wc3h7fX+ChoaJipGSlJWampqanaCho6ioqKisrKyss7Ozs6ysrK6zs7OzsLKwsLSysrCvr6+vsK+ura2sq6qioJybmpmYlpKRkI+MiIeCgn58end1cW9tamlmZGJiXVtaVlZTUE9OTExJSUhGRURCQkJBQEBAPz8/Pz8/QEBAQEJCQkNDRURGRkpKS0tLTE5QUVJUVVhZXF1fYGNkZmdpa2xucHR0dXh6ent+f4CAgIGBgoKCgoKAgICAgH9+fXx6eXh4dHNwbm5raGhlY2JiYF5bWlpXU1NRUE9OTU5NTExMS0tLSkpKSktLTE1NTU5PUVJTVldZWl5fYmNkZmhrbW1xcnd3fX+AgYOHiImKkpKSkpeXmZqanZ6gn6GjpqSmp6enp6ioqampqaypqaesrKmnqKioqKqop6empaSioZ+bl5qYl5CRkI+IioaGgoF9e3l2dHBubGpoZWNiYVxbWlZVUlJPTkxMSUpIRUREQkJCQUBAQD8/Pz8/Pz9AQEBAQkJDQ0RDRUVHSEhLTE1NTk9QU1NXVllbXV5gYmVmZmprbW5vcXJ2d3h5ent9foCAgYKCgoKCgICAgIB/fn18e3h3dXNyb2xsa2dlZWNhX15cW1lXVVNRUE5NTUxNTEpLSUhISUlJSElKSkpKS01NTU9RUVNVVlhaXF9gYWRmaGtsbnF2dXl5gIGCgYiJioiSkpKPl5iamJqcnpqcn6Gdn6CioqOjpKOjo6OnpaWlqaenpaioqKiop6ampaSjop+amJeZkpGQkYyKiIiDhIF/fHp4dXJvbWxpZ2VjYmFcWllVVVJRTk1MTElKSEREQ0JCQ0FAQEA/Pz8/Pz8/P0BAQEJCQ0NDQ0VFR0hJSUpNTE5PT1FSVVVYWlteYGJjY2ZnaG1tbW9xdHR2dnh6e3x7e3x8fX19fX18fHx7e3p4d3Z0c3BvbmxsaWZlZGJiYF5aWVhXVVNST05NTUxLSklKSUdIRkhGRkhHSUpKSkpKTE1PT1BRVVZWWltcXmBjZmVpam1tcnN3eHp8goGChYqHiYqSj4+PmZOVlpeYmZydmpycnZ6enp6fn5+fpaWjoKelpaOgoKCgnp6enp6enJuamZeWkpGQj4yLiYiGgYJ/fnx6eHRxb2xqaGZkYmFgXFpZVVRSUE9NTExKSklERENCQkNCQEBAQEBAQEBAQEBAQUFBQkNDQ0JEREZGSUlKS0xMTk9PUFRVV1haXF9fYWNlZmdoa21tb3Fxc3V3eHl5e3t8fH19fX19fHx8e3p5eHd1dHNwb25sa2lmZWRhYWBbWllXVVRQUE5NTEtLSUlJSEdFRkZGRUVFRUdIRkhKSkxNTk5NT1JTVVhYW11gYWNlaGdqbG9wdXd6fH2AgoSGh4iKi4+Pj4+Sk5WWlJWWmZiZmZqampqanZ2bnZycnJycnJycoKCgoJ6enp6dnJuakpGQj4+MiomHhoSDg39+fXt4dnNyb21ramhmZWJhYF5bWVZWU1BQT01NTElJRUVFQ0NDQ0JAQEA/Pz9APz8/QEBBQUFCQkNDQkRERUVHSUlLS01NTU9RU1VWV1lcXV9gY2NmZmhpamttbnBxc3N1dXd3d3h4eHh4eHh3dnd1c3Jxb29ubGtqaGdlY2JiX11bWVhXVFJRTk5MTExLSUhIRkRERENDQ0NDQ0NFREVFRkhKSkxMTU5PT1JUVVdaW1xhY2JkZWlrbG5wc3V3eXt9f4CBgYOEhomKiouMjYyMj5GPkpKTkpSUlpeXlpeYmJiUmJiYmJaWlpaWlpWUlpWUkpKQkI+Mi4mIhoWDgYJ/fXt6d3VycW9ta2lnZmVhYF9dWlhWVVNQUE9NTUxKSUhFRUNDQ0NCQkBAP0BAQD9AQEBAQUFBQkJDQ0JDRERFRUhISktNTE5OUVJUVVZYWl1eYGJiZWVlaWprbW1ucHFxc3R3d3d4eHh4eHh4d3Z3dXNycW9vbmxramdlZWJgYV5bWllXVVRRUE5NTExLSkhHRkVERENCQ0NDQ0NDQkRERUVFSEpKS0xNTk9QVFVXWVtcX2FhZGVlamxubHJ0dnN7fH17gIGChIWHiYmKjI2LjI2Oi42Oj4+Pj5KSkZGRlJSUkpiYmJiWlpaWlpWUkpWUk5KLioiIh4WFg4WCgYCBfHt6eXZzcW9ubGppZmZkYWBfXVpYVlVUUE9PTU1MSkhIRUVEQ0NDQkJAQT9AQEFAQEBAQUFBQUJDQ0NCQ0NERUVGSEpKS0xOTk9SUVRVV1laW19hYWJkZWZmamtsbW1ub3BwcnJycnJycnJycnFxb29vbm1sa2pnZ2ZlZWNiX15bWlhXVVRRUU9MTExMSkhFRUVDREJCQkNDQ0NDQkJDQkNFRUZISEtMTE5PTlBUVlZZWlxeYWJlZWZnbWxtb3VydXd9ent8gn5/gYOBg4SFhISHiIaHiIqJiYuLjYyMjI+PjY2PjoyLj42Mi4+NjIyPjYyLiomIh4aFhIODgYB/fXx6eXZ1cnBvbWtpaGZlY2BgXlxZWFVVVFBPT01MTEtIR0dFRkNDQ0JCQkFBQUFBQEBAQEFBQUFDQ0NDQkNDREVFRkdJSkpMTk5PT1FSVFZZWltbX2BhYWVmZ2dpaWtsbG1ucHJycnJycnJycnJycW9vb25tbGtqZ2dmZWNhX19cWlhXVVNRUE9NTEpMSEhGRENDQ0NCQkJCQkJCQkFCQkJCQ0NGRkdISkxNT05QUVRVV1lbXGBhZGVmZ2dsbG5vcnN2d3p6fH19foCCgYGChIGChIWEhIWGg4eHh4eHh4aJiYmJjIuKiY2Mi4uNjIuLjYyMi4OCgYCCgX9+f317enl4dnVycXBtbWxqaWdmZWNhYWBdW1lYV1VSUVBNTk1NSklJSEVGRkNDQkJCQkJCQkFBQUJBQUFBQUJCQkJCQkJDREVGSEhJSkxNTk5QUFFVV1haW11eX2BhZWVlZWlpaGxsbGttbm5ub29vbm1tbW1tbWxqaWhnZ2VlY2FjYFxbWlhVVFBQUE5MTEtJSkhGRENDQkNBQUBBQEBAQEFAQUJCQkJCRERGR0pKS01MTVBRU1VWWFpcXV9gY2RlZmdqa2xtbm9wcnR1dnd6e3l6e318fX5/foGBgYGBgYGDg4ODgoSFh4iFhYSHhoWFh4WFhIaGhYOCgYB/gX9+fX18end5d3ZycXBubG1raWhmZWRjYWFfXVtaV1dVVFFQTk9NTUxKSUhGRkZEQ0NDQ0JCQkJBQUJCQUFCQ0JCQkJCQkJCRERFRkhISUpMTU5OUFBRVVVXV1lZXl9gYWFlZWVlaGhnbGxrbW5ubm9vb25tbW1tbGppaWloZ2dlZGNhXV5cWVdXVFRQUE5OTExKSUdGRUNDQ0FCQUBAP0BAQEBAQEFBQUJCQ0NERUZHSEpLTE1OUFJTVVdXW1xeXmBjZWRnaWpobW1vbXFzdXN2eHl4eXp7enx9fnl9fX5+f35+f39/gYGBf36FhISChoaEg4WFg4OFhYODfXx7ent6eXh3d3d2eHNycnBvbmxsamlnZmVkYmFhX1xbWldWVFNQUE9PTU1MS0tIRkdIRUNDQ0NDQ0NDQkJCQkJDQ0NCQkJCQkJCQkRERUZISElKTExOTlBQUVJUVVZYWVtcYGFhYWVlZWVnZ2dna2pqampra2tqa2pqaWppaGdmZWRjYmBfXlxaWFlXVFRRUFBNTkxMSUhGRENDQ0NBQUBAPz8/Pz8+Pj4/P0FBQkNDQ0RFRkhKSktMTU9RUlNVVllaXV1gYGRjZGVqZ2lqb2xtbXNub3FycXN0dXN1dXd2eHh5eHl5eHp9e3t+fHx6fHx8fH19fX19fX19fX19fXx7enp6enl4d3d2dXNycnJwbm1sa2poZmZlY2JhYV1cWllZVlRTUk9PT01NTEtLS0dISUZERERDQ0NDQ0JCQkJDQ0NDQkJCQ0JCQkJEREVGSElJSkxMTE5QUVFSVFRXWFlbXF1hYWFhZWVlZWdnZ2dqampqa2trampqamlpZ2VmZmVkY2JgYF5cW1lXV1NSUVBNTU5MTEhFRENDQ0NDQEBAPz4/Pz8/Pj4+Pz9AQUFCQ0NDRUZHSUpKTE1OT09TVVZYWltdXmBiY2RlZmdoaWpsbW1ubm5wcXBxc3Ryc3N1cnN0dHR1dnd4eHh2enl5eXx8fHx9fX19fX19fX19fX13d3Z1dXRzcnNzcnJwb25ubGxramhnZ2ZlZWViYWBeXlxaWVlXVlZRUVFQT01NTExKSkpKRkZGRkRERENDQ0NDQ0NDQ0NDQ0NCQkNDQ0NERUdGSElKS0xMTU9PT1FUVFVWWlpZXGBgYGJiYmJmZWVlZWZmZmhoaGdnZmZlZmZlZGNiYV9fXVtbWVhWVFJRUE5NTUxJSUdERUJCQkJCQT8/Pz49PT09PT09PT4+QEBAQUNCQ0NFRUhJSktNTU9PUVJUVVdYWltcXmFhYmJkZWZmZmZoamlqa2xqa21tbG1tbnBwcHBwcHBzcnJyc3Nzc3F1dXZ3dXZ3d3d2dnV3dnZ1dnV0c3Rzc3Jwb21tb25ubmxra2hoZ2ZlZWVjYmFhXl1cW1lZV1ZVU1RQUE9OTUxMTEpKSkpGRkZFREREQ0NDQ0NDQ0NDQ0NDQkNDQ0NDRUVGRkhJSkpMTE1NT09RUVVVVldaWVxcYGBgYmJiYmVlZWVmZmZlZWVlZ2ZmZWZlZWRjYmFgX11cWldWVlRST09OTEtNSUdGRERCQkJCQEE+Pz4+PT09PT09PD0+Pj8/P0BBQkNDREVGSEpLTE1OT1BQUlVWV1haW11dYWFiZGRlZmVmZmhoaGpramprbGxsbW1qbGxsbW1ubW5ubm5ucXBvcG9ubXJwb252dXRzdnV1c3BvbW1wb21tb25tbGxra2psamloaGdmZWVkY2FhYV5dXFtZWVdWVVVTUlBPTk5OTExMSkpKSklGRUVEREVERENDQ0NDQ0NDQ0NDQ0NDREVFRkZISUpLTExNTU9PUVFVVVZXWVlcXFxgYGBgYmJiYmVmZmZmZWVlZWZmZWVjYmFgYF9eXVtaWVhXVlJUUU9OTkxKSUlGRUREQkJCQj8/Pj4+PT09PT09PTw8PT8+PkA/QUFCQkRERkdJSkxMTU5PUFJTVlZXWFlcXF5fYmBhYmNjY2NkZWVmZmVmZmdnZ2doaGhqa2lqampsbGtqbGtqbm9ubWtwb25tbm1tbXBvbW1vbm1sb21tbG5tbWxsa2pqamppZ2dmZmVlY2JhYWFhXVxbW1hXVlVVU1JRT05OTk5MTExKSkpJSUhISEZFRURDQ0NDRERDQ0JDQ0NDQ0VFRUZGSElKS0tMTU1NTlFSUlVWV1dYXFxcXGBgYGFiYmJiY2NjY2VlZWVlZGNjY2JhYGFfXV1bWVlXV1RRUVFQTUxLSkhHRUVDQ0JCQkI/Pz4+PTw9PT09PT08PD09Pj4/P0JBQkJDREVGSEpKTE1OT09RUlRWV1hZWlxdXl9gYGFiYmNjY2RlZWVlZWZmZmZnZ2RlZWdmZ2ZmaWloaGpqaWhtbGtqb21tbG1tbGxubW1samlpaGppaWhqampqaGhoaGdnZ2VmZmVlZGNiYmFhYV9fW1tbW1lYWFVVVFRRUE9OT01OTUxMS0tJSUlJR0ZFRUVFRUVFRERDREREREVFRUVGRkhJSUlLS0xNTU5PT09TVFVVVldaWlpbX15eYGBgYGFhYWFhYWFhYWFgYGFhX15cW1pZWVhVU1NPTk5NTExKSkhGRENDQkJBQEA/Pj49PT09PT09PT09PT09PT0/Pz9AQkJCQkRFRkdKSktMTU1PT1FSVFVWV1haWltbXF5fYGBgYGFgYWJiYWFiYmJiY2RiY2NkZGNjZGZkZGRmZWVlZmVlZWZmZmZoZ2dnampqamlpaGhpaWloaGhnZ2hoaGdnZ2VlZmVlZGNjYmJhYWFfX15bW1taWFhXVVRUU1JQT1BPTk1MTEtLSklJSUdGRkVFRUVFRURERERERERFRUVFRkdJSUlJS0tNTU1OT09PU1JVVVZXV1pbW1teXWBgYGFhYWFhYmFhYWFhYGBhYF9eXFtaWVdWVVJTT09OTUtMS0lJRkRDQ0JCQUBAPz09PT09PT09PT09PT09PT0+Pj8/QEJCQkNCRUVHSUpLTE1NT09QUVJUVldYV1paW1xdXmBgYGBhYGBhYmBhYWJhYWJfYWFiYmFiYmJgZGNjZWVkZGVlZWRmZmZmaGdnZmZlZGRkZGRkZmVlZGdnZ2ZlZWVlZ2VlZWZlZWRjY2JiYWFhYF9eXVtbWlpYV1ZWVFRUUlFQUE9PTk5MTExMS0pKSUlIR0dHR0ZGRkZGRUVFRUVGRkhJSUlJSktLTU1OTk9PT1JTU1ZWV1hYW1tbW11cXF1eYWFhYWFhYWFhYF5dXFxbWlpZWFdWVFNSUE9PTk1MSkpHRkZDQ0NCQEA/Pj49PT09PDw8PT09PT09PT09Pj4/P0BBQUJDQ0RER0lKSkxMTU5PUFFSVFVVV1dYWVtZWltbW1xcXl1dXV5dXV5eXl1eX11dXl5fX2BfX19fYGFgX19gYGBgYmJhYWRjY2NlZWRjZGRkZGVlZWRnZ2ZmZWVlZWVlZWVlZWRjY2JiYWFhYWFfXl1dW1paWVdXVlZWVFNSUU9PT05OTk1NTU1LS0pKSUlJSEdGRkZGRkVFRUVFRkZISUhISkpLS01NTE5PT09QU1NUVldYWFhbW1xcXF1dXl9fX2BhYF9eYF5eXVxcW1paWFdXVlRST09PT05NS0lIRkVEQ0RDQkBAPz4+PT09PTw8PD09PT09PT09PT4+Pj9BQUFCQ0NDREdJSUpLTExOTk9QUVNUVVZWV1hZWVpaW1pbXF1dXV1dXF1dXlpbXF1cXV1dXFxcXF9eXV1gX15eYGBgYGJhYWBjY2NiZGRjYmJiYWFiYmJiZGRkZWRkZGRlZGRkZGRkZGNjYmJiYWFhYV9fX11cW1tbWlhYV1ZVVFNSUU9QT09OTk1NTEtKS0pKSkpKR0dHRkZGRkZGR0dHSEhKSkpKSkxMTE1NTk9PT1FSUlNUV1dWWFhaWVxbW1tcXV1cXl1dXV1cW1taWllXWFZVVFNRUE9OTUxMSkpIRkVFQkNBQT8/Pj49PT09PT09PDw8PDw8PD08PD09Pz8/QEBCQkNERUVHSkpKTE1NTU5OUFBSU1RUVVZXV1dYWFhZWVlaWVlaWllZWVlYWVlaWVpaWlpaWllaWllZXFtbWlxcXFtdXl9gYF9fXmBgX19cYWFgYmJiYmBgYWFkZGRkZGRkZGRkZGNjYmJiYmJhYWFfX19fXFtbXFtZWVdXVlZVVFNSUlFPUE5OTU1MTExMS0tKSklKSUhJRkdHR0hISElJSkpKSktMTExNTU5OT09RUVNTVFVXVlhXWllbW1tbW1tcXFtbW1tdXFtbWlpYV1VWVFRSUVBOTU1MS0pIR0VEREJCQUE/Pz0+PT09PTw8PDw7Ozw8PDw9PT09Pj4/P0JCQkJDQ0VFR0lKSkxMTU1OTlBQUlNTVFVVVlZXV1hYWFlZWVhZWlpZWVlZV1hYWVhYWFdXWFhYV1lYWFhaWllcXFtaWllZWFpfXV1cX19fXFxcYF5fX2BgYGFiYWFhYWJiYmJkY2NjY2JiYmJiYmFhYWFfYF9fW1xbW1tZWFdWVlVVU1JSUk9PT09PTU1MTExMTEpKSkpKSUlJR0hISElJSUpKSktLTExMTU1PT09OUVFTU1VVVlZXVllZWltbW1tbXVxbW1tbWllZWFhXVlVVU1JTUE9OTk1MSkpJR0VFQ0NCQkJBPz89Pj08PT08Ozw7Ozs8PDw9PT09PT8/Pz9CQkJCQ0NFRUdJSUpLTExNTk5PUFJSUlRUVVZWVlZWVlZWV1dXV1dXVlZWVlVWVlZXVVVVVVVVV1ZWVVdXVlZYV1dXV1lZWFhaWllcXFxbXlxcXFxeX2BgYGFhYmFhYWFiYmJjY2NjY2NiYmJiYmJiYWFhYV9fX19cXF1bWllZWFdXVlRUU1NSUE9PT05OTU5MTExMS0pLSklJSUlJSUlJSkpKSktLS0xMTE1NT09PTlFSUlNVVVVWV1ZZWFhbW1tbW1lbW1tbW1pZWVhXV1ZVVFNSUVBPTk1NTUpJSkdGRUJDQkJBPz8/PT08PD09PDs8Ozs7PDw9PT09PT4/Pz9AQkJCQkNDRkVHSUlKS0xMTU5OT1BSUlJTVFRVVlZWVlZWVldXV1dXV1ZWVlZVVVVWU1RUVFRTU1NWVVVVVlZVVVdXV1dZWFhXWllZWVxbW1pYWVpaWltcXF1dXV5gYGBgYWFhYWJiYmJjY2NjY2JiYmJhYWFhYGBgYF9dXVxbXFpaWVhXVlZVVVRRUVFQT09PTU1NTUtLS0tLSkpKSkpKSkpLS0xLTExNTE1NTU5OTk9PUFFRU1NTVVZVV1dXWVlYWVlaWFlZWVlYV1ZVVlZVU1FRUE9OTUxNS0pKR0VFQ0NCQkJAQD8+Pj09PTw9PDw7PDs7PDw8PD09PT4+Pz9BQEJDQkNFRUVGSkpKSk1NTU5PT09PUVJSU1RUVVVVVlZWVlZVVVVVVVVTU1NTUlJSU1NSUVFSUVFRUVJSU1JSUlJTU1JSVVRUU1ZWVlVXV1dXWVpaWltbXFxbXV5eYGBgYWFhYWFhYmJjY2NjY2NiYmJiYWFhYWFgYGFgXl1eXVxcW1pZWFhXVlZVVFRRUVFRUE5OTk5MTExMS0tMTEtLS0tLS0xMTExNTU1NTU1OTk9PT1FRUVNTU1VWVVdWV1dYV1lYWlhZWVlZV1dWVVZWVFNRUU9PTk1MTEpJSEZFRENDQ0NBQEA/Pj09PT08PT07Ozw8PDw8PDw9PT0/Pz9AQUFDQ0NDRUVFR0pKSkxNTU1OT09PUFFRUlRUVFVVVVVWVVZWVlVVVVVTU1NTUlJSUlBQUFFRUFBQUE9PT09QUE9PUFJSUlFUU1NSVlVVV1dXV1VVVVZXWFlZW1tbXlxdXl9hYWFhYWFiY2NjY2NjZGRiZGRjY2FhYGBhYWFeYF9eXlxbW1pZWVdXVlZUU1JSUVJPT05OTU1NTUxMTE1LS0xLTExMTExMTU1NTU1NTk9PT09RUVFTU1NUVlVXVldWWFdYV1lXV1dXVldXVlVUU1JRUVBPT05NTExKSUdGRURDQ0NCQUA/Pz49PT09PD09PTs8PDw8PDw8PT0+Pj9AQEFCQ0NDQ0VFR0dKSkxMTU1NTk9PUFBRU1NUU1RUVVVVVVVVVFRTVVNTU1NRUVJRUFBQT1BQUE9PT09PT09OT09PT1BPT1FQUFBTUlJRVVdXV1dVVVZWWFhZWltbW1tcXV5fX19gYWFiYmNjY2NjY2RkZWRkY2NjY2NjYWFhYWFgYF9eXVxbWlpaWFhWVlVUU1JSUFBQTk5OTk5NTU1NTExMTExMTExMTE1NTU1NTU9PT09PUVFRU1NTVFVVVlZXVlZXWFdXV1dXVlZWVVVTVFNSUU9PTk1OTUxKSklHRUVFQ0NDQkFAPz8+PT09PT09PT09PDw9PDw8PD0+Pz4/QEBBQ0NDRERFSUlJSktMTE1NTU5PUFBQUlNTVFNTVFRUVFVVVVVUVFNTU1NRUVFRT09QUE9PT09OTk5NT09OTk9PTk5PT09OUFBPT1JRUVFSUlNUU1NUVVVWV1hYWVpaW1xdXV9fYGBhYWJiY2NjZGVlZWVlZWVlZWVlZWNjYmFhYGBgYV5fXFtbW1tZV1dWVVVUVFFRUVFPT09PTU1NTU1NTU1MTExMTU1OTk5OTk5OT09PT1FRUVJSU1NVVVVVVlZWVlZXV1ZWVlVVVVVUU1JSUE9PT05NTExKSkhHRkVDQ0NCQkBAQD8/Pj4+PT09PT09PT09PT09PT0+Pz4/P0JCQkJCQ0VFSEhKSktLSk1PTk5QUVFRUVNUVFRUVFVVVVVVVFRUU1NSUlJRT09PT09PT05OTk5OTk5OTk1NTU1NTU1NTU5OTk5OTk5PT09PUVFRUVNTVFVVV1dYWFlaWltcXV5fX2BhYWFiYmNjY2RlZWVlZWVlZWVlZWVlY2NiYmFhYWFhYF1dXFtcWVlYWFZVVVVUUlJSUE9PT01NTU1NTk1OTU1NTk5OTk5OTk5OTk9PT1BRUVFSUlNUVVVVVVZWVlZWVlZWVlZVVVVUU1NSUVBQT05OTUxLSkpIR0ZFQ0NDQkJAQD8/Pz4+Pj09PT09PT09PT09PT0+Pj8/QD9CQ0JDRERGRUlJSkpMTE5OT09OUFFRUVRTVFRVVFRVVVVVVVRUVFRTUlJSUVBPT09PT09OTk5OTk5OTk5NTU1NTU1NTU5OTk5OTk5OT09PT09RUVFRUVJSVFVWVldYWVpaWltcXV9gYWBhYmJjZGRkZWVlZWVlZWVlZmZmZWVkY2RjY2JhYGBgYF5cXFtbWllZV1ZWVVVUVFJRUFBPT09PTk5OTk5OTk5OTk5OTk5PT09PUFBQUVJSUlJUVFVUVVVWVlZWVlVVVlZWVVVVVFNSUVBQT09OTU1LSkpKSEdFRUNDQkJBQEA/Pz8+Pj49PD09PT09PD0+Pj4+Pz8/QUFBQkJDQ0VER0hKSUtLTU1OTk9PT1BRU1NUU1VVVVVVVlZVVVVVVFRTU1JSUVFQUE9PTk9PTk5OTk5OTk1NTU1NTU1NTU1MTExMTE1NTU1NTk5PT09RUVFSU1RVVlZXWFlaWltbXF5fYGFgYWJjY2NkZWVlZWVlZmZmZWZmZmVlZWVlZWNjYmJhYWBgYF1cXFtcWllZV1ZWVlVSUlJQT09PT09PT05OTk5OTk5OTk5PT09PT1BQUVFSUlJSVFRUVFVVVVVWVlVVVVVVVVVUVFNTU1BPT05PTk1MS0pKSkdFRUVDQ0JCQkBAPz8/Pj4+PTw8PT09PTw9PT4+Pj8/QUFCQkNDQ0NFRklJSkpMTE1OTk5PT09RUlNTVFVVVVVVVVZWVVVVVVVUU1NSUlJRUFBPT05OTk5NTk1NTU1NTUxMTUxNTE1MTExMTE1NTU1NTU5PT09PT09QUFFTU1RVVVZXWFlaW1xdXmBhYWFiYmNkZWVmZmZmZmZmZmdnZ2dnZmZlZWVlZWRkY2JgYGBgYF1cXFlZWVlXV1dXVFRUVFFRUE9PTk9PT09PT09PT09OT09QUFBQUVFSUlJTU1VVVFVVVVZWVlVVVVVVVVVUU1NTUlFQUE9PTk5NTUtKSUlHRkVDQ0NDQ0FBQT9AQD4+Pj09Pj4+Pj4+Pz8/P0BAQUJCQkJCRERER0pJSUpLTExOTU9OUVBTUlNUVFVWVlZWVlZXVlZWVlZVVVVUU1JSUVBQUE9PT05NTk5OTU1NTExMTExMTExMTEtMTExMTExMTU1NTU5OTk5OUFFRU1RUVVZWV1hZWltcXV5gYGFhYmJjZGRlZmZmZmZmZmZnZ2dnZ2dnZmZmZmVlZWVlY2FhYWBgXl1cW1paWlhYWFZVVVVTU1JSUlFRUVFPT09PT09PT1BQUFBRUVJRUlNTU1RVVVVVVVZWVlVVVVVVVVVVVFRTUlJQUFBPT05NTUxLSklIRkZFQ0NDQ0NBQUA/QEA/Pz4/Pj4/Pj4+Pz8/P0BBQUFCQkNDQ0VHRkhJS0tMTU1OTk5QUFJRVFNXVlZWVlZWVldWV1dWVlZWVlZVVVRTUlJSUFBQT09PT05OTk5NTU1NTExMTExMTExMTExMTExMTE1NTU1OTk5OT1BQUVJTU1RWVldYWVpbW11dX2FgYWJjY2VlZWZmZmZoaGhoaGhoaGloZ2dmZ2ZmZWVlZWNjYmFgYGBfXV1bW1paWVlXV1ZWVVRTU1NTU1JRUVFPUFBQT1FRUVJRUlJSUlNUVFRUVVVVVVVWVlZVVVVWVVVVVVRTU1JSUFBQT05OTUxMSklJSEZGRURDQ0NDQUFAQEBAP0A/Pz4/Pj8/Pj9AQEBCQkJDQkNDREZFRkdKSkxNTU1NTk9PUVFTU1VUV1dWVlhYWFhYV1hXV1dXVlZWVlVVVFNSUlFRUVBQT09PT05OTU1NTUxMTExMTExMTEtMTExMTExNTU1NTk5OT09QUVFSU1RUVldXWFlaW1tdXl9hYWFiY2VlZWVmZmZmZ2hoaGhoaGhoaWlpaGhnZ2VlZWVkZGRjYGBgYF9eXlxbW1taWFhYVlVVVVVUVFRUUlJSU1FRUVFRUlJTUlJTU1JUVFRUVVVVVlZWVlZVVVVWVlZVVVRUU1JSUVBPT05OTU1MTEpJSEhGRUVEQ0NDQ0FBQUBAQD9APz8/QD4/P0BAQEFBQkJDQ0NDRERGSEhJTExMTE9PT05QUFNSVFRWVldXV1ZYWFhYWVhZWFhXV1dXVlZWVVVUU1NSUlFQUE9PT09OTk1NTU1MTExMTExMTEtMTExMTExMTU1NTU5OTk9OT1BRUVNUVVVWV1hZWltcXV5gYWFhY2RlZWVlZ2dnZ2lpaWlpaWlpampqamlpaWloZ2ZmZWVlZWJiYmJgYGBgXFxcXFpZWFlYVldXVVVVVVRUVFRSUlNTU1NTU1NUVFVVVVVWVVVWVlZWVldWVlZWV1ZWVlVVVFNTUlFRT09PTk1NTExLSklJR0dFRURDQ0NCQkJCQUFBQUBAQUFAQEFCQUJCQkJCQ0RFRUZHSUlKS01NTUxPT05OU1NTVVdWVlhZWVhaWlpaWltaWllaWVlYWFhXVlZWVVRUU1NSUVBQT1BPT09NTk1NTU5MTUxMTExLTExNTE1NTUxNTU1OTU5PT09QUVJTVFVVVldYWVtbW15eYGFhYWNkZWVlZWdnZ2lpaWlqa2tramxra2pqamppaGhnZ2ZmZWVlYmNiYWBgYF9dXF1bXFpaWVhXV1dVVVZUVFVVVVNTU1VUVFRUVFVVVVVWVlVVVlZWVldXVlZWVlZWVlVVVFRTUlJRUU9PT05NTUxMS0pJSUdHRUVEQ0NDQkJCQkFCQUJAQUFBQEFCQkFCQkJDQ0RFR0VISElKS0xNTk5NT1BQUlNUVlZXV1hYWllbWltaWlxbW1pbWlpZWllZV1dXV1ZVVVRUU1JSUVBQUFBPTk5OTk5OTU1NTUxNTExNTU1NTU1NTU1NTk5OT09PUVFTU1NUVVZYWFlbW1xeX2BgYWJjZGVlZWVnaGlpaGpqamxra2tsbGxsa2pqamlpaWdnZ2dlZWVkY2JiYWFfX19dXF1dW1paWlhXWFhWVVVVVlZWVlRVVVZVVFVWVlZWVlZWVldXV1dXV1ZWVldWVlZVVlVVVFNSUVFQT09PTU1NTUtLSklHR0VFREVEQ0JCQkJCQkJCQkJCQkNDQ0NCQkNDREVFRUhISkpLS0xNTk5PUFFRU1NWVlZWV1pZWVpaXFtbXV1cW11cW1tcW1pbWllZWFdXV1ZWVVVUVFNSUlFQUE9PT05PT05OTU5NTU1NTU1NTU1NTU1NTk5OT09PT1FRU1NUVFZWV1lZW1tcXl9gYWFiY2RlZWVlaGhpaWpqampsbGxsbW1tbGxra2tqampqZ2dnZ2VlZWVjY2NhYGBgYF1dXV5bW1tbWFlZWVhXV1ZWVlZXVVZWVlZWVlZWVlZWVldXV1dYWFdWV1dXVlZWVlVVVVRSUlFQUE9PTk1NTU1LSkpJR0dFRUVFRENCQkJCQkJCQ0JCQkJDQ0NDQkNEREVHR0hISktLTE1NTU9PT1BSVVVVV1dXVlpaWlpbXVxcXl5dXV5dXVxdXFxcW1taWllYWFdXV1ZWVVVVVFNSUVFRUFBPT09OTk5OTU1NTU1NTU1NTU1NTU5OTk9PUFBRUlRUVFVWV1hZWltcXV9fYGFiY2RlZmZmZ2lpaWlqbGxsbWxsbW1tbW1tbGxsbGpqamhoaGhmZmZmZWRkZGFhYWFgYF5dW1tcW1taWlpZWVhYV1dXWFZXVlhWVldXV1hYWFdXWFhYWFhYWFhYWFhYV1ZXVlZVVFNSUVBQT09OTk1NTUxMSklJSEZGRURFQ0NDQ0NDQ0NCQ0NDQ0NERERFRkZGR0lJTExMTUxPT09QUFBSVVZUVVlZWVlcW1tbXV5eX2BgYGBgYGBgX15dXV1dW1pbWllYWllYV1ZWVVVVVFNSUlJRUU9QTk9OTk9PTk5OTk1OTk5OTU5PT09PUFBRUlJUVFVWV1dYWVtbXF1fYGBhYWNkZWVmZ2hpaWlpa2xsbG1tbm5ubm1tbW1tbWxsa2tpaWlpZ2ZmZmZmZGRkYWFhYGBgYGBdXV1cXFtbWVlZWlpYWVlZWFhZV1hYWVlYWFhZWFhYWVhZWVlYWFhXV1dWV1ZWVVRTUlFSUVBQTk5OTkxMS0pJSEhJR0VGRkVERUNERENERUNDRENERUZFRkdIR0lKSkxMTU1NT1BQUVNUVFVYV1haWlpbXl1dYGBgYGBhYGBgYWFhYGBgXmBeXl1bXFxcWlpaWVlYWFdXV1dVVVRUU1NSUlBRUE9PT1BOTk5OTk5OT1BPT09PUFBRUlNUVVVWVlhZW1lbXF1dYGFhYmNkZGVlZ2hoaWpqbGxsbGxtbW5ubm5ubm1tbW1sbGxsa2tqamhoZmZmZmZlZGRkYmFhYWFgYGBeXV1dXFtbW1taWlpaWVpaWVlZWVpZWlpZWVpaWVlaWllZWVlYWVlYWFdXV1ZWVFRTUVFQUE5OTk5NTUxMSkpJSUhISEdGRURFRERERERFRURGRkVISUlJSUtLTExNTU5OT1BQUVRVVVZXV1laW1teXF9gYGBhYWBgY2NjY2JiYWFiYWFgYGBgYF9dXl1dXFtbWllZWVhYV1dWVlVUVFRSUlFSUk9RUVFOT1BQUFBQT1BRUVFRUlNTVVVWVldYWVpbW1xdX2BgYWJjY2RlZmdnaGlpamtsbGxsbW5ubm5ubm5tbW1tbW1tbGpqamppaWlmZmZmZmRkZGRiYWFiYGBgYF5eXl5cXFxcW1tbW1pbW1tbW1tbWlpbW1pbW1taWlpbWVlaWllYWFhXV1ZWVVRTUlFRUE9OTk5OTU1MTExKSUhKSklJRkZHRkVGRUVFRkZHRkdJSUlJSUlLTExNTU5OTlBSUlNVVVZWWVlcW1xeXl5gYGBgYmFhYGNjY2NkY2JiY2JhYWBgYGBgX2FfXl1dXFxbW1paWVhYV1dWVlVVU1RSUlNTUVFRUVBQUFBQUFFQUVFRUVRVVVdWVlhYWltcXFtdX2BhYWJjZWVlZWdoaGhra2trbW1tbW5vb29vb25ubm5ubm1tbW1sbGxsampqamdmZ2dlZWVlZWNjY2FhYGBgYGBgXl1eXVtcXFxbXFtcW1xcXFtbW1tbXFxcXFxcXFxcXFxaWlpaWVlYWFZWVlZTU1JST09PTk5OTU1MTEtKSkpKSUhISUlISElJSElJSUlJSkpLS0xMTE1OT05PUFBTVFRVVldZWVtbXFxfX19fYmJhZGRkZGVlZWVlZWVlZWVkY2RjY2JiYmFhYGBgX19fXl1dW1tbWllZWVhXVlZWVVVUVVNUUlRTU1NUU1JUVFNUU1RVVlZXV1hYWVtbXF1eXWBhYWFiY2VlZWVnZ2hoa2trbG1tbW1ubm5vb29vb29vb29ubW1tbWxsbGtra2toZ2doZmZmZmVlZGRjY2NjYWFhYWBfYF9eXl5eXFxcXVxdXV1dXV1dXVxcXVxcXF1cXFxcXFpaWlhYWFdWVlZWU1NSUlFQTlBOTk1OTU1NTUtLS0pLSUlKSklJSUpKSUtKTExNTU1OT01OTlBQUVJTVVZWV1daWlxeXV5fYWBhYWNkZWRlZWZlZmZlZWVlZWVmZWZlZGRjYmNjY2JhYWBgYWBgX19eXV1bW1paWVlYWVhYVldVVlVWVVVUVFVUVVZVVVRWVldXWFhZWFpbW1xcXl9hYWFiY2RlZWZmZ2dpaWtrbWxtbW1tb29vb3BwcG9wcG9wb29ubm5ubm1ra2xsaWloaGdnZ2dmZmZlY2NkY2FhYWFgYGBhX19fX15fX19dXV1dXV5eXl1dXV1dXV1dXFxcXFxcXFpbW1pZVlZWVlNTUVFSUFBQTk9PTk1NTU1MTE1MTExMSkpKSktLTEtLTE1NTU1OTk9OT1BQUlNUVVZXWFhaXFxcXmBgYGFiYmRlZGVlZWdmZmZmZmZlZ2ZmZmZmZmZmZmVlY2RkY2JhYWJhYWFhYF9fXV5eXFtbWlpYWVhYV1dWV1VWV1VWVVZWVVZWV1dYWVhZWltbWltdXl9gYWFhYmNlZWVmZmZpaWlqbW1tbW5vb3BwcG9wcXBxcHBwcHBwcG5ubm5ubW1sbGpqamloaGhoZ2dnZ2RkZGRjY2NjYWFhYmFhYWFgYF9gYGBgYGBfYF9eX19gYF9fXl9eXV1cXFxcWlpZWVlYWFdVVVRTUlJSUk9PT05NTU1NTU1NTExMTExMTExMS0xNTUxNTU5OT09PUFFSVFRVV1dXWVpaXF1eXmBgYWFkZWRlZWZmZmdnZ2doaGhoZ2dnZ2hoaGdmZmZmZmZlZWVlZWVkZGNiYmJhYWBgYGBdXV1bWltaWllaWVlWV1hYWFZXV1dYV1haWltcW11dXV5fX2FhYWFiY2RkZWZmZ2dpamprbW1tbW5ubm9wcHBwcHBwcHBwcHBwcHBwb25ubm1tbW1sbGxramlpaWhoaGZlZWVlZGRkZGNjY2NhYWJiYGBhYmBgYGFgYGBgYWFhYWBgYGFgYGBgXl5eXVxcW1taWllYVlZWVlVUVFRRUVBQTk9OTk5OTk5NTk1OTU5PT01OTlBOT05PT1BRU1JUVFVVV1hYW1tbXF5gYGBhYWRkZWVlZmdnZ2dpaWloampqa2tra2pqamppamlpZ2hnaGZoZWdlZWVlZWRjYmJiYmFhYGBgXl1dXl1bW11bW1tbW1paWFpZW1laXFxcXF5dXV5fX2BhYWFhYmNkZWVmZmdnaWlqamxsbW5ubm9vcHBwcHFxcXFxcXFxcHBwcHBwbm9ubm5ubGxsbGtra2tpaGhoZ2ZnZmVlZWVkZGVkYmJjYmNiYmJiYWFhYGFhYmFhYWFgYGFgYGBgYF5eXVxcW1tbWlpZWFZWVlZWVVNUU1FRUlBPTlBPT09PT09OTk5OT09OTk9QUFBPUU9RUlNUVVVXV1haW1tcXV1gYGBhY2RkZGVlZWVoaGhpamppbGpqbWxra2trampqamxqamtqamppaWhpaGdmZ2ZmZWVkZGNiYmJhYGBgYV9fXV5eXFtbW1tbXVpcWlxbXF1eXV5fYGFeYGBhYmNjZGRlZWZmZ2hoaWpra2xsbG5ubm5wcHBwcHBycXJxcXFxcXFxcXFxcHBvb29vb21ubm5sbGxsampqamhnaGhmZmZmZWVlZmRlZWRkZGRkY2NjY2FiYmJiYmNjYmFhYmBgYWFgYGBgYF9eXlxbW1taWllYV1ZWVVRUU1NRUVJRT09PUFBQUFBOT09PUE9RUVFTUVNVVldXV1dXWFpbW1xdXl9gYmFjZGVlZWVnaGhoaWtra2xtbW1rbm5tbm5tbW5ubW1sbm1sbGtsa2tqa2ppaWlpaGhmZmZmZWVlZWJjY2FhYV9fYV9gYGBgXl9dXV1dXF1gYF5gX2FhYmBhYWJjY2RkZWVlZmdoaGlqa2xtbG1tbW5wcHBxcXFycnJycnJycnJycnJxcXFxcW9vb3Bvb29ubGxsbWtra2tpaWlpZ2dnZ2ZmZmZlZWVlZWVlZWRkZGRkZGRkZGRkZGRjY2NiYmJiYGBgYF9eXl1cXFtbWllZWFdXV1ZVVVVVUlNTU1JSUlJSUVFRUVFSUlNTU1NTVFRWVVZXWFlZWltcXF5fYWFhYWNkZGVmZmdnaWppamxsbGttbW1tb29vbm5ubm5ubm5ub25ubm5tbm1tbG1sa2tramppaWlnZ2ZmZWRlZWNlY2VhYmRhYGBgYGBhX19fX2BgYWFhYmBgYmJiYmNkZGVlZWVlZWdoampra2tsbG1tbm5vb29wcXFxcnNzc3NycnJycnJycnJycnJwcHBwcHBwbm5ubm5tbWxsa2pqamloaGhnZmdnZmdnZ2VlZWVlZWVmZWVlZWVlZWVlZWVlZGRjY2JiYmNhYWFfX15dW1xbW1paWFdXVlZWVlVVVVVVVVRTU1NTVFNTVFRUVVZXVVZXV1hZWlpaW1xeXl9hYGFhYmNkZmZmZ2hnaGpra2ttbW1tb29vbnBwb29wcHBwcHBvb3BvbnBwcG9vcG5ub25ubWxtbGxrbGpqamhoaGdmZmZkZWVlZGNjYWJiYGJiYWFiYWFiYmJjYmNkZWNkZWRlZWVmZmdoaGpqa21tbW1ubm9vcHBxcXJycnJzc3NzdHR0dHNzc3N0dHR0c3FycnBwcHBvb29vbm5ubmxtbW1ra2traWhoaWhoZ2dnZ2dnZmdnZmdnZ2dlZWVmZWVlZWVlZWViY2NkYWFhYWFgYGBdXVtcWlpaW1hZWVdXVldWVlVWVlVVVVZVVlZWV1ZWV1dYWFlbWlpbXV1eYWBhYGJjY2VlZmVmaGlqampsbW1tbm5ucHBvcnFycXFzc3NycnRycXNzcXNyc3Nzc3Jxc3JycHBwcG5ubm5ubWxra2traWlpZmdoZWdlZWRkZGVkZGNkY2JlZWVlZGRlZWVlZWVlZmdnZ2doaWtrbGxtbW1tbm5vb3BxcXFzc3NzdHR0dHR0dHV0dHR1dHR0dHR0dHNycnFycHBwcG5ubm5tbW1ubGxsbGtqa2ppaWlqZ2hpaWdoaGhnZ2dnZmZnZ2ZnZ2VlZmZmY2NkZGNhYmFgYGBgYF1cXFtcXFxaWllYWVlZWFhXWVhYWFdXWFhXWVhZWlhaW1lcW1xdW2BgYWFhYmFkZWVmZmdnaWlra2xsbm5ubm9xcXFxc3Nzc3V0c3V1dHN2dXV1dXV2dXV1dXR1dXRzdXN0c3JycnFwcG9vbm5tbWtrbWppamdpaGhnZmVnZWVlZWVkZWVlZWRlZWZlZWZmZmdnZ2hpaGpra2tsbm5ubm5ucHBycnJyc3Nzc3V1dXV1dnZ2dXR1dXV1dXV0dHV0c3Nzc3JycnJwb3Bwb25ub2xtbW1sbGxsampra2pqamppamlpaGhoaGloaGhnZ2dnZmZmZmZlZWVkY2NkYGBgYF9eX19dXF1dXFxcWltbW1tZWVpZWlpaWVlaW1lYWlpcW1tbXFxeX19gYWJiY2RkZWVmZmZoaWpqbW1tbW9vcHBycnJydHZ0dHZ1dXV3dnV1d3d2dnZ4eHd5eHh3eHd3dXd2dXV2dnRzc3NzcnFvb29ubm5tbGpra2lqaWlnZ2dmZWZmZWhnZ2hoaGhoZ2hpaWhpaWlqampra2xsbW5ubm5wcHBxcnJycnNzc3N1dXV1dXV1dXZ2dnZ2dnZ3dnZ2dnV1dXVzdHR0cnJycnBwcG9vb29vbW1tbWxtbGxsbGxta2tra2tqamtqampraWpqamdnaGhmZmZmZWVlZWRiYmJgYGFhYGBgYF5dXV1dXFxcXFtbW1tcXFxbXFxdW1xcXV5fYGBgYGFhY2JiZGVlZmdnaGlpamtrbG5ub29wcnNzdHR0dXd3d3Z4eHd3eHh4eXl5eXl7enp7ent6enx7e3p7enl6eXl4d3h4dnV2dHNzcXBwcG9vb21sbm1ta2lra2lnZ2hpa2lqaGhoZ2hpaWlqaWlqbGtrbG1tbW1ubm5vcHBwcnFycnR0dHR0dXV1dXd1dnZ2dnZ2d3d3d3d3dnZ3d3Z2dXV1dXRzc3RxcXBwcXBxb25ubW1tbW1tbW1tbW1sbG1sbGxsa2trbGxqamtqaGhpaGZmZmVlZWVlZWVlY2JkYmBgYGBgYGBgYF9fX15dXV5dXV1dX11dXmBgYWFfYGBhYGFiY2RlZGZmZmdnaGlqa2xsbG1ub3BwcXJzc3Z1dXd4d3d3enl5enp6enp7enx8fXx9fX18fXx9fH18fHx9fHx7e3t7e3l4eHh4d3Z0dHRycnJvb29ub21ubGxsbGpramxrbGxsbGxsbGxsbGxsa21tbW1tbW5ubnBwcHFxcXJxdHR0dXV1dXZ1dnZ3d3d3d3d3d3h4eHh4eHh3d3d3d3d3d3Z2dnZ1dHRzc3JycnFwcG9vb29ub21ubm5ubm5ubW1tbWxtbG1tbG1ra2traWlpaWZlZWVlZWVlZWRlY2NjYWFiYGBgYGFhYWFgYF9fX2BfYWBgYV9gYGFhYGFhY2NjZWZkZWVnZmhqaGlqa2tsbm5vcHFxc3N1dXZ3d3d5eXl5eHp7e3t7e3x7fXx9fX9+fn5/foB+f36Afn9+f31+fX19fX18fHt7eXp6eHh2dnZ2c3JycHBvb21ubm5sbG1ubm1sbGxsbGxsbG1tbW1tbW1tbm5vbnBwcHBxcXFzdHR0dHV1dnV2dnZ2d3d3d3h4eHh5eXl5eXl4eHl5eXl5eXl5d3d3d3V2dnZ0dHN0cnJycnBwcHBvb3Bwb3Bvb29ubm1ubm5ubW1tbWtsbGxpaWpqamlnZmVlZWVlZWVlZGRkZWJhYWFhYWFhYWFgYWFhYmJgYGFiYGFhYmNkY2VkZGVmZWZnZ2hqa2xsbW1tbm9wcXJzdHR2dnd4eHh4enp6enp9fX18fX5+fX59f36AgIB/goCCgoKAhIKEg4OBgoKBgYCAgIB+fn19e3t7e3l5eXZ2dnRzcnJzcHBwcG5vb29ub25ubm9vb25ubm5ubm5ubm9vcHBwcHBxcnJycnR0dHR1dXV1d3d3d3h4eHh5eXl5eXl5eXp6enp5eXp6enp6enh4eHh3d3d3dXV1dXV1c3Nzc3NycXFycnBxcXFvcHFwb3BwcG5ubm9tbW5ubGxsa2tqampoaGhmZmVmZmVlZWVkZGVkZGRkZGRkZGRjY2RkZGRjY2NkZGVmZmZmZmdnaGhpampqa2xubm9vcXBxcnJ0dXZ2d3d4eXp6enp8fHx8fn5+fn9/f4CBgYCCg4KCg4OChISFhIWEhYSFhYWEhIKEhIOCgoKAgIB+fX58fHx6eXl4d3Z1dXVzc3FxcnJyc3FwcHBwcHBvb25vbm9vb29wcHFxcXJycnNzc3N0dXV1dnZ2dnd3d3d4eHh5eXl5eXp6enp7ent7e3t7e3t7e3t5eXl5eHh4eHd3d3d3d3Z1dXV0dHN0dHRzcnNyc3JycnNwcXFvcHBwcG5ubmxsbWxqampqaWloaWdnZmZmZmZmZmZlZWVlZWRkZGRkZGRkZWVlZGRlZWVmZmZmZmZnaGhoaWprbGxubm9vcXFxcnN1dnZ3eHh4eXp7e3t7fX19fn5+foCAgIGBgoKChIWEhIWFhIaGh4aHhoeGiIeIhoWIhoaFhIWFg4ODgYCBf35/fXx8enp6eXh4d3d1dXZ2dnZ0dHJycnJxcXFxcW9wcXFxcnJycnNzc3N0dHR0dXV1dXZ3d3d3eHh4eXl5eXp6enp8e3x7fHx8fHx8fXx8fHx8e3t7enp6enp6eXl5eXl4eHh3dnZ3d3d3dnZ2dXV1dXV0dHRycHJxcXBwcG5tbW5ubW1tbWpqa2tpaWhpaGlpZ2dnZ2ZnZmZmZmZnZ2ZmZmZmZmZnZmdoZ2hpaWpqamprbG1tbW1ubnBvcXFyc3V2d3Z3eXl6enp6fHx9fn5+f35/gYGBgYGDgoWDgoWHhoWGiIaJiIuJi4iLiYuJiouKiYuKioqJiIeHhoaEhIKCgoCAfn5+fXt6enl4eXZ5d3d2dnV1dHR0cnJzc3JzcnJycnJyc3NzdHR0dXV1dXV1dnZ3d3d4eHh4eHl5enp6enp6fH18fX19fX19fX19fX19fX19fHx8e3t7e3p6eXl5eXh5eXh3d3d3d3h3dnZ2dnZ2dHV1dXN0cnJwcHBwb29vb21tbW1rbGxsa2tra2lpaWloaGhoZ2dnZ2ZmZ2dmZ2dnZ2dnaGdoaGhoaWpqampra2xtbW1ubnBwcXJyc3V2dnd4eHl6e3t8fH5+fn9/gH9/goKCgYKEhISGhYWHiIiHiYqJi4mMi4yMjIyMjI6NjIuMi4uKioqIiIiHhoaGhoSCg4N/f4B9fn18enp6e3t6enl5eHZ2dnZ0dXR1dHV0dHR0dHR0dXV1dXV1dnZ2dnZ3eHh4eHh4eHh6enp7fHx8fX5+fn5/fn9+f39/f39/f39+fn5+fX19fXx8fHx7e3p6e3t6enp6enp6eHh4enl4eHh4eHh3dnZ2dHR0c3FwcXFvb3Btb25ubG1tbWtsbGtsampqamlqampqaWpqaGpoaWpoamtqamtta2xsbGxtbW5tb3BwcHFydHJ0dXV2dnd4enp7fHx8fX1+fn5+gIGAgoKCg4KEhIaGh4aJiIuKi4qNjI6Oj42Pj5GQkZCSkJGRkZGPj4+PjoyMi4qKiIeGhoSEg4OBgH+Af358fH98e3x7e3l5eXh3d3h1dnZ2dXV2dXV1dnZ2dnZ2dnZ2d3Z3d3h4eHh5eXl5e3t7e319fX1+fn5+f39/f4CAgYGAgICAf39/fn9/fn5+fn5+fn59fHx8fHt8fHt8e3t7e3t6enl7eHh4dnZ2dnV1dXRzcnNxcnJwb3Bvbm9ubm1ubGxsbm1tbWxsbGxsa2xra2tsa2xrbWxtbWtsbWxsbG1tbW1ub3BwcXJyc3RzdXV3d3h4eXt7e3x9fX5+f39/f4GBg4OEg4SEhoaHh4mIiomLi42Mj46RkJKRk5GUlJSSlZSUlJSUlJKSkpGPkY+PjYuKiomJh4eGhYODgYGBf35/gH1+fn18e3p6eHh4eHd3dnZ1dnV2dnZ3d3Z2d3d3d3d3eHh5eXl5enp6ent7e3t+fX5+f39/f4CAgICBgYGCgoKBgoGBgICBgIGAf39/foB/f39/fn18fnx9fX18fHt7e3p6e3t7eHl5eXl4dnZ1dnV1c3RycnJxcHBwb29vb21ubm5tbW1tbW5tbWxtbG1sbWxsbG1tbW1ubW5ubm5vb3BxcXBxcHJzdHV1dnZ3d3h4eXp7e3x8fn5+f4CAgYGBgoOEhYSFhoeGiYeKiYuLjYyQj5CQk5OUkpWTlZWWlZaWmJaWmJaWlZWTk5KSkJCQj4yLioqKh4eHhYSEg4J/gYGAgH5+fXx8fHp6eXl5eXh4d3d3d3d3d3h4eHh4eHh4eHh4eXl5enp7e3t8fHx8fn5/f4CAgIGCgoKCg4ODgoODg4OCgoKCgoKCgoGBgICAgIB/gICAgH99fn5+fn19fX19fXt7e3t5eXl5eXh4eHh4dXV1dXV0cnJyc3FxcG9wb3Bwbm5wbm5ubm9ubm5ubm5tbm1ubm5tbm9ubm5vb29wcXFxcnRzdHR1dnZ3eHh4enp7fHx9fX5/f4CBgYKCgoSEhIaFh4eIiIqJi4uOjZCPkZGTkpSUl5aZl5mYmZiZmJqampmZmJmZl5WXlZWVk5GRkJCOi4uLiYeGhYWFgoWEhIKAgH9/fX19fXx6e3p5eXl5eHd4eHh4eHh4d3h5eHh4eXl5eXp7fHx8fn5+foCAgICCgoKCg4ODg4SEhYWFhYWEhYSEg4SEhISEg4OCg4KCgoKCgoKBgYCAgIB/f39/f39+fn5+fXx8fHt6enp5eHh4d3Z2dnZ1dHRzc3NzcnJycXBwcHFxcXBwcHBwcW9wcHBvcHBwcHBxcXBxcXJycnN0dHR1dnV2d3d3d3h5enp7e3x8fn5/f4CAgYGCgoODhIWGhoaIioqMjI+OkJCSkZSTlpaZl5uampmcm52bnp6enZ2dnZubm5uZnJmZmJeVlZOSkZCOjIuKiYiHh4SGhYWEgoGAgH9+fn19fHt6enp6enh4eHl4eHh4eHh4eHl5eXl6enp6fHx8fH5+fn6AgICAg4ODg4SEhISFhYWGhoaGhoaGhYWGhYSFhISDg4SDg4OCgoKCgoKBgYKCgYGAgYGAgH5+fn19fHt6enp6eXh4eHh3d3d2dXV1dHR0dXNzc3NycnJycXFwcHBwcXFwcXFxb3BwcHBxcXJwcXFycnNzdHR0dXZ3d3d4eHh4enp6e3x8fH5+f3+BgYCCgoKEhIaGh4eJiIqKjY2Pj5GRk5OXlpiXmpmcm5udnJygnp+fnp6goJ+gn5+dnZ2bm5uZmJiXlpWRkZGOjYuLiYeHiIeHhoWDgoGAgH9/fn58fHt7e3t5eXl5enp6enh5eHl6enp6e3t7e319fX1/f39/gYGBgYSEhISGhoaFiIiHh4iIh4eHh4eHiIeGhoeGhYWGhoaEhoaFhYWEg4ODg4KCgYGBgYGBgX6Af35+fX19fXx7enp5enl5d3h4eHZ2d3Z1dXV1dXV1dXR0dXV0dHV1cnJzcnNzc3RwcXFydHR0dHR0dHV2dnZ2d3d4eHh5eXt6enx8fX1+fn9/gYGBgYKDhISGhoeHiYmLi46OkJCUk5aUmZiamZubnZyfnqKhoqOlpaWlpKSko6OjoZ+foZ+enJyampqXlpaUkpKOjouLi4uJiYiIh4aFgoKBgYCAfn59fHx8e3t7e3p6enp6enp6enp6enx8fHx9fn5+f4CAgIKCgoKFhYWFh4eHh4qJioiJiYmJiYmIiIiIiIeIh4eGiIeHhoeGhoaGhYSEhISDg4SCg4GBgYGCgH9+fn19fX18e3t7e3l6enh5enp3d3h4dnZ3d3Z3d3Z0dHV1dHV1dXR0dXVzc3R0dXV1dXR0dHR0dHV1dnZ2dnd3eHh5eXp7e3t8fX1+fn9/gIGCgoKDg4WFh4eIiYmJi4uQj5GRlZSXlpqam5qdnJ2jo6GlpaelpaWlpamnp6enp6elpaOiop+fnZybm5qYl5WUk5GQjo6NjIuLh4eGhoWEgoGAgICAfn19fXt7fHt7e3t7e3t7e3t7e3t9fHx9fn5/f4CBgYGEhISEh4eHh4iJiIiLiouKi4qKiouLi4qLi4qJioqJiIqKioqJiYiIh4eGhoeGhoSFhYSEhIODgoCBgYGAf39/fn58fHt7e3x6e3t7eXl6enh4eHh4eHh4eHZ3d3V2dnd2dnZ2dnZ2dnZ1dXV1dXZ2dXZ2d3Z2dnd3eXl5enp6ent7fHx8fX1+gICAgIKCgoSGhoaGiIiKio6OkZGUlJWVmpqZmZ6doqCkpKalqKinp6mqqamsq6qqqampp6ilpaWko6Kgn52bm5iYl5WSkZGRkI+NjYqIh4eGhYWEgoCAgH5+fn18fHx8e3t7e3t7e3t7e3x8fX19fn9/f4CBgoKChYWFhYeIiIiJiYqJi4yLi42MjYuNjI2MjI2Li4yLi4qKioqKiYmJiImIh4eIh4aFhoaGhISDg4KEgYGCgYGAgH5/fX59fnx8e3t7fHp6ent5eXp6eHh4eXh4eHh3d3d3d3Z2dnZ2dnZ2dXV1dnV2d3V2d3d2dnZ3eHh5eXp6enp7fHx9fH1+fn+AgICCgoSEhoaHh4mJi4uPjpKSlJSUmZqamqCgn6OjpqWop6qpqa6srq2trayrqqysq6uqqqiop6akoqOhn52bm5mZlpSSkZORkI6Li4qJiIiEhISCgICAf39+fX58fH18fHx7fHt8e319fX1+fn9/gICBgoOEhIaGh4eJiYqKi4yMi42NjYyOjY6Njo6Ojo6OjYyNjYyMjY2MjI2MjIyLi4qKioqKioiGh4aHhoaEhISCgoKCgIB/gH9+fn59fn59fHx8fHx8enp6e3t6e3l5enl5eHl3eHd3d3Z3d3d3d3d3d3Z2d3d3d3d3eHh3d3h4eXl4eHl5enp7fHx9fX5/f4CAgoKEhIaGh4eJiYuLj4+Tk5SUmZmbmp+go6GmpKmnqqirrq6urbGwsLGxsbGxr7Cur62tq6uqqKelpaOjn52cmZmYl5SVk5KQjY2MiomIhYWEhIOAgYB/f39/fX19fXx8fHx8fH19fX19fn9/gIGBgoOEhISHh4eIioqKi4yMjIyPjo+PkJCQj5CQkI+QkI+Pj4+OjY6NjYyOjIyMjIuKioqKioqKiIiHh4aGhISEhIKCg4KCgIGBf39/fn9+fH19fHx8fHt6e3t7e3p5enl6enh5eXh3d3h4d3d3d3d3d3d2dnd3d3d3d3h3d3d4eHl5eHl5eXp7e3x9fX19f4CAgIKEhISGhoeHiomMjJCQk5OTmZmZm56foKWkp6apqKuqrq6urrCysrGxsbGxs7OysLKvsK+sq6qnp6ekpKOfnZybmpiXl5SUlI+NjYyKiIiIhoaEhIGBgIB/f35+fX18fX19fX19fX5+f39/f4ODg4OFhYWGh4iIiYuLi4yOjo+OkZGRkZGRkZKSkZKRkpKSkpOQkZCSkpGQkZCQkJCOjo6MjIyMi4qKiYmIh4aGh4aGhISEhIKDgoKAgX9/fn5+fn19fX59fH19fHx8fHt6ent6enp6eXl5eXh5eHh4d3d3d3d3d3Z2d3d2dnZ3d3d3d3l5eHh5eXp6fHx8fH9/f4CCgoSEhoaGiIuLi46RkZGVmZqam5+fpKOnqKiprq2ssrSzsLS2t7e4uLi4uLi3t7a0srCysbGuq6qpqaelo6OgnJubm5mZlZSTkI+Oi4uJiYeGhYSCgoGBgH9/fn19fX19fX19fn5+fn9/f4GDg4OEhoeHh4mJiouNjY6OkJCRkZOTkpKTk5OTlJSUk5KSkpKUlJKSlJOSkpORkZCQj4+PkIyMjI2LiomKiYmIh4eGhoWEhISCg4KCgIF/gH9/f35/fn5+fX19fXx8fHx7e3t7e3p6enl5eXl4eHh3eHd3d3d3d3d2dnZ2dnZ2d3d3d3d3eHh4eXl6e3p8fH1/f4CAgYGDg4WFhYiLi4uOkZGVlZiZmp2gn6Wkp6eorK6usrK0tLm2tra4uLi4uLi4uLe2uLa2tLSxsbCtraqrqKalo6GdnZ2ampqVk5ORkI2MiYmIh4WFg4KCgYGAf39+fn5/fX1+fn9/f35/gYGCg4OFhYSGh4eKi4qNjo+PkJKSkpKUk5SUlZaVlZWVlZWWlpaWlZSVlJWUk5KTk5OQkpCRj5CQkIyNjIyKi4mJiIiHh4aFhIWEgoOCgoGBgICAgICAf39+fn19fn59fX19e3t7e3t6enp6eXl5eHh4d3h3dnZ2dnV1dnZ2dnV1dXZ3d3d3d3d3eHd4eXp6ent9fH1+f4GBg4OFhYWIiouLjpGRlJWYmJydoKGmpaenrKyusrKytrW6t7y9vb6/v7++vr29vLq4ube3tLOysLCtrKqopaWiop6dm5ubmpOTk5GOjY2KiYmGhoSDgoKBgYB/f39/f35/fn5/gH9/gYKCg4OFhoaGh4mKi4yNjo+RkZKTk5SUlpWWlpeYl5eYmJeXlpaWlpeXl5WWlZSTk5OTk5OSkZGQkJCQjo2OjIuKiomJiIeGhoaFhIOEgoKBgoGBgICAgH9/f39+fn19fX19fXt8fXx7enp6eXl5eXh4eHd4d3Z2dnZ1dXZ2dnZ1dXZ2dXV2dnd3eHh3eHl6enp7fHx9fn+AgIKDhIWEiIqKio6RlJSUl5ucnKKhpqanrKyssrKysre8vLq8vb2+wL+/vr69vby+vry8ubi3s7Sxr62sqamnpKSknp+em5qVlJSUkpKNjIqIiIiFhISDg4CAgIB/f4B/f3+Af39/f4KCgoSFhoeHi4uLi4yMj5CRkpKTlZaVlpeXl5eZmZmZmpmamZqZmZmampqamZmZmZeXl5eWlpSTk5GSkJGQj4+OjIyKi4mIiIiGhoaGhYSDhISDgoKBgICAf39/f39/fX59fX18fHx7e3p6eXl5eHh4eHd2d3Z2dXZ2dHNzc3Jyc3JycnFyc3R0dHR0dXV2d3h5eXl7fHx9f4GBgoOFhoiKi46PkZGXl5ucnaGlpaWprK2utLW2try+vr6+wMDBwcTExMTDw8LCwMDAwL+9uri3tbSyr62qqqampaKgnp6amZaVlJKSjo2KioiIhoWFg4ODgYGAgICAf3+AgH9/f4KCgoSEhYaHh4uLi4uMjpCRkpOUlJaXmJiZmZmZmpqZmpubm5qbm5qampqampyZmZmal5eXmJeWlJSSk5GTkJCPjo2Mi4uJiYiJhoeGhoWEhISEg4KCgYGAgIB/gH9/f35+fX19fHx7e3t6eXl5eHh4eHh3dnd2dXV1dXRzc3NycnNycnJycnN0cnR0dHV1dnd3d3l5e3x8fX9+gYCChIWIioqOjpGRlpebnKChpaWpqayts7S0tru8vr6+w8DAwcLExMTEw8PCwsbAwMC/vru5t7W0srGvrKqopqWjpJ+enZqal5eSko+Oi4uJiYaGhoSDg4KBgYGAgIB/gIB/gYGBgoSEhIWFh4eLi4yNj5CSkpOVlpeYmZmZmpuampucm5udnJycnZ2cm5ycnJudnJyZm5qZl5mYl5WWlJSSk5KQj5CPjYyLi4qJiYeHhoaFhISEhIOCgYGAgYCAf4B/f39+fX19fXx7e3t7enp5eHh4d3d2dXV1dHNyc3JxcHBwcHBwcHBvcHBwcHFxcXRycnN0dnZ4eHl6e3x+fn+Ag4SFhomJjY6RkZaXmpugoKWlqamrsbO0tLu7vL6+wsPExsjJycnJycnJyMjGxsbAw8HBv728uLa1srKuq6mopqWjnp2bm5qXkpKPj4yLi4qHh4eEg4ODgoKAgICAgICAgICBgYSEhISHiIqKi4uNj5GSk5SVl5eXmZmbm5ycm5ydnZ2cnp2dnZ6enZ2enJycnZ2dnJuamZmZmJiXl5aUlJOSkY+Qj46NjIyKiYmJiIaFhoSFhISDgoKBgYGAgICAf39/fn19fX17e3t7e3p6eXh4eHd2dnV1dXRzcnNycHBwcHBwcHBvb3BwcHBxcXBwcnJzdXZ1dHd4eXp8fX19f4KDhYWIiYyNkZGWlpmfn6ClqampsLGztLq7u7y+wsLDxMbIycnJycnJycjIxsbGxsPCwL++vbi3trKxr6ypqKimoqKim5mZmZSTkJCMjIqKiIaGhoSEgoKCgICAgYGBgYCDg4OFhYaGiYmJiYyNjo+SlJWWmJiYmJqam5ucnZ6dnp+enqCioaCgoKCgoaCgn6Cgn56enJubnJuamZiXl5aVk5OTkpCQkIyMioqLiYeHhoaGhoSEhIKBgYGBgIB/fn5+f319fHx7e3t6eXl4eHd3dnZ1dXRzcnFxcHBvb29vbm1tbW1tbWxtbW1tbW5ubm5vb3BwcnR1dnd3eXt8fYCBhISEiIqLjZKTmJmanaCjqKiqrbGys7m9v8HAxsbHx8vLy8vNzc3Nzc3NzcvKysrHxsXDvr6+vrq3s7Kwq6urp6ejo52cmZmWlZGRjo2LioiIhoaFhIODgoGBgYGBgYGBg4ODhIWFh4mJiYmNj4+RlJSVl5iYmZmcnJycnp6foaChoaGjo6OipKKioqOjoqGjoZ+foJycm52cm5qamJiWlpSUk5KRkJCNjIuKiomIh4eGhoaEhIOCgoGBgYCAf35+fn19fXx8e3t6eXl5eHd2d3Z1cnRzcnJxcHBub29vb25tbWxtbW1sbW1tbW1ubm5ubm9wcHFzcnV3d3l4e3x+f4KEhIiJio2Rk5aYmp2go6epqq6xsri5vb/BwcbGx8vLy8vPzc3NzdHNzc3LysrKx8bEw8S+v7+6t7SzsLCrq6iopKSenpmZlpaSko6Oi4uIiIaGhYWEg4KBgYGBgYGBgoODg4OEh4eJi4yMjZCQkZSVl5iYmZqcnZydn6Cen6Kio6OjpaSkpKWlpKSkpKOipKOioKGgn5ydnJubm5mZl5eUlZSTkZGQjo2Li4uJiIeHhoaGhISDgoGBgYGAgH9/fn19fX18fHt6eXl5eHh2dnZ1c3FxcXBwcW5ubm1tbWxubW1sbW1tbGlpaWlqa2trbG1tbm9tcHFyc3V2eHl6fX6AgoSGiIqLkZKWl5udoKOnqKmwsLK4ub2/wMTGxsnMy87Pz9HS0tPR0dHNz8/OzszLysjExL+/vru5t7CwsKuoqKiln56emZeXk5OQj4uLiIiIhoaFhISCgoKCgYGBgYODg4ODh4eHiouMjY2PkZGVl5iZmZqdnZ2en5+hoqKjo6SkpKWlpaWmpqWlpqWkpKSko6KioaCfnp2cm5uamZiXl5WUk5GRkI2Oi4uKiYiHiIaGhoSEg4OBgYCAgIB/fn19fX18fHt6eXl5eXh2dnZ1dHJxcXFwcG5ubm5tbW1sampqamlpaWhpaWlpamtra2xtbW5sb29xcXJ0dnd4en1+f4KChYeJi5CRlpabnJ6jp6ipsLC2t7m9vsDGxsjKzM3Ozs/R0tLT0dHR0c/Ozs3My8nHxMTEv727uLewsLCwqKioqKOcnJyYmJOTkJCMjIqGhoaEhISEgoKCgoKCgoKDhIWFh4eHi4yNjo+RkZKVlpiZmp2enp+goKCgo6SkpaanqKimpqanp6inp6mpqammpqampKWjoqKgn56cnJubmZiXlZSTkZCQkIyMi4mIiIeGhoSDg4OCgYGCf35+fn18fHx6e3t4eXd3d3d1c3JycXBwb25ubm1sa2tramppaGdnZmVmZmZmZWVlZWVmZ2dnaGlqa2xsbW5vcHJ1dnh6fH6BgYWIiYuRkpSXmZ2fo6errbCytru9wMHExsrMzc/R0tTU1dbW19fW1tbW1NTSz8/NzMrHxsPAvr27trGxsa2op6ejnZycmJiUlJCQjIyJiYaGhYSDg4KCgoKCgoKCgoSEhYeHiouLjI6QkJKVlZeYmZqdnp6foKCgo6Skpaenp6inqKiop6ipqKmpqampp6ampqWlpaOjoaCem52cm5qYmJaUk5KQkJCMjIuJiIiHhoWEhIODgoGBf39+fn19fXx6enp6eHh3d3dydHNyb3FwcG1ubm5qbGtramppaWdnZ2ZlZmZmZmVlZWVlZmdnZ2hpampsbG1tb3BxdXh4eXt9foGEhoiJj5GTl5mdn6SnqKyxtLa7vsDDxMjKzM7Q0tPU1tXW1tfX1tbV1dTT0c/OzcvKx8PCvry8u7a2sbGtrKenpJ6dnZmYlJSQkIyMiYmGhoWFg4OCgoKCgoKCgoSFhYaHiYmKi4uPj4+UlJWYmJuanZ6fnqCjo6SlpaenqKipqqipqaipq6mqqampqaioqKampaWkpKOgn5ycnJubmZiWlZSTkJCQjIyLiYmIh4WFhISDgoKAgX9/fn19fXx6enp4d3Z2d3RzcnRwb29wbm1tbmtqamloZ2dmZmZlZ2ZmZWZmZmZlZWVlZWZnZ2VmZmZmaGlpa21tb3N0dnl6e35/hIWHiY6QkpeanaClp6mtsbS2u77Bw8fIy8zN0dLW1tbZ2drb29ra2dnY1tbT0dDOzcrIxsTBwL62trKyrKqqpqWfnp6ZmZWVkJCNjYiIiIaGhoKCgoKCgoKCgoKEhIWFh4iIiIuOjo6UlJSUmpubnZ2enp+ipKSlqKioqKmqqqqqq6qrrKurrKmpqamoqKipp6empaWjo5+dnZubm5mYlpWUk5GQkIyMi4mJiYaFhYSEgoKCgIB/f319fX17enp6d3d1dXV0cnFxcG9ubm5tbWtramppaGdmZmZlZWVkY2NiYmJiYmJiYmJiY2RlZmZmZWdpaWtsbW5wcXR2eXt8foKEhoiOj5OXmp2fpaeqrLG0uLu+wcbHyczNz9HV1tbX2dra29va2dnY19bV09HPzczKyMbDwL68tra2srCpqamjo52dmZmVlZCQjIyIiIiGhISEhIGBgYGDg4ODhYWGhoiIi4uQkJGRk5SVlpianJ6eoKCjpaWlpaeoqamqqqurra2trq2ura+vr6+vqqqqqqqqqKenpaWkoqCenJuZmJiXlZSTkJCMjIuKiIeGhISDgoGBgX9+fn57e3t7eHl2dnV1dXNzcXBubm5ta2xraWhoZ2dmZWVkZGRjYmFiYWFhYGBgX19fX2BgYGBhYGFjZGRkZmZnaWtsbnBydHd5fH2Bg4aIjI+SlpqbnaWnqqyxtLe+vsLGyMrMztLU1tfY2dvb3Nzc3Nzc29rZ2NbV0tDNzMvKxcW9vbq6srKwqampo6OdnZmZlZWQkIyMiIiIhYSEg4OBgYGBgoODg4WFhYaIiIuLj5CRkZOTlpadmp2eoKCjo6alpaWoqKmpq6urrK2trq+urrCwr6+vr6qqqqqqqqiop6alpKKgn52bm5iYl5SUk5CQjYyLiYmHhoWEg4KBgIB+fXx7e3t7d3d4dnZ1cnJycHBtbW1sa2praWlnaGdnZmVlZGRjYmJhYWFhYWBgX19fX19gYGBgYWBhY2JkZGVmZmhqa21wcXN2eHt9f4GFh4qNkpSYm6Gjp6mssbS3vr7CxsjLzdDS1dbX2Nvb3Nzc3Nzc3NrZ2NjV1NHPzMvKx8XFvr+6urOzsKmpqaOjnZ2ZmZSUkJCMjIiIiISEhIODgYGBgYKCgoOEhIWFiIiKi46PkJCUlpeYnJyen6Cjo6Wmpqamqqqqq6ytra6vr7Cwr7Cwsa+vr6+vra2rqqqqqKempaSioZ+dm5uYmJeUlJGQkI2MiomJhoWFg4OBgX9/fXx7ent5eHd2dnR0c3FwcG9vbWxrampnZ2dmZWVkY2JiYWFhYF9eXV1dXFxbW1tbW1tbW1tcXF1gXWBhYGFjZGVmaGhrbW9wc3Z5e36BhIWJjJKUmJqeo6eprbG0ur6/w8bIzM7R09bW2Nrc3d3e3uDg4ODd3Nzb19XU09HPzczFxb/Aurq0tLCpqamjo52dmZmTk5CQjIyIiIiEhISCgoGBgYGCgoKCg4SEhIiIioqOj4+QlJWXmJqcnZ6go6Olp6ampqurq6uurq6wsLCwsbCwsbGvr6+vr6+trKqqqqqnpqWjoqGenZubm5iXlJORkJCOjIqJiIaFhISCgIB+fn18enp5eXh3dXZxcXFvbm5tbG1qaWppZmdmZmVlZGJiYmFhYV9fXV1dXVxbW1tbW1tbW1tbXFxcXF1eYWFhY2RlZWdoamtub3J0d3p9gYOGiYyQlJabnqOnqa2ztrq+v8PGyczO0dXW19na3d3e3t/g4ODg3Nzb29bU1NHPzszJxcXAwbq6tLSurqmpo6KdnZiYk5ORi4uMiIiFhoKCgoKAgYGBgYKCgoWFhoaIioqLj5CSkpeYmJmdnZ2epKSlpaioqKisrKysr6+vr7GxsbKys7OysrKzs7Gxsa+vr62sqqampqWkoZ6dnZmZl5WTk5CQjYyJiIiGhISCgYB/fX16enp4d3d2dHBxcW1tbW1samlpZ2ZmZmVjY2VgYWBgYFtdXl1aWllYWVlXV1hYV1dXV1ZWVlhZWVlZW1xdXmBhYWRlZmhqbG1wdHZ4fH6ChIeLkJGVmp2jpqqssLS7vL7Cx8nLzNLT1tfZ29zf39/g4eDf393c3NvZ1dTT0M/NzMfGwMC6urS0ra2op6Ghm5uXmJKSj4uLi4aGhIWCgoKCgICAgYGBgYKEhYWGiImJio+PkJGWl5iYnZ2dnaOkpKSoqKiorKysrK+wsLCysrKzs7O0tLKzs7OxsbGvr66trKqqpqalo6GfnZ2ZmZeUk5OQkI2LiYiGhoODgYB/fnx7enp3d3Z1cnJwcW5tbW1taWppaWZmZmZjY2NgYGBgYFtbXFpbWllYVVdXVlVXVlRUV1dWVlZXWFVYWVpcXF1fYWFiY2ZmZ2psb3F0dnt+f4SHiY2RlZqdoKaorbC0tr2/wsXKzM3Q1dbY2dvc39/f4OHg39/f3Nzb2NjU0s/Ny8jFxb+/ubmzsqyspqahoJublpaRko6Ki4uGhoOEgYGCgn+AgICBgYGBg4SFhYeIiImPkJKSlZaXmJ2dnZ2jo6SkqKioqK2srK2wsLGws7OztLO0tLWztLS0sbGxsK+vrayqqqampaShn52dmZmXlZSSkJCMiomJhoaDg4CAfn17e3p6dnd1dHFycG5ubW1qaWlqZmZmZmNjY2NgYGBgXFtbW1xZWVpWVVVWVlVUVFJSU1FSU1NWU1RVVVZYWVlaW11fYGFkZmdobG5wdHZ6fH+Dh4mNkJOYnKCmqKywtbe9wMPGyszO0dXX2drc3N/f3+Hh4N/f393c29jX1tLQzszLxMS/vrm5srGrq6Wln5+ampWVkJGMioqKhIWCg4GBgYF/f3+AgICBgYODhISHiIqLj4+QkpSVlpadnZ2do6Ojo6ioqKitra2tsrKysrS0tLW1tra2tLS1tbGxsbGvr6+sqqqqpqSko56dnZmZl5STkZCQi4qKhoaGgoKAgH19e3p5dXV2cnBxcG5ubm1qamlpZmZmZmRjY2NgYGBgXlxbWltXVldWVlVVUVFRUVBQUFBRUlJTUVNUVVVWV1hZWVtcXl9gYmRmZ2lsbnB0d31+gYSIjJCVmZyfpqmssLW5vMDEx8fN0NLU2Nnb3N3f39/f4ODf397c29vX1tXTzs3LysPCvr64uLGwqqqmpZ6emZmTk46OiYmGh4KDg4J/fn5+fn5+fn9/gICChISEiYqKi46PkZKXl5iZnZ6en6Gjpaepqamprq6urrKysrK1tbW1t7e3t7a2tre1tLSxsbGvr62qqqqmpaOjnp6ampeUlJOQkIyLiIiEhIOAgH57e3l5d3VycnBwbW1ramppZmZmZmViY2JgX19eXVxbW1lZV1ZVU1NSUlFQT05OTk5OTk5OTk5OTk5PT09SUlRVVlZYWVtdX2FhZWZoa21vcnd6fICDh4qOkZiam6Onq7CyuLu7wcfIys3R09XX29vb3d3e3t/h397c3dzb2NfV0tDPy8jDwcC/uLewsKmppKKdnZiYkZGNjYeIhoaBgoKAf39/fn5+fn5+fn+AgYKEhIiJioqNjpCRlpeYmJydnZ6kpKenqampqa6urq6ysrKztba2tre3uLi2t7e3tbSzsbGxsLCtraqqqKWjop6empqXl5ORjo6Li4eHhIOBgX9+enp3eHZ0cnBwbG1sa2pqZmZmZmJlYWFhYF9fWltbWllYVlZUVFNTT1JQUE9OTk5NTU5OTk5OTk5OT09PUFFQU1NVVlhZXF1gYGJlZmlrb3J2eXx+g4aJjpGVm5yjp6musra7vMHCycrNz9TW19jb293e3t/e3t/e3Nzb2djW09HQzcjGwr++vbe2r6+np6Ggm5uWlpCQjIyHh4ODgIGBfnx8fHx7fX1+fX5+f4GBgoSHh4iJi42OkJWVlpecnJydoqOlpampqamurq6us7Ozs7a2t7e4uLi4t7e3uLe3trWxsbGxra2qqqino6Kenpqal5aSkY6Oi4qHh4ODgH99fHl6dnd0c3BvbmxsaWtmZmZmY2NiYmBgX2BbWlpZWVdWVlRTUVROT09NTU1NTk5OTkpKS0xLS0tLS0xNTU9OT1FSU1VWWFpcXmBhZGVna21wdHd7foGEiYyRlpudo6eprrO3u77Bw8nLzs/S1tjY29vd3d3d3t7d3dzb2tnY1dHQzcvJxcLAvrq1s62spqafnpqalJKMjouLhoaCgn+AgH18fHx8ent7fHx9fn6AgIGBhYeHiIuNj5CTlJWWmpqbnKGio6Opqamprq6urrS0tLO3t7e3uLi4ubi4uLm2trW1sbGxsa2traqnpqainp6ampaWlZCNjYmJh4aDg4B+fXt5eHZ1cm9vbW5saWlmZmZmZGNjYmFgXlxbW1paVlZUVFJRUVBOTk5PTU1NTUpKSkpKSktMS0tLS0tMTE1MTk5QT1BTVFZYWFxfX2BjZmlrbnF3eXyAhIeLkZWZnaOlqa6zt7q+wsTGy8/R09XY2Nnb3d3d3d7e3d3b2tnX1dHQzMvJxsXAvLq3srGqqqaenp2ZmZGRjImJiYSCgoJ8fHx9enp5eXh5enp7fH19f4CBg4aHh4iNjpCSk5WXmZucnJ2io6Slqaqqqq+vr6+zs7OzuLi4uLi4uLi5ubm5uLe3trW1sbGwrKysp6elpKGdnZyYmJOTjo6JiYaGgoJ/fnt7eHd1dG5ubm1qamdnZWVkZGBgYGFcW1tbWFhYVVFTU1BOTk5OTU1MTExKSkpGR0hJSEhISEdHSElISUtLTExOTU5PUVJWV1haXV5hZGZna21uc3d7fYKHioyVlpidoqWsrrS3uL7ExcbJz9DR19fY2Nvb29vc29ra2tnX1dTQzs3MyMPDvry6t7GwqqqjoJyblZWOjoqKhoaAgX9+ent7eXZ3d3h3eHh5ent7fH5+f4CEhYaHi4yOkJKTlZebm5ucoaGjpKipqamurq+vs7Ozs7i4uLi5ubm5ubm5ube3trW1tbGxsKysq6enpKShnJycl5aTk46OiYmFhYGBfn55end2c3Fubm5qaWhmZ2VlZGFgYGBbXFtbVlhVVVVRUk9QTk5OSk1KSkpKSUdIRkhIRENDQ0RHR0hIRkhJS0tLS01NTk9RU1VXWVtdX2JkZmptbnF3e32ChYqMkJeYnaKlq6+wuLm+v8XGysvR0tPY2NnX29vb29va2djX1dPS0M3LxsbBv7y4tbSurKemoJyXmJKSjIyGhoKBfn98fHl3eHh0dXZ2dXZ3eHd5ent9f4CAgoSEhYyMjo+Sk5WWmpqbm6CgoaKnqKiorq6urrOzs7O4uLi4urq6urm5ubm5ubm5tbWxsbCsq6unp6OjoZybm5aWkpKOjomIhIWAgH18eXh1dnFwbm5qamdnZWZlYWFhYFxcW1xXV1ZWU1NSUU5PT05MS0pLSklJRkVFRkZDRERDQ0NEQ0NDRERERUVJSkpMTE5PT1FTVVdaWl5hY2Zoam5xdXl9gIKKjJCXmZ2ipaqvsbi5v8DFx8vMztPT1NTZ19fX29jX1tXY1dLS0M7LyMTCv724trSwq6ulpJyZmZaPj4iIg4ODf319fXp2dnZ3dHR0dXR1dnd1dnl6fH1/gIGChISHioyOkJKTlJmampqen6Cgp6enqK6urq6zs7OzuLi4uLu7u7u5ubm6ubm5ubW1sbGwq6urp6ejo6Gcm5uWlZKRjo6IiIWEgIB7e3h4dHRwcG5ra2plZmVmYWFhYV1cXFtYV1dWVlNRUU1OTk9MTEtKSEhHRkVEREVCQ0NEQ0NDQ0NDQ0NERERFR0hIS0xMTk9PUlRWWVtdYWJlZ2htb3N3fICCh42Qk5mdoqipr7Gyur/AwcfLzc7P09TV1dfX19fX19bV1tXR0M7LycXCv727trSysKeno6KamJKSi4iIiIR/f393d3d3cXJyc29wcHFxcnJzc3V2d3l7fH6AgoSFiImKi5CRkpKYmZqcnp6ioqenqKisra+ws7O0tLm5ubm7u7u7vLy7u7q5ubm2tbKxsLCwq6mppaWjnZ2cl5eRkY6NiIeFhH9/enp6dHJybm5raWhlZGVlYF9fX1pZWltVVFRTUk9PT05LS0tLSElJRENDQ0RCQ0FCQUFAQEBAQEFAQUJDQkNDQ0NGR0hKS01NT09TVFlZW19hY2Znb3Bwd319hIWJjpGVmZ+ho6mys7O4vr/BxMnKys/Q0NHT1NTV1NPS0dDPzczKyMbBwb+6uLWvr6umpKGdlpSOjomHhYN+gHp6dnd3cnBxcW1tbm5wbW5vcXJzdXZ3eHl7foCChIeHiIqPj5GRlpeYmZ+foaKmp6enq6utr7Ozs7O4uLi4u7u7u7u7u7q5ubi4tra1tbCvr6upqaWloqGbm5eWkZGNjYeHg4J+fnp6dXRxcW1tbGlmZWNkYGBgX1paWVpVVVRTU09PT09MS0tLSEhIRERDQ0NCQUJBQkFBQEBAQEBBQEBBQkFCQkNDREZHSEpLTU9PUVNVWFpcYmVmZmxtbnV7e4ODiY2QlZqboqapq7O0ubrAwsTFysvL0NHR09TU1dPS0dHOzczKyMbDv766uLaxq6iopp+dmJSRjIyEhH9/fHx4dnZvcHBwbGxtbG1tbmtsbm5vcHJzdXd5eX1/gIOFh4eKjY+QkpSWl5icnJ2gpaampqytrrCysrOzuLi4uLu7u7u8vLy8urq5uba1tbWvr6+sqamlpaGgm5qWlpGRjIyGh4KCfn57enZ1cHFtbWxnZmZjZGBgYFpaWllWVVVUUE9OT09LTEtISEhHREREQ0FBQkBBPkA9Pj4+PT09PT0+P0BAQUFBQ0NDRUhISktOT1BRVFZaW2FjZGZrbG50eXqBgYmMkJOam6KnqquztLm7u8PFxcbLzMzN0c/Pz8/Qz87NzMrHyMTCv726t7OxrauopKCem5aPjYiIgYGBe3d5d3Jubm9vamtra2pqamppamttbW5vcXN2d3h7fX6Ag4OGh4uMjZCTk5WWmpqbnKSlpaWqqqytsrKysri4uLi7u7u7vLy8vLm5ubi1tbS0r6+urKmppaWgnZyZlpaRkYyMhoaCgH5+e3d2dW9wbGxnZ2dmY2FgYFtbWlpWVlZVUVBQT09LS0tISEhIQ0NEREFBQUI/Pz0+PT0+Pj09PT09PT4+P0BAQEJCQ0RGR0lKTE1NT1NWV1pcYWNmamtrcnh4gICIio2Sm5ydp6qsrrS6u7y+xcbHx8zMzc3Pz8/Pz8/NzMrHxcPCv725t7Owraimop6bmJWSi4eEgn97eXlycnJyamprbGVmZmhlZmZmZmdoamtsbW9vcnR1eXt9foGChYaJi42OkpOVl5ucnZ2go6Wmq6usrLKysrK3t7e3u7u7u7y8vLy6urq6tra2tbGxra2qp6aloZ+cm5eTk5KMjIaGgoJ9fXh4c3NubmpqZWVlYmBfX1pZWVpUUlNUT05OTE1KSkpKRkJCQ0JDQkI+Pz89PTw8PDs7Ozw6Ozs9PDw8PD0+P0BAQkNDREZISktNTk9TU1hZXV9hZGhpbm54eX9+h4aPj5WbnJ2npq+usri5ucC/xMHGx8jJy8vKycjIxsXFwsC+vbq2s7OvrKimop6emJaUj4eEgIB6eHdzcm1ubWlqamZlZWVmZGVlZmRmZ2doaWtsbnBydHd4e32AgIKFh4mKjY+QkpWZmpucoqWmpqqqq6uysrKyt7e3t7u7u7u8vLy8urq6uri1tbOxsa2tqKalo6Gfm5mXlpKRi4uGhoGBfHx3d3JybW1paWVlYmJgYFpaWVlUVFJST09OTkxNSkpKRUVCQkNBQj8/Pj48PT09PDw6Ozs5Ojo7Ojo7PDw9PT4/P0FCQkNDSElKTU1OUlNXV11dY2NnaG5udnZ+foaGjY+VlZ2dpqSurLKyubq/vcPAxsfIycvKycfIx8XFw8G/vbu2tbGvrKqmop+bmZSRjYuAgH58dXNzbmxuaGhoZGRkYmJkZWBhYmJkY2RlZmdoamxub3F0dnd7fX2AgoSGiYqOj5GTlZaZmqCioqSoqKmpsbGxsba2tra7u7u7vLy8vLq6urq3t7aysbGtraqqp6Shn5yblpWQj4qLhoaAgXx8dndxcW1taGhlZWJiYVxbWlhVVVRRT09PTU5LS0pFRUVDQkJCP0A+Pz0+Ozw5OTk5OTo5OTg5OTo6Ojs7PD0+Pj8/P0JCREVHS0xNTVFSVldbXGFiZmZtbXNzfX2FhIuMlZWdnqSkq6mysrK6vbvAv8DAwcHEw8PCw8LAv7+8ure1srCrqqijoJyYlZKQjYqHe3t5d3Bubm5oaGhmYWJiY2BgYF5eXmBhYGFiY2VlZmdpam1ucXJ0d3p8fn+Cg4WIi4uPkZOXmZuen6Chp6eoqLCwsLC2tra2u7u7u7y8u7u6urq6tra0tLGxra2qp6WjoZ2cmZWUk46KioaGgIB8fHZ2cHBsbGdnZWJiYlxcW1tWVlVVT09PT0xNSUpFRUVFQkJCQj4/PT49Ozs8OTk5OTk4ODk4ODk5OTo6Ozs8PT0+Pz9CQ0RERUlKS0xPUFRVWl5fYWRkbGxxc3x8g4OJipWVlZ+jo6insrKysrq5wL3AwcHCxMPCwsLBv76+ure1srCtqqiloJ6YlZKPioeFgnt3dXNsbGpqZGRkZF1fYGBbW1xcWVpbXFxdX2BiY2VlZmhqa29xcnV4en1/gIOEhoqKjY6SlJiZm5yeo6Wmqquvr7CwtbW1tbm5ubm8vLy8ubm5ubi3tbOxsbCrqqqmpqGdnZ2XlJKRioqEhH9/e3t1dW5ua2tmZmJiYl5aW1tWU1NTUE1NTU1JSkpFQ0RCQz9AQT48PDw8OTk5OTg4ODg3Nzc4Nzg4OTg4OTk6Ojw9PUBAQUJDREVKSktNT09VVVtbYF9lZWtrcnJ7en+GhoeOlZaWnaSkpKmwr6+4uLe3v769u729vb29vLu5ubSxrq2pp6SioJuXkpCNioeDf31zc25samVlZWJeYF5bW1xbWFhZV1dYWVhaW1xdX2BhY2VlZmhsbnBydHZ4en5/goOGh4mLj5GSlpydnp+mqKmprKyurrW1tbW5ubm5u7u7u7m5ubm1tbW1sLCvq6qqpqahnZ2cl5GSj4qKhIR/f3p6dHRvbmprZmZiYmJdWltXVlNTT1BNTU1KSUlERUNDQUI/Pz09PDw8OTg5OTg3ODg4Njc2Nzc3Nzg4ODg4OTk7PD09P0BCQkRESElMTU9PVFRaWl9fZWVranFxenh/gIeHjo+Wl52dpKSoqK+usLe3t7a9u7q9vb29t7WzsLGxrqupp6SenpuXko+KioWDfXt3cG1taGRkZGJeXlpaV1hYWFVTVFVVVFVWVVdYWFtdXmBiZGVmaGpscHBzdnd5fH6AhYiJjI+QlJWZm5ydpKWmp6ysr7C0tLW1ubm5ubu7u7u5ubm5tbW1tbCwr6yqqqamoZycnJaVkY2KioSEf396enN0b29qamZmYmJiXFpaV1dTU09PTU1LSkhJRERCQ0FBPj89PTw5OTk4ODk4NjY2NjU2NTY1NTY2ODg4ODk5Ozs9PT8/QUFDQ0ZITExPT1NUWVlfX2RkaWpwcHh4gIGHh4+PlpednaSjqKiurbCwsLa2tbS5tbSzsrWzsK6uq6uooqCdmpqWj4+KhoN/fnx5dWtraGhgYF5eWlpaV1VUU1JRUVJTUVFTVFNUVldZWlxdYGJjZWRoamxucHN1eHp8fYKDhomKjZCSl5iZm6OjpKSqq62vsrKytLa3t7m6urq6ubm5ubW1tbWvrq6tqqqmpqGcm5uUk5KMioqEhH9/eXlzc29vaWplZmJiYlxaWFdXU05PT01LS0pIQ0REQkNAQT48PD06Ojk5ODg4NzU2NjY1NTU1NDU1Njg4ODg4OTo7PT09P0FBQ0NGSkpLTk9SU1hYXl5jY2hpcG93d4CBgoiPj5CXnZ2do6inp6ywsLCwtbSzsrWzsrGzsK6srKmmpqCfm5aWkY2LhoN/f3l2cG5nZWViXlxZWVdUUlJOTk5PTU1OT01NTk9OT1BTVVVXWFteYWJkZWdoaW1ucXN3d3t+gYSGiYuOkJOWmZyhoqWmp6ussLGxsbG4uLm5ubm5ubm5ubm4tLSzsrCuraqnpqahoZublZWQkIqKhIR+fnl5cnJtbWhoZGRgX19aWFhUVE9PT0xKSkpIQ0REQ0BAQD08PD06OTk4ODc1NjY1NTQ0NDQ0NDU1NTU2Nzg4OTk5OT09Pj5BQUNDRUpKSk9PT1NYWF5eZWRkam5ud3Z7goKCi4qRkZmYnZyhp6akqa2sqrGwrqyxrqyrrKqppaain5yal5WPj4qGg4F9e3hyb29pZWJgXllWVlZPTlFRTU1OTkpMTEtMTU1OTE5PUFBUVVdYW15fYWJkZ2ZpbW5wc3V3fX1/g4aJio6UlJiZnp6hoqmqqqqxsbGxt7e3t7m5ubm5ubm5t7ezs7Cwr6uqqqakoKCbm5WVj4+KioODfn54eHJybW1oaGRkYGBbW1dXU1RPT0xMSkpKRkNDREJBQD09PDw5Ojk5Nzc3NTU1NDQ0NDQ0NDQ1NTU1NjY3Nzg4OTo8PT09QUFDQ0VKSkpPT09TV1ddXWRkZGptbXZ1fHyCgoqJkI+XlpuboJ+lo6imqqmpsKyrqqyrqaqppaOin5yalpWPjIqIgX98eHhybWlpZ2BdWllVVVNRTU1OTkdHR0lHRUVIR0dISkpLTE1NT1JUVldZXF5gYWRmaGlrbnBxc3p8foKFh4mLj5KUlpufoaSnp6ior6+xsba2tra5ubm5ubm5uba2tbKwsLCvqamkpKCfmpqVlY+OioqDg35+eHhycm1taGhkZGBgXFtWV1NTT09MTEpKSkVDQ0NBQT49PTs8OTk4ODc3NjU1NTQ0NDQ0NDQ0NTU1NTY3Nzc4OTk6PDw8PUBAQ0NFSUlJTk5OU1dXXVxkZGRpbW11dXx8goKIh4+NlZWbmp+fpKKmpamnqKirp6impaakop+cnJqYlZSOi4qEgH57d3RxbWtoZGFaV1RUTk5OTkhKSEhERERGQUFDRENERUVGSEpLTU1OT1FUVldaXF1gY2NmaGptcHJ2d3p8gIKFh46PkZKYm52fpqanp62trrGytbe3ubm5ubm5ubm1tLS0r6+vrqmpqaOfn5mZlZWOjoqKgoJ+fnh4cnJsbGdnZGRiXFxcVVVSUk9MTExKSkpEQ0NDQD4+Pj07OTk5Nzc1NjU0NDUzNDQ0MzMzMzQ0NTU1NTY2ODg5OTw8PT9AQENDRUlJSU1OTlNWVlxcZGRkZ2xsdHN8fH2Ch4aMjJORmZefnp2hpaSipqinpqanpaSioZ+cmpqVk4+OiIaDgHx5d3FubGlkYl9fV1RQUEtLS0tDQ0RFQEBBQT4/P0E/QEJCQkNERUlLTE1NUFFRV1pcXmBhY2Vlamxuc3R2e3+AhIaLjZCTmZucnaOmqKiurrCwtbW1tbm5ubi4ubi4trW1tbKwrq2pqaWloZ+bmpeSkYyKh4SBfX53d3Bvb2pmZWVgYFpaWlVVUVFNTUtLSElDREJDP0A9PTw8OTk5ODc3NTU0NDQ0MzMzMzIzNDQ0NDQ0Njc3Nzg4ODo8PDw/QUFDQ0VKSkpOTk5TV1dcXGFlZmZsbHJyeHh/foSEi4qQj5WUm5idnJ+eoZ+ioaCfoqCdm5qZlpWRjoqIh4SAfXx4c3FtaWhkYV5eWFVQTk5LRkZGQUJDPz4/Pz89PT0+PT4/P0FBQkRFRkhJS01PUFNVV1pdXmFiZGdoa3BxdHZ8foCEiIuNj5WYmJqgo6Wmqqyur7G1tbW1uLi3uLi4uLa1tLSxr66rqamlpaOcm5qWkpGMioeEgH19d3dwcGtqZmZhYWBaWlpVVVBQTU1LS0dIQ0NCQj8/PT07Ozk5OTc3NzU1NDQzNDIyMzMyMjIzNDQ0NDU1Njc4ODg6PDw+PkFBQ0NFSkpKTk5OU1dXXFxhYWZmbGxycnh4fn6Dg4qJj46Uk5iXnJqenJ+doaCfnpqdm5qZl5WSjYqIhYSCfnx4dm9taWRjYV5bWFVNTUtHRERCQD88PDw5OTk5ODg5Ojk5Ozs8Pj9BQUNFRkhKTE1OUFNXWFpcXmFkZWhtb3BzeXt+gIeJio6TlJibnaKkpqmrrLCxsbW1tbW3t7e3t7e1trWysrCurqmppaWgnZ2Zl5OQjIqIhYJ9fXd3cXBra2dnYmFgWlpaVVVQUE1NS0tGR0NDQUI/Pz09Ojs5OTk3NjY1NTQ0MzMyMjIyMjMzMzQ0NDQ3Nzc4OTk5Oj08PT5BQUNDRUpKSk5OTlJXV1xdYmJnZ2xscXF4eH19g4OIiI2MkpGWlJmWm5mdmZqZmJeYl5aWkY+MioqHg4F8e3d0cW1oZ2VjYVxZV1RPS0hGQ0JAQD46Ojs7OTk5OTY2Nzg3ODk6Ojs9Pj9BQkNFR0pMS05OU1RXWlxeYWRlaGttcHR5e36ChYeKkJOUmJyfoqanqaussbGxtbW1tba3t7e3tLS0tLGwr6ypqaWln5ybmZWTkIyJhoSCfX13d3FsbGtnZGJiYFpaWlVVT1BNTUpKRUZDQ0FBPj49PTo6OTk5NjU2NDU0NDMzMjIyMjIyMjM0NDQ0NTY3Nzk5OTo9PT09QUFEREVKSkpOTk5SV1ddXWJjY2dra3FxeHh9fYOCh4eMi5GQlJGWlZmXmpeZmJeXl5aVko+OioiHg4B+e3d0cW1qZ2VhX1xYVE9PTUREQUE9PTw6NzY3NzMzNDQzMzMzMjM2NjU3OTo8PT9BQERFR0hMTk9QVFVYW15gZGdpam1xdHd8gYOFiJCQlJeZnKCjqKmpqbCxsbG1tbW1tra2trSysrKwsK6uqamlpaObm5uXkZCOiIiCgn57eXZvb2ppZWVhYVxcWFhTU09PTUxKSkdDQ0NAQD09Ozs5OTg4Nzc1NTQ0MzMzMzIyMjEzMzMzNTU1NTc4ODg5OTk8Pj4+PkJCQkVJSUlMT09PU1dXXFxhYWVlampvb3N6enqAhISEiomOjJGRkJCSkpKSlpWRkJKPjoqLiYaCgX15eHZyb2tnZWJfWlpXVE9MTEpCQT09Ojk3NzQ0My8vMDAuLS0uMC8wMTIzNjY3OTk8PT9AQkRESElLT09QVFdZXGBjZGdpb3F2eH1/gYOJjZCUmZudoaWnp6iurrCwsbS0tLS1tbW0tLGxsLCtrKmppaWhnpualpOPjIiIgoJ/e3l2b29ramZlYWFcXFhYVFNPT01NSkpGQ0NDQEA9PTs7OTk4ODY3NTU1NTQzMzMzMzIyMzMzNDU1NTU3Nzc4OTk8PD0+PkBCQkVFSUlMTFBQUFNXV1xcYWFlZWpqb290dXp6f3+EhIiHi4qMkJCPkpKSkpGRkI6MjoyIh4aCfn55eHZta2lkZWJcXFZUUFBMSkdEPz08Ojg3NTMxLi8vLSwtLiwtLS4uLi8wLzEyNDY3OTo6PD4/Q0RESEtNTk9UV1pcYWNlZmttcXZ6foCEhomNkJeZm52kpKenrK2vr7GxsrO0tLW1s7OxsbCwraypqaWlnp6ampWTkIuIiIKCf3t4dG9va2pmZWFhXFxYWFRTT09NTUpKRkNDQ0BAPT07Ozk5ODg2NjU1NTU0NDQzMzMzMzM0NDQ1NTU1Njg4ODk5PDw9Pz8/QkJFRUlJTExQUFBUWFhcXGFhZmZqam9vdXV6en9/hISGhoqJi4uPjo+OjYyPjIqMioiGh4SAfH14c3Jua2lmY2JdWldTUFBNR0dFQTw6ODczMjAvLi4uLisrKywqKisrKywtLS0uLzEzNDY3OTo7PT9BQ0RHSk1OT1JUV1tfYWVoa21vdnp+gIWHiZCTlZmZoqOjpqusrK6xsbGxtLS0tLOzsrCwsKyrqamlpZ6cm5mVkpCOiIiCgn16eHVvb2trZmZiYlxcWFhUVE9PTU1KSkZDQ0NAQD09PDw4ODg4NjY2NTU1NDQ0NDQ0NDM0NDQ0NTU1NTg4ODg5PDw8Pz8/P0NFRUVJTExMUVFRVVhYXV1hYmZmampvb3Z2d3p/f3+EhYSJiIuKio6NjYyLjoqIh4iGg3+AfHl3dXBubWlmY2FdWldUUExMSUVDQT83NjMyLy4tKywrKSgmJycnJSYmJicoKisqKy0uLjAyMzQ2OTs7PD9BQ0ZHSU1PUVNZW19jZmdrbnJ3e32EhoiOj5SYmZ2io6WmrK2tsLCwsLKysrKysLCwrq6srKmppaSfn5mZl5KRjIiIgoJ+eXZzb29paGVlYWFbWldXUlJPTkxLSUlERENDQEA9PT05OTk4ODc2NTU1NDQ0NDM0NDQ0NTU1NTc3Nzc5OTk5PT08PEBAQEJERERIS0tLTVFRUVVZWV5eYmJlZmpqbm5zc3l5fXyAf4SEhoWHh4eHiYmHhoeGhYSDf357e3l1cHBsaWdlYV9aV1RRTk1KRkNBPjs6NjMwLy8uLCooKCUlJSUlJiUmJiYlJScoKSsrLS0uMDEyNDg4Ojo8PkFCRUhKTU5RVVdbX2NkZ2tudHd7gIKGio6RlJidnqKjpqasrK6wsLCysrKysrKwsK6urKuoqKSkn56ZmZaSj4yIiIGBfnl3c29vaWhlZWFhW1pYV1NST09MS0lJRERCQz9APT09OTk5ODg3NzU1NTU0NDQ0NDQ0NDU1NTU3Nzc3OTk5Oz09PT1AQEJCRERISEtLTk5RUlVVWlpeXmJiZmZqam5vc3N5eXx8f3+Dg4WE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eXh8fH5+goKFhYmJjY2SkpWampqgoaWmq6uvsLW1uru+vsLCxsrKys7O0c/S0tXV1tXV0tXT09HQz83Ny8rHx8HAvbq2tK+sp6egnpaWkY6JiIN/e3dybmppY2NgXFlXVVRNTElKSkRBQj0/Pz88PDk5NzU0MzMzLi4uLisrKyspKSknJycnJyYmJiYqKCgoKi0tLS8wMTQ1Ozs7QUdHRk9OVlZeYGVlbXB3fYGFi46Wmp6iqaqys7u+wcLHyMvM0NDS1NTU1NTS09TU0NDOz8jIyMPAwLy8tbWxsKqqpqafn5qalpSOjoqJiIaDgYB+fHx8enl4eHh3d3d2enp6ent7f3+CgYSEiIiMjI6Tk5OXnJyco6OpqayysrK4uLi+wMDFxcjLzMvQ0NDU1NjX1tjX2NfY2NjW1NLR0c/OycjEw8DAurmysauppaOWlpWRjIqGgX17d3BqaWhjYGJcWVVUUkxKSkpKQkRFQEJCPz8+PTw7OTg3NjIwMC8tLS4uLCwsLCsrKSkpKSorLC0tLi8vMDE1NTg4PD09Q0RFSE1PUlhYY2Rka25zeX6DhYuRl5ygpKussLG5vcDEx8jNztDQ0tPV1tbY1dbU1dTQ0NDLzMfHwsK+v7a2s7KtqKiooaGcnJeVk5ONi4uGhISBgH9/fXx7e3p6ent6ent7e31+foGAg4KGhoqKjo6Tk5aWm5ugoKamqqqurrS0urq+vsLCyMfMzM/P09PV1dfX2dnb29nZ2trY2NbU09PPz8zLx8a/vru6tbSsqqmjnZuXk42KiIKBfXh1c25qaGdiYWBZWFRTUU5MS0lJRENEQ0JCPj08Ozk4NzY2NDQyLzAvMC0uLi0tLCwtLi0tLSwsLS4uLzAyNjY5OTw8QkNFSE1OUlRaW2Njamtwdnx+g4iOkZecoKSsrLO1vLzCxMnJzs7R0tXW1tbY2NbW1dXU1NDQzM3IycTEv7+4uLW1sK+pqaOjnpyZmJWUkI+LiYeGhIOBgH9/fXx8fHx7fXx+fHt+f3+CgoSEiIeMi4+QlJSZmZ2doaGnp6ytsbG2try8v7/ExMrJzs7R0dXV19fZ2dzb3dzc3Nzb29ra1tbV0tHPzMrIw8G+vba1sKyqpaGfmZeQjIqFhH96d3VubmpnZmFgXVlWVlRPUE1KS0hGSUdFRURCQUA+PTw6Ojc3NjMzMzMwLzAwLi8vLi8vLi4vMDEyNDU3ODk3Ozs8QkJCSEtNUFNWXFxjY2pqcnd8g4SJjpOYnqOpra21t76+wsfKys7P0tPW19fY2NjX19bW1NTQ0M7OysrGxsDAvLu4uLGxq6umpaGgnJuXl5KSjo2LiYeGhIOCgH9/f35+fX9+f39+gIKBhISGhomJjo6SkpeXmpuenqOjqKiur7OzuLi+vsLCx8bMzNDQ09PW1tvb29vd3eDg397e3t7c29rZ2dXU0c/My8jFwb+6t7KvrailoZuZk42Nh4SBfnp3cG5sZ2dlYGBeWlpWU1JOTE5LS0tKR0dEQkJAPj48Ozo5OTk3NTY1MjIyMjAwMC8wMC8vLzAxMjQ1Nzg6Oz08QUJCQktNTlJXWF9fY2lpanR6f4OGi5CVm56jqa6utri/wMHIy8vPz9PU1NjX2NjY19jX19TU1NDOz8vLyMfAwL29ubmzs7Ksqaijo56emZmVkZGQjIyIiIaFhIKAgIKAgH9/gICAgISEg4aFiIiLi5CQk5OZmJycoKGlpaqqsbG0tLq6wMDExMfHzc3R0dXU19fd3N/e39/h4eHf4ODf3t7e29rX19PSz87JyMS/vLy0sq+qp6Wbm5WRj4qEhH56eXVwbmdmZWViYltbV1ZTUE5PTU1PTUtLSEdEREJBQT8/Pj09ODg4ODY2NzY0NDMzNDU0NDU1Njc4OTo7PT1BQEVFRU1NT1NWWFtgY2dqbXJ2fICEiI2Sl5ufpKiusra4vcHExsrNz9DU1dXW2NjZ2tjY2NjX09TU0NHMzMrKxcW/v765tbSwsKurpqWhn5uZl5WTkY6Ni4qJiIeFhYSEg4OCgYKEg4OFhoaIiIuKjo6RkZWVmpmdnqOjp6erq7GxtLu7u8DAxsbJyc/P09PZ2drZ3t3h4eLi5OPi5OPj4uLh393d2tnW1dHPy8nFxMC+uLSwrKekopyalJCNiYeCgH16dHBvbWllZWNgXVtZWVZVUlBPT09OTEtJSUZFREJCQD49PTs7Ozs4ODk4ODg4Njc3ODc3Nzk5ODk6O0A+Q0JFRUxNTVFVV1pdYmVobG9zen6AhoqPlJmdoqarrrK4vL/AxcfMztHR1dXW19na2trZ2tna2NjV1dLSzc3Ly8bGwcC8u7i2srGuraioo6KdnJmZlpSRkI6Ni4qIiIaGhoWFhYWEhYWGhoeHioqNjJCPk5OXl5uan5+kpKiora2ysra8vLzBwcjHzMzR0dXV2trc3ODf4+Pl5Obl5+Xm5ebl5eLg393b2NfT0s/MycbCv7y4tLCqp6ShnJqUkIyJhoKAe3h0cm1raGZlY2JfW1xZWFVVUVNRT05OTEtLSEhGREVEQ0I+Pj4+Ozs6Ojs6ODg5OTk6OTo7Oz0+P0JCQkVDRUxMTE9TV1lcX2JlaW1wdXp+gIaKkZaZnaSmq66yuLzAxMXIzc7R0dXV19ja2tvb29va2tjY1tbS087Py8zGx8LCv7+7ubS0sLCpqaSkoJ+bmZiXk5OQj42MiYmIh4iGhoaFhYaGh4eJiYuLj46SkpWWmZmcm6Cgpqapqa+us7O2vb29w8PJyc3N0tHW1tvb3d3h4eXl5uXn5ufm5+fm5uXk4uLe3dva1tPQzcvIwsHAu7WzsKqnpJ6al5GPjIiEgnx6eHZvbWtpZmVjYV9dXFtYV1NXVVJRUE9NTUtKSUdFRENCQUFBPz49PT07Ozs6Ozs7Ozs8PT09P0BCQ0NGRUtMTExTVVhcXWFlZmpvc3V8foSIjJGWm5+kqauwtLi8wsTHyM7Oz9PW1tfY2tvb3Nvc29vZ2dnX1NTPz8zMyMjFwcHBvLy4t7KyrKynp6Ohnp6amJWVkZCQkIyMioqKiYiIiIeHiIiIioqNjZCQk5OXlpuanZ2jo6enqquwsLS0uL+/v8XFysrOztPT2Nfc3N/f4uLm5ubm6Ojo5+jo5+fm5eXk4eHd29nY09DNy8bEwL65tbKsp6ehnJqVkY6KhoR9fnx2cm9ta2lnZWNhYF5dXFlVWlpZWFRSUU9NTktLSklHRURDQ0JBQUFBPz8/Pz8/Pz8/QEFBQkNDQ0VGSEpPT05RVlhbX2NjZmptcHV4fYKGiY6Tl5qgpaiusLS4vL7ExsfMz9DR19fZ2dzc3Nzb29vb29vX2NXV1tDNzsrKxsbCwr29u7i0tLCuqqmmpaCfnJuZl5WVkZGPjo2Mi4qLi4uKi4qLi42MkJCRkpWVmJmYnZ2jo6OpqayssbG2tr29vcLGxszL0NDV1dnZ3t3i4ubm5+bp6evq7ezt7Ovq6unn5uPi4N7a2dbU0c3Kx8LAvLi0sKyppJ+dmZWRjIqIg4B+enp2cm5samhoZWViYV9dXGBaWVhXVVRSUE5MTkxKSUlHRUREQkJDQkJAQUE/Pz8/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'),x=>x.charCodeAt(0))
  const pixels=new Uint8Array(4*65536)
  for(let k=0;k<65536;k++){
   pixels[4*k]=src[k]
   pixels[4*k+3]=src[65536+((k>>8)&63)*64+(k&63)]
  }
  for(let y=0;y<5;y++)for(let x=0;x<119;x++){
   const i=4*(256*y+x),j=69632+2*(119*y+x)
   pixels[i+1]=src[j]
   pixels[i+2]=src[j+1]
  }
  const t=new T.DataTexture(pixels,256,256,T.RGBAFormat,T.UnsignedByteType)
  t.flipY=false;t.generateMipmaps=false;t.premultiplyAlpha=false
  t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true
  return t
 })()
 mat.uniforms.shell181={value:shell181}
 // The hall's baked fog cards are in plaza coordinates. The lake already
 // renders the bank's own mist at its original world transforms.
 const clearMist=new T.DataTexture(new Uint8Array(4),1,1)
 clearMist.needsUpdate=true
 mat.uniforms.mist167={value:s.mist167}
 let volume
 mat.uniforms.marshVolume={value:clearMist}
 meter.uniforms.marshVolume=mat.uniforms.marshVolume
 meter.uniforms.zAtlas={value:target.depthTexture}
 meter.uniforms.marshLens={value:new T.Vector4()}
 const sceneGlow=fireMap.clone()
 mat.uniforms.marshGlow={value:clearMist}
 function draw(c){
  marshGrade.value=s.onMarsh?1:0
  if(s.onMarsh&&r.native){
   volume??=marshAir(s)
   mat.uniforms.marshVolume.value=volume(s.onMarsh)
   s.onMarsh.lights.uniforms.optics.value.w=1
  }else mat.uniforms.marshVolume.value=clearMist
  // The hall fog atlas is unused here. Bind the 16-slice LUT to that slot.
  mat.uniforms.mist167.value=s.onMarsh?s.onMarsh.lut:s.onIce?clearMist:s.mist167
  mat.uniforms.marshGlow.value=s.onMarsh?sceneGlow.texture:clearMist
  const crest104=c?.fx?.skid104?.wave?.()
  const chips187=!!c?.fx?.skid104?.hasImpactGlow?.()
  const wave104=crest104&&crest104.radius>6&&crest104.amplitude>.0001&&s.eye<.01?crest104:null
  if(!s.onMarsh&&s.quality===0&&!r.native&&!(c?.p?.action?.name==="Heavy"&&c.p.action.t>1.79&&c.p.action.t<2.24)&&!chips187&&!wave104&&!s.surge?.post63?.active&&!s.surge?.beam?.enabled){r.render(s.scene,s.camera);s.info={...r.info.render};return}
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
  s.onMarsh?.stand.main.capture(s.camera,target)
  const radiance=nearLight?.filter(target,accumulate)||target.texture
  if(accumulate)film.restore()
  s.info={...r.info.render}
  if(!(__TEST__&&window.review?.holdExposure))measure()
  // Scatter and grade the background before sampling the circle of confusion.
  // This keeps the raw mountain edge from bleeding into adjacent sky texels.
  const surge=s.surge
  if(__TEST__&&window.review)window.review.emit186=0
  const cast=!!(surge&&(surge.active||chips187)&&s.eye<.01)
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
   if(!surge.active){
    u.cuePosition.value.set(0,0,0,0);u.cueCurve.value.set(0,0,1,1)
    u.cueGrade.value.set(1,0,0,0);u.cueStrike.value.set(0,0,0,0)
   }
   if(fireMap.width!==Math.ceil(size.x/2)||fireMap.height!==Math.ceil(size.y/2))fireMap.setSize(Math.ceil(size.x/2),Math.ceil(size.y/2))
   // Draw the additive source only. It retains its solved world matrix and
   // original parent. No opaque sky, court, snow, hit-only haze or UI draw.
   const lightNodes186=localLight186.children
   lightNodes186.length=0
   if(c?.fx?.root)gather186(c.fx.root)
   localLight186.fog=s.scene.fog
   if(__TEST__&&window.review){
    window.review.emit186=lightNodes186.length
    if(window.review.mask186)lightNodes186.length=0
   }
   visibleLight187.setSize(fireMap.width,fireMap.height)
   if(depthQuad187)lightNodes186.push(depthQuad187)
   r.setRenderTarget(visibleLight187)
   try{r.render(localLight186,s.camera)}finally{lightNodes186.length=0}
   firePass.uniforms.pitch.value.copy(u.invSize.value)
   lens.material=firePass
   r.setRenderTarget(fireMap);r.render(scene,camera);lens.material=mat
  }
  if(s.onMarsh){
   const w=Math.max(8,Math.ceil(size.x/4)),h=Math.max(8,Math.ceil(size.y/4))
   if(sceneGlow.width!==w||sceneGlow.height!==h)sceneGlow.setSize(w,h)
   firePass.uniforms.src.value=radiance
   firePass.uniforms.pitch.value.set(2/size.x,2/size.y)
   lens.material=firePass
   r.setRenderTarget(sceneGlow)
   try{r.render(scene,camera)}finally{
    lens.material=mat
    firePass.uniforms.src.value=visibleLight187.texture
   }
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

