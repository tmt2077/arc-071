import * as T from 'three'
import {$,all,load,clamp,v,view,forward,mix,damp,smooth,angle,rad} from './loader.js'
import {observePrograms} from './survey.js'
import {startPrograms} from './preheat.js'
import {summits} from './summits.js'
import {ambience} from './weather.js'
import {rawSupport} from './palette.js'
import {diagnostics} from './bench.js'
import {connectGPU} from './gpu.js'
import {prepareSoles} from './pressure.js'
import {stage,architecture,terrain} from './world.js'
import {optics} from './lens.js'
import {stream,prepareVis120} from './levels.js'
import {lighting} from './light.js'
import {beginPose,endPose} from './secondary.js'
import {actors} from './rig.js'
import {mountLibrary} from './destined-library.js'
import {Destined,prepareDestined} from './destined.js'
import {prepareAvatar} from './avatar.js'
import {Encounter,courtStart} from './combat.js'
import {loadLake,sceneSwitch} from './ice.js'
import {loadMarsh} from './marsh.js'
import {Effects} from './effects.js'
import {frames as loadPlates,enemyBar} from './interface.js'
import {AudioBed} from './sound.js'

const canvas=$('stage')
const touch=document.createElement('div')
const arts=['眼','剑','阵','霆']
const slots=arts.map((name,i)=>{
 const a=document.createElement('div');a.className='sig'
 a.innerHTML='<em>'+name+'</em><svg viewBox="0 0 64 64" aria-hidden="true"><circle r="29" cx="32" cy="32" stroke="#121216e6"/><circle r="29" cx="32" cy="32" pathLength="100" stroke="#ddb677" stroke-dasharray="100" stroke-dashoffset="0"/></svg><label></label><strong>'+(i+1)+'</strong>'
 a.ring=a.querySelector('circle:last-child');a.timer=a.querySelector('label')
 $('arts').append(a);return a
})
let s,c,fx,ground,running=false,paused=false,clean=false,info=false,fps=0,last=0,ready=false
let orbit=0,arm=1120,focus=v(),eye=0,boomLimit=Infinity,clearance=0
const audio=new AudioBed()
const opening={yaw:.009,pitch:-.294,arm:740,side:137,height:255}
const keys=new Set(),input={
 down:k=>keys.has(k),get sprint(){return keys.has('ShiftLeft')||keys.has('ShiftRight')},
 reset(){
  keys.clear();this.yaw=opening.yaw;this.pitch=openingPitch();this.zoom=1;this.portrait=false;this.mouse=false
  const origin=ground.start??courtStart
  this.hasMoved=false;this.vista=true;this.settling=0;orbit=0;arm=opening.arm;eye=0;boomLimit=Infinity;focus.set(origin[0],origin[1]+opening.side,ground.floor(...origin)+opening.height)
 },
 hallView149(){
  const review=__TEST__?window.review:null
  return !(review&&!review.front146Capture&&(review.auditView||review.pullInput))
 },
 direction(){
  const x=+keys.has('KeyW')-keys.has('KeyS'),y=+keys.has('KeyD')-keys.has('KeyA')
  const yaw=c?.hallView149&&!this.portrait&&this.hallView149()?c.hallView149.yaw:this.yaw
  return forward(yaw).multiplyScalar(x).addScaledVector(forward(yaw+Math.PI/2),y).normalize()
 }
}
function openingPitch(){return ground.marsh?-.085:ground.ice?-.087:opening.pitch}
function atGate(p){return ground.atGate?ground.atGate(p):p.x>=6500&&Math.abs(p.y)<670}
function cursor(){return document.pointerLockElement===canvas}
function capture(){
 if(!cursor()&&canvas.requestPointerLock)try{canvas.requestPointerLock()?.catch(()=>{})}catch{}
}
function enter(close=false){
 if(!ready||s.meter?.open)return
 $('cover').hidden=true;running=true;input.portrait=close;c.intro=!close;c.lock=false
 audio.start();capture();last=performance.now()
}
// Start optional motions during scene assembly, after the first transfer. A slow
// mirror never holds up entry or swaps a running character mid-stride.
const preference224='arc-071.motion-style'
function prepareStyles(key){
 let wants=false,loading=false,assets,rig,failed=false,requested
 try{wants=localStorage.getItem(preference224)==='destined'}catch{}
 const yang=$('styleYang224'),dest=$('styleDest224'),change=$('changeStyle224'),browse=$('browse224')
 const refresh=()=>{
  const active=!!c?.destined?.enabled
  yang.setAttribute('aria-pressed',String(!active))
  dest.setAttribute('aria-pressed',String(active))
  dest.textContent=failed?'天命人 · 重试':loading?'天命人 · 载入中':'天命人'
  change.textContent=failed?'重试天命人身法':loading?'身法 · 载入中':'身法 · '+(active?'天命人':'杨戬')
  change.title=active?'切换为杨戬身法':'切换为天命人身法'
  browse.textContent=failed?'重试招式谱':loading?'招式谱载入中':'招式谱 · L'
  $('styleMsg224').textContent=failed?'天命人身法未载入，可重试。杨戬身法可用。':loading?'杨戬身法可用，正在读取天命人动作。':active?'天命人身法可按住 B 蓄力，松开劈棍。':'杨戬身法使用原轻击、闪避和步态。'
  $('staffGuide224').hidden=!active
  document.documentElement.dataset.style224=active?'destined':'yang'
 }
 function choose(on,save=true){
  const d=c?.destined
  if(on&&!d){if(!loading)request();return}
  if(d&&d.enabled!==on){
   if(c.p.action?.tm)c.finish(c.p)
   d.reset();d.enabled=on
   c.buffer=null
   if(!c.p.action)c.p.vel.set(0,0,0)
  }
  wants=on
  if(save)try{localStorage.setItem(preference224,on?'destined':'yang')}catch{}
  refresh()
 }
 function install(){
  if(!rig||!assets||c.destined)return
  const d=new Destined(assets,c,s)
  d.enabled=false
  mountLibrary(d,pause,choose)
  c.destined=rig.destined=d
  assets=null
  if(!running||paused)choose(wants,false)
  else{refresh();c.note('天命人身法已就绪，按 L 切换',2)}
 }
 async function request(){
  if(loading||c?.destined)return
  loading=true;failed=false;refresh()
  try{requested=prepareDestined(key);assets=await requested;install()}
  catch(error){failed=true;if(__TEST__)console.warn('天命人动作库未就绪',error)}
  finally{loading=false;refresh()}
 }
 yang.onclick=()=>choose(false)
 dest.onclick=()=>{wants=true;choose(true)}
 change.onclick=()=>{wants=!c.destined?.enabled;choose(wants)}
 browse.onclick=()=>{
  if(c.destined){c.destined.showLibrary(paused);return}
  if(!loading)request()
  if(!paused)c.note('天命人动作载入中，仍可使用杨戬身法',2)
 }
 chooseStyle=choose
 needMotions=async()=>{if(!c.destined)await (loading?requested:request())}
 request()
 return actor=>{rig=actor;install();refresh()}
}
function pause(open,title='暂停'){
 if(!running)return
 paused=open;$('menu').hidden=!open;$('menuTitle').textContent=title;keys.clear()
 if(open){c.destined?.releaseStaff(true);c.end107('',true);document.exitPointerLock?.();audio.pause(true)}
 else{audio.pause(false);capture();last=performance.now()}
}
function fullscreen(){
 try{(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>{})}catch{}
}
// Keyboard events and menu actions can arrive while the animation workers own
// their output buffers. Start the next round at a frame boundary after all jobs return.
let restartQueued=false
function retry(){restartQueued=true;if(paused)audio.original.retireDonut153()}
function resetAtBoundary(){
 restartQueued=false
 $('modeNote').textContent=''
 c.reset();c.track92=null;c.rest92=0;c.fit81=null;c.shake=0;c.auto=0;c.lastSwing='';clean=false;fx.red=0;focus.copy(c.p.p).add(v(0,opening.side,opening.height))
}
$('begin').onclick=()=>enter();$('study').onclick=()=>enter(true)
// Wait until all pose jobs finish before reparenting either rig. A rejected
// or cancelled download leaves the current match and camera intact.
let pendingRole=null,modelReady,chooseStyle,needMotions
function showRole(on){
 $('heroYang').setAttribute('aria-pressed',String(!on))
 $('heroDest').setAttribute('aria-pressed',String(on))
 $('changeHero').textContent='角色 · '+(on?'天命人':'杨戬')
 $('changeHero').title='切换至'+(on?'杨戬':'天命人')
 document.documentElement.dataset.avatar=on?'destined':'yang'
}
function changeAtBoundary(){
 const {on,model,keepStyle}=pendingRole
 pendingRole=null
 const d=c.destined
 model.activate(on)
 if(d){
  if(c.p.action?.tm)c.finish(c.p)
  d.reset();d.bank.native=on?model.poses:null
 }
 c.p.feet={};c.p.sink=0;c.p.vel.set(0,0,0)
 c.buffer=null
 if(!keepStyle)chooseStyle(on)
 showRole(on)
 if(!keepStyle)try{localStorage.setItem('arc-071.avatar',on?'destined':'yang')}catch{}
 if(paused)caption($('modeNote'),'已换为'+(on?'天命人':'杨戬'))
 trip=null;$('crossing').close()
}
let activateScene,trip=null,pendingScene=null,currentPlace='hall'
function prepareTravel(key){
 document.documentElement.dataset.scene=currentPlace
 const panel=$('crossing')
 const report=(label,t)=>{
  caption($('travelStage'),label)
  const progress=Math.floor(100*t)+'%'
  caption($('travelPercent'),progress);$('travelBar').style.width=progress
 }
 function cancel(){
  trip?.abort();trip=null;pendingScene=null;pendingRole=null
  if(panel.open)panel.close()
 }
 async function swap(on,keepStyle=false){
  if(!ready||trip||s.meter?.open||!!c.p.rig.avatar===on||running&&!paused)return
  const current=trip=new AbortController()
  $('travelRetry').hidden=true
  $('travelRetry').onclick=()=>{cancel();swap(on,keepStyle)}
  caption($('placeLabel'),on?'切换至天命人':'切换至杨戬')
  caption($('travelBack'),'取消')
  report(on?'检查人物动作':'准备入场',0)
  if(!panel.open)panel.showModal()
  try{
   if(on&&!modelReady){
    await needMotions()
    if(trip!==current)return
    if(!c.destined)throw Error('动作资源尚未就绪')
    modelReady=await prepareAvatar(key,c.p.rig,c.destined.bank,report,current.signal,s)
   }
   if(trip!==current)return
   report('准备入场',1)
   pendingRole={on,model:modelReady,keepStyle}
  }catch(error){
   if(trip!==current)return
   if(__TEST__)console.warn('avatar',error)
   current.abort();trip=null
   report('载入未完成，原角色可继续游玩',0)
   caption($('travelBack'),'返回');$('travelRetry').hidden=false
  }
 }
 $('heroYang').onclick=()=>swap(false)
 $('heroDest').onclick=()=>swap(true)
 $('changeHero').onclick=()=>swap(!c.p.rig.avatar)
 showRole(false)
 try{if(localStorage.getItem('arc-071.avatar')==='destined')queueMicrotask(()=>swap(true,true))}catch{}
 const maps=new Map()
 const places={hall:'正殿',lake:'冰湖',marsh:'白雾泽'}
 async function travel(id){
  if(!ready||s.meter?.open||currentPlace===id||trip||(running&&!paused))return
  const current=trip=new AbortController()
  $('travelRetry').onclick=()=>travel(id)
  $('travelRetry').hidden=true
  caption($('travelBack'),'取消')
  caption($('placeLabel'),(id==='hall'?'返回':'前往')+places[id])
  report((id==='hall'?'返回':'载入')+places[id],0)
  if(!panel.open)panel.showModal()
  try{
   if(id!=='hall'&&!maps.has(id)){
    const load=id==='lake'?loadLake:loadMarsh
    const map=await load(s,key,(label,t)=>{if(trip===current)report(label,t)},current.signal)
    if(trip!==current){map.dispose?.();return}
    maps.set(id,map)
   }
   if(trip!==current)return
   activateScene??=sceneSwitch(s,c,fx)
   report('准备入场',1)
   pendingScene={id,map:maps.get(id)}
  }catch(err){
   if(trip!==current)return
   if(__TEST__)console.warn('travel',id,err)
   current.abort();trip=null
   report(places[id]+'载入失败，可重试或返回',0)
   caption($('travelBack'),'返回');$('travelRetry').hidden=false
  }
 }
 panel.oncancel=e=>{e.preventDefault();cancel()}
 $('travelBack').onclick=cancel
 $('toHall').onclick=()=>travel('hall')
 $('toLake').onclick=()=>travel('lake')
 $('toMarsh').onclick=()=>travel('marsh')
 $('switchScene').onclick=()=>travel(currentPlace==='hall'?'lake':'hall')
 $('secondScene').onclick=()=>travel(currentPlace==='marsh'?'lake':'marsh')
}
function crossAtBoundary(){
 const {id,map}=pendingScene
 pendingScene=null
 ground=activateScene(map)
 currentPlace=id
 document.documentElement.dataset.scene=id
 if(__TEST__)window.review.ground=ground
 if(paused)audio.original.retireDonut153()
 resetAtBoundary()
 const [name,next,verse]=id==='marsh'?['白雾泽','入　泽','黑风山 · 白衣秀士']:
  id==='lake'?['冰湖','入　湖','千山覆雪，冰镜照心。']:['正殿','入　殿','风雪压檐，殿前问道。']
 $('toLake').setAttribute('aria-pressed',String(id==='lake'))
 $('toHall').setAttribute('aria-pressed',String(id==='hall'))
 $('toMarsh').setAttribute('aria-pressed',String(id==='marsh'))
 $('begin').firstChild.nodeValue=next
 caption($('trialPlay'),next);caption($('benchScene'),name)
 caption($('verse'),verse)
 $('area').firstChild.nodeValue=id==='marsh'?'黑 风 山':'小 雷 音 寺'
 caption($('area').querySelector('div'),Array.from(name).join('　'))
 caption($('switchScene'),id==='hall'?'前往冰湖':'返回正殿')
 caption($('secondScene'),id==='marsh'?'前往冰湖':'前往白雾泽')
 if(paused)caption($('modeNote'),'已切换至'+name+'，按继续入场')
 trip=null;$('crossing').close()
}
$('fullscreen').onclick=fullscreen;$('resume').onclick=()=>pause(false);$('restart').onclick=()=>{retry();pause(false)}
$('quality').onclick=()=>{s.tune((s.quality+1)%3);qualityLabel()}
function qualityLabel(){
 $('quality').textContent='画质 · '+['流畅','标准','精细'][s.quality]
 $('lighting').disabled=s.quality<2
 $('lighting').textContent='光照 · '+(s.quality===2&&s.enhanced?'增强':'基础')
 $('pixelCap').textContent='分辨率 · '+(s.cap?'上限 1080p':'自动')
}
$('sound').onclick=()=>{audio.mute=!audio.mute;audio.pause(paused);$('sound').textContent='总音 · '+(audio.mute?'关':'开')}
const opponent99=['实战','站桩','空场']
$('opponent').onclick=()=>{
 c.opponent=(c.opponent+1)%opponent99.length
 $('opponent').textContent='对手 · '+opponent99[c.opponent]
 $('modeNote').textContent=ground.marsh?'继续后从白雾泽重新开始':ground.ice?'继续后从冰湖重新开始':'继续后从广场重新开始'
 retry()
}
$('music').onclick=()=>{
 audio.setMusic(!audio.music)
 $('music').textContent='配乐 · '+(audio.music?'开':'关')
 $('music').setAttribute('aria-pressed',String(audio.music))
}
$('reload').onclick=()=>location.reload()
const actions={Digit1:'Eye',Digit2:'Fly',Digit3:'Storm',Digit4:'Ray',Numpad1:'Eye',Numpad2:'Fly',Numpad3:'Storm',Numpad4:'Ray',KeyJ:'Light',Space:'Dodge',KeyQ:'Block',KeyF:'Heal'}
addEventListener('keydown',e=>{
 if(!ready||e.metaKey||e.altKey||$('crossing').open)return
 let k=e.code
 if(s.meter?.open){if(k==='Escape')s.meter.close();return}
 if(!running){if(k==='Enter'&&e.target===document.body)enter();return}
 if(e.ctrlKey&&k!=='ControlLeft'&&!['KeyW','KeyS','KeyA','KeyD'].includes(k))return
 if(['Backspace','Tab','Space','Home','F1'].includes(k))e.preventDefault()
 if(e.repeat)return
 if(k==='KeyG'){fullscreen();return}
 if(k==='KeyM'){$('sound').click();if(!paused)c.note(audio.mute?'声音已关':'声音已开');return}
 if(k==='KeyL'){e.preventDefault();$('browse224').click();return}
 if(k==='KeyH'||k==='F1'||k==='KeyP'||k==='Escape'){pause(!paused,k==='KeyH'||k==='F1'?'招式与操作':'暂停');return}
 if(k==='KeyR'){
  if(e.isComposing||e.target?.isContentEditable||e.target?.matches?.('textarea,input:not([type=range]):not([type=button])'))return
  retry()
  if(paused)pause(false)
  return
 }
 if(paused)return
 keys.add(k)
 if(k==='Enter'&&c.outcome==='lost'){retry();return}
 if(k==='KeyB'&&c.destined?.enabled){c.destined.beginStaff();return}
 if(k==='KeyU')clean=!clean
 if(k==='KeyI')info=!info
 if(k==='KeyE'&&c.outcome==='won'){
  if(atGate(c.p.p)){
   c.p.hp=c.p.lag=c.p.max;c.stam=c.mana=100;c.hpTonic=2;c.cd.fill(0);c.rested=true;audio.cue(20,.6)
   c.note('气血、气力和法力已恢复',2.1)
  }else c.note(ground.marsh?'穿过水面，在水榭前按 E 调息':ground.ice?'沿石阶登岛，在庙门前按 E 调息':'沿中阶登殿，在殿门前按 E 调息')
 }
 if(k==='KeyK'){c.begin107('KeyK');return}
 if(k==='KeyV'&&c.p.hp){
  c.end107('',true)
  input.portrait=!input.portrait;c.intro=false;input.settling=.96;c.lock=false;c.auto=0;input.mouse=false;input.zoom=1
  if(!input.portrait){input.pitch=-.09;input.yaw=c.p.yaw}
 }
 if(k==='Tab')c.toggleLock()
 if(k==='Home'||k==='Backspace'){
  c.intro=k==='Home';input.yaw=c.intro?opening.yaw:0;input.pitch=c.intro?openingPitch():-.088
  input.portrait=false;input.mouse=false;c.lock=false;input.zoom=1
 }
 if(actions[k])c.bufferAction(actions[k])
})
addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='KeyB')c?.destined?.releaseStaff(paused||restartQueued);if(e.code==='KeyK')c?.end107('KeyK',paused||restartQueued)})
canvas.oncontextmenu=e=>e.preventDefault()
// A button change while another mouse button is down is a mousedown, not
// another pointerdown. Consume it before the browser starts auto-scrolling.
addEventListener('mousedown',e=>{
 if(e.button!==1||!running||paused||!ready||s.meter?.open)return
 e.preventDefault();e.stopImmediatePropagation()
 if(!cursor())capture()
 c.toggleLock()
},true)
canvas.onauxclick=e=>{if(e.button===1)e.preventDefault()}
canvas.onmousedown=e=>{
 if(!running||paused||!ready||(e.button!==0&&e.button!==2))return
 e.preventDefault();capture()
 keys.add('Mouse'+e.button)
 if(e.button===2)c.begin107('Mouse2');else c.bufferAction('Light')
}
addEventListener('mouseup',e=>{keys.delete('Mouse'+e.button);if(e.button===2)c?.end107('Mouse2',paused||restartQueued)})
addEventListener('pointercancel',()=>c?.end107('Mouse2',true))
addEventListener('mousemove',e=>{
 if(!running||paused||!ready||c.aim||(!cursor()&&e.buttons===0))return
 if(Math.abs(e.movementX)+Math.abs(e.movementY)>420)return
 if(!e.movementX&&!e.movementY)return
 input.mouse=true;c.intro=false
 if(input.portrait){orbit+=e.movementX*.004;input.pitch=clamp(input.pitch-.0025*e.movementY,-.49,.45)}
 else {input.yaw=angle(input.yaw+.00168*e.movementX);input.pitch=clamp(input.pitch-.00157*e.movementY,-.95,.72)}
})
canvas.onwheel=e=>{
 if(!running||paused)return
 const hall=c.hallView149&&!input.portrait&&input.hallView149()
 input.zoom=clamp(input.zoom*Math.exp(clamp(e.deltaY,-200,200)*.001),input.portrait?.272:.66,hall?1.85:1.55)
}
addEventListener('blur',()=>{if(running&&!paused)pause(true)})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running&&!paused)pause(true)})
document.addEventListener('pointerlockchange',()=>{if(!cursor()&&running&&!paused)pause(true)})

