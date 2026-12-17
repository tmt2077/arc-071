// Count requested storage, not inferred physical VRAM. The driver, compositor,
// shader caches, staging copies and JS memory are outside these totals.
export const MiB=1048576
export function storage(gl){
 const storage=new WeakMap(),textures=[],targets=new Map(),elements=new WeakMap()
 const totals={buffers:0,images:0,targets:0,total:0,peak:0,buffersPeak:0,imagesPeak:0,targetsPeak:0,
  bufferCount:0,imageCount:0,targetCount:0,unknown:0}
 let unit=0,vao=null,render=null
 const root={},keys={buffers:'bufferCount',images:'imageCount',targets:'targetCount'}
 function allocate(handle,kind,bytes){
  if(!handle||!(bytes>=0))return
  let row=storage.get(handle)
  if(!row){storage.set(handle,row={bytes:0});totals[keys[kind]]++}
  const diff=bytes-row.bytes
  totals[kind]+=diff;totals.total+=diff;row.bytes=bytes
  totals.peak=Math.max(totals.peak,totals.total)
  totals[kind+'Peak']=Math.max(totals[kind+'Peak'],totals[kind])
  return row
 }
 function release(handle,kind){
  const row=storage.get(handle)
  if(!row)return
  storage.delete(handle)
  totals[keys[kind]]--;totals[kind]-=row.bytes;totals.total-=row.bytes
 }
 // Only intercept state needed for allocation calls. Never query the driver
 // for a binding or fence during a gameplay frame.
 const bindVAO=gl.bindVertexArray.bind(gl)
 gl.bindVertexArray=function(v){vao=v;bindVAO(v)}
 const bind=gl.bindBuffer.bind(gl)
 gl.bindBuffer=function(slot,b){
  if(slot===gl.ELEMENT_ARRAY_BUFFER)elements.set(vao||root,b);else targets.set(slot,b)
  bind(slot,b)
 }
 const data=gl.bufferData.bind(gl)
 gl.bufferData=function(slot,src,usage,offset,length){
  const b=slot===gl.ELEMENT_ARRAY_BUFFER?elements.get(vao||root):targets.get(slot)
  const stride=src?.BYTES_PER_ELEMENT||1
  const bytes=typeof src==='number'?src:length?length*stride:(src?.byteLength||0)-(offset||0)*stride
  allocate(b,'buffers',bytes)
  return data(...arguments)
 }
 const active=gl.activeTexture.bind(gl),texture=gl.bindTexture.bind(gl)
 gl.activeTexture=function(n){unit=n-gl.TEXTURE0;active(n)}
 gl.bindTexture=function(slot,t){
  const slots=textures[unit]||(textures[unit]=new Map())
  slots.set(slot,t);texture(slot,t)
 }
 const bindTarget=gl.bindRenderbuffer.bind(gl)
 gl.bindRenderbuffer=function(slot,b){render=b;bindTarget(slot,b)}
 const sizes=new Map()
 for(const [size,names] of [
  [1,'R8 RED R8UI R8I ALPHA LUMINANCE R8_SNORM STENCIL_INDEX8'],
  [2,'R16UI R16I R16F RG8 RG8I RG8UI RG8_SNORM RGB565 RGBA4 RGB5_A1 DEPTH_COMPONENT16 LUMINANCE_ALPHA'],
  [4,'R32UI R32I R32F RG16I RG16UI RG16F RGB10_A2 RGB8 RGBA8 RGBA RGB SRGB8 SRGB8_ALPHA8 RGBA8I RGBA8UI RGBA8_SNORM R11F_G11F_B10F RGB9_E5 DEPTH_COMPONENT24 DEPTH_COMPONENT DEPTH_COMPONENT32F DEPTH24_STENCIL8'],
  [8,'RG32F RG32UI RG32I RGBA16F RGBA16UI RGBA16I RGB16F DEPTH32F_STENCIL8'],
  [16,'RGBA32F RGBA32I RGBA32UI RGB32F']])
  for(const n of names.split(' '))if(gl[n]!==undefined)sizes.set(gl[n],size)
 function surface(fmt,w,h,d){
  const unit=sizes.get(fmt)
  if(unit)return unit*w*h*d
  // BC1, BC4, ETC2 RGB; BC2/3/5/6/7, ETC2 RGBA and 4x4 ASTC.
  if([0x83f0,0x83f1,0x8c4c,0x8c4d,0x8dbb,0x8dbc,0x9274,0x9275].includes(fmt))return 8*Math.ceil(w/4)*Math.ceil(h/4)*d
  if([0x83f2,0x83f3,0x8c4e,0x8c4f,0x8dbd,0x8dbe,0x8e8c,0x8e8d,0x8e8e,0x8e8f,0x9278,0x9279,0x93b0,0x93d0].includes(fmt))return 16*Math.ceil(w/4)*Math.ceil(h/4)*d
  totals.unknown++
  return 4*w*h*d
 }
 function textureSize(t,slot,fmt,w,h,d,levels){
  let size=0
  for(let i=0;i<levels;i++)size+=surface(fmt,Math.max(1,w>>i),Math.max(1,h>>i),slot===gl.TEXTURE_3D?Math.max(1,d>>i):d)
  const row=allocate(t,'images',slot===gl.TEXTURE_CUBE_MAP?6*size:size)
  if(row&&__TEST__)Object.assign(row,{fmt,w,h,d,levels})
 }
 for(const name of ['texStorage2D','texStorage3D','texImage2D','texImage3D','compressedTexImage2D','compressedTexImage3D']){
  const api=gl[name].bind(gl),immutable=name.startsWith('texStorage'),volume=name.endsWith('3D')
  gl[name]=function(slot,n,fmt,w,h,d){
   let key=slot,face=0
   if(slot>=gl.TEXTURE_CUBE_MAP_POSITIVE_X&&slot<=gl.TEXTURE_CUBE_MAP_NEGATIVE_Z){key=gl.TEXTURE_CUBE_MAP;face=slot-gl.TEXTURE_CUBE_MAP_POSITIVE_X}
   const t=textures[unit]?.get(key)
   if(t){
    if(immutable)textureSize(t,key,fmt,w,h,volume?d:1,n)
    else{
     if(arguments.length===6){w=d?.videoWidth||d?.width||0;h=d?.videoHeight||d?.height||0}
     if(fmt===gl.RGBA&&arguments[arguments.length===6?4:7]===gl.FLOAT)fmt=gl.RGBA32F
     let old=storage.get(t),parts=old?.parts||new Map()
     parts.set(face*100+n,surface(fmt,w,h,volume?d:1))
     let size=0;for(const a of parts.values())size+=a
     const row=allocate(t,'images',size)
     if(row){row.parts=parts;if(!n)Object.assign(row,{fmt,w,h,d:volume?d:1,levels:1})}
    }
   }
   return api(...arguments)
  }
 }
 const generate=gl.generateMipmap.bind(gl)
 gl.generateMipmap=function(slot){
  const t=textures[unit]?.get(slot),a=storage.get(t)
  if(a?.parts&&a.w&&a.h)textureSize(t,slot,a.fmt,a.w,a.h,a.d,1+Math.floor(Math.log2(Math.max(a.w,a.h,slot===gl.TEXTURE_3D?a.d:1))))
  return generate(slot)
 }
 for(const name of ['renderbufferStorage','renderbufferStorageMultisample']){
  const api=gl[name].bind(gl)
  gl[name]=function(slot,...a){
   const samples=a.length===4?a.shift():1
   allocate(render,'targets',Math.max(1,samples)*surface(a[0],a[1],a[2],1))
   return api(...arguments)
  }
 }
 for(const [name,kind]of [['deleteTexture','images'],['deleteBuffer','buffers'],['deleteRenderbuffer','targets']]){
  const api=gl[name].bind(gl)
  gl[name]=function(handle){release(handle,kind);api(handle)}
 }
 return {totals,get vao(){return vao},has:b=>storage.has(b),read:__TEST__?h=>storage.get(h):undefined}
}
