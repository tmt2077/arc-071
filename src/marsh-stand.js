import * as T from 'three'
import {obtain} from './sealed.js'
import {expand} from './expand.js'
import {uploadInstances} from './gpu-geometry.js'
import {depthHints} from './marsh-coverage.js'
import catalog from './marsh-stand.json' with {type:'json'}

// The extra bank contains indices, group spans and measured errors only.
// A failed or stale optional download leaves all original meshes available.
export async function fetchStand(key,signature,dir,fallback,signal){
 if(signature!==catalog.source)return null
 const row=catalog.record,name=row[0]+'.bin?v='+row[2]
 const zipped=await obtain(row,key,dir+name,null,null,false,{signal,timeout:12000,fallback:fallback&&fallback+name})
 signal.throwIfAborted()
 const buffer=await expand([zipped])
 if(buffer.byteLength!==catalog.bytes)throw Error('Vegetation bank size')
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))
 if(Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')!==catalog.signature)throw Error('Vegetation bank contents')
 const size=new DataView(buffer).getUint32(0,true)
 const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,size)))
 const models=new Map(meta.models)
 if(meta.source!==signature||models.size!==catalog.count)throw Error('Vegetation bank revision')
 return {models,buffer,start:4+size}
}

function proxy(original,record,bank){
 const {index:[at,bytes],parts,error}=record
 const Type=original.index.array.constructor
 const indices=new Type(bank.buffer,bank.start+at,bytes/Type.BYTES_PER_ELEMENT)
 const geo=new T.BufferGeometry()
 for(const name in original.attributes)geo.setAttribute(name,original.attributes[name])
 geo.setIndex(new T.BufferAttribute(indices,1))
 geo.boundingSphere=original.boundingSphere
 geo.boundingBox=original.boundingBox
 if(!(error>0&&Number.isFinite(error))||parts.length!==original.groups.length)throw Error('Vegetation model error')
 let used=0
 for(const [start,length,slot]of parts){
  if(start!==used||length%3!==0||original.groups[geo.groups.length].materialIndex!==slot)throw Error('Vegetation material range')
  geo.addGroup(start,length,slot);used+=length
 }
 if(used!==indices.length)throw Error('Vegetation index range')
 return geo
}

// Group the authored components by their exact local transform. In the marsh
// a single instance can include wood, leaf cards, twigs and hanging vines.
function instances(models){
 const stems=new Map(),canopy=[],plants=[],rocks=[]
 const matrix=new T.Matrix4(),box=new T.Box3(),point=new T.Vector3()
 for(const m of models){
  const tree=m.kind==='canopy'||m.kind==='grove'
  m.base.computeBoundingBox()
  for(let i=0;i<m.transforms.length;i+=16){
   const transform=m.transforms.subarray(i,i+16)
   matrix.fromArray(transform)
   const key=tree&&transform.join(',')
   let t=tree&&stems.get(key)
   if(!t){
    const list=tree?canopy:m.fixed?rocks:plants
    t={parts:[],id:list.length,box:new T.Box3(),scale:matrix.getMaxScaleOnAxis()}
    if(tree)stems.set(key,t)
    list.push(t)
   }
   t.parts.push({model:m,transform})
   t.box.union(box.copy(m.base.boundingBox).applyMatrix4(matrix))
  }
 }
 for(const list of [canopy,plants,rocks])for(const t of list){
  t.box.getCenter(point)
  t.x=point.x;t.y=point.y;t.z=point.z
  t.box.getSize(point).multiplyScalar(.5)
  const pad=(list===canopy?.22:.045)*Math.max(1,t.scale)
  t.dx=point.x+pad;t.dy=point.y+pad;t.dz=point.z+pad
  t.r=point.length()+pad
  t.box=null
 }
 return {canopy,plants,rocks}
}

