import * as T from 'three'

// Native, prefiltered BC1/3 colour, BC5 tangent space and linear surface masks.
// Reuse a shared mask if two sections reference the same supplied texture.
export function rawSupport(renderer){
 if(renderer.native)return renderer.bc
 const gpu=renderer.getContext()
 if(__TEST__&&window.compatibleTextures)return false
 return renderer.capabilities.maxTextureSize>=4096&&
  !!gpu.getExtension('WEBGL_compressed_texture_s3tc')&&
  !!gpu.getExtension('WEBGL_compressed_texture_s3tc_srgb')&&
  !!gpu.getExtension('EXT_texture_compression_rgtc')
}

export function surfaces(bank,collections){
 const initial=collections.get('aq'),active=!!initial,pool=new Map()
 const stats={count:0,bytes:0,active}
 const applied=new Set(),compat=new Map()
 function chain(bytes,codec,side,stop=0){
  const levels=[]
  let begin=0
  for(let d=side;d>stop;d>>=1){
   const n=Math.max(1,d>>2)**2*(codec===1?8:16)
   levels.push({data:bytes.subarray(begin,begin+n),width:d,height:d})
   begin+=n
  }
  if(begin!==bytes.byteLength)throw Error('贴图细节层缺失。')
  return levels
 }
 function direct(id,channel){
  const key=id+'/'+channel
  if(pool.has(key))return pool.get(key)
  const [side,codec,ref]=initial.data.slots[id][channel]
  if(side==='ref')return direct(codec,ref)
  const format=codec===5?T.RED_GREEN_RGTC2_Format:codec===3?T.RGBA_S3TC_DXT5_Format:T.RGB_S3TC_DXT1_Format
  if((codec===5)!==(channel===1))throw Error('贴图通道不匹配。')
  const source=initial.get(ref),levels=chain(source,codec,side)
  const t=new T.CompressedTexture(levels,side,side,format,T.UnsignedByteType)
  t.colorSpace=channel===0?T.SRGBColorSpace:T.NoColorSpace
  t.wrapS=t.wrapT=T.RepeatWrapping
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter
  t.generateMipmaps=false;t.flipY=false;t.anisotropy=8;t.needsUpdate=true
  stats.bytes+=source.byteLength
  pool.set(key,t);stats.count=pool.size
  return t
 }
 async function compatible(b,renderer){
  // Keep the exact same texture bindings on GPUs without block compression.
  for(const id of [1,5,0,2,3,4,6,7,8,9,10,11,12,13,14,15]){
   const row=id<13?b.data.t[id]:b.data.wm[id-13]
   const group=compat.get(id)
   if(!group||row.length!==group.length)throw Error('兼容贴图数量不符。')
   for(let i=0;i<row.length;i++){
    const t=group[i],ref=row[i],tag=id+'/'+i
    if(!t||!ref||applied.has(tag))continue
    const image=await b.image(ref)
    await new Promise(requestAnimationFrame)
    while(renderer.window108&&!renderer.window108.grant(2,image.width*image.height*4,4,true))await new Promise(requestAnimationFrame)
    t.dispose();t.image.close?.();t.image=image;t.needsUpdate=true
    renderer.initTexture(t)
    applied.add(tag)
   }
  }
  b.buf.transfer?.(0)
 }
 async function promote(id,b,renderer){
  if(id==='t')return compatible(b,renderer)
  // These are the omitted upper mip levels. Keep the original object shared by
  // skin, gear and effect uniforms, replacing its entire GPU allocation at once.
  for(const [i,[size,codec,ref,sum]] of b.data.t.entries()){
   const key=id+'/'+i
   if(size==='ref'||applied.has(key))continue
   const t=pool.get(key),low=initial.data.slots[id][i]
   if(!t||t.image.width!==low[0]||codec!==low[1]||size!==low[3])throw Error('贴图层与模型不匹配。')
   const source=b.get(ref),levels=chain(source,codec,size,low[0]).concat(t.mipmaps)
   if(__TEST__&&window.checkMips){
    const all=await new Blob(levels.map(l=>l.data)).arrayBuffer()
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',all)).subarray(0,8)
    if(Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')!==sum)throw Error('贴图层校验失败。')
    stats.verified=(stats.verified||0)+1
   }
   await new Promise(requestAnimationFrame)
   if(source.byteLength){
    if(renderer.native)await renderer.images.promote(t,size,levels)
    else{
     while(renderer.window108&&!renderer.window108.grant(2,source.byteLength,4,true))await new Promise(requestAnimationFrame)
     t.dispose();t.image={width:size,height:size};t.mipmaps=levels
     t.needsUpdate=true;renderer.initTexture(t)
    }
    stats.bytes+=source.byteLength
   }
   applied.add(key)
  }
  // The device has copied the mip ranges. A lost graphics context reloads from
  // authenticated storage. The shared resident tail is retained until last.
  b.buf.transfer?.(0)
  if(applied.size===pool.size)initial.buf.transfer?.(0)
 }
 return {
  async layer(id,refs){
   if(active&&id!==null)return refs.map((_,k)=>direct('q'+id,k))
   const textures=await Promise.all(refs.map((ref,k)=>bank.tex(ref,k===0)))
   if(id!==null)compat.set(id,textures)
   return textures
  },
  promote,
  summary(){return stats}
 }
}
