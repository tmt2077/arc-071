import * as T from 'three'
import earlier from './earlier.json'
import skillLod from './skill-lod.json'
import {obtain,retireOld,cachedSources} from './sealed.js'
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
export class Bank{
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
  if(data.pos){pair.observe?.(data.pos,data.origin);return}
  requests.delete(data.id)
  if(data.retry)pair.resolve(data)
  else if(data.err)pair.reject(Object.assign(Error(data.err),{name:data.type||'Error'}))
  else pair.resolve(data.block)
 }
 worker.onerror=()=>{
  failure=Error('资源解包失败，请重新载入。')
  for(const task of requests.values())task.reject(failure)
  requests.clear()
 }
 return {
  async read(asset,key,source,observe,only=false){
   if(failure)throw failure
   const id=++serial
   return await new Promise((resolve,reject)=>{
    requests.set(id,{resolve,reject,observe})
    worker.postMessage({id,asset,key,source,only})
   })
  },
  async unpack(parts,allowRetry=true){
   if(failure)throw failure
   const id=++serial
   const block=await new Promise((resolve,reject)=>{
    requests.set(id,{resolve,reject})
    worker.postMessage({id,parts,allowRetry},parts)
   })
   if(block.retry){
    const fresh=inflater()
    try{return await fresh.unpack(block.retry,false)}
    finally{fresh.close()}
   }
   const b=new Bank(block)
   delete b.data.shuffle
   if(!b.data.lossless)return b
   return rebuild(b,(l,r,toc,sum)=>new Promise((resolve,reject)=>{
    if(failure)return reject(failure)
    const id=++serial
    requests.set(id,{resolve,reject})
    worker.postMessage({id,channels:[l,r,toc,sum]},[l.buffer,r.buffer,toc.buffer])
   }))
  },
  close(){worker.terminate()}
 }
}
const late=id=>id==='bo'||id==='t'||/^[bq]\d+$/.test(id)
const address=([id,n,v])=>new URL('data/'+id+'.bin?v='+v,document.baseURI).href
const sizeOf=list=>list.reduce((sum,item)=>sum+item[1],0)
const tick=()=>new Promise(requestAnimationFrame)
function prune(retain){
 if(window.__archive)return
 const live=new Set([...Object.values(catalogue).flat().map(address),...retain,address(skillLod.record)])
 for(const entry of Object.values(levels)){
  for(const part of [entry[1],entry[2]])if(part)live.add(address(part))
 }
 retireOld(live)
}
async function preview(key){
 // A still from the browser renderer, labeled only during the loading screen.
 // It is not a gameplay frame and can fail without blocking entry.
 const asset=catalogue.cv?.[0]
 if(!asset)return
 const [id]=asset
 let src
 try{
  const plain=await obtain(asset,key,address(asset),window.__archive?.[id])
  if(window.__archive)delete window.__archive[id]
  if($('loadArt').hidden)return
  src=URL.createObjectURL(new Blob([plain],{type:'image/jpeg'}))
  const img=$('still')
  img.src=src
  await img.decode()
  if(!$('loadArt').hidden){img.style.opacity='1';$('stillTag').hidden=false}
 }catch{}finally{if(src)URL.revokeObjectURL(src)}
}
export async function load(token,status,raw,onFetched,onStage){
 const groups=Object.fromEntries(Object.entries(catalogue).filter(([id])=>raw?id!=='t'&&id!=='at':!id.startsWith('q')&&id!=='aq'))
 delete groups.cv
 if(window.__archive)for(const [id,series] of Object.entries(catalogue))if(id!=='cv'&&!(id in groups))for(const [key] of series)delete window.__archive[key]
 if(!crypto.subtle)throw Error('请使用安全的 HTTPS 页面或离线包')
 if(!/^[\w-]{43}$/.test(token))throw Error('请打开完整的审阅链接')
 const key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(token.replace(/-/g,'+').replace(/_/g,'/')+'='),x=>x.charCodeAt(0)),'AES-GCM',false,['decrypt'])
 preview(key)
 // Warm machines and self-contained archives go straight to the originals.
 // A first visit can prime every spell shader with the same masks at lower mips.
 const disk=window.__archive?new Set():await cachedSources()
 const full=catalogue.mm
 const useMip=!window.__archive&&full.map(a=>a[2]).join(':')===skillLod.stamp&&!full.every(a=>disk.has(address(a)))
 if(useMip)groups.mm=[skillLod.record]
 const first=Object.keys(groups).filter(k=>!late(k))
 const priority=['t','q1','q5','b0','b63','b1','q0','q2','b2','bo','b3','q3','q4','q6','q7','q8','q9','q10','q11','q12']
 const order=k=>priority.includes(k)?priority.indexOf(k):k[0]==='b'?20+(+k.slice(1)):50+(+k.slice(1))
 const more=Object.keys(groups).filter(late).sort((a,b)=>order(a)-order(b))
 if(useMip){groups.fullMasks=full;more.unshift('fullMasks')}
 // Overlap terrain, rig and shadow inputs with the last heavy mesh and VFX banks.
 const early=['s','k','l','o','dp92','lv','d','f','x','r','p','u','c','j','aq','at','qf'].filter(k=>groups[k])
 const rank=k=>early.includes(k)?early.indexOf(k):k==='mm'?20:k==='g'?21:22
 first.sort((a,b)=>rank(a)-rank(b))
 let scheduled=false
 function assembled(k,b){
  all.set(k,b)
  if(!scheduled&&early.every(name=>all.has(name))){
   scheduled=true
   onStage(key)
  }
  groupsReady++;progress(true)
 }
 const arr=first.flatMap(id=>groups[id])
 let total=sizeOf(arr)
 const stats={first:total,late:sizeOf(more.flatMap(k=>groups[k])),started:performance.now(),firstEnd:0,finish:0,
  disk:0,web:0,inline:0,fromDisk:0,layers:0,received:0,count:more.length,applied:0,failed:[],ready:false}
 const retained=new Set()
 const seen=new Map()
 let lastPaint=-100,groupsReady=0,totalRead=0,firstDone=false,notify=null,lastWeb=0,lastSample=stats.started,speed=0
 const progress=(force=false)=>{
  const time=performance.now()
  if(!force&&time-lastPaint<95)return
  lastPaint=time
  if(firstDone){
   stats.received=Math.max(0,totalRead-total)
   notify?.(stats)
   return
  }
  const hint=$('transferNote')
  if(totalRead===total)hint.textContent='首批场景已载入'
  else if(time-lastSample>670){
   const rate=(stats.web-lastWeb)*1000/(time-lastSample)/1048576
   lastWeb=stats.web;lastSample=time
   speed=speed>.001?speed*.54+rate*.46:rate
   hint.textContent=(stats.inline?'读取离线包':stats.disk>stats.web?'读取本机缓存':speed>.05?'下载 '+speed.toFixed(1)+' MiB/s':'正在连接')+'　·　高清细节将在入殿后继续加载'
  }
  const label=totalRead===total?'正在还原光影':'载入场景 · '+Math.floor(totalRead/1048576)+' / '+Math.ceil(total/1048576)+' MiB'
  status(.78*totalRead/total+.07*groupsReady/first.length,label)
 }
 const workers=[inflater(),inflater()]
 let serial=0
 const inflate=parts=>workers[(serial++)%workers.length].unpack(parts)
 const transport=window.__archive?null:inflater()
 const close=()=>{transport?.close();workers.forEach(w=>w.close())}
 let firstVerified=false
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
   if(transport){
    try{return await transport.read(asset,key,address(asset),observe)}
    catch(e){
     // Retry an isolated worker failure with the same authenticated reader.
     // A rejected initial record still terminates the load immediately.
     if(e.name!=='DataCloneError'&&e.name!=='SecurityError'&&!(firstVerified&&e.name==='OperationError'))throw e
    }
   }
   const result=await obtain(asset,key,address(asset),window.__archive?.[id],observe)
   if(window.__archive)delete window.__archive[id]
   return result
  }catch(e){
   if(e.name==='OperationError')throw Error(firstVerified?'资源校验失败，请重新载入。':'无法解锁，请核对审阅链接。')
   throw Error('资源载入失败，请检查网络后重试。')
  }
 }
 async function fullMasks(){
  const blocks=[]
  await queue(full,3,async(item,i)=>{blocks[i]=await fetchOne(item)})
  return inflate(blocks)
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
   if(k==='mm'&&useMip){
    // A CDN still serving the previous catalog must not block the game.
    try{
     const bytes=await fetchOne(entry)
     assembled(k,await inflate([bytes]))
    }catch{
     const saved=sizeOf(full)
     total+=saved-entry[1]+(seen.get(id)||0)
     stats.first=total;stats.late-=saved;stats.count--
     more.shift()
     assembled(k,await fullMasks())
    }
    return
   }
   parts[id]=await fetchOne(entry)
   if(--remaining[k])return
   const blocks=groups[k].map(([id])=>parts[id])
   for(const [id]of groups[k])delete parts[id]
   jobs.push(inflate(blocks).then(b=>{
    assembled(k,b)
   }).catch(e=>{if(__TEST__)console.warn('unpack',k,e.message);failure=e}))
  }
  await submit(gate)
  firstVerified=true
  // A previous lossless encoding is still useful on returning computers. Only
  // use complete sets from this origin. Never ask the server for old revisions.
  const bypass=new Set()
  async function restorePrevious(k,series){
   let b,amount=0
   try{
    const blocks=[]
    await queue(series,3,async (item,i)=>{
     blocks[i]=await transport.read(item,key,address(item),null,true)
    })
    b=await inflate(blocks)
    for(const item of series)retained.add(address(item))
    amount=sizeOf(series)
   }catch{
    // A private window, eviction or damaged block must not block the current release.
    const blocks=[]
    await queue(groups[k],3,async (item,i)=>{blocks[i]=await fetchOne(item)})
    b=await inflate(blocks)
   }
   if(amount){
    totalRead+=sizeOf(groups[k]);stats.disk+=amount;stats.reused=(stats.reused||0)+1
   }
   assembled(k,b)
  }
  for(const [k,series]of Object.entries(earlier)){
   if(!groups[k]||groups[k].includes(gate)||groups[k].every(a=>disk.has(address(a)))||!series.every(a=>disk.has(address(a))))continue
   bypass.add(k)
   jobs.push(restorePrevious(k,series).catch(e=>{failure=e}))
  }
  // A partial prior visit can leave all seven slots busy reading local
  // blocks. Keep the missing early banks in flight independently. The
  // inventory is a hint only: fetchOne authenticates every block and can
  // refetch a stale or evicted entry. Inline archives never use the network.
  const local=[],network=[]
  for(const item of arr){
   if(item===gate||bypass.has(owners[item[0]]))continue
   ;(window.__archive||disk.has(address(item))?local:network).push(item)
  }
  const lanes=navigator.connection?.saveData?4:navigator.hardwareConcurrency>=8?10:7
  await Promise.all([
   queue(local,network.length?3:7,submit),
   queue(network,lanes,submit)
  ])
  if(failure)throw failure
  // The optional combat audio and alternate moveset can now use the
  // connection while CPU decode, texture uploads and shader warmup run.
  onFetched?.(key,total)
  await Promise.all(jobs)
  if(failure)throw failure
  if(groupsReady!==first.length)throw Error('场景数据未齐，请重新载入。')
 }
 try{await boot()}catch(e){close();throw e}
 firstDone=true
 stats.fromDisk=stats.disk;stats.firstEnd=performance.now()
 // Start the full originals during scene assembly. An early completion can
 // bypass texture promotion entirely. Leave late or failed jobs to refine.
 let staged=null
 if(more[0]==='fullMasks'){
  stats.skillMasks='preview'
  staged=fullMasks().then(bank=>{
   if(all.has('mm'))all.set('mm',bank)
   return bank
  }).catch(()=>null)
 }else stats.skillMasks='original'
 async function refine(s,actor,update){
  notify=update
  let remaining=more
  async function apply(k){
   if(k==='fullMasks'){
    const bank=await staged||await fullMasks()
    staged=null
    await s.restoreMasks(bank)
    stats.skillMasks='original'
    stats.applied++;progress(true)
    return
   }
   const blocks=[]
   await queue(groups[k],3,async (item,i)=>{blocks[i]=await fetchOne(item)})
   if(s.busy103)await tick()
   const bank=await inflate(blocks)
   await tick()
   if(k[0]==='q'||k==='t')await actor.promote(k,bank,s.renderer)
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
   while(s.sheets.settling()&&!(s.renderer.native?s.renderer.isLost():s.renderer.getContext().isContextLost())){
    const q=s.sheets.stats
    stats.layers=q.upgraded/Math.max(1,q.delivered)
    progress()
    await tick()
   }
   stats.layers=1
   if(s.sheets.stats.left)stats.failed.push('surface')
   else stats.ready=true
   prune(retained)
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

