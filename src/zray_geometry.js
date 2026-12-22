import * as T from 'three'
import {surface63} from './zray_surface.js'
import {surface68,initFork68} from './zstorm_surface.js'

// Capacities count complete quads, or complete indexed Fork36 blocks on 78/79.
// Predicted regular peaks from the actual 30/60/120 Hz streams. A batch can
// grow in place from the caller's perspective, and never shrinks mid-encounter.
const reserve74={
 0:32,2:32,3:192,7:32,10:384,11:256,41:256,
 43:32,44:32,45:96,46:96,47:96,48:96,49:384,50:96,
 51:3072,54:1536,57:32,58:192,59:192,60:2048,61:2816,62:320,
 69:72,70:20,71:128,72:48,73:48,74:48,75:16,76:48,77:1792,
 78:160,79:12,80:256,81:64,82:64,83:27392,84:64,86:32,87:32,
 88:320,89:32,90:416,91:80,92:128,93:40,94:20,95:96,96:96,97:16,98:20,99:16
}
const sprite74=[69,69,69,71,72,73,74,76,75,77,77,77,69,69]
const attr74=['position','uv','tint','phase']
function pick74(table,id){
 return table?.get?table.get(id)??table.get(String(id)):table?.[id]
}
function limit74(value,def){
 if(value===undefined||value===null)return def
 if(!Number.isSafeInteger(value)||value<1||value>1048576)throw RangeError('Invalid effect batch size')
 return value
}
function channel74(t){
 return t<=0?0:t>=1?1:Math.floor(t*255.999)/255
}
function cells74(id){return id===2||id===7||id===8||id===13?8:id===6||id===12?4:1}
function forks74(bytes){
 // Parse the original bank once. The static UVs, indices and raw eight-word
 // vertices remain available if the 3D fork batch ever needs to grow.
 const table={}
 for(let i=78;i<=79;i++)table[i]={n:1,geo:new T.BufferGeometry()}
 initFork68(table,bytes)
 for(let i=78;i<=79;i++){
  const t=table[i]
  t.uv=t.geo.attributes.uv.array
  t.index=t.geo.index.array
  t.geo.dispose()
  delete t.geo
 }
 return table
}
function install74(item,n){
 const {blockV,blockI,topology}=item
 const geo=new T.BufferGeometry(),vertices=n*blockV
 // 0xffff is the primitive restart index when drawing UNSIGNED_SHORT.
 const index=vertices>65535?new Uint32Array(n*blockI):new Uint16Array(n*blockI)
 const uv=new Float32Array(vertices*2)
 if(topology){
  for(let i=0;i<n;i++){
   const start=i*blockV
   uv.set(topology.uv,start*2)
   for(let j=0;j<blockI;j++)index[i*blockI+j]=start+topology.index[j]
  }
 }else{
  for(let i=0,j=0;i<vertices;i+=4,j+=6){
   index[j]=index[j+3]=i
   index[j+1]=i+1
   index[j+2]=index[j+4]=i+2
   index[j+5]=i+3
  }
 }
 geo.setIndex(new T.BufferAttribute(index,1))
 geo.setAttribute('position',new T.BufferAttribute(new Float32Array(3*vertices),3))
 geo.setAttribute('uv',new T.BufferAttribute(uv,2))
 geo.setAttribute('st',geo.attributes.uv)
 geo.setAttribute('tint',new T.BufferAttribute(new Float32Array(4*vertices),4))
 const dim186=item.id>=97?3:2;geo.setAttribute('phase',new T.BufferAttribute(new Float32Array(dim186*vertices),dim186))
 geo.setDrawRange(0,0)
 const writers=[]
 if(item.id>=97)geo.setAttribute('axis187',new T.BufferAttribute(new Float32Array(3*vertices),3))
 let bytes=index.byteLength
 for(const name of (item.id>=97?[...attr74,'axis187']:attr74)){
  const a=geo.attributes[name]
  bytes+=a.array.byteLength
  if(name==='uv'&&topology)continue
  if(item.geo&&item.i>0){
   const used=item.i*blockV*a.itemSize
   a.array.set(item.geo.attributes[name].array.subarray(0,used))
  }
  a.setUsage(T.DynamicDrawUsage)
  writers.push({attr:a,range:{start:0,count:0}})
 }
 const previous=item.geo
 item.geo=geo;item.n=n;item.writers=writers;item.bytes=bytes
 if(item.mesh)item.mesh.geometry=geo
 if(previous)previous.dispose()
}

