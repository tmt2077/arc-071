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
import {stream} from './levels.js'
import {lighting} from './light.js'
import {beginPose,endPose} from './secondary.js'
import {actors} from './rig.js'
import {Encounter} from './combat.js'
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
let s,c,fx,ground,running=false,paused=false,clean=false,info=false,fps=0,last=0,frames=0,timer=0,ready=false
let orbit=0,arm=1120,focus=v(),eye=0,boomLimit=Infinity,clearance=0
const audio=new AudioBed()
const keys=new Set(),input={
 down:k=>keys.has(k),get sprint(){return keys.has('ShiftLeft')||keys.has('ShiftRight')},
 reset(){
  keys.clear();this.yaw=.0803;this.pitch=.20333;this.zoom=1;this.portrait=false;this.mouse=false
  this.hasMoved=false;this.vista=true;this.settling=0;orbit=0;arm=1120;eye=0;boomLimit=Infinity;focus.copy(v(-544,-693,422))
 },
 direction(){
  const x=+keys.has('KeyW')-keys.has('KeyS'),y=+keys.has('KeyD')-keys.has('KeyA')
  return forward(this.yaw).multiplyScalar(x).addScaledVector(forward(this.yaw+Math.PI/2),y).normalize()
 }
}
function cursor(){return document.pointerLockElement===canvas}
function capture(){
 if(!cursor()&&canvas.requestPointerLock)try{canvas.requestPointerLock()?.catch(()=>{})}catch{}
}
function enter(close=false){
 if(!ready||s.meter?.open)return
 $('cover').hidden=true;running=true;input.portrait=close;c.intro=!close
 audio.start();capture();last=performance.now()
}
function pause(open,title='暂停'){
 if(!running)return
 paused=open;$('menu').hidden=!open;$('menuTitle').textContent=title;keys.clear()
 if(open){document.exitPointerLock?.();audio.pause(true)}
 else{audio.pause(false);capture();last=performance.now()}
}
function fullscreen(){
 try{(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>{})}catch{}
}
// Keyboard events and menu actions can arrive while the animation workers own
// their output buffers. Start the next round at a frame boundary after all jobs return.
let restartQueued=false
function retry(){restartQueued=true}
function resetAtBoundary(){
 restartQueued=false
 c.reset();c.shake=0;c.auto=0;c.lastSwing='';clean=false;fx.red=0;focus.copy(c.p.p).add(v(0,131,424))
}
$('begin').onclick=()=>enter();$('study').onclick=()=>enter(true)
$('fullscreen').onclick=fullscreen;$('resume').onclick=()=>pause(false);$('restart').onclick=()=>{retry();pause(false)}
$('quality').onclick=()=>{s.tune((s.quality+1)%3);qualityLabel()}
function qualityLabel(){
 $('quality').textContent='画质 · '+['流畅','标准','精细'][s.quality]
 $('lighting').disabled=s.quality<2
 $('lighting').textContent='光照 · '+(s.quality===2&&s.enhanced?'增强':'基础')
 $('pixelCap').textContent='分辨率 · '+(s.cap?'上限 1080p':'自动')
}
$('sound').onclick=()=>{audio.mute=!audio.mute;audio.pause(paused);$('sound').textContent='声音 · '+(audio.mute?'关':'开')}
$('reload').onclick=()=>location.reload()
const actions={Digit1:'Eye',Digit2:'Fly',Digit3:'Storm',Digit4:'Ray',Numpad1:'Eye',Numpad2:'Fly',Numpad3:'Storm',Numpad4:'Ray',KeyJ:'Light',KeyK:'Heavy',Space:'Dodge',KeyQ:'Block',KeyF:'Heal'}
addEventListener('keydown',e=>{
 if(!ready||e.metaKey||e.altKey)return
 let k=e.code
 if(s.meter?.open){if(k==='Escape')s.meter.close();return}
 if(!running){if(k==='Enter'&&e.target===document.body)enter();return}
 if(e.ctrlKey&&k!=='ControlLeft'&&!['KeyW','KeyS','KeyA','KeyD'].includes(k))return
 if(['Backspace','Tab','Space','Home','F1'].includes(k))e.preventDefault()
 if(e.repeat)return
 if(k==='KeyG'){fullscreen();return}
 if(k==='KeyN'&&!e.repeat){audio.original.stop();audio.strict=!audio.strict;audio.post?.([-4,+audio.strict,0]);c.note(audio.strict?'原声战斗音效':'演示混音 · 含合成音效');return}
 if(k==='KeyM'){$('sound').click();if(!paused)c.note(audio.mute?'声音已关':'声音已开');return}
 if(k==='KeyH'||k==='F1'||k==='KeyP'||k==='Escape'){pause(!paused,k==='KeyH'||k==='F1'?'招式与操作':'暂停');return}
 if(paused)return
 keys.add(k)
 if(k==='KeyR'||k==='Enter'&&c.outcome==='lost'){retry();return}
 if(k==='KeyU')clean=!clean
 if(k==='KeyI')info=!info
 if(k==='KeyE'&&c.outcome==='won'){
  if(c.p.p.x>=6500&&Math.abs(c.p.p.y)<670){
   c.p.hp=c.p.lag=c.p.max;c.stam=c.mana=100;c.hpTonic=2;c.cd.fill(0);c.rested=true;audio.cue(20,.6)
   c.note('气血、气力和法力已恢复',2.1)
  }else c.note('沿中阶登殿，在殿门前按 E 调息')
 }
 if(k==='KeyV'&&c.p.hp){
  input.portrait=!input.portrait;c.intro=false;input.settling=.96;c.lock=false;c.auto=0;input.mouse=false;input.zoom=1
  if(!input.portrait){input.pitch=-.09;input.yaw=c.p.yaw}
 }
 if(k==='Tab')c.toggleLock()
 if(k==='Home'||k==='Backspace'){
  c.intro=k==='Home';input.yaw=c.intro?.0803:0;input.pitch=c.intro?.20333:-.088
  input.portrait=false;input.mouse=false;c.lock=false;input.zoom=1
 }
 if(actions[k])c.bufferAction(actions[k])
})
addEventListener('keyup',e=>keys.delete(e.code))
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onmousedown=e=>{
 if(!running||paused)return
 e.preventDefault();capture()
 if(e.button===1)c.toggleLock()
 else{
  keys.add('Mouse'+e.button)
  c.bufferAction(e.button===0?'Light':'Heavy')
 }
}
addEventListener('mouseup',e=>keys.delete('Mouse'+e.button))
addEventListener('mousemove',e=>{
 if(!running||paused||!ready||c.aim||(!cursor()&&e.buttons===0))return
 if(Math.abs(e.movementX)+Math.abs(e.movementY)>420)return
 if(!e.movementX&&!e.movementY)return
 input.mouse=true;c.intro=false
 if(input.portrait){orbit+=e.movementX*.004;input.pitch=clamp(input.pitch-.0025*e.movementY,-.49,.45)}
 else {input.yaw=angle(input.yaw+.0025*e.movementX);input.pitch=clamp(input.pitch-.0024*e.movementY,-.95,.72)}
})
canvas.onwheel=e=>{if(running&&!paused)input.zoom=clamp(input.zoom*Math.exp(clamp(e.deltaY,-200,200)*.001),input.portrait?.272:.66,1.55)}
addEventListener('blur',()=>{if(running&&!paused)pause(true)})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running&&!paused)pause(true)})
document.addEventListener('pointerlockchange',()=>{if(!cursor()&&running&&!paused)pause(true)})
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
 const high=clamp(p.rig.pin('pelvis').z-p.p.z-195,0,620)
 const airborne=smooth(high,35,490),runningFast=!!(input.sprint&&move&&(!p.action||p.action.to!==undefined)&&!c.winded)
 const combo=p.action?.name==='Storm'?p.action.t:-1
 const array=smooth(combo,1.266667,2.29)*(1-smooth(combo,8.31,9.47))
 const gather=smooth(combo,4.95,6.41)*(1-smooth(combo,8.14,9.09))
 let d=c.intro?1120:930+airborne*350+(runningFast?102:0)
 if(aim){
  let cast=p.action?.name
  const ray=cast==='Eye'||cast==='Ray',rain=cast==='Storm'
  const offset=ray?40:rain?19-array*10+gather*14:cast==='Fly'?24:12.5+21*(1-smooth(gap,320,860))
  const target=Math.atan2(e.p.y-p.p.y,e.p.x-p.p.x)-offset*rad
  const turnLimit=dt*(c.lock?194:152)*rad
  input.yaw=angle(input.yaw+clamp(angle(target-input.yaw),-turnLimit,turnLimit))
  input.pitch=mix(input.pitch,(ray?-8:rain?mix(-9.3-airborne*7.6,34.8-gather*8.4-24.5*smooth(combo,7.81,8.51),array):-12.5-airborne*7.5)*rad,clamp(5*dt))
  d+=clamp(260-.18*gap,55,240)+(rain?90:ray?-139:0)
  if(array)d=mix(d,1510+gather*260-440*smooth(combo,7.97,8.42),array)
  if(gap>3450)c.lock=false
 }else if(!input.mouse&&!c.intro&&input.settling>0)input.pitch=mix(input.pitch,(close?-2:-6)*rad,clamp(5.1*dt))
 if(!input.mouse||!close)orbit+=angle((close?p.yaw+169*rad-input.yaw:0)-orbit)*damp(7,dt)
 if(!close&&Math.abs(orbit)<.001)orbit=0
 const impulse=Math.min(1.5,c.shake),kick=impulse*impulse
 let yaw=input.yaw+orbit+kick*(.006*Math.sin(c.time*75)+.0027*Math.sin(c.time*133)),pitch=input.pitch+kick*(.0062*Math.sin(c.time*93)+.002)
 d-=kick*13
 arm=mix(arm,mix(d,415,eye)*input.zoom,damp(6,dt))
 const rise=p.vel.length()>240&&!p.action?193:221
 let target=p.p.clone().add(v(0,0,rise+high*.66+Math.max(0,Math.sin(pitch))*arm*.89))
 target.addScaledVector(forward(input.yaw+Math.PI/2),(aim?121:c.intro?131:103)*(1-eye))
 if(aim)target.addScaledVector(e.p.clone().sub(p.p).setZ(0).normalize(),Math.min(gap*.105,170))
 if(array){
  target.z=mix(target.z,p.p.z+1068-gather*111-398*smooth(combo,7.81,8.53),array)
  target.addScaledVector(forward(input.yaw+Math.PI/2),array*45)
 }
 if(!p.hp)target.copy(p.p).add(v(0,0,115))
 if(eye>0)target.lerp(p.rig.pin('head').add(v(0,0,-10+17*smooth(.63-input.zoom,.0,.33))),eye)
 focus.lerp(target,clamp(dt*(close?9:p.action?.name==='Dodge'?7:10.5)))
 const end=focus.clone().addScaledVector(forward(yaw),-arm*Math.cos(pitch));end.z-=arm*Math.sin(pitch)
 if(s.levels){
  const desired=focus.distanceTo(end)
  let visible=s.levels.collision(focus,end,aim&&!close)
  if(visible<125)visible=desired
  boomLimit=Math.min(visible,boomLimit+(desired-boomLimit)*damp(4.3,dt))
  if(!Number.isFinite(boomLimit))boomLimit=visible
  if(boomLimit<desired)end.lerp(focus,1-boomLimit/desired)
 }
 end.z=Math.max(end.z,ground.floor(end.x,end.y)+28)
 const cam=s.camera
 cam.position.copy(view(end));cam.lookAt(view(focus))
 // Keep the D24 quantisation interval below ~1 cm over the combat court.
 // Use smaller steps for inspection, with a continuous transition near obstructions.
 cam.near=mix(4.5,34,smooth(end.distanceTo(focus),165,466))
 // The recorded lens angles use a 4:3 horizontal gate with a fixed vertical field.
 // Resolve the vertical angle only once, including the continuous portrait transition.
 const vista=74+10*smooth(pitch/rad,-4,10.5)
 const fov=mix(mix(c.lock?74:runningFast?79:vista,99.4-5.2*gather,array),51,eye)
 cam.fov=2*Math.atan(Math.tan(rad*fov*.5)/Math.min(4/3,cam.aspect))/rad
 // Leave room for both soles during lift and recoil. Adjust the optical
 // axis about the camera only, without driving the collision arm or aim.
 let floorTrim=0
 if(array&&aim&&!close){
  const low=Math.atan(.856*Math.tan(cam.fov*rad*.5))
  const optical=Math.atan2(focus.z-end.z,Math.hypot(focus.x-end.x,focus.y-end.y))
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
 cam.updateProjectionMatrix();cam.updateMatrixWorld()
 if(__TEST__)window.review?.auditView?.(cam)
 s.eye=eye;s.distance=cam.position.distanceTo(view(p.rig.pin('head')))
 s.light(p,c.time,eye)
}
function bar(node,h,lag){
 node.querySelector('b').style.transform='scaleX('+clamp(h)+')'
 if(lag!==undefined)node.querySelector('i').style.transform='scaleX('+clamp(lag)+')'
}
function point(el,pt){
 let x=view(pt).project(s.camera)
 el.hidden=Math.abs(x.z)>1||Math.abs(x.x)>1||Math.abs(x.y)>1
 el.style.transform='translate3d('+((x.x+1)*innerWidth*.5).toFixed(1)+'px,'+((1-x.y)*innerHeight*.5).toFixed(1)+'px,0) translate(-50%,-50%)'
}
function caption(el,value){
 if(el.textContent!==value)el.textContent=value
}
function hud(dt){
 $('hud').hidden=!running||clean||paused
 $('hurt').style.opacity=clean?0:fx.red||0
 if($('hud').hidden)return
 const {e,p,score,time}=c
 $('area').style.opacity=c.intro&&!input.portrait&&time<6&&!c.alert?1:0
 caption($('fps'),info?fps+' FPS  ·  '+s.renderer.domElement.width+'×'+s.renderer.domElement.height+'  ':'')
 enemyBar(c,s,dt,input.portrait)
 bar($('enemy').querySelector('.bar'),e.hp/e.max,e.lag/e.max)
 $('stats').hidden=$('arts').hidden=input.portrait
 $('inspect').hidden=!input.portrait
 caption($('lifeText'),Math.ceil(p.hp)+' / '+p.max)
 caption($('flask'),'◆'.repeat(c.hpTonic)+'◇'.repeat(2-c.hpTonic))
 $('stats').classList.toggle('faint',p.hp/p.max<.25)
 $('stats').classList.toggle('spent',c.winded)
 $('stats').classList.toggle('measured',info)
 bar(document.querySelector('.hp'),p.hp/p.max,p.lag/p.max)
 bar(document.querySelector('.mp'),c.mana/100)
 bar(document.querySelector('.sp'),c.stam/100)
 if(c.lock&&e.hp&&p.action?.name!=='Eye'&&p.action?.name!=='Ray')point($('reticle'),e.rig.pin('aim'))
 else $('reticle').hidden=true
 for(let i=0;i<4;i++){
  const slot=slots[i],delay=c.cd[i]
  const cls='sig'+(delay?' busy':'')+(c.mana<[19,23,42,32][i]?' dim':'')+(p.action?.skill===i?' lit':'')
  if(slot.className!==cls)slot.className=cls
  if(delay){
   const phase=Math.round(250*delay/[4.8,7.5,18,14][i])*.4
   if(slot.phase!==phase){slot.phase=phase;slot.ring.setAttribute('stroke-dashoffset',phase.toFixed(1))}
  }
  caption(slot.timer,delay?String(Math.ceil(delay)):'')
 }
 caption($('notice'),c.noticeTime?c.notice:c.outcome==='won'&&!c.rested&&p.p.x>=6500&&Math.abs(p.p.y)<670?'E　殿前调息':'')
 const res=$('result'),win=c.outcome==='won'
 res.hidden=!c.outcome||c.endTime<.26||(win&&c.endTime>=5)
 $('again').hidden=!win||c.endTime<5
 if(!res.hidden){
  res.classList.toggle('defeat',!win)
  caption(res.querySelector('h2'),win?'伏　诛':'身　陨')
  caption(res.querySelector('p'),win?'登殿按 E 调息　　 R  再战':'R  再战')
 }
 const dmg=$('damage')
 while(dmg.children.length>fx.labels.length)dmg.lastElementChild.remove()
 fx.labels.forEach((q,i)=>{
  const el=dmg.children[i]||dmg.appendChild(document.createElement('span'))
  caption(el,String(q.count));el.style.opacity=clamp((.8-q.age)*4);el.style.color=q.foe?'#ffedb8':'#ff8664';point(el,q.p)
 })
}
function frame(now){
 if(stopped)return
 stepFrame(now).catch(error=>{if(attempting)recover(error);else fail(error)})
}
async function stepFrame(now){
 const started=performance.now(),elapsed=(now-last)/1000;last=now
 if(paused){if(s.meter)s.meter.update(0,false);if(!s.delivery.finish)s.sheets?.refresh(.016);requestAnimationFrame(frame);return}
 const auditStep=__TEST__&&running&&window.review?.pullInput?.()
 if(restartQueued)resetAtBoundary()
 const dt=auditStep||clamp(elapsed,.0001,.1)
 const probe=__TEST__&&running&&window.review?.collect,marks=probe?[performance.now()]:null
 if(running){
  const freeze=Math.min(c.stun,dt),gameDelta=dt-freeze*.86
  c.stun-=freeze
  const n=Math.ceil(gameDelta*60)
  for(let i=0;i<n;i++)c.step(gameDelta/n)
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
 s.sheets?.refresh(dt)
 if(pending)await pending
 // Register the next frame before GL submission can fill the driver queue.
 requestAnimationFrame(frame)
 if(probe)marks.push(performance.now())
 s.imageIndex=((s.imageIndex||0)+1)>>>0
 s.illumination.draw(c)
 if(probe){marks.push(performance.now());probe(elapsed,c,s,marks)}
 if(__TEST__&&running)window.review?.inspectFrame?.()
 s.meter?.update(elapsed*1000,running&&info&&!clean,performance.now()-started)
 frames++;timer+=elapsed
 if(timer>=1){
  fps=Math.round(frames/timer);frames=timer=0

 }
}
// Warm the same font faces, alpha masks, glyphs and ring path used by the overlay.
// This happens under the loading screen, before combat input is accepted.
async function prepareOverlay(){
 const hud=$('hud'),outcome=$('result'),enemy=$('enemy'),note=$('notice')
 const damage=$('damage').appendChild(document.createElement('span'))
 const heading=outcome.querySelector('h2'),hint=outcome.querySelector('p')
 const frame=()=>new Promise(requestAnimationFrame)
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
function details(d){
 const percent=Math.floor(100*(.86*d.received/d.late+.06*d.applied/d.count+.08*d.layers))
 const failed=d.failed.length>0
 const text=failed?'部分高清资源未载入，重新打开可续载':d.ready?'高清细节已就绪':'高清细节　'+Math.min(99,percent)+'%'
 caption($('detailStatus'),d.ready||failed?text:'可直接入殿　·　'+text)
 caption($('detailPlay'),text)
 $('detailStatus').hidden=false
 $('detailPlay').hidden=false
 if(d.ready){
  document.documentElement.dataset.detail='complete'
  setTimeout(()=>{$('detailPlay').hidden=true},2100)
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
  const linked=backend?{finish(){},get stats(){return backend.stats}}:startPrograms(s.renderer)
  const formats=rawSupport(s.renderer)
  s.blockTextures=formats
  inDelivery=true
  const delivery=await load(token,progress,formats)
  inDelivery=false
  const {key}=delivery;s.delivery=delivery.stats
  if(backend&&!await backend.loaded)throw Error('WebGPU 初始化失败')
  loadPlates()
  const uiReady=prepareOverlay()
  s.illumination=lighting(s);s.lens=optics(s)
  ground=terrain(s)
  const [a,b,blade]=await actors(s.world,key)
  s.illumination.actor(a);s.illumination.actor(b)
  fx=new Effects(s,blade);fx.sound=audio
  await Promise.all([prepareSoles(key),audio.original.prepare(key).catch(err=>{console.error('声音资源加载失败',err);$('sound').textContent='战斗音效未加载'}),fx.init(key),ground.loading,architecture(s,progress)])
  await ambience(s,[a,b]);await summits(s)
  progress(.94,'准备第一帧')
  c=new Encounter([a,b],ground,fx,input)
  c.pose(.016);camera(.016);fx.render(c,.016)
  s.world.updateMatrixWorld(true)
  // Keep the sun's cached depth pass free of actors and transient effects.
  a.body.visible=b.body.visible=fx.root.visible=false
  if(s.lens)s.lens.draw()
  else s.renderer.render(s.scene,s.camera)
  a.body.visible=b.body.visible=fx.root.visible=true
  for(let o of s.staticGroups||[])o.castShadow=false
  s.levels=stream(s,key)
  s.levels.refresh(c,.001,false,true)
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
   progress(.938+.002*i,'预热光影和招式')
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
  while(tail<3&&performance.now()-start<660){
   await new Promise(requestAnimationFrame)
   const stats=s.levels.stats
   const lastCount=stats.received
   c.pose(.016);camera(.016);s.levels.refresh(c,.016,false,true)
   if(stats.pending===0)tail++
   else tail=0
   if(lastCount!==stats.received||!tail||tail===4)s.illumination.draw(c)
   ramp=Math.max(ramp,Math.min(1,(performance.now()-start)/660),Math.min(.975,stats.received/83))
   progress(.95+.045*ramp,'铺设高精度场景')
  }
  await uiReady
  linked.finish()
  if(__TEST__)s.preheat=linked.stats
  s.sheets?.settle()
  engineControls(backend);qualityLabel();audio.prepare(all.get('k'));all.clear()
  resetAtBoundary();timer=0;frames=0;progress(1,'准备就绪')
  if(__TEST__)window.review={T,c,s,fx,input,ground,begin:enter,frameRate:()=>fps,readyMs:performance.now()}
  s.meter=diagnostics(s,enter)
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

