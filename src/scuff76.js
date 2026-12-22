// Local UE centimetres, under the same transformed group as the game rigs.
import * as T from 'three'
const slots76=24,packetBytes76=2*121*210*16,sizes76=[512,512,1024,1024,256,512,1024]
export function unpackPowder76(bytes){
 if(!(bytes instanceof Uint8Array))throw TypeError('Expected a binary particle table')
 const head=36
 if(bytes.length<head+packetBytes76)throw RangeError('Truncated particle table')
 const v=new DataView(bytes.buffer,bytes.byteOffset,head)
 if(v.getUint32(0,true)!==0x31363753||v.getUint32(4,true)!==packetBytes76)throw RangeError('Unexpected particle format')
 const records=bytes.subarray(head,head+packetBytes76)
 const aligned=records.byteOffset%2?records.slice():records
 const data=new Int16Array(aligned.buffer,aligned.byteOffset,packetBytes76/2)
 let p=head+packetBytes76
 const blocks=sizes76.map((size,i)=>{
  const n=v.getUint32(8+i*4,true),chunk=bytes.subarray(p,p+n)
  if(chunk.length!==n||n<32||chunk[0]!==82||chunk[8]!==87)throw RangeError('Truncated particle atlas')
  p+=n
  return chunk
 })
 if(p!==bytes.length)throw RangeError('Trailing particle resource')
 return {data,blocks}
}
async function atlas76(block,size){
 const image=await createImageBitmap(new Blob([block],{type:'image/webp'}),{premultiplyAlpha:'none',colorSpaceConversion:'none'})
 if(image.width!==size||image.height!==size){image.close();throw Error('Unexpected sprite atlas size')}
 const t=new T.Texture(image)
 t.wrapS=t.wrapT=T.RepeatWrapping;t.flipY=false;t.premultiplyAlpha=false;t.colorSpace=T.NoColorSpace
 t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.needsUpdate=true
 return t
}
const vertex76=`
 attribute vec4 aerosol76;
 varying vec4 state76;
 varying vec2 uv76;
 varying vec3 clip76;
 void main(){
  vec4 p=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*p;
  uv76=uv;state76=aerosol76;
  clip76=vec3(gl_Position.xy*.5+gl_Position.ww*.5,gl_Position.w);
 }
`
const head76=`
 varying vec4 state76;
 varying vec2 uv76;
 varying vec3 clip76;
 uniform sampler2D tile76;
 uniform sampler2D normal76;
 uniform sampler2D depthNow;
 uniform vec4 projection76;
 float soft76(float distance76){
  float result80=0.;
  float z=clip76.z;
  if(projection76.x>.5){
   vec2 uvD=clip76.xy/max(.0001,z);
   if(projection76.w>.5)uvD.y=1.-uvD.y;
   float depth=texture2D(depthNow,uvD).r;
   if(projection76.x>1.5){
    float n=projection76.y,f=projection76.z;
    depth=n*f/max(.00001,f-depth*(f-n));
   }
   result80=clamp((depth-z)/distance76,0.,1.);
  }else{
  // Signed heights above a common snow plane give the depth
  // difference along this fragment's actual perspective ray.
  float h=state76.z;
  float fromEye=state76.w-h;
  if(h>0.){
   result80=1.;
   if(fromEye>=.001)result80=clamp(z*h/(fromEye*distance76),0.,1.);
  }
  }
  return result80;
 }
`
const ice76=head76+`
 void main(){
  vec2 sub=fract(uv76*4.);
  vec2 r=abs(2.*sub-1.);
  float crop=1.-smoothstep(.85,.974,max(r.x,r.y));
  vec3 packedIce=texture2D(tile76,uv76).rgb;
  vec3 nn=normalize(texture2D(normal76,uv76).rgb*2.-1.);
  float lit=clamp(dot(nn,normalize(vec3(-.27,.69,.897))),0.,1.);
  vec3 ice=mix(vec3(.098,.13,.174),vec3(.27,.30,.35),lit)*(packedIce.g*(.46+.54*packedIce.r));
  gl_FragColor=vec4(8.*ice,state76.x*crop*packedIce.b*soft76(3.));
 }
`
const smoke76=head76+`
 uniform sampler2D sheet76;
 uniform sampler2D speckle76;
 uniform sampler2D grain76;
 uniform float seconds76;
 void main(){
  vec2 sub=fract(uv76*8.);
  vec2 r=abs(2.*sub-1.);
  float crop=1.-smoothstep(.89,.964,max(r.x,r.y));
  float run83=step(1.5,state76.y);
  float phase83=state76.y-2.*run83;
  vec2 base83=floor(uv76*8.);
  float cell83=min(63.,8.*base83.y+base83.x+1.);
  vec2 uv83=.125*(sub+vec2(mod(cell83,8.),floor(.125*cell83)));
  vec2 body=mix(textureLod(tile76,uv76,0.).rg,textureLod(tile76,uv83,0.).rg,phase83);
  vec2 xy83=mix(texture2D(normal76,uv76).rg,texture2D(normal76,uv83).rg,phase83)*2.-1.;
  vec3 n=normalize(vec3(xy83,sqrt(max(0.,1.-dot(xy83,xy83)))));
  float mask=texture2D(sheet76,sub*20.+vec2(0.,.2*seconds76)).r;
  float flake=texture2D(speckle76,sub*10.).r;
  float grain=texture2D(grain76,sub*30.).r;
  vec3 tint=mix(vec3(1.45312,1.49628,1.5),vec3(.921875,.993797,1.),run83);
  vec3 baseCloud83=clamp((body.r+50.*grain*flake*mask)*tint*4.,0.,1.);
  float angle=clamp(.46+.42*dot(n,vec3(-.35,.43,.73)),0.,1.);
  vec3 light83=vec3(.775,.88,1.)*.8*(.61+.24*angle);
  vec3 dust=baseCloud83*light83+body.r*tint;
  gl_FragColor=vec4(dust,state76.x*crop*body.g*soft76(500.));
 }
`
const clamp76=(v,a=0,b=1)=>Math.min(b,Math.max(a,v))
const smooth76=(v,a,b)=>{const z=clamp76((v-a)/(b-a));return z*z*(3-2*z)}

