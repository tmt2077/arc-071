// Solvers write the current pose, with one transferable float buffer per dynamic system.
// Inputs, caps, force integration and outputs are identical with or without a worker.
let queue=null,url
export function beginPose(){queue=[]}
export function endPose(){
 const pending=queue
 queue=null
 return pending.length?Promise.all(pending):null
}

// This function is also bundled as a standalone worker, with no free variables.
function system(spec,e){
 const {offset,words,method,jobs}=spec
 if(!e)e=new WebAssembly.Instance(spec.module).exports
 const mem=new Float32Array(e.memory.buffer)
 if(spec.seed)new Uint8Array(e.memory.buffer).set(spec.seed)
 const solve=e[method]
 return (buffer,resume=false)=>{
  if(resume){
   // Resume the last committed step, including coupled cloth corrections.
   let cursor=spec.size,base=5+words
   for(const job of jobs){
    mem.set(buffer.subarray(cursor,cursor+job.span),job.state)
    mem.set(buffer.subarray(base+1,base+1+job.count),job.begin)
    cursor+=job.span;base+=1+job.count
   }
  }
  mem.set(buffer.subarray(5,5+words),offset)
  let at=5+words,valid=true
  for(const task of jobs){
   const peak=solve(...task.args,buffer[0],buffer[1],buffer[2],buffer[3],buffer[4])
   if(!(peak>=0&&peak<=task.max)){
    valid=false
    mem.fill(0,task.state,task.state+task.span)
    mem.fill(0,task.begin,task.begin+task.count)
   }
   task.peak=peak
  }
  if(valid&&spec.coupling)e.couple(...spec.coupling)
  for(const task of jobs){
   if(spec.coupling&&valid){
    let l=0
    for(let i=task.begin;i<task.begin+task.count;i+=6)l=Math.max(l,mem[i]*mem[i]+mem[i+1]*mem[i+1]+mem[i+2]*mem[i+2])
    task.peak=Math.sqrt(l)
    if(!(task.peak>=0&&task.peak<=task.max))mem.fill(0,task.begin,task.begin+task.count)
   }
   buffer[at++]=task.peak
   buffer.set(mem.subarray(task.begin,task.begin+task.count),at)
   at+=task.count
  }
  // A transferable holds the ordinary result, then the integrator state.
  // Never checkpoint before the coupling and all validity checks have run.
  for(const task of jobs){
   buffer.set(mem.subarray(task.state,task.state+task.span),at)
   at+=task.span
  }
 }
}
function worker(build){
 let solve
 onmessage=({data})=>{
  if(!solve){solve=build(data);postMessage(1);return}
  const [request,buffer,resume]=data
  solve(buffer,resume)
  postMessage([request,buffer],[buffer.buffer])
 }
}

