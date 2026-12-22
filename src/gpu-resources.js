import * as T from 'three'

export function ledger(){
 const totals={buffers:0,images:0,targets:0,total:0,peak:0,buffersPeak:0,imagesPeak:0,targetsPeak:0,bufferCount:0,imageCount:0,targetCount:0,unknown:0}
 const store=new WeakMap()
 const counter={buffers:'bufferCount',images:'imageCount',targets:'targetCount'}
 function claim(handle,type,bytes){
  if(!(bytes>0)||store.has(handle))throw Error('Invalid GPU allocation')
  store.set(handle,{type,bytes})
  totals[counter[type]]++
  totals[type]+=bytes;totals.total+=bytes
  totals[type+'Peak']=Math.max(totals[type+'Peak'],totals[type])
  totals.peak=Math.max(totals.peak,totals.total)
  return handle
 }
 function release(handle){
  const record=store.get(handle)
  if(!record)return
  const {type,bytes}=record
  store.delete(handle);totals[type]-=bytes;totals.total-=bytes;totals[counter[type]]--
  handle.destroy()
 }
 return {totals,claim,release,read:h=>store.get(h),has:h=>store.has(h)}
}
const fullscreen=`
@vertex fn v(@builtin(vertex_index) id:u32)->@builtin(position) vec4f {
  let corner=vec2f(f32((id<<1u)&2u),f32(id&2u));
  return vec4f(corner*2.-1.,0.,1.);
}
`
const reduce=fullscreen+`
@group(0) @binding(0) var color:texture_2d<f32>;
@group(0) @binding(1) var smoothSample:sampler;
@fragment fn f(@builtin(position) at:vec4f)->@location(0) vec4f {
 let size=max(vec2u(1),textureDimensions(color)/2u);
 return textureSampleLevel(color,smoothSample,at.xy/vec2f(size),0.);
}`
const getDepth=fullscreen+`
@group(0) @binding(0) var samples:texture_depth_multisampled_2d;
@fragment fn f(@builtin(position) at:vec4f)->@location(0) f32{
 let p=vec2i(at.xy);
 let a=min(textureLoad(samples,p,0),textureLoad(samples,p,1));
 let b=min(textureLoad(samples,p,2),textureLoad(samples,p,3));
 return min(a,b);
}`
const levelCount=(w,h)=>1+Math.floor(Math.log2(Math.max(w,h)))
const maxMip=n=>Math.max(1,n)
const address=m=>m===T.RepeatWrapping?'repeat':m===T.MirroredRepeatWrapping?'mirror-repeat':'clamp-to-edge'
function pixelFormat(t){
 const srgb=t.colorSpace===T.SRGBColorSpace?'-srgb':''
 if(t.isCompressedTexture){
  if(t.format===T.RGB_S3TC_DXT1_Format)return 'bc1-rgba-unorm'+srgb
  if(t.format===T.RGBA_S3TC_DXT5_Format)return 'bc3-rgba-unorm'+srgb
  if(t.format===T.RED_GREEN_RGTC2_Format)return 'bc5-rg-unorm'
  throw Error('Unsupported BC format '+t.format)
 }
 if(t.isDepthTexture)return 'depth32float'
 const channels=t.format===T.RedFormat?'r':t.format===T.RGFormat?'rg':'rgba'
 if(t.type===T.FloatType)return channels+'32float'
 if(t.type===T.HalfFloatType)return channels+'16float'
 return channels+'8unorm'+srgb
}
function stride(fmt){
 if(fmt.startsWith('bc'))return fmt.startsWith('bc1')?8:16
 if(fmt==='depth32float')return 4
 return (fmt.startsWith('rgba')?4:fmt.startsWith('rg')?2:1)*(fmt.includes('32')?4:fmt.includes('16')?2:1)
}
export function images(renderer){
 const {device,memory}=renderer,queue=device.queue
 const U=GPUTextureUsage,TEX=U.TEXTURE_BINDING,RT=U.RENDER_ATTACHMENT
 const frames=new WeakMap(),bindings=new WeakMap(),samplers=new Map(),filters=new Map()
 const linear=device.createSampler({magFilter:'linear',minFilter:'linear'})
 const mips=device.createShaderModule({label:'Integrated mip pyramid',code:reduce})
 const resolver=device.createShaderModule({label:'Visible depth resolve',code:getDepth})
 function allocate(fmt,w,h,depth,levels,usage,kind,dim='2d',samples=1){
  const b=fmt.startsWith('bc')?4:1,unit=stride(fmt)
  let size=0
  for(let l=0;l<levels;l++)size+=Math.ceil(maxMip(w>>l)/b)*Math.ceil(maxMip(h>>l)/b)*depth*samples*unit
  const item=device.createTexture({size:[w,h,depth],dimension:dim,mipLevelCount:levels,sampleCount:samples,format:fmt,usage,label:kind+' '+fmt+' '+w+'×'+h})
  return memory.claim(item,kind,size)
 }
 function pyramid(fmt,depth=false){
  const module=depth?resolver:mips
  let result=filters.get(fmt)
  if(!result){
   result=device.createRenderPipeline({label:'Reduce '+fmt,layout:'auto',vertex:{module,entryPoint:'v'},fragment:{module,entryPoint:'f',targets:[{format:fmt}]}})
   filters.set(fmt,result)
  }
  return result
 }
 function sampler(t){
  const min=t.minFilter,mag=t.magFilter
  const cheap=min===T.NearestFilter||min===T.NearestMipmapLinearFilter||min===T.NearestMipmapNearestFilter
  const lod=min!==T.NearestFilter&&min!==T.LinearFilter
  const blend=lod&&(min===T.NearestMipmapLinearFilter||min===T.LinearMipmapLinearFilter)
  const cmp=!!t.compareFunction
  const key=[min,mag,t.wrapS,t.wrapT,t.wrapR,t.anisotropy,cmp].join('/')
  if(samplers.has(key))return samplers.get(key)
  const obj=device.createSampler({
   addressModeU:address(t.wrapS),addressModeV:address(t.wrapT),addressModeW:address(t.wrapR),
   minFilter:cheap?'nearest':'linear',magFilter:mag===T.NearestFilter?'nearest':'linear',
   mipmapFilter:blend?'linear':'nearest',lodMaxClamp:lod?32:0,
   compare:cmp?'less-equal':undefined,maxAnisotropy:blend&&!cheap&&mag===T.LinearFilter?Math.min(16,t.anisotropy||1):1
  })
  samplers.set(key,obj);return obj
 }
 // A binding loses its identity on replacement, disposal or promotion.
 // Use actual objects, not potentially repeated image identifiers.
 function attach100(image,record){
  const old=bindings.get(image)
  if(old)old.owner100=null
  record.owner100=image
  bindings.set(image,record)
 }
 function detach100(image){
  const old=bindings.get(image)
  if(old)old.owner100=null
  bindings.delete(image)
 }
 function wrap(image,tex,dim,levels){
  const record={tex,dim,levels,view:tex.createView({dimension:dim}),samp:image?sampler(image):null,one:[],version:-1}
  if(image)attach100(image,record)
  return record
 }
 function layer(record,l=0,f=0){
  if(record.levels===1&&record.dim==='2d')return record.view
  const key=f*record.levels+l
  return record.one[key]??=record.tex.createView({dimension:'2d',baseMipLevel:l,mipLevelCount:1,baseArrayLayer:f,arrayLayerCount:1})
 }
 function blit(enc,pipeline,group,view){
  const r=enc.beginRenderPass({colorAttachments:[{view,loadOp:'clear',storeOp:'store'}]})
  r.setPipeline(pipeline);r.setBindGroup(0,group);r.draw(3);r.end()
 }
 function generate(enc,record){
  if(record.levels===1)return
  const pl=pyramid(record.tex.format)
  let k=0
  const groups=record.groups??=[]
  for(let f=0;f<(record.dim==='cube'?6:1);f++)for(let m=1;m<record.levels;m++){
   const group=groups[k++]??=device.createBindGroup({layout:pl.getBindGroupLayout(0),
    entries:[{binding:0,resource:layer(record,m-1,f)},{binding:1,resource:linear}]})
   blit(enc,pl,group,layer(record,m,f))
  }
 }
 function frame(rt){
  if(frames.has(rt))return frames.get(rt)
  const t=rt.texture,w=rt.width,h=rt.height,fmt=pixelFormat(t),cube=!!rt.isWebGLCubeRenderTarget
  const count=t.mipmaps?.length||(t.generateMipmaps?levelCount(w,h):1),ms=rt.samples>1?4:1
  const target=wrap(t,allocate(fmt,w,h,cube?6:1,count,TEX|RT|U.COPY_SRC|U.COPY_DST|(rt.storage?U.STORAGE_BINDING:0),'targets'),cube?'cube':'2d',count)
  target.rendered=true
  const rec={target,fmt,count,ms,cube,rt,w,h}
  if(ms>1){
   rec.attachment=allocate(fmt,w,h,1,1,RT,'targets','2d',ms)
   rec.sampleView=rec.attachment.createView()
  }
  if(rt.depthBuffer){
   const z=rt.depthTexture
   const tex=allocate('depth32float',w,h,1,1,TEX|RT,'targets','2d',ms)
   rec.depth=wrap(ms===1?z:null,tex,'2d',1)
   if(ms>1&&z){
    rec.resolved=wrap(z,allocate('r32float',w,h,1,1,TEX|RT|U.COPY_SRC,'targets'),'2d',1)
    const pl=pyramid('r32float',true)
    rec.resolveGroup=device.createBindGroup({layout:pl.getBindGroupLayout(0),entries:[{binding:0,resource:rec.depth.view}]})
   }
  }
  frames.set(rt,rec)
  function remove(){
   rt.removeEventListener('dispose',remove)
   frames.delete(rt);detach100(t)
   if(rt.depthTexture)detach100(rt.depthTexture)
   for(const part of [target.tex,rec.attachment,rec.depth?.tex,rec.resolved?.tex])if(part)memory.release(part)
  }
  rt.addEventListener('dispose',remove)
  return rec
 }
 function finish(enc,f,face,lod){
  if(f.resolved)blit(enc,pyramid('r32float',true),f.resolveGroup,f.resolved.view)
  if(!lod&&f.rt.texture.generateMipmaps&&f.rt.texture.mipmapsAutoUpdate!==false&&(!f.cube||face===5))generate(enc,f.target)
 }
 function releaseImage(e){
  const t=e.target;t.removeEventListener('dispose',releaseImage)
  const binding=bindings.get(t)
  if(binding){memory.release(binding.tex);detach100(t)}
 }
 // Write compressed 4x4 block rows to a private texture. Publish the new
 // view only after all its levels have reached the queue, so a simultaneous
 // scene pass can keep sampling the lower mips without partial swaps.
 let promotion=Promise.resolve()
 function promote(t,size,levels){
  const next=promotion.then(async()=>{
   const fmt=pixelFormat(t)
   const tex=allocate(fmt,size,size,1,levels.length,TEX|U.COPY_DST,'images')
   const budget=3*1024*1024,block=stride(fmt)
   const next108=()=>renderer.window108?.grant(2,budget,16384)??budget
   let left=next108(),published=false
   try{
    for(let mipLevel=0;mipLevel<levels.length;mipLevel++){
     const {width,height,data}=levels[mipLevel]
     const strideB=Math.ceil(width/4)*block
     for(let row=0;row<height;){
      while(left<strideB){
       await new Promise(requestAnimationFrame)
       if(renderer.isLost())throw Error('Texture device lost')
       left=next108()
      }
      const count=Math.min(Math.ceil((height-row)/4),Math.floor(left/strideB))
      queue.writeTexture({texture:tex,mipLevel,origin:[0,row]},data,
       {offset:(row/4)*strideB,bytesPerRow:strideB},[Math.max(4,width),count*4])
      row+=count*4;left-=count*strideB
     }
    }
    t.dispose()
    t.image={width:size,height:size};t.mipmaps=levels;t.needsUpdate=true
    const rec=wrap(t,tex,'2d',levels.length)
    rec.version=t.version
    t.addEventListener('dispose',releaseImage)
    published=true
   }finally{if(!published)memory.release(tex)}
  })
  promotion=next.catch(()=>{})
  return next
 }
 // Incrementally transfer RGBA scanlines from a worker into an unpublished
 // image. Sampling continues to use the previous allocation until commit.
 function staged(t,image){
  const {width:w,height:h,data}=image,fmt=pixelFormat(t)
  const count=levelCount(w,h),stride=w*4
  const tex=allocate(fmt,w,h,1,count,TEX|U.COPY_DST|RT|(__TEST__?U.COPY_SRC:0),'images')
  const rec=wrap(null,tex,'2d',count)
  let row=0
  return {
   advance(limit){
    const n=Math.min(h-row,Math.max(1,Math.floor(limit/stride)))
    queue.writeTexture({texture:tex,origin:[0,row]},data,{offset:row*stride,bytesPerRow:stride},[w,n])
    row+=n
    return row===h
   },
   cancel(){memory.release(tex)},
   commit(){
    const commands=device.createCommandEncoder()
    generate(commands,rec);queue.submit([commands.finish()])
    rec.samp=sampler(t);rec.version=t.version
    if(__TEST__)rec.streamed=true
    attach100(t,rec);t.addEventListener('dispose',releaseImage)
    image.data=null
   }
  }
 }
 function compressed(record,t){
  const tex=record.tex,b=stride(tex.format)
  for(let i=0;i<t.mipmaps.length;i++){
   const {data,width,height}=t.mipmaps[i]
   queue.writeTexture({texture:tex,mipLevel:i},data,{bytesPerRow:b*Math.ceil(width/4)},[Math.max(4,width),Math.max(4,height)])
  }
 }
 function get(t){
  if(!t)throw Error('Missing sampled texture')
  let rec=bindings.get(t)
  if(rec?.rendered)return rec
  if(t.renderTarget){
   if(!rec){frame(t.renderTarget);rec=bindings.get(t)}
   if(!rec)throw Error('Missing target view')
   return rec
  }
  if(rec&&rec.version===t.version)return rec
  const source=t.image,w=source?.width,h=source?.height,depth=source?.depth||1
  if(!w||!h)throw Error('Empty sampled image '+(t.name||t.id)+' '+[!!t.isCubeTexture,!!t.isRenderTargetTexture,!!rec].join('/'))
  const fmt=pixelFormat(t),volume=t.isData3DTexture
  const count=t.isCompressedTexture?t.mipmaps.length:t.generateMipmaps?levelCount(w,h):1
  if(!rec){
   const dim=volume?'3d':'2d'
   const extra=t.isCompressedTexture||volume||t.isDataTexture&&count===1?0:RT
   const tex=allocate(fmt,w,h,depth,count,TEX|U.COPY_DST|extra,'images',dim)
   rec=wrap(t,tex,dim,count)
   t.addEventListener('dispose',releaseImage)
  }
  if(t.isCompressedTexture)compressed(rec,t)
  else if(t.isDataTexture||volume){
   const rect=t.userData?.rect75
   if(rect&&source.data&&rec.version>=0&&depth===1&&fmt==='rgba16float'){
    const [x,y,x1,y1]=rect
    queue.writeTexture({texture:rec.tex,origin:[x,y,0]},source.data,
     {offset:(y*w+x)*8,bytesPerRow:8*w,rowsPerImage:h},[x1-x,y1-y,1])
   }else if(source.data)queue.writeTexture({texture:rec.tex},source.data,{bytesPerRow:w*stride(fmt),rowsPerImage:h},[w,h,depth])
   if(rect)t.userData.rect75=null
  }else{
   queue.copyExternalImageToTexture({source,flipY:!!t.flipY&&!(source instanceof ImageBitmap)},{texture:rec.tex,premultipliedAlpha:!!t.premultiplyAlpha},[w,h])
  }
  if(count>1&&!t.isCompressedTexture){
   const commands=device.createCommandEncoder()
   generate(commands,rec)
   queue.submit([commands.finish()])
  }
  rec.version=t.version
  return rec
 }
 return {get,frame,layer,finish,sampler,generate,bindings,frames,promote,staged}
}
