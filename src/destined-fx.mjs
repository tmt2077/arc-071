// A restricted interpreter for the CPU data compiled by vm_programs.py. No generated shaders.
const f=Math.fround, clamp=(x,a=0,b=1)=>Math.max(a,Math.min(x,b))
const scalar=(a,b,u)=>f(a+(b-a)*u)
const decode64=s=>Uint8Array.fromBase64?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const grids=new WeakMap(),samples=new WeakMap()
function fieldAt(field,x,y,z){
 let grid=grids.get(field)
 if(!grid){
  const raw=new Uint16Array(decode64(field.payload).buffer)
  grid=new Float32Array(raw.length)
  for(let i=0;i<raw.length;i++){
   const h=raw[i],e=(h>>10)&31,m=h&1023
   grid[i]=(h&32768?-1:1)*(e?2**(e-15)*(1+m/1024):m/16777216)
  }
  grids.set(field,grid)
 }
 const b=field.bounds,[sx,sy,sz]=field.size||[32,32,32]
 const u=(x-b[0])*sx/(b[3]-b[0])-.5,v=(y-b[1])*sy/(b[4]-b[1])-.5,w=(z-b[2])*sz/(b[5]-b[2])-.5
 const a=Math.floor(u),c=Math.floor(v),d=Math.floor(w),dx=u-a,dy=v-c,dz=w-d
 const out=[0,0,0]
 for(let i=0;i<8;i++){
  const ix=((a+(i&1))%sx+sx)%sx,iy=((c+(i>>1&1))%sy+sy)%sy,iz=((d+(i>>2))%sz+sz)%sz
  const index=4*(ix+sx*(iy+sy*iz))
  const weight=(i&1?dx:1-dx)*(i&2?dy:1-dy)*(i&4?dz:1-dz)
  for(let j=0;j<3;j++)out[j]+=weight*grid[index+j]
 }
 return out
}
function operation(op,a,b,c,random){
 switch(op){
  case 'add': return f(a+b)
  case 'sub': return f(a-b)
  case 'mul': return f(a*b)
  case 'mad': return f(a*b+c)
  case 'div': return b?f(a/b):0
  case 'rcp': return a?f(1/a):0
  case 'sqrt': return f(Math.sqrt(Math.max(0,a)))
  case 'rsq': return a>0?f(1/Math.sqrt(a)):0
  case 'neg': return -a
  case 'abs': return Math.abs(a)
  case 'min': case 'mini': return Math.min(a,b)
  case 'max': case 'maxi': return Math.max(a,b)
  case 'clamp': case 'clampi': return clamp(a,b,c)
  case 'select': return a?b:c
  case 'addi': return (a+b)|0
  case 'subi': return (a-b)|0
  case 'muli': return Math.imul(a,b)
  case 'divi': return b?(a/b)|0:0
  case 'cmpeq': case 'cmpeqi': return -(a===b)
  case 'cmpneq': case 'cmpneqi': return -(a!==b)
  case 'cmpgt': case 'cmpgti': return -(a>b)
  case 'cmplt': case 'cmplti': return -(a<b)
  case 'cmpge': case 'cmpgei': return -(a>=b)
  case 'cmple': case 'cmplei': return -(a<=b)
  case 'logic_or': return -!!(a||b)
  case 'logic_and': return -!!(a&&b)
  case 'logic_not': return -!a
  case 'f2i': return Math.trunc(a)
  case 'i2f': return f(a)
  case 'b2i': case 'b2f': return +!!a
  case 'f2b': case 'i2b': return -!!a
  case 'fmod': return b?f(a%b):0
  case 'random': return f(random()*a)
  case 'randomi': return Math.trunc(random()*a)
  case 'bit_lshift':return a<<b
  case 'bit_rshift':return a>>b
  case 'bit_or':return a|b
  case 'bit_and':return a&b
  case 'bit_xor':return a^b
  case 'frac':return f(a-Math.floor(a))
  case 'lerp':return scalar(a,b,c)
  case 'floor':return Math.floor(a)
  case 'trunc':return Math.trunc(a)
  case 'ceil':return Math.ceil(a)
  case 'step':return +(b>=a)
  case 'sin':return f(Math.sin(a))
  case 'cos':return f(Math.cos(a))
  case 'tan':return f(Math.tan(a))
  case 'acos':return f(Math.acos(clamp(a,-1,1)))
  case 'asin':return f(Math.asin(clamp(a,-1,1)))
  case 'atan2':return f(Math.atan2(a,b))
  case 'sign':return Math.sign(a)
  case 'pow':return a>1e-8?f(Math.pow(a,b)):0
  default:throw Error('Unsupported Niagara operation '+op)
 }
}
const caches=new WeakMap()
function memory(program){
 let v=caches.get(program)
 if(!v){
  const t=new Float64Array(Math.max(2048,...Object.keys(program.const).map(Number))+1)
  for(const k in program.const)t[k]=program.const[k]
  v={t,r:new Float64Array(program.regs)}
  caches.set(program,v)
 }
 return v
}
function prepare(program,state,ctx,N){
 const {t}=memory(program)
 t[0]=f(ctx.dt);t[4]=f(1/ctx.dt)
 if(program.base>=624){
  const offsets=program.base>=1248?[0,program.base/2]:[0]
  for(const a of offsets){
   t[a]=f(ctx.dt);t[a+4]=f(1/ctx.dt);t[a+8]=t[a+12]=t[a+28]=f(ctx.age);t[a+36]=ctx.tick
   for(let j=0;j<6;j++)for(let b=0;b<64;b+=20)t[a+80+j*64+b]=1
   t[a+476]=t[a+512]=t[a+532]=t[a+552]=t[a+560]=t[a+564]=t[a+568]=t[a+588]=t[a+612]=1
   t[a+592]=N;t[a+596]=ctx.spawned||0;t[a+600]=1;t[a+604]=f(ctx.age)
   const o=a?ctx.oldOrigin:ctx.origin
   t[a+480]=o?.x||0;t[a+484]=o?.y||0;t[a+488]=o?.z||0
   t[a+496]=ctx.vel?.x||0;t[a+500]=ctx.vel?.y||0;t[a+504]=ctx.vel?.z||0
  }
 }
 for(const [at,k,dfl]of program.params){
  const key=k.startsWith('PREV_')?k.slice(5):k
  t[at]=key==='Engine.ExecutionCount'?N:state[key]??ctx.user[key.toLowerCase()]??dfl
 }
}
function external(p,op,r,t,ctx){
 const [,name,key,args,dests]=op
 const val=i=>args[i]<0?t[~args[i]]:r[args[i]]
 const di=p.di[key]
 const set=(i,x)=>{if(dests[i]!==65535)r[dests[i]]=x}
 if(name==='GetFilteredSocketCount'||name==='GetFilteredBoneCount'){set(0,ctx.filteredCount??ctx.points.length);return}
 if(name==='GetParentBone'&&ctx.parents){set(0,ctx.parents[val(1)]);return}
 if(name==='GetFilteredSocket'||name==='GetFilteredBone'){set(0,val(1));return}
 if(name==='RandomFilteredBone'){set(0,Math.floor(ctx.random()*ctx.points.length));return}
 if(name==='SampleField'&&di?.field){
  const v=fieldAt(ctx.fields[di.field],val(0),val(1),val(2))
  set(0,f(v[0]));set(1,f(v[1]));set(2,f(v[2]));return
 }
 if(name==='GetSkinnedBoneDataWSInterpolated'||name==='GetSkinnedBoneDataWS'){
  const j=val(1),u=name==='GetSkinnedBoneDataWS'?1:val(2),curr=ctx.points[j],prev=ctx.prev[j]||curr
  if(!curr)throw Error('Missing filtered socket '+j)
  const rot=ctx.rotations?.[j]
  set(0,scalar(prev.x,curr.x,u));set(1,scalar(prev.y,curr.y,u));set(2,scalar(prev.z,curr.z,u))
  set(3,rot?.x??0);set(4,rot?.y??0);set(5,rot?.z??0);set(6,rot?.w??1)
  set(7,f((curr.x-prev.x)/ctx.dt));set(8,f((curr.y-prev.y)/ctx.dt));set(9,f((curr.z-prev.z)/ctx.dt))
  return
 }
 if(name==='Get'&&di?.colors){
  const color=di.colors[val(1)]
  if(!color)throw Error('Invalid color array index '+val(1))
  for(let j=0;j<dests.length;j++)set(j,color[j])
  return
 }
 if(name.startsWith('Sample')&&di?.lut){
  const width=dests.length,last=di.lut.length/width-1
  const at=clamp((val(0)-di.t0)*di.scale)*last,lo=Math.floor(at),hi=Math.min(last,lo+1)
  for(let j=0;j<width;j++)set(j,scalar(di.lut[lo*width+j],di.lut[hi*width+j],at-lo))
  return
 }
 throw Error('Unsupported Niagara interface '+name+' '+key)
}
function execute(program,previous,ctx,index){
 const {r,t}=memory(program)
 const out=Object.create(null)
 let message
 const value=i=>i<0?t[~i]:r[i]
 r.fill(0)
 for(let n=0;n<program.ops.length;n++){
  const op=program.ops[n],dst=op[1],a=op[2]
  switch(op[0]){
   case 'idx':r[dst]=index;break
   case 'acquire':if(!value(a))return null;r[dst]=index;break
   case 'acquire_id':r[dst]=(ctx.spawned||0)+index;r[a]=ctx.tick;break
   case 'eventOpen':
    message=value(a)?Object.create(null):null
    r[dst]=message?ctx.outbox.length:-1
    if(message)ctx.outbox.push(message)
    break
   case 'eventOut':if(message)message[dst]=value(a);break
   case 'eventIn':r[dst]=ctx.inbox[a];break
   case 'in':r[dst]=previous[a]??0;break
   case 'ext':r[dst]=ctx.engine[a]??ctx.user[a.toLowerCase()]??0;break
   case 'out':out[dst]=value(a);break
   case 'call':external(program,op,r,t,ctx);break
   default:r[dst]=operation(op[0],value(a),value(op[3]),value(op[4]),ctx.random)
  }
 }
 return out
}
function overrides(system,params){
 const u={...system.defaults}
 for(const v of params||[]){
  const k='user.'+v.Name.toLowerCase()
  if(v.ParamType.endsWith('_Float'))u[k]=v.FloatValue
  else if(v.ParamType.endsWith('_Int'))u[k]=v.IntValue
  else if(v.ParamType.endsWith('_Bool'))u[k]=-!!v.BoolValue
  else if(v.ParamType.endsWith('_Vector'))for(const axis of ['X','Y','Z'])u[k+'.'+axis.toLowerCase()]=v.VectorValue[axis]
 }
 return u
}
export function newNiagara(system,params,random=Math.random,fields={}){
 const particles=Object.create(null),spawned=Object.create(null),engine=Object.create(null)
 const ctx={tick:0,age:0,dt:0,points:[],prev:[],engine,user:overrides(system,params),random,fields}
 ctx.filteredCount=system.filteredCount;ctx.parents=system.parentIndices
 const names=Object.keys(system.emitters).sort((a,b)=>Number(!!system.emitters[a].receive)-Number(!!system.emitters[b].receive))
 let state=null
 for(const n of names){particles[n]=[];spawned[n]=0}
 return {particles,ctx,get state(){return state},step({points,dt,origin,rotations,stop=false,vel}){
  if(!(dt>0))return
  ctx.prev=ctx.points;ctx.points=points;ctx.dt=dt;ctx.oldOrigin=ctx.origin||origin;ctx.origin=origin;ctx.rotations=rotations;ctx.vel=vel
  engine['Engine.System.TickCount']=ctx.tick
  engine['Engine.System.Age']=ctx.age
  engine['Engine.Owner.ExecutionState']=stop?1:0
  engine['Engine.Owner.Velocity.X']=vel?.x??0
  engine['Engine.Owner.Velocity.Y']=vel?.y??0
  engine['Engine.Owner.Velocity.Z']=vel?.z??0
  ctx.user['user.gs_efxstop']=-stop
  for(const n of names){
   engine['Engine.'+n+'.NumParticles']=particles[n].length
   engine['Engine.'+n+'.SpawnCountScale']=1
  }
  engine['Engine.Owner.Scale.X']=engine['Engine.Owner.Scale.Y']=engine['Engine.Owner.Scale.Z']=engine['Engine.Owner.Rotation.W']=1
  if(state===null){prepare(system.init,{},ctx,1);state=execute(system.init,{},ctx,0)}
  prepare(system.tick,state,ctx,1);state=execute(system.tick,state,ctx,0)
  const events=Object.create(null)
  for(const n of names){
   const e=system.emitters[n],ps=particles[n]
   ctx.outbox=events[n]=[]
   ctx.spawned=spawned[n]
   prepare(e.update,state,ctx,ps.length)
   let keep=0
   for(let j=0;j<ps.length;j++){
    const a=execute(e.update,ps[j],ctx,j)
    if(a)ps[keep++]=a
   }
   ps.length=keep
   if(stop||state[n+'.ExecutionState']!==0)continue
   for(const k in state){
    if(!k.startsWith(n+'.')||!k.endsWith('.Count')||state[k]<=0)continue
    const count=state[k]
    state[n+'.SpawnInterval']=state[k.slice(0,-5)+'IntervalDt']??0
    state[n+'.InterpSpawnStartDt']=state[k.slice(0,-5)+'InterpStartDt']??0
    state[n+'.SpawnGroup']=state[k.slice(0,-5)+'SpawnGroup']??0
    prepare(e.spawn,state,ctx,count)
    for(let j=0;j<count;j++){
     const a=execute(e.spawn,{},ctx,j)
     if(a)ps.push(a)
    }
    spawned[n]+=count
   }
   if(e.receive){
    const h=e.receive,queue=events[h.source]
    const count=h.max?Math.min(h.max,queue.length):queue.length
    if(count>0){
     ctx.spawned=spawned[n]
     prepare(e.spawn,state,ctx,count*h.count);prepare(h.program,state,ctx,count*h.count)
     for(let i=0;i<count;i++){
      ctx.inbox=queue[i]
      for(let j=0;j<h.count;j++){
       const u=i*h.count+j
       const born=execute(e.spawn,{},ctx,u)
       if(!born)continue
       const a=execute(h.program,born,ctx,u)
       if(a)ps.push(a)
      }
     }
     spawned[n]+=count*h.count
    }
   }
  }
  ctx.tick++;ctx.age+=dt
 }}
}