// Adapted to the marsh from verdant-waters/lake/stand.js at 3fdcbb3.
// The same binary spatial tree serves both views. Use tight aggregate boxes
// for rejection and centre-depth bounds for conservative screen error.
function hierarchy(items,fixed=false){
 let count=0
 function split(lo,hi){
  const id=count++
  let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity
  let a=Infinity,b=Infinity,c=Infinity,d=-Infinity,e=-Infinity,f=-Infinity
  for(let i=lo;i<hi;i++){
   const {x,y,z,dx,dy,dz}=items[i]
   x0=Math.min(x0,x);y0=Math.min(y0,y);z0=Math.min(z0,z)
   x1=Math.max(x1,x);y1=Math.max(y1,y);z1=Math.max(z1,z)
   a=Math.min(a,x-dx);b=Math.min(b,y-dy);c=Math.min(c,z-dz)
   d=Math.max(d,x+dx);e=Math.max(e,y+dy);f=Math.max(f,z+dz)
  }
  const dx=(x1-x0)*.5,dy=(y1-y0)*.5,dz=(z1-z0)*.5
  const node={lo,hi,id,x:x0+dx,y:y0+dy,z:z0+dz,dx,dy,dz,
   px:(a+d)*.5,py:(b+e)*.5,pz:(c+f)*.5,rx:(d-a)*.5,ry:(e-b)*.5,rz:(f-c)*.5,
   left:null,right:null,e1:Infinity,e2:Infinity,min1:Infinity,min2:Infinity}
  if(hi-lo>1){
   const mid=(hi+lo)>>1,sorted=items.slice(lo,hi)
   sorted.sort(dx>=dz&&dx>=dy?(l,r)=>l.x-r.x:dz>=dy?(l,r)=>l.z-r.z:(l,r)=>l.y-r.y)
   for(let i=lo;i<hi;i++)items[i]=sorted[i-lo]
   node.left=split(lo,mid);node.right=split(mid,hi)
  }
  return node
 }
 const root=split(0,items.length)
 function errors(n=root){
  if(n.left){
   errors(n.left);errors(n.right)
   n.e1=Math.max(n.left.e1,n.right.e1)
   n.e2=Math.max(n.left.e2,n.right.e2)
   n.min1=Math.min(n.left.min1,n.right.min1)
   n.min2=Math.min(n.left.min2,n.right.min2)
  }else{
   const t=items[n.lo]
   // Preserve the density of near-field cutout cards. A flat card can
   // have low measured geometric error even when it loses its fine mask.
   const crown=t.parts[0].model.kind!=='plant'
   n.e1=crown?.022*t.r:Math.max(.070,.119*t.r)
   n.e2=crown?.055*t.r:Math.max(.150,.249*t.r)
   for(const part of t.parts){
    n.e1=Math.max(n.e1,t.scale*part.model.error[0])
    n.e2=Math.max(n.e2,t.scale*part.model.error[1])
   }
   n.e2=Math.max(n.e2,n.e1*1.85)
   n.min1=n.e1;n.min2=n.e2
  }
 }
 return {root,count,items,errors,fixed}
}

// WebGPU submits both passes in one command buffer. The reflected pass must
// never see the main camera's instance upload, even when geometry is shared.
// Group all changed matrices into one write per view. firstInstance indexes
// each draw's private region. GL keeps individual zero-based attributes.
function sharedStream(models,mirror){
 let length=0
 for(const m of models)if(!mirror||m.kind!=='plant')length+=m.transforms.length*(m.fixed?1:3)
 const attribute=new T.InstancedBufferAttribute(new Float32Array(length),16)
 return {attribute,next:0,first:Infinity,last:0}
}
function bucket(s,group,model,geometry,mirror,stream){
 const capacity=model.transforms.length/16
 const base=stream?stream.next:0
 const mesh=new T.InstancedMesh(geometry,model.material,stream?0:capacity)
 if(stream){
  stream.next+=capacity
  mesh.instanceMatrix=stream.attribute
  mesh.userData.firstInstance=base
 }
 mesh.name=model.kind
 mesh.layers.set(mirror?4:0)
 mesh.frustumCulled=false
 mesh.boundingSphere=geometry.boundingSphere
 mesh.matrixAutoUpdate=false;mesh.matrixWorldAutoUpdate=false
 mesh.matrixWorld.copy(group.matrixWorld)
 mesh.visible=false;mesh.count=0
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
 group.add(mesh)
 const rows=new Array(capacity)
 let used=0,dirty=false
 return {
  mesh,
  add(transform){
   if(rows[used]!==transform){
    rows[used]=transform;dirty=true
    mesh.instanceMatrix.array.set(transform,16*(base+used))
   }
   used++
  },
  flush(){
   if(dirty){
    if(stream){
     stream.first=Math.min(stream.first,base)
     stream.last=Math.max(stream.last,base+used)
    }else uploadInstances(mesh.instanceMatrix,used,false)
   }
   mesh.visible=used!==0;mesh.count=used
   used=0;dirty=false
  },
  dispose(){
   group.remove(mesh)
   if(s.renderer.native)s.renderer.streams.forget(mesh)
   mesh.dispose()
  }
 }
}