function cameraTrack92(c,src,yaw,pitch,t,dt,lock){
 const {p,e}=c
 const axis=e.hp?Math.atan2(e.p.y-p.p.y,e.p.x-p.p.x):p.yaw
 if(!src||src.owner!==p.action){
  src=c.track92={owner:p.action,base:axis,start:p.action.mark99?.clone()||p.p.clone(),yawVel:0,pitchVel:0}
  src.base=p.action.front99??axis
 }
 const smoothAt=(a,b)=>smooth(t,a,b)
 const open=smoothAt(.74,4.13)
 const leave=smoothAt(14.54,17.46)
 src.hold=open*(1-leave)
 const arc=smoothAt(14.65,17.66)*(1-smoothAt(19.53,20.8))
 const fall=smoothAt(19.51,20.13)
 const release=smoothAt(20.8,23.64)
 const track=angle(src.base+(-30+12.8*open-9.8*leave+8*smoothAt(17.55,19.45))*rad)
 const back=lock?axis-12.5*rad:axis-41*rad
 const desired=angle(track+angle(back-track)*release)
 const tilt=(-8+3.8*src.hold+13.8*arc-4.5*release)*rad
 const velocity=(d,k,limit,vel)=>mix(vel,clamp(k*d,-limit*rad,limit*rad),damp(10,dt))
 src.yawVel=velocity(angle(desired-yaw),4.4,32+17*release,src.yawVel)
 src.pitchVel=velocity(tilt-pitch,6.3,17+10*fall,src.pitchVel)
 src.yaw=angle(yaw+dt*src.yawVel)
 src.pitch=clamp(pitch+dt*src.pitchVel,-.74,.62)
 const f=forward(src.base),r=forward(src.base+Math.PI/2)
 const pivot=src.start.clone().addScaledVector(f,-566).addScaledVector(r,428)
 pivot.z+=667
 const combat=e.hp?p.p.clone().lerp(e.p,.34):p.p.clone()
 const groundZ=e.hp?mix(p.p.z,e.p.z,.35):p.p.z
 const point=p.p.clone().addScaledVector(forward(src.yaw+Math.PI/2),108)
 point.addScaledVector(f,clamp(c.gap*.135,0,182))
 point.lerp(pivot,smoothAt(1.45,3.51)).lerp(combat,leave)
 point.z=mix(groundZ+228,pivot.z,open)
 point.z=mix(point.z,groundZ+374+311*arc-135*fall,leave)
 const end=p.p.clone().addScaledVector(forward(src.yaw+Math.PI/2),121)
 end.addScaledVector(forward(axis),Math.min(c.gap*.105,170));end.z+=221
 point.lerp(end,release)
 // Continuous perspective. FOV no longer snaps when the two-body section ends.
 const distance=1190+2025*src.hold+775*leave+240*arc-172*fall
 src.dist=mix(distance,930+clamp(260-.18*c.gap,55,240),release)
 src.fov=74+8.0*src.hold+4.8*arc
 src.point=point
 return src
}
function filter92(src,dt){
 if(!src.centre){src.centre=focus.clone();src.rate=v()}
 const dx=src.point.clone().sub(src.centre)
 const limit=src.owner.t<3?752:536
 const v92=dx.multiplyScalar(5.32).clampLength(0,limit)
 src.rate.lerp(v92,damp(10,dt))
 src.centre.addScaledVector(src.rate,dt)
 return src.centre
}

function emptyView146(c,input,high,dt,moving){
 // Replay cameras and portrait mode can still supply their own views.
 if(!c.hallView149||!input.hallView149()||c.e.hp>0||input.portrait){
  c.emptyView146=null
  return null
 }
 const {p}=c,a=p.action,t=a?.t??-1
 const casting=!!(a&&(a.melee||a.skill>=0))
 const storm=a?.name==='Storm'||a?.name==='Storm60'
 const lift=storm?smooth(t,.38,2.44)*(1-smooth(t,14.5,17.05)):0
 const finish=storm?smooth(t,14.1,17.15)*(1-smooth(t,21.6,23.9)):0
 const spread=storm?120+190*lift+226*finish:
  a?.name==='Ray'?210:a?.name==='Fly'?120:a?.name==='Eye'?84:casting?72:0
 const airborne=smooth(high,35,510)
 const distance=2320+spread+70*airborne
 const newRound=c.hallView149.cameraRound!==c.round
 const state=c.emptyView146??(c.emptyView146={arm:distance,view:72.525,eyeSide:p.p.y,point:v()})
 state.arm=mix(state.arm,distance,damp(5.9,dt))
 state.view=mix(state.view,72.525+2.5*lift+1.5*finish,damp(5.4,dt))
 state.eyeSide=mix(state.eyeSide,clamp(p.p.y,-3600,3600),damp(moving?6.9:5.0,dt))
 // The small offset is in the opening composition, not a lock.
 // Preserve manual azimuth and pitch. Orbit around the player, including
 // when the user has turned the camera all the way away from the facade.
 const base194=-.0164
 if(!input.mouse){
  input.pitch=.01376
  input.yaw=base194+Math.atan2(-state.eyeSide,Math.max(1400,6480-p.p.x+state.arm*input.zoom*Math.cos(input.pitch)))
 }
 state.pitch=input.pitch-.021*finish
 state.yaw=input.yaw
 const reach=state.arm*input.zoom*Math.cos(state.pitch)
 state.point.set(p.p.x,input.mouse?p.p.y:state.eyeSide,p.p.z+266+high*.80+46*lift+34*finish)
 state.point.addScaledVector(forward(state.yaw-base194+Math.PI/2),Math.sin(base194)*reach)
 c.hallView149.yaw=state.yaw
 c.hallView149.castYaw=angle(state.yaw+Math.PI)
 if(newRound){
  c.hallView149.cameraRound=c.round
  focus.copy(state.point);arm=state.arm*input.zoom;boomLimit=Infinity
 }
 return state
}

