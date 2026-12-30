import * as T from 'three'

// Resolve native-resolution samples in linear scene light. The input depth
// and all transforms come from this frame's local simulation. Track the head
// independently of the rib cage, including while the camera is orbiting.
const offsets=[[.125,-.375],[-.125,.375],[.375,.125],[-.375,-.125],[-.125,-.125],[.125,.125],[-.375,.375],[.375,-.375]]
const quad=`varying vec2 at;
void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}`
const filter=`
 varying vec2 at;
 uniform sampler2D source,previous;
 uniform highp sampler2D depthNow;
 uniform highp mat4 unproject,priorVP,priorFace,priorRobe,priorGuard;
 uniform vec3 skull,torso,hips,other;
 uniform vec2 pitch;
 uniform float confidence,action,guard;
 uniform vec4 reconstruction;
 // Compress HDR then bound the luminance and the two opponent colour channels
 // separately. One bright snowflake must not change the colour of the robe.
 vec3 encode(vec3 c){
  vec3 y=vec3(dot(c,vec3(.25,.5,.25)),.5*(c.r-c.b),.5*c.g-.25*(c.r+c.b));
  return y/(1.+y.x);
 }
 vec3 decode(vec3 v){
  vec3 t=v/max(.0001,1.-v.x);
  return max(vec3(0.),vec3(t.x+t.y-t.z,t.x+t.z,t.x-t.y-t.z));
 }
 vec3 tap(vec2 p){
  return encode(clamp(textureLod(source,p,0.).rgb,vec3(0.),vec3(36.)));
 }
 // The previous image is itself filtered. Use a separable, interpolating
 // cubic on colour so that a fractional-pixel orbit does not apply another
 // full tent filter at every step. Depth remains bilinear and never rings.
 vec4 historyAt(vec2 uv){
  vec2 texel=uv/pitch;
  vec2 centre=floor(texel-.5)+.5;
  vec2 t=texel-centre;
  vec2 t2=t*t;
  float k=reconstruction.x;
  vec2 left=-k*t*(1.-t)*(1.-t);
  vec2 right=k*t2*(t-1.);
  vec2 east=k*t+(3.-2.*k)*t2+(k-2.)*t*t2;
  vec2 inner=1.-left-right;
  vec2 mid=(centre+east/inner)*pitch;
  vec2 low=(centre-1.)*pitch,high=(centre+2.)*pitch;
  vec3 result=textureLod(previous,mid,0.).rgb*inner.x*inner.y;
  result+=textureLod(previous,vec2(low.x,mid.y),0.).rgb*left.x*inner.y;
  result+=textureLod(previous,vec2(high.x,mid.y),0.).rgb*right.x*inner.y;
  result+=textureLod(previous,vec2(mid.x,low.y),0.).rgb*inner.x*left.y;
  result+=textureLod(previous,vec2(mid.x,high.y),0.).rgb*inner.x*right.y;
  result+=textureLod(previous,low,0.).rgb*left.x*left.y;
  result+=textureLod(previous,high,0.).rgb*right.x*right.y;
  result+=textureLod(previous,vec2(low.x,high.y),0.).rgb*left.x*right.y;
  result+=textureLod(previous,vec2(high.x,low.y),0.).rgb*right.x*left.y;
  return vec4(max(vec3(0.),result),textureLod(previous,uv,0.).a);
 }
 void main(){
  float z=textureLod(depthNow,at,0.).r;
  vec4 scenePos=unproject*vec4(at*2.-1.,z*2.-1.,1.);
  float metric=1./max(1.0/640000.,scenePos.w);
  vec4 p=vec4(scenePos.xyz*metric,1.);
  vec4 clip=priorVP*p;
  float strength=confidence;
  if(metric<3100.){
   float head=1.-smoothstep(26.,58.,distance(p.xyz,skull));
   vec3 spine=torso-hips;
   float upper=clamp(dot(p.xyz-hips,spine)/max(1.,dot(spine,spine)),0.,1.);
   float cloth=1.-smoothstep(59.,114.,distance(p.xyz,mix(hips,torso,upper)));
   float clay=1.-smoothstep(110.,231.,distance(p.xyz,other));
   clip=mix(clip,priorGuard*p,clay);
   clip=mix(clip,priorRobe*p,cloth);
   clip=mix(clip,priorFace*p,head);
   strength*=1.-(1.-head)*max(cloth*action,clay*guard);
  }
  vec2 address=clip.xy*(.5/max(.0001,clip.w))+.5;
  vec2 pixels=(address-at)/pitch;
  float motion=length(pixels);
  if(clip.w<1.||any(lessThan(address,pitch*.5))||any(greaterThan(address,1.-pitch*.5)))strength=0.;
  vec2 safe=clamp(address,vec2(0.),vec2(1.));
  vec4 old=motion<.016?textureLod(previous,safe,0.):historyAt(safe);
  // A disocclusion, a hard camera cut, or a surface crossing invalidates history.
  float residual=abs(old.w*100.-clip.w)/max(1.15,clip.w*.013);
  strength*=1.-smoothstep(.55,2.8,residual);
  strength*=mix(1.,reconstruction.z,smoothstep(1.,29.,motion));
  strength*=1.-smoothstep(86.,202.,motion);
  vec3 c=tap(at),last=encode(max(old.rgb,vec3(0.)));
  vec3 lo=c,hi=c,mean=c,mean2=c*c;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
   if(i==0&&j==0)continue;
   vec3 q=tap(at+vec2(float(i),float(j))*pitch);
   mean+=q;mean2+=q*q;lo=min(lo,q);hi=max(hi,q);
  }
  mean/=9.;
  vec3 dev=sqrt(max(vec3(0.),mean2/9.-mean*mean));
  vec3 box=dev*mix(1.0,1.62,strength)+vec3(.0017,.0007,.0007);
  lo=max(lo,mean-box);hi=min(hi,mean+box);
  vec3 middle=(lo+hi)*.5;
  vec3 halfSize=(hi-lo)*.5+vec3(.00054,.0003,.0003);
  vec3 scaled=abs(last-middle)/halfSize;
  float extent=max(max(scaled.x,scaled.y),scaled.z);
  vec3 bounded=middle+(last-middle)/max(1.,extent);
  float flash=abs(c.x-last.x);
  strength*=1.-.79*smoothstep(.09,.33,flash);
  // Do not retain a bright moving effect after it has left a dark background.
  strength*=mix(1.,.29,smoothstep(.01,.16,abs(last.x-bounded.x)));
  vec2 fraction=(address-at)/pitch;
  fraction=abs(fraction-round(fraction));
  float fractional=min(1.,2.*length(fraction));
  float boost=reconstruction.y*fractional*(1.-smoothstep(.062,.178,dev.x));
  vec3 high=clamp(c-mean,-dev,dev);
  vec3 resolved=mix(c,bounded,reconstruction.w*strength)+boost*high*strength;
  gl_FragColor=vec4(decode(resolved),metric*.01);
 }`
