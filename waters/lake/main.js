import {loadPhoto,loadSurroundings} from './media.js';
import {renderer} from './renderer.js';
import {clamp,W,H,EYE,TILT,F,ray,ROOT} from './scene.js';

const $=id=>document.getElementById(id);
const canvas=$('view'),hud=$('hud'),guide=$('guide');
const params=new URLSearchParams('ui=0&stone=1&muted=1');
const keys=new Set(),pointers=new Map(),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const origin={x:0,y:EYE,z:0,yaw:0,pitch:TILT};
const state={...origin,halfW:W/2,halfH:H/2,time:0,activity:0,hits:new Float32Array(40),pebble:[0,0,0,0],recent:0};
const target={...origin};
let muted=params.get('muted')!=='0',hidden=params.get('ui')==='0',paused=false;
const stoneButton=params.get('stone')==='1';
let started=false,invalid=true,gpu,frame=0,last=0,pending,track,ring=0,shot=null,tourTime=-1;
let hideTimer=0,scoreTimer=0,muteUntil=0;
function notify(type,details={}){
  if(window!==parent)parent.postMessage({type,...details},parent.location.origin);
}
const sound=(()=>{
  let ctx,bus,water;
  function noiseBuffer(seconds){
    const buffer=ctx.createBuffer(1,Math.floor(ctx.sampleRate*seconds),ctx.sampleRate);
    const d=buffer.getChannelData(0);
    for(let k=0;k<d.length;k++)d[k]=Math.random()*2-1;
    return buffer;
  }
  function enable(){
    if(!ctx&&window.AudioContext){
      ctx=new AudioContext();
      bus=ctx.createGain();bus.connect(ctx.destination);bus.gain.value=0;
      water=noiseBuffer(5);
      const stream=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),level=ctx.createGain();
      stream.buffer=water;stream.loop=true;filter.type='bandpass';filter.frequency.value=520;filter.Q.value=.48;
      level.gain.value=.023;stream.connect(filter).connect(level).connect(bus);stream.start();
    }
    if(ctx&&ctx.state==='suspended')ctx.resume().catch(()=>{});
  }
  function update(){
    if(bus)bus.gain.setTargetAtTime(muted||paused||document.hidden?0:.8,ctx.currentTime,.075);
  }
  function plop(strength){
    if(!ctx||muted||paused)return;
    const now=ctx.currentTime;
    const spray=ctx.createBufferSource(),level=ctx.createGain(),filter=ctx.createBiquadFilter();
    spray.buffer=water;filter.type='bandpass';filter.Q.value=.84;
    filter.frequency.setValueAtTime(3240,now);filter.frequency.exponentialRampToValueAtTime(420,now+.26);
    level.gain.setValueAtTime(.001,now);level.gain.linearRampToValueAtTime(.26*strength,now+.009);
    level.gain.exponentialRampToValueAtTime(.0001,now+.31);
    spray.connect(filter).connect(level).connect(bus);spray.start(now,Math.random()*3);spray.stop(now+.4);
    for(let i=0;i<4;i++){
      const t=now+.018+i*.027+Math.random()*.025;
      const bubble=ctx.createOscillator(),env=ctx.createGain(),hz=(128+i*100+Math.random()*40)/Math.max(.6,strength);
      bubble.frequency.setValueAtTime(hz,t);bubble.frequency.exponentialRampToValueAtTime(hz*2.9,t+.065);
      env.gain.setValueAtTime(.001,t);env.gain.linearRampToValueAtTime(.046*strength/(1+.52*i),t+.004);
      env.gain.exponentialRampToValueAtTime(.0001,t+.09);
      bubble.connect(env).connect(bus);bubble.start(t);bubble.stop(t+.1);
    }
  }
  return {enable,update,plop};
})();
function mute(value=true){
  muted=!!value;
  if(!muted)sound.enable();
  sound.update();
  $('mute').setAttribute('aria-pressed',String(!muted));
  $('mute').setAttribute('aria-label',muted?'开启湖水声':'关闭湖水声');
}
function pause(value=true){
  paused=!!value;
  stopInteraction();
  sound.update();
  if(!paused){invalid=true;request()}
}
function hideUI(value=true,keepStone=false,pin=true){
  hidden=!!value;
  const minimal=hidden&&keepStone&&stoneButton;
  hud.hidden=hidden&&!minimal;
  $('stone').hidden=!stoneButton;
  hud.classList.toggle('minimal',minimal);
  hud.classList.toggle('pinned',!hidden&&pin);
  if(hidden){guide.close();hud.classList.remove('visible')}
  else if(pin)reveal();
}
function reveal(){
  if(hidden||performance.now()<muteUntil)return;
  hud.classList.add('visible');
  clearTimeout(hideTimer);
  hideTimer=setTimeout(()=>hud.classList.remove('visible'),3100);
}
function stopInteraction(){
  keys.clear();pointers.clear();pending=null;track=null;
  $('charge').hidden=true;
}
function setTour(value){
  tourTime=value?0:-1;
  $('tour').setAttribute('aria-pressed',String(value));
  $('tour').setAttribute('aria-label',value?'结束漫游':'自动漫游');
  if(value){Object.assign(state,origin);Object.assign(target,origin);started=true;request()}
}
function reset(){
  setTour(false);stopInteraction();
  started=false;shot=null;
  Object.assign(state,origin,{time:0,activity:0,recent:0});
  state.hits.fill(0);state.pebble.fill(0);
  Object.assign(target,origin);
  $('score').classList.remove('show');
  hud.classList.remove('visible');guide.close();muteUntil=performance.now()+1200;
  invalid=true;request();
}
function report(e){
  console.error(e);
  $('status').hidden=false;$('status').classList.add('failed');
  $('status').querySelector('p').textContent=e.message||'WebGPU 启动失败';
  notify('mistlake-error',{message:String(e.message||e)});
}
const api={hideUI,mute,reset,pause,tour:setTour,key,skip,
  get muted(){return muted},get hidden(){return hidden},get touring(){return tourTime>=0},
  get camera(){return {...state,pebble:[...state.pebble],hits:[...state.hits]}},get info(){return gpu?.info}};
