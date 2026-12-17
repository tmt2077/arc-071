import * as T from 'three'
import {clamp} from './loader.js'

// The ordinary four-weight skin transform also accepts two additional influences.
// The same vertex program runs for silhouettes and the visible material.
export function influences(shader){
 const code=T.ShaderChunk
 shader.vertexShader='\n#ifdef USE_SKINNING\nattribute vec4 extraSkin;attribute vec3 weave;attribute vec3 fold;\n#endif\n'+shader.vertexShader
  .replace('#include <defaultnormal_vertex>',`
   #ifdef USE_SKINNING
    objectNormal=normalize(objectNormal+fold);
   #endif
   #include <defaultnormal_vertex>`)
  .replace('#include <project_vertex>',`
   #ifdef USE_SKINNING
    transformed+=weave;
   #endif
   #include <project_vertex>`)
  .replace('#include <skinbase_vertex>',code.skinbase_vertex+`
   #ifdef USE_SKINNING
    vec2 pairWeight=extraSkin.zw/65535.;
    mat4 carry=mat4(0.);
    if(pairWeight.x>0.)carry+=getBoneMatrix(extraSkin.x)*pairWeight.x;
    if(pairWeight.y>0.)carry+=getBoneMatrix(extraSkin.y)*pairWeight.y;
    float primary=1.-pairWeight.x-pairWeight.y;
   #endif`)
  .replace('#include <skinnormal_vertex>',code.skinnormal_vertex.replace('skinMatrix = bindMatrixInverse','skinMatrix = primary*skinMatrix+carry;\n skinMatrix = bindMatrixInverse'))
  .replace('#include <skinning_vertex>',code.skinning_vertex.replace('transformed = ( bindMatrixInverse','skinned=primary*skinned+carry*skinVertex;\n transformed = ( bindMatrixInverse'))
}
const layer=`
uniform sampler2D expression0;
uniform sampler2D expression1;
uniform sampler2D expression2;
uniform sampler2D normal0;
uniform sampler2D normal1;
uniform sampler2D normal2;
uniform vec3 expression;
`
function face(shader,weights,wrinkles){
 shader.uniforms.expression={value:weights}
 for(let i=0;i<3;i++){
  shader.uniforms['expression'+i]={value:wrinkles[i][0]}
  shader.uniforms['normal'+i]={value:wrinkles[i][1]}
 }
 const normal=T.ShaderChunk.normal_fragment_maps
 shader.fragmentShader=layer+shader.fragmentShader
  .replace('#include <map_fragment>',`
    vec3 complexion=texture2D(map,vMapUv).rgb;
    complexion=mix(complexion,texture2D(expression0,vMapUv).rgb,expression.x);
    complexion=mix(complexion,texture2D(expression1,vMapUv).rgb,expression.y);
    complexion=mix(complexion,texture2D(expression2,vMapUv).rgb,expression.z);
    diffuseColor.rgb*=complexion;
   `)
  .replace('#include <normal_fragment_maps>',`
    vec3 fineNormal=texture2D(normalMap,vNormalMapUv).xyz;
    fineNormal=mix(fineNormal,texture2D(normal0,vNormalMapUv).rgb,expression.x);
    fineNormal=mix(fineNormal,texture2D(normal1,vNormalMapUv).rgb,expression.y);
    fineNormal=mix(fineNormal,texture2D(normal2,vNormalMapUv).rgb,expression.z);
   `+normal.replace(/texture2D\(\s*normalMap,\s*vNormalMapUv\s*\)\.xyz/g,'fineNormal'))
}
function iris(shader){
 // The third globe shares the material but its original iris pole faces into the skull.
 // Select only that rigid island in the unposed mesh and project the source iris forward.
 shader.vertexShader='varying float middleEye;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
  #include <uv_vertex>
  middleEye=step(353.24,position.z);
  vMapUv=mix(vMapUv,vec2(.5)+vec2(position.y+.12,357.21-position.z)*(.115*.5/.22),middleEye);
 `)
 shader.fragmentShader='varying float middleEye;\n'+shader.fragmentShader
 .replace('#include <map_fragment>',`
  vec2 delta=vMapUv-vec2(.5);
  float irisR=length(delta);
  // The exported eye material uses a 0.22 mask radius, an 0.8 pupil, and a dark limbus.
  float pupil=1.-smoothstep(.106,.269,irisR);
  vec2 sampleAt=.5+delta*mix(1.,1.25,pupil);
  vec3 irisSample=texture2D(map,clamp(sampleAt,vec2(.001),vec2(.999))).rgb;
  float rim=1.-smoothstep(.012,.075,abs(irisR-.419));
  vec3 irisColor=irisSample*(1.-.53*rim)*vec3(1.18,1.158,1.093);
  vec3 sclera=mix(irisSample,vec3(.166,.156,.152),.214)*.625;
  float exposure=mix(.63,1.03,smoothstep(.24,.66,vMapUv.y));
  diffuseColor.rgb*=mix(vec3(1.),vec3(.187,.16,.134),middleEye);
  diffuseColor.rgb*=mix(irisColor,sclera,smoothstep(.412,.456,irisR))*exposure;
  `)
 .replace('#include <emissivemap_fragment>',`
  vec2 glintAt=vec2(.5)-vec2(mix(.046,.013,middleEye),.072)*(.5/.22);
  float dist=length(vMapUv-glintAt);
  float radius=mix(.072,.045,smoothstep(440.,1540.,length(vViewPosition)));
  radius=mix(radius,.066,middleEye);
  float footprint=.46*length(fwidth(vMapUv));
  float glint=max(0.,1.-dist/(radius+footprint))*(radius/(radius+footprint));
  totalEmissiveRadiance+=vec3(.786268,.846737,1.)*mix(1.59,.61,middleEye)*glint;
  totalEmissiveRadiance+=vec3(.31,.32,.35)*.065*exp(-42.*abs(irisR-.317))*smoothstep(.525,.80,vMapUv.y);
 `)
 .replace('#include <lights_fragment_end>',`
  #include <lights_fragment_end>
  // Corneal reflections follow the camera and eye normal. Use the same
  // two distant sources as the courtyard so catchlights roll off in profile.
  vec3 viewRay=normalize(vViewPosition);
  vec3 mirrorRay=reflect(-viewRay,normal)*mat3(viewMatrix);
  float skyReflection=smoothstep(.115,.80,mirrorRay.y);
  float whiteDot=pow(max(0.,dot(mirrorRay,normalize(vec3(.75,.44,.51)))),212.);
  float silkDot=pow(max(0.,dot(mirrorRay,normalize(vec3(-.37,.51,-.125)))),116.);
  float lidMask=smoothstep(.145,.321,vMapUv.y);
  float softEdge=pow(1.-clamp(dot(normal,viewRay),0.,1.),4.);
  totalEmissiveRadiance+=(1.-middleEye)*lidMask*(vec3(.006,.007,.009)+
    vec3(.64,.727,.88)*skyReflection*(.036+.068*softEdge)+
    vec3(1.,.92,.79)*.24*whiteDot+vec3(.75,.82,.92)*.052*silkDot);
  reflectedLight.directSpecular*=mix(.24,.108,middleEye);
  reflectedLight.indirectSpecular*=mix(.16,.072,middleEye);
 `)
}
export function materials(rig,mats,wrinkles){
 rig.weights=new T.Vector3()
 return mats.map((original,index)=>{
  const m=original.clone(),skin=index===1||index===5
  const trim=index===2||index===3||index===4||index===6
  if(index===7||index===8||index===9)m.color.multiplyScalar(.715)
  m.customProgramCacheKey=()=> 'channel-'+(index>=14||skin?index:trim?'trim':m.roughnessMap?'metal':'plain')
  m.onBeforeCompile=shader=>{
   influences(shader)
   if(index===5)face(shader,rig.weights,wrinkles)
   if(index===14)iris(shader)
   if(index===15||index===18){
    // Narrow lash triangles receive only broad specular light, preserving the diffuse silhouette.
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`
     #include <lights_fragment_end>
     reflectedLight.directSpecular*=.085;
     reflectedLight.indirectSpecular*=.145;
     totalEmissiveRadiance+=vec3(.0084,.0088,.0102);
    `)
   }
   if(index===17){
    shader.vertexShader='varying vec2 socketUV;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n socketUV=uv;')
    shader.fragmentShader='varying vec2 socketUV;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float upper=1.-smoothstep(0.,.63,socketUV.y);
      float lower=smoothstep(.75,.997,socketUV.y);
      float corners=smoothstep(.24,.497,abs(socketUV.x-.5));
      diffuseColor.a*=max(.20,max(corners,max(upper,.44*lower)));
      outgoingLight=vec3(.010,.006,.005);
      #include <opaque_fragment>
    `)
   }
   if(m.roughnessMap){
    const r=skin?'mix(.70,1.,packedSurface.r)':'clamp(roughness*packedSurface.r,.105,1.)'
    shader.fragmentShader=shader.fragmentShader
     .replace('#include <roughnessmap_fragment>','vec4 packedSurface=texture2D(roughnessMap,vRoughnessMapUv); float roughnessFactor='+r+';')
     .replace('#include <metalnessmap_fragment>','float metalnessFactor=metalness*packedSurface.g;')
     .replace('#include <lights_fragment_end>',`
       #include <lights_fragment_end>
       float occluded=mix(.18,1.,packedSurface.b);
       float incidence=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
       totalEmissiveRadiance*=mix(.16,1.42,pow(1.-incidence,1.6));
       reflectedLight.indirectDiffuse*=occluded;
       reflectedLight.indirectSpecular*=occluded;
      `)
   }
   if(trim){
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
     float ceiling=clamp(.58+.42*dot(normal,mat3(viewMatrix)*vec3(0.,1.,0.)),0.,1.);
     float shadowFill=1.-smoothstep(.019,.15,dot(outgoingLight,vec3(.21,.72,.07)));
     float relief=mix(.28,1.,packedSurface.b);
     outgoingLight+=vec3(.013,.018,.025)*shadowFill*ceiling*relief;
     // Bounce from the snow lightens the undersides of folds. Use reflected,
     // not view-facing, directions for the warm broad lobe on exposed metal.
     vec3 winterRay=reflect(-normalize(vViewPosition),normal)*mat3(viewMatrix);
     float winterBounce=1.-smoothstep(-.72,.44,winterRay.y);
     float bronze=pow(max(0.,dot(winterRay,normalize(vec3(-.06,-.48,.87)))),2.);
     vec3 broad=mix(vec3(.082,.093,.112),vec3(.136,.122,.11),winterBounce);
     vec3 snowMetal=broad+vec3(.176,.119,.059)*bronze;
     vec3 snowCloth=vec3(.113,.124,.147)*(.54+.6*ceiling);
     outgoingLight+=diffuseColor.rgb*mix(snowCloth,snowMetal,metalnessFactor)*relief*(.45+.55*fSky);
     #include <opaque_fragment>
    `)
   }
   if(skin){
    shader.fragmentShader=shader.fragmentShader
     .replace('#include <opaque_fragment>',`
      // Screen-space skin lighting in linear RGB. Keep relief in the specular
      // lobe, soften the low-frequency diffuse term under the cheekbone.
      vec3 keyL=normalize(mat3(viewMatrix)*vec3(.75,.44,.51));
      vec3 Vskin=normalize(vViewPosition);
      float grazing=1.-abs(dot(normal,Vskin));
      float diffuseWrap=smoothstep(-.64,.47,dot(normal,keyL));
      float facing=smoothstep(-.15,.80,dot(normal,keyL));
      float thickness=smoothstep(.20,1.,packedSurface.a);
      float recessed=mix(.15,1.,smoothstep(.12,.95,packedSurface.b));
      float detailView=1.-smoothstep(182.,578.,length(vViewPosition));
      float bounce=(.117+.33*detailView)*recessed*mix(.57,1.,thickness);
      vec3 diffuseOnly=outgoingLight-reflectedLight.indirectSpecular-reflectedLight.directSpecular;
      vec3 warmth=vec3(.205,.115,.080)*(diffuseWrap-facing)+vec3(.043,.035,.031);
      outgoingLight+=max(diffuseOnly,vec3(0.))*vec3(.71,1.02,1.18)*bounce;
      outgoingLight+=diffuseColor.rgb*(warmth+vec3(.051,.061,.083)*detailView)*recessed;
      outgoingLight+=diffuseColor.rgb*vec3(.138,.040,.021)*grazing*grazing*mix(.47,1.,1.-thickness);
      // Upward facing skin sees the bright winter dome even in facial shadow.
      vec3 cap=mat3(viewMatrix)*vec3(0.,1.,0.);
      float dome=smoothstep(-.18,.76,dot(normal,cap));
      outgoingLight+=diffuseColor.rgb*vec3(.202,.189,.171)*dome*recessed*detailView;
      float skinDepth=smoothstep(.12,.48,packedSurface.b);
      float thinFill=(1.-smoothstep(.024,.162,dot(outgoingLight,vec3(.21,.72,.07))))*skinDepth;
      outgoingLight+=vec3(.007,.0082,.0112)*detailView*thinFill;
      float fresnel=pow(grazing,4.)*.1;
      outgoingLight+=vec3(.085,.10,.122)*fresnel*recessed*packedSurface.g;
      #include <opaque_fragment>
      #ifndef TONE_MAPPING
       gl_FragColor.a=.082+.09*thickness;
      #endif
     `)
   }
  }
  return m
 })
}
export function expression(rig){
 function swing(k,r){
  const id=rig.pins[k]
  return clamp(rig.bones[id].quaternion.angleTo(rig.reference[k])/(r*Math.PI/180))
 }
 rig.weights.set(.63*swing('eye_up_l_01',30.4),.81*swing('eye_m_02',29.9),.22*swing('jaw_01',20.3))
}

