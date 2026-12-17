import {ZSTDDecoder} from 'three/addons/libs/zstddec.module.js'
let decoder
// Only decode after authentication. The selected frame size is part of
// the authenticated payload. Return a new buffer independent of the WASM heap.
export async function expand(parts){
 const header=new Uint8Array(parts[0],0,4)
 if(header[0]===40&&header[1]===181&&header[2]===47&&header[3]===253){
  if(!decoder)decoder=new ZSTDDecoder()
  await decoder.init()
  const frame=parts.length===1?parts[0]:await new Blob(parts).arrayBuffer()
  const words=decoder.decode(new Uint8Array(frame))
  if(!words.length)throw Error('empty block')
  return words.buffer
 }
 if(header[0]!==31||header[1]!==139)throw Error('unsupported compression')
 return new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
