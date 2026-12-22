import * as T from 'three'
import {images,ledger} from './gpu-resources.js'
import {uniforms} from './gpu-uniforms.js'
import {geometryBuffers} from './gpu-geometry.js'
import {timer} from './gpu-timer.js'
import {programs} from './gpu-programs.js'

// Preserve the scene's native clip space, including its centimetre-based
// depth reconstruction. WGSL converts clip Z and attachment Y at output.
export async function connectGPU(canvas,onFail){
 if(!navigator.gpu)return null
 const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'})
 if(!adapter||adapter.info?.isFallbackAdapter)return null
 const flags=['texture-compression-bc','float32-filterable','timestamp-query'].filter(n=>adapter.features.has(n))
 const maxTextureDimension2D=Math.min(16384,adapter.limits.maxTextureDimension2D)
 const device=await adapter.requestDevice({requiredFeatures:flags,requiredLimits:{maxTextureDimension2D}})
 const surface=canvas.getContext('webgpu')
 if(!surface){device.destroy();return null}
 canvas.dataset.gpuAcquired='1'
 const fmt=navigator.gpu.getPreferredCanvasFormat()
 surface.configure({device,format:fmt,alphaMode:'opaque',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC})
 const issues=[]
 let failed=false
 function failure(error){
  if(issues.length<16){
   issues.push(String(error?.message||error).slice(0,650))
   if(__TEST__)console.warn('GPU issue',issues.at(-1))
  }
  if(!failed){failed=true;onFail(error)}
 }
 device.addEventListener('uncapturederror',e=>{e.preventDefault();failure(e.error)})
 device.lost.then(info=>{if(info.reason!=='destroyed')failure(Error('Graphics device lost '+info.reason))})
 let target=null,lod=0,face=0,ratio=1,service=null
 const info={render:{calls:0,triangles:0,points:0,lines:0,frame:0}}
 const canvasSurface={ms:1,fmt,depth:null,rt:null}
 const r={native:true,device,adapter:adapter.info,issues,debug:{},bc:device.features.has('texture-compression-bc')&&!(__TEST__&&window.compatibleTextures),
  domElement:canvas,info,capabilities:{maxTextureSize:maxTextureDimension2D},
  extensions:{has:name=>name==='EXT_color_buffer_float'},xr:{enabled:false},shadowMap:{enabled:true,autoUpdate:true},
  autoClear:true,coordinateSystem:T.WebGLCoordinateSystem,reversedDepthBuffer:false,
  clock:timer(device),inspect:false,toneMappingExposure:1,memory:ledger(),unassigned:new Set(),encoder:null,
  fail:failure,isLost:()=>failed,
  getDrawingBufferSize:q=>q.set(canvas.width,canvas.height),
  setPixelRatio(n){ratio=n},getPixelRatio:()=>ratio,
  setSize(w,h){canvas.width=Math.max(1,Math.floor(w*ratio));canvas.height=Math.max(1,Math.floor(h*ratio))},
  getRenderTarget:()=>target,getActiveCubeFace:()=>face,getActiveMipmapLevel:()=>lod,
  setRenderTarget(rt,f=0,l=0){target=rt;face=f;lod=l},
  initRenderTarget(rt){r.images.frame(rt)},initTexture(t){r.images.get(t)},
  render,begin,submit
 }
 r.images=images(r);r.params=uniforms(r);r.streams=geometryBuffers(r)
 r.loaded=programs(r).then(result=>{service=result;return r}).catch(error=>{failure(error);return null})
 const all=[],solid=[],glass=[],lights=[],frustum=new T.Frustum()
 const projection=new T.Matrix4(),center=new T.Vector3(),slice=new T.Scene()
 const occluders=new WeakMap()
 const opaque=(a,b)=>a.order-b.order||a.o.renderOrder-b.o.renderOrder||a.m.id-b.m.id||a.z-b.z||a.o.id-b.o.id
 const transparent=(a,b)=>a.order-b.order||a.o.renderOrder-b.o.renderOrder||b.z-a.z||a.o.id-b.o.id
 let count=0,sun=null,maskPass=false,frameNumber=0
 function begin(full=false){
  if(r.encoder)throw Error('Nested render frame')
  r.params.begin();frameNumber++
  r.encoder=device.createCommandEncoder({label:'Court '+frameNumber})
  r.clock?.start(r.encoder,full&&r.inspect)
 }
 let capture=null
 if(__TEST__)r.readFrame=draw=>{
  const w=canvas.width,h=canvas.height,row=Math.ceil(w/64)*256
  const buffer=device.createBuffer({usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ,size:h*row})
  capture={buffer,w,h,row}
  try{draw()}finally{capture=null}
  return buffer.mapAsync(GPUMapMode.READ).then(()=>{
   const src=new Uint8Array(buffer.getMappedRange()),data=new Uint8Array(w*h*4)
   for(let i=0;i<h;i++)data.set(src.subarray(i*row,i*row+w*4),i*w*4)
   buffer.unmap();buffer.destroy()
   if(fmt==='bgra8unorm'){
    for(let i=0;i<data.length;i+=4){
     const t=data[i+2];data[i+2]=data[i];data[i]=t
    }
   }
   return data
  })
 }
 function submit(){
  if(!r.encoder)return
  r.params.flush()
  r.clock?.stop(r.encoder)
  if(__TEST__&&capture)r.encoder.copyTextureToBuffer({texture:surface.getCurrentTexture()},{buffer:capture.buffer,bytesPerRow:capture.row},[capture.w,capture.h,1])
  const commands=r.encoder.finish()
  r.encoder=null
  device.queue.submit([commands]);r.clock?.commit()
 }
 function caster(m){
  let d=occluders.get(m)
  if(d)return d
  d=new T.MeshDepthMaterial()
  d.side=m.shadowSide??(m.side===2?2:1-m.side)
  d.map=m.map;d.alphaMap=m.alphaMap;d.alphaTest=m.alphaTest
  d.clipShadows=m.clipShadows;d.clippingPlanes=m.clippingPlanes
  occluders.set(m,d)
  return d
 }
 function add(o,g,m,group,order,z,override){
  if(!m?.visible)return
  m=maskPass?caster(m):override||m
  if(!m.visible)return
  const limit=g.index?.count??g.attributes.position?.count??0
  const range=g.drawRange,offset=group?.start||0
  const first=Math.max(0,range.start,offset)
  const last=Math.min(limit,range.start+range.count,offset+(group?.count??Infinity))
  if(last<=first||o.isInstancedMesh&&!o.count||g.isInstancedBufferGeometry&&!g.instanceCount)return
  const slot=all[count]??=( {})
  count++
  slot.o=o;slot.m=m;slot.g=g;slot.group=group;slot.order=order;slot.z=z;slot.start=first;slot.count=last-first
  slot.negative=count>1&&all[count-2].o===o?all[count-2].negative:o.matrixWorld.determinant()<0
  ;(m.transparent?glass:solid).push(slot)
 }
 function collect(o,cam,order,override){
  if(o.visible===false)return
  if(o.layers.test(cam.layers)){
   if(o.isGroup)order=o.renderOrder
   else if(o.isLight){lights.push(o);if(o.isDirectionalLight&&o.castShadow)sun=o}
   else if((o.isMesh||o.isPoints)&&(!maskPass||o.castShadow)){
    if(!o.frustumCulled||frustum.intersectsObject(o)){
     const g=o.geometry,m=o.material
     if(o.isSkinnedMesh){
      const sk=o.skeleton
      if(!sk.boneTexture)sk.computeBoneTexture()
      if(sk.gpuFresh!==frameNumber){sk.update();sk.gpuFresh=frameNumber}
     }
     const bound=o.boundingSphere||g.boundingSphere
     if(bound)center.copy(bound.center).applyMatrix4(o.matrixWorld)
     else center.setFromMatrixPosition(o.matrixWorld)
     const z=center.applyMatrix4(projection).z
     if(Array.isArray(m)){
      for(const group of g.groups)add(o,g,m[group.materialIndex],group,order,z,override)
     }else add(o,g,m,null,order,z,override)
    }
   }
  }
  for(let i=0;i<o.children.length;i++)collect(o.children[i],cam,order,override)
 }
 function shadows(root){
  for(const obj of root.children){
   if(!obj.isDirectionalLight||!obj.castShadow)continue
   const sh=obj.shadow
   if(!sh.needsUpdate)continue
   if(!sh.map){
    const w=sh.mapSize.x,h=sh.mapSize.y
    const depth=new T.DepthTexture(w,h,T.UnsignedIntType)
    depth.compareFunction=T.LessEqualCompare;depth.minFilter=depth.magFilter=T.LinearFilter
    sh.map=new T.WebGLRenderTarget(w,h,{depthTexture:depth,depthBuffer:true,generateMipmaps:false})
   }
   sh.updateMatrices(obj)
   const old=target,oldFace=face,oldMip=lod
   maskPass=true;r.setRenderTarget(sh.map)
   renderPass(root,sh.camera)
   maskPass=false;r.setRenderTarget(old,oldFace,oldMip);sh.needsUpdate=false
  }
 }
 function render(root,cam){
  if(!service)throw Error('Renderer not ready')
  if(failed&&!__TEST__)return
  const single=!r.encoder
  if(single)begin()
  if(root.matrixWorldAutoUpdate===true)root.updateMatrixWorld()
  if(!cam.parent&&cam.matrixWorldAutoUpdate===true)cam.updateMatrixWorld()
  if(r.shadowMap.enabled&&r.shadowMap.autoUpdate&&root.isScene)shadows(root)
  renderPass(root,cam)
  if(single)submit()
 }
 let stamp187=null,depth187=null,group187=null
 function stampDepth187(pass,fmt,source){
  // The scene camera already resolved its four MSAA samples into R32F.
  // The nearest of the covered pixels prevents a rear glint leaking through
  // a silhouette. Rebuild the binding after a viewport resize.
  if(!stamp187){
   const shader=device.createShaderModule({label:'Light visibility',code:`
    @group(0) @binding(0) var sceneZ:texture_2d<f32>;
    @vertex fn v(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
      return vec4f(vec2f(f32((i<<1u)&2u),f32(i&2u))*2.-1.,0.,1.);
    }
    @fragment fn f(@builtin(position) pos:vec4f)->@builtin(frag_depth) f32{
      let hi=vec2i(textureDimensions(sceneZ))-1;
      let lo=vec2i(pos.xy)*2;
      let end=min(hi,lo+vec2i(1));
      return min(min(textureLoad(sceneZ,lo,0).x,textureLoad(sceneZ,end,0).x),
                 min(textureLoad(sceneZ,vec2i(end.x,lo.y),0).x,textureLoad(sceneZ,vec2i(lo.x,end.y),0).x));
    }`})
   const depthLayout=device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:'unfilterable-float'}}]})
   stamp187=device.createRenderPipeline({label:'Emitter occlusion',layout:device.createPipelineLayout({bindGroupLayouts:[depthLayout]}),
    vertex:{module:shader,entryPoint:'v'},fragment:{module:shader,entryPoint:'f',targets:[{format:fmt,writeMask:0}]},
    depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'always'}})
  }
  if(source!==depth187){
   group187=device.createBindGroup({layout:stamp187.getBindGroupLayout(0),entries:[{binding:0,resource:source}]})
   depth187=source
  }
  pass.setPipeline(stamp187);pass.setBindGroup(0,group187);pass.draw(3)
 }
 function renderPass(root,cam){
  count=0;solid.length=glass.length=lights.length=0;sun=null
  projection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
  frustum.setFromProjectionMatrix(projection)
  collect(root,cam,0,root.overrideMaterial)
  solid.sort(opaque);glass.sort(transparent)
  const scene=maskPass?slice:root,rec=target?r.images.frame(target):canvasSurface
  const w=target?Math.max(1,target.width>>lod):canvas.width,h=target?Math.max(1,target.height>>lod):canvas.height
  const bg=scene.background
  const into=target?r.images.layer(rec.target,lod,face):surface.getCurrentTexture().createView()
  const clear=bg?.isColor?[bg.r,bg.g,bg.b,1]:[0,0,0,1]
  const ca={view:rec.sampleView||into,loadOp:target?.scissorTest||!r.autoClear?'load':'clear',clearValue:clear,storeOp:rec.sampleView?'discard':'store'}
  if(rec.sampleView)ca.resolveTarget=into
  const desc={colorAttachments:[ca]}
  if(rec.depth)desc.depthStencilAttachment={view:rec.depth.view,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'}
  const pass=r.encoder.beginRenderPass(desc),state=[]
  if(target?.depthOrigin187)stampDepth187(pass,rec.fmt,r.images.frame(target.depthOrigin187).resolved.view)
  if(target?.scissorTest){
   const q=target.scissor
   pass.setScissorRect(q.x,q.y,Math.min(q.z,w-q.x),Math.min(q.w,h-q.y))
  }
  const tally=info.render
  tally.triangles=tally.calls=tally.points=0
  tally.frame++
  r.params.start(scene,cam,lights,!target,w,h)
  for(const list of [solid,glass]){
   let previous=null
   for(let i=0;i<list.length;i++){
    const row=list[i],{o,g,m,group}=row
    o.onBeforeRender(r,scene,cam,g,m,group)
    if(o!==previous){
     o.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse,o.matrixWorld)
     o.normalMatrix.getNormalMatrix(o.modelViewMatrix);previous=o
    }
    m.onBeforeRender(r,scene,cam,g,o,group)
    if(m.transparent&&m.side===T.DoubleSide&&!m.forceSinglePass){
     service.issue(pass,state,rec,scene,sun?.shadow,row,T.BackSide)
     service.issue(pass,state,rec,scene,sun?.shadow,row,T.FrontSide)
    }else service.issue(pass,state,rec,scene,sun?.shadow,row,m.side)
    o.onAfterRender(r,scene,cam,g,m,group)
   }
  }
  pass.end()
  if(target)r.images.finish(r.encoder,rec,face,lod)
 }
 return r
}
