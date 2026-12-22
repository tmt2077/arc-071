import * as T from 'three'
import {solver} from './secondary.js'
import source from './tresses.wasm'
const kernel=WebAssembly.compile(source)
export function guides(bank,head,rig){
 // Preserve the authored grip and overlaid skill poses. During unarmed travel
 // give the hanging fibres clearance along the actual carried attachment.
 const carry=rig.pins.weapon_root_ji??65
 if(carry!==65||rig.bones.length!==199)throw Error('挂点与源骨架不符')
 const turn=new T.Quaternion(),rot=new T.Quaternion()
 const travel={Idle:[16,0],Sprint:[32,7],Jog:[32,7],Step0:[39,4],Step1:[14,0],Step2:[14,0],Step3:[14,0],Step4:[18,0],Step5:[14,0],Step6:[18,3],Step7:[14,0],
  Left:[18,0],Right:[14,0],LeftBig:[16,3],RightBig:[16,0]}
 if(!rig.isOrbit)for(const [key,[a,b]]of Object.entries(travel)){
  const clip=rig.clips[key]
  turn.setFromEuler(new T.Euler(b*Math.PI/180,a*Math.PI/180,0,'XYZ'))
  for(let f=0;f<clip.n;f++){
   const j=f*clip.sz+carry*10+3
   rot.fromArray(clip.frames,j).multiply(turn).normalize().toArray(clip.frames,j)
  }
 }
 const texels=new Float32Array(213*32*4)
 const field=new T.DataTexture(texels,32,213,T.RGBAFormat,T.FloatType)
 field.minFilter=field.magFilter=T.NearestFilter;field.needsUpdate=true
 const inv=new T.Matrix4(),stats=rig.guideStats={peak:0,last:0,contacts:20,sourceContacts:17,curves:213,faults:0,steps:0}
 let simulate=()=>{}
 const ready=kernel.then(mod=>{
  const u=new WebAssembly.Instance(mod).exports
  const mem=u.memory.buffer,align=x=>(x+15)&~15
  let start=align(u.__heap_base.value)
  const reserve=n=>{const offset=start;start+=align(n*4);return new Float32Array(mem,offset,n)}
  const p=bank.get(bank.data.p,Float32Array),q=bank.get(bank.data.k,Float32Array)
  if(p.length!==213*16*10||q.length!==17*8)throw Error('发束数据与骨架不符')
  const nodes=reserve(p.length),bodies=reserve(q.length+24),joints=reserve(rig.bones.length*16)
  const frame=reserve(16),inverse=reserve(16),previous=reserve(213*16*18),out=reserve(texels.length)
  nodes.set(p);bodies.set(q)
  bodies.set([carry,0,0,-249,0,0,-214,10.7,carry,0,0,-214,0,0,-109,8.45,carry,0,0,-109,0,0,-15,7.15],q.length)
  const bones=[carry,...new Set(Array.from({length:17},(_,i)=>q[i*8]))]
  let last=-1
  const args=[nodes.byteOffset,bodies.byteOffset,joints.byteOffset,frame.byteOffset,inverse.byteOffset,previous.byteOffset,out.byteOffset,213,20]
  const run=solver(mod,u,'sweep',joints,inverse,[{state:previous,out,max:44,args}],(packet,offset)=>{
   const flex=packet[offset++]
   if(!(flex>=0&&flex<=44)){stats.faults++;last=-1}
   else{stats.steps++;stats.peak=Math.max(stats.peak,flex);stats.last=flex}
   texels.set(packet.subarray(offset));field.needsUpdate=true
  },rig.lockTiming={})
  simulate=(hero,t,dt,reset)=>{
   if(dt<=0){last=-1;return}
   for(let id of bones)joints.set(rig.bones[id].matrixWorld.elements,id*16)
   frame.set(head.matrixWorld.elements)
   inverse.set(inv.copy(head.matrixWorld).invert().elements)
   const snap=last<0||reset||last>t
   last=t
   run(dt,Math.sin(t*.91)+.38*Math.cos(2.71*t),Math.cos(t*1.62)+.44*Math.sin(3.21*t),hero.p.z,snap)
  }
 })
 return {field,ready,animate:(...a)=>simulate(...a)}
}
