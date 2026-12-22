import * as T from 'three'
import {clusterBounds,drawTable,insideRanges} from './blocks.js'
import {visibility} from './visibility.js'
import levels from './levels.json'
import {all,clamp,v,view} from './loader.js'

// Each placed surface keeps its original transform. Only visible instances enter a draw list.
// Tier 0 is the complete supplied triangle set. Tier 1 is optional. Tier 2 is always resident.
export function stream(s,key){
 const stats={received:0,bytes:0,pending:0,triangles:[0,0,0],visible:[0,0,0],failed:0,changes:0,active:0,covered:0}
 // Per-view potential visibility. The mask includes every direction and a
 // neighbourhood of camera cells. Missing slots and out-of-domain cameras fail open.
 const bank=all.get('o'),field=bank.data.sight
 const masks=bank.get(field.bits),slots=bank.get(field.slot,Uint16Array)
 const watch=stats.watch={tested:0,hidden:0,inside:0,cell:-1}
 let placement=0
 function cameraCell(p){
  const [a,b,c]=field.low,[x,y,z]=field.step,[nx,ny,nz]=field.dims
  const i=Math.floor((-p.z-a)/x+.5),j=Math.floor((p.x-b)/y+.5),k=Math.floor((p.y-c)/z+.5)
  return i<0||j<0||k<0||i>=nx||j>=ny||k>=nz?-1:(i*ny+j)*nz+k
 }
 const blob=URL.createObjectURL(new Blob([__DECODER__],{type:'application/javascript'}))
 const worker=new Worker(blob)
 URL.revokeObjectURL(blob)
 worker.postMessage({key})
 // Budget extra geometry independently from the files on disk. Keep a lower
 // mesh for every placement, including when all optional uploads are evicted.
 const mem=s.memory,MiB=1048576
 const ledger=stats.cache={limit:0,live:0,reserved:0,committed:0,peak:0,staging:0,peakStaging:0,
  released:0,evicted:0,cancelled:0,stalled:0,evictions:[0,0,0],byBand:[0,0,0],visibleBytes:[0,0,0],eligible:[0,0,0],
  picked:[0,0,0],quality:1,frameMs:0,over:0,gl:mem.totals}
 let pool=0,forceLimit=null,reserved=0,stageBytes=0,gpuBytes=0,pass=0,pressure=0,frameTime=0,accum=0,
     avgCount=0,average=0,stable=0,filter=1
 function adjust(dt,warming,seed){
  // Only sustained frame time changes the distant budget. Do not react to
  // a cold shader, a loading frame or a single slow presentation.
  if(!seed&&!warming&&dt>0&&dt<.12&&!document.hidden){
   average+=Math.min(.048,dt);avgCount++;accum+=dt
   if(accum>=.78){
    const sample=1000*average/avgCount
    frameTime=frameTime?.42*frameTime+.58*sample:sample
    ledger.frameMs=Math.round(frameTime*100)/100
    if(frameTime>17.85){stable=0;pressure++}
    else if(frameTime<14.95){pressure=0;stable++}
    else{stable=0;pressure=0}
    if(pressure>=2){filter=Math.max(.47,filter-.135);pressure=0}
    else if(stable>=4){filter=Math.min(1,filter+.085);stable=0}
    ledger.quality=filter
    average=avgCount=accum=0
   }
  }
  const pixels=s.renderer.domElement.width*s.renderer.domElement.height
  const fixed=Math.max(0,mem.totals.total-gpuBytes)+pixels*12
  const ceiling=[390,580,790][s.quality]*MiB
  const allowance=[2160,2790,3530][s.quality]*MiB+Math.min(432*MiB,Math.max(0,pixels-2073600)*72)
  const normal=Math.min(ceiling,Math.max(196*MiB,allowance-fixed))
  const target=forceLimit??Math.floor(normal/(8*MiB))*8*MiB
  if(!pool||forceLimit!==null||target<pool||target>=pool+24*MiB)pool=target
  ledger.limit=pool
 }
 const map=new Map(),sets=[],visible=[],requests=[],inbox=[],wait=new Map()
 let serial=0,clock=0,frame=0,lastPose=v(1e7),lastQ=new T.Quaternion(),update=true,lastLens=0
 const frustum=new T.Frustum(),projection=new T.Matrix4(),expanded=new T.Matrix4(),model=new T.Matrix4(),eye=v()
 const source=new T.Matrix4(),box=new T.Box3(),copies=new Map()
 const lowerWalk=new T.Box3(v(-5620,-5620,410),v(5620,2000,23000))
 const lowerParts=new Set([417,429,433,434,436,441,442,443,445,446,447,448,473,474,475,476,477,478,481,545,546,553,556,557])
 const bvh=visibility()
 const static68=staticRay68(bvh)
 const tempMesh=new T.Mesh(),cast=new T.Raycaster(),hits=[],sight=[]
 function group(base){
  let {part,base:offset,stride}=base.userData,entry=levels[part],g=base.geometry
  const set={base,entry,part,fold:s.summits.byPart.has(part),tiers:[null,null,base],list:[],batch:[[],[],[]],count:base.count}
  const mat=base.material
  const identity=mat.id+'|'+part
  let copy=copies.get(identity)
  if(!copy){
   copy=mat.clone()
   copy.defines={...mat.defines}
   copy.onBeforeCompile=mat.userData.hook||T.Material.prototype.onBeforeCompile
   s.illumination.surface(copy,'fine',0,entry?.[0])
   copies.set(identity,copy)
  }
  set.mat=copy
  if(!g.boundingBox)g.computeBoundingBox()
  let bound=g.boundingBox
  if(entry){
   let [lo,span]=entry[0];bound=new T.Box3(v(...lo),v(...lo).add(v(...span)))
   for(let tier=0;tier<2;tier++){
    const file=entry[1+tier]
    if(!file)continue
    if(!map.has(file[0]))map.set(file[0],{file,tier,meta:entry[0],part,targets:[],loaded:false,pending:false,attempts:0,priority:1e9,retryAt:0})
    map.get(file[0]).targets.push(set)
   }
  }
  for(let i=0;i<set.count;i++){
   base.getMatrixAt(i,source);model.multiplyMatrices(base.matrixWorld,source)
   box.copy(bound).applyMatrix4(model)
   let sphere=box.getBoundingSphere(new T.Sphere())
   let row={mask:slots[placement++],set,slot:i,stretch:source.getMaxScaleOnAxis(),matrix:source.clone(),matrixWorld:model.clone(),sample:offset+stride*i,box:box.clone(),sphere,r:sphere.radius,category:entry?.[3]||0,d:1e6,area:0,prev:2,active:2,gpu:base.geometry.index.count/3}
   if(set.fold){
    const e=model.elements
    const part0=part>=274?274:part>=261?261:part>=215?215:part>=206?206:203
    row.card=s.summits.cards.find(c=>c.part===part0&&Math.abs(e[12]-c.origin[1])<.5&&Math.abs(e[13]-c.origin[2])<.5&&Math.abs(e[14]+c.origin[0])<.5)
    if(row.card)row.card.bound++
    else if(__TEST__)console.warn('unpaired range',part,e.slice(12,15))
   }
   row.lower=lowerWalk.intersectsBox(box)
   if(row.mask!==65535)watch.tested++
   if(row.r>76&&row.r<15000&&(row.lower||box.distanceToPoint(v(0,200,0))<12000)&&row.category!==4&&mat.alphaTest<.001){sight.push(row);bvh.setup(row)}
   static68.add(row)
   set.list.push(row)
  }
  base.frustumCulled=false
  base.instanceMatrix.setUsage(T.DynamicDrawUsage)
  base.geometry.attributes.sampleIndex.setUsage(T.DynamicDrawUsage)
  sets.push(set)
 }
 for(const o of s.staticGroups)group(o)
 if(s.summits.cards.some(c=>!c.bound))throw Error('山脊与场景索引不一致')
 if(placement!==slots.length||masks.length!==field.dims.reduce((p,n)=>p*n,field.stride))throw Error('视域索引不完整')
 // One placement per batch does not need an instanced transform. Share
 // geometry even for mirrored copies, with one light buffer per placement.
 const placed=new Map()
 for(const set of sets){
  if(!set.entry||set.count!==1||__TEST__&&window.noUnique)continue
  const list=set.entry.slice(1,3).filter(Boolean).map(x=>map.get(x[0]))
  if(!list.length||list.some(q=>q.targets.some(x=>x.count!==1)||(__TEST__&&window.noCopies&&q.targets.length!==1)))continue
  set.unique=true
  for(const job of list)job.unique=true
  const ref=set.base.material
  const identity=ref.id+'|'+set.part
  let copy=placed.get(identity)
  if(!copy){
   copy=ref.clone();copy.defines={...ref.defines}
   copy.onBeforeCompile=ref.userData.hook||T.Material.prototype.onBeforeCompile
   s.illumination.surface(copy,'placed',0,set.entry[0])
   placed.set(identity,copy)
  }
  set.mat=copy
 }
 for(const set of sets){
  const {base,part,entry}=set
  const replaced=s.illumination.relief(base.material,part)
  if(!replaced)continue
  if(entry?.[2])set.middle=s.illumination.relief(base.material,part,set.unique?'placed':'fine',entry[0])
  base.material=replaced
 }
 function prime(){
  // One tiny surface per material warms the fine-mesh shaders without loading all the far geometry.
  const shell=new T.Group(),g=new T.BufferGeometry()
  g.setAttribute('uv',new T.Uint16BufferAttribute([0,0,0,1,1,1],2))
  g.setAttribute('referencePoint',new T.Float32BufferAttribute([0,0,0],1))
  g.setAttribute('sampleIndex',new T.InstancedBufferAttribute(new Float32Array(1),1))
  g.setAttribute('localLight',new T.Uint8BufferAttribute(new Uint8Array(12),4,true))
  g.setAttribute('surfaceKey',new T.Uint16BufferAttribute([0,0,1,0,0,1,1,0,2,1,0,0],4))
  g.setAttribute('normal',g.attributes.surfaceKey)
  g.setIndex([0,1,2])
  const seen=new Set()
  for(const set of sets){
   for(const mat of [set.mat,set.middle]){
    if(!set.entry||!mat||seen.has(mat))continue
    seen.add(mat)
    const o=set.unique?new T.Mesh(g,mat):new T.InstancedMesh(g,mat,1)
    o.frustumCulled=false;o.receiveShadow=true
    shell.add(o)
   }
  }
  s.world.add(shell)
  return ()=>{s.world.remove(shell);for(const o of shell.children)o.dispose?.();g.dispose()}
 }
 function collision(from,to,engaged=false){
  // Camera and focus are in simulation space. Keep the nearest visible obstruction in front of the lens.
  let a=view(from),b=view(to),len=b.distanceTo(a)
  if(len<75)return len
  const dir=b.clone().sub(a).normalize()
  cast.set(a,dir);cast.near=38;cast.far=len+18
  let closest=len
  for(let q of sight){
   if(!cast.ray.intersectsBox(q.box)||q.box.distanceToPoint(a)>closest+18)continue
   closest=bvh.closest(q,cast.ray,a,dir,closest,cast.near,cast.far,18)
  }
  // Check the area around the lens too. A thin rail or statue can clip a corner even on a clear focus ray.
  const side=dir.clone().cross(v(0,1,0)).normalize(),up=side.clone().cross(dir)
  const start=v(),axis=v(),lens=a.clone().addScaledVector(dir,closest)
  for(const q of sight){
   if(q.box.distanceToPoint(lens)>146)continue
   for(const [x,y] of [[-92,0],[92,0],[0,-69],[0,69],[-72,-49],[72,-49],[-72,49],[72,49]]){
    start.copy(lens).addScaledVector(dir,-206)
    axis.copy(dir).multiplyScalar(236).addScaledVector(side,x).addScaledVector(up,y).normalize()
    cast.set(start,axis);cast.near=1;cast.far=260
    if(!cast.ray.intersectsBox(q.box))continue
    closest=bvh.closest(q,cast.ray,a,dir,closest,1,260,39)
   }
  }
  // During lock-on, sweep the visible width between both silhouettes, including
  // screen-space corners behind the head. This protects against thin ornaments
  // in front of a character without pulling in for geometry beside the duel.
  if(engaged&&closest>685){
   const reach=Math.min(425,closest*.51)
   lens.copy(a).addScaledVector(dir,closest)
   for(const q of sight){
    if(q.box.distanceToPoint(lens)>reach*1.2)continue
    for(let x=-2;x<=2;x++)for(let y=-1;y<=1;y++){
     if(!x&&!y)continue
     start.copy(lens).addScaledVector(dir,-reach).addScaledVector(side,x*.205*reach).addScaledVector(up,y*.25*reach)
     axis.copy(lens).sub(start);const length=axis.length()
     cast.set(start,axis.normalize())
     if(!cast.ray.intersectsBox(q.box))continue
     closest=bvh.closest(q,cast.ray,a,dir,closest,1,length+7,62)
    }
   }
  }
  return closest
 }
 const gpu=s.renderer.native?s.renderer.streams:null
 const gl=gpu?null:s.renderer.getContext(),uploadVAO=gl?.createVertexArray()
 const ranges={supported:!!gl?.getExtension('WEBGL_multi_draw')?.multiDrawElementsInstancedWEBGL,enabled:true}
 // Range submission also applies to the low-memory resident shells. Their
 // vertex positions are unpacked float3 and keep the original material boundaries.
 const groupedBounds=new Map()
 for(const {base,part} of sets){
  const geo=base.geometry,ix=geo.index.array
  if(ix.length<512*3*14)continue
  if(!groupedBounds.has(part))groupedBounds.set(part,clusterBounds(geo.attributes.position.array,ix,null,null,512*3))
  const table=drawTable(groupedBounds.get(part),ix,512*3)
  if(table){table.multi=ranges.supported;base.userData.blockDraw=table}
 }
 let uploading=null
 function beginTransfer(job,p){
  const slots=[
   ['surfaceKey',p.key4,4,5123],['uv',p.uv,2,5123],job.unique?['localLight',p.ref,4,5121]:['referencePoint',p.ref,1,5126],
   ['index',p.ix,1,p.ix.BYTES_PER_ELEMENT===4?5125:5123]]
  p.clones.forEach((data,i)=>slots.push(['localLight'+i,data,4,5121]))
  const g=new T.BufferGeometry()
  const helper=__TEST__&&p.pos?new T.BufferGeometry():null
  if(helper)helper.setAttribute('position',new T.BufferAttribute(p.pos,3))
  return {job,p,slots,g,helper,clones:[],index:0,offset:0,buffer:null}
 }
 function advanceTransfer(warming){
  if(!uploading&&inbox.length)uploading=beginTransfer(...inbox.shift())
  if(!uploading)return
  const current=uploading,{job,p,slots,g,helper}=current
  const start=performance.now()
  let allowance=warming?12*1024*1024:1872*1024
  while(allowance>0&&current.index<slots.length){
   const [name,data,itemSize,type]=slots[current.index],index=name==='index'
   if(!current.buffer){
    let b
    if(gpu)b=gpu.allocate(data.byteLength,index)
    else{
     b=gl.createBuffer()
     const target=index?gl.ELEMENT_ARRAY_BUFFER:gl.ARRAY_BUFFER
     const previous=index?s.memory.vao:null
     if(index)gl.bindVertexArray(uploadVAO)
     gl.bindBuffer(target,b);gl.bufferData(target,data.byteLength,gl.STATIC_DRAW)
     gl.bindBuffer(target,null)
     if(index)gl.bindVertexArray(previous)
    }
    current.buffer=b;job.buffers.push(b);job.uploaded+=data.byteLength;gpuBytes+=data.byteLength
    const attr=new T.GLBufferAttribute(b,type,itemSize,data.BYTES_PER_ELEMENT,data.length/itemSize,name==='normal'||name.startsWith('localLight'))
    const extra=name.startsWith('localLight')&&name.length>10
    if(extra)current.clones.push(attr)
    else if(index)g.setIndex(attr)
    else g.setAttribute(name,attr)
    if(helper&&!extra){
     const cpu=new T.BufferAttribute(data,itemSize,name==='normal'||name.startsWith('localLight'))
     if(index)helper.setIndex(cpu);else helper.setAttribute(name,cpu)
    }
   }
   const width=data.BYTES_PER_ELEMENT
   const n=Math.min(Math.floor(allowance/width),data.length-current.offset)
   if(!n)break
   if(gpu)gpu.transfer(current.buffer,current.offset*width,data,current.offset,n)
   else{
    gl.bindBuffer(gl.COPY_WRITE_BUFFER,current.buffer)
    gl.bufferSubData(gl.COPY_WRITE_BUFFER,current.offset*width,data,current.offset,n)
   }
   current.offset+=n;allowance-=n*width
   if(current.offset===data.length){current.buffer=null;current.index++;current.offset=0}
   if(!warming&&performance.now()-start>1.25)break
  }
  if(!gpu)gl.bindBuffer(gl.COPY_WRITE_BUFFER,null)
  if(current.index!==slots.length)return
  uploading=null
  releaseTicket(job);update=true
  const [lo,span]=job.meta
  g.boundingBox=new T.Box3(v(...lo),v(...lo).add(v(...span)))
  g.boundingSphere=g.boundingBox.getBoundingSphere(new T.Sphere())
  // The shader reads the normal from word four. Three selects a flat fragment
  // variant if there is no normal attribute, so alias the same GPU storage.
  g.setAttribute('normal',g.attributes.surfaceKey)
  for(let [i,set] of job.targets.entries()){
   const geo=new T.BufferGeometry()
   geo.attributes={...g.attributes};geo.index=g.index;geo.boundingBox=g.boundingBox;geo.boundingSphere=g.boundingSphere
   if(job.unique&&i)geo.attributes.localLight=current.clones[i-1]
   if(!job.unique)geo.setAttribute('sampleIndex',new T.InstancedBufferAttribute(new Float32Array(set.count),1).setUsage(T.DynamicDrawUsage))
   const mat=job.tier===1&&set.middle?set.middle:set.mat
   const o=job.unique?new T.Mesh(geo,mat):new T.InstancedMesh(geo,mat,set.count)
   if(helper)o.userData.pick=helper
   o.userData.blockDraw=drawTable(p.boxes,p.ix)
   if(o.userData.blockDraw)o.userData.blockDraw.multi=ranges.supported
   o.boundingSphere=set.base.boundingSphere
   o.matrix.copy(set.base.matrix);o.matrixAutoUpdate=false;o.matrixWorldNeedsUpdate=true
   if(job.unique)o.matrix.multiply(set.list[0].matrix)
   else o.instanceMatrix.setUsage(T.DynamicDrawUsage)
   o.receiveShadow=true;o.castShadow=false;o.frustumCulled=false;o.visible=false
   s.world.add(o);set.tiers[job.tier]=o
  }
  job.loaded=true;job.used=clock;stats.received++;stats.bytes+=job.file[1]
  if(job.attributes!==job.uploaded)throw Error('网格上传大小不匹配')
  stats.active+=job.cost
  // WebGL copies uploads synchronously. Drop the CPU transfer immediately;
  // cluster bounds and index counts are separately owned by the draw table.
  if(!helper)for(const [,data] of slots)data.buffer.transfer?.(0)
 }
 function request(job){
  const ticket=++serial,asset=job.file,id=asset[0]
  wait.set(ticket,job)
  job.pending=true;job.attempts++;job.uploaded=0
  reserved+=job.cost;stageBytes+=job.scratch
  const reads=job.unique?job.targets.map(set=>{
   const {base,stride}=set.base.userData
   return s.illumination.slice(base,stride)
  }):[]
  function supportFor(base){
   const p=base.geometry.attributes.position.array,a=base.userData.anchors
   if(!a)return p.slice()
   const q=new Float32Array(a.length*3)
   for(let j=0;j<a.length;j++){
    const i=a[j]*3
    q[j*3]=p[i];q[j*3+1]=p[i+1];q[j*3+2]=p[i+2]
   }
   return q
  }
  const support=asset[5]===12?supportFor(job.targets[0].base):null
  worker.postMessage({ticket,asset,reads,support,pick:__TEST__&&window.traceSurfaces,meta:job.meta,source:new URL('data/'+id+'.bin?v='+asset[2],document.baseURI).href,inline:window.__archive?.[id]},[...reads.map(row=>row.buffer),...(support?[support.buffer]:[])])
 }
 worker.onmessage=({data:p})=>{
  const job=wait.get(p.ticket);wait.delete(p.ticket)
  if(!job)return
  if(p.error){releaseTicket(job);update=true;job.retryAt=clock+job.attempts*4
   if(job.attempts>=3){stats.failed++;console.warn('Detail unavailable',job.file[0],p.error)}
  }else if(job.protected!==pass&&stats.active+reserved>pool){discard(job);update=true}
  else{inbox.push([job,p]);inbox.sort((a,b)=>a[0].rank-b[0].rank)}
  meters()
 }
 function want(q,tier,priority){
  const asset=q.set.entry[1+tier]
  if(!asset)return
  const job=map.get(asset[0])
  priority+=10000*(q.contour&&q.band===2?1:q.band)
  if(q.contour)priority=Math.min(priority,10000+priority*.000001)
  if(job.priority===1e9)requests.push(job)
  job.priority=Math.min(job.priority,priority)
 }
 function flush(set,tier){
  let o=set.tiers[tier];if(!o)return
  const rows=set.batch[tier],n=rows.length
  o.visible=n>0;if(!n)return
  // Submit opaque geometry front-to-back in broad shells. Keep material batching
  // inside each shell so a large stone screen rejects the hidden courtyard early.
  let nearest=Infinity
  for(const row of rows){
   nearest=Math.min(nearest,row.box.distanceToPoint(eye))
   if(nearest<400)break
  }
  const bucket=nearest<600?0:nearest<2200?1:nearest<4500?2:nearest<10000?3:nearest<31000?4:5
  o.renderOrder=__TEST__&&window.review?.legacyOrder?0:(o.material.alphaTest>0?15:1)+bucket*2
  if(o.isInstancedMesh){
  const array=o.geometry.attributes.sampleIndex
  let dirty=o.count!==n||!o.userData.filled
  for(let i=0;i<n;i++){
   const r=rows[i]
   if(!o.userData.filled||array.array[i]!==r.sample){
    o.setMatrixAt(i,r.matrix);array.array[i]=r.sample;dirty=true
   }
  }
  o.userData.filled=true;o.count=n
  if(dirty){o.instanceMatrix.needsUpdate=true;array.needsUpdate=true}
  }
  let triangles=n*o.geometry.index.count/3
  const table=o.userData.blockDraw
  if(table){
   table.active=false
   if(ranges.enabled){
    const skipped=insideRanges(table,frustum,rows)
    if(skipped){stats.rangeCount+=table.size;stats.skipped+=skipped;triangles-=skipped}
   }
  }
  stats.visible[tier]+=n;stats.triangles[tier]+=triangles
  if(tier<2)map.get(set.entry[tier+1][0]).used=clock
 }
 function bytes(job){
  const n=job.file[3],tris=job.file[4],copies=job.unique?job.targets.length-1:0
  job.attributes=n*(16+4*copies)+tris*3*(n<=65535?2:4)
  job.cost=job.attributes+(job.unique?0:job.targets.reduce((sum,g)=>sum+68*g.count,0))
  // Includes packed vertex input, two extra copies of the transfer and worker scratch.
  job.scratch=job.attributes+16*n+job.file[1]*3+1048576+(job.file[5]===12?n*16+job.targets[0].base.geometry.attributes.position.count*120:0)
  job.band=2;job.protected=0;job.used=-99;job.seen=0;job.retryAt=0;job.buffers=[]
 }
 for(const job of map.values())bytes(job)
 function meters(){
  ledger.live=stats.active;ledger.reserved=reserved;ledger.staging=stageBytes
  ledger.committed=stats.active+reserved;ledger.peak=Math.max(ledger.peak,ledger.committed)
  ledger.peakStaging=Math.max(ledger.peakStaging,stageBytes)
  ledger.over=Math.max(0,ledger.committed-pool)
 }
 function releaseTicket(job){
  job.pending=false
  reserved-=job.cost;stageBytes-=job.scratch
 }
 function dispose(job){
  job.loaded=false;job.attempts=0;stats.active-=job.cost;gpuBytes-=job.attributes
  ledger.evicted++;ledger.released+=job.cost;ledger.evictions[job.band]++
  for(const set of job.targets){
   const o=set.tiers[job.tier]
   if(!o)continue
   gpu?.forget(o);s.world.remove(o);o.dispose?.();o.geometry.dispose()
   set.tiers[job.tier]=null
  }
  // Some buffers were uploaded, then culled before Three ever saw them.
  // Shared buffers are only deleted once, after all placements are detached.
  for(const b of job.buffers)if(mem.has(b))gpu?mem.release(b):gl.deleteBuffer(b)
  job.buffers.length=0
  job.retryAt=clock+.52
 }
 function discard(job){
  for(const b of job.buffers)if(mem.has(b))gpu?mem.release(b):gl.deleteBuffer(b)
  job.buffers.length=0;gpuBytes-=job.uploaded;job.uploaded=0
  releaseTicket(job);job.attempts=0;job.retryAt=clock+.28;ledger.cancelled++
 }
 function admit(seed){
  // Most important requests first. History gives a small hysteresis window
  // inside a band. Prefetch costs are reserved before a worker can allocate.
  ++pass
  for(const r of requests){
   r.band=r.priority>=20000?2:r.priority>=10000?1:0
   r.rank=r.priority-(r.loaded?.75:r.pending?.37:0)
  }
  requests.sort((a,b)=>a.rank-b.rank)
  let picked=0
  const eligible=ledger.eligible,accepted=ledger.picked
  eligible.fill(0);accepted.fill(0)
  for(const r of requests){
   eligible[r.band]+=r.cost
   if(picked+r.cost>pool||(!r.loaded&&!r.pending&&(r.retryAt>clock||r.attempts>=3)))continue
   picked+=r.cost;accepted[r.band]+=r.cost
   r.protected=pass
  }
  // Unneeded jobs can finish while there is room, eliminating churn on a turn.
  // A lower budget or a near miss reclaims the farthest cold entries first.
  let debt=picked-pool
  for(const r of map.values())if((r.pending||r.loaded)&&r.protected!==pass)debt+=r.cost
  if(debt>0){
   const cold=[]
   for(const r of map.values())if(r.loaded&&r.protected!==pass)cold.push(r)
   cold.sort((a,b)=>b.band-a.band||a.used-b.used||b.cost-a.cost)
   for(const r of cold){
    if(debt<=0)break
    dispose(r);debt-=r.cost
   }
   for(let i=inbox.length-1;i>=0&&debt>0;i--){
    const r=inbox[i][0]
    if(r.protected!==pass){discard(r);inbox.splice(i,1);debt-=r.cost}
   }
   if(debt>0&&uploading&&uploading.job.protected!==pass){
    discard(uploading.job);uploading=null
   }
  }
  if(!seed)for(const job of requests){
   if(wait.size>=3||inbox.length>=2||ledger.over>0&&stats.active+reserved>pool)break
   if(job.protected!==pass||job.loaded||job.pending)continue
   if(stats.active+reserved+job.cost>pool){ledger.stalled++;continue}
   if(stageBytes&&stageBytes+job.scratch>[116,164,224][s.quality]*MiB){ledger.stalled++;break}
   request(job)
  }
  meters()
 }
 function summarize(){
  ledger.byBand.fill(0);ledger.visibleBytes.fill(0)
  for(let r of map.values())if(r.loaded){
   ledger.byBand[r.band]+=r.cost
   if(r.used===clock)ledger.visibleBytes[r.band]+=r.cost
  }
 }
 function refresh(c,dt,seed=false,warming=false){
  clock+=dt;frame++;adjust(dt,warming,seed)
  advanceTransfer(warming)
  stats.pending=wait.size+inbox.length+(uploading?1:0)
  const cam=s.camera
  eye.copy(cam.position)
  if(!seed&&!update&&Math.abs(cam.fov-lastLens)<.11&&lastPose.distanceToSquared(eye)<36&&Math.abs(cam.quaternion.dot(lastQ))>.999996&&frame%9!==0)return
  update=false;lastLens=cam.fov;lastPose.copy(eye);lastQ.copy(cam.quaternion)
  // Keep a guard band wider than the maximum skipped lens motion.
  expanded.copy(cam.projectionMatrix)
  expanded.elements[0]*=.992;expanded.elements[5]*=.987
  projection.multiplyMatrices(expanded,cam.matrixWorldInverse)
  frustum.setFromProjectionMatrix(projection)
  for(const plane of frustum.planes)plane.constant+=6
  const factor=s.renderer.domElement.height*.5*cam.projectionMatrix.elements[5]
  const player=view(c.p.p);player.y+=136
  const quality=s.quality,scale=[.51,.78,1][quality]
  for(let r of requests)r.priority=1e9
  requests.length=0;visible.length=0
  watch.hidden=watch.inside=0;watch.cell=cameraCell(eye)
  const m0=watch.cell*field.stride
  watch.terrain=0
  for(let j=0;j<field.ranges;j++){
   const i=field.first+j,r=s.highlands[j]
   const hidden=m0>=0&&!(masks[m0+(i>>3)]&(1<<(i&7)))
   if(__TEST__)r.userData.excluded=hidden
   if(hidden)watch.terrain++
   r.visible=!hidden||(__TEST__&&!!window.review?.viewAll)
  }
  for(const c of s.summits.cards)c.mesh.visible=false
  for(let set of sets){
   set.batch[0].length=set.batch[1].length=set.batch[2].length=0
   for(let q of set.list){
    const index=q.mask
    const excluded=m0>=0&&index!==65535&&!(masks[m0+(index>>3)]&(1<<(index&7)))
    if(__TEST__)q.excluded=excluded
    if(excluded){
     watch.hidden++
     if(!(__TEST__&&window.review?.viewAll)){
      if(__TEST__&&frustum.intersectsBox(q.box))watch.inside++
      continue
     }
    }
    if(q.card&&!(__TEST__&&window.review?.meshRange)){q.card.mesh.visible=true;continue}
    if(!frustum.intersectsBox(q.box))continue
    const centerDist=eye.distanceTo(q.sphere.center)
    const pixels=q.r*factor/Math.max(40,centerDist)
    if(pixels<.52||centerDist-q.r>418000)continue
    if(!set.entry||(!set.entry[1]&&!set.entry[2])){set.batch[2].push(q);continue}
    const availableTop80=set.entry[1]?.[4]??set.entry[6]
    const d=q.box.distanceToPoint(eye),cat=q.category
    const main=Math.min(d,q.box.distanceToPoint(player)*.92+120)
    const bias=cat===3?1.34:cat===2?1.05:cat===0?.83:1
    const measure=(pixels+Math.max(0,720-main)*.21)*bias*scale
    const beyond=cat===4||q.r>16000
    const weight=beyond?Math.max(4500,main):main/bias
    const remain=scale*(q.active===0?1.17:1)
    let tier=2
    if(!beyond&&((weight<1160*remain&&measure>58)||(weight<1700*remain&&measure>355)||main<430*remain))tier=0
    else if((measure>28&&weight<4850*scale)||(measure>74&&weight<10400*scale)||measure>288||main<1350*scale)tier=set.entry[2]?1:(!beyond&&weight<4640*scale&&measure>19&&availableTop80<95000?0:2)
    if(beyond&&set.entry[2]&&pixels>87)tier=1
    if(beyond&&set.part>=203&&set.part<=205&&pixels>133&&centerDist-q.r<95000)tier=1
    if(set.entry[2]&&(set.part>=206&&set.part<=208||set.part===274)&&pixels>23/scale)tier=1

    const score=(weight+156)/(measure+100)+(!beyond&&q.r>1400?1:0)+(beyond?12:0)
    const mountain=beyond&&pixels>23&&tier===1
    q.ridge=mountain
    q.steep=mountain&&centerDist<131000&&((set.part>=203&&set.part<=205)||set.part===225)
    if(set.part>=236&&set.part<=253&&pixels>5&&availableTop80<51000){
     // Keep the complete near mesh. Only use the intermediate surface if
     // meshopt's error, projected at the closest bound, falls below a third pixel.
     const error=set.entry[4]*q.stretch*factor/Math.max(d,1)
     const use=d>4200&&set.entry[2]&&error<(q.active===1?.33:.286)
     tier=use&&!(__TEST__&&window.review?.allTrees)?1:0
    }
    // Distances in cm. Treat projected landmarks and player-adjacent surfaces
    // as higher priority, regardless of the location of their mesh pivot.
    const close=!beyond&&(main<1390||main<2000&&pixels>340)
    q.band=close?0:!beyond&&main<9200?1:2
    if(!close&&set.entry[2]&&tier===0&&main>2580&&set.entry[4]>0){
     const error=set.entry[4]*q.stretch*factor/Math.max(d,1)
     if(error<(q.active===1?.48:.33))tier=1
    }
    // Preserve thin stacked masonry and the skyline even when the main courtyard
    // has already spent its triangle allowance. A shaded hole has no depth.
    const edge=set.part<=5||(set.part>=12&&set.part<=16)||set.part===202||
      (set.part>=164&&set.part<184)||(set.part>=226&&set.part<=229)||set.part===194
    const [hasStep,limit,iou,benefit]=set.entry[5]
    const projected=limit*(q.active===2?1:.77)
    const needsEdge=!!set.entry[2]&&pixels>=projected&&(iou<.962||benefit>.23)
    if(!hasStep&&tier!==0){
     // A few detailed eaves project better at the resident tier than the intermediate.
     // Skip that tier entirely and reserve dense transfers for larger silhouettes.
     const visibleEdge=pixels>Math.max(142,projected*1.8)
     tier=!beyond&&main<6200*remain&&visibleEdge&&main<Math.max(2300,scale*1440000/availableTop80*1140)?0:2
    }
    // A resident silhouette error well under a pixel does not need a streamed
    // draw. Retain full density close by and preserve the thin skyline.
    const edgeLimit=projected*(iou>=.993?1.45:iou>=.97?1.09:.95)
    // On far walls use the measured coverage bound with a hysteresis band.
    // Only these two closed surfaces pass the silhouette and interior checks.
    const distantPair=main>9200&&(set.part===2||set.part===6)&&iou>.995&&benefit<.09
    const extent=distantPair?Math.min(225,.98/(1-iou))*(q.active===2?1:.84):0
    const stable=!close&&main>2740&&iou>.966&&pixels<Math.max(edgeLimit,extent)
    const strong=!stable&&!!hasStep&&(edge&&pixels>=(q.active<2?7:9)||cat===4&&pixels>=(q.active<2?23:29)||needsEdge&&pixels>59)
    if(stable&&tier===1&&!q.steep&&!(set.part>=236&&set.part<=253))tier=2
    q.contour=!!strong
    if(strong){
     if(tier===2)tier=set.entry[2]?1:0
     if(cat===4&&set.entry[2])tier=1
     if(tier===1)q.ridge=true
    }
    if(!strong&&filter<.96&&q.band===2&&!q.steep&&pixels<22/filter&&q.r<12000)tier=2
    // Keep openwork and threshold silhouettes. Render the large roof in
    // its inspected intermediate tier until its projected error is visible.
    if(q.lower&&lowerParts.has(set.part)){
     const detail=(pixels>Math.max(17,projected*.62)&&main<8300*remain)||main<1320*remain
     if(detail){
      const coarse=set.entry[2]&&main>1260&&set.entry[4]*q.stretch*factor/Math.max(d,1)<(q.active===0?.68:.83)
      tier=coarse?1:0
     }
    }
    if(tier===0&&!set.entry[1])tier=1
    if(tier===2){if(q.active!==2)stats.changes++;q.active=2;set.batch[2].push(q);continue}
    if(tier<2){
     if(set.entry[2]&&availableTop80>320000&&!set.tiers[0])want(q,1,.12+score*.74)
     want(q,tier,score+set.entry[1+tier][1]/(tier===0?1800000:3400000))
    }
    q.d=d;q.area=measure;q.want=tier;q.order=score
    visible.push(q)
   }
  }
  admit(seed)
  stats.pending=wait.size+inbox.length+(uploading?1:0)
  visible.sort((a,b)=>a.band-b.band||a.order-b.order)
  let budget=[2900000,5950000,8200000][quality]
  let wanted=0,covered=0,ridgeBudget=filter*[150000,560000,1340000][quality]
  for(let q of visible){
   const set=q.set
   let level=q.want
   if(level===1&&!set.tiers[1]&&set.tiers[0]&&set.part>=236&&set.part<=253)level=0
   if(level<2)wanted++
   for(;level<2;level++){
    if(!set.tiers[level])continue
    const cost=set.entry[1+((set.entry[1]&&set.part>=236&&set.part<=253)?0:level)][4]
    if(q.contour&&(level===1||!set.entry[2]))break
    if(level===1&&(q.steep||set.part===278&&q.d<5000))break
    if(level===1&&q.ridge&&cost<=ridgeBudget){ridgeBudget-=cost;break}
    if(cost>budget*(q.band===0?1:filter)&&q.d>665&&!(q.set.part>=236&&q.set.part<=253&&q.band<2))continue
    budget-=cost;break
   }
   if(q.want<2&&level===q.want)covered++
   if(q.active!==level)stats.changes++
   q.active=level;set.batch[level].push(q)
  }
  stats.covered=wanted?covered/wanted:1;stats.skipped=stats.rangeCount=0;stats.triangles.fill(0);stats.visible.fill(0)
  for(let set of sets)for(let tier=0;tier<3;tier++)flush(set,tier)
  summarize()
 }
 function inspect(x,y){
  cast.setFromCamera({x:x/720-1,y:1-y/405},s.camera);cast.near=1;cast.far=380000
  const res=[]
  for(let set of sets)for(let tier=0;tier<3;tier++){
   const o=set.tiers[tier];if(!o?.visible)continue
   for(let q of set.batch[tier]){
    if(!cast.ray.intersectsBox(q.box))continue
    tempMesh.geometry=o.userData.pick||o.geometry;tempMesh.material=o.material
    tempMesh.matrixWorld.copy(q.matrixWorld);hits.length=0
    tempMesh.raycast(cast,hits)
    if(hits.length)res.push([Math.round(Math.min(...hits.map(h=>h.distance))),q.set.part,q.set.base.userData.mat,tier,q.slot])
   }
  }
  return res.sort((a,b)=>a[0]-b[0]).slice(0,4)
 }
 function probeVisibility(hide){
  const gl=s.renderer,save=gl.getRenderTarget()
  const w=gl.domElement.width,h=gl.domElement.height
  const rt=new T.WebGLRenderTarget(w,h,{type:T.UnsignedByteType})
  const ref=new Uint8Array(w*h*4),test=new Uint8Array(w*h*4)
  const candidates=[]
  let removed=0
  function capture(dst){
   gl.setRenderTarget(rt);gl.clear()
   gl.render(s.scene,s.camera)
   const t=gl.info.render.triangles
   gl.readRenderTargetPixels(rt,0,0,w,h,dst)
   gl.setRenderTarget(save)
   return t
  }
  const full=capture(ref)
  const slots=[]
  for(const set of sets)for(let i=0;i<3;i++){
   const rows=set.batch[i],masked=rows.filter(q=>q.excluded&&(!hide||hide.includes(q.mask)))
   if(!masked.length)continue
   candidates.push(...masked.map(q=>[q.mask,q.set.part,q.slot,i]))
   slots.push([set,i,rows]);removed+=masked.length
   set.batch[i]=rows.filter(q=>!masked.includes(q))
   flush(set,i)
  }
  const terrain=[]
  for(let j=0;j<field.ranges;j++){
   const obj=s.highlands[j],i=field.first+j
   if(obj.visible&&obj.userData.excluded&&(!hide||hide.includes(i))){
    terrain.push(obj);obj.visible=false;removed++;candidates.push([i,-1,j,2])
   }
  }
  const slim=capture(test)
  for(const obj of terrain)obj.visible=true
  for(let [set,i,rows]of slots){set.batch[i]=rows;flush(set,i)}
  rt.dispose();update=true
  let changed=0,peak=0,total=0,x0=w,y0=h,x1=0,y1=0
  for(let j=0;j<ref.length;j+=4){
   const e=Math.max(Math.abs(test[j]-ref[j]),Math.abs(test[j+1]-ref[j+1]),Math.abs(test[j+2]-ref[j+2]))
   if(e===0)continue
   changed++;peak=Math.max(peak,e);total+=e
   const x=(j>>2)%w,y=h-1-Math.floor((j>>2)/w)
   x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
  }
  return {w,h,removed,full,slim,changed,total,peak,rect:[x0,y0,x1,y1],candidates}
 }
 return {refresh,stats,sets,ranges,prime,collision,beam68:static68.trace,probe:__TEST__?probeVisibility:null,
  limit:__TEST__?n=>{forceLimit=n;update=true}:null,inspect:__TEST__?inspect:null,clear:()=>{update=true}}
}

