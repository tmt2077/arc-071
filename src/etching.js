import * as T from 'three'

// Six views baked from each unreduced section in its own coordinates. Opposite
// layers use identical depth encoding. Test depth and orientation before mixing.
const shared=`
varying vec3 platePosition,plateNormal;
flat varying mat3 plateBasis;
uniform vec3 plateLow,plateScale;
`
const transform=`
platePosition=(transformed-plateLow)*plateScale;
plateNormal=objectNormal;
#ifdef USE_INSTANCING
 mat3 pm=mat3(instanceMatrix);
 pm[0]/=max(dot(pm[0],pm[0]),1.e-10);
 pm[1]/=max(dot(pm[1],pm[1]),1.e-10);
 pm[2]/=max(dot(pm[2],pm[2]),1.e-10);
 plateBasis=normalMatrix*pm;
#else
 plateBasis=normalMatrix;
#endif
`
const lookup=`
uniform highp sampler2D etched;
uniform vec4 plateOrigin;
uniform vec2 plateTexel;
float surfaceOpenness=1.;
void highSurface(inout vec3 n){
 vec3 a=abs(plateNormal);
 int d=a.z>=max(a.x,a.y)?2:(a.y>=a.x?1:0);
 float s=plateNormal[d]<0.?-1.:1.;
 vec3 p=platePosition;
 vec3 local=d==2?p:(d==1?p.zxy:p.yzx);
 vec3 dx=dFdx(p),dy=dFdy(p);
 vec3 width=abs(dx)+abs(dy);
 float footprint=d==2?max(width.x,width.y):(d==1?max(width.z,width.x):max(width.y,width.z));
 float side=plateOrigin.z;
 vec2 pixel=clamp(local.xy*side,vec2(.5),vec2(side-.5));
 vec2 address=plateOrigin.xy+vec2(float(d),s<0.?1.:0.)*side+pixel;
 vec4 data=textureLod(etched,address*plateTexel,0.).rgba;
 float dist=abs(local.z-(data.w*255.-1.)/254.);
 float widthZ=min(.065,.014+1.65/side+.32*width[d]);
 float mask=step(.0036,data.a)*(1.-smoothstep(widthZ*.35,widthZ,dist));
 mask*=1.-smoothstep(1.5,4.75,side*footprint);
 vec2 xy=(data.xy*255.-128.)/126.;
 vec3 g=vec3(xy,s*sqrt(max(.00035,1.-dot(xy,xy))));
 vec3 carved=d==2?g:(d==1?g.yzx:g.zxy);
 vec3 hi=normalize(plateBasis*carved);
 vec3 lo=normalize(plateBasis*plateNormal);
 float align=dot(lo,hi);
 mask*=smoothstep(.02,.6,align)*plateOrigin.w;
 vec3 delta=hi-lo;
 n=normalize(n+delta*(mask*sign(dot(lo,n))));
 surfaceOpenness=1.-mask*.34*(1.-data.b);
}
`
export function etching(bank){
 const {tex,height,slots}=bank.data
 const initial=bank.data.first||[4096,height]
 const atlas=new T.DataTexture(bank.get(tex),...initial,T.RGBAFormat)
 const uniform={value:atlas}
 atlas.minFilter=atlas.magFilter=T.LinearFilter
 atlas.generateMipmaps=false;atlas.needsUpdate=true
 const size=new T.Vector2(1/4096,1/height)
 function attach(shader,id,middle){
  const [lo,range,offset,fine]=slots[id]
  Object.assign(shader.uniforms,{
   etched:uniform,plateTexel:{value:size},
   plateOrigin:{value:new T.Vector4(...offset,fine?(middle?.63:.875):(middle?.46:.76))},
   plateLow:{value:new T.Vector3(...lo)},
   plateScale:{value:new T.Vector3(...range.map(e=>1/Math.max(.001,e)))}
  })
  shader.vertexShader=shared+shader.vertexShader.replace('#include <project_vertex>',transform+'\n#include <project_vertex>')
  shader.fragmentShader=shared+lookup+shader.fragmentShader
   .replace('#include <normal_fragment_maps>','highSurface(normal);\n#include <normal_fragment_maps>')
   .replace('#include <aomap_fragment>','#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=surfaceOpenness;reflectedLight.directDiffuse*=mix(1.,surfaceOpenness,.38);')
 }
 async function promote(full,renderer){
  // Keep the small atlas bound until every strip has been uploaded.
  const {w,h,tex}=full.data,pixels=full.get(tex)
  if(w!==4096||h!==height||w*h*4!==pixels.length)throw Error('远景光照尺寸不符。')
  const t=new T.DataTexture(null,w,h,T.RGBAFormat)
  t.minFilter=t.magFilter=T.LinearFilter
  t.generateMipmaps=false;t.source.dataReady=false;t.needsUpdate=true
  renderer.initTexture(t)
  const gl=renderer.native?null:renderer.getContext()
  const handle=renderer.native?renderer.images.get(t).tex:renderer.properties.get(t).__webglTexture
  for(let y=0,carry108=0;y<h;y+=carry108){
   await new Promise(requestAnimationFrame)
   const max108=Math.min(192,h-y)*w*4
   const lines=carry108=(renderer.window108?.grant(3,max108,w*4)??max108)/(w*4)
   if(!lines)continue
   if(renderer.native){
    renderer.device.queue.writeTexture({texture:handle,origin:[0,y]},pixels,{offset:y*w*4,bytesPerRow:w*4},[w,lines])
    continue
   }
   renderer.state.bindTexture(gl.TEXTURE_2D,handle,gl.TEXTURE0)
   gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false)
   gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)
   gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
   gl.texSubImage2D(gl.TEXTURE_2D,0,0,y,w,lines,gl.RGBA,gl.UNSIGNED_BYTE,pixels,y*w*4)
   renderer.state.unbindTexture()
  }
  uniform.value=t
  atlas.dispose()
  full.buf.transfer?.(0)
 }
 return {slots,attach,promote}
}