const preparationSnow139=1.7335213422775269
const takeoffSnow139=2.269209384918213
const liftWake139=2.2883710861206055

function swordSnowState139(c,state){
 const p=c.p,a=p.action,t=a?.t
 if(!p.hp||(a?.name!=='Storm'&&a?.name!=='Storm60')||t<preparationSnow139||t>takeoffSnow139+.69)return null
 if(state?.owner!==a||t<state.t)state={owner:a,t}
 state.t=t
 const mark=(isLift)=>{
  let x=p.p.x,y=p.p.y
  if(isLift){
   const left=p.rig.pin('foot_l'),right=p.rig.pin('foot_r')
   x=.5*(left.x+right.x);y=.5*(left.y+right.y)
  }
  const z=c.ground.floor(x,y)
  return Number.isFinite(z)?{x,y,z,yaw:p.yaw}:null
 }
 if(!state.preparation&&t<preparationSnow139+.20)state.preparation=mark(false)
 if(!state.takeoff&&t>=takeoffSnow139&&t<takeoffSnow139+.14)state.takeoff=mark(true)
 return state
}

function swordSnowDraw139(c,state,emit){
 const push=(site,x,y,lift,w,h,angle,frame,alpha)=>{
  if(alpha<.002)return
  const ground=c.ground.floor(x,y)
  if(!Number.isFinite(ground)||Math.abs(ground-site.z)>95)return
  emit(true,x,y,ground+lift,w,h,angle,frame,alpha,ground)
 }
 const pre=state.preparation,preAge=state.t-preparationSnow139
 if(pre&&preAge<.43){
  const gain=smooth76(preAge,.014,.115)*(1-smooth76(preAge,.166,.43))
  const speed=1-Math.exp(-8.2*preAge)
  for(let i=0;i<22;i++){
   const turn=pre.yaw+i*Math.PI*2/22+.65*preAge+.13*Math.sin(i*2.399963)
   const r=(209+856*speed)*(.84+.16*Math.cos(i*2.399963))
   const x=pre.x+r*Math.cos(turn),y=pre.y+r*Math.sin(turn)
   const spread=.85+.15*Math.sin(i*2.399963+.3)
   push(pre,x,y,36+43*speed*spread,103+124*speed*spread,33+51*speed*spread,.16*Math.sin(turn),
        Math.min(61,5+i%7+34*preAge/.43),gain*(.13+.09*spread))
   if(i%3===1&&gain>.005){
    const floor=c.ground.floor(x,y)
    if(!Number.isFinite(floor)||Math.abs(floor-pre.z)>95)continue
    const z=floor+22+119*speed*spread
    emit(false,x,y,z,2.2+3.6*spread,2.5+8.6*speed,turn,3+i%9,.27*gain,floor)
   }
  }
 }
 const toe=state.takeoff,age=state.t-takeoffSnow139
 if(toe&&age>=0&&age<.69){
  const gain=smooth76(age,.014,.12)*(1-smooth76(age,.276,.69))
  const motion=1-Math.exp(-6.1*age),rise=smooth76(state.t-liftWake139,.01,.27)
  const forwardX=Math.cos(toe.yaw),forwardY=Math.sin(toe.yaw),sideX=-forwardY,sideY=forwardX
  for(const sign of [-1,1])for(let i=0;i<10;i++){
   const variance=Math.sin(i*2.399963+sign*.73)
   const sideways=sign*(213+617*motion)*(.63+.39*i/9+.055*variance)
   const along=(i%5-2)*(44+46*motion)+26*variance
   const x=toe.x+sideX*sideways+forwardX*along,y=toe.y+sideY*sideways+forwardY*along
   const height=25+30*rise*(.52+.48*(i%3)/2)
   push(toe,x,y,height,99+146*motion*(.62+.38*i/9),24+33*rise,.12*variance,
        Math.min(61,7+i%9+38*age/.69),gain*(.17+.10*(.5+.5*variance)))
  }
 }
}