function viewSelection(s,group,trees,models,mirror){
 const states=trees.map(h=>({...h,levels:new Uint8Array(h.count),coverage:new Uint8Array(h.count)}))
 const plants=states.filter(a=>!a.fixed)
 const list=plants.flatMap(h=>h.items)
 const hint=depthHints(s.renderer,list,group.matrixWorld,mirror)
 const planes=new T.Frustum(),chosen=new T.Frustum(),vp=new T.Matrix4(),last=new T.Matrix4()
 const origin=new T.Vector3()
 // Compare every frame against the last actual selection (not the prior frame).
 // For any point X, plane drift is at most translation + tilt * |X-origin|.
 // The traversal expands its bounds by that amount before allowing reuse.
 const translation=.24,tilt=.0075
 let guarded=false,priorRecent=false
 function withinSelection(focal){
  if(Math.abs(focal-stats.focal)>.008*stats.focal)return false
  for(let i=0;i<6;i++){
   const a=planes.planes[i],b=chosen.planes[i]
   if(a.normal.distanceToSquared(b.normal)>tilt*tilt||
      Math.abs(a.distanceToPoint(origin)-b.distanceToPoint(origin))>translation)return false
  }
  return true
 }
 const basis=new Float64Array(9),observed=new Float64Array(9)
 const sizes=new T.Vector2(),fullSize=new T.Vector2(),buckets=[]
 const sent=new Float64Array(9)
 const scale=group.matrixWorld.getMaxScaleOnAxis()
 const index=+mirror
 const stream=s.renderer.native?sharedStream(models,mirror):null
 const stats={full:0,middle:0,proxy:0,visited:0,rejected:0,clusters:0,hidden:0,samples:0,changed:0}
 let width=0,height=0,prevQuality=-1,valid=false,changed=true,settled=0
 function install(){
  for(const m of models){
   if(mirror&&m.kind==='plant')continue
   const bins=m.bins[index]
   while(bins.length<m.geos.length){
    const b=bucket(s,group,m,m.geos[bins.length],mirror,stream)
    bins.push(b);buckets.push(b)
   }
  }
  changed=true
 }
 install()
 function reset(){
  valid=false;stats.samples=settled=0;changed=true;hint?.reset()
  for(const a of states){a.coverage.fill(0);a.levels.fill(0)}
 }
 function nearby(a=basis,b=observed){
  for(let i=0;i<9;i++){
   if(Math.abs(a[i]-b[i])>(i<3?1.24:i<7?.047:1e-5))return false
  }
  return true
 }
 function refresh(n,mask,history,items){
  const old=mask[n.id]
  const value=n.left?
   refresh(n.left,mask,history,items)|refresh(n.right,mask,history,items):
   ((old<<1)&254)|history[items[n.lo].id]
  if((value===0)!==(old===0))changed=true
  return mask[n.id]=value
 }
 function capture(camera,target){
  if(!hint||!valid||settled>=8)return
  if(hint.capture(camera,target,history=>{
   // Check against the pose that actually submitted the query. Never let a
   // late GPU result from an old camera coarsen a newly exposed slope.
   if(!nearby(basis,sent))return
   if(stats.samples&&!nearby(sent,observed)){
    for(const a of plants)a.coverage.fill(0)
    stats.samples=0;changed=true
   }
   observed.set(sent)
   for(const a of plants)refresh(a.root,a.coverage,history,a.items)
   if(++stats.samples===4)changed=true
   settled++
  }))sent.set(basis)
 }
 function select(camera,rt){
  const p=camera.projectionMatrix,wm=camera.matrixWorld.elements
  if(rt)sizes.set(rt.width,rt.height)
  else s.renderer.getDrawingBufferSize(sizes)
  if(sizes.x!==width||sizes.y!==height||prevQuality!==s.quality){
   reset();width=sizes.x;height=sizes.y;prevQuality=s.quality
  }
  vp.multiplyMatrices(p,camera.matrixWorldInverse).multiply(group.matrixWorld)
  const steady=valid&&last.equals(vp)
  if(steady&&!changed&&!guarded)return
  if(!steady)settled=0
  for(let i=0;i<3;i++)basis[i]=wm[12+i]/scale
  camera.quaternion.toArray(basis,3);basis[7]=p.elements[0];basis[8]=p.elements[5]
  const recent=stats.samples>=4&&nearby()
  const focal=.5*height*Math.abs(p.elements[5])
  planes.setFromProjectionMatrix(vp)
  last.copy(vp)
  if(!steady&&valid&&guarded&&!changed&&recent===priorRecent&&withinSelection(focal))return
  guarded=valid&&!steady
  if(guarded){
   origin.fromArray(basis)
   chosen.copy(planes)
  }
  valid=true;changed=false;priorRecent=recent
  const clip=vp.elements,fx=clip[3]/scale,fy=clip[7]/scale,fz=clip[11]/scale,w=clip[15]/scale
  const ax=Math.abs(fx),ay=Math.abs(fy),az=Math.abs(fz)
  // Calibrate the tolerance in display pixels for both views. Only the
  // error projection itself uses the mirror target's lower resolution.
  s.renderer.getDrawingBufferSize(fullSize)
  const displayFocal=.5*fullSize.y*Math.abs(p.elements[5])
  const mobile=fullSize.x<=850&&s.quality===0
  const target=(mobile?4.65:3.73)*(mirror?1.27:1)*Math.pow(Math.max(1,displayFocal/775),.68)
  const pixels=focal*[.85,.93,1][s.quality]*(guarded?1.008:1)
  stats.visited=stats.rejected=stats.clusters=stats.hidden=0
  stats.full=stats.middle=stats.proxy=stats.fixed=stats.fixedRejected=0
  stats.changed++
  stats.focal=focal;stats.target=target
  function visit(n,mask,state){
   stats.visited++
   const pad=guarded?translation+tilt*(Math.abs(n.px-origin.x)+Math.abs(n.py-origin.y)+Math.abs(n.pz-origin.z)+n.rx+n.ry+n.rz):0
   if(mask){
    for(let i=0;i<6;i++)if(mask&(1<<i)){
     const plane=planes.planes[i],normal=plane.normal
     const dist=normal.x*n.px+normal.y*n.py+normal.z*n.pz+plane.constant
     const h=Math.abs(normal.x)*n.rx+Math.abs(normal.y)*n.ry+Math.abs(normal.z)*n.rz+pad
     if(dist<-h){
      if(state.fixed)stats.fixedRejected+=n.hi-n.lo
      else stats.rejected+=n.hi-n.lo
      return
     }
     if(dist>h)mask&=~(1<<i)
    }
   }
   const center=fx*n.x+fy*n.y+fz*n.z+w,spread=ax*n.dx+ay*n.dy+az*n.dz
   const nearest=center-spread-pad
   const hidden=!state.fixed&&recent&&!state.coverage[n.id]&&nearest>32
   const allowance=target*nearest*(hidden?1.46:1)
   const old=state.levels[n.id]
   const coarse=n.e2*pixels<=allowance*(old===2?1.064:old===3?.951:1)
   const medium=n.e1*pixels<=allowance*(old===1?1.58:1.409)
   const {left,right}=n
   // If every possible child (including both hysteresis thresholds) has
   // the same tier, emit the branch together, even in the foreground.
   const farBudget=target*(center+spread)*(recent?1.46:1)
   const uniform=state.fixed||coarse||n.min1*pixels>farBudget*1.58||
    (n.e1*pixels<=target*nearest*1.409&&n.min2*pixels>farBudget*1.064)
   if(left&&(!uniform||mask)){
    state.levels[n.id]=3
    // Stable order keeps matrix rows reusable across small camera turns.
    visit(left,mask,state);visit(right,mask,state);return
   }
   const lod=state.fixed?0:coarse?2:medium?1:0
   state.levels[n.id]=lod;stats.clusters++
   if(hidden)stats.hidden+=n.hi-n.lo
   if(state.fixed)stats.fixed+=n.hi-n.lo
   else if(coarse)stats.proxy+=n.hi-n.lo
   else if(medium)stats.middle+=n.hi-n.lo
   else stats.full+=n.hi-n.lo
   for(let i=n.lo;i<n.hi;i++){
    const parts=state.items[i].parts
    for(let j=0;j<parts.length;j++){
     const part=parts[j]
     part.model.bins[index][lod].add(part.transform)
    }
   }
  }
  for(const a of states)visit(a.root,63,a)
  for(const bucket of buckets)bucket.flush()
  if(stream&&stream.last>stream.first){
   const a=stream.attribute
   a.clearUpdateRanges()
   a.addUpdateRange(16*stream.first,16*(stream.last-stream.first))
   a.needsUpdate=true
   stream.first=Infinity;stream.last=0
  }
 }
 return {select,capture,stats,install,reset,dispose(){
  hint?.dispose()
  for(const b of buckets)b.dispose()
 }}
}