window.mistLake=api;
function layout(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!(w>0&&h>0&&gpu))return;
  const ratio=w/h;
  const dpr=Math.min(devicePixelRatio,Math.sqrt(4200000/(w*h)),2.5);
  state.halfW=Math.max(W/2,H/2*ratio);state.halfH=state.halfW/ratio;
  gpu.resize(Math.round(w*dpr),Math.round(h*dpr));
  invalid=true;request();
}
function begin(){
  if(tourTime>=0)setTour(false);
  started=true;request();
}
function request(){
  if(!gpu||frame||paused||document.hidden)return;
  frame=requestAnimationFrame(tick);
}
function splash(x,z,power){
  const index=4*(ring++%10);
  state.hits.set([x,z,state.time,power],index);state.recent=5.6;
  sound.plop(power);
}
function hitPoint(x,y){
  const [rx,ry,rz]=ray(W*.5+(x/canvas.clientWidth-.5)*state.halfW*2,H*.5+(y/canvas.clientHeight-.5)*state.halfH*2,state.pitch,state.yaw);
  if(ry>=-.038)return;
  const scale=-state.y/ry;
  if(rz*scale>43||rz*scale<.4)return;
  return [state.x+rx*scale,state.z+rz*scale];
}
function skip(power=.92,x=.377,y=.727){
  if(paused||!gpu)return;
  const t=.22+1.76*Math.asin(Math.pow(clamp(power,0,1),1.25))/Math.PI;
  throwStone(x*canvas.clientWidth,y*canvas.clientHeight,t+.001);
}
function throwStone(x,y,press){
  const point=hitPoint(x,y);
  if(!point)return;
  begin();
  if(press<.22){
    splash(point[0],point[1],1.04);
    return;
  }
  const power=charge(press);
  const ox=state.x+.18*Math.cos(state.yaw),oz=state.z+.6*Math.cos(state.yaw);
  const dx=point[0]-ox,dz=point[1]-oz,r=Math.hypot(dx,dz);
  const time=clamp(.18+r*.043,.32,.83);
  shot={x:ox,z:oz,y:Math.min(1.,state.y*.42),vx:dx/time,vz:dz/time,elapsed:0,time,power,
    targetBounces:1+Math.round(5*power),count:0};
  shot.vy=(4.905*time*time-shot.y)/time;
}
function stoneStep(dt){
  if(!shot)return;
  const q=shot;
  q.elapsed+=dt;
  if(q.elapsed>=q.time){
    q.x+=q.vx*q.time;q.z+=q.vz*q.time;q.y=0;
    splash(q.x,q.z,(.82+q.power*.52)*Math.pow(.84,q.count));q.count++;
    $('score').textContent='水漂 × '+q.count;
    $('score').classList.add('show');clearTimeout(scoreTimer);
    scoreTimer=setTimeout(()=>$('score').classList.remove('show'),1250);
    const loss=clamp(3.85/(Math.hypot(q.vx,q.vz)+.001),.16,.83);
    q.vx*=loss;q.vz*=loss;
    q.elapsed-=q.time;
    q.vy=(.85+.82*q.power)*Math.pow(.88,q.count-1);
    q.time=2*q.vy/9.81;
    if(q.count>=q.targetBounces||q.z+q.vz*q.time>39){
      shot=null;state.pebble[3]=0;return;
    }
  }
  const t=q.elapsed;
  state.pebble=[q.x+q.vx*t,q.y+q.vy*t-4.905*t*t,q.z+q.vz*t,.034];
}
function charge(seconds){return Math.pow(Math.max(0,Math.cos((Math.max(0,seconds-.22)-.88)*Math.PI/1.76)),.8)}
function updateCamera(dt){
  if(tourTime>=0){
    tourTime+=dt;
    if(tourTime>=30){reset();return}
    const phase=tourTime/30*Math.PI*2;
    const t=(1-Math.cos(phase))*.5;
    target.x=1.19*Math.sin(phase)*Math.sin(phase*.5)**2;
    target.z=5.12*t;
    target.y=EYE-.75*t+.38*Math.sin(phase)*t;
    target.yaw=Math.atan2(-target.x,ROOT-target.z);
    target.pitch=TILT+t*(Math.atan2(target.y-.7,ROOT-target.z)-TILT);
  }else{
    const test=(a,b)=>Number(keys.has(a)||keys.has(b));
    const fwd=test('KeyW','ArrowUp')-test('KeyS','ArrowDown');
    const right=test('KeyD','ArrowRight')-test('KeyA','ArrowLeft');
    const up=test('Space','KeyE')-test('ShiftLeft','ShiftRight')-Number(keys.has('KeyQ'));
    const speed=dt*1.63/Math.max(1,Math.hypot(fwd,right,up));
    target.x+=speed*(right*Math.cos(target.yaw)+fwd*Math.sin(target.yaw));
    target.z+=speed*(fwd*Math.cos(target.yaw)-right*Math.sin(target.yaw));
    target.y+=speed*up*.71;
  }
  target.x=clamp(target.x,-1.86,1.86);
  target.z=clamp(target.z,-.55,6.24);
  target.y=clamp(target.y,1.09,2.85);
  target.pitch=clamp(target.pitch,.018,.505);
  target.yaw=clamp(target.yaw,-.51,.51);
  const fac=1-Math.exp(-dt*(reduced?35:11));
  for(const name of Object.keys(origin))state[name]+=(target[name]-state[name])*fac;
}
function tick(now){
  frame=0;
  if(paused||document.hidden||!gpu)return;
  const dt=Math.min(.064,Math.max(.001,(now-last)*.001));last=now;
  if(pending&&!pending.dragged&&!track&&hitPoint(pending.x,pending.y)){
    const elapsed=(performance.now()-pending.t)*.001;
    if(elapsed>.22){
      const meter=$('meter'),circle=$('charge');
      circle.hidden=false;circle.style.left=pending.x+'px';circle.style.top=pending.y+'px';
      meter.style.strokeDasharray=(100*charge(elapsed))+' 100';
    }
  }
  if(started){
    state.time+=dt;
    state.recent=Math.max(0,state.recent-dt);
    state.activity+=(1-state.activity)*(1-Math.exp(-dt*1.85));
    updateCamera(dt);stoneStep(dt);
  }
  if(started||invalid){gpu.draw(state);invalid=false}
  if(started||pending||invalid)request();
}
function pair(){
  const [a,b]=pointers.values();
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0||paused)return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===1){pending={id:e.pointerId,x:e.clientX,y:e.clientY,t:performance.now(),dragged:false};request()}
  if(pointers.size===2){track=pair();pending=null;$('charge').hidden=true}
  if(!muted)sound.enable();reveal();
});
canvas.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId)){if(e.pointerType==='mouse')reveal();return}
  const old=pointers.get(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(track&&pointers.size===2){
    const p=pair();
    target.z+=Math.log(p.d/track.d)*5.25;
    target.x-=(p.x-track.x)*5/canvas.clientWidth;
    target.y+=(p.y-track.y)*4/canvas.clientHeight;
    track=p;begin();
  }else if(pending&&pending.id===e.pointerId){
    if(!pending.dragged&&Math.hypot(e.clientX-pending.x,e.clientY-pending.y)<6)return;
    pending.dragged=true;$('charge').hidden=true;
    target.yaw-=(e.clientX-old.x)*2*state.halfW/(F*canvas.clientWidth);
    target.pitch-=(e.clientY-old.y)*2*state.halfH/(F*canvas.clientHeight);
    begin();
  }
});
function release(e){
  pointers.delete(e.pointerId);
  if(pending&&e.pointerId===pending.id){
    if(e.type==='pointerup'&&!pending.dragged)throwStone(pending.x,pending.y,(performance.now()-pending.t)*.001);
    pending=null;
  }
  if(pointers.size<2)track=null;
  $('charge').hidden=true;
}
canvas.addEventListener('pointerup',release);
canvas.addEventListener('pointercancel',release);
canvas.addEventListener('lostpointercapture',release);
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  target.z-=clamp(e.deltaY*(e.deltaMode?18:1)*.006,-1.42,1.42);begin();reveal();
},{passive:false});
function openGuide(){if(guide.open)guide.close();else{stopInteraction();guide.showModal()}}
// The parent can forward KeyboardEvent.code (including keyup) while the
// same-origin iframe is visible but the outer switcher has keyboard focus.
function key(code,down=true,repeat=false){
  if(typeof code!=='string')return false;
  if(/^[A-Za-z]$/.test(code))code='Key'+code.toUpperCase();
  code=({' ':'Space','?':'Slash','Shift':'ShiftLeft'})[code]||code;
  const move=['KeyW','KeyA','KeyS','KeyD','KeyE','KeyQ','Space','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(code);
  if(!down){keys.delete(code);return move}
  if(paused)return false;
  if(guide.open){
    if(code==='Escape'||code==='Slash'){guide.close();return true}
    return false;
  }
  if(move){keys.add(code);begin();return true}
  if(repeat)return false;
  switch(code){
    case 'KeyR':reset();break;
    case 'KeyM':mute(!muted);reveal();notify('mistlake-mute',{muted});break;
    case 'KeyP':setTour(tourTime<0);break;
    case 'KeyH':hideUI(!hidden);notify('mistlake-ui',{hidden});break;
    case 'Slash':openGuide();break;
    case 'Enter':case 'NumpadEnter':skip();break;
    case 'Escape':reset();break;
    default:return false;
  }
  return true;
}
window.addEventListener('keydown',e=>{
  if(e.metaKey||e.altKey||e.ctrlKey)return;
  if(e.target instanceof HTMLButtonElement&&(e.code==='Space'||e.code==='Enter'))return;
  if(key(e.code,true,e.repeat))e.preventDefault();
});
window.addEventListener('keyup',e=>key(e.code,false));
window.addEventListener('blur',stopInteraction);
window.addEventListener('resize',layout);
document.addEventListener('visibilitychange',()=>{stopInteraction();sound.update();layout()});
$('help').onclick=openGuide;
$('reset').onclick=reset;
$('tour').onclick=()=>setTour(tourTime<0);
$('mute').onclick=()=>{mute(!muted);notify('mistlake-mute',{muted})};
$('stone').onclick=()=>{skip();canvas.focus({preventScroll:true})};
guide.addEventListener('click',e=>{if(e.target===guide)guide.close()});
api.ready=(async()=>{
  const decode=async asset=>{
    const image=new Image();
    image.src=URL.createObjectURL(asset);
    try{await image.decode();return image}finally{URL.revokeObjectURL(image.src)}
  };
  const [image,surroundings]=await Promise.all([loadPhoto().then(decode),loadSurroundings().then(decode)]);
  gpu=await renderer(canvas,image,surroundings,report);
  layout();
  if(canvas.clientWidth&&canvas.clientHeight){
    gpu.draw(state);invalid=false;
    await gpu.settled();
  }
  $('status').hidden=true;hideUI(hidden,stoneButton,false);mute(muted);
  notify('mistlake-ready');
  return api.info;
})();
api.ready.catch(report);
