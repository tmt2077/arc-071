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
 return buffer=>{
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
 }
}
function worker(build){
 let solve
 onmessage=({data})=>{
  if(!solve){solve=build(data);postMessage(1);return}
  solve(data)
  postMessage(data,[data.buffer])
 }
}

export function solver(module,wasm,method,first,end,jobs,finish,stats,coupling=null){
 const offset=first.byteOffset/4,words=(end.byteOffset+end.byteLength)/4-offset
 const heap=wasm.memory.buffer,input=new Float32Array(heap,first.byteOffset,words)
 const size=5+words+jobs.reduce((n,j)=>n+1+j.out.length,0)
 const spec={coupling,method,offset,words,jobs:jobs.map(j=>({
  args:j.args,max:j.max,state:j.state.byteOffset/4,span:j.state.length,
  begin:j.out.byteOffset/4,count:j.out.length
 }))}
 const local=system(spec,wasm)
 let packet=new Float32Array(size),lane=null,active=false,pending=null,use=false
 let timer=0
 stats.jobs=stats.local=stats.resets=0
 const values=new Float32Array(5)
 function pack(){
  packet.set(values);packet.set(input,5)
 }
 function sync(){
  stats.local++
  if(use){values[4]=1;use=false}
  pack();local(packet);finish(packet,5+words)
 }
 function fallback(){
  clearTimeout(timer);active=false
  if(lane)lane.terminate()
  lane=null
  stats.resets++
  if(pending){
   packet=new Float32Array(size)
   const done=pending;pending=null
   sync();done()
  }
 }
 const enough=(navigator.hardwareConcurrency||4)>=6
 if(enough&&typeof Worker!=='undefined'&&!(__TEST__&&window.solo)){
  try{
   url??=URL.createObjectURL(new Blob(['('+worker.toString()+')('+system.toString()+')'],{type:'text/javascript'}))
   lane=new Worker(url)
   lane.onerror=e=>{e.preventDefault();fallback()}
   lane.onmessageerror=fallback
   lane.onmessage=e=>{
    if(e.data===1){active=true;return}
    const done=pending;pending=null
    if(!done)return
    clearTimeout(timer)
    packet=e.data;stats.jobs++
    finish(packet,5+words);done()
   }
   const seed=new Uint8Array(heap).slice()
   lane.postMessage({...spec,module,seed},[seed.buffer])
  }catch{fallback()}
 }
 return (dt,a,b,c,reset)=>{
  values[0]=dt;values[1]=a;values[2]=b;values[3]=c;values[4]=+reset
  if(!active||!queue){sync();return}
  if(!use){values[4]=1;use=true}
  pack()
  queue.push(new Promise(resolve=>{pending=resolve}))
  timer=setTimeout(fallback,600)
  try{lane.postMessage(packet,[packet.buffer])}catch{fallback()}
 }
}
