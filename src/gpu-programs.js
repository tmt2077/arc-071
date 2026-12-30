import * as T from 'three'
import {plan,family} from './family.js'
import {expand} from './expand.js'
import archive from './pipeline.json'
import warm from './warm.json'
const compare=['never','always','less','less-equal','equal','greater-equal','greater','not-equal']
async function compiled(){
 const z=Uint8Array.fromBase64?Uint8Array.fromBase64(archive.z):Uint8Array.from(atob(archive.z),x=>x.charCodeAt(0))
 return JSON.parse(new TextDecoder().decode(await expand([z.buffer])))
}
function blending(m){
 if(m.blending===T.NoBlending||m.blending===T.NormalBlending&&!m.transparent)return undefined
 const src=m.premultipliedAlpha?'one':'src-alpha'
 if(m.blending===T.AdditiveBlending)return {color:{srcFactor:src,dstFactor:'one'},alpha:{srcFactor:m.premultipliedAlpha?'one':'zero',dstFactor:'one'}}
 return {color:{srcFactor:src,dstFactor:'one-minus-src-alpha'},alpha:m.blending===T.CustomBlending?{srcFactor:'zero',dstFactor:'one'}:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}
}
export async function programs(r){
 const {device,images,params,streams}=r,data=await compiled()
 const dfg=new T.DataTexture(new Uint16Array(data.dfg),16,16,T.RGFormat,T.HalfFloatType)
 dfg.minFilter=dfg.magFilter=T.LinearFilter;dfg.needsUpdate=true
 const groups=new Map(),bindings=new Map(),pipes=new Map()
 const counters={total:data.sources.length,links:0,binds:0,compiles:0,missing:0}
 r.stats=counters
 function texLayout(p){
  const entries=[]
  const visibility=p.vert?GPUShaderStage.VERTEX:GPUShaderStage.FRAGMENT
  for(const [binding,name,kind,filtered]of p.textures){
   const isDepth=kind==='sampler2DShadow'
   const point=!filtered||name==='zAtlas'||name==='depthNow'||name==='boneTexture'||name==='path'
   const viewDimension=kind==='samplerCube'?'cube':kind==='sampler3D'?'3d':'2d'
   const sampleType=isDepth?'depth':point?'unfilterable-float':'float'
   entries.push({binding,visibility,texture:{viewDimension,sampleType}})
   if(filtered)entries.push({binding:binding+1,visibility,sampler:{type:isDepth?'comparison':point?'non-filtering':'filtering'}})
  }
  const key=JSON.stringify(entries)
  let layout=groups.get(key)
  if(!layout){layout=device.createBindGroupLayout({entries});groups.set(key,layout)}
  return layout
 }
 const nullGroup=device.createBindGroup({layout:texLayout({textures:[]}),entries:[]})
 function prepare(p,index){
  p.index=index
  p.layout=texLayout(p)
  p.module=device.createShaderModule({label:'Stage '+index,code:p.code})
  delete p.code
 }
 for(let i=0;i<data.sources.length;i++)prepare(data.sources[i],i)
 // Optional maps register their own stage descriptions on the first draw.
 // Keep the shared descriptions intact across device recovery.
 const extensions=new WeakMap()
 function register(spec){
  if(!extensions.has(spec)){
   const p={...spec},index=data.sources.length
   prepare(p,index)
   data.sources.push(p)
   extensions.set(spec,index)
   counters.total=data.sources.length
  }
  return extensions.get(spec)
 }
 function pipeline(v,f,attrib,mat,face,negative,target,asyncBuild=false){
  const samples=target.ms,fmt=target.fmt,depth=!!target.depth
  const front=negative!==!!target.rt?'cw':'ccw'
  const key=v.index+'-'+f.index+'-'+attrib.sig+'-'+face+front+fmt+samples+(+depth)+
    '-'+[+mat.transparent,+mat.depthTest,+mat.depthWrite,mat.depthFunc,mat.blending,+mat.premultipliedAlpha,+mat.colorWrite,+mat.alphaToCoverage,+mat.polygonOffset,mat.polygonOffsetFactor,mat.polygonOffsetUnits].join(',')
  let item=pipes.get(key)
  if(item)return item
  const layoutKey=v.index+':'+f.index
  let layout=bindings.get(layoutKey)
  if(!layout){
   layout=device.createPipelineLayout({bindGroupLayouts:[params.layout,v.layout,f.layout]})
   bindings.set(layoutKey,layout)
  }
  const format={format:fmt,blend:blending(mat),writeMask:mat.colorWrite?GPUColorWrite.ALL:0}
  const desc={label:'Pass '+key,layout,
    vertex:{module:v.module,entryPoint:'main',buffers:attrib.layout},
    fragment:{module:f.module,entryPoint:'main',targets:[format]},
    primitive:{topology:'triangle-list',frontFace:front,cullMode:v.point||face===T.DoubleSide?'none':face===T.BackSide?'front':'back'},
    multisample:{count:samples,alphaToCoverageEnabled:!!mat.alphaToCoverage&&samples>1}}
  if(depth)desc.depthStencil={format:'depth32float',depthWriteEnabled:!!(mat.depthTest&&mat.depthWrite),
    depthCompare:mat.depthTest?compare[mat.depthFunc]:'always',
    depthBias:mat.polygonOffset?Math.round(mat.polygonOffsetUnits):0,depthBiasSlopeScale:mat.polygonOffset?mat.polygonOffsetFactor:0}
  if(__TEST__){
   const table=r.presets??={layouts:{},rows:[]}
   table.layouts[attrib.sig]=attrib.layout
   table.rows.push([v.index,f.index,attrib.sig,face,+negative,fmt,samples,+depth,+!!target.rt,
    +mat.transparent,+mat.depthTest,+mat.depthWrite,mat.depthFunc,mat.blending,+mat.premultipliedAlpha,+mat.colorWrite,+mat.alphaToCoverage,+mat.polygonOffset,mat.polygonOffsetFactor,mat.polygonOffsetUnits])
  }
  if(asyncBuild)return device.createRenderPipelineAsync(desc).then(result=>{
   if(!pipes.has(key)){pipes.set(key,result);counters.compiles++}
  }).catch(()=>{counters.retry=(counters.retry||0)+1})
  item=device.createRenderPipeline(desc)
  pipes.set(key,item);counters.links++
  return item
 }
 // Start compiling the device-specific variants while encrypted assets arrive.
 // A late response never overwrites a live pipeline created on first use.
 function precompile(){
  const ids=r.bc?warm.streams.main:warm.streams.alt
  const display=navigator.gpu.getPreferredCanvasFormat()
  for(const i of ids){
   const [vi,fi,attr,face,neg,fmt,ms,depth,rt,transparent,depthTest,depthWrite,depthFunc,blending,premultipliedAlpha,colorWrite,alphaToCoverage,polygonOffset,polygonOffsetFactor,polygonOffsetUnits]=warm.rows[i]
   const attrib={layout:warm.layouts[attr],sig:warm.signatures[attr]}
   const material={transparent,depthTest,depthWrite,depthFunc,blending,premultipliedAlpha,colorWrite,alphaToCoverage,polygonOffset,polygonOffsetFactor,polygonOffsetUnits}
   pipeline(data.sources[vi],data.sources[fi],attrib,material,face,!!neg,{fmt:rt?fmt:display,ms,depth,rt},true)
  }
 }
 if(!(__TEST__&&window.synchronousShaders))precompile()
 const pointSampler=device.createSampler()
 function textureGroup(cache,prog,p,m,o,scene,sun){
  if(!prog.textures.length)return nullGroup
  let changed=!cache.group
  const rows=prog.textures,refs=cache.refs
  for(let i=0;i<rows.length;i++){
   const name=rows[i][1]
   let t
   if(name==='boneTexture')t=o.skeleton.boneTexture
   else if(name==='dfgLUT')t=dfg
   else if(name==='directionalShadowMap')t=sun?.map?.depthTexture
   else t=p.u[name]?.value||m[name]||(name==='envMap'?scene.environment:null)
   if(!t?.isTexture)throw Error('Texture '+name+' missing at stage '+prog.index)
   const old=refs[i]
   if(old?.owner100===t&&(old.version===t.version||old.rendered||t.renderTarget))continue
   const record=images.get(t)
   if(old!==record){changed=true;refs[i]=record}
  }
  if(changed){
   // Cache by ordered resource identity, scoped to the program and device.
   // Weak edges leave released views eligible for collection. Keep all lookups
   // above: bone textures, dynamic targets and resident tiles can still change.
   let node=prog.groups95??=new WeakMap()
   for(let i=0;i<rows.length-1;i++){
    const key=refs[i]
    let sub=node.get(key)
    if(!sub){sub=new WeakMap();node.set(key,sub)}
    node=sub
   }
   const tail=refs[rows.length-1]
   const shared=node.get(tail)
   if(shared){
    cache.group=shared
    if(__TEST__)counters.reuse95=(counters.reuse95||0)+1
    return shared
   }
   const entries=[]
   for(let i=0;i<rows.length;i++){
    const [binding,key,kind,sampled]=rows[i],rec=refs[i]
    entries.push({binding,resource:rec.view})
    if(sampled)entries.push({binding:binding+1,resource:key==='zAtlas'||key==='depthNow'?pointSampler:rec.samp})
   }
   cache.group=device.createBindGroup({layout:prog.layout,label:'Maps '+prog.index,entries})
   node.set(tail,cache.group)
   counters.binds++
  }
  return cache.group
 }
 const latest183=new WeakMap()
 function setup(g,m,o,scene,face,target,negative){
  const stamp=face+(+!!target.rt)*4+target.ms*8+(+negative)*64+(+!!target.depth)*128+(target.fmt==='rgba16float'?256:0)
  const hint=latest183.get(o)
  if(hint&&hint.mat===m&&hint.g===g&&hint.draws[stamp])return hint.draws[stamp]
  const p=plan(m,r)
  let a=p.web
  if(!a)p.web=a=new WeakMap()
  let draws=a.get(o)
  if(!draws||draws.geometry!==g){draws={geometry:g};a.set(o,draws)}
  if(!Array.isArray(o.material))latest183.set(o,{mat:m,g,draws})
  if(draws[stamp])return draws[stamp]
  const key=family(p,m,o,g,scene,!target.rt,face)
  const pair=m.icePass?m.icePass.map(register):(!r.bc&&data.keys[key+'-compat'])||data.keys[key]
  if(!pair){
   counters.missing++
   throw Error('Unsupported pipeline '+key+' '+m.type+' '+o.type+' '+String(m.depthPacking)+' '+JSON.stringify(m.defines))
  }
  const v=data.sources[pair[0]],f=data.sources[pair[1]],streamsForDraw=streams.installed(o,g,v)
  const pipe=pipeline(v,f,streamsForDraw.attrib,m,face,negative,target)
  const store=p.fragments??={}
  const fields=store[f.index]??={}
  return draws[stamp]={p,v,f,fields,pipe,streamsForDraw,vtex:{refs:[]},ftex:{refs:[]}}
 }
 const before183=T.Object3D.prototype.onBeforeRender,after183=T.Object3D.prototype.onAfterRender
 const material183=T.Material.prototype.onBeforeRender
 let epoch183=0
 function issue(pass,state,target,scene,sun,row,face){
  const {m,o,g}=row,entry=setup(g,m,o,scene,face,target,row.negative)
  const {streamsForDraw}=entry
  const batch=o.userData.firstInstance!=null?o.instanceMatrix:null
  // The marsh stream is local to one view and all its draws share a
  // world transform. Reuse the exact same material only within this pass.
  if(!batch||state.batch!==batch||state.mat!==m||state.face!==face||state.pipe!==entry.pipe){
   if(state.pipe!==entry.pipe){pass.setPipeline(entry.pipe);state.pipe=entry.pipe}
   bindMaterial(pass,state,scene,sun,m,o,face,entry)
   state.batch=batch;state.mat=m;state.face=face
  }
  streams.bind(pass,streamsForDraw,state)
  draw(pass,row,o,g,streamsForDraw,entry.v.point)
 }
 function bindMaterial(pass,state,scene,sun,m,o,face,entry){
  const {v,f,p,fields}=entry
  params.bind(pass,v,f,m,o,p,face,fields)
  const custom=o.onBeforeRender!==before183||o.onAfterRender!==after183||m.onBeforeRender!==material183
  if(custom||!state.epoch183)state.epoch183=++epoch183
  let vg,fg
  if(!custom&&!o.isSkinnedMesh&&m.isMeshStandardMaterial&&o.material===m){
   const stamp=state.epoch183
   if(!v.textures.length)vg=nullGroup
   else if(p.epoch183===stamp&&p.vertex183===v)vg=p.group183
   else{
    vg=textureGroup(entry.vtex,v,p,m,o,scene,sun)
    p.group183=vg;p.vertex183=v;p.epoch183=stamp
   }
   if(fields.epoch183===stamp)fg=fields.group183
   else{
    fg=textureGroup(entry.ftex,f,p,m,o,scene,sun)
    fields.group183=fg;fields.epoch183=stamp
   }
  }else{
   vg=textureGroup(entry.vtex,v,p,m,o,scene,sun)
   fg=textureGroup(entry.ftex,f,p,m,o,scene,sun)
  }
  if(state.v!==vg){pass.setBindGroup(1,vg);state.v=vg}
  if(state.f!==fg){pass.setBindGroup(2,fg);state.f=fg}
 }
 function draw(pass,row,o,g,streamsForDraw,point){
  const info=r.info.render
  info.calls++
  if(point){
   pass.draw(6,row.count,0,row.start);info.points+=row.count
   return
  }
  const table=o.userData.blockDraw
  if(table?.active){
   for(let i=0;i<table.size;i++)pass.drawIndexed(table.counts[i],table.replicas[i],table.offsets[i]/table.scalar)
   info.triangles+=table.elements/3
  }else{
   const instances=o.isInstancedMesh?o.count:g.isInstancedBufferGeometry?g.instanceCount:1
   if(streamsForDraw.index)pass.drawIndexed(row.count,instances,row.start,0,o.userData.firstInstance||0)
   else pass.draw(row.count,instances,row.start)
   info.triangles+=row.count*instances/3
  }
 }
 return {issue,stats:counters}
}
