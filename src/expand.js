import {ZSTDDecoder} from 'three/addons/libs/zstddec.module.js'
let decoder
// Only decode after authentication. The selected frame size is part of
// the authenticated payload. Return a new buffer independent of the WASM heap.
export async function expand(parts){
 const header=new Uint8Array(parts[0],0,4)
 if(header[0]===40&&header[1]===181&&header[2]===47&&header[3]===253){
  if(!decoder)decoder=new ZSTDDecoder()
  await decoder.init()
  let frame
  if(parts.length===1)frame=new Uint8Array(parts[0])
  else{
   frame=new Uint8Array(parts.reduce((n,b)=>n+b.byteLength,0))
   let start=0
   for(const block of parts){frame.set(new Uint8Array(block),start);start+=block.byteLength}
  }
  const words=decoder.decode(frame)
  if(!words.length)throw Error('empty block')
  return words.buffer
 }
 if(header[0]!==31||header[1]!==139)throw Error('unsupported compression')
 return new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
