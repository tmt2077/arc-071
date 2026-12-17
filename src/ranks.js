import * as T from 'three'
import {forward,local,v} from './loader.js'

// The first two groups detach at their spawn. The recall group stays on the
// elevated weapon socket and the fourth group follows the reverse shot.
// The last two registers share a source emitter at distinct scene anchors.
export function connectRanks(fx,b,e,audit){
 const raw=b.get(b.data.ranks),offset=e.__heap_base.value+131072
 const mem=e.memory.buffer
 if(raw.length+offset>mem.byteLength)throw Error('剑阵数据超出缓存')
 new Uint8Array(mem,offset,raw.length).set(raw)
 const count=e.orderCheck(offset,raw.length)
 if(!count)throw Error('剑阵数据损坏')
 const pose=new Float32Array(mem,e.orderView(),38)
 const values=new Float32Array(mem,e.orderRows(),count*16)
 const stats=new Int32Array(mem,e.orderCount(),6)
 const mesh=new T.InstancedMesh(fx.blade,fx.steel,count)
 mesh.count=0;mesh.frustumCulled=false;mesh.visible=false
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
 mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
 fx.root.add(mesh)
 const colors=mesh.instanceColor.array,m=mesh.instanceMatrix.array
 const eye=new T.Vector3(),basis=new T.Vector3()
 const state={owner:null,low:null,high:null,shot:null,prev:-1}
 const put=(k,q)=>q.toArray(pose,3*k)
 return (p,foe)=>{
  const action=p.action
  mesh.count=0;mesh.visible=false
  audit.ranks=0
  if(action?.name!=='Storm'){state.owner=null;return}
  const t=action.t
  if(state.owner!==action||state.prev>t){
   state.owner=action;state.low=state.high=state.shot=null
  }
  state.prev=t
  if(t<1.6607373||t>=10.238)return
  const heading=forward(p.yaw)
  const root=()=>v().setFromMatrixPosition(p.rig.bones[0].matrixWorld)
  const latch=h=>({origin:local(root()).add(v(0,0,h)),heading:heading.clone()})
  if(!state.low&&t>=1.7411995)state.low=latch(1200)
  if(!state.high)state.high=latch(3500)
  if(state.low){put(0,state.low.origin);put(4,state.low.heading)}
  put(1,state.high.origin);put(5,state.high.heading)
  const back=p.rig.pin('a7'),pitch=p.rig.pins.a7[4]*(Math.PI/180)
  put(2,back);put(6,heading.clone().multiplyScalar(Math.cos(pitch)).setZ(Math.sin(pitch)))
  if(t>=8.267621&&!state.shot){
   const src=foe.rig.pin('sternum')
   const dir=back.clone().sub(src).normalize()
   state.shot={origin:src.addScaledVector(dir,-5801.2744),dir}
  }
  if(state.shot){put(3,state.shot.origin);put(7,state.shot.dir)}
  const cam=fx.s.camera
  put(8,local(eye.setFromMatrixPosition(cam.matrixWorld)))
  put(9,local(basis.setFromMatrixColumn(cam.matrixWorld,2).negate()))
  put(10,local(basis.setFromMatrixColumn(cam.matrixWorld,0)))
  put(11,local(basis.setFromMatrixColumn(cam.matrixWorld,1)))
  pose[36]=1.065/cam.projectionMatrix.elements[0];pose[37]=1.065/cam.projectionMatrix.elements[5]
  const n=e.orders(offset,t)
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
