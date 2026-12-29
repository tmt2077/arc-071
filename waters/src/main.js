import {openField} from './field.js';
import {asset,keyReady,sizes} from './bank.js';
import {navigation,clamp} from './flow.js';
import {riverAudio} from './river-audio.js';
import lakeMarkup from './lake-document.js';

const $=id=>document.getElementById(id),body=document.body,stage=$('stage');
const view=$('stream'),frame=$('lake'),guide=$('guide');
const walk=navigation(refresh),audio=riverAudio();
let page='falls',field,lake,fallJob,lakeJob,revision=0,first=true;
let ready=false,clean=false,muted=true,quality=2,time=7,raf=0,stamp=0,backlog=0;
let idleTimer,fadeTimer,audioAt=0,showError=false,drag=null,locked=false;
let pinch=null;
const coarse=matchMedia('(pointer:coarse)').matches;
const sceneFiles={falls:['geometry','shading','skylight','navigation'],lake:['photo','surroundings']};
const loads={falls:0,lake:0},amount={};
const setIcon=(id,sym)=>$(id).querySelector('use').setAttribute('href','#i-'+sym);
const label=(id,title,shortcut)=>{$(id).title=title+' ('+shortcut+')';$(id).setAttribute('aria-label',title)};
const loaded=()=>{body.classList.remove('waiting');ready=true;body.dataset.ready='1';showError=false;$('warn').hidden=true};
function progress(scene,p){
  loads[scene]=Math.max(loads[scene],p);
  if(scene!==page)return;
  const q=loads[scene];
  $('fill').style.transform='scaleX('+Math.max(.02,q)+')';
  $('status').textContent=(q>.98?'绘制首帧':q>.73?'准备光影':scene==='falls'?'载入峡谷':'载入湖面')+'　'+Math.floor(q*100)+'%';
}
function read(id){
  const scene=sceneFiles.lake.includes(id)?'lake':'falls';
  const names=sceneFiles[scene];
  return asset(id,n=>{
    amount[id]=n;
    progress(scene,.035+.69*names.reduce((sum,k)=>sum+(amount[k]||0),0)/sizes(names));
  });
}
function error(e){
  ready=false;showError=true;stop();silence();
  body.classList.remove('clean');body.classList.add('waiting');
  $('warn').hidden=false;$('warn').querySelector('p').textContent=e.message||String(e);
  $('load').querySelector('.splash').hidden=true;
}
$('retry').onclick=()=>location.reload();
function reveal(){
  if(clean)return;
  body.classList.remove('idle');clearTimeout(idleTimer);
  if(ready&&!guide.open)idleTimer=setTimeout(()=>body.classList.add('idle'),4200);
}
function hide(value){
  clean=!!value;body.classList.toggle('clean',clean);
  $('unhide').hidden=true;clearTimeout(fadeTimer);
  lake?.hideUI(true,!clean);
  if(!clean)reveal();
}
function allowTouch(e){
  if(!clean||e.pointerType==='mouse')return;
  $('unhide').hidden=false;clearTimeout(fadeTimer);
  fadeTimer=setTimeout(()=>$('unhide').hidden=true,2400);
}
function refresh(){
  const other=page==='lake',roam=other?lake?.touring:walk.touring;
  setIcon('tour',roam?'pause':'play');
  $('tour').querySelector('span').textContent=roam?'停止漫游':other?'湖上漫游':'沿溪漫游';
  $('tour').setAttribute('aria-pressed',String(!!roam));
  $('audio').setAttribute('aria-pressed',String(!muted));
  setIcon('audio',muted?'mute':'sound');label('audio',muted?'开启环境声':'关闭环境声','M');
  for(const b of document.querySelectorAll('[data-q]'))b.setAttribute('aria-pressed',String(+b.dataset.q===quality));
}
function resize(){
  if(!field||page!=='falls')return;
  const w=Math.max(4,view.clientWidth),h=Math.max(4,view.clientHeight);
  const px=[0,990000,coarse?1790000:3150000,coarse?3020000:7400000][quality];
  const ratio=Math.min(devicePixelRatio*[0,.84,1.16,1.62][quality],Math.sqrt(px/(w*h)),5000/Math.max(w,h));
  field.params.detail=[0,.65,1,1.46][quality];
  field.params.mirrorScale=[0,.56,.83,1][quality];
  field.resize(Math.round(w*ratio),Math.round(h*ratio));
}
function render(cam){
  const ratio=view.width/view.height;
  const vfov=cam[5]+clamp((1.5-ratio)*12.,0.,16.);
  field.draw(cam.slice(0,3),cam[3],cam[4],time,vfov);
}
function silence(){audio.update(false,walk.camera);lake?.pause(true)}
function begin(){
  stamp=0;
  if(page==='falls'&&ready&&!raf&&!document.hidden)raf=requestAnimationFrame(loop);
}
function loop(now){
  raf=0;
  if(!ready||page!=='falls'||document.hidden)return;
  raf=requestAnimationFrame(loop);
  if(backlog>=2)return;
  const dt=stamp?Math.min(.072,(now-stamp)/1000):0;
  stamp=now;
  if(!guide.open)time+=dt;
  const cam=walk.step(guide.open?0:dt);
  if(now-audioAt>126){audio.update(!muted&&!guide.open,cam);audioAt=now}
  try{
    render(cam);
    if(field.errors.length)throw Error('显卡绘制中断，请重试。');
    backlog++;
    field.device.queue.onSubmittedWorkDone().then(()=>backlog--,()=>backlog--);
  }catch(e){error(e)}
}
function stop(){
  drag=null;pinch=null;walk.stop();
  $('pad').firstElementChild.style.transform='';
  if(document.pointerLockElement)document.exitPointerLock();
}
async function startField(){
  if(field)return;
  if(!fallJob)fallJob=(async()=>{
    asset('cover').then(data=>{
      if(!ready&&page==='falls'){
        const url=URL.createObjectURL(new Blob([data],{type:'image/jpeg'}));
        $('mist').style.backgroundImage='linear-gradient(90deg,#091f1b54,#0c231680),url("'+url+'")';
      }
    }).catch(()=>{});
    const [world,map]=await Promise.all([
      openField(view,read,p=>progress('falls',p<.39?p*.3:.73+(p-.39)*.43)),
      read('navigation').then(data=>new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
    ]);
    walk.mask=new Uint8Array(map);field=world;
    world.device.lost.then(reason=>{if(reason.reason!=='destroyed'&&page==='falls')error(Error('显卡连接已中断，请重新载入。'))});
  })();
  await fallJob;
}
async function startLake(){
  if(lake)return;
  if(!lakeJob)lakeJob=new Promise((resolve,reject)=>{
    window.readWaterAsset=name=>sceneFiles.lake.includes(name)?read(name):Promise.reject(Error('未知湖景资源'));
    const fail=setTimeout(()=>reject(Error('湖景载入超时，请重试。')),115000);
    frame.onload=async()=>{
      try{
        const w=frame.contentWindow,api=w.mistLake;
        if(!api)throw Error('湖景组件未能载入。');
        w.addEventListener('keydown',shortcut,true);
        w.addEventListener('keyup',keyup,true);
        w.addEventListener('pointermove',reveal,{passive:true});
        w.addEventListener('pointerdown',e=>{reveal();allowTouch(e);setTimeout(refresh,0)},{passive:true});
        w.addEventListener('wheel',()=>setTimeout(refresh,0),{passive:true});
        await api.ready;lake=api;
        api.hideUI(true,!clean);api.mute(muted);api.pause(page!=='lake'||document.hidden);
        clearTimeout(fail);resolve();
      }catch(e){clearTimeout(fail);reject(e)}
    };
    frame.srcdoc=lakeMarkup;
  });
  await lakeJob;
}
function focus(){
  if(page==='lake')frame.contentWindow.focus();else view.focus({preventScroll:true});
}
async function switchTo(dest){
  if(!first&&dest===page&&!showError){reveal();focus();return}
  if(!keyReady())return error(Error('请使用带有访问码的完整审阅链接打开本页。'));
  first=false;const version=++revision;
  if(guide.open)guide.close();
  ready=false;stop();silence();page=dest;body.dataset.ready='0';
  const other=page==='lake',isNew=other?!lake:!field;
  if(!other&&!muted)audio.enable();
  body.dataset.scene=page;body.classList.remove('idle');
  $('warn').hidden=true;
  $('load').querySelector('.splash').hidden=false;
  $('toFalls').setAttribute('aria-pressed',String(!other));
  $('toLake').setAttribute('aria-pressed',String(other));
  if(isNew){
    body.classList.add('waiting');
    $('place').textContent=other?'雾栖湖':'青涧';
    $('roman').textContent=other?'MIST LAKE':'VERDANT FALLS';
    if(other)$('mist').style.backgroundImage='';
    progress(page,.02);
  }
  view.hidden=other;frame.hidden=!other;
  refresh();
  try{
    if(other)await startLake();else await startField();
    if(revision!==version)return;
    if(other){
      lake.hideUI(true,!clean);lake.mute(muted);lake.pause(document.hidden);
      frame.contentWindow.dispatchEvent(new Event('resize'));
    }else{
      resize();
      for(let j=0;j<(isNew?4:1);j++)render(walk.camera);
      await field.device.queue.onSubmittedWorkDone();
      if(field.errors.length)throw Error('WebGPU 绘制失败，请关闭占用显存的其他标签页后重试。');
    }
    if(revision!==version)return;
    progress(page,1);loaded();focus();refresh();reveal();begin();
  }catch(e){if(revision===version)error(e)}
}
function reset(){
  stop();if(page==='falls')walk.reset();else lake?.reset();
  refresh();focus();reveal();
}
function play(){
  stop();if(page==='falls')walk.play(!walk.touring);else lake?.tour(!lake.touring);
  refresh();focus();reveal();
}
function sound(){
  muted=!muted;
  if(!muted&&page==='falls')audio.enable();
  audio.update(!muted&&page==='falls',walk.camera);
  if(page==='lake')lake?.mute(muted);
  refresh();focus();reveal();
}
async function fullscreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen();else await stage.requestFullscreen({navigationUI:'hide'});
  }catch{document.documentElement.classList.toggle('expanded')}
  reveal();
}
function help(){
  if(guide.open){guide.close();return}
  stop();if(page==='lake')lake?.pause(true);
  $('intro').textContent=page==='falls'?(coarse?'用左侧摇杆移动，右侧滑动环顾。点上下箭头升高或潜入水中。':'沿溪飞到瀑布前，潜入水下，再抬头看看树冠的倒影。'):'轻点水面泛起波纹，按住蓄力。等圆圈快满时松开，让石子跳得更远。';
  $('look').textContent=page==='lake'?'按住拖动':'按住拖动，双击锁定鼠标';
  $('extra').textContent=page==='lake'?'打水漂':'拉近 / 拉远';
  $('how').textContent=page==='lake'?'长按水面或 Enter':'鼠标滚轮';
  $('liftTitle').textContent=page==='falls'?'上升 / 下潜':'升高 / 降低';
  if(coarse){
    $('look').textContent='单指拖动';
    $('moveTip').textContent=page==='falls'?'左下摇杆':'双指缩放或平移';
    $('liftTip').textContent=page==='falls'?'右下箭头':'双指上下平移';
    $('how').textContent=page==='falls'?'双指缩放':'长按水面后松开';
    $('tourTip').textContent='左下播放 / 顶部回转键';
    $('switchTip').textContent='左上场景名';
    $('audioTip').textContent='右上角按钮';
    $('hideTip').textContent='下方按钮 / 轻点画面恢复';
  }
  guide.showModal();body.classList.remove('idle');
}
guide.onclose=()=>{if(page==='lake')lake?.pause(document.hidden);focus();reveal()};
guide.onclick=e=>{if(e.target===guide)guide.close()};
guide.querySelector('.close').onclick=()=>guide.close();
$('toFalls').onclick=()=>switchTo('falls');$('toLake').onclick=()=>switchTo('lake');
$('tour').onclick=play;$('audio').onclick=sound;$('home').onclick=reset;$('help').onclick=help;
$('full').onclick=fullscreen;$('full').hidden=!document.fullscreenEnabled;
$('clean').onclick=()=>{guide.close();hide(true)};
$('unhide').onclick=()=>hide(false);
document.addEventListener('fullscreenchange',()=>{const on=!!document.fullscreenElement;setIcon('full',on?'exit':'full');label('full',on?'退出全屏':'全屏','F');resize()});
for(const el of document.querySelectorAll('[data-q]'))el.onclick=()=>{quality=+el.dataset.q;resize();refresh()};
const moves=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ControlLeft','ControlRight']);
function shortcut(e){
  if(e.altKey||e.metaKey||e.ctrlKey&&!moves.has(e.code))return;
  if(e.target?.tagName==='BUTTON'&&['Space','Enter'].includes(e.code))return;
  if(guide.open){
    if(e.code==='Slash'||e.code==='Escape'){guide.close();e.preventDefault()}return;
  }
  const code=e.code;
  if(!ready&&!['Digit1','Digit2','KeyF'].includes(code)&&!(code==='KeyR'&&(page==='lake'?lake:field)))return;
  const fn={Digit1:()=>switchTo('falls'),Digit2:()=>switchTo('lake'),KeyF:fullscreen,KeyM:sound,KeyR:reset,KeyP:play,KeyH:()=>hide(!clean),Slash:help}[code];
  if(fn){
    e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)fn();return;
  }
  if(code==='Escape'){
    if(clean)hide(false);
    if(walk.touring&&page==='falls'||lake?.touring&&page==='lake')play();
    stop();reveal();e.preventDefault();e.stopImmediatePropagation();return;
  }
  if(page==='lake'){
    if(e.view===window&&lake?.key(code,true,e.repeat))e.preventDefault();
    if(moves.has(code)||code==='Enter')setTimeout(refresh,0);
    return;
  }
  if(moves.has(code)){walk.key(code);e.preventDefault()}
}
function keyup(e){
  walk.key(e.code,false);
  if(page==='lake'&&e.view===window)lake?.key(e.code,false);
}
window.addEventListener('keydown',shortcut);window.addEventListener('keyup',keyup);
window.addEventListener('blur',stop);
window.addEventListener('resize',resize);
window.addEventListener('pointermove',()=>{if(!locked)reveal()},{passive:true});
window.addEventListener('pointerdown',e=>{reveal();allowTouch(e)},{passive:true});
window.addEventListener('hashchange',()=>location.reload());
window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==frame.contentWindow)return;
  if(e.data?.type==='mistlake-error'&&page==='lake')error(Error(e.data.message));
});
document.addEventListener('visibilitychange',()=>{
  stop();
  if(document.hidden){silence();return}
  if(page==='lake')lake?.pause(guide.open);else begin();
});
view.oncontextmenu=e=>e.preventDefault();
view.onpointerdown=e=>{
  if(!ready||locked)return;
  if(drag){
    if(!pinch&&e.pointerType==='touch'){
      pinch={id:e.pointerId,x:e.clientX,y:e.clientY,d:Math.hypot(e.clientX-drag.x,e.clientY-drag.y)};
      view.setPointerCapture(e.pointerId);
    }
    return;
  }
  drag={id:e.pointerId,x:e.clientX,y:e.clientY};view.setPointerCapture(e.pointerId);
};
view.onpointermove=e=>{
  if(locked||!drag)return;
  if(pinch){
    const p=e.pointerId===drag.id?drag:pinch;
    p.x=e.clientX;p.y=e.clientY;
    const d=Math.hypot(pinch.x-drag.x,pinch.y-drag.y);
    walk.zoom((pinch.d-d)*.104);pinch.d=d;return;
  }
  if(e.pointerId!==drag.id)return;
  const scale=clamp(1.32/view.clientHeight,.0016,.004)*(e.pointerType==='touch'?1.42:1);
  walk.rotate((e.clientX-drag.x)*scale,(e.clientY-drag.y)*scale);
  drag.x=e.clientX;drag.y=e.clientY;
};
view.onlostpointercapture=view.onpointerup=view.onpointercancel=e=>{
  if(e.pointerId===drag?.id){drag=pinch;pinch=null}
  if(e.pointerId===pinch?.id)pinch=null;
};
view.ondblclick=async()=>{if(ready&&!coarse)try{await view.requestPointerLock()}catch{}};
document.addEventListener('pointerlockchange',()=>{locked=document.pointerLockElement===view;drag=null;if(!locked)reveal()});
document.addEventListener('mousemove',e=>{if(locked)walk.rotate(e.movementX*.0021,e.movementY*.0021)});
view.onwheel=e=>{e.preventDefault();walk.zoom(clamp(e.deltaY*.035,-7,7))};
const pad=$('pad');
pad.onpointerdown=e=>{walk.user();pad.setPointerCapture(e.pointerId);pad.onpointermove(e)};
pad.onpointermove=e=>{
  if(!pad.hasPointerCapture(e.pointerId))return;
  const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width*.5,y=e.clientY-r.top-r.height*.5,n=Math.max(r.width*.32,Math.hypot(x,y));
  walk.stick[0]=x/n;walk.stick[1]=y/n;pad.firstElementChild.style.transform='translate('+x/n*32+'px,'+y/n*32+'px)';
};
pad.onlostpointercapture=()=>{walk.stick.fill(0);pad.firstElementChild.style.transform=''};
for(const [button,code] of [['rise','Space'],['sink','ShiftLeft']]){
  $(button).onpointerdown=e=>{$(button).setPointerCapture(e.pointerId);walk.key(code)};
  $(button).onlostpointercapture=()=>walk.key(code,false);
}
if(['localhost','127.0.0.1'].includes(location.hostname)){
  window.inspectWaters=()=>({ready,page,cam:[...walk.camera],errors:field?.errors.slice(0,3),scene:field?.stats,device:field?.adapter.info.architecture,touring:walk.touring,clean});
}
switchTo('falls');
