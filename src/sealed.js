// Persist only authenticated ciphertext. The link secret and clear data never
// enter the persistent cache. Cache Storage is optional on file:// and private tabs.
const namespace='arc-071.sealed.1'
let opening
const pause=delay=>new Promise(resolve=>setTimeout(resolve,delay))
async function disk(){
 if(!globalThis.caches)return null
 if(!opening)opening=caches.open(namespace).catch(()=>null)
 return opening
}
export async function cachedSources(){
  try{
   const store=await disk()
   if(store)return new Set((await store.keys()).map(req=>req.url))
  }catch{}
  return new Set()
}
export async function retireOld(valid){
 try{
  const store=await disk()
  if(!store)return
  const list=await store.keys()
  const home=new URL('data/',document.baseURI).href
  for(const req of list){
   if(!req.url.startsWith(home)||valid.has(req.url))continue
   await store.delete(req)
  }
 }catch{}
}
export async function obtain(asset,key,source,inline,progress=null,cacheOnly=false,options=null){
 const [id,n]=asset
 const unpack=bytes=>crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:new TextEncoder().encode(id)},key,bytes.subarray(12))
 if(inline!=null){
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(inline):Uint8Array.from(atob(inline),c=>c.charCodeAt(0))
  if(bytes.length!==n)throw Error('离线数据不完整')
  const plain=await unpack(bytes)
  progress?.(n,'inline')
  return plain
 }
 const store=await disk().catch(()=>null)
 if(store){
  try{
   const hit=await store.match(source)
   if(hit){
    const bytes=new Uint8Array(await hit.arrayBuffer())
    if(bytes.length===n){
     const plain=await unpack(bytes)
     progress?.(n,'disk')
     return plain
    }
   }
  }catch{}
 }
 if(cacheOnly)throw Error('Missing cached revision')
 let last
 for(let attempt=0;attempt<3;attempt++){
  try{
   const target=attempt?(options?.fallback||source)+'&retry='+attempt:source
   const timeout=AbortSignal.timeout(options?.timeout||110000)
   const signal=options?.signal&&AbortSignal.any?AbortSignal.any([timeout,options.signal]):timeout
   const res=await fetch(target,{cache:attempt?'reload':store?'no-store':'force-cache',signal,referrerPolicy:'no-referrer'})
   if(!res.ok)throw Error('HTTP '+res.status)
   let bytes
   if(progress&&res.body){
    const input=res.body.getReader()
    bytes=new Uint8Array(n)
    let pos=0
    for(;;){
     const {value,done}=await input.read()
     if(done)break
     if(pos+value.length>n){await input.cancel();throw Error('length')}
     bytes.set(value,pos);pos+=value.length;progress(pos,'web')
    }
    if(pos!==n)throw Error('length')
   }else{
    bytes=new Uint8Array(await res.arrayBuffer())
    if(bytes.length!==n)throw Error('length')
   }
   // A CDN may briefly serve another release under a reused path.
   // Reject a stale but otherwise authentic record before caching it.
   const signature=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
   const digest=Array.from(signature.slice(0,6),n=>n.toString(16).padStart(2,'0')).join('')
   if(!digest.startsWith(asset[2]))throw Error('revision mismatch')
   const plain=await unpack(bytes)
   if(store){
    const entry=new Response(bytes,{headers:{'Content-Type':'application/octet-stream','Content-Length':String(n)}})
    store.put(source,entry).catch(()=>{})
   }
   return plain
  }catch(error){
   if(options?.signal?.aborted)throw options.signal.reason
   last=error
   if(error.name==='OperationError')throw error
   if(attempt<2)await pause((attempt+1)*530)
  }
 }
 throw last||Error('network')
}
