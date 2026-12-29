function timeInSeconds(r,rate,model,skillId){
 const scale=r.meta?r.meta.rate*(r.meta.skills.find(pair=>pair[0]===skillId)?.[1]??1):model.sequences[r.key][2]
 const marks=[...new Set([0,r.length,...rate.flatMap(e=>[e[1],e[1]+e[2]])])].filter(t=>t>=0&&t<=r.length).sort((a,b)=>a-b)
 let result=0
 for(let i=1;i<marks.length;i++){
  const mid=(marks[i-1]+marks[i])*.5
  const window=rate.findLast(e=>mid>=e[1]&&mid<e[1]+e[2])
  result+=(marks[i]-marks[i-1])/(scale*(window?.[4]??1))
 }
 return result
}
// A local move browser. Keep the play screen free of editor controls.
const prettify=s=>s.split('/').pop().replace(/^(?:AS|AM)_/i,'').replace(/^Wukong_/i,'')
const labels={Idle:'待机',Walk:'前走',Run:'前跑',Rush:'疾跑',ASWalkStartFwd:'起步',ASRunStartFwd:'起跑',ASFreeSprintStartFwd:'起冲',
 ASFreeWalkStop:'收步',ASFreeRunStop:'停跑',ASFreeSprintStop:'急停',ASLockWalkLoopFwd:'锁定前走',ASLockRunLoopFwd:'锁定前跑'}