export function solver(module,wasm,method,first,end,jobs,finish,stats,coupling=null){
 const offset=first.byteOffset/4,words=(end.byteOffset+end.byteLength)/4-offset
 const heap=wasm.memory.buffer,input=new Float32Array(heap,first.byteOffset,words)
 const size=5+words+jobs.reduce((n,j)=>n+1+j.out.length,0)
 const spec={size,coupling,method,offset,words,jobs:jobs.map(j=>({
  args:j.args,max:j.max,state:j.state.byteOffset/4,span:j.state.length,
  begin:j.out.byteOffset/4,count:j.out.length
 }))}
 const head=5+words,total=size+spec.jobs.reduce((n,j)=>n+j.span,0)
 const local=system(spec,wasm)
 let saved=new Float32Array(total),spare=null
 let cursor=size,base=head
 for(const task of jobs){
  saved.set(task.state,cursor);cursor+=task.state.length
  saved.set(task.out,base+1);base+=1+task.out.length
 }
 let owner=0,lane=null,active=false,pending=null,timer=0,generation=0,serial=0,next=0,failures=0
 Object.assign(stats,{jobs:0,local:0,resets:0,retries:0,recovered:0,timeouts:0,late:0,starts:0,ready:false,lastFault:''})
 const allowed=(navigator.hardwareConcurrency||4)>=6&&typeof Worker!=='undefined'&&!(__TEST__&&window.solo)
 function emit(){
  // Callers such as the lock texture consume the exact original packet length.
  finish(saved.subarray(0,size),head)
 }
 function sync(){
  local(saved,owner!==0);owner=0
  stats.local++
  emit()
 }
 function stale(key,channel){
  return key!==generation||lane!==channel
 }
 function fail(key,channel,reason){
  if(stale(key,channel)){stats.late++;return}
  clearTimeout(timer);timer=0;generation++
  lane=null;active=stats.ready=false
  if(channel){
   channel.onmessage=channel.onmessageerror=channel.onerror=null
   try{channel.terminate()}catch{}
  }
  failures++
  stats.resets++;stats.lastFault=reason
  if(reason==='timeout'||reason==='startup')stats.timeouts++
  // Start at most one replacement per solver. Do not spin when a worker
  // is blocked, or start a new one while the game is idle.
  next=performance.now()+Math.min(8000,250*2**Math.min(5,failures-1))
  const job=pending
  pending=null;spare=null
  if(job){
   // saved still contains the pending inputs + the last accepted state.
   try{sync();job.resolve()}catch(error){job.reject(error)}
  }
 }
 function watch(key,channel,job){
  clearTimeout(timer)
  timer=setTimeout(()=>{
   if(stale(key,channel)||(job?pending!==job:active))return
   // A busy startup task can delay both this timer and a completed message.
   // Give an already queued completion a chance before retiring the lane.
   timer=setTimeout(()=>{
    if(!stale(key,channel)&&(job?pending===job:!active))fail(key,channel,job?'timeout':'startup')
   },0)
  },job?600:6000)
 }
 function start(){
  if(!allowed||lane)return
  let channel=null
  const key=++generation
  if(stats.starts++)stats.retries++
  try{
   url??=URL.createObjectURL(new Blob(['('+worker.toString()+')('+system.toString()+')'],{type:'text/javascript'}))
   channel=lane=new Worker(url)
   channel.onerror=e=>{e.preventDefault();fail(key,channel,'worker')}
   channel.onmessageerror=()=>fail(key,channel,'message')
   channel.onmessage=({data})=>{
    if(stale(key,channel)){stats.late++;return}
    if(data===1){
     if(active){stats.late++;return}
     clearTimeout(timer);timer=0;active=stats.ready=true
     return
    }
    const job=pending
    if(!job||data?.[0]!==job.id){stats.late++;return}
    const output=data[1]
    if(!(output instanceof Float32Array)||output.length!==total){fail(key,channel,'packet');return}
    clearTimeout(timer);timer=0;pending=null
    spare=saved;saved=output;owner=key
    if(failures){stats.recovered++;failures=0}
    stats.jobs++
    try{emit();job.resolve()}catch(error){job.reject(error)}
   }
   const seed=new Uint8Array(heap).slice()
   watch(key,channel,null)
   channel.postMessage({...spec,module,seed},[seed.buffer])
  }catch{fail(key,channel,'initialization')}
 }
 start()
 return (dt,a,b,c,reset)=>{
  if(pending)throw Error('Animation frame has not finished')
  // Keep the input on the caller until this exact request completes. Neither
  // timeout nor a later write to bone matrices can change the replacement step.
  saved[0]=dt;saved[1]=a;saved[2]=b;saved[3]=c;saved[4]=+reset;saved.set(input,5)
  if(allowed&&!lane&&queue&&performance.now()>=next)start()
  if(!active||!queue){sync();return}
  const send=spare??new Float32Array(total),resume=owner!==generation
  spare=null
  if(resume)send.set(saved)
  else send.set(saved.subarray(0,head))
  const id=++serial,key=generation,channel=lane
  queue.push(new Promise((resolve,reject)=>{pending={id,resolve,reject}}))
  watch(key,channel,pending)
  try{channel.postMessage([id,send,resume],[send.buffer])}catch{fail(key,channel,'post')}
 }
}
