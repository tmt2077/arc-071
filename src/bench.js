import {$,clamp} from './loader.js'

const MiB=1048576
function mean(list){return list.reduce((s,t)=>s+t,0)/list.length}
function quantile(sorted,p){return sorted[Math.min(sorted.length-1,Math.floor(p*sorted.length))]}
function fixed(x){return Number.isFinite(x)?x.toFixed(1):'—'}
function adapterLabel(r){
 if(r.native){
  const a=r.adapter
  return [a?.vendor?.toUpperCase(),a?.architecture,a?.description].filter(Boolean).join(' · ')||'未报告适配器'
 }
 const gl=r.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info')
 if(!e)return '未报告适配器'
 const q=gl.getParameter(e.UNMASKED_RENDERER_WEBGL)
 return String(q||'未报告适配器').replace(/^ANGLE \([^,]*, /,'').replace(/ \(0x[0-9A-F]+\)/ig,'').replace(/ (Direct3D|D3D|OpenGL|Vulkan).*$/i,'')
}
function browserLabel(){
 const ua=navigator.userAgent
 const tag=ua.match(/(Edg|Firefox)\/(\d+)/)||ua.match(/(Chrome)\/(\d+)/)||ua.match(/(Version)\/(\d+).*Safari/)
 return tag?(tag[1]==='Version'?'Safari':tag[1]==='Edg'?'Edge':tag[1])+' '+tag[2]:'浏览器'
}
function describe(list,gpu,work=[]){
 const sorted=list.slice().sort((a,b)=>a-b)
 const sec=sorted.length*mean(sorted)*.001
 return {seconds:sec,n:list.length,rate:list.length/sec,p95:quantile(sorted,.95),p99:quantile(sorted,.99),
  low:1000/mean(sorted.slice(-Math.max(1,Math.ceil(list.length*.01)))),worst:sorted.at(-1),
  work:work.length?mean(work):null,work95:work.length?quantile(work.slice().sort((a,b)=>a-b),.95):null,
  long:sorted.filter(x=>x>=50).length,gpu:gpu.length?mean(gpu):null}
}
const add=(id,t)=>{if($(id).textContent!==t)$(id).textContent=t}
export function diagnostics(s,play){
 const r=s.renderer,canvas=r.domElement,browser=browserLabel(),adapter=adapterLabel(r)
 const name=r.native?'WebGPU':'WebGL 2',start=performance.now(),info=$('frameStats')
 const box=$('benchmark'),progress=$('trialProgress'),bar=progress.querySelector('b')
 const footer=progress.querySelector('p'),graph=$('graph'),ctx=graph.getContext('2d')
 const state={open:false,result:[],update,startBench,close,adapter,name,report:''}
 let latest=0,live=[],prevTick=0,phase=0,rows=[],series=[],work=[],last=-1
 let period=0,quiet=0,firstSize,system='',readyAt=0,lastGPU=0
 const reading=()=>canvas.width+'×'+canvas.height
 const headline=()=>browser+' · '+name+' · '+adapter
 function status(){
  return s.delivery.ready?'高清就绪':s.delivery.finish?'部分细节未到齐':'补载 '+Math.min(99,Math.round(100*s.delivery.received/s.delivery.late))+'%'
 }
 function startBench(){
  if(state.open)return
  $('cover').hidden=true;box.hidden=false
  $('trialSummary').hidden=$('trialCopy').hidden=$('trialPlay').hidden=true
  $('trialCopy').textContent='复制结果';progress.hidden=false
  $('trialBack').textContent='返回'
  phase=0;state.result=[];state.open=true;state.report='';latest=0;period=0;quiet=0
  firstSize=reading()
  $('trialLabel').textContent='等待场景就绪'
  system=headline()+' · 像素比 '+Math.round(devicePixelRatio*100)+'%'
  $('trialSystem').textContent=system
  footer.textContent='在同一视角测量，期间请保持页面在前台。'
  bar.style.width='0'
  r.inspect=true
 }
 function close(){
  if(!state.open)return
  state.open=false;box.hidden=true;$('cover').hidden=false
  s.compare(false);r.inspect=false
 }
 function finish(){
  s.compare(false);phase=4;progress.hidden=true;r.inspect=false
  $('trialSummary').hidden=$('trialCopy').hidden=$('trialPlay').hidden=false
  $('trialRows').replaceChildren()
  const lines=['雪阙 · 071　'+system,$('benchScene').textContent+'固定视角 · 精细画质 · '+(r.native&&s.enhanced?'增强光照':'基础光照')+' · '+status(),
   '首次可操作 '+(start/1000).toFixed(1)+' 秒，首批资源命中缓存 '+Math.min(100,Math.round(100*s.delivery.fromDisk/s.delivery.first))+'%',
   '窗口 '+innerWidth+'×'+innerHeight+' CSS 像素，'+(s.cap?'分辨率上限 1080p':'自动分辨率')+'，'+(s.blockTextures?'BC 贴图':'兼容贴图'),
   '首批接收与解包 '+fixed((s.delivery.firstEnd-s.delivery.started)/1000)+' 秒，高清就绪 '+fixed(s.delivery.finish/1000)+' 秒']
  const set=state.result
  for(const a of set){
   const tr=document.createElement('tr')
   for(const value of [a.pixels,fixed(a.rate),fixed(a.p95)+' ms',a.gpu?fixed(a.gpu)+' ms':'—']){
    const td=document.createElement('td');td.textContent=value;tr.append(td)
   }
   $('trialRows').append(tr)
   lines.push(a.pixels+' · '+a.n+' 帧 / '+fixed(a.seconds)+' 秒，平均 '+fixed(a.rate)+' FPS，1% 低帧 '+fixed(a.low)+
    '，P95 '+fixed(a.p95)+' ms，P99 '+fixed(a.p99)+' ms，最长 '+fixed(a.worst)+' ms，≥50 ms '+a.long+
    ' 帧，GPU 均值 '+(a.gpu?fixed(a.gpu)+' ms':'未提供')+'，提交均值 '+fixed(a.work)+' ms，提交 P95 '+fixed(a.work95)+' ms，图形资源 '+a.allocated+' MiB')
  }
  const base=set.at(-1),native=set[0]
  const latency=base.long>3||base.p95>40
  const advice=/software|swiftshader|llvmpipe|microsoft basic/i.test(adapter)?
   '当前可能用了软件渲染，请检查硬件加速和显卡选择。':
   native.pixels!==base.pixels&&native.rate<53&&base.rate>native.rate*1.18?
    '窗口像素数对帧率影响明显。按 P 将分辨率上限设为 1080p 再试玩。':
    base.rate<53&&base.gpu&&base.gpu>17.5&&base.gpu>base.work*1.15?
    '1080p 下显卡耗时较长。可以按 P 切到基础光照，再按 I 观察帧时间。':
    base.rate<53&&base.work>18.8?
    '1080p 下帧提交时间较长。请对照另一台电脑的浏览器版本、后台负载和电源模式。':
    base.rate<53||latency?
    '固定视角仍有慢帧。可对照另一台电脑的显卡、GPU 耗时和浏览器版本。':
    '固定视角运行平稳。若战斗时仍有卡顿，按 I 查看当时的帧时间与补载进度。'
  $('trialLabel').textContent=$('benchScene').textContent+'对照结果'
  $('trialNotes').textContent=advice+' 帧时间越低越好，横线表示浏览器未提供数据。'
  $('trialExtra').textContent='1080p 提交均值 '+fixed(base.work)+' ms　·　1% 低帧 '+fixed(base.low)+'　·　≥50 ms '+base.long+' 帧'
  state.report=lines.join('\n')
 }
 function sample(ms,now,submit){
  if(phase===4)return
  if(document.hidden){period=0;quiet=0;rows=[];series=[];work=[];return}
  if(!s.delivery.finish){
   if(now-latest>190){
    latest=now
    bar.style.width=(clamp(s.delivery.received/s.delivery.late)*100).toFixed(1)+'%'
    footer.textContent=status()+'　完成后自动测量。结果只在本机显示。'
   }
   return
  }
  if(!phase){
   if(!s.delivery.ready){
    $('trialLabel').textContent='资源未齐'
    footer.textContent='请返回并重新加载页面，资源齐全后再做对照。'
    return
   }
   firstSize=reading();period=0;phase=firstSize==='1920×1080'?2:1
   latest=0;quiet=0;rows=[];series=[];work=[];readyAt=now;lastGPU=r.clock?.seq
  }
  if(quiet<1600){
   if((s.levels.stats.pending||s.sheets.stats.busy)&&now-readyAt<8000)quiet=0
   else quiet+=Math.min(ms,75)
  }else if(ms>0){
   rows.push(ms);work.push(submit);period+=ms
   if(r.clock&&r.clock.seq!==lastGPU){series.push(r.clock.ms);lastGPU=r.clock.seq}
  }
  if(now-latest>245){
   latest=now
   $('trialLabel').textContent=(phase===2?'标准尺寸':'窗口尺寸')+'　'+reading()
   bar.style.width=Math.min(100,period/100).toFixed(1)+'%'
   footer.textContent=quiet<1600?'稳定视角与纹理精度…':'测量中　'+Math.min(10,Math.floor(period/1000))+' / 10 秒　·　请保持页面在前台'
  }
  if(period>=10000&&rows.length>=8){
   state.result.push({...describe(rows,series,work),pixels:reading(),allocated:Math.round(s.memory.totals.total/MiB)})
   if(phase===1){
    phase=2;s.compare(true);readyAt=now;quiet=period=0;rows=[];series=[];work=[];latest=0
   }else finish()
  }
 }
 function plot(now){
  ctx.clearRect(0,0,480,56);ctx.fillStyle='#d8c58b55'
  ctx.fillRect(0,39,480,1);ctx.fillStyle='#ddceb52d';ctx.fillRect(0,22,480,1)
  let l=[]
  for(const [t,d]of live){
   ctx.fillStyle=d>42?'#ed9172':d>23?'#efcb85':'#9fbfca'
   ctx.fillRect((6000-now+t)*.08,56-Math.min(d,56),1.65,Math.min(d,56))
   l.push(d)
  }
  if(!l.length)return
  const a=describe(l,[])
  add('metricRate',fixed(a.rate)+' FPS')
  add('metricBackend',name+' · '+browser)
  add('metricAdapter',adapter)
  add('metricSize',reading()+'　·　像素比 '+Math.round(devicePixelRatio*100)+'%　·　'+['流畅','标准','精细'][s.quality])
  add('metricTime','P95 '+fixed(a.p95)+' ms　 GPU '+(r.clock?.ms?fixed(r.clock.ms)+' ms':'—'))
  add('metricDetail',status()+'　·　'+Math.round(s.memory.totals.total/MiB)+' MiB 图形资源')
  add('metricGuide',a.rate<53&&s.delivery.ready?'按 P 切换画质　·　I 收起':'近 6 秒帧时间　·　I 收起')
 }
 function update(dt,show,submit=0){
  const now=performance.now()
  if(info.hidden===show)info.hidden=!show
  if(state.open){sample(dt,now,submit);return}
  r.inspect=show
  if(!show||!dt||document.hidden){last=-1;live.length=0;return}
  if(last>0&&now-last>1100&&dt<500)live.length=0
  last=now;live.push([now,dt])
  while(live.length&&live[0][0]<now-6000)live.shift()
  if(now-prevTick>325){plot(now);prevTick=now}
 }
 $('compare').onclick=startBench
 $('trialBack').onclick=close
 $('trialPlay').onclick=()=>{close();play()}
 $('trialCopy').onclick=async()=>{
  try{
   await navigator.clipboard.writeText(state.report)
   $('trialCopy').textContent='已复制'
  }catch{$('trialCopy').textContent='请截屏保存'}
 }
 window.addEventListener('resize',()=>{if(state.open&&phase<4){s.compare(false);phase=0}})
 document.addEventListener('visibilitychange',()=>{
  live.length=0
  if(document.hidden&&state.open&&phase<4){period=quiet=0;rows=[];series=[];work=[]}
 })
 return state
}
