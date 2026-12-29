import * as T from 'three'
import {view,clamp,smooth,all} from './loader.js'
import {influences} from './skin.js'

// The courtyard cascade covers a wide fight. In inspection mode there is also
// a small moving projection around the head, shoulders and upper chest.
export function detailProjection(s){
 const dim=Math.min(2048,s.renderer.capabilities.maxTextureSize)
 const z=new T.DepthTexture(dim,dim,T.UnsignedIntType)
 z.minFilter=z.magFilter=T.LinearFilter
 z.compareFunction=T.LessEqualCompare
 const rt=new T.WebGLRenderTarget(dim,dim,{depthTexture:z,depthBuffer:true,stencilBuffer:false,generateMipmaps:false})
 const eye=new T.OrthographicCamera(-82,82,82,-82,6,705)
 eye.layers.set(3)
 const m=new T.Matrix4(),bias=new T.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1)
 const depth=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false,fog:false,toneMapped:false})
 depth.onBeforeCompile=shader=>{influences(shader);shader.fragmentShader='void main(){gl_FragColor=vec4(1.);}'}
 const uniforms={poseAmount:{value:new T.Vector3(0,1,0)},localEye:{value:m},localMap:{value:z},localAmount:{value:0},localPixel:{value:1/dim}}
 let player,tuft
 function assign(rig){
  player=rig
  const fields=all.get('f'),layers=fields.get(fields.data.hemisphere)
  for(let mesh of [rig.body,...rig.gear]){
   const geom=mesh.geometry
   const values=mesh===rig.body?layers:new Uint8Array(geom.attributes.position.count*4).fill(255)
   if(values.length!==geom.attributes.position.count*4)throw Error('遮蔽数据没有对应当前角色')
   geom.setAttribute('dressing',new T.BufferAttribute(values,4,true))
  }
  for(const obj of [rig.body,...rig.gear,rig.hair])obj.layers.enable(3)
  const strand=rig.hair.material[0]
  tuft=new T.ShaderMaterial({side:T.DoubleSide,colorWrite:false,depthWrite:true,
    vertexShader:strand.vertexShader.replace('float width=max(r,minimum','float width=max(.74*r,.35*minimum'),
    fragmentShader:'void main(){gl_FragColor=vec4(1.);}',uniforms:strand.uniforms})
 }
 function expose(shader){
  Object.assign(shader.uniforms,uniforms)
  shader.vertexShader='attribute vec4 dressing; varying vec2 dressAO;uniform vec3 poseAmount;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   // Limit the close occlusion pass to the collar, clothing and hairline.
   float rim=smoothstep(11.2,14.6,abs(position.y))*smoothstep(349.,358.,position.z);
   float region=max(1.-smoothstep(323.,332.,position.z),max(rim,smoothstep(359.,365.,position.z)));
   dressAO=vec2(dot(dressing.rgb,poseAmount),region);
  `)
  shader.fragmentShader=`
    varying vec2 dressAO;
    uniform highp sampler2DShadow localMap;
    uniform mat4 localEye;
    uniform float localAmount,localPixel;
    float garmentShade(vec3 hit,vec3 nrm){
     if(localAmount<.006)return 1.;
     vec3 p=(localEye*vec4(hit,1.)).xyz;
     float weight=localAmount*(1.-smoothstep(.379,.493,max(abs(p.x-.5),abs(p.y-.5))));
     if(weight<.005)return 1.;
     vec3 n=mat3(localEye)*nrm;
     p+=.062*n;
     p.z-=.000074;
     // Bias against the local receiver plane instead of lifting all fragments.
     float grad=max(.17,abs(n.z)*699.);
     vec2 slope=clamp(n.xy*164./grad,vec2(-2.),vec2(2.))*.2346;
     float v=0.;
     vec2 d=vec2(.645,.12);
     // Expand the comparison taps explicitly. ANGLE otherwise translates this
     // to a conditional SampleCmp loop and can infer undefined gradients.
     ${Array.from({length:12},(_,i)=>`{
      vec2 delta=d*localPixel;
      v+=textureLod(localMap,p+vec3(delta,-max(0.,dot(slope,delta))),0.);
      d=mat2(-.73737,-.67549,.67549,-.73737)*d;
      d*=${Math.sqrt((i+1.5)/(i+.5)).toFixed(10)};
     }`).join('\n')}
     return mix(1.,v/12.,weight);
    }
  `+shader.fragmentShader.replace('#include <aomap_fragment>',`
   #include <aomap_fragment>
   float shoulder=mix(1.,garmentShade(worldSample,normalize(normal*mat3(viewMatrix))),dressAO.y);
   float opening=mix(1.,smoothstep(.018,.974,dressAO.x),dressAO.y);
   float wornCloth=mix(.253,1.,opening);
   reflectedLight.indirectDiffuse*=wornCloth;
   reflectedLight.directDiffuse*=mix(.56,1.,opening);
   reflectedLight.directSpecular*=mix(.21,1.,opening);
   reflectedLight.indirectSpecular*=wornCloth;
   reflectedLight.directDiffuse*=mix(.35,1.,shoulder);
   reflectedLight.directSpecular*=mix(.087,1.,shoulder);
   reflectedLight.indirectDiffuse*=mix(.913,1.,shoulder);
  `)
 }
 function draw(dir,c){
  const gait=smooth(c.p.vel.length(),120,461)
  const action=c.p.action?.name&&!c.p.action.name.startsWith('Turn')
  const studio=action?0:1.-gait
  uniforms.poseAmount.value.lerp(new T.Vector3(action?1.:0.,studio,action?0.:gait),.235)
  uniforms.localAmount.value=1.-smooth(s.distance||1.e6,480,699)
  if(__TEST__&&window.review?.localA===0){uniforms.localAmount.value=0;uniforms.poseAmount.value.set(10,10,10)}
  if(__TEST__&&window.review?.localA===2)uniforms.localAmount.value=0
  if(uniforms.localAmount.value<.006)return
  const {scene,renderer}=s,center=view(player.pin('head'))
  center.y-=16.
  const axis=new T.Vector3().crossVectors(new T.Vector3(0,1,0),dir).normalize()
  const other=new T.Vector3().crossVectors(dir,axis)
  const cell=164/dim
  for(let a of [axis,other]){
   let x=center.dot(a)
   center.addScaledVector(a,Math.round(x/cell)*cell-x)
  }
  eye.position.copy(center).addScaledVector(dir,374);eye.lookAt(center);eye.updateMatrixWorld(true)
  m.copy(bias).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse)
  let items=player.avatar?[player.avatar.mesh]:[player.body,...player.gear,player.hair]
  const prev=items.map(o=>o.material)
  let last=renderer.getRenderTarget(),bg=scene.background
  try{
   items.forEach(o=>o.material=o===player.hair?tuft:depth)
   scene.background=null;renderer.setRenderTarget(rt);renderer.render(scene,eye)
  }finally{
   renderer.setRenderTarget(last);scene.background=bg
   items.forEach((o,i)=>o.material=prev[i])
  }
 }
 s.renderer.initRenderTarget(rt)
 return {draw,expose,assign}
}
