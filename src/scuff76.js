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
function layer76(maps,smoke,projection76){
 const count=slots76*(smoke?10:200)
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
export function powderRuntime76(fx,packets,maps,options={}){
 if(!(packets instanceof Int16Array)||packets.byteLength!==packetBytes76||maps.length!==7)throw RangeError('Invalid particle bank')
 const projection76=new T.Vector4(),ice=layer76(maps,false,projection76),fog=layer76(maps,true,projection76)
 const layers=[ice,fog]
 fx.root.add(ice.mesh,fog.mesh)
 const active=[],steam=[],pool=Array.from({length:slots76*10},()=>({}))
 const stats={launches:0,runs:0,foes:0,rejected:0,ice:0,clouds:0,quads:0,peakIce:0,peakClouds:0,live:0}
 const down=(a,b)=>b.depth-a.depth
 let now=-Infinity,disabled=false,iceN=0,fogN=0
 let ex,ey,ez,rx,ry,rz,ux,uy,uz,fx0,fy,fz
 let depthSource=options.depth??null
 function reset(){
  active.length=steam.length=0;now=-Infinity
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
  if(!active.length){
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
  steam.sort(down)
  for(const b of steam){
   const first=Math.floor(b.t),part=b.t-first
   quad(fog,fogN++,b.x,b.y,b.z,b.w,b.h,b.angle,8,first,b.alpha,2*Number(b.run)+part,b.floor)
  }
  ice.flush(iceN);fog.flush(fogN)
  stats.ice=iceN;stats.clouds=steam.length;stats.quads=iceN+fogN
  stats.peakIce=Math.max(iceN,stats.peakIce);stats.peakClouds=Math.max(steam.length,stats.peakClouds)
 }
 function prime(){
  for(const o of layers){o.mesh.visible=true;o.geo.setDrawRange(0,6)}
 }
 function dispose(){
  if(disabled)return
  disabled=true;reset()
  if(fx.snow75===signal)delete fx.snow75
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

