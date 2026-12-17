import {all,$,v,view,clamp,damp,smooth} from './loader.js'

let clearance=0,round=0
export function frames(){
 const s=all.get('s'),u=all.get('u')
 const assets={cornice:[s,0],disc:[u,0],trim:[s,1],field:[s,2],active:[s,3],under:[s,4],heart:[u,2],timer:[u,3]}
 for(const [name,[bank,index]] of Object.entries(assets)){
  const bytes=bank.get((bank===u?u.data.frames:s.data.ui)[index])
  const ref=URL.createObjectURL(new Blob([bytes],{type:'image/webp'}))
  $('hud').style.setProperty('--'+name,'url("'+ref+'")')
 }
}
export function enemyBar(c,s,d,portrait){
 const {p,e,lock,alert,gap}=c
 const meter=$('enemy')
 meter.hidden=!e.hp||portrait||gap>=3450||!(lock||alert||gap<1700)
 if(meter.hidden)return
 const u=Math.max(.54,Math.min(innerWidth/1600,innerHeight/900))
 const width=innerWidth/u,height=innerHeight/u
 const project=(q,k,z)=>{
  const n=view(q.rig.pin(k).add(v(0,0,z))).project(s.camera)
  return v((n.x+1)*width/2,(1-n.y)*height/2,n.z)
 }
 const at=project(e,'head',141)
 if(Math.abs(at.z)>1||at.x<50||at.x>width-50||at.y< -115||at.y>height-48){meter.hidden=true;return}
 const head=project(p,'head',83),waist=project(p,'pelvis',-174)
 if(round!==c.round){round=c.round;clearance=0}
 // Use the projected silhouette even when a flip puts the head below the
 // waist. Enter the clear area immediately and ease back after the crossing.
 const x=clamp(at.x,125,width-125)
 const top=Math.min(head.y,waist.y)-35,low=Math.max(head.y,waist.y)+82
 const tx=Math.max(0,Math.min(head.x,waist.x)-x,x-Math.max(head.x,waist.x))
 const approach=(1-smooth(tx,167,251))*(1-smooth(at.y-low,0,84))
 const raise=Math.max(0,at.y-top+14)*approach
 clearance=Math.max(raise,clearance+(raise-clearance)*damp(8,d))
 const y=Math.max(83,at.y-clearance)
 let danger=0
 if(e.action){
  for(const [type,t,len] of e.action.clip.ev){
   const delta=t-e.action.t
   if(type==='warn'&&delta<=0&&delta> -len)danger=1
   if(type==='sweep'&&delta>=0&&delta<.47)danger=Math.max(danger,1-delta/.47)
  }
 }
 meter.style.transform='translate3d('+Math.round(x*u)+'px,'+Math.round(y*u)+'px,0) translate(-50%,0)'
 meter.style.width=Math.round(clamp(209-.04*gap,131,204)*u)+'px'
 meter.style.setProperty('--danger',danger>.15?danger:0)
 meter.classList.toggle('warn',danger>.15)
}