export function temporal(s){
 const history=[0,1].map(()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,format:T.RGBAFormat,
  depthBuffer:false,stencilBuffer:false,generateMipmaps:false}))
 const u={}
 for(const name of ['unproject','priorVP','priorFace','priorRobe','priorGuard'])u[name]={value:new T.Matrix4()}
 for(const name of ['skull','torso','hips','other'])u[name]={value:new T.Vector3()}
 for(const k of ['confidence','action','guard'])u[k]={value:0}
 for(const k of ['source','previous','depthNow'])u[k]={value:null}
 u.pitch={value:new T.Vector2()}
 u.reconstruction={value:new T.Vector4(.74,.05,.90,.74)}
 const material=new T.ShaderMaterial({depthWrite:false,depthTest:false,toneMapped:false,
  uniforms:u,vertexShader:quad,fragmentShader:filter})
 const current=new T.Matrix4(),inverse=new T.Matrix4(),identity=new T.Matrix4()
 const prev=[new T.Matrix4(),new T.Matrix4(),new T.Matrix4()],saved=new T.Matrix4()
 // Measure camera motion without the sample offset. At the subject plane and
 // near infinity, project opposite corners through the actual two cameras.
 // This includes translation, rotation, roll, zoom and scripted camera moves.
 const stableVP=new T.Matrix4(),relative=new T.Matrix4()
 function drift(x,y,z){
  const a=relative.elements,w=a[3]*x+a[7]*y+a[11]*z+a[15]
  if(w<=0)return Infinity
  const dx=(a[0]*x+a[4]*y+a[8]*z+a[12])/w-x
  const dy=(a[1]*x+a[5]*y+a[9]*z+a[13])/w-y
  return .5*Math.hypot(dx*width,dy*height)
 }
 let index=0,frame=-1,sample=-1,live=false,width=0,height=0
 let stamp=0,place,under=false,span=0
 function begin(c,size){
  const f=s.imageIndex||0
  if(!c||s.quality!==2||(__TEST__&&window.review?.spatialOnly)){
   live=false;frame=-1;s.temporalPhase=0;return false
  }
  if(width!==size.x||height!==size.y){
   live=false;width=size.x;height=size.y
   for(let o of history)o.setSize(width,height)
   u.pitch.value.set(1/width,1/height)
  }
  const cam=s.camera,m=cam.projectionMatrix
  const p=c.p.rig,e=c.e.rig
  const head=p.bones[p.pins.head],chest=head.parent.parent,waist=p.bones[p.pins.pelvis],foe=e.bones[e.pins.pelvis]
  identity.copy(m)
  const advance=!live||f!==frame
  if(advance){
   current.multiplyMatrices(m,cam.matrixWorldInverse)
   const now=performance.now(),dt=now-stamp
   const map=s.onMarsh||s.onIce||null
   // Both reflection cameras use the local water plane at world Y=0.
   const submerged=!!map&&cam.matrixWorld.elements[13]<0
   let valid=live&&f===((frame+1)>>>0)&&dt>=0&&dt<120&&place===map&&submerged===under
   let travel=0
   if(valid){
    relative.multiplyMatrices(stableVP,inverse.copy(current).invert())
    const z=-m.elements[10]+m.elements[14]/Math.max(cam.near*2,s.distance||1000)
    travel=Math.max(drift(-.75,-.75,z),drift(.75,.75,z),drift(-.75,.75,1),drift(.75,-.75,1))
    valid=travel<Math.min(width,height)*.25
   }
   // Dead band for idle camera settling. Keep only a small subpixel sample
   // during a slow pan and reduce it again as the camera sweeps faster.
   const speed=valid?travel*(1000/60)/Math.max(8,dt):0
   span=.32*T.MathUtils.smoothstep(speed,.06,.9)*(1-T.MathUtils.smoothstep(speed,2,24))
   sample=span>0?(sample+1)&7:0
   s.temporalPhase=span>0?sample/8:0
   stableVP.copy(current)
   stamp=now;place=map;under=submerged
   u.confidence.value=valid?1:0
  }
  m.elements[8]+=2*span*offsets[sample][0]/width
  m.elements[9]+=2*span*offsets[sample][1]/height
  // Unproject the depth at its true sample location. Reproject to the
  // previous image's actual sample, including its own (different) offset.
  current.multiplyMatrices(m,cam.matrixWorldInverse)
  u.unproject.value.copy(current).invert()
  if(advance){
   const bones=[head,chest,foe],parts=['priorFace','priorRobe','priorGuard']
   const valid=u.confidence.value>0
   u.priorVP.value.copy(valid?saved:current)
   for(let i=0;i<3;i++){
    const joint=bones[i].matrixWorld
    const v=u[parts[i]].value.copy(u.priorVP.value)
    if(valid)v.multiply(prev[i]).multiply(inverse.copy(joint).invert())
    prev[i].copy(joint)
   }
   saved.copy(current)
   index=1-index;frame=f;live=true
   u.previous.value=history[1-index].texture
  }
  u.skull.value.setFromMatrixPosition(head.matrixWorld)
  u.torso.value.setFromMatrixPosition(chest.matrixWorld)
  u.hips.value.setFromMatrixPosition(waist.matrixWorld)
  u.other.value.setFromMatrixPosition(foe.matrixWorld)
  u.action.value=c.p.action?.45:Math.min(.42,c.p.vel.length()*.002)
  u.guard.value=c.e.action?.51:Math.min(.51,c.e.vel.length()*.002)
  return true
 }
 function restore(){s.camera.projectionMatrix.copy(identity)}
 function resolve(input,depth){
  u.source.value=input;u.depthNow.value=depth
  return history[index]
 }
 return {begin,restore,resolve,material}
}