const flyGroundOpen140=5.466672,flyBladeOpen140=5.804667,flyGroundEnd140=6.68
const flyDebrisMax140=40

function flyGroundStep140(c,old){
 const hero=c.p,action=hero.action,t=action?.t
 if(!hero.hp||action?.name!=='Fly'||t<flyGroundOpen140||t>flyGroundEnd140)return null
 const state=old?.owner===action&&t>=old.tick?old:{owner:action,tick:t,sites:[],lastStamp:-Infinity,prior:null}
 if(t===state.tick&&state.prior)return state
 state.tick=t
 while(state.sites.length&&t-state.sites[0].at>.86)state.sites.shift()
 const blade=t>=flyBladeOpen140,root=hero.p
 const joint=blade?'FX_Weapon_Trail_01':'foot_l'
 if(hero.rig.pins&&hero.rig.pins[joint]===undefined)return state
 let point=hero.rig.pin(joint)
 if(!blade&&(!hero.rig.pins||hero.rig.pins.foot_r!==undefined)){
  const other=hero.rig.pin('foot_r')
  if(other.z+4<point.z)point=other
 }
 const floor=c.ground.floor(point.x,point.y)
 if(!Number.isFinite(floor)||point.z-floor< -60||point.z-floor>(blade?365:113))return state
 const previous=state.prior
 state.prior={x:point.x,y:point.y,blade}
 let vx=previous?.blade===blade?point.x-previous.x:0
 let vy=previous?.blade===blade?point.y-previous.y:0
 let motion=Math.hypot(vx,vy)
 if(motion<2){
  vx=point.x-root.x;vy=point.y-root.y
  motion=Math.hypot(vx,vy)
  if(motion<2)return state
 }
 if(t-state.lastStamp<(blade?.084:.074)||t>(blade?6.34:5.77))return state
 const last=state.sites.at(-1)
 if(last?.blade===blade&&Math.hypot(last.x-point.x,last.y-point.y)<18)return state
 state.lastStamp=t
 state.sites.push({x:point.x,y:point.y,z:floor,at:t,fx:vx/motion,fy:vy/motion,blade})
 if(state.sites.length>14)state.sites.shift()
 return state
}

