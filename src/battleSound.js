// Encrypted FLAC takes, grouped by event and action. Decode outside the
// game clock so a first hit never waits for a fetch or codec initialization.
export class BattleSound {
 constructor(){
  this.voices=new Set()
  this.last=new Map()
  this.stats={decoded:0,events:0,hits:0,hurt:0,steps:0}
 }
 async prepare(key){
  const res=await fetch('./ce161.bin')
  if(!res.ok)throw Error('声音资源加载失败')
  const b=new Uint8Array(await res.arrayBuffer())
  const body=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(0,12)},key,b.subarray(12))
  const start=4+new DataView(body).getUint32(0,true)
  const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(body,4,start-4)))
  const work=Object.entries(meta.index),decoder=new OfflineAudioContext(2,1,48000)
  const clips={}
  await Promise.all(Array.from({length:4},async()=>{
   while(work.length){
    const [id,[at,size]]=work.pop()
    clips[id]=await decoder.decodeAudioData(body.slice(start+at,start+at+size))
    this.stats.decoded++
   }
  }))
  Object.assign(this,{clips,...meta})
 }
 connect(ctx,root){
  this.ctx=ctx
  const bus=this.bus=ctx.createDynamicsCompressor()
  bus.threshold.value=-9;bus.knee.value=6;bus.ratio.value=5
  bus.attack.value=.003;bus.release.value=.16;bus.connect(root)
 }
 play(id,level=.57,owner=null){
  if(!this.ctx||!this.routes?.[id])return
  const now=this.ctx.currentTime
  this.stats.events++
  for(const layer of this.routes[id]){
   const [ms,choices]=layer
   let i=Math.floor(Math.random()*choices.length)
   if(choices.length>1&&i===this.last.get(layer))i=(i+1)%choices.length
   this.last.set(layer,i)
   const v=this.ctx.createBufferSource(),gain=this.ctx.createGain()
   v.buffer=this.clips[choices[i]]
   gain.gain.value=level
   v.connect(gain);gain.connect(this.bus)
   v.onended=()=>{this.voices.delete(v);gain.disconnect()}
   v.owner=owner;v.level=gain.gain
   this.voices.add(v);v.start(now+ms/1000)
  }
 }
 interrupt(action){
  if(!action||!this.ctx)return
  const now=this.ctx.currentTime
  for(const v of this.voices)if(v.owner===action){
   v.level.setTargetAtTime(0,now,.009)
   v.stop(now+.045)
  }
 }
 advance(side,name,prev,t,action){
  for(const [at,id,canStop] of this.timeline?.[side+name]??[]){
   if(prev<at&&t>=at)this.play(id,side?.42:.57,canStop?action:null)
  }
 }
 step(speed){
  if(!this.ctx||!this.routes)return
  const now=this.ctx.currentTime
  if(now<(this.last.get('step')??0))return
  const fast=speed>=this.threshold
  this.play(fast?'snow1':'snow0',fast?.18:.28)
  this.last.set('step',now+.115);this.stats.steps++
 }
 hit(foe,kind,damage,alive){
  if(!this.events||!this.ctx)return
  const now=this.ctx.currentTime,side=+foe
  const hard=damage>=65||kind==='Heavy'||kind==='Hammer'||kind==='Riposte'
  const impact=!foe?'enemy':kind===1||kind===2?'bullet_sword_hit_thunder':hard?'weapon_impact_high':'spire_impact_mid'
  if(hard||now>=(this.last.get('hit'+side)??0)){
   this.play(this.events[impact],hard?.75:.49)
   this.last.set('hit'+side,now+.075);this.stats.hits++
  }
  if(alive&&now>=(this.last.get('hurt'+side)??0)){
   this.play(this.events[side+(hard?'hard':damage>=24?'mid':'light')],.73)
   this.last.set('hurt'+side,now+(hard?.95:.46));this.stats.hurt++
  }
 }
 stop(){
  for(const voice of this.voices)voice.stop()
  this.voices.clear();this.last.clear()
 }
}
