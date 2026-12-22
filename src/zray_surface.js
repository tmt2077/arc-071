import * as T from 'three'

// Phase 63. Native p and q, camera vectors, widths and distance are all cm.
// The caller resets entries[id].i in begin() and submits each batch in flush().
// No geometry, colors or temporary vectors are allocated while drawing marks.
const tau63=2*Math.PI
const rings63=new Float64Array(65*2)
for(let i=0;i<=64;i++){
 rings63[i*2]=Math.cos(tau63*i/64)
 rings63[i*2+1]=Math.sin(tau63*i/64)
}
function channel63(n){
 // UProceduralMeshComponent stores ToFColor(false) in the linear color stream.
 return n<=0?0:n>=1?1:Math.floor(n*255.999)/255
}
function ease63(t,a,b){
 const u=Math.max(0,Math.min(1,(t-a)/(b-a)))
 return u*u*(3-2*u)
}
export function surface63(entries,loss,eye,right,up,camera){
 const V=()=>new T.Vector3()
 const A=V(),B=V(),D=V(),N=V(),U=V(),H=V(),P=V(),Q=V(),R=V(),S=V(),F=V()
 const A0=V(),B0=V(),Z=V().set(0,0,1)
 let mem,red,green,blue,alpha,tail,age
 function frame(layer,p,q,r,s,a,b,phase,extra=0,u0=0,u1=1,v0=0,v1=1){
  const item=entries[layer]
  if(!item||item.i>=item.n){loss[layer]=(loss[layer]||0)+1;return -1}
  const {position,uv,tint,phase:time}=item.geo.attributes
  const j=4*item.i++
  position.setXYZ(j,p.x,p.y,p.z)
  position.setXYZ(j+1,q.x,q.y,q.z)
  position.setXYZ(j+2,r.x,r.y,r.z)
  position.setXYZ(j+3,s.x,s.y,s.z)
  uv.setXY(j,u0,v0);uv.setXY(j+1,u0,v1)
  uv.setXY(j+2,u1,v1);uv.setXY(j+3,u1,v0)
  const lo=channel63(a),hi=channel63(b)
  for(let k=0;k<4;k++){
   tint.setXYZW(j+k,red,green,blue,k<2?lo:hi)
   time.setXY(j+k,phase,extra)
  }
  return j
 }
 // Literal atlas UVs. The material applies its gate to the fractional
 // cell position, not to an interpolated frame index.
 function cells(layer){
  return layer===2||layer===7||layer===8||layer===13?8:layer===6||layer===12?4:1
 }
 function sheet(layer,a,b){
  const grid=cells(layer)
  const f=Math.min(1,Math.max(0,age))*(grid*grid-1),n=Math.floor(f),ratio=f-n
  for(let i=0;i<=1;i++){
   const gain=i?ratio:1-ratio
   if(gain<=.003)continue
   const id=n+i,x=(id%grid+.024)/grid,y=(Math.floor(id/grid)+.024)/grid
   frame(layer,P,Q,R,S,a*gain,b*gain,0,0,x,x+.952/grid,y,y+.952/grid)
  }
 }
 function corners(){
  P.copy(A).sub(H).add(U);Q.copy(A).sub(H).sub(U)
  R.copy(A).add(H).sub(U);S.copy(A).add(H).add(U)
 }
 function projectedDepth(){
  // The stage permutation has negative determinant. In stage coordinates
  // right cross up points forward. Read the actual camera vector when given.
  if(camera?.matrixWorld){
   const m=camera.matrixWorld.elements
   F.set(m[10],-m[8],-m[9])
  }else F.crossVectors(right,up)
  return N.subVectors(A,eye).dot(F)
 }
 function sprite(layer,w,h,angle,push=0,extra=0,flash=false){
  if(push)A.addScaledVector(N.subVectors(eye,A).normalize(),push)
  const radius=Math.max(w,h),depth=projectedDepth()
  const weight=layer===9?1:flash?ease63(depth,148,421):ease63(depth,Math.max(34,.39*radius),Math.max(143,1.63*radius))
  if(flash&&weight<=.001)return
  const x=Math.cos(angle),y=Math.sin(angle)
  H.copy(right).multiplyScalar(w*x).addScaledVector(up,w*y)
  U.copy(up).multiplyScalar(h*x).addScaledVector(right,-h*y)
  corners()
  const a=flash?Math.min(1,Math.max(0,alpha*weight)):alpha*weight
  if(cells(layer)>1)sheet(layer,a,a)
  else if(layer>=42)frame(layer,P,Q,R,S,a,a,flash?-age-20:age,extra)
  else frame(layer,P,Q,R,S,a,a,0)
 }
 function rim(w,push,code,spin,e){
  A.addScaledVector(N.subVectors(eye,A).normalize(),push)
  const inside=code>.5?.793:.72,outside=code>.5?.898:.96
  const x=Math.cos(spin),y=Math.sin(spin)
  H.copy(right).multiplyScalar(w*x).addScaledVector(up,w*y)
  U.copy(up).multiplyScalar(w*x).addScaledVector(right,-w*y)
  let prev=0,c=1,s=0
  for(let m=0;m<=64;m++){
   const x=rings63[2*m],y=rings63[2*m+1]
   D.copy(H).multiplyScalar(x).addScaledVector(U,y)
   S.copy(A).addScaledVector(D,inside)
   R.copy(A).addScaledVector(D,outside)
   const a=alpha*e.beamLimb(code,m)
   if(m>0){
    const j=frame(58,P,Q,R,S,prev,a,age)
    if(j>=0){
     const uv=entries[58].geo.attributes.uv
     uv.setXY(j,.5+.36*c,.5+.36*s);uv.setXY(j+1,.5+.48*c,.5+.48*s)
     uv.setXY(j+2,.5+.48*x,.5+.48*y);uv.setXY(j+3,.5+.36*x,.5+.36*y)
    }
   }
   P.copy(S);Q.copy(R);prev=a;c=x;s=y
  }
 }
 function stroke(layer,w,h,motion,fixed113){
  const length=D.subVectors(B,A).length()
  if(fixed113){
   if(length<1e-4)return
   D.multiplyScalar(1/length)
   H.crossVectors(D,Math.abs(D.z)<.995?Z:N.set(0,1,0)).normalize()
   U.crossVectors(D,H)
   red=channel63(red*.5);green=channel63(green*.5);blue=channel63(blue*.5)
   for(let pass=0;pass<3;pass++){
    N.copy(H)
    if(pass)N.multiplyScalar(pass===1?.5:-.5).addScaledVector(U,.8660254037844386)
    P.copy(A).addScaledVector(N,w);Q.copy(A).addScaledVector(N,-w)
    R.copy(B).addScaledVector(N,-h);S.copy(B).addScaledVector(N,h)
    frame(layer,P,Q,R,S,alpha,tail,age)
   }
   return
  }
  H.crossVectors(D,N.subVectors(eye,A)).normalize()
  if(layer>=43&&layer<=50){
   if(length<5)return
   // Native uses thirty points at squared positions, not a single wide
   // strip. The first 145 cm fade out toward the animated eye socket.
   const signed=motion===3&&layer>=45?-length:length
   let prev=0,opacity=alpha
   P.copy(A);Q.copy(A)
   for(let m=1;m<30;m++){
    const x=Math.fround(m/29),t=Math.fround(x*x)
    const width=(w+(h-w)*t)*Math.min(1,length*t/145)
    U.copy(A).addScaledVector(D,t)
    R.copy(U).addScaledVector(H,-width);S.copy(U).addScaledVector(H,width)
    const a=alpha+(tail-alpha)*t
    frame(layer,P,Q,R,S,opacity,a,age,signed,prev,t)
    P.copy(S);Q.copy(R);prev=t;opacity=a
   }
   return
  }
  P.copy(A).addScaledVector(H,w);Q.copy(A).addScaledVector(H,-w)
  R.copy(B).addScaledVector(H,-h);S.copy(B).addScaledVector(H,h)
  if(layer>=42)frame(layer,P,Q,R,S,alpha,tail,age)
  else if(cells(layer)>1)sheet(layer,alpha,tail)
  else frame(layer,P,Q,R,S,alpha,tail,0,0,age,age+1)
 }
 function linked(layer,index,w,h,start,end,e,safeFly){
  const ptr=e.beamEdges(index)
  if(!ptr)return false
  if(!mem||mem.buffer!==e.memory.buffer)mem=new Float32Array(e.memory.buffer)
  const k=ptr>>>2
  A0.fromArray(mem,k).multiplyScalar(w);B0.fromArray(mem,k+3).multiplyScalar(h)
  if(safeFly){
   // Constrain source joins to the adjacent segment's intermediate shape.
   // A miter crossing that segment's opposite edge makes a bright triangle.
   D.subVectors(B,A)
   const length=D.length()
   if(length<.025)return true
   D.multiplyScalar(1/length)
   for(const side of [A0,B0]){
    const travel=side.dot(D),cap=length*.21
    side.addScaledVector(D,Math.max(-cap,Math.min(cap,travel))-travel)
   }
   if(A0.dot(B0)<0)B0.multiplyScalar(-1)
  }
  P.copy(A).add(A0);Q.copy(A).sub(A0)
  R.copy(B).sub(B0);S.copy(B).add(B0)
  frame(layer,P,Q,R,S,alpha,tail,age,layer===60&&age<0?-2:-1,start,end)
  return true
 }
 return function mark63(raw,x,motion,foe,e){
  const k=raw[x]
  if(!((k>=30&&k<=74)||(k>=103&&k<=111)||k===116||
       k===120||k===121||(k>=136&&k<=144)||k===159))return false
  A.fromArray(raw,x+1);B.fromArray(raw,x+4)
  const w=raw[x+7],h=raw[x+8],z=raw[x+9],spin=raw[x+10]
  red=channel63(raw[x+11]);green=channel63(raw[x+12]);blue=channel63(raw[x+13])
  alpha=raw[x+14];tail=Math.max(0,Math.min(1,raw[x+15]));age=raw[x+16]
  if(k===58)rim(w,h,z,spin,e)
  else if(k===59&&motion===1&&age< -19)sprite(59,w,h,0,0,0,true)
  else if(k>=52&&k<=59)sprite(k,w,h,spin,k===54?10:0)
  else if(k<52)sprite(k-30,w,h,spin)
  else if(k===144)sprite(54,w,w,spin,h,z)
  else if(k===159)sprite(59,w,h,spin,z)
  else if(k===143)sprite(62,w,h,Math.atan2(-B.dot(right),B.dot(up)))
  else if(k===140){
   H.crossVectors(B,Z).normalize().multiplyScalar(w);U.copy(B).multiplyScalar(h)
   corners();frame(64,P,Q,R,S,alpha,alpha,age)
  }else if(k>=136&&k<=142)sprite(k===136?62:k===141?67:k===142?68:k-73,w,h,spin)
  else if((k!==111&&k!==120)||spin<=z||!linked(k-60,x/17,w,h,z,spin,e,motion===1&&k===111&&z!==113)){
   stroke(k-60,w,h,motion,k===111&&z===113)
  }
  return true
 }
}
