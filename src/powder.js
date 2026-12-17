import * as T from 'three'
import {v,smooth,clamp,mix,half} from './loader.js'

// Pressure and ridges have their own 2 cm field and retain the geometry of the height tiles.
const depthHeader=`
uniform vec4 trackExtent;
uniform sampler2D track;
uniform sampler2D snowB;
uniform sampler2D normalB;
uniform sampler2D grainA;
uniform sampler2D grainB;
uniform sampler2D grainNear;
uniform sampler2D crystals;
varying float baseWeight;
varying vec3 powderPoint;
`
const tint=`
 vec2 tc=vec2(-powderPoint.z,powderPoint.x);
 vec2 frostUV=(tc-trackExtent.xy)*trackExtent.zw;
 vec4 impression=texture2D(track,frostUV);
 float compact=impression.r;
 float lip=impression.g;
 float weight=mix(baseWeight,.38,.17*compact);
 vec3 baseSnow=mix(texture2D(snowB,vMapUv*1.5).rgb,texture2D(map,vMapUv).rgb,weight);
 vec3 grains=mix(texture2D(grainB,vMapUv*1.5).rgb,texture2D(grainA,vMapUv).rgb,weight);
 vec3 tinge=mix(vec3(1.),vec3(.069173,.175563,.265625),compact*.76);
 diffuseColor.rgb*=baseSnow*mix(tinge,vec3(1.085,1.091,1.095),lip);
 diffuseColor.rgb*=(.89+.11*grains.b)*vec3(1.26,1.234,1.184);
`
export async function powder(bank){
 const [d,n,b,bn,grainA,grainB,fine,large]=await Promise.all([...bank.data.s,...bank.data.winter].map((k,i)=>bank.tex(k,i===0||i===2)))
 return (field,m)=>{
  const {x0,y0,nx,ny,step}=field
  const w=nx*step,h=ny*step
  const pitch=2,cols=Math.ceil(w/pitch)+1,rows=Math.ceil(h/pitch)+1
  const values=new Uint8Array(cols*rows*4)
  const texture=new T.DataTexture(values,cols,rows)
  texture.minFilter=texture.magFilter=T.LinearFilter;texture.needsUpdate=true
  field.pressure={values,cols,rows,pitch,texture}
  m.map=d;m.normalMap=n;m.normalScale.set(.88,-.88)
  const prepare=m.onBeforeCompile,signature=m.customProgramCacheKey()
  m.customProgramCacheKey=()=>signature+'-relief'
  m.onBeforeCompile=(shader,renderer)=>{
   prepare(shader,renderer)
   const assign={track:texture,trackExtent:new T.Vector4(x0-1,y0-1,1/(cols*pitch),1/(rows*pitch)),
    snowB:b,normalB:bn,grainA,grainB,grainNear:fine,crystals:large}
   for(let [name,t]of Object.entries(assign))shader.uniforms[name]={value:t}
   shader.vertexShader='attribute float cover; varying float baseWeight; varying vec3 powderPoint;\n'+shader.vertexShader
    .replace('#include <fog_vertex>','#include <fog_vertex>\nbaseWeight=cover;powderPoint=wPosition.xyz;')
   shader.fragmentShader=depthHeader+shader.fragmentShader
    .replace('#include <map_fragment>',tint)
    .replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(clamp(grains.r,.55,1.),.385,compact);')
    .replace('#include <normal_fragment_maps>',`
     float micro=1.-smoothstep(1000.,1500.,length(vViewPosition));
     vec3 bulk=mix(texture2D(normalB,vNormalMapUv*1.5).xyz,texture2D(normalMap,vNormalMapUv).xyz,weight)*2.-1.;
     vec3 nearSnow=texture2D(grainNear,vNormalMapUv*2.5).xyz*2.-1.;
     vec3 flake=texture2D(crystals,vNormalMapUv*4.5).xyz*2.-1.;
     vec3 mass=normalize(mix(bulk,nearSnow,weight*.76)+vec3(flake.xy*.44*micro,0.));
     mass.xy*=normalScale;
     normal=normalize(tbn*mass);
     vec2 doff=trackExtent.zw*2.;
     vec2 xl=texture2D(track,frostUV-vec2(doff.x,0.)).rg;
     vec2 xr=texture2D(track,frostUV+vec2(doff.x,0.)).rg;
     vec2 yd=texture2D(track,frostUV-vec2(0.,doff.y)).rg;
     vec2 yu=texture2D(track,frostUV+vec2(0.,doff.y)).rg;
     vec2 der=vec2(dot(xr-xl,vec2(1.,-.39)),dot(yu-yd,vec2(1.,-.39)));
     normal=normalize(normal+mat3(viewMatrix)*vec3(der.y,0.,-der.x)*1.09);
     diffuseColor.rgb*=1.-compact*.19;
    `)
    .replace('#include <opaque_fragment>',`
     float sparkle=smoothstep(.989,.9999,dot(normalize(mat3(viewMatrix)*vec3(.75,.44,.51)+normalize(vViewPosition)),normal));
     outgoingLight+=vec3(.18,.2,.22)*sparkle*micro*(1.-compact);
     #include <opaque_fragment>`)
  }
  m.needsUpdate=true
 }
}
export function heightField(f,bank,hi){
 const {nx,ny,g}=f
 const attr=g.attributes.position
 const cover=new T.BufferAttribute(bank.get(hi[6]),1,true)
 const p=new Float32Array(attr.count),uv=half(bank.get(hi[7],Uint16Array))
 for(let i=0;i<p.length;i++){
  const col=i%(nx+1),row=(i-col)/(nx+1)
  p[i]=i
 }
 for(let i=0;i<uv.length;i++)uv[i]*=.02
 g.setAttribute('uv',new T.BufferAttribute(uv,2))
 g.setAttribute('referencePoint',new T.BufferAttribute(p,1))
 g.setAttribute('cover',cover)
 f.rest=g.attributes.normal.array.slice()
 f.lo=f.z.length;f.hi=0
}
import {solve,reliefRange} from './pressure.js'
export function stampField(f,heel,toe,foe,power,side,frame){
 const {nx,ny,x0,y0,g,a,step,z}=f
 const {values,rows,cols,pitch,texture}=f.pressure
 const dx=toe.x-heel.x,dy=toe.y-heel.y,len=Math.max(2,Math.hypot(dx,dy))
 const rx=dx/len,ry=dy/len,r=foe?19.2:9.25
 let pad=r*1.8,left=Math.min(heel.x,toe.x)-x0-pad,right=Math.max(heel.x,toe.x)-x0+pad
 let bottom=Math.min(heel.y,toe.y)-y0-pad,top=Math.max(heel.y,toe.y)-y0+pad
 const u=clamp(Math.floor(left/pitch),1,cols-2),v0=clamp(Math.floor(bottom/pitch),1,rows-2)
 const u2=clamp(Math.ceil(right/pitch),1,cols-2),v2=clamp(Math.ceil(top/pitch),1,rows-2)
 const falloff=foe?.57:.83
 let maxDepth=0
 if(!foe){
  const patch=solve(f,heel,toe,side,frame)
  if(!patch)return 0
  if(!patch.changed)return patch.touch?1:0
  ;({maxDepth,left,right,bottom,top}=patch)
 }else for(let j=v0;j<=v2;j++){
  for(let i=u;i<=u2;i++){
   let x=x0+i*pitch-heel.x,y=y0+j*pitch-heel.y,t=x*rx+y*ry,q=clamp(t/len)
   let waist=1-.23*Math.exp(-(((q-.32)/.17)**2))+.09*q
   const drift=.047*Math.sin(i*.91+j*.42)+.03*Math.cos(j*1.42-i*.73)
   const d=Math.max(0,Math.hypot(x-dx*q,y-dy*q)/(r*waist)+drift)
   if(d>1.54)continue
   const idx=(i+j*cols)*4
   let imprint=(1-smooth(d,1.1-falloff,1.1))*(.80+.11*q+.045*Math.sin(t*.48+drift)+.035*Math.cos(i*1.45+j))
   let ridge=Math.exp(-(((d-1.04)*3.05)**2))*(.47+.27*Math.sin(t*.36)+.14*Math.cos(2*i-j))
   const heightIndex=Math.round(i*pitch/step)+(nx+1)*Math.round(j*pitch/step)
   const cover=clamp(g.attributes.cover.getX(heightIndex))**.65
   imprint*=cover*Math.min(power,9.6)/9.6
   const depth=Math.max(values[idx],Math.round(imprint*255*8/reliefRange))
   values[idx]=Math.min(255,depth)
   values[idx+1]=Math.max(values[idx+1],Math.round(ridge*cover*power*.32/reliefRange*255))*(1-smooth(depth,0,38*30/reliefRange))
   maxDepth=Math.max(maxDepth,depth*reliefRange/255)
  }
  texture.addUpdateRange((j*cols+u)*4,(u2-u+1)*4)
 }
 texture.needsUpdate=true
 const U=Math.max(1,Math.floor(left/step)),V=Math.max(1,Math.floor(bottom/step))
 const U2=Math.min(nx-1,Math.ceil(right/step)),V2=Math.min(ny-1,Math.ceil(top/step))
 const attr=g.attributes.position,norm=g.attributes.normal
 f.lo=Math.min(f.lo,(V-1)*(nx+1)+U-1)
 f.hi=Math.max(f.hi,(V2+1)*(nx+1)+U2+1)
 for(let j=V;j<=V2;j++){
  for(let i=U;i<=U2;i++){
   const k=i+j*(nx+1),idx=(Math.round(j*step/pitch)*cols+Math.round(i*step/pitch))*4
   const delta=n=>(values[n+1]-values[n])*reliefRange/255
   const stride=cols*4
   // Reconstruct the 8 cm simulation grid with a separable tent filter.
   let sum=0
   for(let y=-3;y<=3;y++)for(let x=-3;x<=3;x++){
    const n=idx+y*stride+x*4
    if(n>=0&&n<values.length&&Math.floor(n/stride)===Math.floor(idx/stride)+y)sum+=delta(n)*(4-Math.abs(y))*(4-Math.abs(x))
   }
   a[k*3+2]=z[k]+sum/256
  }
  attr.addUpdateRange((j*(nx+1)+U)*3,(U2-U+1)*3)
 }
 for(let j=Math.max(1,V-1);j<=Math.min(ny-1,V2+1);j++){
  for(let i=Math.max(1,U-1);i<=Math.min(nx-1,U2+1);i++){
   const k=i+j*(nx+1),d=nx+1
   const x=attr.getZ(k-1)-attr.getZ(k+1),y=attr.getZ(k-d)-attr.getZ(k+d)
   const scale=1/Math.hypot(x,y,step*2)
   norm.setXYZ(k,x*scale,y*scale,step*2*scale)
  }
  norm.addUpdateRange((j*(nx+1)+U-1)*3,(U2-U+3)*3)
 }
 attr.needsUpdate=norm.needsUpdate=true
 return foe?maxDepth:1
}