function camera(dt){
 const {p,e,gap,aim}=c
 const move=p.vel.length()>12
 if(move){input.hasMoved=true;input.portrait=false;c.intro=false}
 // Let the view settle briefly when leaving the opening pose. Once a
 // lock ends, keep its last pitch, including the final combat composition.
 if((input.vista&&!c.intro)&&!input.mouse)input.settling=.96
 input.vista=c.intro
 input.settling=Math.max(0,input.settling-dt)
 const close=input.portrait
 if(!close&&input.zoom<.66)input.zoom=1
 eye=mix(eye,close?1:0,damp(6,dt))
 const native=!!p.rig.avatar
 const high=clamp(p.rig.pin('pelvis').z-p.p.z-(native?125:195),0,620)
 const airborne=smooth(high,35,490),runningFast=!!(input.sprint&&move&&(!p.action||p.action.to!==undefined)&&!c.winded)
 const cast81=p.action?.name==='Storm'?p.action.t:-1
 const front146=emptyView146(c,input,high,dt,move)
 const shot92=!front146&&cast81>=0&&(aim||(!e.hp&&!input.mouse))&&!close&&eye<.01?cameraTrack92(c,c.track92,input.yaw,input.pitch,cast81,dt,c.lock):null
 if(shot92)c.rest92=1.22
 else{c.track92=null;c.rest92=Math.max(0,(c.rest92||0)-dt)}
 const combo=formation81(cast81)
 const split81=smooth(cast81,.42,1.32)*(1-smooth(cast81,14.86,16.7))
 const array=smooth(combo,1.266667,2.29)*(1-smooth(combo,8.31,9.47))
 const gather=smooth(combo,4.95,6.41)*(1-smooth(combo,8.14,9.09))
 let d=c.intro?opening.arm:930+airborne*350+(runningFast?102:0)
 if(shot92){
  input.yaw=shot92.yaw;input.pitch=shot92.pitch;d=shot92.dist
 }else if(aim){
  let cast=p.action?.name
  const ray=cast==='Eye'||cast==='Ray'||(cast81>=0&&combo<0),rain=combo>=0
  const offset=ray?40:rain?19-array*10+gather*14:cast==='Fly'?24:12.5+21*(1-smooth(gap,320,860))
  const target=Math.atan2(e.p.y-p.p.y,e.p.x-p.p.x)-offset*rad
  const turnLimit=dt*mix(c.lock?194:152,54,smooth(c.rest92,0,.76))*rad
  const err=angle(target-input.yaw)
  const step=mix(err,err*damp(4.65,dt),smooth(c.rest92,0,.72))
  input.yaw=angle(input.yaw+clamp(step,-turnLimit,turnLimit))
  input.pitch=mix(input.pitch,(ray?-8:rain?mix(-9.3-airborne*7.6,25.4-gather*5.3-19.2*smooth(combo,7.81,8.51),array):-12.5-airborne*7.5)*rad,clamp(5*dt))
  d+=clamp(260-.18*gap,55,240)+(rain?90:ray?-139+133*split81:0)
  if(array)d=mix(d,1530+gather*148-315*smooth(combo,7.97,8.42),array)
  // Manual lock survives distance changes and attack transitions.
 }else if(!input.mouse&&!c.intro&&input.settling>0)input.pitch=mix(input.pitch,(close?-2:-6)*rad,clamp(5.1*dt))
 if(!input.mouse||!close)orbit+=angle((close?p.yaw+169*rad-input.yaw:0)-orbit)*damp(7,dt)
 if(!close&&Math.abs(orbit)<.001)orbit=0
 const ordinary75=aim&&!close&&!['Eye','Fly','Storm','Storm60','Ray'].includes(p.action?.name)
 const compose93=shot92&&c.lock?smooth(cast81,20.8,23.64):0
 const near75=(ordinary75?1:compose93)*(1-smooth(gap,345,876))
 const smoothing75=damp(mix(near75>c.swing75?5.65:7.5,1.75,smooth(c.rest92,0,.81)),dt)
 c.swing75=mix(c.swing75,near75,smoothing75)
 c.legacy75=mix(c.legacy75,(ordinary75?1:compose93)*21*(1-smooth(gap,320,860)),smoothing75)
 d-=141*c.swing75
 const impulse=Math.min(1.5,c.shake),hold99=shot92?.hold||0,kick=impulse*impulse*(1-hold99)
 fx.syncStorm109(c)
 const end99=cast81>=0?p.action.age-25.724631:(fx.storm109?.carry?c.time-fx.storm109.at:10)
 shade99(end99)
 let yaw=input.yaw+orbit+(c.legacy75-77*c.swing75)*rad+kick*(.006*Math.sin(c.time*75)+.0027*Math.sin(c.time*133)),pitch=input.pitch+kick*(.0062*Math.sin(c.time*93)+.002)
 // Preserve the control yaw. Swing the viewing arm only. A short,
 // smooth side bias frees the blade from the back silhouette on landing.
 const act107=p.action
 const arg107=act107?.t||0
 const mode107=act107?.name
 const activity107=mode107==='Heavy'?smooth(arg107,.44,1.65)*(1-smooth(arg107,2.37,3.28)):
  mode107==='Light'?smooth(arg107,1.63,2.56)*(1-smooth(arg107,3.07,3.62)):0
 const weight107=(front146||close||shot92||!aim&&input.mouse)?0:activity107
 const direction107=aim?-1:1
 const amount107=aim?Math.max(0,1-1.42*c.swing75):1
 c.view107=mix(c.view107,weight107*direction107*amount107,damp(5.1,dt))
 c.high107=mix(c.high107,weight107,damp(7.0,dt))
 yaw+=rad*34*c.view107
 pitch=mix(pitch,Math.min(pitch,-.267),.92*c.high107)
 d-=kick*13
 const subjects81=cast81>=0&&(aim||shot92)&&!close&&eye<.01?gatherSplit81(c):null
 if(shot92&&subjects81){
  subjects81.rawPoint=shot92.point.clone()
  d=Math.max(d,shot92.dist*clamp(1/input.zoom,.8,.97))
 }else if(subjects81&&split81>0)d=mix(d,frameSplit81(c,subjects81,input.yaw,input.pitch,cast81),split81)
 if(front146){
  yaw=front146.yaw;pitch=front146.pitch;d=front146.arm
 }
 if(native&&!shot92&&!front146&&cast81<0)d*=aim?.94:.86
 arm=mix(arm,mix(d,native?305:415,eye)*mix(input.zoom,clamp(input.zoom,1,1.13),hold99),damp(6,dt))
 const rise=native?(c.intro?176:aim?182:153):c.intro?opening.height:p.vel.length()>240&&!p.action?193:221
 let target=p.p.clone().add(v(0,0,rise+high*.66+Math.max(0,Math.sin(pitch))*arm*.89))
 target.addScaledVector(forward(input.yaw+Math.PI/2),(aim?121:c.intro?opening.side:103)*(1-eye))
 if(aim)target.addScaledVector(e.p.clone().sub(p.p).setZ(0).normalize(),Math.min(gap*.105,170))
 if(array){
  target.z=mix(target.z,p.p.z+762-gather*37-358*smooth(combo,7.81,8.53),array)
  target.addScaledVector(forward(input.yaw+Math.PI/2),array*45)
 }
 if(front146)target.copy(front146.point)
 if(!p.hp)target.copy(p.p).add(v(0,0,115))
 if(eye>0)target.lerp(p.rig.pin('head').add(v(0,0,-10+17*smooth(.63-input.zoom,.0,.33))),eye)
 if(subjects81?.point)target.lerp(subjects81.point,split81)
 if(shot92)focus.copy(filter92(shot92,dt)).lerp(shot92.point,.44*smooth(cast81,22.1,23.7))
 else focus.lerp(target,damp(c.rest92>0?6:close?9:p.action?.name==='SlipB'?13.5:11.5,dt))
 // The swing arm and the obstacle ray share the same pivot. The tracking
 // target remains independent, so the swing cannot accumulate each frame.
 const aim75=focus.clone()
 if(c.swing75>.00001){
  aim75.addScaledVector(forward(yaw+Math.PI/2),89*c.swing75)
  aim75.addScaledVector(forward(input.yaw+Math.PI/2),-121*c.swing75)
  aim75.addScaledVector(e.p.clone().sub(p.p).setZ(0).normalize(),Math.min(120,0.326*gap)*c.swing75)
  aim75.z-=39*c.swing75
 }
 const end=aim75.clone().addScaledVector(forward(yaw),-arm*Math.cos(pitch));end.z-=arm*Math.sin(pitch)
 // Reserve clearance ahead of the plinth along the back wall. Ease the
 // reach continuously before doing the exact per-mesh obstruction sweep.
 if(shot92&&end.x< -21435&&aim75.x>end.x+100&&Math.abs(end.y)<2900){
  const over=-21435-end.x
  const trim=(over-276*Math.tanh(over/276))*(1-smooth(Math.abs(end.y),2260,2900))
  end.lerp(aim75,clamp(trim/(aim75.x-end.x),0,.42))
 }
 if(s.levels){
  const desired=aim75.distanceTo(end)
  let visible=s.levels.collision(aim75,end,aim&&!close)
  if(visible<125)visible=ground.ice||ground.marsh?Math.min(desired,Math.max(82,visible)):desired
  boomLimit=Math.min(visible,boomLimit+(desired-boomLimit)*damp(4.3,dt))
  if(!Number.isFinite(boomLimit))boomLimit=visible
  if(boomLimit<desired)end.lerp(aim75,1-boomLimit/desired)
 }
 end.z=Math.max(end.z,ground.floor(end.x,end.y)+28)
 c.lastCamera78=end.clone()
 const cam=s.camera
 cam.position.copy(view(end));cam.lookAt(view(aim75))
 // Keep the D24 quantisation interval below ~1 cm over the combat court.
 // Use smaller steps for inspection, with a continuous transition near obstructions.
 cam.near=mix(4.5,34,smooth(end.distanceTo(aim75),165,466))
 // The recorded lens angles use a 4:3 horizontal gate with a fixed vertical field.
 // Resolve the vertical angle only once, including the continuous portrait transition.
 const vista=74+10*smooth(pitch/rad,-4,10.5)
 const fov=front146?.view??(shot92?shot92.fov:mix(mix(c.lock?74:runningFast?79:vista,99.4-5.2*gather,array),51,eye))-4.25*c.swing75
 cam.fov=2*Math.atan(Math.tan(rad*fov*.5)/Math.min(4/3,cam.aspect))/rad
 // Leave room for both soles during lift and recoil. Adjust the optical
 // axis about the camera only, without driving the collision arm or aim.
 let floorTrim=0
 if(array&&aim&&!close&&!shot92){
  const low=Math.atan(.856*Math.tan(cam.fov*rad*.5))
  const optical=Math.atan2(aim75.z-end.z,Math.hypot(aim75.x-end.x,aim75.y-end.y))
  const cs=Math.cos(yaw),sn=Math.sin(yaw)
  for(const k of ['ball_l','ball_r','foot_l','foot_r']){
   const foot=p.rig.pin(k)
   const along=(foot.x-end.x)*cs+(foot.y-end.y)*sn
   if(along>45)floorTrim=Math.min(floorTrim,Math.atan2(foot.z-end.z-7,along)+low-optical)
  }
  floorTrim=Math.max(-16*rad,floorTrim)*smooth(array,.01,.48)
 }
 clearance=Math.min(floorTrim,mix(clearance,floorTrim,damp(5.8,dt)))
 if(!array||close)clearance=0
 if(clearance<0)cam.rotateX(clearance)
 if(subjects81||c.fit81)fitSplit81(c,subjects81,cam,aim75,end,split81,yaw,dt)
 c.lens106(cam,dt,eye,hold99)
 // End of the authored plunge, even on an empty practice field.
 if(end99>0&&end99<.376&&eye<.01){
  const w=smooth(end99,0,.036)*(1-smooth(end99,.045,.376))
  cam.rotateX(w*(.0128*Math.sin(end99*64)+.0042*Math.sin(end99*115)))
  cam.rotateY(.0057*w*Math.sin(end99*83))
  cam.position.y+=w*(5.8*Math.sin(end99*59)-2.5*Math.sin(end99*86))
 }
 cam.updateProjectionMatrix();cam.updateMatrixWorld()
 if(__TEST__)window.review?.auditView?.(cam)
 s.eye=eye;s.distance=cam.position.distanceTo(view(p.rig.pin('head')))
 s.light(p,c.time,eye)
}
function bar(node,h,lag){
 node.querySelector('b').style.transform='scaleX('+clamp(h)+')'
 if(lag!==undefined&&node.querySelector('i'))node.querySelector('i').style.transform='scaleX('+clamp(lag)+')'
}
function mark113(c){
 const e=c.e,q=e.p,dt=c.time-(e.atMark113??-1)
 const dz=e.rig.pin('aim').z-q.z-205
 const lift=Math.sign(dz)*clamp((Math.abs(dz)-25)*.69,0,99)
 const fraction=dt>=0&&dt<.2&&e.lift113!==undefined?1-Math.exp(-9*dt):1
 e.lift113=mix(e.lift113??lift,lift,fraction)
 e.atMark113=c.time
 return v(q.x,q.y,q.z+205+e.lift113)
}
function point(el,pt){
 let x=view(pt).project(s.camera)
 el.hidden=Math.abs(x.z)>1||Math.abs(x.x)>1||Math.abs(x.y)>1
 el.style.transform='translate3d('+((x.x+1)*innerWidth*.5).toFixed(1)+'px,'+((1-x.y)*innerHeight*.5).toFixed(1)+'px,0) translate(-50%,-50%)'
}
function caption(el,value){
 if(el.textContent!==value)el.textContent=value
}
// Mana gain meter. Decode once and reuse the original two scrolling noise inputs.
let drawManaGain
function manaGain(canvas){
 const m={"curve":[[0.05924478,0.20644227,0.40625],[0.31305259,0.5340718,1.0]],"main":[0.08022,0.25015801,0.64447999],"ready":[0.28670499,0.65749002,1.0],"empty":[0.02474,0.045524,0.09375],"contrast":2.0,"A":[0.5,0.25999999,-0.05,0.005,0.25],"B":[0.60000002,0.2,-0.02,-0.003,0.60000002],"noise":"amBSSk5MNztMQTg8RFFWSVRgWlFLSkdBR0E6SFFXWFVeZlhbWVVRVVpfX2F3iI17dWZiZmxxbnp3cGZTU2htYFZBODdDOCk9Rzc6O0lXUEhcXlVNSEdAPz8vMThBRj9GU2FMPzdJSDgsLjI2OERLUVBfbnV0cWludn1xcmpyc25kXlpNSEE1PEFBNjpPTl5TV1xaUENPRj1CPDE5UlhTWFpfW1dgZVhdYFRZbYSLinx2Z19qanJydnF0cmVeV15SSERCNTQvKjY+OjBDT1VdUFtdVEpGSzw5NiUnMEo5OUVPUEMvMzZDPTA0Pk1OSVJTTl1pbnFyd3p0enFrbWBiY1pXWlRGOzZEODguPVRVWVNdXFlSSEpIPz00Lj5KT1ZaW1ldW2JrcWdlbWt+jZCIdnhwY2lrcXFoZGZwcGNWTkk6REk9LSgyODQuLkpVVllVXVxWTUZJQDcyHSI4NTc+PzpCMCw0Kj41PEFIXWFaW1lcW2ZqcXd/f3JqZmBgVllgWFJUUj8yKkEyLzFHTl1UTVNWU0tGQUM1KiQzREVKV1ldV15bZG9/dXR6eoWQk49xfHx0eHRyZ2pvaXV4ZFpNQ0E5SjosHC05KSk6S1VZUU5WVU9JQUM4KxYZKjMoPT41PTU1NS8pMTVFTFhrZ15nZ2loZnF6e3d3aWhlY11XVltaVlBMQy0nMTI6TlRWWlZKTUA+QkZIQi80LTI6RkpTVlhYUldhaHd8eXqDkpaUiHiJhIF9d3ZqbnR7cXRtW1lQRDs8NC0bIywvQFJUWFpRSks7P0RGRTIqIxwmKCg2NDM4ODU5LCM2RkpTZWxfWWJydHZ1fH1yb29lYGViXVZaWlhbVUdGNiwsPUlTVFBaWFlQQj07TFRFMDAtOD1ESkpOUltXW2BndoB4d4eZoJZ+g4l/gnlzdnRue4B2bmZmYlFBSDY1NCIhKENKU1BXV1pWST05QVFPMSoiGycsJzArMEVDQkcyMDtCTVxlZF9obHZxc3Jyb2NgYllaYWBcW2FeVFlcT1JFLihJVldIVVtTUEhGTElNRjQyNi40NT5ISkxbXlVVXGV1eXl/iJifkYN9dniBd3qAiIKEinpzaGVgRDRNPUBDKxssUVdMTVlYUkxGSEhLST4pLiYbHhsxNis9VkxAPjI5ODpPXWFmaHJ2fG9vZGZvYk9TVFRgXltga2BVS1RVU0s3K0lgV0peZVRbXFxeV0o0LTw6OTIqOEtUR0xRU1ZeZnBueH2IjJWMjHt4d3N3gIaQkI2Gg3RzY15GNjdDQkY4IS5RYUtQZ11UXlxdXFE9LS42MCkYEC81MDBDQzUtN0E1LUtYYm9pcHd2dnBgYWRZU1JIRVBXXGBlXFBFSlJQTTw4V1lZSVlhYnV5bV5VPjc2MjE9OC88SVBMUltZVl5cZWeAeoiGiI6IfnJucXyFh5STjHh0em1pYkhMNkJBQz0qQVNdTkxhYGp5dWdZTDUzMCorNCAdKSwoOk1PPDM0OjgiPElebHB2enl3dG50dWZdWltER1dbYWJXSUZASEpAMT5SVlQ7SmJwfYFvX1NLPzIzQj42MkRGSEdPUUlYWVpaZn99g4yMhndya3J9fYOJj5iRe2l7d3BbQkc6O0E/LilFUFlEO1Zod4F7ZllPRjUqNzowJCMwIygwNT48OkFCPS09UlNmcXSAcXd+eHx9c2FdWFVVYl9dW1JKTkZKRTUwOURKSDYxTF9lcGxta1g8QlBLQjo1NDpESk5SVU5OWWBseHWIl499dW5oc4KFgoB1hoyAeXZ2b1VGPj06QTYoKTxFSD8vOVZianFrbmdIOEZMPzkmIBYUJyovTE1ASU9HOUhYZWJqfnlseHt1bmdcXmFiZWFqY1xfWElNSEg9PERHPD48Njk8Q01QVlhMQjtWY1tMOjk7OzQ8SVBWUEVHVGJ3fIiem311bWtze4Z9eHd4g4+Oh3JsZFU/OzM1KTQ/PDk6NjU3QUJTT1pSRjtBXl5QOCosHhMMFzJMVD83R0s2P1RfYlNYboCBd2pgU19iVWZyb2hiYWZcUEI2RDk4OEA+OjY8TUhHU1FJRUZBTlpeTUlENTpAMzhES0JNSUBLY3d5gIuOdnJoZGaAf3qGj5iRjImKhWlfVzUgGy4jJy05OC83QUxETFNNRkdBRFBdU0U+MSkrHwcQJy82OC03Ny46TU9QSk1yf3txYFRZYl5dbHl1b2pkXVpKNSswNjk4OkFFMz5CR0hPUlBOU1RZTE9GWlI6Ojo4NTw+QkpEQEZfdXxyenxvb3JrZHh6eouSlZiOenuAd1BHKgwGFCUoJzM8Oi9AQ0RPTlROUFNWUUlDS1U6LiceEg4UHiMxMCQZI0VWUFdNP1pjZ2BSW2NcVldla2huanlnVj8vKiw3Q0U/PEhASFNQUklLW2JbWVNCU1lTVEU+Mi88UEVCTEc7TFllZGNudG9vcYOIfn2HjIyLjol6dm5sWzgNBwIULjA3MDpCPExTTlFGUl5iV1pGRlRRUUI5HhcULjAWFiYqIhsfOVRDUUsuNUVgYGNcU1ZdXlVXZWVrcGpZQkMxLjM+PkBNS0pGTldLPFhnYmFnTFxwcWNkTUI7NkBbUEhLSUZZU11vZmxybWdjhIl5d32OmJeOhnt2bFdBKSYWAhEfKy85R0RFRFdRQkRlZGFmXkdvdGtlVD4rIBQpOhoUFhkbFRMjNzI5RS8cNjpGUUlKVm1nZGtwcG1dWkVOTUA4SUBCVFhLVlNLSFJWaHdnY1lHZGxobGJUU1FFS0tMVVFFSFBNWnJpaG9fZ3FwcGJtbHWHlZOMgX11WD4zMiITIjItNVBJSlRNR01TW3JzYmBRS3FqbGtaTEg0Ih8iHCInHxskFhQpMzkuIhQeIDA4RFRicHJucm5vdG5cSlJMSEFSRFFZRFBbVFZQWFttfIByV1VoZV1oZ19WT0pCP0ZTT09KTE1NWl1TWlNfcGllY2ZpbXV/gYGBe2VMQjYoHiIsPjhMRDxSVlFTTl1hc4B9Zk9hbGFfamNbRjcsERUUEyknJzcuFBYgJC0hKCQgKTpFXV1jaXR3cGVxZlZSUlJdTElJU1k7QU5ZY2NiaH59hnlfXllYXGJhYFlPUkFDQE9LSEVRUVFRWVROS1lmd3poXVNlYmZjbHBsY1BJOygwPjU4QVRGLEZLXmNiYXR9gYRsWV1YVWRfY19NPzogGBQXGR4gLCwtICwuKR4kKxoOJzhPXFddXlxkZ2xjZVtfYmdPQUdKVDlCVWRqZ2psXnR/eGBdbFdUYnZ0Z1RLQkZHTkZHREBRVlVVVTw+XmpnbWFOTlBYWF1aVldUUlBITFBQOSw2Sz4wSVdoaGZuY2R8f25TZmdLWG13emJGMyomKCEbJyYjJy0gNCoaGyghHRcmMUBVb15KRVFYWWdyaWtoYVdLR0pNQVtaZXV0aWdqY29zXk9nUVNhaG9eW1VJQkxKQ0dEQ1VdWEhCNU1nb1pYT0xfXkpEU2FhT1poXFVlXE9CKDA+OkhWXGp2cGZpZ2hxbE9UZURVXmlrW1hGNi4rKyksO0E3FR0oLCsaLCEkP0VBNkVcUlJZWVhocnBvc2ZgW0lISklHYVNlc3hpZ2hhZm1ZTlZHUFBfZmhoSkVDR0RITU9JSVphVEQ/ZW5mVlpMUlFUVllWUEdhZmxRWl5QTT0oMTo3UFZVand0ZWlmYGtkUExRQklLYFtjUD48NRcqNTUwLi4TGS4yOiAkITdRSz89S1BTXmBgWnV4cXRqZGhdRFBWTkxcamJseGJnamNcX1JRSjVETGJoYmVeSEVGQkZJS0VVYV5cVlRoeHluYFZVWVdXXlxJQmNkV01VUU5WMixBQzxKYmBjdm1kamhdX1ZPTToyQElgWVBWV0Q4Gis4NiEsLB8gKygwFxk5QlteS0VWWGNuaGRqcG9ubWNgaVVLS1ZZVGF2XGZwaWxsXlxSSlI6LDtUX2BfZ2RQS0NLTkRPZWNeUFVYYWVze4FuZGFRUVNeXVBFUE1FTVBOSVA1NDtOUEtsalhwaGpwZFxbRlBHKyk9UFNKTFdSSEImN0FGQkE3JykjEw0TNUpUW2RUQk1UZm1va2ZqZWtoZ2FgSElPWlZUYG5gXWxrbWVTWEhBRT4lNkRRY2pqW05LQUxQUFJiYl5WU2BjV2J3fHhuZFFHRlNbVEQ0NkVFUExMPC8/RlBKV19tVmZqa25aVVU7RUAuIDA8S1ZYV0c6OicsNERJTD8lIBwNCSFGW2Fnb1c8R09eb3NsWGFjbWpkZFRLU1dhWmBcamNMW1hZV1VSOzwuKjE1R2JsaGVXUU1RR1NTWWhmW1pWWF1aVFxmaGhpXVBCQUdFOzIzKi5ARE8xO0hPVk5eXWtWUFtWW1RVSTU2KSMuK0tkYV5XQDs5NTE5P0NHPSINEQsPIkdfZ3V2UENOWmJvcGZZWVZcYGtqVVhjZmpcXVlkW0hFSlddWUo3NyoyPEdSZmZeV1VMVGJPTlljeHRoaF1kYlpgWVJXXGF1d21iXlBCOjkmLEVXSTlKWmJeUlhbY1FFQ1FaXVRAOSwsMTZBU2FeUUQ6Nj49O0JAQEhELR0LChkrQVpje25NVWJjZGpzaFhUUlZeb15WaGxwaFpTV2NkVkdZdWdSQjo3Kjo3Q1FjZ19iZGNgW1ZbYmZ0cGZrY2RiYl9hWk5eVmpubWxtYldFOzEtSVY3Q11haV5RT1piX0xMaHRcTTk5LjA0M0VQZWFSSUVEPzlDUklETUItJhokJSw7SFZdVFRZalxsbnNqXFJVVFxmTUxaYnVvWVZaYWFkUlxpXVFKPjg3MCwyRlZeVl1namBbYV5rZWtmY2x0aWRiYmZeVWZXX2BiampkXUEuKDNCRypCTGNxY1BYWF9kWlNlZ1NSQDg4MCklM0JWVUVGTUM+QE9VUFFHMSwwODUoNTpDT0xGVlpkXWZrbGJeUk1RWVxJTFNkcWlkYWBjZFdQVldcUEM/Qj0qKi1IS11gVVxiYVdbX15eZWRpbm9rZWtydV5YYlFXV11jYmBTNygqNz82LkBPZGxdZF9dY2BPUlVbV0k/QEEtIiMsPElVSEBJRUFATVhVTT82KDxCOzNDSlBURkhbUVljZG1oY1lLS1FRVlRTWmRgVmJtY11eUExTWl9TUVFLSEExPUhIWmNXUl5gXGBnZmVqamVnY2RtgHhwamRZTk9SV1BZU0I4MjQ8Pzg9PVhbVFJnaVxbW0lOVF5ZUFJLTT8zKzo+PVZRP0ROSUBRYFZQTzcxOD1DQ1xkX19STE1LVGFdZm5kVVJUVUtLWFNfY2liYmZnXV9WU1paXV1jTFBQSTlIUk5UWktJU1JUWWJgYmVpYWFYXGp9bWRrY1VSTl5XUFZFRkc8NEEyOz5DUlxgW2FjYVpbUVlXXFthXEhSST01R0dCTEQ5OENBQ0pOVFJQNjE3PUBSZGVrZF5aUVJVUFVYXlliZlxWVEtQVFZgbmxiZ2dfWlRZYWNjY1pSUk5MQ0hSVUpJT1FWVVFPXmRnaWdeVU5eY2tVV2hbUVJSXlVNTkZLR0Q+OzEyOkNJX2lgXmVjV1lPYGBlYWJUU05NQD1GSkUwODs/REVCTU9MRD47ODtIU2Zmbm1nYGRgaGNaUEpQXmVwaVlaWVFQWldfW2NnX15aTl5cYGFhY2NRS0o/R1RZU0tQV1lXU0xUZWhrXVlNS15jWU5WYlZLTFBRS0VPS0pNTkExOz82PUZSV1RiYVxaVk9fW2NgYWZcSUw/OkROTT43QD5JS0ZDUEg4N0BBP0xbZ3BrZW1qYGhmXlpNREpgZWtsWVljV1BWWVpVXlhXWVlJVk1XV1VVV0dLREdITFpUTlZXU1dSU1NaZGZcVExFWl1US1NTT1BYWFZSSkxMT09ENjlPRD48QkxPTlpRV1ZSSlJOW1RVWE1ISEBDQEtPRkNJPkJLRURENzhARkxQUlJdbXBwc2hbWV5dWVhVT2JnYmBkZGdXSlNbYlxUVE9SXlJJQ1dYVlVTUldUU05CTU1UV1lgXlpaWlhnYWVUTkJZZltETFJTXV5gXllaVk9YUEM2SltMNjRJUVpNTU9JWFpMQE5YWFVTUVJWUE5EQEZMVE1LWFJKR0M9QUtPV2FUTlxxfXhwZFddXF1aY2hcXGBcX2NvY1RRVF1mWk9MTVRUSkI5RkZPUVpeZmJcUU5PVVpWWF5ral9eYWZkXFVQTE9fW0dEUFVdXWRoX1tbU1dVS09fYkQ7QEdaWElESElUT0Y6PUdIUFJeX2deU0tJT1RXUFFbZFVSUlBKVllYY1NTXWx5cnRoYWhmZ2RlZ2FZWFxiaG9uXldZX2hjWFRfVFRSQTtCUEBKWmloYmBST1RcYFxdYGxkYGVlY2NdXFJJTVtZQUBHTltYZmhmbFhOR0dPWlxkU0xGUF5eVk9UVk5UTDg+SkdCUGJqZGFUS0hZXF9UWGZsXl1pWk5aXmJZW1ZRXGVtbnJqZWZsbmJiZVJJV2Rrc25pZmNpbWdlZFpSYFpMQU9cRUJQZG1iZWBYW2lqbm9zbWlmZmlpYWJeS0ZOV1dBNj9IWlphYF1lYVZMRkRKV1pVW15haGZeY1hPVmBSQkdWVD9HV2llYWBXUGFpdGhrcnFvZm1oVV5ibFdUVVRZW3BvYHBmZmpkW2BiV09MV2luaWxxcmhtfHJgWlBeT05HTUA6RUtaam1vYmhpcXNyb3VtbmljXmtjXVlVQ1FQSzwuM0FIUVxfXVxgXV5VV1NLTVpqcG5kcXhjWE1TWUxJSko6PEpLY2dvZWBjYW1ya2ludG9nXmRoXGVfVlZbXWJjaWZedGxtaWBcXV1aWVVWYGZ4eXBubHV2a1dcTlVPSExPQktQTk1oZmNkbmZreXFsd3BmaGVTX2JpXlpPVlROOi4qLEFNWmFgWmxubGhhZV5edXRxanBwcVtSVUpSTEdOSEZKU0RZZ2FfZWVWZXFibHJuYVtZZ2lUXVhiY1lkY1ZZZF1ob2xuX1JhamldXV1gaG52amptc3BtXFpXUkhGXVRGVVhZWF9lZnZubHV4bmJoZVpWaVhbZGlhXFZQUj5CSjYsRk9QYWdda3F2cWp0dnJ3cWtocHRqZVZWVEtCUF1MSVRaVFxeYnFwY2RoaFhlXmROWGlmZFdWV1pZaWpramVoaWBzdl5XTlheYGVlbGpsaWhobHF6cGpwaF1aTlhvZVpNTFtZV1Vjal1na3Z6a2RXTktgWVxfWWRlVk9JRlRKNyxFXllTWFVUYnh8cn2Eem9pbG14dW1rb2JYV0poa2BTSlJZVVFXaFpWX2BramVcSEFVa2JdY1lQTGNtdX2Adm96aGR8ZUpWU1RiYWRud3BlZGZogH9xcnpsaGZVX29pWU5KT1hVUk5lXnB9eHx1X1ZVU0tRWFJicWpWS0ZPVFJCOVJjaGZcVGFkb4B7fIJ5amhseYd3cHd0a2RjUmxsZFFNRlJVT0lUW1huc3BuZVA3QkpUWV1VXmxncXV7d21xdHZ/bm9zUk9fXF9kaG1uanRucG10d3p8cmpsbFdSXGBOTUtRUVRORU5ge4V9dm5aVlVPTU5XWGRvZ1A/SE5SUEVIZ3RybWhhX2h4gIKIgoR+b3B2eXd9e21samdPVmFWS09IT01QQUFJYXt7bGpPQ0g7Q0FJX2hrcnqDd3uBa216eHh6cGReVFdZXmVocHJve3h/ZmJndnZtZV9jVUlHUlZcSVNYVlFASlZgdXFjWlVfV1tjVlNYYW5pTEBKVEtHSE1wgYF5bnRvaXJ+fYiQjoF6fWNjcnh0aGFgYE5FS1dWVUZXUVQ/OERJXGtfT0BIT0xFQkleamxzc35+gnx2bmxsbXJ4b2dkWFBnZGd0ent5fIVxW09mYl5gYlxdST9SV1hBTFVcTkNTTVBbVlFaV2NfaGhaUlxiamRQSFNbS0VIT3qLjYZ3dn1ubXFyf5CKgIWFZE1bal9hXWRaVkNBWVdMQktXVjtBRTdFRz1GPURJVkw6QFpiWWdxc3J0bmhma2dqf4aFf3dtVl9jYWpyd3x2hHxlUmVmXmZcSlU7P01GQz5JTE1PTl9XTlhTVltjbGNqamRdYGhaWV5TU1tTTUJQeoqKh4B0fGJvbWp5hYeBiYt3VVdqYGdhUlBFQUJMQz5ARktHR0tXPUNAPkNHXk9VTU5ManlnW391fIOEh4J3cGaAjYqGgnBkVlleY254fHVwcW1hbWVYX15JMzM+RTRJTkpHTUs9VlRMWVFYX2dkZmtyc2xgZFxgWmhdZmhUVVlufn59f4SBYGtrcG5ygIV9f39nY3FcXV5YOTE7QDs7TkpGREk5PU46QEI/RVpcWmBeZmhneHFlf26AkJiemXp4eIOJioJ2ZFpKVlpgZWxzgH9tZGl5dWNdYmU6QzhFK0hHRUhDOzhTUkVUSFVTWWRubG5vb25iVlhZYl1xYFFhaGRtdnJrb29mbGdkWl55jouEb25zgGlmW2dSPD5AMzlIQ0JFOSs9STk5Ojg8TlFkZF1kY2VnZW90hIR9gIyRfHN/eoOKhX1lWllVTVJVXHR8eGZjcHR1b19pZUdGNjU0Ozo/Rz5AQFJMTk5FTk5ZW2NpbGpqfHBXXVxgXWdTUWJpY01kbnN0am10aGlnYXeSkYFndHZ6dGxfbldFOzsuNzk5QUA4Nz9IOT4zKzlEU15ocmpjamphamF0cWxoaXt4fmJyfIiOin1ZYVlRUlRbbXNtWmdub3h0ZWprVU4tMjs7Nz5AR01NU15gUktTT1xmcGdta3SAamZ0cGFpVlhjZmJhcWJveYSCgXhoZGpnd4mHblh2cXp+cGVwXVs2MDQ+Njc+PEZGRExSSjk2QkNRanV4fHFpbFtUUlVicWRTYWdpZ256dX1+dGpeT09PXmBqZFtaa2xvfG9qanRiUSIkPkc5SEpSXFZbaGZQT09QZ3mAenZ8enZugpaKbmFQXWFgaG5ocIGQkIOIem5pZmNvaWdaYHRsfH1ranVrYjQfK0g/OE1FVVNOV1xHOz1BS2R/jIWDeGhaSmFucHeDfm5mY2JtYlxmcHZqYlxUWVJeZHFfYWV1b3B5b25wc2tOJi48ST9QUk5TVGJlXFBRTFtygIuGen9/c3SMjod0VFBYT0hcbV5ffIycjH97c3luZ2NdYWRwfmx8eG1wc3NkOSI3QEY+WUhSR1NcVj5BO0dcc4uSh4V5X0JQYV5nboSEi5J8dW5hbGhgVU1aVU9XY2ttbmtvb3h3cX2Fem9scUAzPE1PQlRTTEpPZE9RXFZQYXqHjIeDfnJ0d356dV5JS1VESldgZGZ4f5eVgIR7fm9uZmdwbHSDdHmDhHRwcWAtPEFPR0ZXSkpBV1c6SE1HR2J8ioODenBXWWhqcHR6gICSn35/iHlralhQVFlYXGZobGtrcHV4hYCBf4mEc2VaQTZFUk08TlxQSUROPEVMT1Vng4eIh4N3eG50bWllVlRVbF5WU19qdIJ+jJSFeX1/eWtzd3tqeYSCgoSLgmlkTDs6SlNAQlZVSj5BQSxAPkVKcoOIfntpXmZ1gXqHgoyMf3iBfH57dHt9aF5rYGFvcnBhY2twbnOBhXt8h4NuZVlIPj1IRCs9TUpIWVRAQDxWYG6Ago6EdHR3cmpibGVVZ3N5b2ZiW3V7goaEioeAdod/ZWxwfmp5hYB6gop/ZmBWQjlFRzYsRE0/SFVBMis3VVh3f4V5bVNie4J+foaJoqCTgoF5e3Z1kY57bHRrc314dG5qb3BrcHx9cnt/c2ZlSkFLOjMsKDJDQk5WWEk7OVNfc3h8gHdndnJzXVpucn9+d3BwenRdZ4OHhoyOd255hIF4aXN8cHN/dXSCfGxnV0ZERjQuKiQ6PENMUks8JDpXXmZwbFxOSnGDfWlxeJGdoJqPjZSThoGVg32BenR2gIF+f3lub2l1c3mGhIJ6a19CTmBOQkAsKTNGTExQVU5AR2FkbIN6a2FndWxaY3aJjntsbnx4cnBkdI2XlpyFdn9+cH1rYWdpbnB9iIODcWlNRVlZST86ISs6QkdIS042Mk9iRmtwVlZccX1tV192fo+UlZSVlIp7gIR8f4eLjoCGin59d3ZscnB4iYiRi39zWFZkbl5INiokLUBJSU5cWE1JS11rcnJnYGNlZmdtfYN9bnF4cXNxe3iEjKWdn4h9fn51YmVaW21if42Ok4p6alNabGdYPC8iJTA/REZLWEI+PkpPY2dcWmZqaVhaWGZxeIaPko+Fgn6EgYiTm5iVjZeVg3JsiHpyaHyIiJOHfnJaXnBuVz8yODYyNDxKTmJgVEVGVWdraVxfamJna29sdWdncm9ngoqChoiFn6eQiXmBg3xyeWtXWF19hpSQhHlpWGZxZk03LTstLzE7Rk1gSkI6PE5jZ1lSZWJTU1hWX253h46KhoSIkJqnraOnmJaQmI6Ign6RiW5idH+EgX9/bVBicV9SQkdLSDsxNlBSa2VWS05VXGloaHR/dnJrZ2RpZGlxanJ/lYuSjYeZno2Fh4OAf31/fGVEUmx6hn2CeltSb2xXTENDUD0zKT1MWGJXRURITmJre2hwaExNV1Nib4aOjoOLgI+cqLO2paGYkpKQi46GkJONd11ugHx1fXFQT1tUXU1OWlxTS0NGSFVmYlxaYF1kYGVrfYV4bmZqbXF6fXpucm54hZSaj5mglIB4hYORfIF/bVFGbXZ0dXxiSFVYWFdMU11XTUNDP0leXFhPSFldWGZ+aGZiQlphXV5yfnp8hpCOmqOtv7WdkJaYkI+QkJCTkn98amx9c21mVkVDSmJ0W1RgYl5URkw3TlpZXl5ucmRbYmVzcmxmZ2x4f399eXBqbGx7ipeIkp2Yind+hIl6foNjX0dtcm1lYElCQlNvalhUZl5aSklBOlhST09ObWVZY3RfUEVJWlJhdHiEk4t8jJGarr3EsaCOmJ6Xk4yPjo+AeXhrZHJnYlpFPzpVcXVfUmhqaFJUVztJSEZWY3BuYF9pYWlqbmJufXt7f42clnx6eHyGjpaMmZugiXx8gXRycWBZTFtgXVVOOjo/ZXZuVVltZ2FMWEg9SDw/S1xqW1lrcFVKQVllaXN5gIaNiX6Tjpmyvr+xo6OdqJeOhYiDe313emxhXllfUUlCTGdne25ub29xWF1bRk07NkhkZl5kXWFnW2NufoiCbX2YqLSskHqChpORmI6QlKWjj4d4bmRkXF9MRkhMVkFEPldtaXxqbnBwaVRiT0dCIzVBYlFQVlRgXEdYWHZyanWCjpSRkpyUnaq2taiopJifjIiGdHFvenNxcmNUVmVMPT9caG5+enpzcW9bYlc6OjEuTF9YW1xjXWZeZ3iHhYKKjp+0vrSOjJGJm5ubl5COlqGajYR4XllUYVtDQVNXOzNLZWd1f3h4cnNnWmVGNTYZK1BTSlJST2FSVGhUbFxicYeYnJKUnJiipqetpqKbioiAfHZwdnV7bmdqW0hBWUQ6S2BtcHl7cWtrYF5hVD40JTJSV1ppZ21kZWJxf46Mlp6dqbrAsYijn4qVnZ2Pk5iQmZuLeHVjY0ZZVUQxRlAzPFBsbXF8d25sZl5iX0M6IRQyR0RcYFZiU1ZeVEVHSWJyi5+ckJednaGkqbKnlJKFgXlxbW5zenhzaVpaQjhGPVRucWxmeXhrVlJaZmtcQj4zOUZSWGNlZGheY2xygpKTm6izvLqgjqqei4ySkoiTmZqMk4pygnBjVks/RCw4Pj1hcHFnbXxzZE9UYGxlTT0tITQ3PllSVFhaVFo9NEtdZHmLlIiLmKGgpaWkqZqGg3lwd3dxaXd8cHBsWF1JOzxVaXJxaHR/hnZcUlRncFg0NC05QEpSUlZZZF9iY26EkoKNqbq6q4uQnY6HfX+HiYGQlYV7dXp8bFZfTkhMMjE8YmtzanF0hoFrVFBbbms8MScbKzM3SEBFX2JdXj1DRFJidYGCeYiVqp6cm5SLf3RvY2x1c3B0e3tkbm9lalo7NGR2cmJzfHRvY15iYGNXPzg2JzI0Qk1HR1xhV1leZ36DeYics7aZh4J8enxvfIiUko6Vhnpsb25WQ2RPWV48Jj1xdmdne3hya15gYGRdTzE0IxQeG0BCLEhoYFFNPEI8Q1hrcnp6hpSjlI1/f4d3YWJhYW5ta29+c2NZZGhoX0U2XXxxXnmCbnd3c3duWjsvQDw5LiQzSlNAQ09SUFljc3aBh5qgpJCMenp5cXWAi5acl4yIe3xmalJERVNWW0kqPWh9YWeEeW56dXV1ZkkyMDsyKBIKLjcxLERKOjA9RzwvTVppf32GjoqRind1eGtjY1hSXmVqa3NqXE5WYF9cR0NqaWhWbXh5j5GDc2dJPTs0MD00KTdJUUlOXFZOWFVjaoqElJCSlot9c25yf4qOn6CWfHN+cWtoUFtBUlFTSzRQZW5ZXHh3gpWMfG1cPzc0Kys0GBkpLSg5UFg9NDc/PiA8RmR7f4mPjIyIhIqMem5qbU9SZGdrbWFQUEhRVEk4SGBkXkNWc4KSl4NuYFRGNTREPjMuQkZIRk9QR1VYWFlog4KLk5KMenJrdIGCi5CZopl/an17dFxFUURETUs2MFFfZk1EZnqJl5J4aFpPOyw5PDAhIjAhJjA2RUE/R0tDL0FYWG99g5OBiI+Jjo+EamVkYWBuaWhjWU5UTVBLOzVATFRSPjhXa3KAe3t3YUJFVFBFOjQyOUVLTlNWTk9aXmp3dIyclH91cGh2iIqJh3qOkoZ9eXlwVUhCRUFHPS0uRE5SRzVAYm94gHp7clA8SlFEOiQeExIoKzJUVkZQWU4+T19uZ3GHhHeFiYN8cmVlam1wa3JqY2VeS1FMTEBASk1BREE8P0JJVFhfYVNHP1xpX087OTs6NDxKUVZQREVRX3Z8i6Ohf3dwbHR9iYF8enyJlZSOdm9nVkA/NTgrOUVDPkA8Oz1ISFtXY1pNQEZlZFQ5Ki4dEQsXNVFZQzxMUDlCWGRnVlt1iYyCc2hYZ2pcbnt3b2lkaV9QQzdGOzs8RUI9OUBSTkxZVk5KSkVTYGJPTEU2O0EyOEZLQE1IPklieHqCj5N4dWxmZoKBfYqVn5mSjpCKa2BYNSAbLyQqMTw8MztGUklSWlNLTEVJVmJWSEAzKywgBhApMDg6Ljk5MDxQUlJMT3aFg3llVl5oZGRygXt0bmdeW0s1KzA3Ojo8REg2QUVKTFNXVFJXWF5QUkleVDs6Ojg1PD5ASUQ/RmB3fnR8gHJydW1kent7jpabnZJ+f4N6UEcqCgUUJikpNj8+MkRGSFNSWFJUWFpWTEVPWDsvJx4SDhQeIjIxJRgkRldRWE4/XWdsZFReZl9YWmhvbHJtfGlXQC8rLThFR0E+S0JKVlJVS01eZV9cVkRWW1VVRj4zMD1RRUFNRztMWmZmZG92cXJzhYqBf4qOjo6QjHx4cW9cOA0GARQvMTkyPEU+T1ZRU0hWYWVaXUlIVlNURDoeFxUwMRUVJioiGx46VURRTS42R2JhZF5UV2BgVlpoaG5ybFtERDIvND4/QU9MS0hQWU09WmlkY2pOX3JzZWZOQjs2QFxQSExJRlpUXnBnbHNuaGSGi3t4f4+ZmI+IfHhuWEIqJxYCESAsMDpJRkdGWVNERmdmY2hgSXF3bmhWQCwiFSo7GhQWGRsVEyM3MjlFLxw3OkdSSUtYb2lmbXJyb15cRk5OPzdJP0FUWExXVEtIUlZpeGhkWUdlbGhsYlRUUURLS0xUUUVIUE1ac2pocF9ocXBwYm1tdYiWlI2CfnZYPjIyIhIhMiw0UElLVE1HTVNcc3RjYVJLcmtsa1pMSDQiHyIcISYeGiMVFCgyOC4hEhweLzdEVGJwcm1ybm91b1xKUkxJQVFDUFlEUFtUVlBYW258gXJXVWllXWhnX1ZPSkE/RlNOT0pMTUxbXlNbU19xaWVjZmltdoCCgYF7ZUxCNigeIiw+N0xEPFJWUVNOXWJ0gX1mT2FsYV9qY1xGNywQFRQTKScmNi0TFR8jLCAnIx8pOkVdXWNpdHdwZXFmVlJSUl1MSUlTWTtBTlljY2Jpf36HeV9fWVlcYmFgWE5SQUNAT0tIRVFRUVFaVE5LWWZ3emhdU2ViZmNscGxjUEk7KDA+NThBVEYsRkteY2JidX6ChWxZXVlWZF9jX00/Oh8YFBcZHiArKywfLC0oHSMqGA4nN09cV11eXGNnbGNlW19iZ09BR0pUOUJVZWtoamxedYB5YF1tV1VjdnNnVEtCRkdORkZEQFFWVVZVPD5eamdtYU5OUFhYXVpWV1RSUEhMUFA5LDZLPjBJV2lpZm9jZX2Ab1RnZ0tYbXh6YkYzKiYoIRsmJCImLB8zKRkaJyEcFiUxP1VvXkpEUFhZZ3Jpa2hhV0tHSk1BW1pmdnVqaGtkb3ReT2dSU2FocF5bVUlCTEpDR0RDVV1YSEI2TmdvWlhPTF9eSURSYWFPWmhcVWVcT0IoMD46SFZca3dxZ2poaHJsT1VmRFVeamtcWEY2LisrKSw7QTYUHCcrKhorICM+RUE1RVxSUlhZWGhycG90ZmBbSUhKSUdiU2V0empoamJnblpOV0dQUF9maGdKRENHREhNT0lKW2JVRUBmb2ZWWkxSUVRWWFZQRmFmbFFaXlBNPScxOjdQVlVreHVmamdhbGRQTVFCSUthXGRQPjw1Fyo1NTAtLhIYLjI5HyQgNlFLPjxKUFJeYGBZdXhxdGpkaFxET1ZOTFxrYm16Y2hrY1xeUlFKNUNMY2liZV5IRUVBRklLRVZiX1xXVGh6em9hVlZZV1deW0lBY2RXTVVRTlYxK0FDPEtjYWN3b2RqaF1fVk9NOjJASWJaUFhXQzgaKjg2ICwrHR4qJy8VFzhBW15KQ1VXYm5nZGpwb25tYmBpVUpKVVlUYnddZ3JrbW1eXFJJUjorOlVfYWBoZVBKQktORFBmZGBRVlliZnV9g3BmY1JSU15cT0RQTUVNUE5JTzQzO05RS21rWXJqbHFkXFtFUEcqKD1RVEtNWVRIQiY2QUZBQDUlJyIRCxEzSVRbY1JATFJlbG5qZWplamdnYWBHSE9aV1Vgb2Ffbm1uZVJZSD9EPSQ2RFFkbGtcTktATFFRVGNkYFdVYmNXZHmAfHFmUUZFUVpTQzQ0RUZRTEw8Lj5HUUtYX25WaW1sbllVVjlFQC0eMDtLWFpZSDo6Jis0RElLPCEcGAkFH0VaYmdwVDpETFxtcmpWYGNsaWNlVUtUV2JaYVxrZE9cWVlVU1E5OiwnMDRHZG1pZldRTFBGU1Rca2ldXFlZXVpWX2psbGxeUEBARUM5MTIpLkBFUTI8SU9XTl9ebFdTXFZaUlRIMzQmIS0qS2ZiX1hAOzk1LzpAQkQ6HAYKBQofRV9mdndPQEpWXmxuZFZXVFpfa2pTVmJlaltdWWZcSEZIV11ZSTQ0JS87RVJnZl1WVExVZE5OWWV+em1rYmdjXGNdVlxiZnp7b2NgUkM5OCUrRlpKN0lZYl5RWFxkUUZCUFpeUz01JycvNT5TYVxOQTg1Pj06Qj8/Rz8mFQICFChAWmJ8b0pQXl9gZXFlVFFPVFxvW1JmanBoWFBUZGdXR1p3alVCODIkNzdCT2NmXWJkZGJdVlxjaXp4bHNsamZpZWliVGNcc3Z0cnFoXkc9MixLVzI/WmBqXk5MWmVhS0xpdl9ONzYnKTEzQk1jXk1GREQ/OENVSEJLPiUdEyAhKTdFVVtRT1NmVmhqcmZXTlNRWmNHR1NgeHJYUlVgY2VRYGpeUko4LS4qKjBEU1xTWmdsZF9lYnJtdHFsd31va21sc2hcbl1kaGpzdW9lRS4nL0FGJj5GZHZmTlNTYWZaVGdnVFU+Ly4mJSEwPlFPPUBKQj9CVFtRUUMoHyQzMiY1NjtKSUNPUV1UYmhpXVhMSEtTWENJTmFzbmheWl9iUkxWU1pOPTU2MSAlK0dHXFtOWmFkWmFmaGp1dXx+eHBsd35/ZV5sVlxaZmxsa1o2Jik3PTMqP05ncmRnWlhhXkpPVFdXRTcyNSEaHyo1RFE9NUI/QENTWltQOikYMDs3Lj5HSk5ARVRCTVpga2RhUkNBSUlQTk9YYl5YaXBgWFpHRk5YXUtLSEBDPis5R0NZY1FOXmVeZXBydX2BfHtyb3SMh3lxal9SUlRbVF5eTT8zMjw9Mzs7WlxXWW9pV1hVQEhSXVZITD9EOi4lNTY0U0k0OUpNQVtkWE5KKyUyN0A/Wl9bW0xFQzxGVFVib2VQSUpLQDxOTFpgaGRlbXBhXk1MVVhaV1tESkhJMUNNSFNbSkZUVllfb3B6gYl5dmxsd4x8cXVuWlVQZVpPWUtRTkI4QCs0Oj5PXmRfaGxrXFVIVlNbV1tUPkxEOStAOzZGPCwsPz89TE1TTEUpJS03OkxXXGdgWEtAREc6RU9bXmFkWE5IOD9FS1tycGlwc2tbUFhcXVdYSkdQS008QElIQkhKUl5aVlJqfIKGiXtyYGtyemRlcWdbWFZjV0pJSFpPTD89JCIrOEJkcmlmc3BhVkxgWlxWVEJMSkw7Mzs5NCIpKjc+QD9IS0syKCkpLjlFWE1aX1ZPVlVhXVBHQE1lY25kUlFINzpNUGNndXFqb2VRYlpdWVpbYFJRSDpDSkxGQ0dYYl9hWGKCiY2Admtja3NsZmd2a2RfXVZMRU5QVVlWQS8rKR8tPVhnZnRqa2lfUWBbWlpYYFpMTjozO0A7KCMoNT1CQT5QPyEmIiYsO0hRUE5LVVdSXmRgX1ZFSmVnbWdTTlk/MTpHWWJ0ZFtnaFNoUlRYUE5RRVBCQEZFUEQ/TFVdYmFgYnR9gnxyaV5rbmNgXmNmdHljWFFOUFlbW0srKUcvIR0nSFhmcldfZ11aXlBXVkxTRklHOjw8Pz0uLC4rOUE+OkIrHiokJzJBND1GVFJVUERPW1thaWJOYWhkXVhcYUcrN0RUXWRUTFVnX1VJZ1hKSEpCTlVMREBEO0FJVG1qY2doZ31xinVxWWxrX1NbZXCAd2RfYmJgXlxPPB8qTTcbDzM7U1pdTEdiYF5IWGNTRkpERE5MPzo4Ly41MDpRRD00NSkiKi4yMzYtOVJmZldDOE1cX2lzcVVcV1VTUGNTQzgvRVJTU0hFW2RcUkZSSFFQTUVeXEw6Rjk7Qj5PZnBucG9ld3B6eXpoZmhWVWVweIx3bG12dWRdW0crLTQ7JBkbJkRFS0hDRmVeWUhNTEpPUEhKYVA6NzooKywxRlROQC8vKCkwLjAzLjlOV2hwXkw/UFJhaHJnWlhUVVFUWVxQOzVBWFVOSE5MWXNcQERbVFNXWWlZSTs+QTY3OEpcaGxmbmNraHNtcWZfZ2VgZ255j3d3eHJ4ZlNBLiowLzAuKhkmR0lNQkdLSmhuSz5OWlFWVGFjSzY0NTQhIik8SUg3LjomHSo+QTZDU1dcYXBhVVBLR1teWF1lXlBUWmBZXl5KS0daVFJUR0BuhmpHX2tRRklYVktYVkpDREdXXXFycG9tcXBsemheXWJmbXNhXXCGdHJ2dHRmTkRIMjQ2MDc2MT9GVUlPTD5NgntYSmtgR0ZPV0xLVEw7OjZITFRfWE42OCoiOEVQSFNbU2JfXF9VYFNLTFFVZmRdV1Bca11XWFRbUFpgaF5TUHV3ZEdiXjs6RVNaVWRhSkZSV2lhd3Z1dnBwdHKAdm1hXW5fa2Ved3hoZ2hraFdTVUo+MC8vNjRBSk9YX2dUTVp9clRNaEw4OU1TVVZlUj4+SllZVGJmVUcxIjQ/U0tEUGJgZFhQX11rVVVQQktXXFpiVlRgXVhQUVtQWl1QSE1PbGhZSVZEOENIU3FuYGNkU1xmaVltcmhydGZvbnp2fXZmb19sX1NmZFZPUlNNWGNaS0lBLTNBL0tITltTRklLWmtmTU9VNj1ESl12ZVhlWUdVXU9MW1xUSjMoNUJUNzpNVmx0WktcXWFQU0UxPkZVWF5fX1tUX1dKWUdKVV1MSUVXUkZEPDdPWFdncXdscGtkbm9pYWlmZGdzcW1udHF4hH1zZVVbYW9fSUFGQlBPS0tNQzY2SFI0TkhATVdcQ0dIWUxCQjVAVFZda3dyam5fXGFXVV1TVlZNPjU/UUk4Pz5XZnBeT05NUFNVOC8sQUZLVGJeWF1fWlJdWlBkaFI3QjpAOjk5QlFZY3aChoOBdnNvZ2x0bWdgV2RvcG5qbX6FfmhlU1xfZ1c6NCgvOEFMQkM/NlJQU0NOWVBZbGRCOjs+Ozo5O0dWWmp8iIOFe2ppXkpob19VTUVCNEdOSUhESVNYZ2BOR1pGQ0U4KCVBTEtJVFhYYlhVVVxhWW5pWjM3OjgnQkdLVG50hYaHh4FyaGtpdXNscGFYa2V3dmV2doF3UlxQX2BaTCYZFyJIVE5LOztDU1BNSU9fV2J0ZEgwPTguMEVLS11xeoeIioZ4YltbWmxkYVhKPkg4SUY9Qj9MTU1LU1VKTlNLRj8jLEpQU0xETVNYUFFXWlpSY2tTOT84LDQ6MD5QZ3J/goN9d3NsdnmBgHRuX1lmYWx/WGhrdV1WXFhiZGRQJCkyMkFSUklHTFhQU0tJV1xSWGlmRDw/Mis6MjZCW2t4gYOEeHJrYm5vemBhTUBAOCs8RCo8RVBJQkJQYGJbWFRANC5GVFNUUkxNT1ZSVlFLR0xKTk5IPi4mJzE1NU1ndHCBinxxd3h5gJCIenV4bGJdYHFQT1tpamhkZVZWXlI3Njs+S1JPSUlNWFJPVFFNQktISk9KSjIrJCw0M0BXb3F2h4d3cXVvcIKCZGNfVUY+JTQzITdASUBaU1BdaWZdSzgvP0pUQk9NR1NVT05aTElMRkNQSEM6KysrPTpMTGF8c3V1cmtxc3mAi4V0eH1xbWheZVtIUVpgZV9obmldTUlOU09cWExESk5cWlJUUUFGSztIS0Y/MygrND0+TFFyeXJ1dG1wbHFvenxdWGBVSUIzJxslKDU+T2BcW116dlBEOzJCSVE+P0lUWV1PYlteXFpPUVVAPTs3NTZBRE9MZYSBdHluZXFweH56f3V1fXdzaFdWXF1gZUNHUWp0dF9UUl9bUVxWV2FhV2NaW1paYl1UTVhMOj45NTA9R0ZPT3qGfHR3Z2psbHdtaGBVWllHPyoSDyAjOzpNYGhoZXh2XFRJQDE6QUA/TlZgZmdgYW1oWk5KWFFROy1AO0hMUExndYN6bmBdXW1zd2lzd3N3eHNuUF5jbmNZRUE6Tl5lYlpUaVpXXV1hY1hRaGBdVGJyY1NQUlpOSzIzPkJKTkxXbX6Dc2deWV5obmdMYl1dVkoxMCAOGhM6RWFcYmppbGdhY1pFKyg5OERQUFlhaV9daWVjWE9YS0I+OUJIQ09RWm9yfHxlW1xeaGhtZXB3ZmlsamxbWFJYW1BMRjo3T1dZTEpLUVReXVFEO0JYZlZcXm1mWlNWVkhCOztHSEVSUGRzdYB0XlVaYl5kXVJrZ1VURTA5NAwEIk5PZ2NdaGZiYWJZSj0uITAwNkhRUmBpXVhOVFlWSkQ7MTVISEI4TWRkc3R5eGpiYmFkZWpgbWRYWGZsZlVEOD1EX2teNCs4PDwuPTkxQFBRSzk5O0lQSU1KRlRRTkY8NjQ6UEQ/O1plZ3pyfXFmXl9lW2BZVGNaSUxMQDwvDQsrSVNmcGFkZGBjaU83LCQoMzxEP0RKUVNLSEhSUE9CQjcnOUBHVD1IYF1jY2ReZ2ZmY15odGFoa15aWV9UTUI8QD9bV0g6KT9GPzEyNS5EUkk/MT89My8wKy89TUZHOjoqLz1CUEs+VWBcal5lXGhiZFpZZ2RMV09TUFBNPSkSFyc6W1xyamRdWVRLNi80NysuQ0dCSU9HSFhGUVBOQjtGMCo/SVJXREdUTU9LUFhlYmFXXWR1c11cYmVfWlRZVlpeVE1NRTguPlBSSjUrME5NNDVCRTogLkVCOUFHQDU/OigyQUleSERQUEpPR1NcY19UVFReaFhDRlRcWkw6JxsmN0RTVVtaUkpGNCkuMDQ4KDhOWFpLPz5LX1lKPzc8Qzw/PU9TVz04QERFTUxKUVljXFleX2xxYmltbGZUVVZoZVpeTFJWVU1PTFFCJiotQ0A+R0xNTz9EUl1JPDAyOz4+OklLV1A4OUU/SkpJS1BdXFJSTltfX0lgV1xVRzMoMDFGSlVWVD0zKSwtKjAyMi0lTV5mZl9HSVNqVlFBOT9CQE1QTFhFNjAqOkdSU05IXF5gXFlmbW1odHBlZ1tUVl9dYlhcaGZscG5MNDEiGx4ySFFGSFxpYllmYEhCLTBBOElLUE9UPi8wLUFKUk5ITlxYXUpNYl9ZW29aVUw9NDM4NEdJTVA9KCIeHCQfLTk9NzZLWl5kX1VQXG9bZVpKPTRBTEpNTj47NzdCRlBeZFxMUlRaVmBpcnJycXVxYWFhY2NYWllmbXJvaFQ4MUMqHS9CQEZQX25iYnJqV1lAODIvSU1HUkY7ODU9QkhVYGBSSlFQS05YZmBdYmRiVD08Mj0vP009MygkLDk7OSs0Qkk/OUVJTlZZU1FgbGhoYVRCNjxCSk8/STtHUFNYXGhyaldYVFhdZWx6eW5tc3RoYVpmYlBRVFtgZWloWExDX0QiNT09Qk1SW2BuamhlYlBJNzI8REpOPUc6TFJTWWBtb19XVVBUVmBta2VZYFxQQTlCOCYxPzs6NzQ4Qz9ANj5QTDo8QkFLSlRhX2dmZGZeWk1APkdGRjZJN0paWmRhZWhiYlhQVGFkY2txaml1dmlgWmJVR1RcXl1aYGJVS01ZUUBBTj04Q0dTV1NeXWJoWVdCNzxHQ0A+PztSXFtjYGdjYF5SS1pbW2BmY1ZYVE00OEU3LjA7ODw3MD87OzIwNUdHTFBPUFVRWFtaY1xdY1pWS0BBS1ZLQ0E7VmBiaWhmZGNjWFRcX2djanJsdHVtX2hmXlhPVl1hZGhmZl1KRE9YWFJTSTk2SllFRkRVWWFOTkM2Q1FQSUA6RV1iZGllZGJjXFJTXVxgZHBmWFFGPjtDQzc/MzMnMDk0OkA/OzIwPk5bWVdXUFRkXltQUVNcV01LREZcYlZIPkJaXlxvd3FpYFlXZGZjaGltcGxpaGFYX1hgXVZXZGh0cmpkU0tMQ1ZscFtNSDY/R0hDR1NQWUE/Qj1MYltWPT5NWmBhdHVrZVxQWmZjZGJqa2JUQTw7QkA5Pj0yKSE0OUNHRUFASkM2RVVYWFZKUWBdU05ZWVtUSEVHUGBdVEM8SFdTW3WAeWpWU2dkaGdhY2RnZV5dWEtHSFZTTFZfb3l+dGNXUE5PXWt3bExLQTk3QjxVWlRPQzY9P1hfWU1APVBWUWp6f3JeTlVmZGdiWVtgXFJDQ0I6Ki05MS4pMDYySE1MR0pYV1BQV1VQU1ZcYV9TS2ZhWlRNSEBIVVVPSzhGS0RVbHt0XFRebWFoYFJVY2JaVVpaU0VKSk5RUl1mcXp4cWdiUV9ebHJvWkJKRS88RFpcVEhDQzQ8TVRTSUQ8SkhIYHJ8ZVVRY2VkYldDUmBfU0tSS0IuJjAvKCMnLzFFQ0hOSE9hX2ZfXV9hW15hVlFZamFVVFBEQUFWUE5TPkhTU11rc2RaWF1oaVxSTl5pXVJXWlJUTlJZWl5ZZ2x1fXx4Y2JcZmtybmliUUVLOlhiXllIQUU9OjdHVE9MTEFNUlhicG5ZVVZdZ2VORkdYX01PVVxSRTY1Pj8qHB8qMEBGVFNVX2RiXFhWW2xpZmNea2pwYVVQUks8P1JLQEw+T1BMXWZlWlVUVlBVTUVSWGBcWVVWTEhKUWJbY2NpaGx9gHZoZGNmbm9qbmpkWUJIZ3JlXEY/PEM9MUVRREZBSFFLVV9nX1RRUk9NTz0+SE1NQEZCUE8/Mj8+MycmJy07SEhWW1toc3JkY15jbHRzaWx4dQ==","detail":"2trb3uHh3tzb29TZxsa9zdjay8e+0sXF2dve3tvbwMLFwcPDxMjGyM7T29nb29bc29va2trY2NjY2NjY2trZ2djW2NbU1tjT1tjY2NjY2NjY2NjY2NjY2NjY2tjb2NbS1tbW1tPU2cnFwdnU2dzAxtbLydbbvtPY1tbY19nZ2NjW1tjY2trS2NjY1sDU0tbLurq1tcDW2djY2Njb29ve3tTKyMjX3t7e2dHZ29rb29vZ1trb1NjW2tvb29vb29vZ3Nza297c3Nze3tPLwMba3tbW3Nze3trKwczIxtTN3tvS0NLKvLm4usTZ3te4v9Pb3t7R2d7W2tvb29ra1NjW2dra2d3g3t7b29HZy7jB0Nray9TI0tDY2tvQ2tvb1sjJz9TS2dnW2tLU2tvb29nc29va2dra2NjY2NjY2tna2tjY2Nja3tjY2NjY2Njb2NjY2NjY2NfY2NjY2NrY2NbT09XW1tPV3NzOydnc3NS4yNTLydTb29PU1snY1tLL19jA09jY2trX19jY1s7DxcnDydDb29bW2NjY2Nja0rrGyc3Uzs7Kxs7b3Nzb29vb2trO2dvb2Nje3tvb29rW29vb3M7a2dzW2dHGvL3A0864ws7W1tTCxrzGy724uL+4y9bDvb29uLi1utLO1MnUwtDY2tLc3N7c2tvb29vb1Njc2dnLy8ba2dLW1s7AwMDTyNjQ2dzaytvN29vb2Nvb2trb2tvb29vc3Njb29vb29rb29vY19jY2NjY2NjY2NjY2NjY19jY2NjY2Njb2NjY2NjY2NjY2NfY2NTU2NnY2NjY2NbW1tbW2NnZ0tna1tTTyNbWwMvY2NbY1s7S1tnZ2dnX2Nra2dbMxdnZ2tra2dfY2NjY2NjY2NjZ2dbOyNnb29rb29va29vb29vY2Nvb2NbC19bW3Nbb2tvb29vb297e1tbQ1NbQ29vY2M7Oy8i9tbW3vbW1vbrI3s28uLi+ubzC08TE3Ny9tbW60NDb1sDIztzZ2dzU2Nzc2drZ29vc2cvIvcLJwL3LwLq4wMve1tjXztTczNvb2trb29jb29ra2trb29nc2dvb29va29vb29vY1NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NbW2NjY2NjY2NjW1tbW2NjZ2dra2NbW09fXy73Y2NjYz9THy9LO0s7Y1tra2dnWy9bZ2tna2dfY2NjY2NjY2NjY187D2dnY2NjY2NjY2djZ2NjY0MjW2Nbe3tC61N7a29rb29na283XycHD1M64ycm6urXAwLW1u7fMw7q/v73D18K6uLvAtrzY2NnW0N7Wy9DIwNvb0sPD1NLIztbZ097U3Nvb29vW0svQzsnDxs7a2M7AxdTY1tbW1NLY2Nva29vY2M7e29rb29nU29va2tra29vb29vb29vY2NjY2tra2tra2NjY2NjY2NjY2NjY2NjY2NjY2NjY2Nja2NjY2NjY2NjY2NjY2NjY2NjW2NjY2NjY1s/X19bQy8jZ2tjYzsjJ1Nra0MfY2Nra2NfL0Nna2trW1tna2NjY2NbW2dbGvdDY2trY2NjZ1tjW1s7U1tLHzcvZ3Nzb28TE29vb3tvb3snL2cK9uLi6vLe4t7e6uri5uLa4ube3uLvAyMDIy8vF0MTI1Nrb29ba29rY1NDUydTc3MvTw9Tb1tbT0Nvb2t7e2tjZ1s3Oyc7O3t7c3t7bzdLY2Nvc19bU2NrZ2trS2N7e29va2tzZ29vb29va29vb29vb29vY2NjY2drZ2trY1tjY2NjY2NjY2NjY29jY29jY2NjY2NjY2NjY2NjY2NfY1tjW1tjY2NjY2NjY2NjY1s7T2M7BxtPa2tjY3tjU1tra1tTU1tra2NPD09ja2trPyNja2NjY0NDW0sTQ1tjY2trY2Nja2NjS2c7W0s7W0NnZ0dHWzbrI29bF09bb3sLAwL3Bvri4uri4t7i6uri2uLm6uLa5uLe4uMi6utbb09LZ1tra297W29vY18LGzcfZzsbIvcXc3tjY3t7b29jO2NjU0szO1tDU3NzT09ja2NDY2Nfb2tja29vb29rb29vb29vc1Nvb29vb29vb29vb29vb29vU2NjY2drY2Nra2drY2NjY2NjY2NjY2NjY2NzZ19jY2NjY2NjY2NjY2NfW1tbW1tbY2NjY2NjY2NjY2dTW1sTW19jY19jY2tra2tTW2tra2dra2trU0tPW2Ni91tnZ0Mq6w8O6yNbY2NjY2NjZ2dbW1tbSyNrY2NjW0MO9z9bItbrTzta6trrExb64ubi6uLq4urq6t7m4uLi2uLi4ura7uLm5ub3A0dzY2tjb29vb29vb3t7b283F2tLQ08vW1sjX18vWzMzIxtTe28vJx87U1s7U2dzY1tra1tjU19rb29rZ29vb29vb29vb29vc3Nvb29vb29vb29vb29vb29vY2NjY2trY2Nra2trY2NjY2NjY2NjY2NjY2NzU1tjY2NjY29jY2NjY2NjW1tbW1tbW1tbW1tjY2NbW2dnY1s7Z2NjY2NfY2tra2sfP2drY2NrZ2drWzsbW2MnO1tnSw9TW1tvb1tbY2NjY2NjZ0tPOusvS1tjY1NTItbW1urq4tcDG0si4ubq6t7e5ubq4uLq2tri2trW2trW1t7W2trW2tra6uLjL3Nzb29vb29vb29vb3NTb297e3t7e3tbZ0NO/ydbDurq1tbW/1tjQ0M7W3tnZ2NPX09rZ2NrY29rb3NHa29vb29vb29zZ2dzb29vb29vb29vb29vb29vb29vY2Nra2trY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2trY2NjY2NjY2NbW1tbW1tbW1tbW1tbW2NjY2NjY2dnY2Nra2Nja2tfX2NjY2dbW1tbWzMnOyNDa2tS91tbY19jY2NjY2Nra1tnKysjAzsPQ1tbIubW1tba2tri6urq8xLq5ubu6ura4tri4tri9vbi4tbW2trW4uLa1tbW1tbW3uMHW3Nzb2tLM09fb29nZ29jZ1tva2tvb29va2tzb2cK9v7/Bx87CuNDezsnW2tbZ1NvY2Nvb29vb2trb3Nzb29vZ29vb29zW1tzb29vb29va29vb29vb29vb29vY2Nja2drY2NjY2NbY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2trZ2NjY2NjY2NbW1tbW1tbW1tbW1tbW1tjY2NjY2dbX2NnX1Nja2tjX2NjZ2srU09LMx9TW1tba2MPQ2NjY2NjY2NjY2NrY2dbOvbXQ09bW1Ma4tbW1tbu5uLi4uLq6urq6ure2tra5ubq7ubi9w8C7xry4uLi+ure1tbW1tbW3tr/S1tHa2s7S1tjb29zc29vb29ra29vb29va2tja297e0NrS0t7LtbjO2tvZ1NTZ2NjY2NvX29nb29vb29ve3tvb29vb29vb29vb29vb29va29vb29vb29vb29vY2NjY1tja2tra2NbY2NjY2NjY2NjY2NjY2NjY2NjY2Nra29nY2NjY2NjY2Nzc2tra1tbW1tbW1tbW2NjY1NjY2NjY2dbU2NnY2Nra2NjY2MXQztnU19bW1tbPvszW2NjY2NjY2NjQyM7L1sbBus692NjTyLe1tbi1xr21wL29vbq6t7a1tbW1tba9vb29usTIyMLM08jDusfLw7q6uLW1tbq8uLi4wcXU1t7U2N7MzMzQzNTb29rY29vc1tvb3Nna29vb29vZ29va29DW2dvc3NnZ2NjY2Nna29vb29vb29rW3tvb29vb29vb29vb29vb29vb29vb29vb2tvb29vY2NjY2Nja2tra2NjY2NjY2NjY2NjY2NjY2NjY2NjY2Nra2NjY2NjZ2tjY2dTR2tra2tjY1tbW1tbW1tjY2NjY2NjY2NbN19rY1Nra1tbX1tDW2dnY18O4x8PI1tTW2NjY2NjY2MLGwMq9wMPIyMPL2NjWuLu1yMPU2tDOwt7b1sm6ube1tbW1trrDx9LSz9bP0t7e29jLxs3J09POyMO4vLq9w764vb3Byc3exci/vb29vcO+w9De29vc1Nna3Nzb2NvY2tvb29vb3t7c"}
 const {width:w,height:h}=canvas,ctx=canvas.getContext('2d')
 const image=ctx.createImageData(w,h),rgba=image.data
 const noise=Uint8Array.from(atob(m.noise),c=>c.charCodeAt(0))
 const detail=Float32Array.from(atob(m.detail),c=>Math.pow((c.charCodeAt(0)/255+.055)/1.055,2.4))
 const srgb=Uint8ClampedArray.from({length:4096},(_,i)=>{
  const x=i/4095
  return 255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055)
 })
 const sample=(uv,u,v,t)=>{
  const x=Math.floor((uv[0]*u+uv[2]*t)*128)&127
  const y=Math.floor((uv[1]*v+uv[3]*t)*128)&127
  return (noise[y*128+x]/255)**uv[4]
 }
 return (fraction,time)=>{
  const filled=Math.floor(w*fraction),full=fraction===1
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
   const active=x<filled
   const base=active?(full?m.ready:m.main):m.empty
   let k=0
   if(active&&!full){
    k=(sample(m.A,x/w,y/h,time)*sample(m.B,x/w,y/h,time))**m.contrast
    k=k*k*(3-2*k)
   }
   for(let j=0;j<3;j++){
    const inc=m.curve[0][j]+k*(m.curve[1][j]-m.curve[0][j])
    const linear=base[j]*detail[i]+k*(inc-base[j]*detail[i])
    rgba[4*i+j]=srgb[Math.round(linear*4095)]
   }
   rgba[4*i+3]=255
  }
  ctx.putImageData(image,0,0)
 }
}
function hud(dt){
 $('hud').hidden=!running||clean||paused
 $('hurt').style.opacity=clean?0:fx.red||0
 if($('hud').hidden)return
 const {e,p,score,time}=c
 const charge107=c.charge107,bind107=$('bind107')
 bind107.hidden=!charge107?.active||!p.hp||input.portrait
 if(!bind107.hidden){
  const fraction=charge107.time/charge107.duration,percent=Math.floor(fraction*100)
  const bar=$('fill107')
  caption($('signal107'),fraction===1?'蓄满　松开斧击':'法力蓄积　'+percent+'%')
  bar.setAttribute('aria-valuenow',percent)
  if(!drawManaGain)drawManaGain=manaGain(bar)
  drawManaGain(fraction,charge107.time)
 }
 $('area').style.opacity=c.intro&&!input.portrait&&time<6&&!c.alert?1:0
 caption($('fps'),info?s.renderer.domElement.width+'×'+s.renderer.domElement.height+'  ':'')
 enemyBar(c,s,dt,input.portrait)
 bar($('enemy').querySelector('.bar'),e.hp/e.max,e.lag/e.max)
 $('stats').hidden=$('arts').hidden=input.portrait
 $('inspect').hidden=!input.portrait
 caption($('lifeText'),Math.ceil(p.hp)+' / '+p.max)
 caption($('flask'),'◆'.repeat(c.hpTonic)+'◇'.repeat(2-c.hpTonic))
 $('stats').classList.toggle('faint',p.hp/p.max<.25)
 $('stats').classList.toggle('spent',c.winded)
 $('stats').classList.toggle('measured',info)
 bar(document.querySelector('.hp'),p.hp/p.max)
 bar(document.querySelector('.mp'),c.mana/100)
 bar(document.querySelector('.sp'),c.stam/100)
 caption($('lockState'),e.hp?(c.lock?'已锁定':'自由视角'):'无目标')
 if(c.lock&&e.hp&&p.action?.name!=='Eye'&&p.action?.name!=='Ray')point($('reticle'),mark113(c))
 else $('reticle').hidden=true
 for(let i=0;i<4;i++){
  const slot=slots[i],delay=c.cd[i]
  const cls='sig'+(delay?' busy':'')+(p.action?.skill===i?' lit':'')
  if(slot.className!==cls)slot.className=cls
  if(delay){
   const phase=Math.round(250*delay/[4.8,7.5,18,14][i])*.4
   if(slot.phase!==phase){slot.phase=phase;slot.ring.setAttribute('stroke-dashoffset',phase.toFixed(1))}
  }
  caption(slot.timer,delay?String(Math.ceil(delay)):'')
 }
 caption($('notice'),c.noticeTime?c.notice:c.outcome==='won'&&!c.rested&&atGate(p.p)?(ground.marsh?'E　水榭前调息':ground.ice?'E　庙前调息':'E　殿前调息'):'')
 const res=$('result'),win=c.outcome==='won'
 res.hidden=!c.outcome||c.endTime<.26||(win&&c.endTime>=5)
 $('again').hidden=!win||c.endTime<5
 if(!res.hidden){
  res.classList.toggle('defeat',!win)
  caption(res.querySelector('h2'),win?'伏　诛':'身　陨')
  caption(res.querySelector('p'),win?(ground.marsh?'水榭前按 E 调息　　 R  再战':ground.ice?'登岛按 E 调息　　 R  再战':'登殿按 E 调息　　 R  再战'):'R  再战')
 }
 const dmg=$('damage')
 while(dmg.children.length>fx.labels.length)dmg.lastElementChild.remove()
 fx.labels.forEach((q,i)=>{
  const el=dmg.children[i]||dmg.appendChild(document.createElement('span'))
  caption(el,String(q.count));el.style.opacity=clamp((.8-q.age)*4);el.style.color=q.foe?'#ffedb8':'#ff8664';point(el,q.p)
 })
}