// Use the permanent indexed triangles. The camera's radius, near clamp,
// occluder catch-up and view-dependent draw list do not affect a shot.
function staticRay68(bvh){
 const columns=new Map(),wide=[]
 const origin=v(),heading=v(),ray=new T.Ray(origin,heading)
 const tile=1152
 let serial=0,closest=0
 function add(q){
  // Geometries registered by stream() are static architecture. Exclude
  // distant cards and cutout foliage just as the camera visibility pass does.
  if(q.set.fold||q.category===4||q.set.base.material.alphaTest>.00099)return
  const lo=q.box.min,hi=q.box.max
  const x0=Math.floor(lo.x/tile),x1=Math.floor(hi.x/tile)
  const z0=Math.floor(lo.z/tile),z1=Math.floor(hi.z/tile)
  if((x1-x0+1)*(z1-z0+1)>25){wide.push(q);return}
  for(let a=x0;a<=x1;a++)for(let b=z0;b<=z1;b++){
   const key=a*65536+b
   let slot=columns.get(key)
   if(!slot){slot=[];columns.set(key,slot)}
   slot.push(q)
  }
 }
 function walk(list){
  if(!list)return
  for(let i=0;i<list.length;i++){
   const q=list[i]
   if(q.beamTest68===serial)continue
   q.beamTest68=serial
   if(q.box.distanceToPoint(origin)>closest||!ray.intersectsBox(q.box))continue
   if(!q.partition)bvh.setup(q)
   closest=bvh.closest(q,ray,origin,heading,closest,8.000001,closest,0)
  }
 }
 function trace(a,d,limit){
  if(limit<=8||!d.lengthSq())return limit
  // Native (forward,right,up) -> Three (right,up,-forward).
  origin.set(a.y,a.z,-a.x);heading.set(d.y,d.z,-d.x).normalize()
  const ex=origin.x+limit*heading.x,ez=origin.z+limit*heading.z
  const x0=Math.floor(Math.min(origin.x,ex)/tile),x1=Math.floor(Math.max(origin.x,ex)/tile)
  const z0=Math.floor(Math.min(origin.z,ez)/tile),z1=Math.floor(Math.max(origin.z,ez)/tile)
  serial++;closest=limit
  for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++)walk(columns.get(x*65536+z))
  walk(wide)
  return closest
 }
 return {add,trace}
}
