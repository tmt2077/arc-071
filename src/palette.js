import * as T from 'three'

// Native, prefiltered BC1/3 colour, BC5 tangent space and linear surface masks.
// Reuse a shared mask if two sections reference the same supplied texture.
export function rawSupport(renderer){
 const gpu=renderer.getContext()
 if(__TEST__&&window.compatibleTextures)return false
 return renderer.capabilities.maxTextureSize>=4096&&
  !!gpu.getExtension('WEBGL_compressed_texture_s3tc')&&
  !!gpu.getExtension('WEBGL_compressed_texture_s3tc_srgb')&&
  !!gpu.getExtension('EXT_texture_compression_rgtc')
}

export function surfaces(bank,collections){
 const active=collections.has('q0'),pool=new Map()
 let bytes=0
 function direct(id,channel){
  const key=id+'/'+channel
  if(pool.has(key))return pool.get(key)
  const b=collections.get(id)
  if(!b)throw Error('材质数据不完整，请重新载入。')
  const [side,codec,ref]=b.data.t[channel]
  if(side==='ref')return direct(codec,ref)
  const format=codec===5?T.RED_GREEN_RGTC2_Format:codec===3?T.RGBA_S3TC_DXT5_Format:T.RGB_S3TC_DXT1_Format
  if((codec===5)!==(channel===1))throw Error('贴图通道不匹配。')
  const source=b.get(ref),levels=[]
  let begin=0
  for(let d=side;d>=1;d>>=1){
   const n=Math.max(1,d>>2)**2*(codec===1?8:16)
   levels.push({data:source.subarray(begin,begin+n),width:d,height:d})
   begin+=n
  }
  if(begin!==source.byteLength)throw Error('贴图细节层缺失。')
  const t=new T.CompressedTexture(levels,side,side,format,T.UnsignedByteType)
  t.colorSpace=channel===0?T.SRGBColorSpace:T.NoColorSpace
  t.wrapS=t.wrapT=T.RepeatWrapping
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter
  t.generateMipmaps=false;t.flipY=false;t.anisotropy=8;t.needsUpdate=true
  // A bank may serve more than one section. Retire it only after every
  // associated texture has been uploaded into this renderer. Context loss
  // restarts the encrypted load, so no CPU mip copy is needed for recovery.
  b.waiting=(b.waiting||0)+1
  t.onUpdate=()=>{
   t.onUpdate=null
   if(--b.waiting===0){b.buf.transfer?.(0);b.buf=null}
  }
  bytes+=source.byteLength
  pool.set(key,t)
  return t
 }
 return {
  async layer(id,refs){
   if(active&&id!==null)return refs.map((_,k)=>direct('q'+id,k))
   return Promise.all(refs.map((ref,k)=>bank.tex(ref,k===0)))
  },
  summary(){return {count:pool.size,bytes,active}}
 }
}