// Geometry, surface pages, actor mips and lightmaps used to reserve bandwidth
// separately. Charge them to a single frame window while playing. Keep initial
// drawing, the pause screen, hidden tabs and fully loaded scenes independent.
function promotionWindow108(){
 const keys=[0,0,0,0],bytes=[0,0,0,0]
 let active=false,limit=0,total=0,turn=0,stamp=0,owner=-1
 const stats={frames:0,busy:0,held:0,atomic:0,peak:0,bytes}
 function begin(running,busy,attack){
  active=running&&!(typeof __TEST__!=='undefined'&&__TEST__&&window.noWindow108)
  stamp=performance.now()
  limit=(attack&&busy?2048:busy?3072:attack?3584:5632)*1024
  total=0;keys.fill(0);turn=(turn+1)&3;owner=-1
  if(active){stats.frames++;if(busy)stats.busy++}
 }
 function grant(slot,want,align=4,atomic=false){
  if(!active||performance.now()-stamp>180)return want
  // Reserve a short strip for one rotating participant, including asynchronous
  // callbacks whose RAF may run before or after main.stepFrame().
  const reserve=slot!==turn&&!keys[turn]?Math.min(384*1024,limit>>2):0
  const free=Math.max(0,limit-total-reserve)
  const slice=Math.max(0,(limit>>1)-keys[slot])
  let n=atomic?want:Math.floor(Math.min(want,free,slice)/align)*align
  if(atomic&&n>free){
   if(slot!==turn||owner!==-1||keys[slot]!==0)n=0
   else {owner=slot;stats.atomic++}
  }
  if(n>0){total+=n;bytes[slot]+=n;keys[slot]+=n;stats.peak=Math.max(stats.peak,total)}
  else stats.held++
  return n
 }
 return {begin,grant,stats}
}

