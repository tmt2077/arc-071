import * as T from 'three'

// The CLS volume is 100 metres deep. Integrate direct and skylight in view
// space, then interpolate at the actual opaque depth in the lens. Water
// reflections keep the independent reflected-camera path in marsh-shaders.
const compute=`
struct Sight {
 origin:vec4f, right:vec4f, up:vec4f, ahead:vec4f,
 light:vec4f, sun:vec4f, sky:vec4f, fog:vec4f
}
@group(0) @binding(0) var<uniform> s:Sight;
@group(0) @binding(1) var terrain:texture_2d<f32>;
@group(0) @binding(3) var horizon:texture_2d<f32>;
@group(0) @binding(2) var air:texture_storage_2d<rgba16float,write>;

fn direct(p:vec3f)->f32 {
 let uv=(p.xz-p.y*s.light.xz/s.light.y)/160.+vec2f(.5);
 let range=abs(uv-vec2f(.5));
 var shade=vec2f(0.);
 if(any(range>vec2f(.49))){
  if(any(range>vec2f(.999))){return 1.;}
  shade=textureLoad(horizon,vec2i((uv*.5+vec2f(.25))*vec2f(textureDimensions(horizon))),0).rg;
 }else{
  shade=textureLoad(terrain,vec2i(uv*vec2f(textureDimensions(terrain))),0).rg;
 }
 let top=dot(shade,vec2f(2.55,652.8));
 return smoothstep(top-.45,top+.16,p.y);
}

@compute @workgroup_size(8,8)
fn scatter(@builtin(global_invocation_id) id:vec3u){
 if(id.x>=160u||id.y>=90u){return;}
 let xy=(vec2f(id.xy)+vec2f(.5))/vec2f(160.,90.)*2.-vec2f(1.);
 let ray=normalize(s.ahead.xyz+xy.x*s.right.xyz+xy.y*s.up.xyz);
 let cosTheta=dot(ray,s.light.xyz);let g=s.light.w;
 let phase=(1.-g*g)/pow(1.+g*g-2.*g*cosTheta,1.5);
 // Retain the first angular moment of sky in-scattering. Phase g
 // falls back to the isotropic result at zero. The zenith hue follows
 // the directional sky capture, with no contribution from the braziers.
 let moment=g*(0.8000*cosTheta+1.5500*ray.y);
 let skyPhase=vec3f(1.)+moment*vec3f(.91,1.,1.)+vec3f(0.,0.,0.1240)*max(0.,ray.y);
 let distance=s.fog.x/64.;
 var segment=s.origin.xyz;
 var color=vec3f(0.);var trans=1.;
 let stride=ray*distance;
 for(var i=0u;i<64u;i++){
  let m=segment+stride*.5;
  let visible=.5*(direct(segment+stride*.25)+direct(segment+stride*.75));
  let density=s.fog.y*1.0000*exp2(-max(0.,m.y)*s.fog.z);
  let t=exp(-distance*density);
  let opening=1.-0.2250*exp(-.02*distance*(f32(i)+.5));
  let local=s.sky.xyz*skyPhase*opening+phase*s.sun.xyz*(1.+0.4700*ray.y)*visible;
  color+=local*(trans*(1.-t));
  trans*=t;
  let at=vec2u(i%8u,i/8u)*vec2u(160u,90u)+id.xy;
  textureStore(air,at,vec4f(color,trans));
  segment+=stride;
 }
}
`

export function marshAir(s){
 const r=s.renderer,d=r.device
 const target=new T.WebGLRenderTarget(1280,720,{type:T.HalfFloatType,format:T.RGBAFormat,generateMipmaps:false,depthBuffer:false})
 target.storage=true
 const uniform=r.memory.claim(d.createBuffer({size:128,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),'buffers',128)
 const pipeline=d.createComputePipeline({layout:'auto',compute:{module:d.createShaderModule({label:'Swamp light shafts',code:compute}),entryPoint:'scatter'}})
 const data=new Float32Array(32)
 let last=null,bind
 return map=>{
  const a=map.lighting,mat=s.camera.matrixWorld.elements,f=s.camera.projectionMatrix.elements
  const height=map.lights.uniforms.texTerrain.value
  if(last!==height){
   bind=d.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
    {binding:0,resource:{buffer:uniform}},{binding:1,resource:r.images.get(height).view},
    {binding:2,resource:r.images.frame(target).target.view},
    {binding:3,resource:r.images.get(map.lights.uniforms.texHorizon.value).view}
   ]})
   last=height
  }
  for(let i=0;i<3;i++){
   data[i]=mat[12+i]*.01;data[4+i]=mat[i]/f[0]
   data[8+i]=mat[4+i]/f[5];data[12+i]=-mat[8+i]
  }
  map.sunDirection.toArray(data,16);data[19]=a.phase
  // Convert the two baked UE irradiance terms to the scene-linear web buffer.
  const sunScale=0.26593,ambientScale=1.36722,direct=s.sun.color,ambient=s.sky.color
  const scatterTint=[1.08400,1.00000,0.80700]
  for(const [i,ch]of ['r','g','b'].entries()){
   data[20+i]=direct[ch]*s.sun.intensity*sunScale*scatterTint[i]*a.scatter*a.rayleigh[i]
   data[24+i]=ambient[ch]*s.sky.intensity*ambientScale*scatterTint[i]*a.skyScatter*a.rayleigh[i]*a.sh[0][i]*.282094792
  }
  data.set([a.volumeRange,a.extinction*a.density*.1,a.falloff*.1,0],28)
  d.queue.writeBuffer(uniform,0,data)
  const pass=r.encoder.beginComputePass({label:'Swamp volumetric fog'})
  pass.setPipeline(pipeline);pass.setBindGroup(0,bind)
  pass.dispatchWorkgroups(20,12);pass.end()
  return target.texture
 }
}