function flyGroundDraw140(c,state,emit,chip){
 let n=0
 const end=1-smooth76(state.tick,6.48,flyGroundEnd140)
 for(const site of state.sites){
  const age=state.tick-site.at
  const power=smooth76(age,0,.035)*(1-smooth76(age,.29,.74))*end
  if(power<.001)continue
  const initial=!site.blade
  const wind=1-Math.exp(-5.8*age)
  const tail=1-smooth76(age,initial?.17:.23,initial?.46:.60)
  const push=smooth76(age,0,.029)*tail
  for(let i=0;i<(initial?4:3);i++){
   const seed=i+Math.floor(site.at*1000),variance=Math.sin(seed*2.399963)
   const ahead=initial?-(29+52*i)*wind:-(44+82*i)*wind
   const lateral=(i-(initial?1.5:1))*(20+22*wind)+12*variance
   const x=site.x+site.fx*ahead-site.fy*lateral,y=site.y+site.fy*ahead+site.fx*lateral
   const floor=c.ground.floor(x,y)
   if(!Number.isFinite(floor)||Math.abs(floor-site.z)>96)continue
   const burst=initial?(1-smooth76(age,.12,.31)):0
   const h=initial?33+25*wind+(32-5*i)*burst:28+44*wind
   const lift=initial?22+(25+13*i)*wind+47*burst:17+(28+6*i)*wind
   const width=initial?33+(40+10*i)*wind:55+(60+14*i)*wind
   const gain=push*(initial?(.43+.21*burst):(.37+.19*wind))
   emit(x,y,floor+lift,width,h,.12*variance,Math.min(61,6+i*4+55*age),gain,floor)
  }
  if(age>.68)continue
  for(let i=0;i<7&&n<flyDebrisMax140;i++){
   const seed=i+Math.round(site.at*617),mix=.5+.5*Math.sin(seed*2.399963)
   const life=.33+.35*mix
   if(age>=life)continue
   const lateral=(i-3)*(46+149*mix)*age
   const forward=(72+277*mix)*age*(i%3===0?-1:1)
   const x=site.x+site.fx*forward-site.fy*lateral,y=site.y+site.fy*forward+site.fx*lateral
   const z=c.ground.floor(x,y)
   if(!Number.isFinite(z)||Math.abs(z-site.z)>100)continue
   const lift=8+(154+469*mix)*age-498*age*age
   if(lift<4)continue
   const size=(i%3===0?11+15*mix:2.7+4.1*mix)*(1-smooth76(age,life*.72,life))*Math.sqrt(end)
   if(size<.6)continue
   chip(n++,x,y,z+lift,size,seed+age*(9+mix*14),i%3!==0)
  }
 }
 return n
}


// Projected from the existing hall camera probes into three ground-altitude bands.
const ridgeMist154=[[26950,-42100,11250,7150,1850,25,0.31,0.51,-0.065],[43050,-49300,15950,8000,2050,33,0.255,2.14,0.096],[20250,-24700,6700,4050,1100,31,0.255,5.16,-0.069],[25750,-23900,10400,4600,1750,27,0.356,1.19,0.043],[36100,-23150,14550,5400,1800,31,0.306,3.89,-0.087],[42300,-17650,24300,7900,1950,34,0.255,3.31,0.093],[56700,-12550,36600,9600,2150,34,0.249,1.86,-0.048],[55950,-8100,31900,7300,2950,30,0.276,4.26,0.106],[40100,25450,15400,5550,1950,32,0.297,2.72,-0.084],[34100,31600,11300,5600,1600,27,0.337,5.18,0.036],[36050,42250,12300,6450,1900,30,0.323,3.07,-0.095],[28000,43200,9350,4700,1950,26,0.367,1.77,0.074],[33350,55100,11700,6200,2000,29,0.382,3.83,-0.042],[39000,66700,12200,5100,1750,33,0.31,4.9,0.089]]
function mistRidgeDraw154(time,emit){
 for(const [x,y,z,w,h,phase,base,offset,tilt] of ridgeMist154){
  const swing=time*.105+offset,travel=Math.sin(swing),surge=Math.sin(swing*.68+1.34)
  emit(x+245*surge,y+508*travel,z+133*surge,
    w*(1+.048*surge),h*(1+.095*travel),tilt+.032*Math.sin(swing*.57),
    phase+2.7*Math.sin(swing*.89),base*(.88+.12*surge))
 }
}

