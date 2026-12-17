import * as T from 'three'
import {v,clamp} from './loader.js'

// A single reusable surface per source opacity channel. All coordinates are
// in centimetres in the same space as the original skeleton and contacts.
export function layers(fx,bank){
 const entries={}
 for(const [id,[width,height,gain,range]] of Object.entries(bank.data.f)){
  const mask=new T.DataTexture(bank.get(range),width,height,T.RedFormat)
  mask.wrapS=mask.wrapT=T.RepeatWrapping;mask.unpackAlignment=1
  mask.generateMipmaps=true;mask.minFilter=T.LinearMipmapLinearFilter;mask.magFilter=T.LinearFilter;mask.needsUpdate=true
  const mat=new T.ShaderMaterial({depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,transparent:true,toneMapped:false,
   uniforms:{mask:{value:mask},radiance:{value:gain},power:{value:id==='0'?1.26:1}},
   vertexShader:`attribute vec4 tint;
   varying vec4 energy; varying vec2 st;
   void main(){
    st=uv; energy=tint; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
   fragmentShader:`uniform sampler2D mask;
    uniform float radiance,power;
    varying vec4 energy; varying vec2 st;
    void main(){
     float a=pow(clamp(texture2D(mask,st).r*energy.a,0.,1.),power);
     gl_FragColor=vec4(energy.rgb*radiance,a);
    }`})
  mat.forceSinglePass=true
  const n=id==='3'?480:156,geo=new T.BufferGeometry()
  const indices=new Uint16Array(6*n)
  for(let j=0;j<n;j++)indices.set([4*j,4*j+1,4*j+2,4*j,4*j+2,4*j+3],j*6)
  geo.setIndex(new T.BufferAttribute(indices,1))
  for(let [name,stride]of [['position',3],['uv',2],['tint',4]])geo.setAttribute(name,new T.BufferAttribute(new Float32Array(stride*4*n),stride).setUsage(T.DynamicDrawUsage))
  const mesh=new T.Mesh(geo,mat)
  mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=451+Number(id)
  fx.root.add(mesh);entries[id]={n,geo,mesh,i:0,peak:0}
 }
 const batches=Object.values(entries)
 const eye=v(),right=v(),up=v(),across=v(),dx=v(),dy=v(),p0=v(),p1=v(),p2=v(),p3=v()
 function begin(){
  for(let b of batches)b.i=0
  const m=fx.s.camera.matrixWorld.elements
  eye.set(-m[14],m[12],m[13]);right.set(-m[2],m[0],m[1]);up.set(-m[6],m[4],m[5])
 }
 function quad(id,a,b,c,d,colA,fA,colB,fB,t){
  const batch=entries[id]
  if(!batch||batch.i>=batch.n||Math.max(fA,fB)<=.001)return
  const {position,uv,tint}=batch.geo.attributes,k=4*batch.i++
  position.setXYZ(k,a.x,a.y,a.z);position.setXYZ(k+1,b.x,b.y,b.z)
  position.setXYZ(k+2,c.x,c.y,c.z);position.setXYZ(k+3,d.x,d.y,d.z)
  for(let i=0;i<4;i++){
   const color=i<2?colA:colB
   tint.setXYZW(k+i,color.r,color.g,color.b,clamp(i<2?fA:fB))
   uv.setXY(k+i,t+(i<2?0:1),i===0||i===3?0:1)
  }
 }
 function line(id,a,b,x,y,c,f,c2=c,f2=f,t=0){
  across.subVectors(b,a).cross(dx.subVectors(eye,a)).normalize()
  p0.copy(a).addScaledVector(across,x);p1.copy(a).addScaledVector(across,-x)
  p2.copy(b).addScaledVector(across,-y);p3.copy(b).addScaledVector(across,y)
  quad(id,p0,p1,p2,p3,c,f,c2,f2,t)
 }
 function sprite(id,p,w,h,theta,col,a){
  const x=Math.cos(theta),y=Math.sin(theta)
  dx.copy(right).multiplyScalar(x*w).addScaledVector(up,y*w)
  dy.copy(up).multiplyScalar(x*h).addScaledVector(right,-y*h)
  p0.copy(p).sub(dx).add(dy);p1.copy(p).sub(dx).sub(dy)
  p2.copy(p).add(dx).sub(dy);p3.copy(p).add(dx).add(dy)
  quad(id,p0,p1,p2,p3,col,a,col,a,0)
 }
 function flush(){
  for(let b of batches){
   b.mesh.visible=b.i>0
   if(!b.i)continue
   b.peak=Math.max(b.peak,b.i)
   b.geo.setDrawRange(0,b.i*6)
   for(let a of Object.values(b.geo.attributes)){
    a.clearUpdateRanges();a.addUpdateRange(0,b.i*4*a.itemSize);a.needsUpdate=true
   }
  }
 }
 fx.surfaces=batches
 if(__TEST__)fx.lightLayers=entries
 return {begin,line,sprite,flush}
}
