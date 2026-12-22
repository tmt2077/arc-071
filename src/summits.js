import * as T from 'three'
import {all,queue} from './loader.js'
import {groundAir,polarAir} from './air.js'

// Each sheet is fixed in surveyed coordinates. The shallow grid stores the
// larger ridges, the coverage channel stores their full-resolution outline.
// The sky's 4480 m dome would overwrite ranges thousands of metres
// behind it, even when we expand the original 6400 m far plane. Compress
// only the depth of the far grids. This also controls the integrated path
// through winter haze. No image plane tracks the view or rotates with it.
// Every new vertex is E + scale * (P - E), preserving azimuth/elevation.
function range90(grid){
 const source=grid.array
 let far90=0
 for(let j=0;j<source.length;j+=5){
  const x=source[j]+8200,y=source[j+1],z=source[j+2]+1800
  far90=Math.max(far90,x*x+y*y+z*z)
 }
 if(far90<=76000*76000)return null
 // Never modify an interleaved view of the shared mesh bank.
 grid.array=source.slice()
 grid.setUsage(T.DynamicDrawUsage)
 const pos=grid.array
 function place90(x,y,z){
  for(let j=0;j<source.length;j+=5){
   const dx=source[j]-x,dy=source[j+1]-y,dz=source[j+2]-z
   const d=Math.sqrt(dx*dx+dy*dy+dz*dz)
   const excess=Math.max(0,d-98000)
   // Exact at 980 m, positive slope beyond the atmospheric transition.
   // 7 km maps to 2.42 km. The farthest grid remains inside the dome.
   const scale=1-.896*excess*excess/((107000+excess)*Math.max(1,d))
   pos[j]=x+dx*scale;pos[j+1]=y+dy*scale;pos[j+2]=z+dz*scale
  }
  grid.needsUpdate=true
 }
 place90(-8200,0,-1800)
 return {place90,horizon90:far90>400000*400000}
}
export async function summits(s){
 const bank=all.get('o'),{passes,ranges}=bank.data
 const cards=[]
 const dir=s.dome.material.uniforms.dir,t=s.dome.material.uniforms.t
 const {weatherA,weatherB,weatherMix}=s.dome.material.uniforms
 if(!weatherA||!weatherB||!weatherMix)throw Error('天空光照未就绪')
 await queue(passes,5,async ([picture,points,indices,part,origin],i)=>{
  const g=new T.BufferGeometry(),b=new T.InterleavedBuffer(bank.get(points,Float32Array),5)
  const shell90=part===211?null:range90(b)
  g.setAttribute('position',new T.InterleavedBufferAttribute(b,3,0))
  g.setAttribute('uv',new T.InterleavedBufferAttribute(b,2,3))
  g.setIndex(new T.BufferAttribute(bank.get(indices,Uint16Array),1))
  g.computeBoundingSphere()
  // Conservative bounds across the entire court, stairs and upper platform.
  if(shell90)g.boundingSphere.radius+=24000
  const tile=ridgeTile129(await bank.tex(picture),i)
  tile.wrapS=tile.wrapT=T.ClampToEdgeWrapping
  const m=new T.ShaderMaterial({
   uniforms:{tile:{value:tile},airSeconds:t,airSun:dir,weatherA,weatherB,weatherMix},
   side:T.DoubleSide,depthWrite:true,alphaToCoverage:true,
   vertexShader:`
   varying vec2 st; varying vec3 worldSample,vViewPosition;
   void main(){
    st=uv;worldSample=(modelMatrix*vec4(position,1.)).xyz;
    vec4 mv=viewMatrix*vec4(worldSample,1.);
    vViewPosition=-mv.xyz;
    gl_Position=projectionMatrix*mv;
   }`,
   fragmentShader:`
   varying vec2 st; varying vec3 worldSample,vViewPosition;
   uniform sampler2D tile;uniform float airSeconds;uniform vec3 airSun;
   uniform sampler2D weatherA, weatherB;
   uniform float weatherMix;
   vec2 bankUV101(vec3 ray){
    return vec2(atan(ray.x,-ray.z)*.159154943+.5,asin(clamp(ray.y,0.,1.))*.63661977);
   }
   vec3 veil101(vec3 ray,vec3 air){
    float h=ray.y;
    if(h<.021)return air;
    vec2 uv=bankUV101(ray);
    float height=16.*mix(textureLod(weatherA,uv,0.).a,textureLod(weatherB,uv,0.).a,weatherMix);
    vec3 p=normalize(ray*(height-cameraPosition.y*.00001)+cameraPosition*.00001*h);
    uv=bankUV101(p);
    vec3 light=mix(textureLod(weatherA,uv,0.).rgb,textureLod(weatherB,uv,0.).rgb,weatherMix);
    return mix(air,light,smoothstep(.021,.17,h)*.66);
   }
   ${polarAir}
   void main(){
    vec4 sampleRange=texture2D(tile,st);
    if(sampleRange.a<.34)discard;
    gl_FragColor=vec4(sampleRange.rgb*sampleRange.rgb/.62,smoothstep(.34,.68,sampleRange.a));
    ${groundAir.replace('vec3 air=northSky(h)+solarIce(mu);','vec3 air=veil101(direction,northSky(h))+solarIce(mu)*.88;')
     .replace('vec3 base=gl_FragColor.rgb;',`vec3 base=gl_FragColor.rgb;
      float far101=smoothstep(370.,1640.,path);
      vec3 ambient101=clamp(air*vec3(1.24,1.05,.88),vec3(.25),vec3(1.06));
      base*=mix(vec3(1.),.48+.52*ambient101,far101);
      float floor101=1.-smoothstep(-39.,86.,altitude);
      scatter=mix(scatter,air*.94,far101*floor101*.56);
      pass=mix(pass,min(.72,pass*.90+.054),far101*(1.-bank)*(1.-floor101));`)}
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
  })
  const mesh=new T.Mesh(g,m)
  mesh.matrixAutoUpdate=false;mesh.renderOrder=17
  s.world.add(mesh)
  cards[i]={mesh,part,origin,bound:0,shell90}
 })
 const active90=cards.filter(c=>c.shell90)
 const last90=new T.Vector3(Infinity,Infinity,Infinity)
 function update90(eye){
  if(last90.distanceToSquared(eye)<64)return // 8 cm at 980 m is <0.05 px at 750p.
  last90.copy(eye)
  // Camera uses the renderer basis. Grid vertices use the survey basis.
  for(const c of active90)c.shell90.place90(-eye.z,eye.x,eye.y)
 }
 const band91=all.get('dp91')
 if(!band91)throw Error('Projection bank not loaded')
 const a91=band91.data
 const wall91=new T.BufferGeometry()
 // One common index template. Bitwise reconstruction of audited coordinates.
 const delta91=band91.get(a91.v,Uint8Array),face91=band91.get(a91.i,Uint16Array)
 const count91=delta91.length/20,c91=new Uint32Array(5*count91)
 for(let k91=0;k91<5;k91++){
  const k0=4*k91*count91,k1=k0+count91,k2=k1+count91,k3=k2+count91
  let acc91=0
  for(let j=0;j<count91;j++){
   const d91=delta91[k0+j]|(delta91[k1+j]<<8)|(delta91[k2+j]<<16)|(delta91[k3+j]<<24)
   acc91=(acc91+d91)|0
   c91[5*j+k91]=acc91
  }
 }
 const ix91=new Uint16Array(count91/a91.n*face91.length)
 for(let i=0,b=0;b<count91;b+=a91.n){
  for(let j=0;j<face91.length;j++)ix91[i++]=face91[j]+b
 }
 const b91=new T.InterleavedBuffer(new Float32Array(c91.buffer),5)
 wall91.setAttribute('position',new T.InterleavedBufferAttribute(b91,3,0))
 wall91.setAttribute('uv',new T.InterleavedBufferAttribute(b91,2,3))
 wall91.setIndex(new T.BufferAttribute(ix91,1))
 wall91.computeBoundingSphere()
 const paint91=await band91.tex(a91.p)
 paint91.wrapS=paint91.wrapT=T.ClampToEdgeWrapping
 const proto101=cards[0].mesh.material
 const relief91=new T.ShaderMaterial({vertexShader:proto101.vertexShader,fragmentShader:proto101.fragmentShader,side:T.DoubleSide,depthWrite:true,alphaToCoverage:true})
 relief91.uniforms={tile:{value:paint91},airSeconds:t,airSun:dir,weatherA,weatherB,weatherMix}
 const fixed91=new T.Mesh(wall91,relief91)
 fixed91.matrixAutoUpdate=false
 fixed91.renderOrder=17
 s.world.add(fixed91)
 s.summits={cards,byPart:new Set(ranges),update90,fixed91}
}

// One-shot reconstruction for four remote sheets. Both backends retain their
// existing shaders, sky scattering, silhouette grids and source coordinates.
// Work only on the card's own luminance, never on the frame or the snowfield.
function prepareRidge129(d,w,h,k){
 const coarse=k===13||k===14
 const stride=w+1,area=stride*(h+1)
 const cover=new Float64Array(area),flux=new Float64Array(area)
 for(let y=0,p=0;y<h;y++){
  let a=0,l=0
  for(let x=0,i=(y+1)*stride+1;x<w;x++,i++,p+=4){
   const opacity=d[p+3]/255
   a+=opacity
   l+=opacity*(d[p]*.213+d[p+1]*.715+d[p+2]*.072)
   cover[i]=a+cover[i-stride]
   flux[i]=l+flux[i-stride]
  }
 }
 const r=coarse?3:7
 for(let y=0,p=0;y<h;y++){
  const t=Math.max(0,y-r)*stride,b=Math.min(h,y+r+1)*stride
  const u=Math.max(0,y-1)*stride,v=Math.min(h,y+2)*stride
  for(let x=0;x<w;x++,p+=4){
   const alpha=d[p+3]
   if(!alpha)continue
   const x0=Math.max(0,x-r),x1=Math.min(w,x+r+1)
   const w0=Math.max(0,x-1),w1=Math.min(w,x+2)
   const fineA=cover[v+w1]-cover[v+w0]-cover[u+w1]+cover[u+w0]
   const broadA=cover[b+x1]-cover[b+x0]-cover[t+x1]+cover[t+x0]
   const fine=(flux[v+w1]-flux[v+w0]-flux[u+w1]+flux[u+w0])/fineA
   const broad=(flux[b+x1]-flux[b+x0]-flux[t+x1]+flux[t+x0])/broadA
   const y0=d[p]*.213+d[p+1]*.715+d[p+2]*.072
   let next
   if(coarse){
    // Binary coverage and a four-texel snow mask create abrupt shelves on the
    // two older bakes. Soft reconstruction keeps crevices and cools hot snow.
    next=y0+.51*(fine-y0)+.14*(broad-fine)
    next-=(k===14?.16:.09)*Math.max(0,next-102)
   }else{
    // Restore low-contrast relief in the newer, much longer haze paths.
    const edge=Math.min(1,fineA/8)
    const q=(fine-broad)*.70+(y0-fine)*.32
    next=y0+edge*q/(1+Math.abs(q)/23)
   }
   const scale=Math.max(.66,Math.min(1.45,next/Math.max(1,y0)))
   d[p]*=scale;d[p+1]*=scale;d[p+2]*=scale
   if(coarse){
    d[p]+=(d[p+2]-d[p])*.16
    if(k===14){d[p]*=.955;d[p+2]*=1.045}
   }
  }
 }
 // A canvas read converts alpha-zero samples to black. Dilate colour only,
 // before resolving binary coverage. This prevents black borders in mips.
 for(let y=0;y<h;y++){
  const a=y*w*4,b=a+w*4
  let seed=-999
  for(let i=a;i<b;i+=4){
   if(d[i+3])seed=i
   else if(i-seed<=48){d[i]=d[seed];d[i+1]=d[seed+1];d[i+2]=d[seed+2]}
  }
  seed=b+999
  for(let i=b-4;i>=a;i-=4){
   if(d[i+3])seed=i
   else if(seed-i<=48&&!d[i+1]){d[i]=d[seed];d[i+1]=d[seed+1];d[i+2]=d[seed+2]}
  }
 }
 const dy=w*4
 for(const step of [dy,-dy]){
  for(let y=1;y<h;y++){
   const j=step>0?y:h-1-y
   for(let p=j*dy,end=p+dy;p<end;p+=4){
    if(d[p+3]||d[p+1])continue
    const i=p-step
    if(d[i+1]){d[p]=d[i];d[p+1]=d[i+1];d[p+2]=d[i+2]}
   }
  }
 }
 if(coarse){
  // One-pixel support on binary masks only. Keep every original silhouette
  // sample on the same side of the shader's 0.34 alpha test.
  for(let y=1;y<h-1;y++){
   const u=(y-1)*stride,v=(y+2)*stride
   for(let x=1,p=4*(y*w+1);x<w-1;x++,p+=4){
    const area=cover[v+x+2]-cover[v+x-1]-cover[u+x+2]+cover[u+x-1]
    if(area>0&&area<9)d[p+3]=d[p+3]?Math.max(94,area*255/9):Math.min(80,area*255/9)
   }
  }
 }
 return d
}
function ridgeTile129(tile,k){
 if(k!==13&&k!==14&&k!==26&&k!==36)return tile
 const source=tile.image,w=source.width,h=source.height
 if(!w||!h||typeof OffscreenCanvas==='undefined')return tile
 try{
  const ctx=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true})
  if(!ctx)return tile
  ctx.drawImage(source,0,0)
  const pixels=ctx.getImageData(0,0,w,h).data
  prepareRidge129(pixels,w,h,k)
  const out=new T.DataTexture(new Uint8Array(pixels.buffer),w,h)
  out.minFilter=tile.minFilter;out.magFilter=tile.magFilter;out.flipY=tile.flipY
  out.generateMipmaps=tile.generateMipmaps;out.anisotropy=tile.anisotropy
  out.colorSpace=tile.colorSpace;out.needsUpdate=true
  source.close?.()
  return out
 }catch(error){
  if(__TEST__)console.warn('Remote card kept unfiltered',k,error)
  return tile
 }
}