function layer76(maps,smoke,projection76){
 const count=slots76*(smoke?10:200)+(smoke?72+ridgeMist154.length:224)
 const uniforms={projection76:{value:projection76},depthNow:{value:maps[0]},tile76:{value:maps[smoke?2:0]},normal76:{value:maps[smoke?3:1]}}
 if(smoke)Object.assign(uniforms,{sheet76:{value:maps[4]},speckle76:{value:maps[5]},grain76:{value:maps[6]},seconds76:{value:0}})
 const material=new T.ShaderMaterial({uniforms,vertexShader:vertex76,fragmentShader:smoke?smoke76:ice76,transparent:true,
  depthTest:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,blending:T.NormalBlending,toneMapped:false,fog:false})
 const geo=new T.BufferGeometry(),indices=new Uint16Array(count*6)
 for(let i=0;i<count;i++){
  const j=i*6,a=i*4
  indices[j]=a;indices[j+1]=a+1;indices[j+2]=a+2;indices[j+3]=a;indices[j+4]=a+2;indices[j+5]=a+3
 }
 geo.setIndex(new T.BufferAttribute(indices,1))
 const attributes=[]
 for(const [name,size]of [['position',3],['uv',2],['aerosol76',4]]){
  const attr=new T.BufferAttribute(new Float32Array(count*4*size),size)
  geo.setAttribute(name,attr.setUsage(T.DynamicDrawUsage));attributes.push(attr)
 }
 const mesh=new T.Mesh(geo,material)
 mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=smoke?2:1
 geo.setDrawRange(0,0)
 const flush=n=>{
  mesh.visible=n>0;geo.setDrawRange(0,n*6)
  if(!n)return
  for(const attr of attributes){
   attr.clearUpdateRanges();attr.addUpdateRange(0,n*4*attr.itemSize)
   attr.needsUpdate=true
  }
 }
 return {mesh,geo,material,uniforms,flush,pos:attributes[0].array,uv:attributes[1].array,data:attributes[2].array}
}
// Unit-scale launch records, sampled in local centimetres. Each emitter
// freezes its own socket and uses the montage clock, including hold frames.
function smokeDiscVis(){
 const b=new Float32Array(Uint8Array.from(atob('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'),q=>q.charCodeAt(0)).buffer)
 const tracks=new Float32Array(35*121*3)
 const sample=(base,last,u)=>{
  const z=Math.min(1,Math.max(0,u))*last,i=z|0
  return b[base+i]+(b[base+Math.min(last,i+1)]-b[base+i])*(z-i)
 }
 for(let j=0;j<35;j++){
  const ix=j*10
  let x=b[ix],y=b[ix+1],z=b[ix+2],dx=b[ix+3],dy=b[ix+4],dz=b[ix+5],k=j*363
  for(let n=0;n<=120;n++){
   tracks[k++]=x;tracks[k++]=y;tracks[k++]=z
   const d=1+sample(350,99,(n+1)/(72*b[ix+6]))/120
   dx/=d;dy/=d;dz=(dz-100/120)/d
   x+=dx/120;y+=dy/120;z+=dz/120
  }
 }
 return {b,tracks,sample}
}
const smokeCuesVis=[[3.1310096, 6.4301705, 9.163257, 11.986657], [0.12539124]]
function smokeStepVis(unit,which,prev){
 const a=unit?.action,t=a?.t
 if(!a||!(unit.hp>0)||(which?a.name!=='Orbit52':a.name!=='Storm60'&&a.name!=='Storm'))return null
 let start=-1
 for(const time of smokeCuesVis[which])if(t>=time&&t<time+1)start=time
 if(start<0)return null
 if(!prev||prev.a!==a||prev.start!==start||prev.time>t){
  const socket=unit.rig.pin('spine_02'),yaw=unit.yaw
  prev={a,start,x:socket.x,y:socket.y,z:socket.z+100,cs:Math.cos(yaw),sn:Math.sin(yaw)}
 }
 prev.time=t
 return prev
}
export function powderRuntime76(fx,packets,maps,options={}){
 if(!(packets instanceof Int16Array)||packets.byteLength!==packetBytes76||maps.length!==7)throw RangeError('Invalid particle bank')
 const projection76=new T.Vector4(),ice=layer76(maps,false,projection76),fog=layer76(maps,true,projection76)
 const layers=[ice,fog]
 fx.root.add(ice.mesh,fog.mesh)
 const active=[],steam=[],pool=Array.from({length:slots76*10+72+ridgeMist154.length},()=>({}))
 const stats={launches:0,runs:0,foes:0,rejected:0,ice:0,clouds:0,quads:0,peakIce:0,peakClouds:0,live:0}
 const down=(a,b)=>b.depth-a.depth
 let now=-Infinity,disabled=false,iceN=0,fogN=0
 let ex,ey,ez,rx,ry,rz,ux,uy,uz,fx0,fy,fz
 let depthSource=options.depth??null
 let stormSnow139=null,flyGround140=null
 const smokePackVis=smokeDiscVis()
 let smokeMainVis=null,smokeEchoVis=null
 function reset(){
  active.length=steam.length=0;now=-Infinity;stormSnow139=flyGround140=smokeMainVis=smokeEchoVis=null;fx.skid104?.flyChips?.begin();fx.skid104?.flyChips?.end()
  for(const k in stats)stats[k]=0
  ice.flush(0);fog.flush(0)
 }
 const field=(c,x,y,fallback)=>{
  const value=options.floor?options.floor(x,y,c):c.ground?.floor(x,y)
  return Number.isFinite(value)?value:fallback
 }
 function signal(q){
  if(disabled||q.lift||!(q.depth>.1))return
  const run=Math.hypot(q.velocity.x,q.velocity.y)>315||!!q.hard||!!q.skid
  if(q.foe){
   fx.puff(q.point,run,q.velocity,true);stats.foes++
   return
  }
  if(q.time+.0001<now)reset()
  if(active.length>=slots76){
   while(active.length&&q.time-active[0].time>=2)active.shift()
   if(active.length>=slots76){stats.rejected++;return}
  }
  const a=q.heel,b=q.toe,angle=Math.atan2(b.y-a.y,b.x-a.x)
  active.push({x:a.x+.57*(b.x-a.x),y:a.y+.57*(b.y-a.y),z:a.z+.57*(b.z-a.z),
   time:q.time,cos:Math.cos(angle),sin:Math.sin(angle),run})
  stats.launches++;if(run)stats.runs++
 }
 function quad(layer,j,cx,cy,cz,w,h,spin,grid,cell,alpha,run,floor){
  const ca=Math.cos(spin),sa=Math.sin(spin)
  const xx=(rx*ca+ux*sa)*w,xy=(ry*ca+uy*sa)*w,xz=(rz*ca+uz*sa)*w
  const yx=(ux*ca-rx*sa)*h,yy=(uy*ca-ry*sa)*h,yz=(uz*ca-rz*sa)*h
  const left=(cell%grid+.018)/grid,top=(Math.floor(cell/grid)+.018)/grid,d=.964/grid
  const pos=layer.pos,uv=layer.uv,state=layer.data
  for(let t=0;t<4;t++){
   const along=t<2?-1:1,up=t===0||t===3?1:-1
   const n=j*4+t,i=n*3,b=n*4
   pos[i]=cx+along*xx+up*yx;pos[i+1]=cy+along*xy+up*yy;pos[i+2]=cz+along*xz+up*yz
   uv[n*2]=left+(along>0?d:0);uv[n*2+1]=top+(up<0?d:0)
   state[b]=alpha;state[b+1]=+run;state[b+2]=pos[i+2]-floor;state[b+3]=ez-floor
  }
 }
 function update(c){
  if(disabled)return
  if(c.time+.0001<now)reset()
  now=c.time
  while(active.length&&now-active[0].time>=2)active.shift()
  stats.live=active.length
  stormSnow139=swordSnowState139(c,stormSnow139)
  flyGround140=flyGroundStep140(c,flyGround140)
  stats.disc=0
  smokeMainVis=smokeStepVis(c.p,0,smokeMainVis);smokeEchoVis=smokeStepVis(c.echo,1,smokeEchoVis)
  stats.ridge=0
  const walker=c.p?.p
  const ridge154=!!walker&&walker.x>=-22800&&walker.x<8500&&Math.abs(walker.y)<4300
  if(!ridge154&&!active.length&&!fx.skid104?.active()&&!stormSnow139&&!flyGround140&&!smokeMainVis&&!smokeEchoVis){
   fx.skid104?.flyChips?.begin();fx.skid104?.flyChips?.end()
   ice.flush(0);fog.flush(0);stats.ice=stats.quads=stats.clouds=0
   return
  }
  const camera=fx.s.camera
  camera.updateMatrixWorld()
  const m=camera.matrixWorld.elements
  ex=-m[14];ey=m[12];ez=m[13]
  rx=-m[2];ry=m[0];rz=m[1]
  ux=-m[6];uy=m[4];uz=m[5]
  fx0=m[10];fy=-m[8];fz=-m[9]
  const depth=typeof depthSource==='function'?depthSource(c):depthSource
  const copy=depth?.texture
  projection76.set(copy?(depth.linear?1:2):0,camera.near,camera.far,depth?.flipY?1:0)
  for(const item of layers)item.uniforms.depthNow.value=copy||maps[0]
  fog.uniforms.seconds76.value=now
  steam.length=0;fogN=iceN=0
  const d=packets
  for(const q of active){
   if(now<q.time-.0001||(q.x-ex)**2+(q.y-ey)**2+(q.z-ez)**2>6400*6400)continue
   const f=clamp76((now-q.time)*60,0,119.999),l=Math.floor(f),u=f-l
   const base=((q.run?121:0)+l)*210*8
   for(let id=0;id<210;id++){
    const a=base+id*8,b=a+210*8
    if((d[a+7]<=0&&d[b+7]<=0)||(d[a+3]<=0&&d[b+3]<=0))continue
    const k=d[a+3]===0?1:d[b+3]===0?0:u
    const dx=(d[a]+k*(d[b]-d[a]))/64,dy=(d[a+1]+k*(d[b+1]-d[a+1]))/64,dz=(d[a+2]+k*(d[b+2]-d[a+2]))/64
    const w=(d[a+3]+k*(d[b+3]-d[a+3]))/256,h=(d[a+4]+k*(d[b+4]-d[a+4]))/256
    if(w<.042||h<.042)continue
    const cloud=id>=200
    const x=q.x+(cloud?dx*q.cos-dy*q.sin:dx),y=q.y+(cloud?dy*q.cos+dx*q.sin:dy),z=q.z+dz
    const depth=(x-ex)*fx0+(y-ey)*fy+(z-ez)*fz
    if(depth<27)continue
    const alpha=(d[a+7]+u*(d[b+7]-d[a+7]))/32767*smooth76(depth,26,Math.max(81,1.2*h))
    if(alpha<.003)continue
    const floor=field(c,x,y,q.z)
    if(!cloud&&dz< -3&&z+h<floor-7.5)continue
    let turn=(d[b+5]-d[a+5])/128
    if(turn>180)turn-=360
    else if(turn< -180)turn+=360
    const angle=(d[a+5]/128+turn*k)*Math.PI/180
    const frame=(d[a+6]+k*(d[b+6]-d[a+6]))/256
    if(!cloud){
     quad(ice,iceN++,x,y,z,w,h,angle,4,Math.floor(clamp76(frame,0,15)),alpha,q.run,floor)
     continue
    }
    const bit=pool[steam.length]
    bit.x=x;bit.y=y;bit.z=z;bit.w=w;bit.h=h;bit.angle=angle;bit.t=clamp76(frame,0,63)
    bit.alpha=alpha;bit.depth=depth;bit.run=q.run;bit.floor=floor
    steam.push(bit)
   }
  }
  if(fx.skid104?.active())fx.skid104.work(c,(fog104,x,y,z,w,h,angle,phase,alpha,floor)=>{
   const depth=(x-ex)*fx0+(y-ey)*fy+(z-ez)*fz
   if(depth<22||w<.04||h<.04||alpha<.001)return
   alpha*=smooth76(depth,22,Math.max(80,1.4*h))
   if(!fog104){
    quad(ice,iceN++,x,y,z,w,h,angle,4,Math.floor(clamp76(phase,0,15)),alpha,true,floor);return
   }
   const bit=pool[steam.length]
   bit.x=x;bit.y=y;bit.z=z;bit.w=w;bit.h=h;bit.angle=angle;bit.t=clamp76(phase,0,63)
   bit.alpha=alpha;bit.depth=depth;bit.run=true;bit.floor=floor
   steam.push(bit)
  })
  if(stormSnow139)swordSnowDraw139(c,stormSnow139,(isFog,x,y,z,w,h,angle,phase,alpha,floor)=>{
   const depth=(x-ex)*fx0+(y-ey)*fy+(z-ez)*fz
   if(depth<22)return
   alpha*=smooth76(depth,22,Math.max(80,1.4*h))
   if(alpha<.001)return
   if(!isFog){
    if(iceN*12<ice.pos.length)quad(ice,iceN++,x,y,z,w,h,angle,4,Math.floor(clamp76(phase,0,15)),alpha,true,floor)
    return
   }
   const bit=pool[steam.length]
   if(!bit)return
   bit.x=x;bit.y=y;bit.z=z;bit.w=w;bit.h=h;bit.angle=angle;bit.t=clamp76(phase,0,63)
   bit.alpha=alpha;bit.depth=depth;bit.run=true;bit.floor=floor
   steam.push(bit)
  })
  const flyChips=fx.skid104?.flyChips
  flyChips?.begin()
  if(flyGround140)flyGroundDraw140(c,flyGround140,(x,y,z,w,h,angle,phase,alpha,floor)=>{
   const bit=pool[steam.length],depth=(x-ex)*fx0+(y-ey)*fy+(z-ez)*fz
   if(!bit||depth<23)return
   alpha*=smooth76(depth,23,Math.max(85,1.4*h))
   if(alpha<.001)return
   bit.x=x;bit.y=y;bit.z=z;bit.w=w;bit.h=h;bit.angle=angle;bit.t=phase
   bit.alpha=alpha;bit.depth=depth;bit.run=true;bit.floor=floor
   steam.push(bit)
  },(i,x,y,z,size,spin,frost)=>{
   if(!frost){flyChips?.rock(i,x,y,z,size,spin);return}
   if(iceN*12>=ice.pos.length)return
   const depth=(x-ex)*fx0+(y-ey)*fy+(z-ez)*fz
   if(depth<27)return
   const floor=c.ground.floor(x,y),alpha=smooth76(depth,27,95)*smooth76(size,.6,3.8)
   quad(ice,iceN++,x,y,z,size*1.82,size*1.53,spin,4,i%16,alpha,true,floor)
  })
  flyChips?.end()
  function smokeDrawVis(at){
   if(!at)return
   const {b,tracks,sample}=smokePackVis,age=at.time-at.start,clock=age*120
   const n=clock|0,u=clock-n
   const floor=field(c,at.x,at.y,at.z-100)
   for(let j=0;j<35;j++){
    const ix=j*10,life=b[ix+6],p=age/life
    if(age>=life-.0001)continue
    const k=j*363+n*3
    const px=tracks[k]+u*(tracks[k+3]-tracks[k])
    const py=tracks[k+1]+u*(tracks[k+4]-tracks[k+1])
    const pz=tracks[k+2]+u*(tracks[k+5]-tracks[k+2])
    const x=at.x+px*at.cs-py*at.sn,y=at.y+px*at.sn+py*at.cs,z=at.z+pz
    const depth=(x-ex)*fx0+(y-ey)*fy+(z-ez)*fz
    if(depth<=42)continue
    const half=.5*b[ix+7]*sample(450,50,p)
    const alpha=.1*sample(501,74,p)*smooth76(depth-20,22,Math.max(80,1.4*half))
    if(alpha<.001)continue
    const bit=pool[steam.length]
    if(!bit)break
    const off=20/Math.hypot(x-ex,y-ey,z-ez)
    bit.x=x+(ex-x)*off;bit.y=y+(ey-y)*off;bit.z=z+(ez-z)*off
    bit.w=bit.h=half;bit.angle=b[ix+8]*(Math.PI/180)
    bit.t=b[ix+9]+p*(63-b[ix+9])
    bit.alpha=alpha;bit.depth=depth*(1-off);bit.run=true;bit.floor=floor
    steam.push(bit)
    stats.disc++
   }
  }
  smokeDrawVis(smokeMainVis);smokeDrawVis(smokeEchoVis)
  let ridgeCount154=0
  if(ridge154)mistRidgeDraw154(now,(x,y,z,w,h,angle,phase,alpha)=>{
   const depth=(x-ex)*fx0+(y-ey)*fy+(z-ez)*fz
   if(depth<5200||depth>142000)return
   // Native depth first, then the installed soft-depth edge. Fade near the
   // ridges when the avatar comes out of the courtyard inspection area.
   alpha*=smooth76(depth,5200,9700)*(1-smooth76(depth,117000,142000))
   const bit=pool[steam.length]
   if(!bit||alpha<.003)return
   bit.x=x;bit.y=y;bit.z=z;bit.w=w;bit.h=h;bit.angle=angle;bit.t=clamp76(phase,0,63)
   bit.alpha=alpha;bit.depth=depth;bit.run=false;bit.floor=z-2.2*h
   steam.push(bit);ridgeCount154++
  })
  steam.sort(down)
  for(const b of steam){
   const first=Math.floor(b.t),part=b.t-first
   quad(fog,fogN++,b.x,b.y,b.z,b.w,b.h,b.angle,8,first,b.alpha,2*Number(b.run)+part,b.floor)
  }
  ice.flush(iceN);fog.flush(fogN)
  stats.ice=iceN;stats.clouds=steam.length-ridgeCount154;stats.quads=iceN+fogN-ridgeCount154;stats.ridge=ridgeCount154
  stats.peakIce=Math.max(iceN,stats.peakIce);stats.peakClouds=Math.max(stats.clouds,stats.peakClouds)
 }
 function prime(){
  for(const o of layers){o.mesh.visible=true;o.geo.setDrawRange(0,6)}
 }
 function dispose(){
  if(disabled)return
  disabled=true;reset()
  if(fx.snow75===signal)delete fx.snow75
  fx.skid104?.flyChips?.dispose()
  for(const item of layers){item.mesh.removeFromParent();item.geo.dispose();item.material.dispose()}
  for(const t of maps){t.dispose();t.image?.close?.()}
 }
 fx.snow75=signal
 return {reset,prime,dispose,update,stats,layers,setDepth(source){depthSource=source}}
}
export async function bindPowder76(fx,bytes,options={}){
 const {data,blocks}=unpackPowder76(bytes),maps=[]
 try{
  for(let i=0;i<blocks.length;i++)maps.push(await atlas76(blocks[i],sizes76[i]))
  return powderRuntime76(fx,data,maps,options)
 }catch(err){
  for(const t of maps){t.dispose();t.image?.close?.()}
  throw err
 }
}