// A monotonic, rolling second of completed game frames. One sample per draw.
const meter181=$('frameMeter'), times181=new Float64Array(512)
let begin181=0,end181=0,paint181=-1,shown181=-1
function reset181(){
 begin181=end181=0;paint181=shown181=-1;fps=0
 if(!meter181.hidden)meter181.hidden=true
}
document.addEventListener('visibilitychange',reset181)
function sample181(now){
 if(!running||paused||document.hidden){if(end181)reset181();return}
 if(end181>begin181&&now<=times181[(end181-1)&511])return
 times181[end181++&511]=now
 // Keep one point either side of the window, including long visible stalls.
 if(end181-begin181>512)begin181=end181-512
 while(end181-begin181>2&&times181[(begin181+1)&511]<=now-1000)begin181++
 const span=now-times181[begin181&511]
 if(span<250||now-paint181<245)return
 fps=Math.round((end181-begin181-1)*1000/span)
 paint181=now
 if(shown181!==fps){meter181.textContent=fps+' FPS';shown181=fps;meter181.hidden=false}
}
function frame(now){
 if(stopped)return
 stepFrame(now).catch(error=>{if(attempting)recover(error);else fail(error)})
}
async function stepFrame(now){
 const changed=!!pendingScene||!!pendingRole
 if(pendingScene)crossAtBoundary()
 if(pendingRole)changeAtBoundary()
 const started=performance.now(),elapsed=(now-last)/1000;last=now
 const flow108=s.renderer.window108
 flow108?.begin(running&&!paused&&(!s.delivery.finish||s.levels.stats.pending>0),s.cost103>13||elapsed>.024,!!c.p.action)
 if(paused&&!changed){if(end181)reset181();s.busy103=false;if(s.meter)s.meter.update(0,false);if(!s.delivery.finish)s.sheets?.refresh(.016);requestAnimationFrame(frame);return}
 const auditStep=__TEST__&&running&&window.review?.pullInput?.()
 if(restartQueued)resetAtBoundary()
 const dt=auditStep||clamp(elapsed,.0001,.1)
 s.busy103=running&&(!s.delivery.finish||s.levels.stats.pending>0)&&(s.cost103>13||elapsed>.024)
 const probe=__TEST__&&running&&window.review?.collect,marks=probe?[performance.now()]:null
 if(running&&!paused){
  const freeze=Math.min(c.stun,dt),gameDelta=dt-freeze*.86
  c.stun-=freeze
  const n=Math.ceil(gameDelta*60)
  for(let i=0;i<n;i++){
   c.ground.more97=i+1<n
   c.step(gameDelta/n)
  }
  fx.sound?.live?.plan90(c.p.action,c.stun,elapsed,c.p.rig)
  if(c.score.received>0&&input.portrait&&c.p.hurt>0)input.portrait=false
 }else{c.time+=dt}
 if(probe)marks.push(performance.now())
 beginPose()
 c.pose(dt)
 const pending=endPose()
 if(probe)marks.push(performance.now())
 camera(dt);fx.render(c,dt);hud(dt)
 if(probe)marks.push(performance.now())
 s.levels.refresh(c,dt)
 if(!s.onMarsh&&(!s.onIce||!s.delivery.finish))s.sheets?.refresh(dt)
 if(pending)await pending
 // Register the next frame before GL submission can fill the driver queue.
 requestAnimationFrame(frame)
 if(probe)marks.push(performance.now())
 s.imageIndex=((s.imageIndex||0)+1)>>>0
 s.illumination.draw(c)
 sample181(now)
 if(running)fx.sound?.live?.measure90(started)
 if(probe){marks.push(performance.now());probe(elapsed,c,s,marks)}
 if(__TEST__&&running)window.review?.inspectFrame?.()
 const cost103=Math.min(40,performance.now()-started)
 s.cost103=(s.cost103??cost103)*.842+cost103*.158
 s.meter?.update(elapsed*1000,running&&info&&!clean,performance.now()-started)

}
// Warm the same font faces, alpha masks, glyphs and ring path used by the overlay.
// This happens under the loading screen, before combat input is accepted.
async function prepareOverlay(){
 const hud=$('hud'),outcome=$('result'),enemy=$('enemy'),note=$('notice')
 const damage=$('damage').appendChild(document.createElement('span'))
 const heading=outcome.querySelector('h2'),hint=outcome.querySelector('p')
 const frame=()=>new Promise(requestAnimationFrame)
 // The storm vignette is first visible at age 24.725 s. Rasterize its
 // multi-stop gradient along with the HUD instead of on the first strike.
 const veil=$('veil99'),savedOpacity=veil.style.opacity
 veil.style.opacity='.005'
 hud.inert=true;hud.style.opacity='.005'
 hud.hidden=outcome.hidden=enemy.hidden=$('inspect').hidden=false
 outcome.style.animation='none'
 enemy.className='warn';enemy.style.setProperty('--danger','.83')
 damage.textContent='0123456789';damage.style.transform='translate3d(50vw,50vh,0)'
 heading.textContent='伏　诛';hint.textContent='登殿按 E 调息　　 R  再战'
 note.textContent='闪身　格挡　回元　法术尚未冷却　气力不足'
 $('lifeText').textContent='0123456789 / 240';$('flask').textContent='◇◆'
 for(const [i,a] of slots.entries()){
  a.className=i===0?'sig lit busy':i===1?'sig dim':i===2?'sig busy':'sig'
  if(i%2===0){
   a.ring.setAttribute('stroke-dashoffset','46')
   a.timer.textContent='18'
  }
 }
 try{
  await frame();await frame()
  heading.textContent='身　陨';hint.textContent='R  再战'
  note.textContent='E　殿前调息　灵露已尽　声音已开　声音已关'
  for(let a of slots){a.className='sig busy lit';a.timer.textContent='3'}
  await frame();await frame()
  await document.fonts?.ready
 }finally{
  hud.hidden=outcome.hidden=enemy.hidden=$('inspect').hidden=true
  veil.style.opacity=savedOpacity
  hud.inert=false;hud.style.opacity=''
  outcome.style.animation='';enemy.className='';damage.remove()
  heading.textContent=hint.textContent=note.textContent=''
  for(let a of slots){a.className='sig';a.timer.textContent='';a.ring.setAttribute('stroke-dashoffset','0')}
 }
}
let lastRatio=0
function progress(f,s){
 const n=Math.min(1,Math.max(lastRatio,f));lastRatio=n
 caption($('status'),s);caption($('ratio'),Math.floor(100*n)+'%');$('progress').style.width=(100*n).toFixed(2)+'%'
}
function fail(error){
 stopped=true;$('engine').hidden=true;$('menu').hidden=true;$('benchmark').hidden=true
 paused=true;$('cover').hidden=false
 $('loading').hidden=true;$('choose').hidden=true;$('error').hidden=false;$('reload').hidden=false
 $('error').textContent=error.message||String(error)
 console.error(error)
}
let hideNote
function details(d){
 const percent=Math.floor(100*(.86*d.received/d.late+.06*d.applied/d.count+.08*d.layers))
 const failed=d.failed.length>0
 const audio=d.audio194
 const pending=audio&&!audio.finished
 const text=(pending?'战斗音效 '+Math.min(99,Math.floor(100*audio.fraction||0))+'%　·　':'')+(failed?'部分高清资源未载入，重新打开可续载':d.ready?'高清细节已就绪':'高清细节　'+Math.min(99,percent)+'%')
 caption($('detailStatus'),d.ready||failed?text:'可直接进入　·　'+text)
 caption($('detailPlay'),text)
 $('detailStatus').hidden=false
 $('detailPlay').hidden=false
 if(d.ready){
  document.documentElement.dataset.detail='complete'
  if(!pending&&!hideNote)hideNote=setTimeout(()=>{$('detailPlay').hidden=true},2100)
 }else if(failed)document.documentElement.dataset.detail='partial'
 else document.documentElement.dataset.detail='loading'
}
const route=new URL(location.href).searchParams.get('renderer')
let attempting=false,stopped=false
function engineControls(backend){
 const api=backend?'WebGPU':'WebGL 2'
 const canChange=!!navigator.gpu&&(backend||route==='webgl2')
 const label=backend?'WebGL 2':'WebGPU'
 $('engineLabel').textContent=api+'　/　键鼠操作'
 $('engineInfo').textContent=api
 const reopen=()=>{
  const next=new URL(location.href)
  next.searchParams.set('renderer',backend?'webgl2':'webgpu')
  if(s.meter?.open)next.searchParams.set('bench','1')
  location.replace(next)
 }
 for(const el of [$('engine'),$('trialEngine')]){
  el.textContent='切换至 '+label
  el.title='重新加载并使用 '+label
  el.onclick=reopen;el.hidden=!canChange
 }
 $('lighting').hidden=!backend
 $('lighting').onclick=()=>{s.enhanced=!s.enhanced;qualityLabel()}
 $('pixelCap').onclick=()=>{s.limited(!s.cap);qualityLabel()}
}
function recover(error){
 if(__TEST__&&window.requireGPU){console.warn('backend',error?.stack||String(error));fail(error);return}
 if(attempting){
  stopped=true;attempting=false
  const next=new URL(location.href);next.searchParams.set('renderer','webgl2')
  location.replace(next)
 }
}
async function boot(token){
 let inDelivery=false
 try{
  $('loading').hidden=false;$('access').hidden=true;$('loadArt').hidden=false
  let backend=null
  if(route!=='webgl2'||(__TEST__&&window.requireGPU)){
   attempting=true
   try{backend=await connectGPU(canvas,recover)}
   catch(error){if(__TEST__&&window.requireGPU||canvas.hasAttribute('data-gpu-acquired'))throw error}
   if(!backend){
    if(__TEST__&&window.requireGPU)throw Error('WebGPU 设备不可用。')
    attempting=false
   }
  }
  if(!backend&&!canvas.getContext('webgl2',{antialias:false,powerPreference:'high-performance'}))throw Error('请在支持硬件加速的桌面浏览器打开。')
  s=stage(canvas,backend)
  if(new URL(location.href).searchParams.get('cap')==='1080')s.limited(true)
  s.enhanced=new URL(location.href).searchParams.get('light')!=='base'
  document.documentElement.dataset.renderer=backend?'webgpu':'webgl2'
  s.renderer.debug.onShaderError=(gl,program,vert,frag)=>{
   console.error(gl.getProgramInfoLog(program),gl.getShaderInfoLog(vert),gl.getShaderInfoLog(frag))
   const error=Error('图形驱动没有编译通过。请更新桌面浏览器和显卡驱动并重载。')
   if(ready)fail(error)
   throw error
  }
  if(__TEST__&&window.mapPrograms)observePrograms(s.renderer)
  const formats=rawSupport(s.renderer)
  const linked=backend?{finish(){},get stats(){return backend.stats}}:startPrograms(s.renderer,formats)
  s.blockTextures=formats
  inDelivery=true
  const audioLoad194={phase:'wait',source:'network',count:0,total:0,started:0}
  let lastSoundPaint194=-Infinity
  function showSound194(force=false){
   if(!force&&performance.now()-lastSoundPaint194<110)return
   lastSoundPaint194=performance.now()
   const {phase,source,count,total,finished}=audioLoad194
   if(phase==='wait')return
   const frac=total?Math.min(1,count/total):0, mib=x=>(x/1048576).toFixed(1)
   const stage=finished?1:phase==='decode'?.88+.12*frac:phase==='verify'?.86:phase==='transfer'?.85*frac:0
   audioLoad194.fraction=Math.max(audioLoad194.fraction||0,stage)
   const label=source==='cache'?'缓存':'下载'
   const description={lookup:'检查缓存',transfer:label+' '+mib(count)+' / '+mib(total)+' MiB',
    verify:'校验中',decode:'解码 '+count+' / '+total,done:'已就绪',partial:'部分未载入',failed:'未载入'}[phase]
   caption($('bankNote194'),'战斗音效　'+description)
   if(ready&&!stopped)details(s.delivery)
  }
  function startSound194(key){
   audioLoad194.started=performance.now()
   audio.original.prepareCached194(key,(phase,source,count=0,total=0)=>{
    Object.assign(audioLoad194,{phase,source,count,total})
    if(phase==='transfer'){audioLoad194.received=count;audioLoad194.expected=total}
    if(phase==='verify')audioLoad194.transferred=performance.now()
    if(phase==='decode'&&!audioLoad194.decoding)audioLoad194.decoding=performance.now()
    showSound194()
   }).then(()=>{audioLoad194.phase='done'}).catch(err=>{
    if(err?.partial114){
     audioLoad194.phase='partial'
     console.warn('部分战斗音效未加载');$('sound').textContent='部分战斗音效未加载'
    }else{
     audioLoad194.phase='failed'
     console.error('声音资源加载失败',err);$('sound').textContent='战斗音效未加载'
    }
   }).finally(()=>{audioLoad194.finished=performance.now();showSound194(true)})
  }
  let stageJob,stageError,bindStyles
  function prepareStage(key){
   stageJob=(async()=>{
    if(backend&&!await backend.loaded)throw Error('WebGPU 初始化失败')
    loadPlates()
    const uiReady=prepareOverlay()
    s.illumination=lighting(s);s.lens=optics(s)
    ground=await terrain(s)
    const [rigs]=await Promise.all([actors(s.world,key),ground.loading,uiReady])
    return rigs
   })().catch(err=>{stageError=err})
  }
  const delivery=await load(token,(fraction,label)=>{
   progress(fraction,label);showSound194(true)
  },formats,key=>{bindStyles=prepareStyles(key);startSound194(key)},prepareStage)
  inDelivery=false
  const {key}=delivery;s.delivery=delivery.stats;s.delivery.audio194=audioLoad194
  const rigs=await stageJob
  if(stageError)throw stageError
  const [a,b,blade]=rigs
  s.illumination.actor(a);s.illumination.actor(b)
  fx=new Effects(s,blade);fx.sound=audio
  await Promise.all([prepareVis120(s),prepareSoles(key),fx.init(key),architecture(s,progress,async()=>{await ambience(s,a.orbit?[a,b,a.orbit]:[a,b]);await summits(s)})])
  progress(.94,'准备第一帧')
  c=new Encounter([a,b],ground,fx,input)
  bindStyles(a)
  c.pose(.016);camera(.016);fx.render(c,.016)
  s.world.updateMatrixWorld(true)
  // Keep the sun's cached depth pass free of actors and transient effects.
  a.body.visible=b.body.visible=fx.root.visible=false
  // Caster-only filtering. Restore the source transforms before building collision.
  for(const row of s.occlusion112){
   const [o,i]=row,rowZ=i*16+14
   row[3]=o.instanceMatrix.array[rowZ]
   o.instanceMatrix.array[rowZ]=-1000000
   o.instanceMatrix.needsUpdate=true
  }
  try{
   if(s.lens)s.lens.draw()
   else s.renderer.render(s.scene,s.camera)
  }finally{
   for(const [o,i,id,z] of s.occlusion112){
    o.instanceMatrix.array[i*16+14]=z;o.instanceMatrix.needsUpdate=true
   }
   a.body.visible=b.body.visible=fx.root.visible=true
  }
  for(let o of s.staticGroups||[])o.castShadow=false
  progress(.941,'准备场景遮挡')
  await new Promise(requestAnimationFrame)
  s.levels=stream(s,key)
  s.levels.refresh(c,.001,false,true)
  await new Promise(requestAnimationFrame)
  // Render each material family into the same offscreen HDR target used during gameplay.
  const cam=s.camera,pos=cam.position.clone(),rot=cam.quaternion.clone()
  fx.prime(c)
  // The two switchable attachments otherwise upload their full mip chains
  // on the first in-combat equipment notify, causing a one-frame hitch.
  const worn=a.gear.map(g=>g.visible)
  for(const g of a.gear)g.visible=true
  const release=s.levels.prime()
  for(const [i,coords] of [[-1400,-750,355],[180,-1050,410],[3120,480,840],[0,3400,500],[-980,1230,402]].entries()){
   cam.position.copy(view(v(...coords)))
   cam.lookAt(view(i===2?v(6550,280,1010):c.p.rig.pin('pelvis')))
   cam.updateMatrixWorld()
   s.levels.refresh(c,.001,true)
   // Compile the portrait exposure pass before the first camera switch.
   const previousDistance=s.distance
   if(i===3){s.eye=1;s.distance=415}
   s.illumination.draw(c)
   if(i===3){s.eye=0;s.distance=previousDistance}
   if(i===0)release()
   progress(.942+.002*i,'预热光影和招式 '+(i+1)+' / 5')
   await new Promise(requestAnimationFrame)
  }
  cam.position.copy(pos);cam.quaternion.copy(rot);cam.updateMatrixWorld()
  a.gear.forEach((g,i)=>{g.visible=worn[i]})
  fx.reset();fx.render(c,.001)
  s.levels.clear()
  s.levels.refresh(c,.016)
  s.illumination.draw(c)
  // Allow the first few upgrades to land, without gating input on the network.
  const start=performance.now()
  let tail=0,ramp=0
  const previewAudio103=fx.sound
  fx.sound=null
  while(tail<3&&performance.now()-start<660){
   await new Promise(requestAnimationFrame)
   const stats=s.levels.stats
   const lastCount=stats.received
   c.step(1/60);c.pose(.016);camera(.016);fx.render(c,.016);s.levels.refresh(c,.016,false,true)
   if(stats.pending===0)tail++
   else tail=0
   if(lastCount!==stats.received||!tail||tail===4)s.illumination.draw(c)
   ramp=Math.max(ramp,tail/3,stats.received/(stats.received+stats.pending||1))
   progress(.95+.045*ramp,'铺设高精度场景')
  }
  fx.sound=previewAudio103
  // The late bank attaches its verified clips only to future events.
  progress(.999,'整理首帧资源')
  linked.finish()
  if(__TEST__)s.preheat=linked.stats
  s.sheets?.settle()
  s.renderer.window108=promotionWindow108()
  engineControls(backend);qualityLabel();audio.prepare(all.get('k'));all.clear()
  resetAtBoundary();timer=0;frames=0;progress(1,'准备就绪')
  if(__TEST__)window.review={T,c,s,fx,input,ground,begin:enter,frameRate:()=>fps,readyMs:performance.now()}
  s.meter=diagnostics(s,enter)
  prepareTravel(key)
  ready=true;last=performance.now()
  $('loadArt').hidden=true;$('still').removeAttribute('src')
  $('loading').hidden=true;$('choose').hidden=false
  if(new URL(location.href).searchParams.get('bench')==='1')s.meter.startBench()
  requestAnimationFrame(frame)
  details(delivery.stats)
  delivery.refine(s,a,details).catch(error=>{
   if(__TEST__)console.warn('detail',error)
   delivery.stats.failed.push('incomplete')
   delivery.stats.finish=performance.now()
   details(delivery.stats)
  })
 }catch(error){if(stopped)return;if(attempting&&!inDelivery)recover(error);else fail(error)}
}
const token=window.__pass||location.hash.slice(1)
if(token)boot(token)
else{
 $('access').hidden=false;$('loading').hidden=true
 $('access').onsubmit=e=>{e.preventDefault();let k=$('key').value.trim().split('#').at(-1);if(!/^[\w-]{43}$/.test(k)){$('reason').textContent='访问码不完整，请核对。';return}
 location.hash=k;location.reload()}
}
addEventListener('hashchange',()=>location.reload())
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();paused=true;$('cover').hidden=false;fail(Error('图形设备已断开，请重新载入。'))})


