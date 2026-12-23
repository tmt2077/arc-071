import * as T from 'three'
import {forward,local,v} from './loader.js'

// Preserve the crack lookup. Needle transforms come from the bound phase data.
export function connectRanks(fx,b,e,audit,register){
 const raw=b.get(b.data.ranks),offset=e.__heap_base.value+131072
 const mem=e.memory.buffer
 if(raw.length+offset>mem.byteLength)throw Error('剑阵数据超出缓存')
 new Uint8Array(mem,offset,raw.length).set(raw)
 const legacyCount=e.orderCheck(offset,raw.length)
 const count=Math.max(legacyCount,e.tellCount())
 if(!legacyCount||!e.tellCount()||count>9600)throw Error('剑阵数据损坏')
 const pose=new Float32Array(mem,e.orderView(),38)
 const values=new Float32Array(mem,e.orderRows(),count*16)
 const stats=new Int32Array(mem,e.orderCount(),6)
 const mesh=new T.InstancedMesh(fx.blade,fx.steel,count)
 mesh.count=0;mesh.frustumCulled=false;mesh.visible=false
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
 mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
 fx.root.add(mesh)
 register(mesh)
 const colors=mesh.instanceColor.array,m=mesh.instanceMatrix.array
 const eye=new T.Vector3(),basis=new T.Vector3()
 const put=(k,q)=>q.toArray(pose,3*k)
 const pins23=[1,5,6,8,9,10,22,41,42,43,55,72,74,75,77,78,79,80,83,87,91,102,106,107,111,118,119,120,121,125,126,127,128,132,134,136,137,139,141,142,146,147,149,151,152,154,156,157,161,162,165,166,169,170,173,180,183],guard23=new Float32Array(mem,e.bladePose23(),pins23.length*3)
 const mark23=new T.Vector3()
 return (p,foe)=>{
  const action=p.action
  mesh.count=0;mesh.visible=false
  audit.ranks=0
  if(action?.name!=='Storm'||action.t<15.49445||action.t>=19.667)return
  const t=action.t,heading=forward(p.yaw)
  const cam=fx.s.camera
  put(8,local(eye.setFromMatrixPosition(cam.matrixWorld)))
  put(9,local(basis.setFromMatrixColumn(cam.matrixWorld,2).negate()))
  put(10,local(basis.setFromMatrixColumn(cam.matrixWorld,0)))
  put(11,local(basis.setFromMatrixColumn(cam.matrixWorld,1)))
  pose[36]=1.065/cam.projectionMatrix.elements[0];pose[37]=1.065/cam.projectionMatrix.elements[5]
  for(let j23=0;j23<pins23.length;++j23){
   mark23.setFromMatrixPosition(p.rig.bones[pins23[j23]].matrixWorld)
   local(mark23).toArray(guard23,3*j23)
  }
  const n=e.setCeil(p.p.x,p.p.y,p.p.z,heading.x,heading.y,heading.z,t)
  if(n>count)throw Error('剑阵实例超出容量')
  if(__TEST__){audit.swarm=Array.from(stats);audit.maxRanks=Math.max(audit.maxRanks||0,n)}
  if(!n)return
  for(let i=0,k=0;i<n;i++,k+=16){
   m[k]=values[k];m[k+1]=values[k+1];m[k+2]=values[k+2];m[k+3]=0
   m[k+4]=values[k+3];m[k+5]=values[k+4];m[k+6]=values[k+5];m[k+7]=0
   m[k+8]=values[k+6];m[k+9]=values[k+7];m[k+10]=values[k+8];m[k+11]=0
   m[k+12]=values[k+9];m[k+13]=values[k+10];m[k+14]=values[k+11];m[k+15]=1
   const v=values[k+15],red=values[k+14]
   const gain=.72+v*.68
   colors[i*3]=gain+red*2
   colors[i*3+1]=gain*(1-red*.97)
   colors[i*3+2]=gain*(1-red*.96)
  }
  for(const q of [mesh.instanceMatrix,mesh.instanceColor]){
   q.clearUpdateRanges();q.addUpdateRange(0,n*q.itemSize);q.needsUpdate=true
  }
  mesh.count=n;mesh.visible=true;audit.ranks=n;audit.blades+=n
 }
}