// The parent owns materials, camera, root and WASM. The returned object owns
// only the effect meshes and their geometry. Coordinates stay in stage cm.
export function geometry74(fx,materials,forkBytes,options={}){
 const root=options.root??fx.root,camera=options.camera??fx.s?.camera
 const external=!!(options.eye&&options.right&&options.up)
 if(!external&&!camera?.matrixWorld)throw Error('Camera or three stage vectors required')
 if(!root?.add)throw Error('Effect root required')
 const eye=options.eye??new T.Vector3()
 const right=options.right??new T.Vector3()
 const up=options.up??new T.Vector3()
 const entries={},batches=[],loss={},unknown={}
 const stats={frames:0,grows:0,bytes:0,active:0,vertices:0,indices:0,upload:0,peakVertices:0,peakIndices:0}
 const fork=pick74(materials,78)||pick74(materials,79)?forks74(forkBytes):null
 for(let id=0;id<100;id++){
  const mat=pick74(materials,id)
  if(!mat)continue
  const topology=fork?.[id]??null
  const limit=limit74(pick74(options.limits,id),topology?1024:131072)
  const reserve=limit74(pick74(options.reserve,id),reserve74[id]??16)
  const item=entries[id]={id,limit,topology,n:0,i:0,peak:0,geo:null,mesh:null,bytes:0,
   blockV:topology?.blockV??4,blockI:topology?.blockI??6,fork68:topology?.fork68}
  install74(item,Math.min(limit,reserve))
  const mesh=item.mesh=new T.Mesh(item.geo,mat)
  mesh.name='Vigil.Draw['+id+']'
  mesh.visible=false;mesh.frustumCulled=false
  mesh.renderOrder=typeof options.order==='function'?options.order(id):(options.order??451)+id
  mesh.matrixAutoUpdate=false
  root.add(mesh)
  stats.bytes+=item.bytes
  batches.push(item)
 }
 const markRay=surface63(entries,loss,eye,right,up,external?null:camera)
 const markStorm=surface68(entries,loss,eye,right,up,external?null:camera)
 fx.surfaces=batches
 if(options.inspect)fx.lightLayers=entries
 let disposed=false,raw=null
 function room(id,count){
  const item=entries[id]
  if(!item)return
  const need=item.i+count
  if(need<=item.n||item.n===item.limit)return
  const previous=item.bytes
  let n=item.n
  while(n<need)n*=2
  install74(item,Math.min(item.limit,n))
  stats.grows++
  stats.bytes+=item.bytes-previous
 }
 function begin(){
  if(disposed)throw Error('Disposed geometry74')
  for(let i=0;i<batches.length;i++)batches[i].i=0
  if(!external){
   const m=camera.matrixWorld.elements
   eye.set(-m[14],m[12],m[13])
   right.set(-m[2],m[0],m[1])
   up.set(-m[6],m[4],m[5])
  }
 }
 function flush(){
  stats.active=0;stats.vertices=0;stats.indices=0;stats.upload=0
  for(let i=0;i<batches.length;i++){
   const item=batches[i],count=item.i
   item.mesh.visible=count>0
   const indices=count*item.blockI
   item.geo.setDrawRange(0,indices)
   if(!count)continue
   stats.active++
   const vertices=count*item.blockV
   stats.vertices+=vertices;stats.indices+=indices
   item.peak=Math.max(item.peak,count)
   for(let j=0;j<item.writers.length;j++){
    const slot=item.writers[j],a=slot.attr,range=slot.range
    range.start=0;range.count=vertices*a.itemSize
    a.clearUpdateRanges()
    a.updateRanges.push(range)
    a.needsUpdate=true
    stats.upload+=range.count*a.array.BYTES_PER_ELEMENT
   }
  }
  stats.peakVertices=Math.max(stats.peakVertices,stats.vertices)
  stats.peakIndices=Math.max(stats.peakIndices,stats.indices)
  stats.frames++
  return stats
 }

 // Manual particles from game events still use the same vertices as the
 // native command stream. Keep the atlas interpolation on the CPU.
 const A=new T.Vector3(),B=new T.Vector3(),H=new T.Vector3(),U=new T.Vector3()
 const P=new T.Vector3(),Q=new T.Vector3(),R=new T.Vector3(),S=new T.Vector3()
 const c0=new T.Color()
 function quad(id,a,b,ca,cb,t,strip,lum186=0,flip187=0){
  const grid=cells74(id),last=grid*grid-1
  const f=Math.max(0,Math.min(1,t))*last,i0=Math.floor(f),frac=f-i0
  const steps=grid>1?2:1
  room(id,steps)
  const item=entries[id]
  for(let step=0;step<steps;step++){
   const gain=step?frac:1-frac
   if(gain<=.003)continue
   if(!item||item.i>=item.n||item.topology){loss[id]=(loss[id]||0)+1;continue}
   const j=4*item.i++,cell=i0+step
   const u=grid>1?(cell%grid+.024)/grid:strip&&id<42?t:0
   const v=grid>1?(Math.floor(cell/grid)+.024)/grid:0
   const span=grid>1?.952/grid:1
   const {position,uv,tint,phase}=item.geo.attributes
   position.setXYZ(j,P.x,P.y,P.z);position.setXYZ(j+1,Q.x,Q.y,Q.z)
   position.setXYZ(j+2,R.x,R.y,R.z);position.setXYZ(j+3,S.x,S.y,S.z)
   if(id>=97){
    const ax187=H.z/Math.max(.00001,H.length())*(flip187&1?-1:1)
    const by187=U.z/Math.max(.00001,U.length())*(flip187&2?1:-1)
    const nz187=right.y*up.x-right.x*up.y
    for(let k=0;k<4;k++)item.geo.attributes.axis187.setXYZ(j+k,ax187,by187,nz187)
   }
   if(flip187){
    const left=flip187&1?u+span:u,top=flip187&2?v+span:v
    const right187=flip187&1?u:u+span,bottom=flip187&2?v:v+span
    uv.setXY(j,left,top);uv.setXY(j+1,left,bottom);uv.setXY(j+2,right187,bottom);uv.setXY(j+3,right187,top)
   }else uv.setXY(j,u,v);uv.setXY(j+1,u,v+span);uv.setXY(j+2,u+span,v+span);uv.setXY(j+3,u+span,v)
   for(let i=0;i<4;i++){
    const c=i<2?ca:cb
    if(id>=97)tint.setXYZW(j+i,c.r,c.g,c.b,(i<2?a:b)*gain)
    else tint.setXYZW(j+i,channel74(c.r),channel74(c.g),channel74(c.b),channel74((i<2?a:b)*gain))
    let gap158=0
    if(id===72||id===73||id>=97){
     const vertex158=i===0?P:i===1?Q:i===2?R:S
     const z158=(id>=97?entries[72]:item).terrain26?.floor?.(vertex158.x,vertex158.y)
     const d158=Number.isFinite(z158)?(vertex158.z-z158)/Math.max(3,eye.z-z158):1
     const ratio161=id===72?594/150:id===73?239/300:1
     gap158=id>=97||d158<=0||d158>=1?d158:d158*ratio161/(1+d158*(ratio161-1))
    }
    if(id>=97)phase.setXYZ(j+i,t,gap158,lum186);else phase.setXY(j+i,id>=42?t:0,gap158)
   }
  }
 }
 function line(id,a,b,x,y,c,f,c2=c,f2=f,t=0){
  H.subVectors(b,a).cross(U.subVectors(eye,a)).normalize()
  P.copy(a).addScaledVector(H,x);Q.copy(a).addScaledVector(H,-x)
  R.copy(b).addScaledVector(H,-y);S.copy(b).addScaledVector(H,y)
  quad(id,f,f2,c,c2,t,true)
 }
 function softContour146(id,points,width,gain,color){
  // A single normal per control point gives adjacent quads identical edges.
  // The tail can narrow without exposing a flap or triangular interval.
  for(let i=0;i<points.length;i++){
   const world=points[i]
   H.subVectors(points[Math.min(points.length-1,i+1)],points[Math.max(0,i-1)])
   U.subVectors(eye,world)
   H.cross(U).normalize().multiplyScalar(width[i])
   R.copy(world).sub(H);S.copy(world).add(H)
   if(i>0)quad(id,gain[i-1],gain[i],color,color,0,true)
   P.copy(S);Q.copy(R)
  }
 }
 function sprite(id,p,w,h,theta,c,a,t=0,lum186=0,flip187=0){
  if(id!==9&&id<97){
   const z=H.crossVectors(right,up).dot(U.subVectors(p,eye)),r=Math.max(w,h)
   const lo=Math.max(34,.39*r),hi=Math.max(143,1.63*r)
   const weight=Math.max(0,Math.min(1,(z-lo)/(hi-lo)))
   a*=weight*weight*(3-2*weight)
  }
  const x=Math.cos(theta),y=Math.sin(theta)
  H.copy(right).multiplyScalar(x*w).addScaledVector(up,y*w)
  U.copy(up).multiplyScalar(x*h).addScaledVector(right,-y*h)
  P.copy(p).sub(H).add(U);Q.copy(p).sub(H).sub(U)
  R.copy(p).add(H).sub(U);S.copy(p).add(H).add(U)
  quad(id,a,a,c,c,t,false,lum186,flip187)
 }
 function mark(row,x,motion,foe,e){
  const k=row[x]
  // Native mesh, sword and prop instances have a different vertex format.
  if(k<30)return false
  if(k>=145&&k<=158){
   room(sprite74[k-145],1)
   if(k===146)room(70,1)
   return markStorm(row,x,motion,foe,e)
  }
  if(k===180||k===181){room(k-102,1);return markStorm(row,x,motion,foe,e)}
  if(k>=189&&k<=205){
   room(k-109,k===192&&row[x+16]>9.5?2:1)
   return markStorm(row,x,motion,foe,e)
  }
  let id=-1,count=1
  if(k<=51)id=k-30
  else if(k<=59){id=k;if(k===58)count=64}
  else if(k<=74)id=k-60
  else if(k>=103&&k<=110){id=k-60;count=29}
  else if(k===111||k===116||k===120||k===121){id=k-60;if(k===111&&row[x+9]===113)count=3}
  else if(k===144)id=54
  else if(k===159)id=59
  else if(k===136||k===143)id=62
  else if(k===140)id=64
  else if(k===141||k===142)id=k-74
  else if(k>=137&&k<=139)id=k-73
  if(id>=0){
   room(id,cells74(id)>1?2:count)
   return markRay(row,x,motion,foe,e)
  }
  // Remaining native straight trails and ion bands, including 41/42.
  if(k>=75&&k<=135&&entries[k-60]&&!(k>=89&&k<=94)){
   A.fromArray(row,x+1);B.fromArray(row,x+4);c0.fromArray(row,x+11)
   line(k-60,A,B,row[x+7],row[x+8],c0,row[x+14],c0,row[x+15],row[x+16])
   return true
  }
  return false
 }
 function consume(e,motion,foe=false,fallback=null){
  const count=e.capacity()
  if(!count)return 0
  const ptr=e.readMarks(),buffer=e.memory.buffer
  if(count<0||ptr<0||(ptr&3)||ptr+count*68>buffer.byteLength)throw RangeError('Invalid ArcMark span')
  if(!raw||raw.buffer!==buffer||raw.byteOffset!==ptr)
   raw=new Float32Array(buffer,ptr,Math.floor((buffer.byteLength-ptr)/4))
  let used=0
  for(let i=0,x=0;i<count;i++,x+=17){
   if(mark(raw,x,motion,foe,e))used++
   else if(fallback)fallback(raw,x,motion,foe,e)
   else unknown[raw[x]]=(unknown[raw[x]]||0)+1
  }
  return used
 }
 function dispose(){
  if(disposed)return
  disposed=true;raw=null
  for(const item of batches){item.mesh.removeFromParent();item.geo.dispose()}
  if(fx.surfaces===batches)delete fx.surfaces
  if(fx.lightLayers===entries)delete fx.lightLayers
 }
 return {begin,mark,consume,line,sprite,softContour146,flush,dispose,entries,batches,loss,unknown,stats,eye,right,up}
}

