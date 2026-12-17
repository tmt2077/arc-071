import bytes from './acoustic.wasm'

// The graph belongs to this tab. No microphone, output device switches or
// remote audio. Sample generation runs outside the renderer when available.
const moduleReady=WebAssembly.compile(bytes)
function contextMixer(exports,rate,pcm){
 const offset=exports.begin(rate),start=Number(exports.__heap_base.value)
 const pages=Math.ceil((start+pcm.byteLength-exports.memory.buffer.byteLength)/65536)
 if(pages>0)exports.memory.grow(pages)
 new Uint8Array(exports.memory.buffer,start,pcm.byteLength).set(pcm)
 if(!exports.bind(start,pcm.byteLength))throw Error('声音数据损坏')
 const interleaved=new Float32Array(exports.memory.buffer,offset,8192)
 const raw=new Uint8Array(exports.memory.buffer,start,pcm.byteLength)
 const table=new DataView(raw.buffer,start,raw.byteLength)
 // Keep the score and the supplied dialogue. Silence unverified effects.
 const ranges=[]
 for(let i=0;i<table.getUint32(4,true);i++){
  const row=8+i*12,k=table.getUint32(row,true),at=table.getUint32(row+4,true)
  if(k!==26&&k!==27)ranges.push([at,at+4*table.getUint32(row+8,true)])
 }
 function select(strict){
  if(!strict){raw.set(pcm);return}
  for(const [a,b] of ranges)raw.fill(0,a,b)
 }
 select(true)
 let on=true
 return {
  event([k,x,y]){
   if(k===-1)on=!!x
   else if(k===-2)exports.silence()
   else if(k===-4)select(x)
   else if(k===-3)exports.battle(x)
   else if(on)exports.cue(k,x,y)
  },
  fill(left,right){
   exports.render(left.length,on?1:0)
   for(let i=0;i<left.length;i++){
    left[i]=interleaved[i*2];right[i]=interleaved[i*2+1]
   }
  }
 }
}
const worker=`
const make=${contextMixer.toString()}
class FieldOutput extends AudioWorkletProcessor{
 constructor(options){
  super()
  this.mix=make(new WebAssembly.Instance(options.processorOptions.module).exports,sampleRate,options.processorOptions.pcm)
  this.port.onmessage=e=>this.mix.event(e.data)
 }
 process(input,outputs){
  const channels=outputs[0]
  this.mix.fill(channels[0],channels[1])
  return true
 }
}
registerProcessor('field-output',FieldOutput)`
export class AudioBed{
 constructor(){
  this.events=new Map();this.playing=new Set()
  this.strict=true;this.mute=false;this.hold=false;this.pending=[]
 }
 prepare(bank){
  this.pcm=bank.get(bank.data.pcm)
 }
 start(){
  if(this.ctx){this.pause(false);return}
  if(!window.AudioContext)return
  let ctx
  try{ctx=this.ctx=new AudioContext({latencyHint:'interactive'})}catch{return}
  for(const file of document.querySelectorAll('audio[data-event]')){
   const id=file.dataset.event
   fetch(file.src).then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b)).then(b=>this.events.set(id,b)).catch(()=>console.warn('声音文件不可用',id))
  }
  this.root=ctx.createGain()
  this.root.gain.value=this.mute?0:1
  this.root.connect(ctx.destination)
  ctx.resume().catch(()=>{})
  this.connect().catch(()=>{this.unavailable=true})
 }
 async connect(){
  const ctx=this.ctx,module=await moduleReady,pcm=this.pcm
  if(ctx.audioWorklet&&typeof AudioWorkletNode==='function'){
   const url=URL.createObjectURL(new Blob([worker],{type:'application/javascript'}))
   try{
    await ctx.audioWorklet.addModule(url)
    const node=this.node=new AudioWorkletNode(ctx,'field-output',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{module,pcm}})
    node.connect(this.root)
    this.post=data=>node.port.postMessage(data)
   }catch{}finally{URL.revokeObjectURL(url)}
  }
  if(!this.post){
   // Older offline-file implementations can omit AudioWorklet. The fallback
   // schedules the same samples in short stereo blocks using the Web Audio clock.
   const mix=contextMixer(new WebAssembly.Instance(module).exports,ctx.sampleRate,pcm)
   this.post=data=>mix.event(data)
   let next=ctx.currentTime
   const enqueue=()=>{
    if(ctx.state==='closed')return
    next=Math.max(next,ctx.currentTime)
    while(next<ctx.currentTime+.086){
     const buf=ctx.createBuffer(2,2048,ctx.sampleRate),src=ctx.createBufferSource()
     mix.fill(buf.getChannelData(0),buf.getChannelData(1))
     src.buffer=buf;src.connect(this.root);src.start(next);next+=buf.duration
    }
    setTimeout(enqueue,23)
   }
   enqueue()
  }
  if(!this.strict)this.post([-4,0,0])
  this.pcm=null
  this.pause(this.hold)
  this.post([-3,+!!this.fighting,0])
  for(const v of this.pending)this.post(v)
  this.pending.length=0
 }
 pause(yes){
  this.hold=yes
  if(!this.ctx)return
  const on=!yes&&!this.mute
  this.post?.([-1,+on,0])
  this.root?.gain.setTargetAtTime(on?1:0,this.ctx.currentTime,.01)
  if(on&&this.ctx.state!=='running')this.ctx.resume().catch(()=>{})
 }
 battle(yes){
  this.fighting=yes
  this.post?.([-3,+yes,0])
 }
 notify(id){
  const sample=this.events.get(id)
  if(!sample||!this.strict||this.mute||this.hold||!this.ctx)return
  const voice=this.ctx.createBufferSource()
  voice.buffer=sample;voice.connect(this.root);this.playing.add(voice)
  voice.onended=()=>this.playing.delete(voice)
  voice.start()
 }
 reset(){for(const voice of this.playing)voice.stop();this.playing.clear();this.fighting=false;this.pending.length=0;this.post?.([-2,0,0])}
 cue(k,power,c=null,where=null){
  if(!this.ctx||this.hold||this.mute||this.unavailable)return
  let pan=0
  if(c&&where){
   const p=c.p.p,x=where.x-p.x,y=where.y-p.y,z=where.z-p.z
   const yaw=c.input.yaw
   pan=Math.max(-.75,Math.min(.75,(-x*Math.sin(yaw)+y*Math.cos(yaw))/750))
   power/=1+((k>=21||k===3||k===9)?.000000163:.0000005)*(x*x+y*y+z*z)
  }
  const q=[k,power,pan]
  if(this.post)this.post(q)
  else if(this.pending.length<24)this.pending.push(q)
 }
}
