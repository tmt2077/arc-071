import {expand} from './expand.js'
import {undoBlocks} from './transfer.js'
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
  const block=await expand(data.parts)
  const boundary=new DataView(block).getUint32(0,true)
  const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(block,4,boundary)))
  const b=new Uint8Array(block,boundary+4)
  if(meta.restore)restore(b,meta.restore)
  if(meta.shuffle)for(let i=0;i<meta.t.length;i++){
   const [length,codec,ref]=meta.t[i]
   if(length!=='ref'&&ref[1]&&meta.shuffle[i])undoBlocks(b.subarray(ref[0],ref[0]+ref[1]),codec,meta.shuffle[i])
  }
  self.postMessage({id:data.id,block},[block])
 }catch(err){self.postMessage({id:data.id,err:String(err?.message||err)})}
}