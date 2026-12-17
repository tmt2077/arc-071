// Start the exact WebGL variants used by the court while its data is in flight.
// A single differing shader byte or attribute binding falls back to Three's linker.
// No driver binaries are stored or reused.
import {expand} from './expand.js'
import catalog from './programs.json'
export function startPrograms(renderer){
 const gl=renderer.getContext(),compiled=new Map(),indices=new Map()
 const stats={issued:0,matches:0,misses:0,reflected:0,finished:0}
 const extension=gl.getExtension('KHR_parallel_shader_compile')
 let released=false
 function discard(item){
  if(item.program)gl.deleteProgram(item.program)
  if(item.vert)gl.deleteShader(item.vert)
  if(item.frag)gl.deleteShader(item.frag)
 }
 function finish(){
  released=true
  for(const items of compiled.values())for(const row of items)discard(row)
  compiled.clear();indices.clear()
  delete renderer.takePrepared
  stats.finished=performance.now()
 }
 const key=(vi,fi,attr)=>vi+'-'+fi+'-'+(attr||'')
 function make(type,src){
  const handle=gl.createShader(type)
  if(!handle)throw Error('shader allocation')
  gl.shaderSource(handle,src);gl.compileShader(handle)
  return handle
 }
 async function schedule(){
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(catalog.z):Uint8Array.from(atob(catalog.z),c=>c.charCodeAt(0))
  const {glsl,links}=JSON.parse(new TextDecoder().decode(await expand([bytes.buffer])))
  if(released)return
  for(let i=0;i<glsl.length;i++)indices.set(glsl[i],i)
  renderer.takePrepared=(vs,fs,attr)=>{
   const row=compiled.get(key(indices.get(vs),indices.get(fs),attr))?.pop()
   if(row){row.claimed=true;stats.matches++}else stats.misses++
   return row
  }
  let next=performance.now()+7,count=0
  for(const [vi,fi,attribute]of links){
   if(released||gl.isContextLost())break
   const id=key(vi,fi,attribute)
   const entry={}
   try{
    entry.program=gl.createProgram()
    if(!entry.program)throw Error('program allocation')
    entry.vert=make(gl.VERTEX_SHADER,glsl[vi]);entry.frag=make(gl.FRAGMENT_SHADER,glsl[fi])
    gl.attachShader(entry.program,entry.vert);gl.attachShader(entry.program,entry.frag)
    if(attribute)gl.bindAttribLocation(entry.program,0,attribute)
    gl.linkProgram(entry.program)
    if(!compiled.has(id))compiled.set(id,[])
    compiled.get(id).push(entry)
    stats.issued++
   }catch{discard(entry);break}
   if(++count>=7||performance.now()>=next){
    gl.flush()
    await new Promise(r=>setTimeout(r,4))
    count=0;next=performance.now()+7
   }
  }
  if(released)return
  gl.flush()
  // Query names and locations in short slices, in parallel with the downloads.
  const pending=Array.from(compiled.values()).flat()
  let done=0
  while(!released&&done<pending.length&&!gl.isContextLost()){
   const deadline=performance.now()+3
   let advance=false
   while(!released&&done<pending.length){
    const e=pending[done]
    if(e.claimed){done++;continue}
    if(!gl.getProgramParameter(e.program,extension.COMPLETION_STATUS_KHR))break
    if(renderer.reflectReady(e))stats.reflected++
    done++;advance=true
    if(performance.now()>deadline)break
   }
   if(done<pending.length)await new Promise(r=>setTimeout(r,advance?6:33))
  }
 }
 // Keep the original synchronous path on drivers lacking parallel completion.
 if(extension)schedule().catch(()=>finish())
 return {finish,stats}
}