function createNode(tag,text,cls){
 const elem=document.createElement(tag)
 if(text)elem.textContent=text
 if(cls)elem.className=cls
 return elem
}
export function mountLibrary(d,pause,chooseStyle){
 const dialog=document.createElement('dialog')
 dialog.id='library224'
 dialog.setAttribute('aria-labelledby','libTitle224')
 dialog.innerHTML=`<style>
 #library224{box-sizing:border-box;background:linear-gradient(145deg,#1a2b38fd,#091119fd);color:#ede5d5;width:min(850px,95vw);height:min(630px,94vh);margin:auto;border:1px solid #c9af7d80;border-top:2px solid #c9af7d;border-radius:5px;box-shadow:0 18px 70px #000a;padding:0;overflow:hidden;font:15px/1.65 "Microsoft YaHei UI",sans-serif}
 #library224::backdrop{background:#04101bc7}
 #library224 form{padding:22px 27px;display:grid;height:100%;box-sizing:border-box;grid-template-rows:auto auto minmax(0,1fr) auto;gap:14px}
 #library224 h2{font:600 24px/1.4 SimSun,serif;letter-spacing:.14em;margin:0;text-shadow:none}
 #library224 h3{font-size:18px;color:#efcf93;margin:0 0 12px;overflow-wrap:anywhere}
 #library224 .librow{display:flex;gap:12px;align-items:center}
 #library224 small{color:#b2c6d4;font:13px/1.65 system-ui;display:block;overflow-wrap:anywhere}
 #library224 button,#library224 input,#library224 select{border:1px solid #aebccc55;background:#142533;border-radius:4px;color:#efe6d4;font:inherit;line-height:1.6;padding:8px 12px;min-width:0}
 #library224 button{cursor:pointer}
 #library224 button:hover,#library224 button[aria-selected=true]{color:#f3d7a9;background:#876d4050;border-color:#dfbb76}
 #library224 button:disabled{cursor:default;opacity:.52}
 #library224 :focus-visible{outline:2px solid #e9cb8d;outline-offset:-2px}
 #library224 .libgrid{display:grid;grid-template-columns:1.45fr 1fr;gap:19px;min-height:0}
 #library224 .libinfo{overflow:auto;min-width:0;border-left:1px solid #cfbd9440;padding-left:22px}
 #libList224{overflow-y:auto;min-width:0;padding-right:5px;scrollbar-color:#7e8995 #142633}
 #libList224 button{display:block;width:100%;text-align:left;background:#1c2b3677;margin:0 0 5px;border-color:#36455088;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 #library224 .go{background:#e3c88e;color:#132331;padding-inline:26px;font-weight:bold}
 #library224 .fill{flex:1}
 #library224 .libinfo p{line-height:1.7;margin:15px 0;color:#c8d8e2;white-space:pre-line}
 @media(max-width:630px){#library224 form{padding:13px 14px;gap:10px}#library224 .libgrid{grid-template-columns:100%;grid-template-rows:minmax(0,1fr) 104px;gap:8px}#library224 .libinfo{border:0;border-top:1px solid #cfbd9440;padding:7px 0}#library224 .subtitle{display:none}#library224 h2{font-size:18px}#library224 button,#library224 select,#library224 input{font-size:13px;padding:7px 9px}}
 </style>
 <form method="dialog">
  <div class="librow"><h2 id="libTitle224">天命人 · 招式谱</h2><small class="fill subtitle">杨戬　/　动作与挂点</small><button type="button" id="libToggle224">切换身法</button><button type="button" id="libBack224" aria-label="关闭招式谱">返回</button></div>
  <div class="librow"><select id="libGroup224" aria-label="动作类别"></select><input class="fill" id="libSearch224" type="search" placeholder="检索动作名或技能编号" aria-label="检索动作名或技能编号" autocomplete="off"><small id="libCount224" aria-live="polite"></small></div>
  <div class="libgrid">
   <div id="libList224" aria-label="匹配的动作"></div>
   <div id="libInfo224" class="libinfo"></div>
  </div>
  <div class="librow"><small id="libStatus224" class="fill" role="status"></small><button type="submit" id="libPlay224" class="go">演练</button></div>
 </form>`
 document.body.append(dialog)
 const $=id=>dialog.querySelector('#lib'+id+'224')
 const status=$('Status'),entries=$('List'),search=$('Search'),category=$('Group'),play=$('Play'),info=$('Info')
 const model=d.d,rows=[],names={}
 for(const [k,v] of Object.entries(labels))names[model.gaits[k]]=v
 const pinned=[]
 for(let i=1;i<=5;i++)pinned.push(model.skills[10800+i])
 for(let i=1;i<=3;i++)pinned.push(model.skills[10300+i])
 for(const index of [10839,10830,10831,10832,10833,10834])pinned.push(model.skills[index])
 const pretty={}
 pinned.forEach((k,i)=>pretty[k]=i<5?'轻棍 · '+(i+1):i<8?'闪避 · '+(i-4):i===8?'蓄力 · 起势':'劈棍 · '+(i-9)+' 段')
 function row(key,name,type,length,skills,data){
  const caption=(names[key]||pretty[key]||prettify(name))
  const numeric=skills.map(x=>x[0])
  const label=caption+(numeric.length?'　'+numeric.join(' / '):'')
  rows.push({key,name,length,type,caption,label,ids:numeric,meta:data,hay:[label,type,name,...numeric].join(' ').toLowerCase()})
 }
 for(const [k,m] of Object.entries(model.montages))row(k,k,'蒙太奇',m.length,m.skills,m)
 for(const [k,s] of Object.entries(model.sequences)){
  const mode=model.bindings[s[3]].mode
  row(k,s[0],mode==='face'?'面部':mode==='aux'?'附属轨道':s[4]?'叠加动作':'身体序列',s[1],[],null)
 }
 const priority=[...Object.keys(labels).map(k=>model.gaits[k]),...pinned]
 const rank=r=>priority.includes(r.key)?priority.indexOf(r.key):5000
 rows.sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name))
 const groups=['全部','常用','技能','蒙太奇','身体序列','叠加动作','面部','附属轨道']
 for(const g of groups)category.append(new Option(g,g))
 let picked=null,loadId=0,wasOpen=false,visible=[],shown=0
 const hint=()=>{status.textContent=d.enabled?'当前使用天命人身法　·　选中后演练，移动可退出':'当前使用杨戬身法　·　演练后启用天命人身法'}
 const toggle=()=>{$('Toggle').textContent=d.enabled?'换回杨戬身法':'使用天命人身法';hint()}
 function choose(r){
  picked=r;play.disabled=!r||!d.c.p.hp
  for(const button of entries.querySelectorAll('[data-key]'))button.setAttribute('aria-selected',String(button.dataset.key===r?.key))
  info.replaceChildren()
  if(!r){info.append(createNode('small','没有匹配项，试试动作英文名或技能编号。'));return}
  const ev=r.meta?.events||model.events[r.key]||[],rate=ev.filter(e=>e[0]==='rate'),hits=ev.filter(e=>e[0]==='sweep')
  info.append(createNode('h3',r.caption),createNode('small',r.name),createNode('p',r.type+'　·　'+r.length.toFixed(3)+' 秒\n'+(r.ids.length?'技能编号　'+r.ids.join(' / ')+'\n':'')+'变速区间　'+rate.length+'　　 扫掠　'+hits.length))
  const id=r.ids.find(x=>String(x)===search.value.trim())??r.ids[0]
  const seconds=timeInSeconds(r,rate,model,id)
  if(Math.abs(seconds-r.length)>.0005)info.append(createNode('small','按原变速播完约 '+seconds.toFixed(3)+' 秒'))
  if(r.type==='附属轨道')info.append(createNode('small','这条轨道驱动道具或交互挂点，单独查看时人物保持待机。'))
  if(r.type==='面部')info.append(createNode('small','仅映射可对应的眼睑、眼球与下颌。'))
  if(r.meta)for(const s of r.meta.segments){
   info.append(createNode('small',prettify(model.sequences[s[0]][0])+'　'+s[2].toFixed(3)+' – '+s[3].toFixed(3)+' s　× '+s[4]))
  }
  for(const e of rate)info.append(createNode('small','变速　'+e[1].toFixed(3)+' – '+(e[1]+e[2]).toFixed(3)+' s　× '+e[4]))
  const cues=d.bank.particles.actions[r.name]||[]
  const direct=cues.filter(e=>e.asset&&e.chance!==0)
  const defined=direct.filter(e=>d.bank.particles.systems[e.asset]||d.bank.particles.bursts[e.asset])
  if(direct.length)info.append(createNode('small','直接特效已接入 '+defined.length+' / '+direct.length+' 条，按原条件触发'))
  const stages=ev.filter(e=>e[0]==='combo')
  if(stages.length)info.append(createNode('small','可衔接　'+stages.map(e=>e[1].toFixed(3)+' – '+(e[1]+e[2]).toFixed(3)+' s').join('　')))
  if(!d.c.p.hp)status.textContent='重新开局后可以演练'
 }
 function append(){
  const end=Math.min(visible.length,shown+60)
  for(let i=shown;i<end;i++){
   const r=visible[i],b=createNode('button',r.label)
   b.type='button';b.dataset.key=r.key;b.title=r.name;b.tabIndex=0;b.onclick=()=>choose(r);b.ondblclick=()=>{choose(r);play.click()}
   b.setAttribute('aria-selected',String(picked===r));entries.append(b)
  }
  shown=end
 }
 function filter(){
  loadId++;const g=category.value,q=search.value.trim().toLowerCase()
  visible=rows.filter(r=>(g==='全部'||g===r.type||g==='技能'&&r.ids.length||g==='常用'&&rank(r)<5000)&&r.hay.includes(q))
  entries.replaceChildren();entries.scrollTop=0;shown=0
  $('Count').textContent=visible.length+' 条'
  hint();append();choose(visible[0])
 }
 entries.onscroll=()=>{if(entries.scrollTop+entries.clientHeight>=entries.scrollHeight-90)append()}
 $('Toggle').onclick=()=>{loadId++;chooseStyle(!d.enabled);choose(picked);toggle()}
 $('Back').onclick=()=>dialog.close()
 category.onchange=filter;search.oninput=filter
 dialog.onclose=()=>{loadId++;if(!wasOpen)pause(false)}
 dialog.querySelector('form').onsubmit=async e=>{
  e.preventDefault()
  if(!picked||play.disabled)return
  const request=++loadId,item=picked
  play.disabled=true;status.textContent='读取原始轨道…'
  try{
   const found=await d.bank.select(item.key,item.ids.find(x=>String(x)===search.value.trim())??item.ids[0])
   if(loadId!==request||!dialog.open)return
   chooseStyle(true)
   d.play(found)
   wasOpen=false;dialog.close()
  }catch{if(request===loadId){status.textContent='动作包未能读取，可以重试。';play.disabled=false}}
 }
 document.addEventListener('keydown',e=>{if(dialog.open)e.stopPropagation()},true)
 d.showLibrary=paused=>{
  wasOpen=paused
  if(!paused)pause(true,'招式与操作')
  dialog.showModal();toggle();filter();search.focus()
 }
 return dialog
}