function matches(cond,hasBuff,test){
 if(!cond?.Conditions?.length)return true
 if(test)return test(cond)===true
 const vals=[]
 for(const c of cond.Conditions){
  if(!c.DetectedElementType?.endsWith('::HasBuff')||!hasBuff)return false
  const v=hasBuff(c.BuffID)
  if(v==null)return false
  vals.push(c.bReverseCondition?!v:!!v)
 }
 const enabled=cond.ConditionalRelation?.endsWith('::Or')?vals.some(Boolean):vals.every(Boolean)
 return cond.IsReverseCondition?!enabled:enabled
}
function captured(source,time){
 let cache=samples.get(source)
 if(!cache){
  let off=0
  const tracks=source.tracks.map(([start,length])=>{
   const row={start,length,off};off+=length*8;return row
  })
  const values=new Int16Array(decode64(source.payload).buffer)
  if(values.length!==off)throw Error('Invalid measured particle track')
  cache={tracks,values};samples.set(source,cache)
 }
 const out=[],tick=time*source.hz
 for(const {start,length,off}of cache.tracks){
  if(tick<start)continue
  const at=(tick-start)%source.cycle
  if(at>=length)continue
  const index=Math.floor(at),a=off+index*8,b=index+1===length?a:a+8
  const value=k=>source.mul[k]*scalar(cache.values[a+k],cache.values[b+k],at-index)
  const before=index? a-8:a
  const d=k=>(cache.values[b+k]-cache.values[before+k])*source.mul[k]
  out.push({'Position.X':value(0),'Position.Y':value(1),'Position.Z':value(2),
   'SpriteSize.X':value(3),'SpriteSize.Y':value(4),SpriteRotation:value(5),'Color.A':value(6),CameraOffset:value(7),
   'Color.R':source.rgb[0],'Color.G':source.rgb[1],'Color.B':source.rgb[2],
   'Velocity.X':d(0),'Velocity.Y':d(1),'Velocity.Z':d(2)})
 }
 return out
}
// The full-rate WARP snapshots use sorted, sparsely retained samples per particle.
// Clock positions on each track remain integral 1/hz ticks.
function oneShot(source,time){
 const stride=1+source.k.length
 let cache=samples.get(source)
 if(!cache){
  let off=0
  const tracks=source.tracks.map(([start,length,count])=>{
   const row={start,length,off,count};off+=count*stride;return row
  })
  const values=new Int16Array(decode64(source.payload).buffer)
  if(values.length!==off)throw Error('Invalid one-shot track length')
  cache={tracks,values};samples.set(source,cache)
 }
 const out=[],tick=time*source.hz,buf=cache.values
 for(const {start,length,off,count}of cache.tracks){
  const at=tick-start
  if(at<0||at>=length)continue
  let lo=0,hi=count
  while(hi-lo>1){
   const mid=lo+hi>>1
   if(buf[off+mid*stride]<=at)lo=mid;else hi=mid
  }
  const a=off+lo*stride,b=hi<count?a+stride:a,u=a===b?0:(at-buf[a])/(buf[b]-buf[a])
  const p=Object.assign(Object.create(null),source.c)
  for(let j=0;j<source.k.length;j++)p[source.k[j]]=source.mul[j]*scalar(buf[a+1+j],buf[b+1+j],u)
  out.push(p)
 }
 return out
}
function batch(T,root,atlas,layer,tile,limit){
 const geo=new T.BufferGeometry()
 const pos=new T.BufferAttribute(new Float32Array(limit*12),3).setUsage(T.DynamicDrawUsage)
 const uv=new T.BufferAttribute(new Float32Array(limit*8),2).setUsage(T.DynamicDrawUsage)
 const indices=[]
 for(let i=0;i<limit;i++){const j=i*4;indices.push(j,j+1,j+2,j+2,j+1,j+3)}
 geo.setAttribute('position',pos);geo.setAttribute('uv',uv);geo.setIndex(indices)
 geo.setDrawRange(0,0)
 // Mirrors the map + transparent, double-sided Basic family already registered by fx.ribbon.
 const mat=new T.MeshBasicMaterial({map:atlas,transparent:true,depthWrite:false,side:T.DoubleSide,
  blending:layer.blend==='BLEND_Additive'?T.AdditiveBlending:T.NormalBlending})
 const mesh=new T.Mesh(geo,mat)
 mesh.visible=false;mesh.frustumCulled=false;mesh.name=layer.material.split('/').pop()
 root.add(mesh)
 function tex(i,u,v){uv.setXY(i,tile[0]+tile[2]*clamp(u),tile[1]+tile[3]*clamp(v))}
 function finish(n,p,ribbon){
  mesh.visible=n>0
  if(!n)return
  const color=ribbon?'Initial.Color.':'Color.'
  mat.color.setRGB(p[color+'R']??1,p[color+'G']??1,p[color+'B']??1).multiplyScalar(layer.brightness)
  const alpha=(p[color+'A']??1)*layer.opacity
  if(alpha>1&&layer.blend==='BLEND_Additive')mat.color.multiplyScalar(alpha)
  mat.opacity=clamp(alpha)
  geo.setDrawRange(0,6*n)
  pos.needsUpdate=uv.needsUpdate=true
 }
 function ribbon(ps,count,camera){
  const tails=new Map()
  let n=0
  const cameraAxes=camera?.matrixWorld?.elements
  const v1=new T.Vector3(),v2=new T.Vector3()
  const tiling=layer.uv?.DistributionMode?.endsWith('::TiledOverRibbonLength')?layer.uv.TilingLength:0
  function pair(i,a,b,direction,u){
   const x=a['Position.X'],y=a['Position.Y'],z=a['Position.Z'],h=.5*a.RibbonWidth
   let dx=a['RibbonFacing.X']*h,dy=a['RibbonFacing.Y']*h,dz=a['RibbonFacing.Z']*h
   if(!Number.isFinite(dx)&&cameraAxes){
    const m=cameraAxes
    v1.set(b['Position.X']-x,b['Position.Y']-y,b['Position.Z']-z).multiplyScalar(direction)
    v2.set(-m[14]-x,m[12]-y,m[13]-z)
    v1.cross(v2).normalize().multiplyScalar(h)
    dx=v1.x;dy=v1.y;dz=v1.z
   }
   pos.setXYZ(i,x+dx,y+dy,z+dz);pos.setXYZ(i+1,x-dx,y-dy,z-dz)
   const old=a['RibbonV0RangeOverride.Y']>a['RibbonV0RangeOverride.X']
   const v=old?a['RibbonV0RangeOverride.X']:0
   const w=old?a['RibbonV0RangeOverride.Y']:1
   tex(i,u,v);tex(i+1,u,w)
  }
  const points=ps[0].RibbonLinkOrder!=null?ps.slice().sort((a,b)=>a.RibbonLinkOrder-b.RibbonLinkOrder):ps
  for(const a of points){
   const id=(a['RibbonID.A']??0)+'#'+(a['RibbonID.B']??0),head=tails.get(id)
   let u=tiling?0:a.NormalizedAge
   if(head){
    const prev=head.p
    if(tiling)u=(head.u+Math.hypot(a['Position.X']-prev['Position.X'],a['Position.Y']-prev['Position.Y'],a['Position.Z']-prev['Position.Z'])/tiling)%1
    pair(4*n,prev,a,1,head.u);pair(4*n+2,a,prev,-1,u);n++
   }
   tails.set(id,{p:a,u})
  }
  finish(n,ps[0],true)
  return n
 }
 function sprite(ps,camera,origin,scale,local,rotation){
  if(!camera?.matrixWorld){mesh.visible=false;return 0}
  const m=camera.matrixWorld.elements
  const cameraRight=[-m[2],m[0],m[1]],cameraUp=[-m[6],m[4],m[5]]
  const xyz=new T.Vector3(),axis=new T.Vector3(),face=new T.Vector3(),horiz=new T.Vector3()
  const vector=(v,p,name)=>{
   v.set(p[name+'.X']??0,p[name+'.Y']??0,p[name+'.Z']??0)
   if(rotation)v.applyQuaternion(rotation)
   return v
  }
  let n=0
  let red=0,green=0,blue=0,alpha=0
  for(const p of ps){
   let right=cameraRight,up=cameraUp
   let a=(p.SpriteRotation||0)*Math.PI/180
   const velocity=layer.align?.endsWith('::VelocityAligned')
   const custom=layer.align?.endsWith('::CustomAlignment')
   if(velocity||custom)vector(axis,p,velocity?'Velocity':'SpriteAlignment')
   if(layer.facing?.endsWith('::CustomFacingVector')&&vector(face,p,'SpriteFacing').lengthSq()>0){
    if(!velocity&&!custom)axis.fromArray(cameraUp)
    horiz.crossVectors(axis,face).normalize()
    if(horiz.lengthSq()>0){
     right=horiz.toArray();up=axis.crossVectors(face,horiz).normalize().toArray()
    }
   }else if(velocity||custom){
    const projected=v=>axis.x*v[0]+axis.y*v[1]+axis.z*v[2]
    const x=projected(right),y=projected(up)
    if(Math.hypot(x,y)>0)a=Math.atan2(-x,y)
   }
   const c=Math.cos(a),s=Math.sin(a)
   const width=.5*p['SpriteSize.X']*(scale?.X??1),height=.5*p['SpriteSize.Y']*(scale?.Y??1)
   if(!Number.isFinite(width)||!Number.isFinite(height)||!width||!height)continue
   xyz.set(p['Position.X'],p['Position.Y'],p['Position.Z'])
   if(local&&scale)xyz.multiply(scale.isVector3?scale:axis.set(scale.X??1,scale.Y??1,scale.Z??1))
   if(rotation)xyz.applyQuaternion(rotation)
   if(local)xyz.add(origin)
   let {x,y,z}=xyz
   if(p.CameraOffset){
    const ox=-m[14]-x,oy=m[12]-y,oz=m[13]-z,norm=Math.hypot(ox,oy,oz)
    if(norm>0){x+=ox*p.CameraOffset/norm;y+=oy*p.CameraOffset/norm;z+=oz*p.CameraOffset/norm}
   }
   const cols=layer.sub?.X||1,rows=layer.sub?.Y||1
   const frame=clamp(Math.floor(p.SubImageIndex||0),0,cols*rows-1)
   for(let j=0;j<4;j++){
    const u=j%2,v=j>>1,h=width*(2*u-1),l=height*(1-2*v),dx=c*h-s*l,dy=s*h+c*l
    pos.setXYZ(4*n+j,x+right[0]*dx+up[0]*dy,y+right[1]*dx+up[1]*dy,z+right[2]*dx+up[2]*dy)
    tex(4*n+j,((frame%cols)+u)/cols,(Math.floor(frame/cols)+v)/rows)
   }
   red+=p['Color.R']??1;green+=p['Color.G']??1;blue+=p['Color.B']??1;alpha+=p['Color.A']??1
   n++
  }
  finish(n,n?{'Color.R':red/n,'Color.G':green/n,'Color.B':blue/n,'Color.A':alpha/n}:null,false)
  return n
 }
 return {limit,ribbon,sprite,hide(){mesh.visible=false},dispose(){root.remove(mesh);geo.dispose();mat.dispose()}}
}
export function createDestinedFX({T,root,camera,data,atlas,resolve,hasBuff,testCondition,onEvent,resolveRotation,ground,surfaceAt,waterZ=0,random=Math.random,maxDrawsPerEmitter=12}){
 if(data.version!==1||!atlas||!root||!T||!resolve)throw Error('Destined FX requires Three, world, source data, atlas and socket resolver')
 // Data textures and image textures must both expose the same top-left atlas origin.
 atlas.flipY=false
 atlas.minFilter=T.LinearFilter;atlas.magFilter=T.LinearFilter;atlas.generateMipmaps=false;atlas.needsUpdate=true
 const keys=new Map(Object.keys(data.actions).map(k=>[k.toLowerCase(),k]))
 const stats={started:0,notifies:0,unmapped:0,missingSocket:0,blocked:0,particles:0,quads:0,active:0}
 const live=[],bursts=[],pool=new Map(),all=new Set(),seen=new Set(),buffVisuals=new Map(),buffEdges=new Set()
 let action=null,lastToken=null,disposed=false,frameBuffs=null,lastMotionTime=0
 const enabled=id=>frameBuffs?.has?.(id)??(Array.isArray(frameBuffs)?frameBuffs.includes(id):frameBuffs?!!frameBuffs[id]:hasBuff?.(id))
 function point(name,time){
  const p=resolve(name,time)
  if(!p||![p.x,p.y,p.z].every(Number.isFinite))return null
  return new T.Vector3(p.x,p.y,p.z)
 }
 function release(b){
  b.hide()
  let idle=pool.get(b.key)
  if(!idle)pool.set(b.key,idle=[])
  idle.push(b)
 }
 function obtain(layer,count){
  const key=layer.material+'#'+layer.tile+'#'+layer.facing+'#'+layer.align+'#'+layer.sub?.X+'#'+layer.sub?.Y
  const idle=pool.get(key)||[]
  const i=idle.findIndex(b=>b.limit>=count)
  if(i>=0)return idle.splice(i,1)[0]
  const b=batch(T,root,atlas,layer,data.tiles[layer.tile],Math.max(1,2**Math.ceil(Math.log2(count))))
  b.key=key;all.add(b);return b
 }
 function drop(v){for(const b of v.draws.values())release(b);v.draws.clear()}
 function removeWhere(test){
  for(const states of [live,bursts])for(let i=states.length-1;i>=0;i--){
   if(!test(states[i]))continue
   drop(states[i]);states.splice(i,1)
  }
 }
 function resetAction(){
  // A detached puff at the end of a stride lives past a wrap of the walk loop.
  removeWhere(s=>!s.event.buff&&!(s.layers&&s.event.props?.routeGround))
  action=lastToken=null;seen.clear()
  stats.particles=stats.quads=stats.active=stats.burstLayers=0
 }
 function reset(){
  resetAction()
  removeWhere(()=>true);buffEdges.clear()
  for(const b of buffVisuals.values())drop(b)
  buffVisuals.clear();stats.buffLayers=0
 }
 function updateBuffs(t,dt){
  stats.buffLayers=0
  for(const [id,rule] of Object.entries(data.buffBursts||{})){
   if(!enabled(+id)){
    if(buffEdges.delete(id))removeWhere(v=>v.event.buff===+id)
    continue
   }
   if(buffEdges.has(id))continue
   buffEdges.add(id)
   // A display DBC is triggered only on the actual buff edge. Changing a montage
   // section or entering the charge loop does not trigger it again.
   begin({buff:+id,type:'FUStBuffDispDesc',source:rule.dbc,n:rule.row,asset:rule.asset,
    props:{SocketName:rule.socket,Attached:true}},t,Infinity,t)
  }
  for(const [id,rule]of Object.entries(data.buffs||{})){
   let state=buffVisuals.get(id)
   const isOn=enabled(+id)
   if(!isOn){
    if(state){drop(state);buffVisuals.delete(id)}
    continue
   }
   if(!state){
    state={age:0,draws:new Map()}
    buffVisuals.set(id,state)
   }
   const origin=point(rule.socket,t)
   if(!origin){drop(state);stats.missingSocket++;continue}
   for(const b of state.draws.values())b.hide()
   for(const stage of data.captures[rule.asset]){
    const ps=captured(stage.source,state.age)
    stats.particles+=ps.length
    if(!ps.length)continue
    drawSamples(state,stage,ps,origin,null,resolveRotation?.(rule.socket,t))
    stats.buffLayers++
   }
   state.age+=dt
  }
 }
 function drawSamples(state,stage,ps,origin,scale,rotation){
  // The existing WebGPU family does not accept vertex colors. Isolate small
  // groups by alpha and energy. Infinity keeps a separate draw per sprite.
  const size=Math.max(1,Math.ceil(ps.length/Math.max(1,maxDrawsPerEmitter)))
  if(size>1)ps.sort((a,b)=>a['Color.A']-b['Color.A']||a['Color.R']-b['Color.R'])
  for(let i=0;i<ps.length;i+=size){
   const group=ps.slice(i,i+size)
   const k=(stage.renderer??stage.emitter)+'#'+i/size
   let b=state.draws.get(k)
   if(!b||b.limit<group.length){
    if(b)release(b)
    b=obtain(stage.layer,group.length);state.draws.set(k,b)
   }
   stats.quads+=b.sprite(group,camera,origin,scale,true,rotation)
  }
 }
 function rotationOf(p,t){
  if(p.routeGround)return undefined
  const socket=p.SocketName&&p.SocketName!=='None'?p.SocketName:'root'
  const rot=resolveRotation?.(socket,t)?.clone()
  const o=p.RotationOffset
  if(!o)return rot
  const rad=Math.PI/180
  const local=new T.Quaternion().setFromEuler(new T.Euler(-(o.Roll||0)*rad,-(o.Pitch||0)*rad,(o.Yaw||0)*rad,'ZYX'))
  return rot?rot.multiply(local):local
 }
 function updateBursts(t,dt){
  stats.burstLayers=0
  for(let i=bursts.length-1;i>=0;i--){
   const b=bursts[i],p=b.event.props
   for(const draw of b.draws.values())draw.hide()
   if(b.age>=b.duration){drop(b);bursts.splice(i,1);continue}
   const attached=p.Attached&&!(t>=b.end&&p.DetachOnEndDispStageBegin)
   if(attached){b.pos=originOf(b.event,t);b.rot=rotationOf(p,t)}
   if(!b.pos){drop(b);bursts.splice(i,1);stats.missingSocket++;continue}
   for(const layer of b.layers){
    const source=data.trajectories[layer.source]
    if(b.age>=source.duration)continue
    const ps=oneShot(source,b.age)
    if(!ps.length)continue
    const anchored=layer.local
    drawSamples(b,layer,ps,anchored?b.pos:b.origin,p.Scale,anchored?b.rot:b.rotation)
    stats.particles+=ps.length;stats.burstLayers++
    if(b.event.buff)stats.buffLayers++
   }
   b.age+=dt
  }
 }
 function originOf(event,t){
  const p=event.props
  const name=p.SocketName&&p.SocketName!=='None'?p.SocketName:'root'
  const position=p.routeGround?p.routeGround.clone():point(name,t)
  if(!position)return null
  if(p.LocationOffset){
   const d=p.LocationOffset,offset=new T.Vector3(d.X,d.Y,d.Z)
   if(p.offsetInLocaSpace&&!p.routeGround){
    const rot=resolveRotation?.(name,t)
    if(!rot)return null
    offset.applyQuaternion(rot)
   }
   position.add(offset)
  }
  if(!p.routeGround&&p.SnapGround&&ground){const z=ground(position.x,position.y);if(Number.isFinite(z))position.z=z}
  return position
 }
 function groundCue(e,t,surface,gait){
  if(!data.routes||!ground||e.asset)return e
  const step=e.type.includes('FootStep'),hit=e.type.endsWith('PlayAtkFXOnGround')
  if(!step&&!hit)return e
  const r=data.routes
  const right=e.type.endsWith('_FootR')||e.props.FootStepType?.endsWith('::RightFoot')
  const name=step?r.footBones[+!!right]:e.props.SocketName
  if(!name||name==='None')return e
  const pointOfContact=point(name,t)
  if(!pointOfContact)return e
  const {x,y,z}=pointOfContact
  // A dry bank can be within staff reach while the actor stands in water.
  // For water use the actual contact sample, including an empty bank result.
  const material=surfaceAt?.(x,y,z)??(surfaceAt&&surface===2?null:surface)
  if(!Number.isInteger(material))return e
  const floorZ=ground(x,y)
  if(!Number.isFinite(floorZ))return e
  // The marsh's visible plane is at z=0 cm. The playable bed is below it.
  // DBC offsets remain in originOf, applied once after contact placement.
  const groundZ=material===2&&Number.isFinite(waterZ)?waterZ:floorZ
  if(hit&&e.props.LineTraceHeight>0&&Math.abs(z-groundZ)>e.props.LineTraceHeight)return e
  const foot=r.footsteps[material],row=r.ground[material]?.[e.props.SkillEffectID]
  // Combat poses clear locomotion to Idle, but have their own GSFootStep.
  // Only row 1002 has this bridge. Do not infer a speed, add markers or
  // choose among different DBCs when an authored table distinguishes gaits.
  const waterStep=step&&gait==='Idle'&&material===2&&foot?.id===1002&&
   foot.Walk&&foot.Walk===foot.Run&&foot.Walk===foot.Rush
  const dbc=step?(waterStep?foot.Walk:foot?.[gait]):row?.key
  const v=r.dbcs[dbc]
  if(!v)return e
  pointOfContact.z=groundZ
  return {...e,asset:v.asset,surface:material,dbc,tableRow:step?foot.id:row.id,
   props:{...e.props,...v.props,SocketName:name,routeGround:pointOfContact}}
 }
 function begin(e,at,end,t,surface,gait){
  if(!matches(e.props?.Condition,enabled,testCondition)||e.chance!=null&&e.chance<1&&random()>=e.chance){stats.blocked++;return}
  e=groundCue(e,t,surface,gait)
  stats.notifies++;onEvent?.(e)
  const sys=data.systems[e.asset],layers=data.bursts?.[e.asset]?.filter(s=>data.trajectories?.[s.source])
  if(!sys&&!layers?.length){stats.unmapped++;return}
  const origin=originOf(e,t)
  if(!origin){stats.missingSocket++;return}
  if(layers?.length){
   const duration=Math.max(...layers.map(s=>data.trajectories[s.source].duration))
   const rotation=rotationOf(e.props,t)
   bursts.push({event:e,end,age:0,layers,duration,origin,pos:origin,rotation,rot:rotation,draws:new Map()})
  }
  if(sys){
   const sockets=sys.bones?.length?sys.bones:e.props.OverrideSKMSockets||[]
   live.push({event:e,at,end,sys,sockets,draws:new Map(),origin,sim:newNiagara(sys,e.props.customParams,random,data.fields)})
  }
  stats.started++
 }
 function update({key,t,prev,dt,token,buffs,surface,gait}){
  if(disposed)throw Error('Destined FX has already been disposed')
  if(!key||!Number.isFinite(t)){reset();return stats}
  if(!(dt>0))return stats
  key=keys.get(key.toLowerCase())||key
  frameBuffs=buffs
  const cues=data.actions[key]||[]
  // A fixed step may cross a final authored foot sync and the wrap in one
  // tick. Visit that marker on the outgoing cycle before clearing its seen
  // set. Never replay a montage, a seek, a previous pose or an entire cycle.
  if(key===action&&token!==lastToken&&prev<0&&t<lastMotionTime&&surface===2&&
   (gait==='Walk'||gait==='Run'||gait==='Rush')){
   for(let i=0;i<cues.length;i++){
    const e=cues[i]
    if(seen.has(i)||e.from!=='AuthoredSyncMarkers'||!e.type.includes('FootStep')||e.d)continue
    const at=e.t+(e.offset||0)
    if(at>lastMotionTime&&at<=lastMotionTime+dt+1e-6)begin(e,at,Infinity,t,surface,gait)
   }
  }
  lastMotionTime=t
  if(key!==action||token!==lastToken||t<prev){resetAction();action=key;lastToken=token}
  for(let i=0;i<cues.length;i++){
   if(seen.has(i))continue
   const e=cues[i],a=Math.max(0,e.t+(e.offset||0)),end=e.d>0?e.t+e.d+(e.endOffset||0):Infinity
   if(t<a)continue
   seen.add(i)
   if(e.d>0&&t>=end)continue
   if(!e.d&&Number.isFinite(prev)&&a<prev&&prev<=t)continue
   begin(e,a,end,t,surface,gait)
  }
  stats.particles=stats.quads=0
  updateBuffs(t,dt)
  updateBursts(t,dt)
  for(let j=live.length-1;j>=0;j--){
   const h=live[j],stop=t>=h.end,p=h.event.props
   const points=stop?h.sim.ctx.points:h.sockets.map(s=>point(s,t))
   let origin=h.origin
   if(p.Attached&&!(stop&&p.DetachOnEndDispStageBegin))origin=originOf(h.event,t)
   if(points.some(x=>!x)||!origin){drop(h);live.splice(j,1);stats.missingSocket++;continue}
   const vel=origin.clone().sub(h.origin).multiplyScalar(1/dt)
   const rotations=resolveRotation?h.sockets.map(s=>resolveRotation(s,t)):undefined
   h.sim.step({points,dt,stop,origin,vel,rotations})
   h.origin=origin
   let active=0
   for(const [name,ps]of Object.entries(h.sim.particles)){
    const emitter=h.sys.emitters[name]
    active+=ps.length
    for(const layer of emitter.layers){
     let b=h.draws.get(layer)
     if(!ps.length){b?.hide();continue}
     if(h.event.buff)stats.buffLayers++
     if(!b||ps.length>b.limit){
      if(b)release(b)
      b=obtain(layer,ps.length);h.draws.set(layer,b)
     }
     stats.quads+=layer.kind==='Ribbon'?b.ribbon(ps,points.length,camera):b.sprite(ps,camera,origin,p.Scale,emitter.local,emitter.local?rotationOf(p,t):null)
    }
   }
   stats.particles+=active
   if(!active&&(stop||Object.keys(h.sys.emitters).every(k=>h.sim.state[k+'.ExecutionState']>=2))){
    drop(h);live.splice(j,1)
   }
  }
  stats.active=live.length+buffVisuals.size+bursts.length
  return stats
 }
 function dispose(){if(disposed)return;reset();for(const b of all)b.dispose();pool.clear();all.clear();disposed=true}
 return {update,reset,dispose,stats}
}
export async function loadDestinedFX(options,url){
 const base=new URL(url,globalThis.location?.href)
 const [data,atlas]=await Promise.all([
  fetch(new URL('play.json',base)).then(r=>{if(!r.ok)throw Error('Cannot load effect cues');return r.json()}),
  new options.T.TextureLoader().loadAsync(new URL('atlas.png',base).href)
 ])
 const fx=createDestinedFX({...options,data,atlas}),dispose=fx.dispose
 fx.dispose=()=>{dispose();atlas.dispose()}
 return fx
}
