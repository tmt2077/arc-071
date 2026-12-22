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
 const specs107=new Map([[[["modelMatrix","mat4",0,0],["modelViewMatrix","mat4",16,0],["projectionMatrix","mat4",32,0],["viewMatrix","mat4",48,0],["normalMatrix","mat3",64,0],["cameraPosition","vec3",76,0],["isOrthographic","bool",79,0],["sunMatrix","mat4",80,0],["clipToTexture","float",96,0]],[1,0,0]],[[["viewMatrix","mat4",0,0],["cameraPosition","vec3",16,0],["isOrthographic","bool",19,0],["airSun","vec3",20,0],["airSeconds","float",23,0],["contactA","vec4",24,6],["contactB","vec4",48,6],["lowContact","vec3",72,0],["highContact","vec3",76,0],["actorTexel","vec2",80,0],["silhouetteA","vec4",84,0],["silhouetteB","vec4",88,0],["sunMatrix","mat4",92,0],["frostBits","int",108,0],["diffuse","vec3",112,0],["emissive","vec3",116,0],["roughness","float",119,0],["metalness","float",120,0],["opacity","float",121,0],["envMapIntensity","float",122,0],["envMapRotation","mat3",124,0],["fogColor","vec3",136,0],["fogDensity","float",139,0],["receiveShadow","bool",140,0],["ambientLightColor","vec3",144,0],["directionalLights","DirectionalLight",148,2],["pointLights","PointLight",164,2],["hemisphereLights","HemisphereLight",188,1],["directionalShadowMatrix","mat4",200,1],["directionalLightShadows","DirectionalLightShadow",216,1],["normalScale","vec2",224,0]],[2,0,0,0,1,24]],[[["viewMatrix","mat4",0,0],["cameraPosition","vec3",16,0],["isOrthographic","bool",19,0],["airSun","vec3",20,0],["airSeconds","float",23,0],["contactA","vec4",24,6],["contactB","vec4",48,6],["lowContact","vec3",72,0],["highContact","vec3",76,0],["actorTexel","vec2",80,0],["silhouetteA","vec4",84,0],["silhouetteB","vec4",88,0],["sunMatrix","mat4",92,0],["frostBits","int",108,0],["diffuse","vec3",112,0],["emissive","vec3",116,0],["roughness","float",119,0],["metalness","float",120,0],["opacity","float",121,0],["envMapIntensity","float",122,0],["envMapRotation","mat3",124,0],["fogColor","vec3",136,0],["fogDensity","float",139,0],["receiveShadow","bool",140,0],["ambientLightColor","vec3",144,0],["directionalLights","DirectionalLight",148,2],["pointLights","PointLight",164,2],["hemisphereLights","HemisphereLight",188,1],["directionalShadowMatrix","mat4",200,1],["directionalLightShadows","DirectionalLightShadow",216,1]],[2,0,0,0,0,24]],[[["viewMatrix","mat4",0,0],["cameraPosition","vec3",16,0],["isOrthographic","bool",19,0],["airSun","vec3",20,0],["airSeconds","float",23,0],["lightScale","float",24,0],["contactA","vec4",28,6],["contactB","vec4",52,6],["lowContact","vec3",76,0],["highContact","vec3",80,0],["actorTexel","vec2",84,0],["silhouetteA","vec4",88,0],["silhouetteB","vec4",92,0],["sunMatrix","mat4",96,0],["frostBits","int",112,0],["diffuse","vec3",116,0],["emissive","vec3",120,0],["roughness","float",123,0],["metalness","float",124,0],["opacity","float",125,0],["envMapIntensity","float",126,0],["envMapRotation","mat3",128,0],["fogColor","vec3",140,0],["fogDensity","float",143,0],["receiveShadow","bool",144,0],["ambientLightColor","vec3",148,0],["directionalLights","DirectionalLight",152,2],["pointLights","PointLight",168,1],["hemisphereLights","HemisphereLight",180,1],["directionalShadowMatrix","mat4",192,1],["directionalLightShadows","DirectionalLightShadow",208,1],["normalScale","vec2",216,0]],[2,4,24,0,1,12]],[[["viewMatrix","mat4",0,0],["cameraPosition","vec3",16,0],["isOrthographic","bool",19,0],["airSun","vec3",20,0],["airSeconds","float",23,0],["contactA","vec4",24,6],["contactB","vec4",48,6],["lowContact","vec3",72,0],["highContact","vec3",76,0],["actorTexel","vec2",80,0],["silhouetteA","vec4",84,0],["silhouetteB","vec4",88,0],["sunMatrix","mat4",92,0],["frostBits","int",108,0],["diffuse","vec3",112,0],["emissive","vec3",116,0],["roughness","float",119,0],["metalness","float",120,0],["opacity","float",121,0],["alphaTest","float",122,0],["envMapIntensity","float",123,0],["envMapRotation","mat3",124,0],["fogColor","vec3",136,0],["fogDensity","float",139,0],["receiveShadow","bool",140,0],["ambientLightColor","vec3",144,0],["directionalLights","DirectionalLight",148,2],["pointLights","PointLight",164,2],["hemisphereLights","HemisphereLight",188,1],["directionalShadowMatrix","mat4",200,1],["directionalLightShadows","DirectionalLightShadow",216,1]],[2,0,0,1,0,24]],[[["modelMatrix","mat4",0,0],["modelViewMatrix","mat4",16,0],["projectionMatrix","mat4",32,0],["viewMatrix","mat4",48,0],["normalMatrix","mat3",64,0],["cameraPosition","vec3",76,0],["isOrthographic","bool",79,0],["lowCorner","vec3",80,0],["extent3","vec3",84,0],["lowUV","vec2",88,0],["extent2","vec2",90,0],["sunMatrix","mat4",92,0],["clipToTexture","float",108,0]],[1,0,1]],[[["viewMatrix","mat4",0,0],["cameraPosition","vec3",16,0],["isOrthographic","bool",19,0],["airSun","vec3",20,0],["airSeconds","float",23,0],["lightScale","float",24,0],["contactA","vec4",28,6],["contactB","vec4",52,6],["lowContact","vec3",76,0],["highContact","vec3",80,0],["actorTexel","vec2",84,0],["silhouetteA","vec4",88,0],["silhouetteB","vec4",92,0],["sunMatrix","mat4",96,0],["frostBits","int",112,0],["diffuse","vec3",116,0],["emissive","vec3",120,0],["roughness","float",123,0],["metalness","float",124,0],["opacity","float",125,0],["envMapIntensity","float",126,0],["envMapRotation","mat3",128,0],["fogColor","vec3",140,0],["fogDensity","float",143,0],["receiveShadow","bool",144,0],["ambientLightColor","vec3",148,0],["directionalLights","DirectionalLight",152,2],["pointLights","PointLight",168,2],["hemisphereLights","HemisphereLight",192,1],["directionalShadowMatrix","mat4",204,1],["directionalLightShadows","DirectionalLightShadow",220,1],["normalScale","vec2",228,0]],[2,4,24,0,1,24]],[[["modelMatrix","mat4",0,0],["modelViewMatrix","mat4",16,0],["projectionMatrix","mat4",32,0],["viewMatrix","mat4",48,0],["normalMatrix","mat3",64,0],["cameraPosition","vec3",76,0],["isOrthographic","bool",79,0],["plateLow","vec3",80,0],["plateScale","vec3",84,0],["lowCorner","vec3",88,0],["extent3","vec3",92,0],["lowUV","vec2",96,0],["extent2","vec2",98,0],["sunMatrix","mat4",100,0],["clipToTexture","float",116,0]],[1,1,1]],[[["viewMatrix","mat4",0,0],["cameraPosition","vec3",16,0],["isOrthographic","bool",19,0],["airSun","vec3",20,0],["airSeconds","float",23,0],["plateLow","vec3",24,0],["plateScale","vec3",28,0],["plateOrigin","vec4",32,0],["plateTexel","vec2",36,0],["contactA","vec4",40,6],["contactB","vec4",64,6],["lowContact","vec3",88,0],["highContact","vec3",92,0],["actorTexel","vec2",96,0],["silhouetteA","vec4",100,0],["silhouetteB","vec4",104,0],["sunMatrix","mat4",108,0],["frostBits","int",124,0],["diffuse","vec3",128,0],["emissive","vec3",132,0],["roughness","float",135,0],["metalness","float",136,0],["opacity","float",137,0],["envMapIntensity","float",138,0],["envMapRotation","mat3",140,0],["fogColor","vec3",152,0],["fogDensity","float",155,0],["receiveShadow","bool",156,0],["ambientLightColor","vec3",160,0],["directionalLights","DirectionalLight",164,2],["pointLights","PointLight",180,2],["hemisphereLights","HemisphereLight",204,1],["directionalShadowMatrix","mat4",216,1],["directionalLightShadows","DirectionalLightShadow",232,1],["normalScale","vec2",240,0]],[2,16,0,0,1,24]],[[["viewMatrix","mat4",0,0],["cameraPosition","vec3",16,0],["isOrthographic","bool",19,0],["airSun","vec3",20,0],["airSeconds","float",23,0],["plateLow","vec3",24,0],["plateScale","vec3",28,0],["plateOrigin","vec4",32,0],["plateTexel","vec2",36,0],["contactA","vec4",40,6],["contactB","vec4",64,6],["lowContact","vec3",88,0],["highContact","vec3",92,0],["actorTexel","vec2",96,0],["silhouetteA","vec4",100,0],["silhouetteB","vec4",104,0],["sunMatrix","mat4",108,0],["frostBits","int",124,0],["diffuse","vec3",128,0],["emissive","vec3",132,0],["roughness","float",135,0],["metalness","float",136,0],["opacity","float",137,0],["envMapIntensity","float",138,0],["envMapRotation","mat3",140,0],["fogColor","vec3",152,0],["fogDensity","float",155,0],["receiveShadow","bool",156,0],["ambientLightColor","vec3",160,0],["directionalLights","DirectionalLight",164,2],["pointLights","PointLight",180,2],["hemisphereLights","HemisphereLight",204,1],["directionalShadowMatrix","mat4",216,1],["directionalLightShadows","DirectionalLightShadow",232,1]],[2,16,0,0,0,24]],[[["viewMatrix","mat4",0,0],["cameraPosition","vec3",16,0],["isOrthographic","bool",19,0],["airSun","vec3",20,0],["airSeconds","float",23,0],["plateLow","vec3",24,0],["plateScale","vec3",28,0],["plateOrigin","vec4",32,0],["plateTexel","vec2",36,0],["lightScale","float",38,0],["contactA","vec4",40,6],["contactB","vec4",64,6],["lowContact","vec3",88,0],["highContact","vec3",92,0],["actorTexel","vec2",96,0],["silhouetteA","vec4",100,0],["silhouetteB","vec4",104,0],["sunMatrix","mat4",108,0],["frostBits","int",124,0],["diffuse","vec3",128,0],["emissive","vec3",132,0],["roughness","float",135,0],["metalness","float",136,0],["opacity","float",137,0],["envMapIntensity","float",138,0],["envMapRotation","mat3",140,0],["fogColor","vec3",152,0],["fogDensity","float",155,0],["receiveShadow","bool",156,0],["ambientLightColor","vec3",160,0],["directionalLights","DirectionalLight",164,2],["pointLights","PointLight",180,2],["hemisphereLights","HemisphereLight",204,1],["directionalShadowMatrix","mat4",216,1],["directionalLightShadows","DirectionalLightShadow",232,1],["normalScale","vec2",240,0]],[2,16,38,0,1,24]],[[["modelMatrix","mat4",0,0],["modelViewMatrix","mat4",16,0],["projectionMatrix","mat4",32,0],["viewMatrix","mat4",48,0],["normalMatrix","mat3",64,0],["cameraPosition","vec3",76,0],["isOrthographic","bool",79,0],["plateLow","vec3",80,0],["plateScale","vec3",84,0],["sunMatrix","mat4",88,0],["clipToTexture","float",104,0]],[1,1,0]]].map(([table,id])=>[JSON.stringify(table),id]))
 const single107=point.subarray(0,12),angles107=new T.Euler(),env107=new T.Matrix3()
 let ready107=false
 function writeVertex107(kind,base,u){
  if(!u.sunMatrix?.value?.isMatrix4||u.clipToTexture?.value!=null)return false
  if(kind[1]&&(!u.plateLow?.value?.isVector3||!u.plateScale?.value?.isVector3))return false
  if(kind[2]&&(!u.lowCorner?.value?.isVector3||!u.extent3?.value?.isVector3||!u.lowUV?.value?.isVector2||!u.extent2?.value?.isVector2))return false
  let j=base+80
  if(kind[1]){
   v3(a,j,u.plateLow.value);v3(a,j+4,u.plateScale.value);j+=8
  }
  if(kind[2]){
   v3(a,j,u.lowCorner.value);v3(a,j+4,u.extent3.value)
   u.lowUV.value.toArray(a,j+8);u.extent2.value.toArray(a,j+10);j+=12
  }
  m499(j,u.sunMatrix.value);a[j+16]=screen?1:-1
  return true
 }
 function writeLight107(kind,offset,m,o,u,face){
  if(!m.isMeshStandardMaterial||!scene.fog||!u.airSun?.value?.isVector3||typeof u.airSeconds?.value!=='number'||
   !u.sunMatrix?.value?.isMatrix4||typeof u.frostBits?.value!=='number'||!u.lowContact?.value?.isVector3||
   !u.highContact?.value?.isVector3||!u.actorTexel?.value?.isVector2||!u.silhouetteA?.value?.isVector4||!u.silhouetteB?.value?.isVector4)return false
  const ca=u.contactA?.value,cb=u.contactB?.value
  if(ca?.length!==6||cb?.length!==6)return false
  if(u.viewMatrix?.value!=null||u.cameraPosition?.value!=null||u.isOrthographic?.value!=null||
   u.diffuse?.value!=null||u.emissive?.value!=null||u.roughness?.value!=null||u.metalness?.value!=null||
   u.opacity?.value!=null||u.alphaTest?.value!=null||u.envMapIntensity?.value!=null||u.envMapRotation?.value!=null||
   u.fogColor?.value!=null||u.fogDensity?.value!=null||u.receiveShadow?.value!=null||u.ambientLightColor?.value!=null||
   u.directionalLights?.value!=null||u.pointLights?.value!=null||u.hemisphereLights?.value!=null||
   u.directionalShadowMatrix?.value!=null||u.directionalLightShadows?.value!=null||u.normalScale?.value!=null)return false
  const shift=kind[1],j=offset+shift
  if(kind[2]&&typeof u.lightScale?.value!=='number')return false
  if(shift===16&&(!u.plateLow?.value?.isVector3||!u.plateScale?.value?.isVector3||!u.plateOrigin?.value?.isVector4||!u.plateTexel?.value?.isVector2))return false
  m499(offset,view);v3(a,offset+16,pos);ii[offset+19]=ortho
  v3(a,offset+20,u.airSun.value);a[offset+23]=u.airSeconds.value
  if(shift===16){
   v3(a,offset+24,u.plateLow.value);v3(a,offset+28,u.plateScale.value)
   u.plateOrigin.value.toArray(a,offset+32);u.plateTexel.value.toArray(a,offset+36)
  }
  if(kind[2])a[offset+kind[2]]=u.lightScale.value
  for(let i=0;i<6;i++){ca[i].toArray(a,j+24+4*i);cb[i].toArray(a,j+48+4*i)}
  v3(a,j+72,u.lowContact.value);v3(a,j+76,u.highContact.value)
  u.actorTexel.value.toArray(a,j+80)
  u.silhouetteA.value.toArray(a,j+84);u.silhouetteB.value.toArray(a,j+88)
  m499(j+92,u.sunMatrix.value);ii[j+108]=+u.frostBits.value
  c3(a,j+112,m.color);c3(a,j+116,m.emissive,m.emissiveIntensity)
  a[j+119]=m.roughness;a[j+120]=m.metalness;a[j+121]=m.opacity
  if(kind[3])a[j+122]=m.alphaTest
  a[j+122+kind[3]]=m.envMap?m.envMapIntensity:scene.environmentIntensity||0
  const rotation=m.envMap?m.envMapRotation:scene.environmentRotation
  if(rotation){
   if(!ready107||!angles107.equals(rotation)){
    ready107=true;angles107.copy(rotation)
    env107.setFromMatrix4(rot.makeRotationFromEuler(rotation)).transpose()
   }
   m3(j+124,env107)
  }
  c3(a,j+136,scene.fog.color);a[j+139]=scene.fog.density
  ii[j+140]=+!!o.receiveShadow;a[j+144]=a[j+145]=a[j+146]=0
  a.set(direct,j+148);a.set(kind[5]===24?point:single107,j+164)
  const h=j+164+kind[5]
  a.set(hemi,h)
  if(sun)m499(h+12,sun.matrix)
  a.set(shadow,h+28)
  if(kind[4]){
   const dir=face===1?-1:1
   a[h+36]=m.normalScale.x*dir;a[h+37]=m.normalScale.y*dir
  }
  return true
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
  const kind107=program.kind107??=specs107.get(JSON.stringify(program.table))||false
  if(kind107&&(kind107[0]===1?i99===7&&writeVertex107(kind107,offset,u):writeLight107(kind107,offset,m,o,u,face)))return offset*4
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
