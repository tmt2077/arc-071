// Vertex streams retain the original precision. A three-component SNORM8
// vector uses the first three components of a four-byte WebGPU attribute.
// The batch rewrites every active row before draw, starting at index zero.
export function uploadInstances(attribute,count,native){
 if(native){
  const range=attribute.activeUpload??={start:0,count:0}
  range.count=count*attribute.itemSize
  attribute.clearUpdateRanges()
  attribute.updateRanges.push(range)
 }
 attribute.needsUpdate=true
}
export function geometryBuffers(renderer){
 const {device,memory}=renderer,usage=GPUBufferUsage
 const entries=new WeakMap(),arrays=new WeakMap(),descriptors=new Map()
 const align=n=>Math.max(4,Math.ceil(n/4)*4)
 function allocate(size,index=false){
  return memory.claim(device.createBuffer({size:align(size),usage:(index?usage.INDEX:usage.VERTEX)|usage.COPY_DST}),'buffers',align(size))
 }
 function transfer(b,target,a,start=0,n=a.length-start){
  const bytes=a.BYTES_PER_ELEMENT,offset=start*bytes+a.byteOffset,len=n*bytes
  if((len&3)===0)device.queue.writeBuffer(b,target,a.buffer,offset,len)
  else{
   const exact=len&~3
   if(exact)device.queue.writeBuffer(b,target,a.buffer,offset,exact)
   const tail=new Uint8Array(4)
   tail.set(new Uint8Array(a.buffer,offset+exact,len-exact))
   device.queue.writeBuffer(b,target+exact,tail)
  }
 }
 function record(a,index=false){
  if(a.isGLBufferAttribute){
   return {buffer:a.buffer,external:true,step:a.itemSize*a.elementSize,unit:a.elementSize,code:a.type,version:0}
  }
  const source=a.isInterleavedBufferAttribute?a.data:a
  let item=arrays.get(source)
  if(item)return item
  const ar=source.array,unit=ar.BYTES_PER_ELEMENT,k=source.stride||a.itemSize
  const pad=!index&&(unit*k&3)!==0,step=pad?align(k*unit):k*unit
  const code=ar instanceof Uint16Array?5123:ar instanceof Int8Array?5120:ar instanceof Uint8Array?5121:ar instanceof Uint32Array?5125:5126
  const buffer=allocate(source.count*step,index)
  item={buffer,source,version:-1,unit,step,pad,k,code}
  arrays.set(source,item)
  return item
 }
 function ensure(item){
  if(item.external)return
  const a=item.source
  if(a.version===item.version)return
  const data=a.array
  if(item.pad){
   const width=item.step/item.unit
   const temp=new data.constructor(width*a.count)
   for(let i=0,j=0;i<temp.length;i+=width)for(let k=0;k<item.k;k++)temp[i+k]=data[j++]
   transfer(item.buffer,0,temp)
  }else if(item.version>=0&&a.updateRanges?.length&&item.unit===4){
   const ranges=a.updateRanges
   if(ranges.length>1)ranges.sort((x,y)=>x.start-y.start)
   let first=-1,last=0,live=0
   for(const row of ranges){
    if(!row.count)continue
    const stop=row.start+row.count
    if(first<0){first=row.start;last=stop;live=row.count;continue}
    const gap=row.start-last
    const coverage=live+Math.max(0,stop-Math.max(row.start,last))
    if(gap<=0||gap<=96&&stop-first<=coverage*1.5){
     last=Math.max(last,stop);live=coverage;continue
    }
    transfer(item.buffer,first*4,data,first,last-first)
    first=row.start;last=stop;live=row.count
   }
   if(first>=0)transfer(item.buffer,first*4,data,first,last-first)
   a.clearUpdateRanges()
  }else transfer(item.buffer,0,data)
  item.version=a.version
 }
 function format(item,size,norm){
  const code=item.code
  if(code===5126)return size===1?'float32':'float32x'+size
  const type=code===5120?'snorm8':code===5121?(norm?'unorm8':'uint8'):code===5123?(norm?'unorm16':'uint16'):'uint32'
  return type+'x'+(item.pad?4:size)
 }
 function build(o,g,program){
  const slots=[],bySource=[],layout=[]
  let sig=''
  for(const [loc,name,decl,col]of program.attrs){
   const a=g.attributes[name]||o[name]
   if(!a)throw Error('Missing attribute '+name+' in stage '+program.index)
   const source=a.isInterleavedBufferAttribute?a.data:a
   let slot=bySource.indexOf(source)
   if(slot<0){
    slot=slots.length
    const item=record(a)
    const instance=program.point||a.isInstancedBufferAttribute||source.isInstancedInterleavedBuffer
    slots.push(item);bySource.push(source)
    layout.push({arrayStride:item.step,stepMode:instance?'instance':'vertex',attributes:[]})
    sig+='|'+item.step+(instance?'i':'v')
   }
   const item=slots[slot]
   const offset=col==null?(a.offset||0)*item.unit:col*16
   const fmt=format(item,col==null?a.itemSize:4,a.normalized)
   layout[slot].attributes.push({format:fmt,offset,shaderLocation:loc})
   sig+='.'+loc+':'+fmt+'@'+offset
  }
  if(layout.length>8)throw Error('Vertex stream count '+layout.length+' at '+program.index)
  if(!descriptors.has(sig))descriptors.set(sig,{id:descriptors.size,layout,sig})
  const attrib=descriptors.get(sig)
  const index=g.index?record(g.index,true):null
  return {attrib,slots,index,type:index?.unit===4?'uint32':'uint16'}
 }
 function installed(o,g,program){
  let cache=entries.get(o)
  if(!cache||cache.geometry!==g){
   cache={geometry:g}
   entries.set(o,cache)
  }
  const i=program.index
  return cache[i]??=build(o,g,program)
 }
 function bind(pass,entry,state){
  for(let i=0;i<entry.slots.length;i++){
   const item=entry.slots[i]
   const a=item.source
   if(a&&a.version!==item.version)ensure(item)
   if(item.buffer===state[i])continue
   pass.setVertexBuffer(i,item.buffer);state[i]=item.buffer
  }
  if(entry.index){
   const a=entry.index.source
   if(a&&a.version!==entry.index.version)ensure(entry.index)
   if(state.index!==entry.index.buffer){
    pass.setIndexBuffer(entry.index.buffer,entry.type)
    state.index=entry.index.buffer
   }
  }
 }
 function drop(a){
  if(!a||a.isGLBufferAttribute)return
  const key=a.isInterleavedBufferAttribute?a.data:a
  const item=arrays.get(key)
  if(item){arrays.delete(key);memory.release(item.buffer)}
 }
 function forget(o){
  entries.delete(o);drop(o.instanceMatrix);drop(o.geometry?.attributes.sampleIndex)
 }
 function prepareGrid(g){
  ensure(record(g.index,true))
  for(const attr of Object.values(g.attributes))ensure(record(attr))
 }
 return {allocate,transfer,installed,bind,forget,drop,prepareGrid}
}
