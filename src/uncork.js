import {obtain} from './sealed.js'
import {expand} from './expand.js'
import {undoBlocks} from './transfer.js'
import {MeshoptDecoder as codec} from 'meshoptimizer/decoder'

// The transfer stream stores one absolute value per lighting anchor followed by
// signed residuals, never a replacement for the actual surface vertex or UV.
function anchored(bytes,count,lanes,width,markers,map,mode){
 const N=markers.length,W=count-N
 const stride=lanes*width,cut=N*stride
 const Typed=width===1?Uint8Array:Uint16Array
 const src=bytes.slice()
 const sub=(mode-8)>>1
 if(sub)restore(src,[[0,cut,lanes,width,sub]])
 if(mode&1)restore(src,[[cut,W*stride,lanes,width,2]])
 const a=new Typed(src.buffer,0,count*lanes),output=new Typed(bytes.buffer,bytes.byteOffset,count*lanes)
 const marked=new Uint8Array(count)
 for(let j=0;j<N;j++)marked[markers[j]]=1
 for(let i=0,k=cut/width;i<count;i++){
  const offset=map[i]*lanes,dest=i*lanes
  if(marked[i]){
   for(let t=0;t<lanes;t++)output[dest+t]=a[offset+t]
  }else for(let t=0;t<lanes;t++)output[dest+t]=a[offset+t]+a[k++]
 }
}
async function decodeMesh(bank,meta){
 await codec.ready
 const read=([a,n],Type=Uint8Array)=>new Type(bank.buffer,bank.byteOffset+a,n/Type.BYTES_PER_ELEMENT)
 for(const [idx,P,N,U,encoded]of meta.packing){
  const e=meta.g[idx],vertices=e.p[1]/6
  const markers=e.anchor&&read(e.anchor,Uint32Array)
  const map=e.relay&&read(e.relay,markers.length>65535?Uint32Array:Uint16Array)
  for(const [mode,id,lanes,width]of [[P,'p',3,2],[N,'n',3,1],[U,'uv',2,2]]){
   if(!mode)continue
   const bytes=read(e[id])
   if(mode===4){
    restore(bytes,[[0,bytes.length,lanes,width,2]])
    const dst=read(e[id],Uint16Array)
    for(let i=lanes;i<dst.length;i++)dst[i]^=dst[i-lanes]
   }else anchored(bytes,vertices,lanes,width,markers,map,mode)
  }
  for(let part=0;part<encoded.length;part++){
   const size=encoded[part]
   if(!size)continue
   const ref=e.parts[part][1],count=ref[1]/4
   const decoded=new Uint32Array(count)
   const body=read(ref)
   codec.decodeIndexBuffer(new Uint8Array(decoded.buffer),count,4,body.subarray(0,size))
   // Restore cyclic permutations so the original vertex order, first corners
   // and delta stream are byte-identical, even across mirrored placements.
   const out=read(ref,Uint32Array)
   const perm=body.slice(size,size+Math.ceil(count/15))
   let prev=0,rot=0
   for(let i=0;i<count;i+=3){
    if(i%15===0)rot=perm[(i/15)|0]
    const o=rot%3
    rot=(rot/3)|0
    const a=decoded[i+o],b=decoded[i+(o+1)%3],c=decoded[i+(o+2)%3]
    out[i]=a-prev;out[i+1]=b-a;out[i+2]=c-b;prev=c
   }
  }
 }
}
// Reverse the transport predictor into the exact original interleaved bytes.
// Work in a worker to leave frame presentation and input responsive.
function restore(bank,meta){
 for(const [at,n,lanes,size,mode]of meta){
  const raw=new Uint8Array(bank.buffer,bank.byteOffset+at,n)
  const stride=lanes*size,count=n/stride
  if(mode>=2){
   const source=raw.slice()
   for(let col=0,p=0;col<stride;col++){
    for(let i=col;i<n;i+=stride)raw[i]=source[p++]
   }
  }
  if(mode&1){
   const Typed=size===1?Uint8Array:size===2?Uint16Array:Uint32Array
   const w=new Typed(raw.buffer,raw.byteOffset,n/size)
   for(let j=lanes;j<count*lanes;j++)w[j]+=w[j-lanes]
  }
 }
}
self.onmessage=async({data})=>{
 try{
  if(data.channels){
   const [left,right,header,sum]=data.channels
  const pcm=new Uint8Array(header.length+4*left.length)
  pcm.set(header)
  const samples=new Int16Array(pcm.buffer,header.length)
  // Some audio stacks normalize positive s16 by 32767 and nonpositive
  // samples by 32768. Only accept an exact reconstruction of the source.
  const frames=left.length
  let match=false
  for(const [minus,plus] of [[32768,32768],[32768,32767],[32767,32767]]){
   for(let i=0;i<frames;i++){
    const l=left[i],r=right[i]
    samples[2*i]=Math.round((l<=0?minus:plus)*l)
    samples[2*i+1]=Math.round((r<=0?minus:plus)*r)
   }
   const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',pcm))
   if(Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')===sum){match=true;break}
  }
  if(!match)throw Error('音轨校验失败')
   self.postMessage({id:data.id,block:pcm},[pcm.buffer])
   return
  }
  if(data.asset){
   // Network reads, hashing, authenticated decryption and cache writes all
   // stay off the render thread. Transfer plaintext without cloning it.
   const {id,asset,key,source,only}=data
   let last=0
   const block=await obtain(asset,key,source,null,(pos,origin)=>{
    const now=performance.now()
    if(pos!==asset[1]&&now-last<90)return
    last=now
    self.postMessage({id,pos,origin})
   },only)
   self.postMessage({id,block},[block])
   return
  }
  let block
  try{block=await expand(data.parts)}
  catch(error){
   // Return the authenticated, unmodified input only for an empty decoder
   // result. A fresh worker can retry it once without another network trip.
   if(error.message!=='empty block'||!data.allowRetry)throw error
   self.postMessage({id:data.id,retry:data.parts},data.parts)
   return
  }
  const boundary=new DataView(block).getUint32(0,true)
  const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(block,4,boundary)))
  const b=new Uint8Array(block,boundary+4)
  if(meta.restore)restore(b,meta.restore)
  if(meta.packing)await decodeMesh(b,meta)
  if(meta.dp92){
   await codec.ready
   for(const [part,size]of Object.entries(meta.dp92)){
    const [[at,n],vertices]=meta.tiers[part]
    const T=vertices<65536?Uint16Array:Uint32Array
    const count=n/T.BYTES_PER_ELEMENT
    const source=b.subarray(at,at+n)
    const decoded=new T(count),bytes=new Uint8Array(decoded.buffer)
    if(size<0){
     codec.decodeIndexSequence(bytes,count,T.BYTES_PER_ELEMENT,source.subarray(0,-size))
     source.set(bytes)
     continue
    }
    codec.decodeIndexBuffer(bytes,count,T.BYTES_PER_ELEMENT,source.subarray(0,size))
    const order=source.slice(size,size+Math.ceil(count/15))
    const dst=new T(b.buffer,b.byteOffset+at,count)
    for(let i=0,r=0;i<count;i+=3){
     if(i%15===0)r=order[(i/15)|0]
     const k=r%3
     r=(r/3)|0
     dst[i]=decoded[i+k]
     dst[i+1]=decoded[i+(k+1)%3]
     dst[i+2]=decoded[i+(k+2)%3]
    }
   }
  }
  if(meta.shuffle)for(let i=0;i<meta.t.length;i++){
   const [length,codec,ref]=meta.t[i]
   if(length!=='ref'&&ref[1]&&meta.shuffle[i])undoBlocks(b.subarray(ref[0],ref[0]+ref[1]),codec,meta.shuffle[i])
  }
  self.postMessage({id:data.id,block},[block])
 }catch(err){self.postMessage({id:data.id,type:err?.name,err:String(err?.message||err)})}
}