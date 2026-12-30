import * as T from 'three'

// Short, view-dependent paths complement the cascades and the static light bake.
// Units are centimetres. All radiance arithmetic precedes exposure and tone mapping.
// The resolved depth and HDR target have the same orientation as GL offscreen UVs.
const compute = /* wgsl */ `
struct Camera {
 extent: vec2f, projection: vec2f,
 near: f32, far: f32, portrait: f32, phase: f32,
 sun: vec4f, zenith: vec4f
}
@group(0) @binding(0) var<uniform> cam: Camera;
@group(0) @binding(1) var hdr: texture_2d<f32>;
@group(0) @binding(2) var surface: texture_2d<f32>;
@group(0) @binding(3) var result: texture_storage_2d<rgba16float,write>;
const luma = vec3f(0.2126,0.7152,0.0722);
fn depth(p:vec2i)->f32{
 let d=textureLoad(surface,clamp(p,vec2i(0),vec2i(cam.extent)-1),0).r;
 return cam.near*cam.far/(cam.far*(1.0-d)+cam.near*d);
}
fn localSlope(at:vec2i, axis:vec2i,z:f32)->f32{
 let a=depth(at+axis)-z;
 let b=z-depth(at-axis);
 return select(a,b,abs(b)<abs(a));
}
fn contact(at:vec2i,axis:vec3f,z:f32,N:vec3f,cm:f32,radius:f32,seed:f32)->f32{
 let L=cam.sun.xyz;
 let angle=dot(N,L);
 if angle<0.015 {return 0.0;}
 // Project each point on the light ray, keeping the perspective denominator.
 let path=(L.xy+axis.xy*L.z)*cam.projection*cam.extent*0.5;
 let maxT=min(radius,60.0*z/max(1.0,length(path)));
 let range=max(cm*1.8,0.013*maxT);
 var shadow=0.0;
 for(var j=0;j<16;j++){
  let t=(f32(j)+0.64+0.65*seed)/16.4;
  let stepT=mix(range,maxT,t*(0.59+0.41*t));
  let expected=z-stepT*L.z;
  let offset=vec2i(round(stepT*path/max(1.0,expected)));
  let pos=at+offset;
  if any(pos<vec2i(0))||any(pos>=vec2i(cam.extent)){break;}
  let hitZ=depth(pos);
  let gap=expected-hitZ;
  let dv=axis*(hitZ-z)+vec3f(vec2f(offset)*cm*hitZ/z,0.0);
  // Reject the receiver plane even at glancing angles. Limit the thickness
  // to prevent an unrelated foreground limb from casting across a background.
  let bias=0.39*cm+0.0022*stepT;
  let thick=cm*3.0+radius*(0.27+0.22*t);
  let block=smoothstep(bias,bias+0.96*cm,gap)*(1.0-smoothstep(thick,thick*1.78,gap));
  let plane=smoothstep(0.54*cm,1.7*cm,dot(N,dv));
  shadow=max(shadow,plane*block*(1.0-smoothstep(0.52,1.0,t)));
 }
 return shadow*smoothstep(0.016,0.44,angle);
}
@compute @workgroup_size(8,8)
fn illuminate(@builtin(global_invocation_id) idx:vec3u){
 if any(idx.xy>=vec2u(cam.extent)){return;}
 let at=vec2i(idx.xy);
 let base=textureLoad(hdr,at,0);
 let z=depth(at);
 if z>=10500.0||z<20.0||base.a<0.033{
  textureStore(result,at,base);return;
 }
 let uv=(vec2f(at)+0.5)/cam.extent;
 let axis=vec3f((uv*2.0-1.0)/cam.projection,-1.0);
 let cm=2.0*z/(cam.extent.y*cam.projection.y);
 let dx=vec3f(cm,0,0)+axis*localSlope(at,vec2i(1,0),z);
 let dy=vec3f(0,cm,0)+axis*localSlope(at,vec2i(0,1),z);
 let N=normalize(cross(dx,dy));
 let skin=z<830.0&&base.a>0.065&&base.a<0.19;
 let hair=z<830.0&&base.a>0.32&&base.a<0.94;
 let reach=select(clamp(29.0+z*0.052,39.0,145.0),clamp(5.1+z*0.023,6.4,16.0),skin);
 let noise=fract(52.982*fract(dot(vec2f(at),vec2f(0.06711056,0.00583715)))+cam.phase);
 let shade=contact(at,axis,z,N,cm,reach,noise);
 // Integrate indirect diffuse light from neighbouring surfaces over the
 // visible hemisphere. Bound energy from the sun, weapon flashes and the sky.
 let distanceLimit=reach*select(2.15,1.83,skin);
 let extent=min(distanceLimit/cm,74.0);
 var rotation=vec2f(0.891,0.454);
 let spin=0.47*(noise-0.5);
 rotation=normalize(rotation+spin*vec2f(-rotation.y,rotation.x));
 var bounced=vec3f(0.0);
 var cover=0.0;
 let lum=dot(base.rgb,luma);
 for(var j=0;j<12;j++){
  let k=(f32(j)+0.84)/12.;
  let delta=vec2i(round(rotation*max(2.0,k*k*extent)));
  rotation=vec2f(-0.73737*rotation.x-0.67549*rotation.y,0.67549*rotation.x-0.73737*rotation.y);
  let hit=at+delta;
  if any(hit<vec2i(0))||any(hit>=vec2i(cam.extent)){continue;}
  let d=depth(hit);
  let dv=axis*(d-z)+vec3f(vec2f(delta)*(cm*d/z),0.0);
  let len2=max(0.00001,dot(dv,dv));
  let att=1.0-smoothstep(0.045,1.0,len2/(distanceLimit*distanceLimit));
  let cosine=clamp((dot(dv,N)-cm*0.31)*inverseSqrt(len2)-0.07,0.0,1.0);
  let w=att*cosine;
  let ray=textureLoad(hdr,hit,0).rgb;
  let radiance=ray/(1.0+0.98*max(0.0,dot(ray,luma)));
  bounced+=radiance*w;
  cover+=w;
 }
 // Broad cold snow return under the jaw and sleeves. Keep colour variation
 // in the bronze trim and skin, and keep the strand highlights near-neutral.
 let sky=clamp(dot(N,cam.zenith.xyz)*0.5+0.5,0.0,1.0);
 let visibility=1.0-clamp(cover*0.191,0.0,1.0);
 let falloff=1.0-smoothstep(3200.,10500.,z);
 let receive=select(1.,0.47,hair);
 let diffuse=max(base.rgb,vec3f(0.0));
 let reflectance=clamp(0.043+sqrt(diffuse)*0.93,vec3f(0.032),vec3f(0.93));
 let bounce=bounced*(0.103*receive);
 let snow=vec3f(0.024,0.037,0.059)*(1.0-sky)*visibility*receive*(1.0-cam.sun.w);
 let tone=vec3f(1.0,0.906,0.759)*shade*select(0.325,0.235,skin);
 let changed=diffuse*(1.0-tone)+reflectance*(snow+bounce);
 let blend=falloff*(1.0-smoothstep(1.35,4.5,lum));
 textureStore(result,at,vec4f(mix(base.rgb,changed,blend),base.a));
}
`

