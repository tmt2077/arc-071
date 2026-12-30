import * as T from 'three'
import {all,v,view,clamp,mix} from './loader.js'

import {polarAir,groundAir} from './air.js'
import {detailProjection} from './fold.js'
import {influences} from './skin.js'
import {etching} from './etching.js'
import {silhouette} from './caster.js'

// Expand disk positions once when the shader source is assembled. Some
// drivers lower shadow comparisons to implicit gradients inside loops.
function disk(n,x,y,emit){
 const lines=[]
 for(let i=0;i<n;i++){
  lines.push(emit(i,x,y))
  ;[x,y]=[-.737369*x-.67549*y,.67549*x-.737369*y]
 }
 return lines.join('\n')
}
const sample=(x,y)=>'vec2('+x.toFixed(8)+','+y.toFixed(8)+')'
const search=disk(11,.819152,.573576,(i,x,y)=>{
 const s=9.8*i/10
 return '{ float h=clamp((p.z-shadowHeight(p.xy+lightScale*'+sample(s*x,s*y)+'))*8300.,0.,662.); float w=step(.1,h); depthSum+=h*w; hits+=w; }'
})
const penumbra=disk(24,.541196,.840896,(i,x,y)=>{
 const s=Math.sqrt((i+.5)/24)
 return 'cover+=textureLod(actorsDepth,vec3(p.xy+radius*'+sample(s*x,s*y)+',p.z),0.);'
})
// The reference exposure is measured on the courtyard's horizontal snow.
const header=`
uniform highp sampler2DShadow actorsDepth;
#if defined(WINTER_COVER) || defined(STONE_DECK)
uniform highp sampler2D blockerField;
uniform float lightScale;
float shadowHeight(vec2 xy){
 vec2 z=textureLod(blockerField,xy,0.).rg;
 return z.r+z.g*(1./255.);
}
#endif
#ifdef STONE_DECK
uniform highp sampler2D deckLight;
#endif
uniform vec4 contactA[6];
uniform vec4 contactB[6];
uniform vec3 lowContact,highContact;
uniform vec2 actorTexel;
uniform vec4 silhouetteA,silhouetteB;
varying vec4 actorCoord;
varying vec4 radianceField;
varying vec3 worldSample;
float contactShadow(){
 vec3 wp=vec3(-worldSample.z,worldSample.x,worldSample.y);
 if(any(lessThan(wp,lowContact))||any(greaterThan(wp,highContact)))return 1.;
 float darkness=0.;
 for(int k=0;k<6;k++){
  vec3 delta=wp-contactA[k].xyz;
  float d2=dot(delta,delta);
  if(d2<16900.){
   vec3 ab=contactB[k].xyz-contactA[k].xyz;
   vec3 gap=delta-ab*clamp(dot(delta,ab)/max(dot(ab,ab),.1),0.,1.);
   gap.z*=1.4;
   float r2=dot(gap,gap)*contactA[k].w;
   darkness=max(darkness,(.63*exp(-.82*r2)+.27*exp(-.122*r2))*contactB[k].w);
  }
 }
 return 1.-darkness;
}
float visibilityNow(){
 vec3 p=actorCoord.xyz/actorCoord.w;
 if(any(greaterThan(abs(p-.5),vec3(.499))))return 1.;
 if(any(greaterThan(abs(p.xy-silhouetteA.xy),silhouetteA.zw))&&
    any(greaterThan(abs(p.xy-silhouetteB.xy),silhouetteB.zw)))return 1.;
 vec2 d=actorTexel;
 #if defined(WINTER_COVER) || defined(STONE_DECK)
 // The caster pass is orthographic. A depth difference converts directly
 // to separation along the sun direction in the world, including stairs.
 // Contact stays crisp; elevated occluders give a wider penumbra.
 float depthSum=0.,hits=0.;
 ${search}
 if(hits>.5){
  float radius=clamp(depthSum/hits*.0196*lightScale,d.x*.76,12.9*lightScale);
  if(radius>d.x*1.04){
   float cover=0.;
   ${penumbra}
   return cover/24.;
  }
 }
 #endif
 float occlusion=textureLod(actorsDepth,p+vec3(-.75*d.x,.34*d.y,0.),0.);
 occlusion+=textureLod(actorsDepth,p+vec3(.34*d.x,.75*d.y,0.),0.);
 occlusion+=textureLod(actorsDepth,p+vec3(.75*d.x,-.34*d.y,0.),0.);
 occlusion+=textureLod(actorsDepth,p+vec3(-.34*d.x,-.75*d.y,0.),0.);
 return .25*occlusion;
}
`
const projection=`
uniform mat4 sunMatrix;
varying vec4 actorCoord;
varying vec4 radianceField;
varying vec3 worldSample;
`
const afterVertex=`
vec4 wPosition=vec4(transformed,1.);
#ifdef USE_INSTANCING
 wPosition=instanceMatrix*wPosition;
#endif
wPosition=modelMatrix*wPosition;
worldSample=wPosition.xyz;
actorCoord=sunMatrix*wPosition;
`
const response=`
vec4 fRadiance=radianceField;
#ifdef STONE_DECK
 // The per-vertex probes of the silhouette mesh reach inside deep stone joints.
 // Use a 2 cm DXR receiver field on the exposed tread and courtyard instead.
 vec3 stonePoint=vec3(-worldSample.z,worldSample.x,worldSample.y);
 vec2 deckUV=(stonePoint.xy+vec2(0.,2048.))/vec2(8192.,4096.);
 vec4 trace=textureLod(deckLight,deckUV,0.);
 vec4 slopes=clamp((stonePoint.x-vec4(670.,3200.,6080.,6870.))/vec4(1180.,615.,540.,120.),0.,1.);
 float level=dot(slopes,vec4(481.,231.,193.,29.))+trace.a*255.-128.;
 float stoneUp=dot(normalize(vNormal),mat3(viewMatrix)*vec3(0.,1.,0.));
 float useDeck=(1.-smoothstep(.475,.5,max(abs(deckUV.x-.5),abs(deckUV.y-.5))))*step(.013,trace.a)
              *(1.-smoothstep(5.,25.,abs(level-stonePoint.z)))*smoothstep(.12,.62,stoneUp);
 fRadiance.rgb=mix(fRadiance.rgb,trace.rgb,useDeck);
 fRadiance.a*=1.-useDeck;
 if((frostBits & 2048)!=0){ // STONE_RISER
   float edge=mix(.32,1.23,smoothstep(.08,.81,stoneUp));
   reflectedLight.indirectDiffuse*=edge;
   reflectedLight.indirectSpecular*=edge;
   reflectedLight.directDiffuse*=edge;
 }else{
   vec3 plate=mix(vec3(1.),vec3(1.395,1.293,1.154),useDeck);
   float daylight=useDeck*(trace.b-1.);
   reflectedLight.indirectDiffuse*=plate*(1.+.33*daylight);
   reflectedLight.directDiffuse*=plate*(1.08+.77*daylight);
   reflectedLight.directSpecular*=mix(1.,1.29,useDeck);
 }
#endif
float fSky=fRadiance.g;
float fAo=fRadiance.r;
float fBounce=fRadiance.a;
float fVis=visibilityNow();
float selfShade=contactShadow();
reflectedLight.indirectDiffuse*=selfShade;
reflectedLight.directDiffuse*=selfShade;
float fSolar=mix(.32,1.,smoothstep(.0,.92,fRadiance.b));
float fFloor=mix(.2,1.,pow(fAo,1.15));
vec3 fAmbient=mix(vec3(.46,.39,.36),vec3(.95,1.,1.08),fSky);
fAmbient+=fBounce*vec3(.28,.27,.28);
reflectedLight.indirectDiffuse*=fAmbient*fFloor*mix(.67,1.,fVis);
reflectedLight.indirectSpecular*=mix(.23,1.,fAo)*mix(.44,1.,fSky);
reflectedLight.directDiffuse*=mix(vec3(.24,.29,.39),vec3(1.),fVis)*fSolar;
reflectedLight.directSpecular*=fVis*fSolar*fFloor;
#ifdef WINTER_COVER
 // The compressed snow is highly scattering. Surrounding snow banks remain
 // visible to the patch even if an actor blocks the solar disc.
 float indirectSnow=1.-.54*fVis-.46*fSolar;
 reflectedLight.indirectDiffuse*=vec3(1.085,1.08,1.076)+indirectSnow*vec3(.30,.33,.38);
 reflectedLight.directDiffuse*=1.016;
 #endif
if((frostBits & 256)!=0){ // FRONT_STONE
 // The lateral stone facings see the snow-covered court through a large
 // solid angle. Keep crevice occlusion while adding diffuse ground bounce.
 float exposure=1.-smoothstep(.4,.96,dot(normal,mat3(viewMatrix)*vec3(0.,1.,0.)));
 vec3 bounce=diffuseColor.rgb*vec3(1.09,1.1,1.17)*(.49+.51*fSky)*(.19+.81*fAo);
 reflectedLight.indirectDiffuse+=bounce*(.43+.57*exposure);
 reflectedLight.indirectDiffuse*=1.56;
 reflectedLight.directDiffuse*=1.51;
}
if((frostBits & 8)!=0){ // SCULPTED_TRIM
 // Diffuse light from the snow also reaches the underside of the carvings.
 float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
 reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.53,.516,.49)*(.48+.52*fAo);
 reflectedLight.indirectSpecular+=vec3(.015,.017,.022)*(.4+.6*fSky)*(.29+rim*rim);
}
if((frostBits & 512)!=0){ // CARVED_SHAFT
 reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.189,.17,.159)*(.61+.39*fAo);
}
if((frostBits & 1024)!=0){ // CARVED_BASE
 // Bounce off the snow banks immediately below the carved platform.
 float fromGround=1.-.6*dot(normal,mat3(viewMatrix)*vec3(0.,1.,0.));
 reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.46,.45,.42)*fromGround*(.41+.59*fAo);
 reflectedLight.indirectSpecular*=1.22;
}
`
const actorResponse=`
float fVis=visibilityNow();
float fSky=radianceField.g;
reflectedLight.indirectDiffuse*=mix(vec3(.53,.554,.59),vec3(.964,1.,1.063),fSky)*mix(.702,1.,fVis);
reflectedLight.indirectSpecular*=.55+.45*fSky;
reflectedLight.directDiffuse*=mix(.55,1.,fVis)*(.55+.45*radianceField.b);
reflectedLight.directSpecular*=mix(.25,1.,fVis);
`
// Skip the BRDF for inactive local lights. Three already computes the exact
// cut-off and visibility before invoking the lighting equation.
const localLights=T.ShaderChunk.lights_fragment_begin.replace(
 /(getPointLightInfo\( pointLight, geometryPosition, directLight \);[\s\S]*?)(RE_Direct\( directLight,[^;]+;)/,
 '$1if ( directLight.visible ) { $2 }')
// All textures on the static surfaces in this build use the same UV set and
// identity transform. Avoid interpolating that UV five times. Reconstruct
// world and shadow positions only for fragments surviving the depth test.
const commonUV=T.ShaderChunk.uv_pars_fragment.match(/varying vec2 v\w+;/g)
 .map(row=>'#define '+row.slice(13,-1)+' surfaceUV').join('\n')
// Inverse view is rigid. Interpolating the normalized eye-space normals
// and applying the rotation here preserves the directional shadow bias,
// while removing a projected vec4 and duplicate world transform per vertex.
const staticShadow=T.ShaderChunk.shadowmap_pars_fragment.replace(
 'varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];',
 'uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ]; vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];')
const projectSun=`
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  vec3 biasNormal=vNormal*mat3(viewMatrix);
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
   vDirectionalShadowCoord[ i ]=directionalShadowMatrix[ i ]*vec4(worldSample
    +biasNormal*directionalLightShadows[ i ].shadowNormalBias,1.);
  }
  #pragma unroll_loop_end
#endif
`
// Attenuate each covered sample *before* multisample resolve. Using just the
// resolved depth leaves a dark edge where sky and a distant peak share a pixel.
const atmosphere=groundAir
function compressedVertex(shader,extent){
 const [origin,span,base,scale]=extent
 Object.assign(shader.uniforms,{
  lowCorner:{value:new T.Vector3(...origin)},extent3:{value:new T.Vector3(...span).multiplyScalar(1/65535)},
  lowUV:{value:new T.Vector2(...base)},extent2:{value:new T.Vector2(...scale).multiplyScalar(1/65535)}
 })
 // meshoptimizer source precision is preserved. The fourth word contains an
 // octahedral normal. Round it exactly as in the CPU byte-normal decoder.
 shader.vertexShader=`
 attribute vec4 surfaceKey;
 uniform vec3 lowCorner,extent3;
 uniform vec2 lowUV,extent2;
 vec3 unfurl(float bits){
  vec2 xy=(vec2(mod(bits,256.),floor(bits/256.))-128.)/127.;
  float z=1.-abs(xy.x)-abs(xy.y);
  if(z<0.)xy=(vec2(1.)-abs(xy.yx))*mix(vec2(-1.),vec2(1.),step(vec2(0.),xy));
  return floor(normalize(vec3(xy,z))*127.+.5)/127.;
 }
 `+shader.vertexShader
  .replace('#include <beginnormal_vertex>','vec3 objectNormal=unfurl(surfaceKey.w);')
  .replace('#include <begin_vertex>','vec3 transformed=lowCorner+surfaceKey.xyz*extent3;')
  .replace('surfaceUV=uv;','surfaceUV=lowUV+uv*extent2;')
  .replace('#include <uv_vertex>',T.ShaderChunk.uv_vertex.replace(/\buv\b/g,'(lowUV+uv*extent2)'))
}
function compactStatic(program,mat){
 const names=['map','normalMap','roughnessMap','metalnessMap','alphaMap','aoMap']
 if(names.some(k=>mat[k]&&(mat[k].channel!==0||mat[k].offset.lengthSq()||mat[k].rotation||mat[k].repeat.x!==1||mat[k].repeat.y!==1)))return
 program.vertexShader=program.vertexShader
  .replace('#include <shadowmap_pars_vertex>','').replace('#include <shadowmap_vertex>','')
  .replace('#include <worldpos_vertex>','')
  .replace('#include <uv_pars_vertex>','varying vec2 surfaceUV;')
  .replace('#include <uv_vertex>','surfaceUV=uv;')
  .replace('#include <fog_pars_vertex>','').replace('#include <fog_vertex>','')
  .replace(afterVertex,'').replace('actorCoord.z-=.00014;','')
  .replace('varying vec4 actorCoord;','').replace('varying vec3 worldSample;','')
 program.fragmentShader=program.fragmentShader
  .replace('#include <shadowmap_pars_fragment>',staticShadow)
  .replace('#include <lights_fragment_begin>', 'worldSample=cameraPosition-vViewPosition*mat3(viewMatrix);\n'+projectSun+'#include <lights_fragment_begin>')
  .replace('#include <uv_pars_fragment>','varying vec2 surfaceUV;\n'+commonUV+'\n')
  .replace('#include <fog_pars_fragment>',T.ShaderChunk.fog_pars_fragment.replace('varying float vFogDepth;','\n#define vFogDepth vViewPosition.z\n'))
  .replace('varying vec4 actorCoord;','uniform mat4 sunMatrix;vec4 actorCoord;')
  .replace('varying vec3 worldSample;','vec3 worldSample;')
  .replace('vec4 fRadiance=radianceField;',`
   actorCoord=sunMatrix*vec4(worldSample,1.);
   actorCoord.z-=.00014;
   vec4 fRadiance=radianceField;
  `)
}
function connect(mat,key,apply){
 const before=mat.onBeforeCompile,base=mat.customProgramCacheKey()
 mat.customProgramCacheKey=()=>base+'|'+key
 mat.onBeforeCompile=function(shader,renderer){before.call(this,shader,renderer);apply(shader)
  const direct=shader.fragmentShader.includes('vec2 surfaceUV;')?localLights.replace(
    /(getDirectionalLightInfo\( directionalLight, directLight \);)([\s\S]*?RE_Direct\( directLight,[^;]+;)/,
    '$1 if(dot(geometryNormal,directLight.direction)>0.){ $2 }'):localLights
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',direct)
  if(renderer?.isWebGLRenderer&&shader.fragmentShader.includes('float fVis=visibilityNow();')&&shader.fragmentShader.includes('float fSolar=mix(.32,')){
   // Combine static and moving occluders on the primary sun only.
   const pos=shader.fragmentShader.includes('actorCoord=sunMatrix*vec4(worldSample,1.);')?'sunMatrix*vec4(worldSample,1.)':'actorCoord'
   shader.fragmentShader=shader.fragmentShader.replace('float fVis=visibilityNow();','float fVis=1.;')
    .replace('getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] )','min(getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ), getShadow( actorsDepth, 1.0/actorTexel, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, COORD ))'.replace('COORD',pos))
  }
 }
 return mat
}

export function lighting(s){
 const plates=etching(all.get('o'))
 const remote92=etching(all.get('dp92'))
 const lowerBank=all.get('lv'),lowerUV=lowerBank.get(lowerBank.data.p),lowerZ=lowerBank.get(lowerBank.data.z,Int16Array)
 if(lowerUV.length!==182*81*12*4||lowerZ.length!==182*81)throw Error('Invalid radiance table')
 // A separate texture leaves both receiver tables below 4096 rows.
 // Source grid order and the source surface normals match the lower carpet.
 const bytes78=lowerBank.get(lowerBank.data.deck)
 if(bytes78.length!==1665*1281*4)throw Error('Invalid lower receiver field')
 const pix78=new Uint8Array(Math.ceil(bytes78.length/8192)*8192)
 pix78.set(bytes78)
 // The lower carpet now receives direct occlusion from the cached static depth
 // map rendered with the actual sun. Drop the obsolete baked solar term only.
 for(let k=2;k<bytes78.length;k+=4)pix78[k]=255
 const atlas78=new T.DataTexture(pix78,2048,pix78.length/8192,T.RGBAFormat)
 atlas78.minFilter=atlas78.magFilter=T.NearestFilter;atlas78.needsUpdate=true
 const bank=all.get('l'),data=bank.data
 const bytes=bank.get(data.tex),pix=new Uint8Array(Math.ceil(bytes.length/8192)*8192)
 pix.set(bytes)
 // gate111. Restore original exported terrain light values under retired
 // placements. Each of these 398 receiver RGB samples was 255,255,255 in
 // the pre-outer bake. Preserve bounce (A), dynamic shadow and old indices.
 {
  const [start,count]=data.snow[2]
  if(count!==897024||start<0||4*(start+count)>bytes.length)throw Error('gate111 terrain order')
  for(const [a,n] of [[118830,18],[118893,19],[118957,19],[119021,19],[119086,18],[119151,17],[119217,15],[119282,14],[119347,13],[119413,7],[119421,3],[119478,5],[119487,1],[119544,2],[122880,23],[122944,24],[123008,25],[123072,25],[123136,25],[123200,25],[123264,24],[123328,10],[123341,10],[123392,5],[123399,2],[123405,10],[123456,4],[123472,6],[123520,4],[123537,4],[123585,2]]){
   for(let j=4*(start+a),stop=j+n*4;j<stop;j+=4)pix[j]=pix[j+1]=pix[j+2]=255
  }
 }
 const atlas=new T.DataTexture(pix,2048,pix.length/8192,T.RGBAFormat)
 atlas.minFilter=atlas.magFilter=T.NearestFilter;atlas.needsUpdate=true
 const deckBank=all.get('d')
 const deck=new T.DataTexture(deckBank.get(deckBank.data.deck),4096,2048,T.RGBAFormat)
 deck.minFilter=deck.magFilter=T.LinearFilter;deck.needsUpdate=true
 const air=new T.Data3DTexture(deckBank.get(deckBank.data.air),...deckBank.data.size)
 air.format=T.RGFormat;air.type=T.UnsignedByteType;air.unpackAlignment=1
 air.minFilter=air.magFilter=T.LinearFilter;air.needsUpdate=true
 s.air=air
 const size=2048
 const depth=new T.DepthTexture(size,size,T.UnsignedIntType)
 depth.minFilter=depth.magFilter=T.LinearFilter
 depth.compareFunction=T.LessEqualCompare
 const buffer=new T.WebGLRenderTarget(size,size,{depthTexture:depth,depthBuffer:true,stencilBuffer:false,generateMipmaps:false})
 const ortho=new T.OrthographicCamera(-1700,1700,1700,-1700,1500,9800)
 const transform=new T.Matrix4(),bias=new T.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1)
 const a=Array.from({length:6},()=>new T.Vector4(0,0,-999,1)),b=a.map(z=>z.clone())
 const lowContact=v(),highContact=v()
 const common={lowContact:{value:lowContact},highContact:{value:highContact},deckLight:{value:deck},contactA:{value:a},contactB:{value:b},sunMatrix:{value:transform},actorsDepth:{value:depth},actorTexel:{value:new T.Vector2(1/size,1/size)}}
 const bright=new T.Color(1,1,1)
 common.silhouetteA={value:new T.Vector4()};common.silhouetteB={value:new T.Vector4()}
 buffer.texture.minFilter=buffer.texture.magFilter=T.NearestFilter
 common.blockerField={value:buffer.texture};common.lightScale={value:1/3400}
 const override=new T.MeshBasicMaterial({fog:false,toneMapped:false,side:T.DoubleSide})
 override.onBeforeCompile=shader=>{
  influences(shader)
  shader.fragmentShader=`
    void main(){
     float t=gl_FragCoord.z*255.;
     gl_FragColor=vec4(floor(t)/255.,fract(t),0.,1.);
    }`
 }
 s.renderer.initRenderTarget(buffer)
 const sunDir=s.sun.position.clone().sub(s.sun.target.position).normalize(),right=v().crossVectors(v(0,1),sunDir).normalize(),up=v().crossVectors(sunDir,right).normalize()
 ortho.layers.set(2)
 function shadow(c){
  const {renderer,scene}=s
  const center=view(c.p.p.clone().lerp(c.e.p,clamp(870/Math.max(c.gap,1),0,.48)))
  center.y+=185
  const span=clamp(850+c.gap*.55,1200,2460)
  const extent=Math.ceil(span/128)*128
  const step=extent*2/size
  common.lightScale.value=.5/extent
  if(extent!==ortho.right){
   ortho.left=ortho.bottom=-extent;ortho.right=ortho.top=extent;ortho.updateProjectionMatrix()
  }
  for(let axis of [right,up]){
   let x=center.dot(axis);center.addScaledVector(axis,Math.round(x/step)*step-x)
  }
  ortho.position.copy(center).addScaledVector(sunDir,5700);ortho.lookAt(center)
  ortho.updateMatrixWorld(true)
  transform.copy(bias).multiply(ortho.projectionMatrix).multiply(ortho.matrixWorldInverse)
  c.p.rig.boundsLight(transform,common.lightScale.value,common.silhouetteA.value)
  if(c.echo?.rig.body.visible){
   const a=common.silhouetteA.value,b=new T.Vector4()
   c.echo.rig.boundsLight(transform,common.lightScale.value,b)
   if(!c.p.rig.body.visible)a.copy(b)
   else{
    const x0=Math.min(a.x-a.z,b.x-b.z),x1=Math.max(a.x+a.z,b.x+b.z)
    const y0=Math.min(a.y-a.w,b.y-b.w),y1=Math.max(a.y+a.w,b.y+b.w)
    a.set((x0+x1)/2,(y0+y1)/2,(x1-x0)/2,(y1-y0)/2)
   }
  }
  c.e.rig.boundsLight(transform,common.lightScale.value,common.silhouetteB.value)
  if(__TEST__&&window.review?.noBounds)common.silhouetteA.value.set(.5,.5,2,2)
  const background=scene.background
  scene.background=bright
  scene.overrideMaterial=override
  const update=renderer.shadowMap.autoUpdate
  renderer.shadowMap.autoUpdate=false;renderer.setRenderTarget(buffer)
  renderer.render(scene,ortho)
  renderer.setRenderTarget(null);scene.overrideMaterial=null;scene.background=background
  renderer.shadowMap.autoUpdate=update
 }
 // The lower volume follows each staircase individually. Sample absolute
 // world height against each of the four neighbouring columns before blending.
 function lowerField(point,a,blend){
  const x=clamp((point.x+22440)/120,0,180.99999),y=clamp((point.y+4800)/120,0,79.99999)
  const i=Math.floor(x),j=Math.floor(y)
  a.multiplyScalar(1-blend)
  for(let u=0;u<4;u++){
   const m=i+(u&1),n=j+(u>>1),col=m*81+n
   const z=clamp((point.z+343-lowerZ[col]*.25)/120,0,10.99999),k=Math.floor(z),t=z-k
   const weight=blend*(1-Math.abs(x-m))*(1-Math.abs(y-n))/255
   const at=4*(12*col+k)
   a.x+=weight*mix(lowerUV[at],lowerUV[at+4],t)
   a.y+=weight*mix(lowerUV[at+1],lowerUV[at+5],t)
   a.z+=weight*255
   a.w+=weight*mix(lowerUV[at+3],lowerUV[at+7],t)
  }
 }
 function probe(unit){
  if(s.onIce||s.onMarsh){unit.rig.shade.set(1,1,1,0);return}
  let point=unit.p
  const qx=clamp((point.x+1200)/120,0,69.999),qy=clamp((point.y+2580)/120,0,42.999),qz=clamp((point.z+343)/120,0,18.999)
  const x=Math.floor(qx),y=Math.floor(qy),z=Math.floor(qz)
  const a=unit.rig.shade
  a.set(0,0,0,0)
  for(let j=0;j<8;j++){
   let i=x+(j&1),h=y+((j>>1)&1),k=z+(j>>2)
   const off=4*(data.probes+(i*44+h)*20+k)
   const w=(1-Math.abs(qx-i))*(1-Math.abs(qy-h))*(1-Math.abs(qz-k))/255
   a.x+=pix[off]*w;a.y+=pix[off+1]*w;a.z+=pix[off+2]*w;a.w+=pix[off+3]*w
  }
  if(point.x< -720){
   const f=clamp((-720-point.x)/480,0,1)
   lowerField(point,a,f*f*(3-2*f))
  }
 }
 const closeShadow=detailProjection(s)
 function actor(rig){
  if(rig.orbit){
   actor(rig.orbit)
   rig.orbit.body.layers.disable(3)
   rig.orbit.hair.layers.disable(3)
  }
  if(!rig.foe)closeShadow.assign(rig)
  rig.boundsLight=silhouette(rig)
  rig.shade=new T.Vector4(1,1,1,0)
  for(let o of [rig.body,...rig.gear||[]])o.layers.enable(2)
  for(let mat of rig.mat)connect(mat,rig.foe?'body':'body-close',shader=>{
   if(!rig.foe)closeShadow.expose(shader)
   Object.assign(shader.uniforms,common,{probeLight:{value:rig.shade}})
   shader.vertexShader=projection+'uniform vec4 probeLight;\n'+shader.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\n'+afterVertex+'actorCoord.z-=.00052; radianceField=probeLight;')
   shader.fragmentShader=header+shader.fragmentShader.replace('#include <aomap_fragment>','#include <aomap_fragment>\n'+actorResponse)
  })
 }
 const copies=new Map()
 function relief(source,part,kind='base',extent=null){
  if(!plates.slots[part]||source.alphaTest>.001||(__TEST__&&window.plainLod))return null
  const key=source.id+'|'+part+'|'+kind
  if(copies.has(key))return copies.get(key)
  const mat=source.clone()
  mat.defines={...source.defines}
  mat.userData.hook=mat.onBeforeCompile=source.userData.hook||T.Material.prototype.onBeforeCompile
  surface(mat,kind,0,extent,part);copies.set(key,mat)
  return mat
 }
 function surface(mat,kind='base',offset=0,extent=null,slot=null){
  const placed=kind==='placed'||kind==='ridge',inst=kind==='placed'||kind==='base'||kind==='fine',fine=kind==='fine'||kind==='snow'||kind==='base'
  return connect(mat,kind+(slot==null?'':'-carved'),shader=>{
   shader.uniforms.frostBits??={value:0}
   shader.fragmentShader='uniform int frostBits;\n'+shader.fragmentShader
   const lower78=kind==='snow'&&offset===-1
   Object.assign(shader.uniforms,common,{visibilityField:{value:lower78?atlas78:atlas},fieldBase:{value:lower78?0:offset}})
   if(placed){
    shader.vertexShader=projection+'attribute vec4 localLight;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n'+afterVertex+'actorCoord.z-=.00014; radianceField=localLight;')
   }else shader.vertexShader=projection+'uniform highp sampler2D visibilityField;\n'+
    (inst?'attribute float sampleIndex;':'uniform int fieldBase;')+(fine?'attribute float referencePoint;':'')+'\n'+
    shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n'+afterVertex+
    'actorCoord.z-=.00014; int indexField='+(inst?'int(sampleIndex+.25)':'fieldBase')+'+'+(fine?'int(referencePoint+.25)':'gl_VertexID')+
    '; radianceField=texelFetch(visibilityField,ivec2(indexField & 2047,indexField >> 11),0);')
   shader.fragmentShader=(inst?'':'#define WINTER_COVER\n')+header+shader.fragmentShader.replace('#include <aomap_fragment>','#include <aomap_fragment>\n'+response+(inst?`
    vec3 nSurface=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));
    float upNormal=clamp(dot(normal,nSurface),0.,1.);
    float cover=smoothstep(.04,.69,fSky);
    vec3 natural=mix(vec3(.58,.47,.412),vec3(.724,.71,.70),cover);
    vec3 lit=mix(natural,vec3(.94,.92,.89),upNormal*upNormal*cover);
    reflectedLight.indirectDiffuse*=lit;
    reflectedLight.directDiffuse*=lit;
    reflectedLight.directSpecular*=mix(.37,.89,cover);
    reflectedLight.indirectSpecular*=.53;
    ` : ''))
    .replace('#include <lights_physical_fragment>',`
      if(any(equal(floatBitsToUint(normal)&uvec3(0x7f800000u),uvec3(0x7f800000u)))||length(normal)<.05)normal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
      if(any(equal(floatBitsToUint(normal)&uvec3(0x7f800000u),uvec3(0x7f800000u))))normal=vec3(0.,0.,1.);
      #include <lights_physical_fragment>
    `).replace('#include <opaque_fragment>',`
     if(any(equal(floatBitsToUint(outgoingLight)&uvec3(0x7f800000u),uvec3(0x7f800000u))))outgoingLight=diffuseColor.rgb*.48;
     #include <opaque_fragment>
    `)
   if(inst&&!(__TEST__&&window.useLegacyST))compactStatic(shader,mat)
   if(extent)compressedVertex(shader,extent)
   if(slot!=null)(remote92.slots[slot]?remote92:plates).attach(shader,slot,kind!=='base')
   if(s.lens){
    shader.uniforms.airSun=s.dome.material.uniforms.dir
    shader.uniforms.airSeconds=s.dome.material.uniforms.t
    shader.fragmentShader='uniform vec3 airSun;uniform float airSeconds;\n'+polarAir+shader.fragmentShader.replace('#include <fog_fragment>',atmosphere)
   }
  })
 }
 function draw(c){
  probe(c.p);probe(c.e);if(c.echo)probe(c.echo)
  let i=0
  lowContact.setScalar(1e7);highContact.setScalar(-1e7)
  for(let unit of [c.p,c.e]){
   if(!unit.rig.body.visible)continue
   for(let info of Object.values(unit.feet)){
    const {a:heel,b:toe,gain}=info
    if(heel&&toe&&i<6){
     lowContact.min(heel);highContact.max(heel)
     a[i].set(heel.x,heel.y,heel.z,unit===c.p?1/206:1/490)
     b[i].set(toe.x,toe.y,toe.z,gain)
     i++
    }
   }
  }
  for(let j=i;j<b.length;j++)b[j].w=0
  lowContact.addScalar(-132);highContact.addScalar(132)
  // Animation has updated the joints. Other moving nodes are shared by both views.
  // Scene.updateMatrix() dirties the entire graph even for an unchanged
  // identity root. Keep explicit invalidation, parenting and transform edits.
  const root101=s.scene
  const arrivals101=root101.attached101
  if(arrivals101&&root101.matrixAutoUpdate&&!root101.parent&&root101.matrixWorldAutoUpdate){
   if(arrivals101.size){
    for(const o of arrivals101)if(o.parent===root101||o.parent===s.world)o.matrixWorldNeedsUpdate=true
    arrivals101.clear()
   }
   const changed101=root101.matrixWorldNeedsUpdate||root101.restore101===true
   root101.restore101=false
   root101.updateMatrix()
   root101.matrixWorldNeedsUpdate=changed101||!root101.matrix.equals(root101.matrixWorld)
   root101.matrixAutoUpdate=false
   try{root101.updateMatrixWorld()}finally{root101.matrixAutoUpdate=true}
  }else{
   if(arrivals101){root101.restore101=true;arrivals101.clear()}
   root101.updateMatrixWorld()
  }
  s.scene.matrixWorldAutoUpdate=false
  if(s.renderer.native)s.renderer.begin(true)
  else s.renderer.clock?.start(s.renderer.inspect)
  shadow(c);closeShadow.draw(sunDir,c)
  s.onIce?.reflect()
  if(s.onMarsh){s.onMarsh.lights.uniforms.optics.value.w=0;s.onMarsh.reflect(c)}
  if(s.lens)s.lens.draw(c);else s.renderer.render(s.scene,s.camera)
  if(s.renderer.native)s.renderer.submit()
  else s.renderer.clock?.stop()
  s.scene.matrixWorldAutoUpdate=true
 }
 function syncDirection(){
  sunDir.copy(s.sun.position).sub(s.sun.target.position).normalize()
  right.crossVectors(v(0,1),sunDir).normalize()
  up.crossVectors(sunDir,right).normalize()
 }
 return {data,actor,draw,syncDirection,surface,relief,depth,ortho,contacts:{contactA:common.contactA,contactB:common.contactB,lowContact:common.lowContact,highContact:common.highContact},casters:{sunMatrix:common.sunMatrix,actorsDepth:common.actorsDepth,actorTexel:common.actorTexel},promote:plates.promote,slice:(start,count)=>new Uint32Array(pix.buffer,start*4,count).slice()}
}

