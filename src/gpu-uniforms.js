import * as T from 'three'

// Two std140 ranges per draw share a single upload. The material registry is
// built from compiled variants, including their array strides and byte offsets.
export function uniforms(r){
 const {device,memory}=r
 const bytes=12*1048576
 const stage=new ArrayBuffer(bytes),a=new Float32Array(stage),ii=new Int32Array(stage)
 const buf=memory.claim(device.createBuffer({size:bytes,label:'Frame parameters',usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),'buffers',bytes)
 const layout=device.createBindGroupLayout({entries:[0,1].map(binding=>({binding,visibility:binding===0?GPUShaderStage.VERTEX:GPUShaderStage.FRAGMENT,
  buffer:{type:'uniform',hasDynamicOffset:true,minBindingSize:1024}}))})
 const group=device.createBindGroup({layout,entries:[0,1].map(binding=>({binding,resource:{buffer:buf,size:1024}}))})
 const offsets=new Uint32Array(2)
 const pos=new T.Vector3(),v=new T.Vector3(),w=new T.Vector3(),rot=new T.Matrix4(),axis=new T.Matrix3()
 const direct=new Float32Array(16),hemi=new Float32Array(12),point=new Float32Array(24),shadow=new Float32Array(8)
 let mark=0,passId=0,projection,view,screen,scene,sun,ortho,wpx,hpx
 function c3(dest,j,x,scale=1){
  dest[j]=x.r*scale;dest[j+1]=x.g*scale;dest[j+2]=x.b*scale
 }
 function v3(dest,j,x){
  dest[j]=x.x;dest[j+1]=x.y;dest[j+2]=x.z
 }
 function m3(j,m){
  const e=m.elements
  for(let i=0;i<3;i++){
   a[j]=e[i*3];a[j+1]=e[i*3+1];a[j+2]=e[i*3+2];j+=4
  }
 }
 function begin(){mark=0}
 function flush(){if(mark>0)device.queue.writeBuffer(buf,0,stage,0,mark*4)}
 function start(root,cam,lights,main,width,height){
  passId++;scene=root;screen=main;projection=cam.projectionMatrix;view=cam.matrixWorldInverse
  wpx=2/width;hpx=2/height
  pos.setFromMatrixPosition(cam.matrixWorld);ortho=+!!cam.isOrthographicCamera
  direct.fill(0);hemi.fill(0);point.fill(0);shadow.fill(0)
  let dn=0,pn=0
  sun=null
  for(const l of lights){
   const p=l.matrixWorld,s=l.intensity
   if(l.isDirectionalLight&&dn<16){
    const j=l.castShadow?0:8
    v.setFromMatrixPosition(p).sub(w.setFromMatrixPosition(l.target.matrixWorld)).transformDirection(view)
    v3(direct,j,v);c3(direct,j+4,l.color,s)
    if(l.castShadow){
     sun=l.shadow
     shadow[0]=sun.intensity;shadow[1]=sun.bias;shadow[2]=sun.normalBias;shadow[3]=sun.radius
     shadow[4]=sun.mapSize.x;shadow[5]=sun.mapSize.y
    }
    dn+=8
   }else if(l.isPointLight&&pn<24){
    v.setFromMatrixPosition(p).applyMatrix4(view)
    v3(point,pn,v);c3(point,pn+4,l.color,s)
    point[pn+7]=l.distance;point[pn+8]=l.decay;pn+=12
   }else if(l.isHemisphereLight){
    v.setFromMatrixPosition(p).transformDirection(view)
    v3(hemi,0,v);c3(hemi,4,l.color,s);c3(hemi,8,l.groundColor,s)
   }
  }
 }
 function fill(program,m,o,p,face){
  const u=p.u
  if(mark*4>bytes-1024)throw Error('Too many draw ranges')
  const offset=mark
  mark+=Math.max(64,(program.bytes+255>>8)*64)
  for(let i=0;i<program.table.length;i++){
   const spec=program.table[i],key=spec[0],ty=spec[1],j=spec[2]+offset,n=spec[3]
   const x=u[key]?.value
   if(x!=null&&!x.isTexture){
    if(n&&ty==='vec4'){
     for(let k=0;k<n;k++)x[k].toArray(a,j+4*k)
    }else if(ty==='int'||ty==='bool')ii[j]=+x
    else if(ty==='float')a[j]=x
    else if(ty==='mat3')m3(j,x)
    else if(x.toArray)x.toArray(a,j)
    else if(x.length)a.set(x,j)
    continue
   }
   switch(key){
    case 'projectionMatrix':a.set(projection.elements,j);break
    case 'viewMatrix':a.set(view.elements,j);break
    case 'modelMatrix':a.set(o.matrixWorld.elements,j);break
    case 'modelViewMatrix':a.set(o.modelViewMatrix.elements,j);break
    case 'normalMatrix':m3(j,o.normalMatrix);break
    case 'bindMatrix':a.set(o.bindMatrix.elements,j);break
    case 'bindMatrixInverse':a.set(o.bindMatrixInverse.elements,j);break
    case 'cameraPosition':v3(a,j,pos);break
    case 'isOrthographic':ii[j]=ortho;break
    case 'clipToTexture':a[j]=screen?1:-1;break
    case 'pixelStep':a[j]=wpx;a[j+1]=hpx;break
    case 'diffuse':if(m.color)c3(a,j,m.color);break
    case 'emissive':if(m.emissive)c3(a,j,m.emissive,m.emissiveIntensity);break
    case 'opacity':a[j]=m.opacity;break
    case 'roughness':a[j]=m.roughness;break
    case 'metalness':a[j]=m.metalness;break
    case 'alphaTest':a[j]=m.alphaTest;break
    case 'normalScale':{
     const dir=face===1?-1:1
     a[j]=m.normalScale.x*dir;a[j+1]=m.normalScale.y*dir;break
    }
    case 'fogColor':if(scene.fog)c3(a,j,scene.fog.color);break
    case 'fogDensity':a[j]=scene.fog?.density||0;break
    case 'receiveShadow':ii[j]=+!!o.receiveShadow;break
    case 'toneMappingExposure':a[j]=r.toneMappingExposure;break
    case 'ambientLightColor':a[j]=a[j+1]=a[j+2]=0;break
    case 'directionalLights':a.set(direct,j);break
    case 'pointLights':a.set(n===2?point:point.subarray(0,12),j);break
    case 'hemisphereLights':a.set(hemi,j);break
    case 'directionalLightShadows':a.set(shadow,j);break
    case 'directionalShadowMatrix':if(sun)a.set(sun.matrix.elements,j);break
    case 'envMapIntensity':a[j]=m.envMap?m.envMapIntensity:scene.environmentIntensity||0;break
    case 'envMapRotation':{
     const angles=m.envMap?m.envMapRotation:scene.environmentRotation
     if(angles)m3(j,axis.setFromMatrix4(rot.makeRotationFromEuler(angles)).transpose())
     break
    }
    default:{
     if(key.endsWith('Transform')){
      const map=m[key.slice(0,-9)]
      if(map){if(map.matrixAutoUpdate)map.updateMatrix();m3(j,map.matrix)}
     }else if(__TEST__&&!r.unassigned.has(key)){
      r.unassigned.add(key);console.info('unbound variable',key,program.index)
     }
    }
   }
  }
  return offset*4
 }
 function bind(pass,vertex,fragment,m,o,p,face,store){
  offsets[0]=fill(vertex,m,o,p,face)
  if(store.at===passId&&store.receives===o.receiveShadow&&store.face===face)offsets[1]=store.offset
  else{
   store.face=face;store.receives=o.receiveShadow;store.at=passId
   offsets[1]=store.offset=fill(fragment,m,o,p,face)
  }
  pass.setBindGroup(0,group,offsets,0,2)
 }
 return {layout,begin,flush,start,bind}
}
