import * as T from 'three'
import {fluxReadGL,fluxReadGPU} from './marsh-water-shader.js'

// M_OuterSplash_Inst and M_SplashDisc_Inst use original mesh UVs, artist
// normals and dynamic material channels. The local mirror already contains
// the bank: it is read only in the main camera, never in its own pass.
const body=`
 vec2 grid=clamp((p.xz-vec2(12.,-12.))/32.,vec2(.001),vec2(.999));
 float phaseTime=fract(seconds);
 vec4 movement=vec4(0.);
 if(fluxState>0.){
  movement=mix(flowFrame(grid,fract(phaseTime+.5)),flowFrame(grid,phaseTime),.5-.5*cos(6.2831853*phaseTime));
 }
 vec2 coords=fract(st)*.996+vec2(.002);
 vec4 sheet=getField(coords*vec2(.5,1.));
 vec4 ring=getField(coords*vec2(.5,1.)+vec2(.5,0.));
 vec2 detail=getGrain(fract(st*2.+vec2(dynamic.x,dynamic.y)+movement.xy*.08)).rg-vec2(.5);
 vec2 surface=mix(sheet.rg,ring.rg,kind)*2.-vec2(1.);
 vec2 slope=surface+movement.zw+detail*(1.-kind);
 vec3 eye=normalize(cameraPosition*.01-p);
 vec3 normalM=normalize(N+vec3(slope.x,0.,slope.y)*.46);
 float angle=1.-abs(dot(eye,normalM));
 float fresnel=pow(clamp(angle,0.,1.),profile.x);
 float refraction=pow(clamp(angle,0.,1.),profile.y)*profile.z;
 vec2 uv=clipUV.xy/clipUV.z*vec2(.5,-.5)+vec2(.5);
 vec2 distortion=(slope+normalM.xz*.23)*(.008+.024*refraction)/max(1.,clipUV.z*.0007);
 vec3 mirror=reflectAt(clamp(uv+distortion,vec2(.002),vec2(.998)));
 float mask=mix(sheet.w,ring.b*sheet.b,kind);
 float visibility=smoothstep(-.021,.011,p.y);
 float a=mask*profile.w*tint.a*visibility;
 vec3 colored=vec3(base)*tint.rgb;
 vec3 absorbed=colored+mirror*(brightness/(brightness+1.));
 vec3 col=mix(colored,absorbed,fresnel);
 if(a<.001){discard;}
 vec4 pixel=vec4(col,a);
`
const native=s=>s.replace(/\b(?:vec[234]|float) (\w+)=/g,'var $1=').replace(/\b(vec[234])\(/g,'$1f(')
const vars=`varying vec3 p,N,clipUV;
 varying vec2 st,dynamic;
 varying vec4 tint;
`
const glVert=vars+`
 attribute vec4 sprayTint;
 attribute vec2 sprayData;
 void main(){
  vec4 pt=instanceMatrix*vec4(position,1.);
  p=pt.xyz;
  st=uv;tint=sprayTint;dynamic=sprayData;
  mat3 m=mat3(instanceMatrix);
  vec3 sq=vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
  N=normalize(m*(normal/max(sq,vec3(.0000001))));
  gl_Position=projectionMatrix*modelViewMatrix*pt;
  clipUV=gl_Position.xyw;
 }
`
const glFrag=vars+`
 uniform sampler2D texFluxFlow,texMirror,texImpact,texGrain;
 uniform float seconds,fluxState,kind,base,brightness;
 uniform vec4 profile;
 vec4 getField(vec2 q){return texture2D(texImpact,q);}
 vec4 getGrain(vec2 q){return texture2D(texGrain,q);}
 vec3 reflectAt(vec2 q){return textureLod(texMirror,q,0.).rgb;}
`+fluxReadGL+`
 void main(){
`+body+`
  gl_FragColor=pixel;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }
`
const varyings=`
 struct Output {
  @builtin(position) clip:vec4f,
  @location(0) p:vec3f,@location(1) N:vec3f,@location(2) clipUV:vec3f,
  @location(3) st:vec2f,@location(4) dynamic:vec2f,@location(5) tint:vec4f,
 };
`
const vert={
 vert:true,bytes:144,textures:[],
 attrs:[[0,'position','vec3',null],[1,'normal','vec3',null],[2,'uv','vec2',null],
  [3,'sprayTint','vec4',null],[4,'sprayData','vec2',null],
  ...[0,1,2,3].map(i=>[5+i,'instanceMatrix','mat4',i])],
 table:[['modelViewMatrix','mat4',0,0],['projectionMatrix','mat4',16,0],['clipToTexture','float',32,0]],
 code:varyings+`
 struct Transform {mv:mat4x4f,proj:mat4x4f,flip:f32};
 @group(0) @binding(0) var<uniform> frame:Transform;
 @vertex fn main(@location(0) position:vec3f,@location(1) n:vec3f,@location(2) st:vec2f,
   @location(3) tint:vec4f,@location(4) dyn:vec2f,@location(5) v0:vec4f,@location(6) v1:vec4f,
   @location(7) v2:vec4f,@location(8) v3:vec4f)->Output{
  let pt=v0*position.x+v1*position.y+v2*position.z+v3;
  let linear=mat3x3f(v0.xyz,v1.xyz,v2.xyz);
  let sq=vec3f(dot(v0.xyz,v0.xyz),dot(v1.xyz,v1.xyz),dot(v2.xyz,v2.xyz));
  let N=normalize(linear*(n/max(sq,vec3f(.0000001))));
  let clip=frame.proj*frame.mv*pt;
  return Output(vec4f(clip.x,clip.y*frame.flip,(clip.z+clip.w)*.5,clip.w),pt.xyz,N,clip.xyw,st,dyn,tint);
 }
`
}
const tex=['FluxFlow','Mirror','Impact','Grain']
const bind=tex.map((name,i)=>'@group(2) @binding('+2*i+') var tex'+name+':texture_2d<f32>; @group(2) @binding('+(2*i+1)+') var smp'+name+':sampler;').join('\n')
const frag={
 vert:false,bytes:48,attrs:[],textures:tex.map((name,i)=>[2*i,'tex'+name,'sampler2D',true]),
 table:[['cameraPosition','vec3',0,0],['seconds','float',3,0],['profile','vec4',4,0],['fluxState','float',8,0],['kind','float',9,0],['base','float',10,0],['brightness','float',11,0]],
 code:varyings+bind+`
 struct Inputs {camera:vec3f,seconds:f32,profile:vec4f,fluxState:f32,kind:f32,base:f32,brightness:f32};
 @group(0) @binding(1) var<uniform> u:Inputs;
 fn getField(q:vec2f)->vec4f{return textureSample(texImpact,smpImpact,q);}
 fn getGrain(q:vec2f)->vec4f{return textureSample(texGrain,smpGrain,q);}
 fn reflectAt(q:vec2f)->vec3f{return textureSampleLevel(texMirror,smpMirror,q,0.).rgb;}
`+fluxReadGPU+`
 @fragment fn main(i:Output)->@location(0) vec4f{
  let p=i.p;let N=i.N;let st=i.st;let clipUV=i.clipUV;let dynamic=i.dynamic;let tint=i.tint;
  let cameraPosition=u.camera;let seconds=u.seconds;let profile=u.profile;
  let fluxState=u.fluxState;let kind=u.kind;let base=u.base;let brightness=u.brightness;
`+native(body)+`
  return pixel;
 }
`
}
export function meshMaterial(images,water,slot){
 const {texMirror,texFluxFlow,fluxState,seconds}=water
 const uniforms={texMirror,texFluxFlow,fluxState,seconds,texImpact:{value:images['impact-fields']},texGrain:{value:images['impact-grain']},
  profile:{value:new T.Vector4().fromArray(slot.optics)},kind:{value:slot.mode},base:{value:slot.base},brightness:{value:slot.optics[4]}}
 const mat=new T.ShaderMaterial({vertexShader:glVert,fragmentShader:glFrag,uniforms,side:T.DoubleSide,forceSinglePass:true,transparent:true,depthTest:true,depthWrite:false})
 mat.name=slot.mode?'marsh-splash-disc':'marsh-outer-splash'
 mat.icePass=[vert,frag]
 return mat
}

function makeBatch(group,images,water,slot,raw,basis,sets){
 const g=new T.BufferGeometry()
 const data=new Float32Array(raw.buffer,raw.byteOffset+slot.offset,slot.vertices*8)
 const attrs=new T.InterleavedBuffer(data,8)
 const faces=new Uint16Array(raw.buffer,data.byteOffset+data.byteLength,slot.indices)
 g.setAttribute('position',new T.InterleavedBufferAttribute(attrs,3,0))
 g.setAttribute('normal',new T.InterleavedBufferAttribute(attrs,3,5))
 g.setAttribute('uv',new T.InterleavedBufferAttribute(attrs,2,3))
 g.setIndex(new T.BufferAttribute(faces,1))
 let capacity=0
 const bounds=new T.Box3()
 const axis=new T.Matrix4().makeBasis(new T.Vector3().fromArray(basis),new T.Vector3().fromArray(basis,3),new T.Vector3().fromArray(basis,6))
 const origin=new T.Vector3(),scale=new T.Vector3(),orientation=new T.Quaternion(),matrix=new T.Matrix4()
 g.computeBoundingSphere()
 const reach=g.boundingSphere.radius+g.boundingSphere.center.length()
 for(const layer of sets){
  layer.values=new Float32Array(raw.buffer,raw.byteOffset+layer.offset,layer.samples*16)
  const v=layer.values
  let base=0
  for(const run of layer.runs){
   run.push(base)
   base+=run[1]*16
   capacity+=Math.ceil(run[1]/layer.cycle)
  }
  if(base!==v.length)throw Error('Mesh trajectory length mismatch')
  const scratch=new T.Box3()
  for(let i=0;i<v.length;i+=16){
   origin.fromArray(v,i).applyMatrix4(axis)
   const radius=reach*Math.max(Math.abs(v[i+7]),Math.abs(v[i+8]),Math.abs(v[i+9]))
   scratch.min.copy(origin).addScalar(-radius)
   scratch.max.copy(origin).addScalar(radius)
   scratch.translate(scale.fromArray(layer.position))
   bounds.union(scratch)
  }
 }
 const changing=new T.InstancedInterleavedBuffer(new Float32Array(capacity*6),6)
 changing.setUsage(T.DynamicDrawUsage)
 g.setAttribute('sprayTint',new T.InterleavedBufferAttribute(changing,4,0))
 g.setAttribute('sprayData',new T.InterleavedBufferAttribute(changing,2,4))
 const material=meshMaterial(images,water,slot)
 const mesh=new T.InstancedMesh(g,material,capacity)
 mesh.name=material.name
 mesh.boundingSphere=bounds.getBoundingSphere(new T.Sphere())
 mesh.matrixAutoUpdate=false
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
 // Layer 0 only. Rendering into the mirror would bind it as its own source.
 mesh.renderOrder=slot.mode?-5:4
 group.add(mesh)
 const point=new Float32Array(16)
 function refresh(time){
  let count=0
  for(const layer of sets){
   const {actor,values,cycle,position}=layer
   const phase=(time*30+(actor*.61803398875%1)*cycle)%cycle
   for(const [birth,span,base] of layer.runs){
    for(let age=(phase+cycle-birth)%cycle;age<span;age+=cycle){
     const k=Math.floor(age),f=age-k,i=base+16*k,j=k+1<span?i+16:i
     for(let z=0;z<16;z++)point[z]=values[i+z]+(values[j+z]-values[i+z])*f
     if(point[13]<.001)continue
     origin.fromArray(point)
     scale.fromArray(point,7)
     orientation.fromArray(point,3).normalize()
     matrix.compose(origin,orientation,scale).premultiply(axis)
     matrix.elements[12]+=position[0]
     matrix.elements[13]+=position[1]
     matrix.elements[14]+=position[2]
     if(matrix.elements[13]+reach*Math.max(Math.abs(scale.x),Math.abs(scale.y),Math.abs(scale.z))<-.021)continue
     matrix.toArray(mesh.instanceMatrix.array,count*16)
     for(let z=0;z<6;z++)changing.array[count*6+z]=point[10+z]
     count++
    }
   }
  }
  mesh.count=count
  mesh.visible=count>0
  if(count>0){mesh.instanceMatrix.needsUpdate=true;changing.needsUpdate=true}
 }
 return {refresh,dispose(){group.remove(mesh);mesh.dispose();g.dispose();material.dispose()}}
}
export function meshBatches(group,images,water,splash,raw){
 if(!splash||!water?.texMirror||!water.texFluxFlow||!images['impact-fields']||!images['impact-grain'])return []
 return Object.entries(splash.geometries).map(([name,slot])=>makeBatch(group,images,water,slot,raw,splash.basis,splash.layers.filter(l=>l.geometry===name)))
}