export function buildStand(s,group,models,initial){
 const {canopy,plants,rocks}=instances(models)
 const forest=canopy.length?[hierarchy(canopy)]:[],undergrowth=plants.length?[hierarchy(plants)]:[]
 let at=0
 for(const t of [...canopy,...plants])t.id=at++
 const trees=forest.concat(undergrowth),fixed=rocks.length?[hierarchy(rocks,true)]:[]
 const main=viewSelection(s,group,trees.concat(fixed),models,false)
 const mirror=viewSelection(s,group,forest.concat(fixed),models,true)
 const flora=models.filter(m=>!m.fixed)
 const details={trees:canopy.length,plants:plants.length,rocks:rocks.length,levels:1,parts:flora.reduce((n,b)=>n+b.transforms.length/16,0)}
 const extra=new Map()
 let disposed=false
 function install(bank){
  if(disposed||!bank||details.levels>1)return
  const checked=new Map()
  for(const m of flora){
   if(checked.has(m.id))continue
   const levels=bank.models.get(m.id)
   if(levels?.length!==2||levels[1].error<levels[0].error)throw Error('Vegetation tiers')
   checked.set(m.id,levels.map(layer=>proxy(m.base,layer,bank)))
  }
  for(const [id,list]of checked)extra.set(id,list)
  for(const m of flora){
   m.geos.push(...extra.get(m.id))
   m.error=bank.models.get(m.id).map(level=>level.error)
  }
  for(const a of trees)a.errors()
  main.install();mirror.install()
  details.levels=3
 }
 const promote=bank=>{
  try{install(bank)}
  catch(error){if(__TEST__)console.warn('Vegetation fallback',error.message)}
 }
 promote(initial)
 return {
  main,mirror,promote,details,stats:{main:main.stats,mirror:mirror.stats},
  reset(){main.reset();mirror.reset()},
  dispose(){
   disposed=true
   main.dispose();mirror.dispose()
   for(const list of extra.values())for(const g of list){
    if(s.renderer.native)s.renderer.streams.drop(g.index)
    g.dispose()
   }
   extra.clear()
  }
 }
}
