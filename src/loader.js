import * as T from 'three'
import {obtain,retireOld} from './sealed.js'
import levels from './levels.json'
import {rebuild} from './transfer.js'
import catalogue from './records.json'

export const $=id=>document.getElementById(id)
export const clamp=(n,l=0,h=1)=>Math.max(l,Math.min(n,h))
export const mix=(x,y,w)=>x+(y-x)*w
export const smooth=(x,a,b)=>{let t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
export const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
export const view=p=>v(p.y,p.z,-p.x)
export const local=p=>v(-p.z,p.x,p.y)
export const forward=a=>v(Math.cos(a),Math.sin(a),0)
export const angle=a=>Math.atan2(Math.sin(a),Math.cos(a))
export const rad=Math.PI/180
export const damp=(speed,dt)=>1-Math.exp(-speed*dt)
let halfLut
export function half(arr){
 if(!halfLut){
  halfLut=new Float32Array(65536)
  for(let i=0;i<65536;i++)halfLut[i]=T.DataUtils.fromHalfFloat(i)
 }
 const out=new Float32Array(arr.length)
 for(let i=0;i<arr.length;i++)out[i]=halfLut[arr[i]]
 return out
}
export const all=new Map()
class Bank{
 constructor(buf){
  let n=new DataView(buf).getUint32(0,true)
  this.o=4+n;this.buf=buf;this.data=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n)))
 }
 get([a,b],type=Uint8Array){return new type(this.buf,this.o+a,b/type.BYTES_PER_ELEMENT)}
 async image(ref){
  return await createImageBitmap(new Blob([this.get(ref)],{type:'image/webp'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'})
 }
 async tex(ref,c=false){
  if(!ref)return null
  let t=new T.Texture(await this.image(ref))
  if(c)t.colorSpace=T.SRGBColorSpace
  t.wrapS=t.wrapT=T.RepeatWrapping;t.flipY=false;t.anisotropy=4;t.needsUpdate=true
  return t
 }
}
export async function queue(items,count,act){
 let i=0
 await Promise.all(Array.from({length:count},async()=>{while(i<items.length){let j=i++;await act(items[j],j)}}))
}
function inflater(){
 const src=URL.createObjectURL(new Blob([__UNCORK__],{type:'text/javascript'}))
 const worker=new Worker(src)
 URL.revokeObjectURL(src)
 const requests=new Map()
 let serial=0,failure=null
 worker.onmessage=({data})=>{
  const pair=requests.get(data.id)
  if(!pair)return
  requests.delete(data.id)
  if(data.err)pair.reject(Error(data.err))
  else pair.resolve(data.block)
 }
 worker.onerror=()=>{
  failure=Error('资源解包失败，请重新载入。')
  for(const task of requests.values())task.reject(failure)
  requests.clear()
 }
 return {
  async unpack(parts){
   if(failure)throw failure
   const id=++serial
   const block=await new Promise((resolve,reject)=>{
    requests.set(id,{resolve,reject})
    worker.postMessage({id,parts},parts)
   })
   const b=new Bank(block)
   delete b.data.shuffle
   return b.data.lossless?await rebuild(b):b
  },
  close(){worker.terminate()}
 }
}
const late=id=>id==='bo'||/^[bq]\d+$/.test(id)
const address=([id,n,v])=>new URL('data/'+id+'.bin?v='+v,document.baseURI).href
const sizeOf=list=>list.reduce((sum,item)=>sum+item[1],0)
const tick=()=>new Promise(requestAnimationFrame)
function prune(){
 if(window.__archive)return
 const live=new Set(Object.values(catalogue).flat().map(address))
 for(const entry of Object.values(levels)){
  for(const part of [entry[1],entry[2]])if(part)live.add(address(part))
 }
 retireOld(live)
}
export async function load(token,status,raw){
 const groups=Object.fromEntries(Object.entries(catalogue).filter(([id])=>raw?id!=='t':!id.startsWith('q')&&id!=='aq'))
 if(window.__archive)for(const [id,series] of Object.entries(catalogue))if(!(id in groups))for(const [key] of series)delete window.__archive[key]
 if(!crypto.subtle)throw Error('请使用安全的 HTTPS 页面或离线包')
 if(!/^[\w-]{43}$/.test(token))throw Error('请打开完整的审阅链接')
 const key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(token.replace(/-/g,'+').replace(/_/g,'/')+'='),x=>x.charCodeAt(0)),'AES-GCM',false,['decrypt'])
 const first=Object.keys(groups).filter(k=>!late(k))
 const priority=['q1','q5','b0','b1','q0','q2','b2','bo','b3','q3','q4','q6','q7','q8','q9','q10','q11','q12']
 const order=k=>priority.includes(k)?priority.indexOf(k):k[0]==='b'?20+(+k.slice(1)):50+(+k.slice(1))
 const more=Object.keys(groups).filter(late).sort((a,b)=>order(a)-order(b))
 const arr=first.flatMap(id=>groups[id]),total=sizeOf(arr)
 const stats={first:total,late:sizeOf(more.flatMap(k=>groups[k])),started:performance.now(),firstEnd:0,finish:0,
  disk:0,web:0,inline:0,fromDisk:0,received:0,count:more.length,applied:0,failed:[],ready:false}
 const seen=new Map()
 let lastPaint=-100,groupsReady=0,totalRead=0,firstDone=false,notify=null
 const progress=(force=false)=>{
  const time=performance.now()
  if(!force&&time-lastPaint<95)return
  lastPaint=time
  if(firstDone){
   stats.received=Math.max(0,totalRead-total)
   notify?.(stats)
   return
  }
  const label=totalRead===total?'正在还原光影':'载入场景 · '+Math.floor(totalRead/1048576)+' / '+Math.ceil(total/1048576)+' MiB'
  status(.78*totalRead/total+.07*groupsReady/first.length,label)
 }
 const workers=[inflater(),inflater()]
 let serial=0
 const inflate=parts=>workers[(serial++)%workers.length].unpack(parts)
 const close=()=>workers.forEach(w=>w.close())
 async function fetchOne(asset){
  const [id,n]=asset
  const observe=(pos,source)=>{
   const prev=seen.get(id)||0
   if(pos<=prev)return
   seen.set(id,pos)
   totalRead+=pos-prev;stats[source]+=pos-prev
   progress()
  }
  try{
   const result=await obtain(asset,key,address(asset),window.__archive?.[id],observe)
   if(window.__archive)delete window.__archive[id]
   return result
  }catch(e){
   if(e.name==='OperationError')throw Error('无法解锁，请核对审阅链接。')
   throw Error('资源载入失败，请检查网络后重试。')
  }
 }
 // Verify access before fetching the rest. Decode in parallel with transport.
 async function boot(){
  const gate=arr.reduce((a,b)=>b[1]<a[1]?b:a)
  const parts={},jobs=[],remaining={},owners={}
  for(const k of first){
   remaining[k]=groups[k].length
   for(const [id]of groups[k])owners[id]=k
  }
  let failure=null
  async function submit(entry){
   if(failure)throw failure
   const id=entry[0],k=owners[id]
   parts[id]=await fetchOne(entry)
   if(--remaining[k])return
   const blocks=groups[k].map(([id])=>parts[id])
   for(const [id]of groups[k])delete parts[id]
   jobs.push(inflate(blocks).then(b=>{
    all.set(k,b);groupsReady++;progress(true)
   }).catch(e=>{failure=e}))
  }
  await submit(gate)
  await queue(arr.filter(x=>x!==gate),7,submit)
  await Promise.all(jobs)
  if(failure)throw failure
  if(groupsReady!==first.length)throw Error('场景数据未齐，请重新载入。')
 }
 try{await boot()}catch(e){close();throw e}
 firstDone=true
 stats.fromDisk=stats.disk;stats.firstEnd=performance.now()
 async function refine(s,actor,update){
  notify=update
  let remaining=more
  async function apply(k){
   const blocks=[]
   await queue(groups[k],3,async (item,i)=>{blocks[i]=await fetchOne(item)})
   const bank=await inflate(blocks)
   await tick()
   if(k[0]==='q')await actor.promote(k,bank,s.renderer)
   else if(k==='bo')await s.illumination.promote(bank,s.renderer)
   else s.sheets.receive(bank)
   stats.applied++;progress(true)
  }
  for(let attempt=0;remaining.length&&attempt<3;attempt++){
   const failed=[]
   if(attempt)await new Promise(resolve=>setTimeout(resolve,attempt*2800))
   await queue(remaining,2,async id=>{
    try{await apply(id)}
    catch(error){
     if(__TEST__)console.warn('detail',id,error)
     failed.push(id)
    }
   })
   remaining=failed
  }
  close()
  stats.failed=remaining
  if(!remaining.length){
   // Wait for texture swaps that are relevant to the current view.
   while(s.sheets.settling()&&!s.renderer.getContext().isContextLost())await tick()
   if(s.sheets.stats.left)stats.failed.push('surface')
   else stats.ready=true
   prune()
  }
  stats.finish=performance.now()
  progress(true)
 }
 return {key,stats,refine}
}
export function geometry(b,o,skin=false){
 const g=new T.BufferGeometry(),q=b.get(o.p,Uint16Array)
 const pos=new Float32Array(q.length)
 for(let i=0;i<q.length;i++)pos[i]=o.low[i%3]+o.size[i%3]*(q[i]/65535)
 g.setAttribute('position',new T.BufferAttribute(pos,3))
 g.setAttribute('normal',new T.BufferAttribute(b.get(o.n,Int8Array),3,true))
 g.setAttribute('uv',new T.BufferAttribute(half(b.get(o.uv,Uint16Array)),2))
 if(skin){
  g.setAttribute('extraSkin',new T.BufferAttribute(b.get(o.extra,Uint16Array),4))
  g.setAttribute('skinIndex',new T.BufferAttribute(b.get(o.idx),4))
  g.setAttribute('skinWeight',new T.BufferAttribute(b.get(o.w,Uint16Array),4,true))
 }
 const size=o.parts.reduce((n,[slot,ref])=>n+ref[1]/4,0)
 const indices=q.length<=65535*3?new Uint16Array(size):new Uint32Array(size)
 let offset=0
 for(let [slot,id] of o.parts){
  let prev=0,a=b.get(id,Int32Array)
  g.addGroup(offset,a.length,slot)
  for(let i=0;i<a.length;i++)indices[offset++]=prev+=a[i]
 }
 g.setIndex(new T.BufferAttribute(indices,1));g.computeBoundingSphere()
 return g
}

