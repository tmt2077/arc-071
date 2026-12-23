import * as T from 'three'
import {v,clamp,mix,smooth} from './loader.js'

// World-space mesh paths sampled at 60 Hz. Distinct geometry and texture
// from the pale ground break. Only accepted damage can allocate a burst.
export async function clay108(fx,b){
 const [ref,base,normal]=b.data.clay108,raw=b.get(ref),bytes=raw.byteOffset%4?raw.slice():raw
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
 let offset=0
 function u(){const x=view.getUint32(offset,true);offset+=4;return x}
 function take(Ty,n){const q=new Ty(view.buffer,view.byteOffset+offset,n);offset+=q.byteLength;return q}
 if(u()!==0x38304d43)throw Error('Invalid contact set')
 const [map,normalMap]=await Promise.all([b.tex(base,true),b.tex(normal)])
 const mat=new T.MeshStandardMaterial({map,normalMap,roughness:1,metalness:0,side:T.DoubleSide})
 mat.color.setRGB(.661458,.580926,.465088)
 const capacity=88
 const models=Array.from({length:3},()=>{
  const n=u(),k=u()
  if(!n||n>1024||k>4096||k%3)throw Error('Invalid chip')
  const g=new T.BufferGeometry(),arr=new T.InterleavedBuffer(take(Float32Array,n*8),8)
  g.setAttribute('position',new T.InterleavedBufferAttribute(arr,3,0))
  g.setAttribute('normal',new T.InterleavedBufferAttribute(arr,3,3))
  g.setAttribute('uv',new T.InterleavedBufferAttribute(arr,2,6))
  g.setIndex(new T.BufferAttribute(take(Uint32Array,k),1))
  const m=new T.InstancedMesh(g,mat,capacity)
  m.frustumCulled=false;m.receiveShadow=true;m.count=0;m.visible=false
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);fx.root.add(m)
  return m
 })
 const sets=[15,30,40].map(n=>{
  if(u()!==n)throw Error('Invalid contact group')
  return Array.from({length:n},()=>{
   const tag=u(),frames=u()
   if(tag>2||frames>91||frames<2)throw Error('Invalid contact samples')
   return {tag,frames,data:take(Int16Array,frames*10)}
  })
 })
 if(offset!==bytes.length)throw Error('Incomplete contact set')
 const state={events:0,emitted:0,visible:0,landed:0,peak:0,latest:null}
 const pool=Array.from({length:capacity},()=>({track:null,anchor:v(),turn:new T.Quaternion(),stop:v(),rotation:new T.Quaternion(),size:v()}))
 const z=v(0,0,1),node=new T.Object3D(),q=node.quaternion,pos=node.position,size=node.scale
 let cursor=0,remainder=1,skip=0
 function reset(){
  for(const r of pool)r.track=null
  for(const m of models){m.count=0;m.visible=false}
  cursor=0;remainder=1;skip=0
  state.events=state.emitted=state.visible=state.landed=state.peak=0;state.latest=null
 }
 function strike(c,at,kind,power,terminal,ret){
  const enemy=c.e.p,from=c.p.p
  const stream=(kind===2||kind===3)&&power<60&&!terminal
  const group=ret||kind==='Heavy'||kind==='Riposte'||power>=60||kind===0?2:stream?0:1
  const set=sets[group]
  const a=Math.hypot(at.x-enemy.x,at.y-enemy.y)>16?Math.atan2(at.y-enemy.y,at.x-enemy.x):Math.atan2(from.y-enemy.y,from.x-enemy.x)
  const rapid=state.latest&&c.time-state.latest.t<.14
  const original=stream?5:rapid&&!terminal?Math.min(set.length,12):set.length
  // Carry rounding between bursts, including rapid hits with only five paths.
  const budget=original*2+remainder,previous=Math.floor(budget/3)
  const offset=skip,n=Math.floor((previous+1-offset)/2)
  skip=(offset+previous)%2
  remainder=budget%3
  const first=state.events*7%set.length
  state.events++;state.emitted+=n
  state.latest={t:c.time,at:at.toArray(),group,n,kind,terminal}
  for(let j=0;j<n;j++){
   const r=pool[cursor];cursor=(cursor+1)%capacity
   const sample=Math.floor((2*j+offset+.5)*original/previous)
   const path=set[(first+sample)%set.length],d=path.data
   const heading=Math.atan2(d[11]-d[1],d[10]-d[0])
   // Open the native cone while keeping each fragment on its original side.
   const spread=.39*Math.sin(heading)
   r.track=path;r.born=c.time;r.anchor.copy(at);r.turn.setFromAxisAngle(z,a+spread)
   r.ground=-1
  }
 }
 function update(c){
  if(!state.visible&&!state.events)return
  for(const m of models)m.count=0
  let visible=0
  for(const r of pool){
   if(!r.track)continue
   const {tag,frames,data}=r.track,m=models[tag],age=c.time-r.born
   const tc=Math.max(0,age*60),j=Math.min(frames-2,Math.floor(tc)),k=j*10,w=Math.min(1,tc-j)
   if(age<0||age>1.95||(r.ground>=0&&age-r.ground>=.39)){r.track=null;continue}
   if(r.ground<0){
    const val=i=>mix(data[k+i],data[k+i+10],w)
    pos.set(val(0),val(1),val(2)).multiplyScalar(.125)
    if(tc>frames-1){
     const d=tc-(frames-1)
     pos.x+=.125*d*(data[k+10]-data[k]);pos.y+=.125*d*(data[k+11]-data[k+1])
     pos.z+=.125*d*(data[k+12]-data[k+2])-980*(d/60)**2
    }
    pos.applyQuaternion(r.turn).add(r.anchor)
    q.set(val(3),val(4),val(5),val(6)).normalize().premultiply(r.turn)
    size.set(val(7),val(8),val(9)).multiplyScalar(1.5/16384)
    const floor=c.ground.floor(pos.x,pos.y)
    if(pos.z-floor<36&&data[k+12]<=data[k+2]){
     node.updateMatrix()
     const e=node.matrix.elements,verts=m.geometry.attributes.position.data.array
     let low=0
     for(let i=0;i<verts.length;i+=8)low=Math.min(low,e[2]*verts[i]+e[6]*verts[i+1]+e[10]*verts[i+2])
     if(pos.z+low<=floor){
      pos.z=floor-.74*low
      r.ground=age;r.stop.copy(pos);r.rotation.copy(q);r.size.copy(size);r.depth=-low
      state.landed++
     }
    }
   }else{
    const fade=smooth(age-r.ground,.115,.39)
    pos.copy(r.stop);pos.z-=fade*r.depth
    q.copy(r.rotation);size.copy(r.size).multiplyScalar(1-fade)
   }
   size.multiplyScalar(1-smooth(age,1.7,1.95))
   node.updateMatrix();m.setMatrixAt(m.count++,node.matrix);visible++
  }
  for(const m of models){m.visible=m.count>0;if(m.visible)m.instanceMatrix.needsUpdate=true}
  state.visible=visible;state.peak=Math.max(state.peak,visible)
 }
 return {reset,strike,update,state:__TEST__?state:null,prime(){
  for(const m of models){m.visible=true;m.count=1;m.setMatrixAt(0,new T.Matrix4())}
 }}
}
