import * as T from 'three'

// These are native command IDs. A 1x16 discharge and its dim extinction
// layer share one geometry. The frame row stays in phase.x.
const sprite68=[69,69,69,71,72,73,74,76,75,77,77,77,69,69]
function unit68(x){return x<=0?0:x>=1?1:Math.floor(x*255.999)/255}

// Expects Fork36.lvm as raw bytes, before the first render. Indices and UVs
// are immutable. An item represents one whole indexed block in layers 78/79.
export function initFork68(entries,forkBytes){
 const bytes=ArrayBuffer.isView(forkBytes)?
  new Uint8Array(forkBytes.buffer,forkBytes.byteOffset,forkBytes.byteLength):
  new Uint8Array(forkBytes)
 if(bytes.byteLength!==16700)throw Error('Invalid F36 length')
 // Bank spans are not guaranteed to start on float alignment.
 const base=(bytes.byteOffset&3)?bytes.slice():bytes
 const reader=new DataView(base.buffer,base.byteOffset,base.byteLength)
 let offset=0
 for(let layer=78;layer<=79;layer++){
  const nv=reader.getInt32(offset,true),ni=reader.getInt32(offset+4,true)
  offset+=8
  if(nv!==(layer===78?285:107)||ni!==(layer===78?771:264))throw Error('Invalid F36 topology')
  const xyz=new Float32Array(base.buffer,base.byteOffset+offset,nv*8)
  offset+=nv*32
  const tri=new Uint32Array(base.buffer,base.byteOffset+offset,ni)
  offset+=ni*4
  for(let i=0;i<ni;i++)if(tri[i]>=nv)throw Error('Invalid F36 index')
  const batch=entries[layer]
  if(!batch)throw Error('Missing layer '+layer)
  if(batch.blockV===nv&&batch.blockI===ni&&batch.fork68)continue
  const {geo,n}=batch,verts=nv*n
  batch.blockV=nv;batch.blockI=ni;batch.fork68=xyz
  const indices=verts>=65535?new Uint32Array(n*ni):new Uint16Array(n*ni)
  const uv=new Float32Array(2*verts)
  for(let i=0;i<n;i++){
   const start=nv*i
   for(let j=0;j<ni;j++)indices[i*ni+j]=start+tri[j]
   for(let j=0;j<nv;j++){
    uv[2*(start+j)]=xyz[8*j+6]
    uv[2*(start+j)+1]=xyz[8*j+7]
   }
  }
  geo.setIndex(new T.BufferAttribute(indices,1))
  geo.setAttribute('uv',new T.BufferAttribute(uv,2))
  for(const [name,stride] of [['position',3],['phase',2],['tint',4]]){
   geo.setAttribute(name,new T.BufferAttribute(new Float32Array(stride*verts),stride).setUsage(T.DynamicDrawUsage))
  }
  geo.setDrawRange(0,0)
 }
 return entries
}
export function surface68(entries,loss,eye,right,up,camera,forkBytes){
 if(forkBytes)initFork68(entries,forkBytes)
 const v=()=>new T.Vector3()
 const A=v(),B=v(),P=v(),Q=v(),R=v(),S=v(),D=v(),H=v(),U=v(),N=v(),Z=v().set(0,0,1)
 const rot=new T.Quaternion()
 let red,green,blue,a,b,age,edgeMemory
 function miss(layer){loss[layer]=(loss[layer]||0)+1}
 function gap26(ground,v){
  if(!ground?.floor)return 1
  const z=ground.floor(v.x,v.y)
  return Number.isFinite(z)?(v.z-z)/Math.max(3,eye.z-z):1
 }
 function frame(layer,p,q,r,s,cr,cg,cb,ca,dr,dg,db,da,extra,u0,u1,v0,v1){
  const item=entries[layer]
  if(!item||item.i>=item.n){miss(layer);return}
  const {position,uv,tint,phase}=item.geo.attributes
  const j=item.i++<<2
  position.setXYZ(j,p.x,p.y,p.z);position.setXYZ(j+1,q.x,q.y,q.z)
  position.setXYZ(j+2,r.x,r.y,r.z);position.setXYZ(j+3,s.x,s.y,s.z)
  uv.setXY(j,u0,v0);uv.setXY(j+1,u0,v1)
  uv.setXY(j+2,u1,v1);uv.setXY(j+3,u1,v0)
  tint.setXYZW(j,cr,cg,cb,ca);tint.setXYZW(j+1,cr,cg,cb,ca)
  tint.setXYZW(j+2,dr,dg,db,da);tint.setXYZW(j+3,dr,dg,db,da)
  if(layer===72||layer===73){
   const floor26=item.terrain26
   phase.setXY(j,age,gap26(floor26,p));phase.setXY(j+1,age,gap26(floor26,q))
   phase.setXY(j+2,age,gap26(floor26,r));phase.setXY(j+3,age,gap26(floor26,s))
   return
  }
  phase.setXY(j,age,extra);phase.setXY(j+1,age,extra)
  phase.setXY(j+2,age,extra);phase.setXY(j+3,age,extra)
 }
 function sprite(layer,k,w,h,z,spin,extra,aligned,shiftY){
  if(k===155&&extra< -127){
   U.set(B.x,B.y,0).normalize()
   H.set(U.y,-U.x,0).multiplyScalar(w)
   U.multiplyScalar(h)
   P.copy(A).sub(H).add(U);Q.copy(A).sub(H).sub(U)
   R.copy(A).add(H).sub(U);S.copy(A).add(H).add(U)
   const ca=unit68(a)
   frame(77,P,Q,R,S,red,green,blue,ca,red,green,blue,ca,extra,0,1,0,1)
   return
  }

  A.addScaledVector(N.subVectors(eye,A).normalize(),z)
  const tilt=spin+(aligned&&B.lengthSq()>1e-8?Math.atan2(-B.dot(right),B.dot(up)):0)
  const cs=Math.cos(tilt),sn=Math.sin(tilt)
  H.copy(right).multiplyScalar(w*cs).addScaledVector(up,w*sn)
  U.copy(up).multiplyScalar(h*cs).addScaledVector(right,-h*sn)
  A.addScaledVector(U,shiftY)
  if(k===145)A.addScaledVector(H,-.20)
  P.copy(A).sub(H).add(U);Q.copy(A).sub(H).sub(U)
  R.copy(A).add(H).sub(U);S.copy(A).add(H).add(U)
  if(k===146){
   const t=unit68(a*.39),cr=unit68(.095),cg=unit68(.005),cb=unit68(.014)
   frame(70,P,Q,R,S,cr,cg,cb,t,cr,cg,cb,t,extra,0,1,0,1)
  }
  const ca=unit68(a)
  frame(layer,P,Q,R,S,red,green,blue,ca,red,green,blue,ca,extra,0,1,0,1)
 }
 function fork(layer,w,h,z,spin){
  const item=entries[layer]
  if(!item?.fork68||item.i>=item.n){miss(layer);return}
  const {position,tint,phase}=item.geo.attributes
  const block=item.blockV,base=item.i++*block,points=item.fork68
  H.crossVectors(Z,B)
  if(H.lengthSq()<1e-7)H.set(0,1,0)
  else H.normalize()
  U.crossVectors(B,H).normalize()
  rot.setFromAxisAngle(N.copy(B).normalize(),spin)
  D.copy(B).multiplyScalar(w)
  H.applyQuaternion(rot).multiplyScalar(h)
  U.applyQuaternion(rot).multiplyScalar(z)
  const opacity=unit68(a)
  for(let i=0;i<block;i++){
   const j=base+i,t=i*8,px=points[t],py=points[t+1],pz=points[t+2]
   position.setXYZ(j,A.x+D.x*px+H.x*py+U.x*pz,
                     A.y+D.y*px+H.y*py+U.y*pz,
                     A.z+D.z*px+H.z*py+U.z*pz)
   phase.setXY(j,age,0)
   tint.setXYZW(j,red,green,blue,opacity)
  }
 }
 function linked(k,index,w,h,u0,u1,e,cmd21,x21){
  const layer=k-109
  if(u1<=u0)return
  const ptr=e.beamEdges(index)
  if(!ptr){miss(layer);return}
  if(edgeMemory?.buffer!==e.memory.buffer)edgeMemory=new Float32Array(e.memory.buffer)
  const j=ptr>>>2
  H.fromArray(edgeMemory,j).multiplyScalar(w)
  U.fromArray(edgeMemory,j+3).multiplyScalar(h)
  P.copy(A).add(H);Q.copy(A).sub(H)
  R.copy(B).sub(U);S.copy(B).add(U)
  const ca=unit68(a),cb=unit68(b)
  // Shared projected centerline. Preserve exactly the two half UV intervals
  // so the brightest branch cannot jump sides when a stroke turns.
  
  if(k===189&&cmd21[x21+13]===-21){
   const first21=cmd21[x21+11]|0,last21=cmd21[x21+12]|0
   frame(layer,P,Q,R,S,(first21>>>16)/255,(first21&255)/255,((first21>>>8)&255)/255,ca,
         (last21>>>16)/255,(last21&255)/255,((last21>>>8)&255)/255,cb,-21,u0,u1,0,1)
   return
  }
  if(k===192&&age>9.5){
   frame(layer,P,A,B,S,red,green,blue,ca,red,green,blue,cb,-1,u0,u1,0,.5)
   frame(layer,A,Q,R,B,red,green,blue,ca,red,green,blue,cb,-1,u0,u1,.5,1)
  }else frame(layer,P,Q,R,S,red,green,blue,ca,red,green,blue,cb,-1,u0,u1,0,1)
 }
 return function stormMark(raw,x,motion,foe,e){
  const k=raw[x]
  if(!((k>=145&&k<=158)||k===180||k===181||(k>=189&&k<=205)))return false
  A.fromArray(raw,x+1);B.fromArray(raw,x+4)
  const w=raw[x+7],h=raw[x+8],z=raw[x+9],spin=raw[x+10]
  red=unit68(raw[x+11]);green=unit68(raw[x+12]);blue=unit68(raw[x+13])
  a=raw[x+14];b=raw[x+15];age=raw[x+16]
  if(k<=158){
   const layer=sprite68[k-145],path=layer===69
   sprite(layer,k,w,h,z,spin,b,path||k===148||k===150||k===154||k===155,
          path?(k===157?.96:.90):k===148?.60:0)
  }else if(k<=181)fork(k-102,w,h,z,spin)
  else if(k<=192||k>=204)linked(k,x/17,w,h,z,spin,e,raw,x)
  else if(k===200||k===201){
   // Original strips are command pairs. A cleared connect flag or changed
   // parent ID starts a new strip. A missing predecessor is never inferred.
   if(x>=17&&h>.5&&raw[x-17]===k&&raw[x-8]===z&&w>raw[x-10]){
    P.fromArray(raw,x-16);Q.fromArray(raw,x-13)
    frame(k-109,P,Q,B,A,unit68(raw[x-6]),unit68(raw[x-5]),unit68(raw[x-4]),unit68(raw[x-3]),
          red,green,blue,unit68(a),b,raw[x-10],w,0,1)
   }
  }else sprite(k-109,k,w,h,z,spin,b,k===195||k===196,k===195?.20:k===196?.80:0)
  return true
 }
}

