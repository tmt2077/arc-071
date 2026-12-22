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
 const slots99=Object.assign(Object.create(null),{"projectionMatrix":1,"viewMatrix":2,"modelMatrix":3,"modelViewMatrix":4,"normalMatrix":5,"bindMatrix":6,"bindMatrixInverse":7,"cameraPosition":8,"isOrthographic":9,"clipToTexture":10,"pixelStep":11,"diffuse":12,"emissive":13,"opacity":14,"roughness":15,"metalness":16,"alphaTest":17,"normalScale":18,"fogColor":19,"fogDensity":20,"receiveShadow":21,"toneMappingExposure":22,"ambientLightColor":23,"directionalLights":24,"pointLights":25,"hemisphereLights":26,"directionalLightShadows":27,"directionalShadowMatrix":28,"envMapIntensity":29,"envMapRotation":30})
 function bind99(rows){
  return rows.map(([k,t,o,n])=>[k,t,o,n,slots99[k]||0,k.endsWith('Transform')?k.slice(0,-9):null])
 }
 function m499(j,m){
  const x=m.elements
  a[j]=x[0];a[j+1]=x[1];a[j+2]=x[2];a[j+3]=x[3]
  a[j+4]=x[4];a[j+5]=x[5];a[j+6]=x[6];a[j+7]=x[7]
  a[j+8]=x[8];a[j+9]=x[9];a[j+10]=x[10];a[j+11]=x[11]
  a[j+12]=x[12];a[j+13]=x[13];a[j+14]=x[14];a[j+15]=x[15]
 }
 function hasBlock99(t){
  return t.length>=7&&t[0][0]==='modelMatrix'&&t[0][2]===0&&
   t[1][0]==='modelViewMatrix'&&t[1][2]===16&&
   t[2][0]==='projectionMatrix'&&t[2][2]===32&&
   t[3][0]==='viewMatrix'&&t[3][2]===48&&
   t[4][0]==='normalMatrix'&&t[4][2]===64&&
   t[5][0]==='cameraPosition'&&t[5][2]===76&&
   t[6][0]==='isOrthographic'&&t[6][2]===79
 }
 function fill(program,m,o,p,face){
  const u=p.u
  if(mark*4>bytes-1024)throw Error('Too many draw ranges')
  const offset=mark
  mark+=Math.max(64,(program.bytes+255>>8)*64)
  let i99=0
  // Preserve per-object overrides, including explicit zero and false.
  if((program.block99??=hasBlock99(program.table))&&
   u.modelMatrix?.value==null&&u.modelViewMatrix?.value==null&&u.projectionMatrix?.value==null&&
   u.viewMatrix?.value==null&&u.normalMatrix?.value==null&&u.cameraPosition?.value==null&&u.isOrthographic?.value==null){
   m499(offset,o.matrixWorld);m499(offset+16,o.modelViewMatrix)
   m499(offset+32,projection);m499(offset+48,view)
   m3(offset+64,o.normalMatrix);v3(a,offset+76,pos);ii[offset+79]=ortho
   i99=7
  }
  const desc99=program.desc99??=bind99(program.table)
  for(let i=i99;i<desc99.length;i++){
   const spec=desc99[i],key=spec[0],ty=spec[1],j=spec[2]+offset,n=spec[3]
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
   switch(spec[4]){
    case 1 /* projectionMatrix */:a.set(projection.elements,j);break
    case 2 /* viewMatrix */:a.set(view.elements,j);break
    case 3 /* modelMatrix */:a.set(o.matrixWorld.elements,j);break
    case 4 /* modelViewMatrix */:a.set(o.modelViewMatrix.elements,j);break
    case 5 /* normalMatrix */:m3(j,o.normalMatrix);break
    case 6 /* bindMatrix */:a.set(o.bindMatrix.elements,j);break
    case 7 /* bindMatrixInverse */:a.set(o.bindMatrixInverse.elements,j);break
    case 8 /* cameraPosition */:v3(a,j,pos);break
    case 9 /* isOrthographic */:ii[j]=ortho;break
    case 10 /* clipToTexture */:a[j]=screen?1:-1;break
    case 11 /* pixelStep */:a[j]=wpx;a[j+1]=hpx;break
    case 12 /* diffuse */:if(m.color)c3(a,j,m.color);break
    case 13 /* emissive */:if(m.emissive)c3(a,j,m.emissive,m.emissiveIntensity);break
    case 14 /* opacity */:a[j]=m.opacity;break
    case 15 /* roughness */:a[j]=m.roughness;break
    case 16 /* metalness */:a[j]=m.metalness;break
    case 17 /* alphaTest */:a[j]=m.alphaTest;break
    case 18 /* normalScale */:{
     const dir=face===1?-1:1
     a[j]=m.normalScale.x*dir;a[j+1]=m.normalScale.y*dir;break
    }
    case 19 /* fogColor */:if(scene.fog)c3(a,j,scene.fog.color);break
    case 20 /* fogDensity */:a[j]=scene.fog?.density||0;break
    case 21 /* receiveShadow */:ii[j]=+!!o.receiveShadow;break
    case 22 /* toneMappingExposure */:a[j]=r.toneMappingExposure;break
    case 23 /* ambientLightColor */:a[j]=a[j+1]=a[j+2]=0;break
    case 24 /* directionalLights */:a.set(direct,j);break
    case 25 /* pointLights */:a.set(n===2?point:point.subarray(0,12),j);break
    case 26 /* hemisphereLights */:a.set(hemi,j);break
    case 27 /* directionalLightShadows */:a.set(shadow,j);break
    case 28 /* directionalShadowMatrix */:if(sun)a.set(sun.matrix.elements,j);break
    case 29 /* envMapIntensity */:a[j]=m.envMap?m.envMapIntensity:scene.environmentIntensity||0;break
    case 30 /* envMapRotation */:{
     const angles=m.envMap?m.envMapRotation:scene.environmentRotation
     if(angles)m3(j,axis.setFromMatrix4(rot.makeRotationFromEuler(angles)).transpose())
     break
    }
    default:{
     if(spec[5]!==null){
      const map=m[spec[5]]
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
