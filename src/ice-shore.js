import {expand} from './expand.js'

// Replace buffers in the original slots. The draw list, world transforms,
// mirrored layer and player collision keep using the original lake.
export async function attachShore(data,signature,map,textures,range){
 const buffer=await expand([data])
 const size=new DataView(buffer).getUint32(0,true)
 const detail=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,size)))
 if(detail.schema!==1||detail.base!==signature||!Array.isArray(detail.surface))throw Error('Invalid shore data')
 const start=4+Math.ceil(size/4)*4
 const read=([offset,n],T=Uint8Array)=>new T(buffer,start+offset,n/T.BYTES_PER_ELEMENT)
 const slots=new Map()
 const tex=ref=>{
  if(!slots.has(ref[0]))slots.set(ref[0],textures.push(read(ref))-1)
  return slots.get(ref[0])
 }
 map.stoneGrain=tex(detail.detail)
 for(const [id,base,bump,mask,response] of detail.surface){
  const kind=map.surface[id]?.[0]
  if((kind!=='stone'&&kind!=='temple')||response.length!==4)throw Error('Invalid shore material')
  map.surface[id]=[kind,tex(base),tex(mask),tex(bump),response]
 }
 for(const [id,g] of Object.entries(detail.geo)){
  if(map.geo[id]?.parts.length!==1||g.parts.length!==1||g.v[1]!==16*g.n)throw Error('Invalid shore mesh')
  map.geo[id]=g
 }
 return (id)=>detail.geo[id]?read:range
}
