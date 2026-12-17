import * as T from 'three'
import {solver} from './secondary.js'
import code from './fabric.wasm'
import {all} from './loader.js'

const program=WebAssembly.compile(code)
const round=x=>(x+15)&~15
export function clothAttributes(g){
 const n=g.attributes.position.count
 const attributes=new T.InterleavedBuffer(new Float32Array(6*n),6).setUsage(T.DynamicDrawUsage)
 g.setAttribute('weave',new T.InterleavedBufferAttribute(attributes,3,0))
 g.setAttribute('fold',new T.InterleavedBufferAttribute(attributes,3,3))
}
export async function wardrobe(rig){
 const bank=all.get('u'),table=bank.data.cloth[+rig.foe]
 const module=await program,{exports:e}=await WebAssembly.instantiate(module)
 const buffer=e.memory.buffer
 let addr=round(e.__heap_base.value)
 function alloc(n){
  const ptr=addr;addr+=round(n*4)
  if(addr>buffer.byteLength)throw Error('布料缓存不足')
  return new Float32Array(buffer,ptr,n)
 }
 const joints=rig.bones.length,matrices=alloc(joints*16),transforms=alloc(joints*16),inv=alloc(16)
 const records=table.map(([start,size,n,key])=>{
  const source=bank.get(key,Float32Array),data=alloc(source.length)
  if(source[0]!==n||source[4]!==size||source[3]>20)throw Error('布料顶点对应关系异常')
  data.set(source)
  return {start,size,n,data,state:alloc(n*24),out:alloc(size*6)}
 })
 let coupling=null
 if(!rig.foe){
  const data=bank.get(bank.data.lining,Float32Array),guide=alloc(data.length)
  if(guide.length!==6694||data[0]!==875||data[1]!==613||records.map(q=>q.n).join('/')!=='1075/333/224/544/531')throw Error('衣摆约束数据异常')
  guide.set(data)
  const [,a,b,c,d]=records
  coupling=[inv,guide,a.data,a.state,a.out,b.data,b.state,b.out,c.state,d.state].map(view=>view.byteOffset)
 }
 const bufferAttr=rig.body.geometry.attributes.weave.data
 const inverse=new T.Matrix4()
 let first=true
 rig.clothStats=records.map(({size,n})=>({vertices:size,n,peak:0,last:0}))
 const batch=records.map(({data,state,out})=>({state,out,max:155,args:[matrices.byteOffset,transforms.byteOffset,inv.byteOffset,data.byteOffset,state.byteOffset,out.byteOffset]}))
 const run=solver(module,e,'advance',matrices,inv,batch,(packet,offset)=>{
  bufferAttr.clearUpdateRanges()
  for(let i=0;i<records.length;i++){
   const {start,size}=records[i],amount=packet[offset++]
   const stats=rig.clothStats[i]
   if(amount>=0&&amount<=155){
    stats.last=amount;stats.peak=Math.max(stats.peak,amount)
   }else stats.faults=(stats.faults||0)+1
   bufferAttr.array.set(packet.subarray(offset,offset+size*6),start*6)
   bufferAttr.addUpdateRange(start*6,size*6)
   offset+=size*6
  }
  bufferAttr.needsUpdate=true
 },rig.fabricTiming={},coupling)
 rig.fabric=(u,t,dt,reset)=>{
  if(dt<=0){first=true;return}
  const body=rig.body
  body.skeleton.update()
  matrices.set(body.skeleton.boneMatrices.subarray(0,joints*16))
  for(let i=0;i<joints;i++)transforms.set(rig.bones[i].matrixWorld.elements,i*16)
  inverse.copy(body.matrixWorld).invert().toArray(inv)
  const wind=Math.sin(t*.91)+.38*Math.cos(t*2.71)
  run(dt,wind,u.p.z,body.scale.x,first||reset)
  first=false
 }
}
