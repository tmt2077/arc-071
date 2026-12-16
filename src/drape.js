import * as T from 'three'
import code from './fabric.wasm'
import {all} from './loader.js'

const program=WebAssembly.compile(code)
const round=x=>(x+15)&~15
export function clothAttributes(g){
 const n=g.attributes.position.count
 for(const key of ['weave','fold'])g.setAttribute(key,new T.BufferAttribute(new Float32Array(3*n),3).setUsage(T.DynamicDrawUsage))
}
export async function wardrobe(rig){
 const bank=all.get('u'),table=bank.data.cloth[+rig.foe]
 const {exports:e}=await WebAssembly.instantiate(await program)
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
 const {weave,fold}=rig.body.geometry.attributes
 const inverse=new T.Matrix4()
 let first=true
 rig.clothStats=records.map(({size,n})=>({vertices:size,n,peak:0,last:0}))
 rig.fabric=(u,t,dt,reset)=>{
  if(dt<=0){first=true;return}
  const body=rig.body
  body.skeleton.update()
  matrices.set(body.skeleton.boneMatrices.subarray(0,joints*16))
  for(let i=0;i<joints;i++)transforms.set(rig.bones[i].matrixWorld.elements,i*16)
  inverse.copy(body.matrixWorld).invert().toArray(inv)
  weave.clearUpdateRanges();fold.clearUpdateRanges()
  const wind=Math.sin(t*.91)+.38*Math.cos(t*2.71)
  for(let i=0;i<records.length;i++){
   const {start,size,data,state,out}=records[i]
   const amount=e.advance(matrices.byteOffset,transforms.byteOffset,inv.byteOffset,data.byteOffset,state.byteOffset,out.byteOffset,dt,wind,u.p.z,body.scale.x,+(first||reset))
   const stats=rig.clothStats[i]
   stats.last=amount;stats.peak=Math.max(stats.peak,amount)
   if(!Number.isFinite(amount)||amount>155){
    state.fill(0);out.fill(0);stats.faults=(stats.faults||0)+1
   }
   const shift=weave.array,norm=fold.array
   for(let j=0,k=start*3;j<size*6;j+=6,k+=3){
    shift[k]=out[j];shift[k+1]=out[j+1];shift[k+2]=out[j+2]
    norm[k]=out[j+3];norm[k+1]=out[j+4];norm[k+2]=out[j+5]
   }
   weave.addUpdateRange(start*3,size*3);fold.addUpdateRange(start*3,size*3)
  }
  first=false;weave.needsUpdate=fold.needsUpdate=true
 }
}
