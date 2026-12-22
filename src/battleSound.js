// Encrypted FLAC takes, grouped by event and action. Decode outside the
// game clock so a first hit never waits for a fetch or codec initialization.
const notes78={"1Flinch":[[0.033333,"a9ec3ce3ee8cce85",true],[0.06666667,"f708581bfd0c3d56",true]],"1FlinchR":[[0.033333335,"a9ec3ce3ee8cce85",true],[0.06666667,"8687f0bec6a6669f",true]],"0Flinch":[[0.1,"34ca6a0836e3dd1f",true]],"0FlinchR":[[0.1,"34ca6a0836e3dd1f",true]],"0Stagger":[[0.16666667,"46700f324cbb686c",true]]},speaker78={"59ed37cdf88f551c":0,"ac97f3c404ef042c":0,"6204048e8f73ad63":0,"f946483c981e5389":0,"b8f8094baf53e3c4":0,"815a7626cce8afe1":0,"9a424585db96f37a":0,"85fe6d2bd0767228":0,"3e3ec73dc8fc812f":0,"6a2cd8233a116004":0,"c374bc8568781f7c":0,"567b7317d6f328dd":0,"12a47404e90bc926":1,"38bf9478100f7f32":1,"3cbe5f5908e66c3f":1,"40fb41117facc847":1,"8795b9497ec34047":1,"d6f0355c0f55c845":1,"53fa90e52742259d":1,"34ca6a0836e3dd1f":0,"46700f324cbb686c":0,"520ae37ca5ed67f6":0,"8687f0bec6a6669f":1,"f708581bfd0c3d56":1,"08a49f43eced1d2e":1},hurt78=new Set(["08a49f43eced1d2e","34ca6a0836e3dd1f","46700f324cbb686c","520ae37ca5ed67f6","8687f0bec6a6669f","f708581bfd0c3d56"])
const notes85={"1R85a":[[0.0072834566,"a9ec3ce3ee8cce85",true],[0.06666667,"8687f0bec6a6669f",true]],"1R85b":[[0.008309299,"a9ec3ce3ee8cce85",true],[0.06666667,"8687f0bec6a6669f",true]],"1R85c":[[0.007796378,"a9ec3ce3ee8cce85",false],[0.06666667,"8687f0bec6a6669f",true]],"1R85d":[[0.017511288,"a9ec3ce3ee8cce85",true],[0.06666667,"f708581bfd0c3d56",true]],"1R85e":[[0.014549447,"a9ec3ce3ee8cce85",true],[0.06666667,"f708581bfd0c3d56",true]],"1R85f":[[0.018958386,"a9ec3ce3ee8cce85",true],[0.06666667,"f708581bfd0c3d56",true]],"1R85g":[[0.020071525,"a9ec3ce3ee8cce85",true],[0.06666667,"f708581bfd0c3d56",true]],"1R85h":[[0.03341832,"a9ec3ce3ee8cce85",true],[0.06666667,"08a49f43eced1d2e",true]]}
Object.assign(notes78,notes85)
const lightHold86={"791177849":16505,"364982562":20927,"397696108":14400,"322984047":17592,"45593111":15859,"745323299":20262}
export class BattleSound {
 constructor(){
  this.voices=new Set()
  this.last=new Map()
  this.stats={decoded:0,events:0,hits:0,hurt:0,steps:0,contacts85:0,early85:0,fades85:0,recoveredLight86:0}
 }
 async prepare(key){
  const res=await fetch('./ce161.bin?v=7e5248cee92fe8ec')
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
  this.output=root
  const bus=this.bus=ctx.createDynamicsCompressor()
  bus.threshold.value=-9;bus.knee.value=6;bus.ratio.value=5
  bus.attack.value=.003;bus.release.value=.16;bus.connect(root)
 }

