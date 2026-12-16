import * as T from 'three'
import {$,all,load,clamp,v,view,forward,mix,damp,smooth,angle,rad} from './loader.js'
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
let orbit=0,arm=1120,focus=v(),eye=0,flareView=0,boomLimit=Infinity
const audio=new AudioBed()
const keys=new Set(),input={
 down:k=>keys.has(k),get sprint(){return keys.has('ShiftLeft')||keys.has('ShiftRight')},
 reset(){
  keys.clear();this.yaw=.0803;this.pitch=.20333;this.zoom=1;this.portrait=false;this.mouse=false
  this.hasMoved=false;orbit=0;arm=1120;eye=0;flareView=0;boomLimit=Infinity;focus.copy(v(-544,-693,422))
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
 if(!ready)return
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
function retry(){
 c.reset();c.shake=0;c.auto=0;c.lastSwing='';clean=false;fx.red=0;focus.copy(c.p.p).add(v(0,131,424))
}
$('begin').onclick=()=>enter();$('study').onclick=()=>enter(true)
$('fullscreen').onclick=fullscreen;$('resume').onclick=()=>pause(false);$('restart').onclick=()=>{retry();pause(false)}
$('quality').onclick=()=>{s.tune((s.quality+1)%3);qualityLabel()}
function qualityLabel(){$('quality').textContent='画质 · '+['流畅','标准','精细'][s.quality]}
$('sound').onclick=()=>{audio.mute=!audio.mute;audio.pause(paused);$('sound').textContent='声音 · '+(audio.mute?'关':'开')}
$('reload').onclick=()=>location.reload()
const actions={Digit1:'Eye',Digit2:'Fly',Digit3:'Storm',Digit4:'Ray',Numpad1:'Eye',Numpad2:'Fly',Numpad3:'Storm',Numpad4:'Ray',KeyJ:'Light',KeyK:'Heavy',Space:'Dodge',KeyQ:'Block',KeyF:'Heal'}
addEventListener('keydown',e=>{
 if(!ready||e.metaKey||e.altKey)return
 let k=e.code
 if(!running){if(k==='Enter'&&e.target===document.body)enter();return}
 if(e.ctrlKey&&k!=='ControlLeft'&&!['KeyW','KeyS','KeyA','KeyD'].includes(k))return
 if(['Backspace','Tab','Space','Home','F1'].includes(k))e.preventDefault()
 if(e.repeat)return
 if(k==='KeyG'){fullscreen();return}
 if(k==='KeyM'){$('sound').click();if(!paused)c.note(audio.mute?'声音已关':'声音已开');return}
 if(k==='KeyH'||k==='F1'||k==='KeyP'||k==='Escape'){pause(!paused,k==='KeyH'||k==='F1'?'招式与操作':'暂停');return}
 if(paused)return
 keys.add(k)
 if(k==='KeyR'||k==='Enter'&&c.outcome==='lost'){retry();return}
 if(k==='KeyU')clean=!clean
 if(k==='KeyI')info=!info
 if(k==='KeyE'&&c.outcome==='won'){
  if(c.p.p.x>=6500&&Math.abs(c.p.p.y)<670){
   c.p.hp=c.p.lag=c.p.max;c.stam=c.mana=100;c.hpTonic=2;c.cd.fill(0);c.rested=true
   c.note('气血、气力和法力已恢复',2.1)
  }else c.note('沿中阶登殿，在殿门前按 E 调息')
 }
 if(k==='KeyV'&&c.p.hp){
  input.portrait=!input.portrait;c.intro=false;c.lock=false;c.auto=0;input.mouse=false;input.zoom=1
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
canvas.onwheel=e=>{if(running&&!paused)input.zoom=clamp(input.zoom*Math.exp(clamp(e.deltaY,-200,200)*.001),input.portrait?.272:.63,1.55)}
addEventListener('blur',()=>{if(running&&!paused)pause(true)})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running&&!paused)pause(true)})
document.addEventListener('pointerlockchange',()=>{if(!cursor()&&running&&!paused)pause(true)})
function camera(dt){
 const {p,e,gap,aim}=c
 const move=p.vel.length()>12
 if(move){input.hasMoved=true;input.portrait=false;c.intro=false}
 const close=input.portrait
 if(!close&&input.zoom<.63)input.zoom=1
 eye=mix(eye,close?1:0,damp(6,dt))
 const airborne=clamp((p.rig.pin('pelvis').z-p.p.z-195)/540)
 let d=c.intro?1120:930+airborne*350+(input.sprint&&move?108:0)
 if(aim){
  let cast=p.action?.name
  const ray=cast==='Eye'||cast==='Ray',rain=cast==='Storm'
  const offset=ray?40:rain?24:cast==='Fly'?25:17
  const target=Math.atan2(e.p.y-p.p.y,e.p.x-p.p.x)-offset*rad
  input.yaw=angle(input.yaw+clamp(angle(target-input.yaw),-dt*3.7,dt*3.7))
  input.pitch=mix(input.pitch,(ray?-.125:-.205)-airborne*.148,damp(5,dt))
  d+=clamp(265-.18*gap,55,240)+(rain?158:ray?-109:0)+Math.max(0,gap-1280)*.25
  if(gap>3500)c.lock=false
 }else if(!input.mouse&&!c.intro)input.pitch=mix(input.pitch,close?-.05:-.104,damp(5.1,dt))
 if(!input.mouse||!close)orbit+=angle((close?p.yaw+169*rad-input.yaw:0)-orbit)*damp(7,dt)
 if(!close&&Math.abs(orbit)<.001)orbit=0
 let yaw=input.yaw+orbit+Math.sin(c.time*75)*c.shake*.005,pitch=input.pitch+Math.sin(c.time*93)*c.shake*.0035
 arm=mix(arm,mix(d,415,eye)*input.zoom,damp(6,dt))
 let target=p.p.clone().add(v(0,0,(p.hp?move?195:221:113)+airborne*362+(p.action?.name==='Storm'?85:0)+Math.max(0,Math.sin(pitch))*arm*.89))
 target.addScaledVector(forward(yaw+Math.PI/2),aim?116:c.intro?131:103)
 if(aim)target.addScaledVector(e.p.clone().sub(p.p).normalize(),Math.min(gap*.129,225))
 if(eye>0)target.lerp(p.rig.pin('head').add(v(0,0,-10+17*smooth(.63-input.zoom,.0,.33))),eye)
 focus.lerp(target,damp(11,dt))
 const end=focus.clone().addScaledVector(forward(yaw),-arm*Math.cos(pitch));end.z-=arm*Math.sin(pitch)
 if(s.levels){
  const desired=focus.distanceTo(end)
  let visible=s.levels.collision(focus,end)
  if(visible<125)visible=desired
  boomLimit=Math.min(visible,boomLimit+(desired-boomLimit)*damp(4.3,dt))
  if(!Number.isFinite(boomLimit))boomLimit=visible
  if(boomLimit<desired)end.lerp(focus,1-boomLimit/desired)
 }
 end.z=Math.max(end.z,ground.floor(end.x,end.y)+36)
 const cam=s.camera
 cam.position.copy(view(end));cam.lookAt(view(focus))
 flareView=mix(flareView,p.action?.name==='Storm'?1:0,damp(3.2,dt))
 const fov=mix((c.intro?100.43:c.lock?88.45:input.sprint?91.42:88.8)+4.2*flareView,62.4,eye)
 cam.fov=2*Math.atan(Math.tan(rad*fov*.5)/Math.min(1.86,cam.aspect))/rad
 cam.updateProjectionMatrix();cam.updateMatrixWorld()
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
 bar(document.querySelector('.hp'),p.hp/p.max,p.lag/p.max)
 bar(document.querySelector('.mp'),c.mana/100)
 bar(document.querySelector('.sp'),c.stam/100)
 if(c.lock&&e.hp)point($('reticle'),e.rig.pin('aim'))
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
 res.hidden=!c.outcome||c.endTime<1.28||(win&&c.endTime>6)
 if(!res.hidden){
  caption(res.querySelector('h2'),win?'伏　诛':'身　陨')
  caption(res.querySelector('p'),win?'登殿按 E 调息　·　R 再战':'按 R 或回车重试')
 }
 const dmg=$('damage')
 while(dmg.children.length>fx.labels.length)dmg.lastElementChild.remove()
 fx.labels.forEach((q,i)=>{
  const el=dmg.children[i]||dmg.appendChild(document.createElement('span'))
  caption(el,String(q.count));el.style.opacity=clamp((.8-q.age)*4);el.style.color=q.foe?'#ffedb8':'#ff8664';point(el,q.p)
 })
}
async function frame(now){
 const elapsed=(now-last)/1000;last=now
 if(paused){requestAnimationFrame(frame);return}
 const dt=clamp(elapsed,.0001,.1)
 const probe=__TEST__&&running&&window.review?.collect,marks=probe?[performance.now()]:null
 if(running){
  const n=Math.ceil(dt*60)
  for(let i=0;i<n;i++)c.step(dt/n)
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
 if(pending)await pending
 if(probe)marks.push(performance.now())
 s.illumination.draw(c)
 if(probe){marks.push(performance.now());probe(elapsed,c,s,marks)}
 if(__TEST__&&running)window.review?.inspectFrame?.()
 frames++;timer+=elapsed
 if(timer>=1){
  fps=Math.round(frames/timer);frames=timer=0

 }
 requestAnimationFrame(frame)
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
 heading.textContent='伏　诛';hint.textContent='登殿按 E 调息　·　R 再战'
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
  heading.textContent='身　陨';hint.textContent='按 R 或回车重试'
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
function progress(f,s){
 $('status').textContent=s;$('ratio').textContent=Math.floor(100*f)+'%';$('progress').style.width=(100*f)+'%'
}
function fail(error){
 $('loading').hidden=true;$('choose').hidden=true;$('error').hidden=false;$('reload').hidden=false
 $('error').textContent=error.message||String(error)
 console.error(error)
}
async function boot(token){
 try{
  $('loading').hidden=false;$('access').hidden=true
  if(!canvas.getContext('webgl2',{antialias:true,powerPreference:'high-performance'}))throw Error('请在支持 WebGL 2 的桌面浏览器开启硬件加速。')
  s=stage(canvas)
  const key=await load(token,progress)
  loadPlates()
  const uiReady=prepareOverlay()
  s.illumination=lighting(s);s.lens=optics(s)
  ground=terrain(s)
  const [a,b,blade]=await actors(s.world)
  s.illumination.actor(a);s.illumination.actor(b)
  fx=new Effects(s,blade);fx.sound=audio
  await Promise.all([fx.init(),ground.loading,architecture(s,progress)])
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
  // Render each material family into the same offscreen HDR target used during gameplay.
  const cam=s.camera,pos=cam.position.clone(),rot=cam.quaternion.clone()
  fx.prime(c)
  const release=s.levels.prime()
  for(const [i,coords] of [[-1400,-750,355],[180,-1050,410],[3120,480,840],[0,3400,500],[-980,1230,402]].entries()){
   cam.position.copy(view(v(...coords)))
   cam.lookAt(view(i===2?v(6550,280,1010):c.p.rig.pin('pelvis')))
   cam.updateMatrixWorld()
   s.levels.refresh(c,.001,true)
   // Compile the portrait exposure pass before the first camera switch.
   if(i===3)s.eye=1
   s.illumination.draw(c)
   if(i===3)s.eye=0
   if(i===0)release()
   progress(.938+.002*i,'预热光影和招式')
   await new Promise(requestAnimationFrame)
  }
  cam.position.copy(pos);cam.quaternion.copy(rot);cam.updateMatrixWorld()
  fx.reset();fx.render(c,.001)
  s.levels.clear()
  s.levels.refresh(c,.016)
  s.illumination.draw(c)
  // Finish the first view's uploads and shader variants before gameplay begins.
  const start=performance.now()
  let tail=0,ramp=0
  while(tail<5&&performance.now()-start<25000){
   await new Promise(requestAnimationFrame)
   const stats=s.levels.stats
   const lastCount=stats.received
   c.pose(.016);camera(.016);s.levels.refresh(c,.016,false,true)
   if(stats.pending===0)tail++
   else tail=0
   if(lastCount!==stats.received||!tail||tail===4)s.illumination.draw(c)
   ramp=Math.max(ramp,Math.min(1,(performance.now()-start)/25000),Math.min(.975,stats.received/83))
   progress(.95+.045*ramp,'铺设高精度场景')
  }
  await uiReady
  qualityLabel();all.clear()
  retry();timer=0;frames=0;progress(1,'准备就绪')
  if(__TEST__)window.review={c,s,fx,input,ground,begin:enter,frameRate:()=>fps,readyMs:performance.now()}
  ready=true;last=performance.now()
  $('loading').hidden=true;$('choose').hidden=false
  requestAnimationFrame(frame)
 }catch(error){fail(error)}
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

