import * as T from 'three'

// Small delayed coverage samples. A stale sample may never drop geometry.
// Offscreen targets in this renderer use the same Y convention as GL UVs.
function shader(resolved){
 return `
struct View {vp:mat4x4f, params:vec4f}
@group(0) @binding(0) var<uniform> scene:View;
@group(0) @binding(1) var<storage,read> trees:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> visible:array<u32>;
@group(0) @binding(3) var depths:${resolved?'texture_2d<f32>':'texture_depth_2d'};

@compute @workgroup_size(64)
fn visibility(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;
 if(i>=arrayLength(&trees)){return;}
 let item=trees[i];
 let q=scene.vp*vec4f(item.xyz,1.0);
 let radius=item.w;
 visible[i]=1u;
 if(q.w<3200.0 || q.w-radius<50.0){return;}
 let uv=0.5+0.5*q.xy/q.w;
 let halfSize=scene.params.zw*radius/(q.w-radius);
 if(any(uv-halfSize<vec2f(0.0))||any(uv+halfSize>vec2f(1.0))){return;}
 let dims=textureDimensions(depths);
 let n=scene.params.x;
 let f=scene.params.y;
 let nearZ=q.w-radius-50.0;
 let testZ=f*(nearZ-n)/(nearZ*(f-n));
 for(var y=-1;y<=1;y++){
  for(var x=-1;x<=1;x++){
   let p=uv+halfSize*vec2f(f32(x),f32(y))*0.82;
   let coord=clamp(vec2i(p*vec2f(dims)),vec2i(0),vec2i(dims)-1);
   if(textureLoad(depths,coord,0)${resolved?'.x':''}>=testZ){return;}
  }
 }
 visible[i]=0u;
}`
}

export function depthHints(renderer,groups,world,mirror){
 const r=renderer,d=r.device
 if(!r.native||!groups.length)return null
 const buffers=[],U=GPUBufferUsage,V=GPUShaderStage.COMPUTE,xyz=new Float32Array(groups.length*4)
 const point=new T.Vector3(),scale=world.getMaxScaleOnAxis()
 for(const t of groups){
  point.set(t.x,t.y,t.z).applyMatrix4(world).toArray(xyz,4*t.id)
  xyz[t.id*4+3]=t.r*scale
 }
 function buffer(size,usage){
  const b=r.memory.claim(d.createBuffer({size,usage}),'buffers',size)
  buffers.push(b);return b
 }
 const bytes=4*groups.length
 const centers=buffer(xyz.byteLength,U.STORAGE|U.COPY_DST)
 d.queue.writeBuffer(centers,0,xyz)
 const view=buffer(80,U.UNIFORM|U.COPY_DST),data=new Float32Array(20)
 const visible=buffer(bytes,U.STORAGE|U.COPY_SRC),read=buffer(bytes,U.MAP_READ|U.COPY_DST)
 const matrix=new T.Matrix4()
 let source=null,bind,pipeline,layout,format,delay=mirror?3:0,pending=false,dead=false,version=0
 function capture(camera,target,accept){
  if(dead||pending||!r.encoder||!target)return
  if(delay>0){delay--;return}
  const f=r.images.frame(target),resolved=!!f.resolved
  if(!resolved&&(!f.depth||f.ms!==1))return
  const depth=resolved?f.resolved:f.depth
  if(!pipeline||format!==resolved){
   format=resolved
   layout=d.createBindGroupLayout({entries:[
    {binding:0,visibility:V,buffer:{type:'uniform'}},
    {binding:1,visibility:V,buffer:{type:'read-only-storage'}},
    {binding:2,visibility:V,buffer:{type:'storage'}},
    {binding:3,visibility:V,texture:{sampleType:resolved?'unfilterable-float':'depth'}}
   ]})
   const module=d.createShaderModule({label:'Marsh vegetation visibility',code:shader(resolved)})
   pipeline=d.createComputePipeline({layout:d.createPipelineLayout({bindGroupLayouts:[layout]}),compute:{module,entryPoint:'visibility'}})
   source=null
  }
  if(source!==depth){
   source=depth
   bind=d.createBindGroup({layout,entries:[
    {binding:0,resource:{buffer:view}},{binding:1,resource:{buffer:centers}},
    {binding:2,resource:{buffer:visible}},{binding:3,resource:depth.view}
   ]})
  }
  const p=camera.projectionMatrix
  matrix.multiplyMatrices(p,camera.matrixWorldInverse).toArray(data)
  data.set([camera.near,camera.far,p.elements[0]*.5,p.elements[5]*.5],16)
  d.queue.writeBuffer(view,0,data)
  const pass=r.encoder.beginComputePass({label:'Marsh vegetation visibility'})
  pass.setPipeline(pipeline);pass.setBindGroup(0,bind)
  pass.dispatchWorkgroups(Math.ceil(groups.length/64));pass.end()
  r.encoder.copyBufferToBuffer(visible,0,read,0,bytes)
  pending=true;delay=7
  const request=version
  // Both views are submitted synchronously together, before this microtask.
  queueMicrotask(async()=>{
   if(dead)return
   try{
    await read.mapAsync(GPUMapMode.READ)
    if(!dead&&request===version)accept(new Uint32Array(read.getMappedRange()))
   }catch(e){
    if(__TEST__&&!dead)console.warn('Vegetation sample',e.message)
   }finally{
    if(!dead&&read.mapState==='mapped')read.unmap()
    pending=false
   }
  })
  return true
 }
 return {capture,reset(){version++;delay=mirror?3:0},dispose(){
  dead=true;version++
  for(const b of buffers)r.memory.release(b)
  source=bind=null
 }}
}
