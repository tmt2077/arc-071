// Collect a GPU duration without waiting for the current frame. Timestamps
// are optional and are never used to infer a user's identity or transmit data.
export function timer(device){
 if(!device.features.has('timestamp-query'))return null
 const set=device.createQuerySet({type:'timestamp',count:2})
 const resolve=device.createBuffer({size:16,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC})
 const read=device.createBuffer({size:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
 const state={ms:0,seq:0,start,stop,commit}
 let active=false,block=false,i=0
 function start(cmd,enable){
  active=enable&&!block&&!(i++%8)
  if(active)cmd.beginComputePass({timestampWrites:{querySet:set,beginningOfPassWriteIndex:0}}).end()
 }
 function stop(cmd){
  if(!active)return
  cmd.beginComputePass({timestampWrites:{querySet:set,endOfPassWriteIndex:1}}).end()
  cmd.resolveQuerySet(set,0,2,resolve,0);cmd.copyBufferToBuffer(resolve,0,read,0,16)
 }
 function commit(){
  if(!active)return
  active=false;block=true
  read.mapAsync(GPUMapMode.READ).then(()=>{
   const pair=new BigUint64Array(read.getMappedRange()),ms=Number(pair[1]-pair[0])/1e6
   read.unmap()
   if(ms>0&&ms<3000){state.ms=ms;state.seq++}
  }).catch(()=>{}).finally(()=>block=false)
 }
 return state
}

// Some desktop GL drivers expose an asynchronous hardware counter. Return
// no estimate on devices that withhold it, or when a reset invalidated it.
export function glTimer(gl){
 const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
 if(!ext)return null
 const query=gl.createQuery()
 if(!query)return null
 let active=false,pending=false,tick=0
 const state={ms:0,seq:0,start,stop}
 function start(show){
  if(!show||(tick++%8))return
  if(pending){
   if(!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE))return
   if(!gl.getParameter(ext.GPU_DISJOINT_EXT)){
    const time=gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6
    if(time>0&&time<3000){state.ms=time;state.seq++}
   }
   pending=false
  }
  gl.beginQuery(ext.TIME_ELAPSED_EXT,query);active=true
 }
 function stop(){
  if(!active)return
  gl.endQuery(ext.TIME_ELAPSED_EXT);active=false;pending=true
 }
 return state
}