// The double cast and the sword formation share an animation, not a camera clock.
const keys81=[15.23,1.26,15.49,1.68,16.6,2.53,18.11,4.86,19.23,5.98,19.66667,7.826,20.019,8.30,20.53,8.93,21.39,9.50]
function formation81(t){
 if(t<keys81[0])return -1
 for(let i=2;i<keys81.length;i+=2){
  if(t<=keys81[i])return mix(keys81[i-1],keys81[i+1],(t-keys81[i-2])/(keys81[i]-keys81[i-2]))
 }
 return 9.5
}


// Test only visible subjects. A hidden actor can be parked well below the court.
// Measure socket positions after the render interpolator has updated the rig.
function gatherSplit81(c){
 const body=[],fit=[]
 for(const u of [c.p,c.echo]){
  if(!u?.rig.body.visible)continue
  const pelvis=u.rig.pin('pelvis'),dz=pelvis.z-u.p.z
  if(dz< -115||dz>3500)continue
  const head=u.rig.pin('Bip001-HeadNub')
  if(dz<=3100)body.push(head.clone().add(v(0,0,55)),pelvis.clone().sub(v(0,0,145)))
  if(dz>= -91)fit.push(head.add(v(0,0,37)),pelvis,u.rig.pin('ball_l').sub(v(0,0,9)),u.rig.pin('ball_r').sub(v(0,0,9)))
 }
 if(c.e.hp){
  const centre=c.e.rig.pin('pelvis')
  if(body.length)body.push(centre.clone().add(v(0,0,90)),c.e.p.clone().sub(v(0,0,19)))
  fit.push(centre.add(v(0,0,97)),c.e.p.clone().sub(v(0,0,23)))
 }
 return {body,fit}
}
// The authored primary actor crosses the floor while hidden. Ease the
// composition toward its returning location before the visibility switch.
// The forecast reads the baked root track only. It cannot move any actor.
function anticipate81(c,pose,t){
 const u=c.p,a=u.action
 if(!c.echo?.rig.body.visible||!a||!pose.body.length)return
 const dz=u.rig.pin('pelvis').z-u.p.z
 const visible=dz>=0&&u.rig.body.visible
 const ch=a.clip,hz=(ch.n-1)/ch.duration,vNow=t*hz
 const stop=Math.min(ch.n-1,Math.floor(vNow+.40*hz))
 const fade=u.rig.castClock.orbit.fadesA
 const blink=visible&&fade.find(([s,e])=>e-s<.2&&t<=e&&t>e-.4)
 if(visible&&!blink)return
 const p=u.rig.pins.pelvis
 if(!Number.isInteger(p))return
 for(let i=Math.ceil(blink?blink[1]*hz:vNow);i<=stop;i++){
  const at=i/hz,z=ch.frames[i*ch.sz+p*10+2]
  if(z<70||z>=3100||fade.some(f=>at>=f[0]&&at<f[1]))continue
  const k=2*Math.min(ch.n-2,Math.floor(vNow)),df=vNow-Math.floor(vNow)
  const ax=(ch.root[2*i]-mix(ch.root[k],ch.root[k+2],df))*a.scale
  const ay=(ch.root[2*i+1]-mix(ch.root[k+1],ch.root[k+3],df))*a.scale
  const co=Math.cos(a.dir),si=Math.sin(a.dir)
  const preview=u.p.clone().add(v(co*ax-si*ay,si*ax+co*ay,z))
  const phase=1-smooth(at-t,.04,.4)
  const centre=pose.body[0].clone().lerp(pose.body[pose.body.length-1],.5)
  const above=centre.clone().lerp(preview.clone().add(v(0,0,225)),phase)
  const crossing=ch.frames[(i-1)*ch.sz+p*10+2]<-91
  if(crossing)preview.z=u.p.z
  const below=centre.lerp(preview.sub(v(0,0,215)),phase)
  pose.body.push(above,below)
  if(!blink)pose.fit.push(above,below)
  return
 }
}
function frameSplit81(c,pose,yaw,pitch,t){
 anticipate81(c,pose,t)
 const air=Math.max(smooth(t,2.86,3.65)*(1-smooth(t,4.49,5.1)),
                    smooth(t,4.60,5.01)*(1-smooth(t,11.63,12.8)))
 const point=c.p.p.clone().lerp(c.e.p,.40)
 point.z+=236+412*air
 let dist=980+800*air
 if(pose.body.length){
  const f=forward(yaw).multiplyScalar(Math.cos(pitch)).setZ(Math.sin(pitch))
  const r=forward(yaw+Math.PI/2),u=f.clone().cross(r)
  const lo=v(Infinity,Infinity,Infinity),hi=v(-Infinity,-Infinity,-Infinity)
  for(const q of pose.body){
   const p=q.clone().sub(point),local=v(p.dot(f),p.dot(r),p.dot(u))
   lo.min(local);hi.max(local)
  }
  lo.lerp(hi,.5)
  point.addScaledVector(f,.75*lo.x).addScaledVector(r,.90*lo.y).addScaledVector(u,.96*lo.z)
  point.z=Math.max(point.z,c.p.p.z+207+385*air)
  for(const q of pose.body){
   const p=q.clone().sub(point)
   dist=Math.max(dist,Math.max(Math.abs(p.dot(r))/.648,Math.abs(p.dot(u))/.369)-p.dot(f)+66)
  }
 }
 pose.rawPoint=point.clone()
 if(c.fit81?.anchor){
  const shift=c.fit81.anchor,axis=forward(yaw)
  if(shift>20){
   const test=point.clone().addScaledVector(axis,-shift-172)
   const distance=s.levels?.collision(point,test,true)??(shift+172)
   // A wide wall may block the forecast. Stay on the near side of that
   // surface even if the camera probe ignores sub-125 cm collisions.
   const safe=distance>=shift+171.98?shift:clamp(distance-153,0,shift)
   point.addScaledVector(axis,-safe)
  }
 }
 pose.point=point
 return Math.min(3050,dist)
}
function fitSplit81(c,pose,cam,pivot,end,split,yaw,dt){
 if(!pose){c.fit81=null;return}
 const state=c.fit81?.owner===c.p.action?c.fit81:(c.fit81={owner:c.p.action,tilt:0,wide:0,pull:0})
 if(split>.01&&pose.body.length){
  const aim=forward(yaw),room=pivot.distanceTo(end)
  let lead=0
  for(const q of pose.body){
   lead=Math.max(lead,pose.rawPoint.clone().sub(q).dot(aim))
  }
  const anchor=Math.min(lead*1.12,Math.max(0,arm-room),1410)*split
  state.anchor=mix(state.anchor||0,anchor,damp(anchor>(state.anchor||0)?25:4,dt))
 }else state.anchor=0
 const ratio=Math.min(4/3,cam.aspect)
 const normal=2*Math.atan(Math.tan(rad*cam.fov*.5)*ratio)
 let tilt=0,wide=0
 if(split>.01&&pose.body.length){
  const heading=forward(yaw)
  let lower=Infinity,upper=-Infinity
  for(const q of pose.body){
   const diff=q.clone().sub(end)
   const angle=Math.atan2(diff.z,Math.max(20,diff.dot(heading)))
   lower=Math.min(lower,angle);upper=Math.max(upper,angle)
  }
  const half=Math.atan(.82*Math.tan(normal*.5)/ratio)
  const aim=v(0,0,-1).applyQuaternion(cam.quaternion)
  const base=Math.asin(clamp(aim.y,-1,1))
  const target=upper-lower<2*half?clamp(base,upper-half,lower+half):(upper+lower)*.5
  tilt=clamp(target-base,-28*rad,28*rad)*split
  const needed=2*Math.atan(ratio*Math.tan(clamp((upper-lower)*.5,0,61*rad))/.82)
  wide=clamp(needed-normal,0,26*rad)*split
 }
 const ease=damp(6.25,dt),rise=damp(23.3,dt)
 state.tilt=mix(state.tilt,tilt,Math.abs(tilt)>Math.abs(state.tilt)?rise:ease)
 state.wide=mix(state.wide,wide,wide>state.wide?rise:ease)
 cam.rotateX(state.tilt)
 cam.fov=2*Math.atan(Math.tan((normal+state.wide)*.5)/ratio)/rad
 // Fit only after the main collision ray and hit reaction. Respect the
 // true browser aspect instead of guessing a fixed 1920 x 1080 screen.
 const inv=cam.quaternion.clone().invert()
 const halfH=Math.tan(cam.fov*rad*.5)*.892,halfW=halfH*cam.aspect
 let pull=0
 for(const q of pose.fit){
  const viewPos=view(q).sub(cam.position).applyQuaternion(inv)
  pull=Math.max(pull,Math.max(Math.abs(viewPos.x)/halfW,Math.abs(viewPos.y)/halfH)+viewPos.z)
 }
 pull=Math.min(pull,1620)
 state.pull=mix(state.pull,pull,damp(pull>state.pull?27:4.5,dt))
 let blocked=false
 if(state.pull>.25){
  const eyeAxis=v(0,0,-1).applyQuaternion(cam.quaternion)
  const axis=v(-eyeAxis.z,eyeAxis.x,eyeAxis.y)
  const back=end.clone().addScaledVector(axis,-state.pull)
  // Trace from the pivot, never from a lens already close to a wall.
  // The scene probe ignores the first 38 cm of any segment.
  const span=pivot.distanceTo(back)
  const available=s.levels?.collision(pivot,back,true)??span
  let move=available<span-1e-4?0:state.pull
  back.copy(end).addScaledVector(axis,-move)
  const floor=ground.floor(back.x,back.y)+28
  if(back.z<floor&&axis.z>.0001)move=clamp((end.z-floor)/axis.z,0,move)
  end.addScaledVector(axis,-move)
  end.z=Math.max(end.z,ground.floor(end.x,end.y)+28)
  cam.position.copy(view(end));c.lastCamera78=end.clone()
  blocked=pull-move>5
 }
 // If a wall stops the extension, re-centre optically within the visible
 // crop, keeping player yaw, collision, shot aim and roll unchanged.
 const relax=damp(6.3,dt),attack=damp(25,dt)
 if(blocked||state.shift||state.lift||state.expand){
  const need=(which,half)=>{
   const inverse=cam.quaternion.clone().invert()
   let lo=Infinity,hi=-Infinity
   for(const q of pose.fit){
    const rel=view(q).sub(cam.position).applyQuaternion(inverse)
    const a=Math.atan2(rel[which],-rel.z)
    lo=Math.min(lo,a);hi=Math.max(hi,a)
   }
   if(hi<lo)return 0
   return hi-lo>half*2?.5*(hi+lo):clamp(0,hi-half,lo+half)
  }
  const drift=(current,target)=>{
   const v=mix(current||0,target,Math.abs(target)>Math.abs(current||0)?attack:relax)
   return Math.abs(v)<.00005?0:v
  }
  const half=Math.tan(cam.fov*rad*.5)
  const shift=need('x',Math.atan(.865*cam.aspect*half))
  state.shift=drift(state.shift,blocked?clamp(-shift,-32*rad,32*rad):0)
  cam.rotateOnWorldAxis(v(0,1,0),state.shift)
  const lift=need('y',Math.atan(.887*half))
  state.lift=drift(state.lift,blocked?clamp(lift,-19*rad,19*rad):0)
  cam.rotateX(state.lift)
  const inverse=cam.quaternion.clone().invert()
  let high=0
  for(const q of pose.fit){
   const rel=view(q).sub(cam.position).applyQuaternion(inverse)
   high=Math.max(high,Math.max(Math.abs(rel.x)/cam.aspect,Math.abs(rel.y))/Math.max(40,-rel.z))
  }
  const extra=clamp(2*Math.atan(high/.927)/rad-cam.fov,0,Math.max(0,Math.min(15,94-cam.fov)))
  state.expand=drift(state.expand,extra)
  cam.fov=Math.min(95,cam.fov+state.expand)
 }
}

let shadeWas99=0
function shade99(delta){
 const k=delta<0?smooth(delta,-1,0):1-smooth(delta,0,1)
 if(k!==shadeWas99){shadeWas99=k;$('veil99').style.opacity=String(k)}
}