export function indirectLight(s){
 const r=s.renderer,d=r.device,V=GPUShaderStage.COMPUTE
 const layout=d.createBindGroupLayout({entries:[
  {binding:0,visibility:V,buffer:{type:'uniform'}},
  {binding:1,visibility:V,texture:{sampleType:'float'}},
  {binding:2,visibility:V,texture:{sampleType:'unfilterable-float'}},
  {binding:3,visibility:V,storageTexture:{access:'write-only',format:'rgba16float'}}
 ]})
 const module=d.createShaderModule({code:compute,label:'Snow return and contact'})
 const pipeline=d.createComputePipeline({layout:d.createPipelineLayout({bindGroupLayouts:[layout]}),compute:{module,entryPoint:'illuminate'}})
 const uniform=r.memory.claim(d.createBuffer({usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST,size:64}),'buffers',64)
 const data=new Float32Array(16),sun=new T.Vector3(),up=new T.Vector3()
 const scratch=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,format:T.RGBAFormat,depthBuffer:false,generateMipmaps:false})
 scratch.storage=true
 let bind=null,source=null
 function filter(rt,accumulate){
  if(!r.encoder||!s.enhanced||s.quality!==2){
   if(source&&r.encoder){scratch.dispose();source=bind=null}
   return rt.texture
  }
  const f=r.images.frame(rt),w=rt.width,h=rt.height
  if(!f.resolved)return rt.texture
  if(f!==source){
   scratch.setSize(w,h)
   const out=r.images.frame(scratch)
   bind=d.createBindGroup({layout,entries:[
    {binding:0,resource:{buffer:uniform}},{binding:1,resource:f.target.view},
    {binding:2,resource:f.resolved.view},{binding:3,resource:out.target.view}
   ]})
   source=f
  }
  const cam=s.camera,m=cam.projectionMatrix.elements,view=cam.matrixWorldInverse
  sun.copy(s.onMarsh?.sunDirection??s.dome.material.uniforms.dir.value).transformDirection(view)
  up.set(0,1,0).transformDirection(view)
  data.set([w,h,m[0],m[5],cam.near,cam.far,s.eye||0,accumulate?((s.imageIndex||0)%8)/8:0])
  sun.toArray(data,8);data[11]=s.onMarsh?1:0;up.toArray(data,12)
  d.queue.writeBuffer(uniform,0,data)
  const pass=r.encoder.beginComputePass({label:'Near light'})
  pass.setPipeline(pipeline);pass.setBindGroup(0,bind)
  pass.dispatchWorkgroups(Math.ceil(w/8),Math.ceil(h/8))
  pass.end()
  return scratch.texture
 }
 return {filter}
}
