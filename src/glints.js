import * as T from 'three'
import {v,clamp} from './loader.js'

// Preserve the profile of the supplied trail along the discharge. Coverage is
// prefiltered only across its width. Adjacent segments share the luminous spine.
const filament=`
 vec2 q=abs(2.*st-1.);
 float x=q.y;
 float footprint=clamp(fwidth(st.y)*1.32,.006,.84);
 float core=.108;
 float gamma=core*inversesqrt(core*core+footprint*footprint*.27);
 float beam=gamma*exp2(-x*x*gamma*gamma/(core*core));
 float point=1.-smoothstep(.39,.75,x);
 float fall=exp2(-5.53*x)*point;
 float veil=exp2(-2.82*x)*(1.-smoothstep(.52,.99,x));
 float glint=.73+.4*filigree;
 vec3 inner=mix(tone,vec3(1.,.672,.439),.53);
 vec3 radianceProfile=(inner*beam*1.82+(fall*.68+.092*veil)*tone)*glint;
`

// A single reusable surface per source opacity channel. All coordinates are
// in centimetres in the same space as the original skeleton and contacts.
export function layers(fx,bank){
 const entries={},loss={}
 const book={...bank.data.f,41:bank.data.f[11]}
 const sheets=bank.data.beamMaps
 book[42]=[...sheets[0].slice(0,2),1,sheets[0][2]]
 const aux={}
 for(const [i,key] of ['partner','distortion','shimmer'].entries()){
  const [w,h,range]=sheets[i+1]
  const tex=new T.DataTexture(bank.get(range),w,h,T.RedFormat)
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.unpackAlignment=1
  tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true
  aux[key]={value:tex}
 }
 for(const [id,[width,height,gain,range]] of Object.entries(book)){
  const mask=new T.DataTexture(bank.get(range),width,height,T.RedFormat)
  mask.wrapS=mask.wrapT=T.RepeatWrapping;mask.unpackAlignment=1
  mask.generateMipmaps=true;mask.minFilter=T.LinearMipmapLinearFilter;mask.magFilter=T.LinearFilter;mask.needsUpdate=true
  const cells=id==='12'?4:id==='13'||id==='2'?8:1
  const mat=new T.ShaderMaterial({depthTest:true,depthWrite:false,blending:id==='2'?T.NormalBlending:T.AdditiveBlending,side:T.DoubleSide,transparent:true,toneMapped:false,
   uniforms:{...(id==='42'?aux:{}),cells:{value:cells},mask:{value:mask},radiance:{value:gain},power:{value:id==='0'?1.26:1}},
   vertexShader:`attribute vec4 tint;
   attribute vec2 phase;
   varying vec4 energy; varying vec2 st; varying vec2 stepData; varying float along;
   void main(){
    st=uv; energy=tint; stepData=phase;
    vec4 p=modelViewMatrix*vec4(position,1.);
    along=-p.z;
    gl_Position=projectionMatrix*p;
   }`,
   fragmentShader:`uniform sampler2D mask;
    ${id==='42'?'uniform sampler2D partner,distortion,shimmer;':''}
    uniform float radiance,power,cells;
    varying vec4 energy; varying vec2 st; varying vec2 stepData; varying float along;
    vec2 inside(float frame){
     vec2 tile=vec2(mod(frame,cells),floor(frame/cells));
     return (tile+mix(vec2(.024),vec2(.976),st))/cells;
    }
    void main(){
     ${id==='42'?`
     float t=stepData.x;
     vec2 cell=vec2(st.x*3.,st.y);
     float slopeA=texture2D(distortion,vec2(st.x-t*2.5,st.y)).r;
     float slopeB=texture2D(shimmer,vec2(st.x-t*2.,st.y+t*.1)).r;
     float w=(slopeA+slopeB-.805);
     float crossSection=st.y+w*.1;
     float strand=texture2D(mask,vec2(cell.x-t*2.5,crossSection)).r;
     float trail=texture2D(partner,vec2(cell.x-t*5.,st.y+w*.01)).r;
     float xy=abs(2.*st.y-1.);
     float fade=(1.-smoothstep(.51,.97,xy))*smoothstep(0.,.09,st.x)*(1.-smoothstep(.80,1.,st.x));
     float shine=8.*strand*(.027+.34*slopeB)+2.*trail*trail*(.13+.72*slopeA);
     vec3 hot=vec3(1.,.757221,.282459)*(.52+.74*energy.rgb);
     vec3 edge=vec3(.903139,.887809,1.)*energy.rgb;
     vec3 res=(hot*shine*3.+edge*(slopeA+3.*slopeB)*strand*.52)*fade;
     gl_FragColor=vec4(max(res,vec3(0.))*1.56,clamp(energy.a,0.,1.)*smoothstep(49.,127.,along));
     `:id==='41'?`
     vec3 tone=energy.rgb;
     float filigree=texture2D(mask,vec2(.186+st.x*.608,.019+.541*abs(st.y*2.-1.))).r;
     ${filament}
     gl_FragColor=vec4(radianceProfile*5.3,clamp(energy.a,0.,1.)*smoothstep(50.,121.,along));
     `:`
     vec2 q=abs(st*2.-1.);
     float f=stepData.x;
     float edge=1.-smoothstep(.73,1.,q.y);
     float density;
     ${cells>1?`
      float frame=clamp(f,0.,1.)*(cells*cells-1.);
      float part=fract(frame);
      float lo=texture2D(mask,inside(floor(frame))).r;
      float hi=texture2D(mask,inside(ceil(frame))).r;
      density=mix(lo,hi,part);
      edge*=1.-smoothstep(.76,1.,q.x);
     `:id==='11'?`
      // The streak stores the bright spine on row zero, its falloff below.
      density=texture2D(mask,vec2(.021+st.x*.942,.012+.978*q.y)).r;
      edge*=1.-smoothstep(.77,1.,q.x);
     `:`
      density=texture2D(mask,st+vec2(f,0.)).r;
      if(stepData.y>.5)edge*=1.-smoothstep(.55,1.,dot(q,q));
     `}
     float opacity=pow(clamp(density*energy.a,0.,1.),power);
     gl_FragColor=vec4(energy.rgb*radiance,opacity*edge*smoothstep(36.,103.,along));
     `}
    }`})
  mat.forceSinglePass=true
  const n=id==='42'?8:id==='41'?4896:id==='3'?2450:id==='11'?1012:315,geo=new T.BufferGeometry()
  const indices=new Uint16Array(6*n)
  for(let j=0;j<n;j++)indices.set([4*j,4*j+1,4*j+2,4*j,4*j+2,4*j+3],j*6)
  geo.setIndex(new T.BufferAttribute(indices,1))
  for(let [name,stride]of [['position',3],['uv',2],['phase',2],['tint',4]])geo.setAttribute(name,new T.BufferAttribute(new Float32Array(stride*4*n),stride).setUsage(T.DynamicDrawUsage))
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
 function quad(id,a,b,c,d,colA,fA,colB,fB,t,isSprite=false){
  const batch=entries[id]
  if(Math.max(fA,fB)<=.001)return
  if(!batch||batch.i>=batch.n){loss[id]=(loss[id]||0)+1;return}
  const {position,uv,tint,phase}=batch.geo.attributes,k=4*batch.i++
  position.setXYZ(k,a.x,a.y,a.z);position.setXYZ(k+1,b.x,b.y,b.z)
  position.setXYZ(k+2,c.x,c.y,c.z);position.setXYZ(k+3,d.x,d.y,d.z)
  for(let i=0;i<4;i++){
   const color=i<2?colA:colB
   tint.setXYZW(k+i,color.r,color.g,color.b,clamp(i<2?fA:fB))
   phase.setXY(k+i,t,+isSprite)
   uv.setXY(k+i,i<2?0:1,i===0||i===3?0:1)
  }
 }
 function line(id,a,b,x,y,c,f,c2=c,f2=f,t=0){
  across.subVectors(b,a).cross(dx.subVectors(eye,a)).normalize()
  p0.copy(a).addScaledVector(across,x);p1.copy(a).addScaledVector(across,-x)
  p2.copy(b).addScaledVector(across,-y);p3.copy(b).addScaledVector(across,y)
  quad(id,p0,p1,p2,p3,c,f,c2,f2,t)
 }
 function sprite(id,p,w,h,theta,col,a,age=0){
  const x=Math.cos(theta),y=Math.sin(theta)
  dx.copy(right).multiplyScalar(x*w).addScaledVector(up,y*w)
  dy.copy(up).multiplyScalar(x*h).addScaledVector(right,-y*h)
  p0.copy(p).sub(dx).add(dy);p1.copy(p).sub(dx).sub(dy)
  p2.copy(p).add(dx).sub(dy);p3.copy(p).add(dx).add(dy)
  quad(id,p0,p1,p2,p3,col,a,col,a,age,true)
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
 return {begin,line,sprite,flush,loss}
}
