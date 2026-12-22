import * as T from 'three'
import {polarAir} from './air.js'
import {all,v} from './loader.js'

// Sample the three-dimensional density field directly on rays in source coordinates (km).
export async function weather(s){
 const b=all.get('v'),d=b.data
 const field=await b.tex(d.m,true)
 const noise=new T.Data3DTexture(b.get(d.n),128,128,128)
 const curve=new T.DataTexture(b.get(d.p),256,256)
 for(const t of [curve,noise]){
  t.format=T.RedFormat;t.type=T.UnsignedByteType
  t.minFilter=t.magFilter=T.LinearFilter;t.wrapR=t.wrapS=t.wrapT=T.RepeatWrapping
  t.unpackAlignment=1;t.needsUpdate=true
 }
 const params={field,noise,curve,worldMatrix:new T.Vector4(...d.matrix),shift:v(...d.offset),span:new T.Vector4(...d.field),
  weatherShape:new T.Vector4(...d.shape),sizeAB:new T.Vector4(...d.detail.slice(0,4)),gainAB:new T.Vector4(...d.detail.slice(4)),
  windA:v(...d.wind[0]),windB:v(...d.wind[1]),albedo:v(...d.color),extinct:v(...d.extinction)}
 for(const [k,value] of Object.entries(params))s.dome.material.uniforms[k]={value}
 prepareSky(s)
}
// The original winter environment is kept byte-for-byte. Convert its long-lat
// projection to a roughness-prefiltered cubemap once, outside the game loop.
export async function ambience(s,actors){
 const bank=all.get('v')
 const file=new Blob([bank.get(bank.data.env)],{type:'image/png'})
 const bitmap=await createImageBitmap(file,{colorSpaceConversion:'none',premultiplyAlpha:'none',imageOrientation:'flipY'})
 const source=new T.Texture(bitmap)
 source.mapping=T.EquirectangularReflectionMapping
 source.colorSpace=T.SRGBColorSpace
 source.needsUpdate=true
 const integrator=new T.PMREMGenerator(s.renderer)
 s.winter=integrator.fromEquirectangular(source)
 s.scene.environment=s.winter.texture
 s.scene.environmentIntensity=.38
 s.scene.environmentRotation.y=234.404137*Math.PI/180
 integrator.dispose();source.dispose();bitmap.close()
 for(const rig of actors)for(const [i,m] of rig.mat.entries()){
  if(i>13||m.visible===false)continue
  m.envMap=s.winter.texture
  m.envMapRotation.y=234.404137*Math.PI/180
  // Calibrate the two-layer ivory cloth and gilt trim against the winter
  // panorama. The packed metallic mask allocates the specular contribution.
  m.envMapIntensity=(i===1||i===5)?.108:i===4?.92:i===3?1.41:i===2||i===6?1.07:.54
 }
}
const cloudVolume=/* glsl */`
${polarAir}
varying vec2 skyUV;
uniform vec3 dir,shift,windA,windB,albedo,extinct;
uniform float t;
uniform vec4 worldMatrix,span,weatherShape,sizeAB,gainAB;
uniform sampler2D field,curve;
uniform highp sampler3D noise;
float density(vec3 q,float h){
 vec3 p=vec3(mat2(worldMatrix.x,-worldMatrix.y,worldMatrix.y,worldMatrix.x)*q.xy,q.z);
 vec3 drift=p/sizeAB.x+t*.15*windA;
 float broad=textureLod(noise,drift*.117+vec3(.32,.14,.71),0.).r-.532;
 float cell=textureLod(noise,drift*.43+vec3(.28,.54,.17),0.).r-.532;
 vec2 src=(p.xy+vec2(broad*8.6+cell*2.24,cell*3.1-broad*4.57))/span.xy-.5;
 vec2 uv=mat2(worldMatrix.z,worldMatrix.w,-worldMatrix.w,worldMatrix.z)*src+.5+span.zw;
 vec4 region=textureLod(field,uv,0.);
 vec3 d=(region.rgb-weatherShape.x)/(1.-weatherShape.x);
 vec3 m=d*weatherShape.y;
 // Coherent condensation height and two scales of edge erosion. All samples
 // advect with the original field, including the sun's self-shadow rays.
 float n=textureLod(noise,drift,0.).r;
 float lower=textureLod(noise,drift.yzx*2.83+vec3(.36,.72,.20),0.).r-.532;
 float curl=textureLod(noise,drift.zxy*6.15+vec3(.15,.13,.41),0.).r-.532;
 float altitude=clamp(h+.58*cell+.68*broad+.18*(n-.532)+.075*lower,.002,.997);
 vec3 layers=vec3(textureLod(curve,vec2(altitude,m.r),0.).r,textureLod(curve,vec2(altitude,m.g),0.).r,textureLod(curve,vec2(altitude,m.b),0.).r)-max(-d,0.);
 float erosion=textureLod(noise,p/sizeAB.y-t*.1*windB,0.).r;
 float detail=(n-gainAB.x)*sizeAB.z+(erosion-gainAB.y)*sizeAB.w*gainAB.z;
 float limit=weatherShape.w+.48;
 float edge=smoothstep(.009,.134,h)*(1.-smoothstep(limit-.152,limit,h));
 float width=max(layers.r,max(layers.g,layers.b))-weatherShape.z+detail;
 float density=width+.43*lower+.20*curl+.49*cell+.72*broad-.082;
 // Damp high optical depths over grazing rays, where the lower strata
 // receive more diffuse sky light than the upper self-shadowing cores.
 density*=mix(.17,1.,smoothstep(.01,.41,h));
 float wetH=h+.21*broad+.154*cell+.087*(n-.532)+.041*lower+.016*curl;
 float rainBand=smoothstep(.012,.147,wetH)*(1.-smoothstep(.206,.389,wetH));
 float snowDeck=rainBand*(.0072+.044*clamp(.46+1.41*broad+1.64*cell+.87*(n-.532)+.52*lower+.19*curl,0.,1.));
 return edge*(max(0.,density)*region.a*gainAB.w*.01*mix(h,altitude,.66)+snowDeck*2.64);
}
void main(){
 float phi=6.28318531*(skyUV.x-.5),theta=skyUV.y*1.57079633;
 vec3 ray=vec3(sin(phi)*cos(theta),sin(theta),-cos(phi)*cos(theta));
 float altitude=7.5;
 float h=max(0.,ray.y),mu=max(0.,dot(ray,dir));
 vec3 air=northSky(h);
 vec3 c=air;
 if(h>.022){
  vec3 q=-shift;
  vec3 D=vec3(-ray.z,ray.x,h);
  float bound=min(1.,weatherShape.w+.48);
  const int steps=160;
  float stepLength=10.*bound/float(steps);
  // Integrate the source profiles front-to-back. Keep separate optical
  // depths for the near and far portions of a bank, including its penumbra.
  const float planet=6360.;
  float along=planet*h;
  vec3 lightward=vec3(-dir.z,dir.x,dir.y);
  vec3 flux=vec3(0.),transmit=vec3(1.);
  float weight=0.,column=0.;
  float softSun=pow(mu,6.);
  for(int chunk=0;chunk<8;chunk++){
   float amount=0.,zTotal=0.;
   for(int j=0;j<20;j++){
    float z=stepLength*(float(20*chunk+j)+.5);
    float dz=5.+z;
    float path=sqrt(along*along+dz*(2.*planet+dz))-along;
    float rho=density(q+D*path,z*.1);
    amount+=rho;zTotal+=rho*z;
   }
   if(amount<.000001)continue;
   float densityHeight=zTotal/amount;
   float dz=5.+densityHeight;
   float distanceAlong=sqrt(along*along+dz*(2.*planet+dz))-along;
   vec3 center=q+D*distanceAlong;
   float occlusion=0.;
   float edge=0.;
   for(int j=0;j<5;j++){
    float travel=.073*exp2(1.14*float(j));
    float alt=densityHeight+lightward.z*travel;
    if(alt>7.4)break;
    occlusion+=density(center+travel*lightward,alt*.1)*(travel-edge);
    edge=travel;
   }
   float lift=smoothstep(.5,5.1,densityHeight);
   float scattering=.216+.162*lift;
   vec3 source=vec3(.605,.859,1.221)*scattering;
   source+=mix(albedo,vec3(1.,.836,.559),.85)*(.154+.616*softSun)*exp(-9.5*occlusion-.063*amount);
   vec3 absorbed=exp(-extinct*amount*stepLength*29./max(h,.14));
   vec3 local=transmit*(1.-absorbed);
   flux+=local*source;
   transmit*=absorbed;
   column+=local.g;weight+=local.g*densityHeight;
  }
  altitude=5.+weight/max(.00001,column);
  float horizon=smoothstep(.041,.241,h);
  c=mix(air,flux*vec3(.923,1.,1.092)+air*transmit,horizon*.94);
 }
 gl_FragColor=vec4(c,altitude/16.);
}
`
export const skyShader=/* glsl */`
${polarAir}
varying vec3 d;
uniform vec3 dir;
uniform sampler2D weatherA,weatherB;
uniform float weatherMix;
vec2 hemisphere(vec3 ray){
 return vec2(atan(ray.x,-ray.z)*.159154943+.5,asin(clamp(ray.y,0.,1.))*.63661977);
}
void main(){
 vec3 ray=normalize(d);
 float h=max(0.,ray.y),mu=max(0.,dot(ray,dir));
 vec3 air=northSky(h);
 vec3 c=air;
 if(h>.021){
  // Reproject from the eye to the cached layer using the optical centroid.
  vec2 uv=hemisphere(ray);
  float ceiling=16.*mix(textureLod(weatherA,uv,0.).a,textureLod(weatherB,uv,0.).a,weatherMix);
  vec3 p=normalize(ray*(ceiling-cameraPosition.y*.00001)+cameraPosition*.00001*h);
  uv=hemisphere(p);
  c=mix(textureLod(weatherA,uv,0.).rgb,textureLod(weatherB,uv,0.).rgb,weatherMix);
  c=mix(air,c,smoothstep(.021,.052,h));
 }
 c+=solarIce(mu);
 // Tone the cloud deck alone. Keep its existing advection, sun and fine structure.
 float cloud149=0.;
 if(h>.052){
   vec2 j151=hemisphere(ray),span151=vec2(.027,0.);
   float center151=mix(textureLod(weatherA,j151,0.).g,textureLod(weatherB,j151,0.).g,weatherMix);
   float left151=mix(textureLod(weatherA,j151-span151,0.).g,textureLod(weatherB,j151-span151,0.).g,weatherMix);
   float right151=mix(textureLod(weatherA,j151+span151,0.).g,textureLod(weatherB,j151+span151,0.).g,weatherMix);
   cloud149+=1.0*smoothstep(.052,.19,h)*(center151-.5*(left151+right151)+.26*(center151-.31));
 }
 float level149=2.66+3.48*smoothstep(-0.02265,0.01935,cloud149);
 vec3 base149=mix(vec3(1.032,1.017,1.021),vec3(1.024,1.037,1.02),smoothstep(-0.02265,0.01935,cloud149));
 c=mix(c,base149*level149*clamp(1.+1.74*cloud149,.84,1.14),smoothstep(.002,.115,h));
 gl_FragColor=vec4(c,0.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
`
// Integrate a future sky in independent bands. Disjoint textures prevent
// incomplete work, a sheared horizon and samples taken from the render target.
function prepareSky(s){
 const r=s.renderer,u=s.dome.material.uniforms
 const width=Math.min(4096,r.capabilities.maxTextureSize),height=width/4,interval=1.4
 const floatColor=r.extensions.has('EXT_color_buffer_float')
 // Store optical height in normalized units on both float and RGBA8 targets.
 const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const mat=new T.ShaderMaterial({uniforms:{...u,t:{value:0}},toneMapped:false,depthTest:false,depthWrite:false,
  vertexShader:'varying vec2 skyUV; void main(){ skyUV=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader:cloudVolume})
 const plane=new T.Mesh(new T.PlaneGeometry(2,2),mat)
 plane.frustumCulled=false;scene.add(plane)
 const allocate=()=>{
  const x=new T.WebGLRenderTarget(width,height,{type:floatColor?T.HalfFloatType:T.UnsignedByteType,depthBuffer:false,stencilBuffer:false,generateMipmaps:false})
  x.texture.wrapS=T.RepeatWrapping
  x.texture.minFilter=x.texture.magFilter=T.LinearFilter
  x.scissorTest=true;return x
 }
 let current=allocate(),next=allocate(),building=allocate(),stripe=0,elapsed=0,stamp=0,phase=0
 function section(target,t,offset,rows){
  const last=r.getRenderTarget()
  target.scissor.set(0,offset,width,rows)
  mat.uniforms.t.value=t
  r.setRenderTarget(target);r.render(scene,cam);r.setRenderTarget(last)
 }
 section(current,0,0,height);section(next,interval,0,height)
 u.weatherA={value:current.texture};u.weatherB={value:next.texture};u.weatherMix={value:0}
 s.dome.userData.cloudTime=t=>{
  const dt=Math.min(.1,Math.max(0,t-stamp));stamp=t
  if(!dt)return
  if(stripe<height){
   // Spread the full set of rays over its update interval. A faster display
   // should issue smaller strips, without cutting resolution or samples.
   const goal=Math.ceil(height*Math.min(1,(elapsed+dt)/interval))
   const rows=Math.min(16,height-stripe,Math.max(1,goal-stripe))
   section(building,(phase+2)*interval,stripe,rows);stripe+=rows
  }
  elapsed+=dt
  if(elapsed>=interval&&stripe===height){
   const spare=current;current=next;next=building;building=spare
   stripe=0;elapsed=Math.min(elapsed-interval,.05);phase++
   u.weatherA.value=current.texture;u.weatherB.value=next.texture
  }
  u.weatherMix.value=Math.min(1,elapsed/interval)
 }
}