 measure90(started){
  if(!this.ctx||this.ctx.state!=='running')return
  const render=(performance.now()-started)/1000
  if(render>.001&&render<.080)this.cost90=this.cost90?this.cost90*.8+render*.2:render
 }
 cancel90(a=null){
  if(!this.queue90?.length)return
  for(let j=this.queue90.length-1;j>=0;j--){
   const p=this.queue90[j]
   if(a&&a!==p.a)continue
   this.queue90.splice(j,1)
   for(const v of p.voices)this.fade78(v,this.ctx.currentTime)
  }
 }
 accept90(a,at,id){
  const j=this.queue90?.findIndex(p=>p.a===a&&p.at===at&&p.id===id)??-1
  if(j<0)return false
  const p=this.queue90.splice(j,1)[0]
  if(!p.owned)for(const v of p.voices)v.owner=null
  return true
 }
 plan90(a,stun,elapsed){
  const x=this.ctx
  if(!x||x.state!=='running'||!this.events||!this.routes)return
  if(this.queue90?.some(p=>p.a!==a))this.cancel90()
  if(!(elapsed>.004&&elapsed<.064)||stun>0||!a||a.t<.1||!(a.skill>=0&&a.skill<4))return
  this.minStep90=Math.min(elapsed,(this.minStep90||elapsed)*1.01)
  const d=this.delta90=this.delta90?this.delta90*.7+elapsed*.3:elapsed
  if(!(this.cost90>0)||!x.getOutputTimestamp)return
  const ts=x.getOutputTimestamp()
  if(!ts||!(ts.contextTime>0&&ts.performanceTime>0))return
  const lag=x.currentTime-ts.contextTime-(performance.now()-ts.performanceTime)/1000
  if(!(lag>.004&&lag<.25))return
  // Estimate the residual queue left after CPU frame submission. Bound by
  // one step, never queue over hitstop, never anticipate damage or dialogue.
  const lead=Math.min(lag-this.cost90,1/60,d*.62)
  if(lead<.003)return
  const interval=Math.min(d,elapsed)
  if(interval<.007||elapsed>d*1.6||elapsed<d*.55)return
  const delay=Math.max(0,(d+elapsed)*.5-lead*.72)
  const events=a.beamRates||a.clip.ev
  const horizon=Math.min(1/60,interval*.70,this.minStep90*.88)
  const plan=(at,id,gain,owned,beam91=null)=>{
   if(!(at>a.t&&at-a.t<=horizon*10)||!id||speaker78[id]!==undefined)return
   if(this.queue90?.some(p=>p.a===a&&p.at===at&&p.id===id))return
   // Integrate the authored playback rates in the same clock as nextTime.
   let remaining=at-a.t
   for(const [k,b,l,,speed] of events)if(k==='rate'){
    const overlap=Math.max(0,Math.min(at,b+l)-Math.max(a.t,b))
    if(overlap)remaining+=overlap*(1/Math.max(.01,Math.min(10,speed))-1)
   }
   if(!(remaining>0&&remaining<=horizon))return
   const voices=[]
   this.play(id,gain,a,this.bus,delay,0,voices,beam91)
   if(voices.length)(this.queue90??=[]).push({a,at,id,voices,owned})
  }
  for(const [at,id,owned]of this.timeline?.['0'+a.name]??[])plan(at,id,.57,owned)
  for(const [type,at,len,key]of a.clip.ev)if(type==='shot'){
   if(key===80000001)plan(at,this.events.tianyan_fire,.57,false)
   if(key===80000002||key===80000005)plan(at,this.events.tianyan_loop,.51,true,[at,len])
  }
 }
 play(id,level=.57,owner=null,output=this.bus,offset78=0,rain85=0,pre90=null,beam91=null){
  if(!this.ctx||!this.routes?.[id])return
  const now=this.ctx.currentTime+offset78
  if(id==='a9ec3ce3ee8cce85'){
   if(now<(this.last.get('body78')??0))return
   this.last.set('body78',now+.16)
  }
  const actor78=speaker78[id]
  const short86=owner!=null&&this.last.get('owner86')===owner&&id==='8687f0bec6a6669f'
  let resume86=false
  if(actor78!==undefined){
   if(hurt78.has(id)){
    const key='hurt'+actor78
    if(now<(this.last.get(key)??0)){
     if(!short86||now<(this.last.get('quiet86')??Infinity))return
     resume86=true
     this.stats.recoveredLight86++
    }
    this.last.set(key,now+((id==='08a49f43eced1d2e'||id==='520ae37ca5ed67f6')?.95:.46))
    if(actor78===1)this.last.set('quiet86',this.last.get(key))
    this.stats.hurt++
   }
   for(const previous of this.voices){
    if(previous.speaker78!==actor78||previous.fading78)continue
    this.fade78(previous,resume86?now:this.ctx.currentTime)
   }
  }
  this.stats.events++
  for(const layer of this.routes[id]){
   const [authored,choices]=layer,ms=beam91?0:authored
   let i=Math.floor(Math.random()*choices.length)
   if(choices.length>1&&i===this.last.get(layer))i=(i+1)%choices.length
   if(resume86)for(let j=0;j<choices.length;j++){
    const q=(i+j)%choices.length
    if(q!==this.last.get(layer)&&(lightHold86[choices[q]]??22080)<=16320){i=q;break}
   }
   if(short86)this.last.set('quiet86',now+(lightHold86[choices[i]]??22080)/48000)
   this.last.set(layer,i)
   const v=this.ctx.createBufferSource(),gain=this.ctx.createGain()
   v.buffer=this.clips[choices[i]]
   gain.gain.value=level
   v.connect(gain);gain.connect(output)
   v.onended=()=>{this.voices.delete(v);gain.disconnect()}
   v.rain85=rain85;v.owner=owner;v.level=gain.gain;v.speaker78=actor78;v.start78=now+ms/1000
   if(beam91&&authored>0){
    v.loopEnd91=beam91[0]+beam91[1]
    v.hold91=owner?.name==='Ray'&&beam91[0]>4?.35:.10
   }
   if(pre90)pre90.push(v)
   this.voices.add(v);v.start(now+ms/1000)
  }
 }
 interrupt(action){
  if(!action||!this.ctx)return
  this.cancel90(action)
  const now=this.ctx.currentTime
  for(const v of this.voices)if(v.owner===action){
   this.fade78(v,now)
  }
 }
 fade78(v,now){
  if(v.fading78)return
  v.fading78=true
  if(v.start78>now){v.stop(now);return}
  v.level.setTargetAtTime(0,now,.009)
  v.stop(now+.045)
 }
 advance(side,name,prev,t,action){
  if(!side&&action)for(const v of this.voices){
   if(v.owner!==action||v.fading78||!(v.loopEnd91>0&&t>=v.loopEnd91))continue
   const fade=this.ctx.currentTime+v.hold91
   v.loopEnd91=-1
   v.level.setValueAtTime(v.level.value,fade)
   v.level.linearRampToValueAtTime(0,fade+.50)
   v.stop(fade+.50)
  }
  for(const [at,id,canStop] of notes78[side+name]??this.timeline?.[side+name]??[]){
   if(prev<at&&t>=at&&(side||!this.accept90(action,at,id)))this.play(id,side?.42:.57,canStop?action:null)
  }
 }
 step(speed){
  if(!this.ctx||!this.routes)return
  const now=this.ctx.currentTime
  if(now<(this.last.get('step')??0))return
  const fast=speed>=this.threshold
  // Median projection of 15 reference transients onto the decoded takes
  // (700–8000 Hz). Preserve the bank's +1 / -5 dB layer difference.
  // Route directly to master so combat compressor makeup cannot boost steps.
  const level=.0231
  this.play(fast?'snow1':'snow0',level*(fast?10**(-6/20):1),null,this.output)
  this.last.set('step',now+.115);this.stats.steps++
 }
 hit(foe,kind,damage,alive,victim78){
  if(!this.events||!this.ctx)return
  const now=this.ctx.currentTime,side=+foe
  const hard=damage>=65||kind==='Heavy'||kind==='Hammer'||kind==='Riposte'
  const impact=!foe?'enemy':kind===1||kind===2?'bullet_sword_hit_thunder':hard?'weapon_impact_high':'spire_impact_mid'
  this.stats.contacts85++
  if(foe)this.last.set('owner86',alive&&!hard&&typeof kind==='string'?victim78?.action:null)
  const next85=this.last.get('hit'+side)??0
  const rain85=foe&&kind===2&&!hard
  const last85=this.last.get('rain85')??-1,seq85=this.last.get('seq85')??0
  const gap85=now-last85,close85=rain85&&gap85<.18&&next85===last85+.075
  if((now>=next85||close85&&gap85+1e-8>=1/60)&&this.routes?.[this.events[impact]]){
   if(close85)for(const v of this.voices){
    if(!v.rain85||v.rain85>=seq85||v.fading78)continue
    // The same 2160 samples at 48 kHz as the native cue mixer.
    v.fading78=true
    v.level.setValueAtTime(v.level.value,now)
    v.level.linearRampToValueAtTime(0,now+.045)
    v.stop(now+.045)
    this.stats.fades85++
   }
   this.play(this.events[impact],hard?.75:close85?.445:.49,null,this.bus,0,rain85?seq85+1:0)
   if(rain85){
    this.last.set('rain85',now);this.last.set('seq85',seq85+1)
    if(now<next85)this.stats.early85++
   }
   this.last.set('hit'+side,now+(hard?.10:.075));this.stats.hits++
  }
  if(!alive)return
  const active78=victim78?.action
  if(active78&&notes78[side+active78.name]&&!notes85[side+active78.name])return
  if(foe){
   const reaction=victim78?.impact70
   if(!reaction||reaction.force<=.01||reaction.time>.00001)return
   if(reaction.full85&&active78?.name===reaction.clip)return
   for(const [at,id,canStop] of notes78['1'+reaction.clip]??[]){
    this.play(id,.42,canStop?active78:null,this.bus,at)
   }
  }else this.play(this.events[hard?'0hard':damage>=24?'0mid':'0light'],.73,active78)
 }
 stop(){
  for(const voice of this.voices)voice.stop()
  this.voices.clear();this.last.clear()
  this.queue90=[];this.delta90=0;this.minStep90=0
 }
}
