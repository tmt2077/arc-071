import * as T from 'three'

// The exported BP uses two moving pressure/flow buffers. Keep an independent
// patch for each combatant, so a distant enemy cannot drag the player's wake.
// MPC_DynamicSDF: 4096 cm / 512 texels. Shifting the moving window copies
// the existing field; a ripple is never parented to a moving shoe.
const width=128,pixels=width*width,cell=.08,Hz=60
const speed=1.4,feedback=.84,divergence=1.1,brush=.4,input=.2
const step2=(speed/(Hz*cell))**2*divergence
const damp=feedback**(1/6)
const clamp=x=>Math.max(0,Math.min(1,x))
const byte=x=>Math.round(Math.max(0,Math.min(255,x)))

class Patch {
 constructor(index,image){
  this.index=index
  this.image=image
  this.a=new Float32Array(pixels)
  this.b=new Float32Array(pixels)
  this.tmp=new Float32Array(pixels)
  this.center=new T.Vector4()
  this.positions=new Map()
  this.reset()
 }
 reset(){
  this.positions.clear()
  this.a.fill(0);this.b.fill(0)
  this.center.set(0,0,1/(width*cell),0)
  this.x=this.z=NaN
  this.energy=0
  this.dirty=true
 }
 move(x,z){
  const i=Math.round(x/cell)-width/2,j=Math.round(z/cell)-width/2
  const dx=i-this.x,dz=j-this.z
  if(!dx&&!dz&&Number.isFinite(this.x))return
  if(this.energy>0){
   if(Math.abs(dx)>=width-4||Math.abs(dz)>=width-4)this.reset()
   else{
    // The outer texels are an absorbing guard band.
    const lo=Math.max(1,1-dx),hi=Math.min(width-1,width-1-dx)
    const y0=Math.max(1,1-dz),y1=Math.min(width-1,width-1-dz)
    const offset=dz*width+dx
    for(const field of [this.a,this.b]){
     const spare=this.tmp
     spare.fill(0)
     for(let y=y0;y<y1;y++){
      const d=y*width
      for(let p=d+lo;p<d+hi;p++)spare[p]=field[p+offset]
     }
     field.set(spare)
    }
    this.dirty=true
   }
  }
  this.x=i;this.z=j
  this.center.x=(i-.5)*cell;this.center.y=(j-.5)*cell
 }
 // A displaced volume has a trough and a returning lip. Equalizing the
 // integral keeps repeated landings from changing the mean water level.
 push(x,z,vx,vz,amount,radius){
  const cx=x/cell-this.x,cy=z/cell-this.z
  if(cx<1||cx>=width-1||cy<1||cy>=width-1)return
  const scale=cell/radius,extent=1.9/scale
  const x0=Math.max(1,Math.floor(cx-extent)),x1=Math.min(width-2,Math.ceil(cx+extent))
  const y0=Math.max(1,Math.floor(cy-extent)),y1=Math.min(width-2,Math.ceil(cy+extent))
  for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
   const dx=(i-cx)*scale,dz=(j-cy)*scale
   const along=dx*vx+dz*vz
   const d2=(dx*dx+dz*dz-.42*along*along)*3.8
   if(d2>8)continue
   this.b[j*width+i]+=amount*(1-d2+.88*along)*Math.exp(-d2)*input
  }
  this.energy=2.5
 }
 touch(id,x,z,amount,dt,radius,isTip=false){
  let rec=this.positions.get(id)
  if(!rec){this.positions.set(id,{x,z,amount});return}
  const dx=x-rec.x,dz=z-rec.z
  const dist=Math.sqrt(dx*dx+dz*dz)
  const wet=Math.max(rec.amount,amount)
  const limit=isTip?1.7:.96
  if(wet>.03&&dist<limit&&dt>0){
   const dir=1/Math.max(.021,dist)
   // Emit along the swept segment, not once at each display refresh.
   const entry=amount-rec.amount
   const steps=Math.max(1,Math.ceil(dist/(radius*.47)))
   const movement=Math.max(0,dist-(isTip?.21:.14)*dt)
   const force=(entry*(isTip?.104:.054)+wet*movement*(isTip?.34:.195))/steps
   if(Math.abs(force)>.00029)for(let i=0;i<steps;i++){
    const f=(i+.5)/steps
    this.push(rec.x+dx*f,rec.z+dz*f,dx*dir,dz*dir,force,radius)
   }
  }
  rec.x=x;rec.z=z;rec.amount=amount
 }
 sample(unit,c,ground,dt){
  if(!unit?.p||!unit.rig?.body.visible){
   this.positions.clear()
   return
  }
  this.move(unit.p.y*.01,-unit.p.x*.01)
  for(const k in unit.feet){
   const f=unit.feet[k]
   if(!f.a||!f.b)continue
   let x=.47*f.a.x+.53*f.b.x,y=.47*f.a.y+.53*f.b.y
   const depth=-(f.low114??0)-Math.min(f.a.z,f.b.z)
   // In the original pond the bed can be below the knee. Follow the
   // actual ankle/knee/hip chain to the waterline instead of sweeping
   // a copy of the toe along the surface as the foot swings underwater.
   if(depth>0&&unit.rig.pins){
    const pin=unit.rig.pins[k.replace('ball_','foot_')]
    const ankle=unit.rig.bones[Array.isArray(pin)?pin[0]:pin]
    for(let bone=ankle;bone?.parent?.isBone;bone=bone.parent){
     const lower=bone.matrixWorld.elements,upper=bone.parent.matrixWorld.elements
     if(lower[13]>0)break
     if(upper[13]<=0)continue
     const t=-lower[13]/(upper[13]-lower[13])
     const blend=clamp(depth/17)
     x+=(-lower[14]-(upper[14]-lower[14])*t-x)*blend
     y+=(lower[12]+(upper[12]-lower[12])*t-y)*blend
     break
    }
   }
   const wet=ground.surfaceAt(x,y)===2?clamp((depth+5)/17):0
   this.touch(k,y*.01,-x*.01,wet,dt,brush*(this.index?.65:.49))
  }
  if(this.index!==0)return
  const a=unit.action
  const staff=!!a?.tm&&c.destined?.activePose
  for(let i=0;i<2;i++){
   let tip
   if(staff)tip=c.destined.point(i?'fx_weapon_attack_wei':'fx_weapon_attack_tou')
   else if(a&&!i&&['Heavy','Light','Chain'].includes(a.name))tip=unit.rig.pin(a.name==='Heavy'?'a2':'a0')
   if(tip){
    const wet=ground.surfaceAt(tip.x,tip.y)===2?clamp((9-tip.z)/20):0
    this.touch(i,tip.y*.01,-tip.x*.01,wet,dt,brush*(a.name==='Heavy'?.83:.37),true)
   }else this.positions.delete(i)
  }
 }
 solve(steps){
  // Isotropic nine-point Laplacian with an absorbing outer band.
  if(this.energy<=0||steps<=0)return
  this.energy-=steps/Hz
  if(this.energy<=0){this.a.fill(0);this.b.fill(0);this.dirty=true;return}
  for(let q=0;q<steps;q++){
   const a=this.a,b=this.b
   for(let z=1;z<width-1;z++){
    const edgeZ=Math.min(z,width-1-z)
    for(let x=1,i=z*width+1;x<width-1;x++,i++){
     const h=a[i]
     const axial=a[i-1]+a[i+1]+a[i-width]+a[i+width]
     const corners=a[i-width-1]+a[i-width+1]+a[i+width-1]+a[i+width+1]
     const lap=(4*axial+corners-20*h)/6
     const edge=Math.max(0,1-.09*Math.min(edgeZ,x,width-1-x))
     const next=h+(h-b[i])*(damp-.39*edge*edge)+step2*lap
     b[i]=Math.max(-.055,Math.min(.055,next))*(1-.05*edge*edge)
    }
   }
   this.a=b;this.b=a
  }
  this.dirty=true
 }
 publish(){
  this.center.w=+(this.energy>0)
  if(!this.dirty)return false
  this.dirty=false
  const a=this.a,buf=this.image
  for(let z=1;z<width-1;z++){
   let to=4*(2*z*width+this.index*width+1)
   for(let x=1,i=z*width+1;x<width-1;x++,i++,to+=4){
    // The source surface (PS 136194, t20) uses 1:2:1 height differences.
    // Publish both axes once per tick instead of eight samples per pixel.
    const nw=a[i-width-1],ne=a[i-width+1],sw=a[i+width-1],se=a[i+width+1]
    buf[to]=byte(128+(nw+sw-ne-se+2*(a[i-1]-a[i+1]))*512)
    buf[to+1]=byte(128+(nw+ne-sw-se+2*(a[i-width]-a[i+width]))*512)
    buf[to+2]=byte(128+a[i]*2160)
    buf[to+3]=byte(Math.abs(a[i]-this.b[i])*7500)
   }
  }
  return true
 }
}
export function rippleField(ground){
 const image=new Uint8Array(2*pixels*4)
 const pair=[new Patch(0,image),new Patch(1,image)]
 const texture=new T.DataTexture(image,width*2,width,T.RGBAFormat)
 texture.minFilter=texture.magFilter=T.LinearFilter
 texture.needsUpdate=true
 let actor,clock=-1,carry=0
 return {
  uniforms:{texField:{value:texture},fieldA:{value:pair[0].center},fieldB:{value:pair[1].center}},
  update(c){
   if(!c)return
   let dt=c.time-clock
   if(actor!==c.p||dt<0||dt>.24){
    actor=c.p;carry=0;dt=0
    for(const patch of pair)patch.reset()
   }else if(!dt)return
   clock=c.time
   carry+=dt*Hz
   const steps=Math.min(12,Math.floor(carry+1e-5))
   carry=Math.max(0,carry-steps)
   let dirty=false
   for(const p of pair){
    p.sample(p.index?c.e:c.p,c,ground,dt)
    p.solve(steps)
    dirty=p.publish()||dirty
   }
   if(dirty)texture.needsUpdate=true
  },
  dispose(){texture.dispose()}
 }
}
