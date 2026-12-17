import {clusterBounds} from './blocks.js'
import {MeshoptDecoder as codec} from 'meshoptimizer/decoder'
let key
onmessage=async event=>{
 let {ticket,source,asset,inline,meta,reads,pick}=event.data
 if(event.data.key){key=event.data.key;return}
 try{
  let bytes
  if(inline)bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(inline):Uint8Array.from(atob(inline),c=>c.charCodeAt(0))
  else{
   const res=await fetch(source,{signal:AbortSignal.timeout(95000)})
   if(!res.ok)throw Error('HTTP '+res.status)
   bytes=new Uint8Array(await res.arrayBuffer())
  }
  if(bytes.length!==asset[1])throw Error('length')
  const gz=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:new TextEncoder().encode(asset[0])},key,bytes.subarray(12))
  const data=await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const [count,indices,a,b]=new Uint32Array(data,0,4)
  if(count!==asset[3]||indices!==asset[4]*3||data.byteLength!==16+a+b)throw Error('layout')
  await codec.ready
  let packed=new Uint16Array(8*count),ix=count<=65535?new Uint16Array(indices):new Uint32Array(indices)
  codec.decodeVertexBuffer(new Uint8Array(packed.buffer),count,16,new Uint8Array(data,16,a))
  codec.decodeIndexBuffer(new Uint8Array(ix.buffer),indices,ix.BYTES_PER_ELEMENT,new Uint8Array(data,16+a,b))
  const [exposure,...extra]=reads,clones=extra.map(()=>new Uint32Array(count))
  if(extra.some(a=>a.length!==exposure.length))throw Error('probe stride')
  const pos=pick?new Float32Array(count*3):null,key4=new Uint16Array(count*4),uv=new Uint16Array(count*2),ref=exposure?new Uint8Array(count*4):new Float32Array(count)
  const tones=exposure?new Uint32Array(ref.buffer):null
  const [low,size,base,extent]=meta
  for(let i=0;i<count;i++){
   let k=8*i
   if(pos){
    pos[i*3]=low[0]+size[0]*packed[k]/65535
   pos[i*3+1]=low[1]+size[1]*packed[k+1]/65535
   pos[i*3+2]=low[2]+size[2]*packed[k+2]/65535
   }
   key4[4*i]=packed[k];key4[4*i+1]=packed[k+1];key4[4*i+2]=packed[k+2];key4[4*i+3]=packed[k+3]
   uv[2*i]=packed[k+4];uv[2*i+1]=packed[k+5]
   const id=packed[k+6]+65536*packed[k+7]
   if(tones){
    if(id>=exposure.length)throw Error('probe range')
    tones[i]=exposure[id]
    for(let k=0;k<extra.length;k++)clones[k][i]=extra[k][id]
   }else ref[i]=id
  }
  const boxes=clusterBounds(key4,ix,low,size)
  const msg={ticket,key4,uv,ref,ix,boxes,clones:clones.map(a=>new Uint8Array(a.buffer))},send=[key4,uv,ref,ix,boxes,...clones]
  if(pick){msg.pos=pos;send.push(pos)}
  postMessage(msg,send.map(a=>a.buffer))
 }catch(e){postMessage({ticket,error:e.message})}
}

