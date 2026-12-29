// Vertex, material, sky and placement data are read back from L_VerdantFalls.
import * as M from './mat4.js';
import {forest} from './forest.js';
import {lens} from './lens.js';
import {createWater} from './water.js';

const Z='depth32float', HDR='rgba16float', maxDistance=145;
const mul=(a,b)=>M.multiply(M.create(),a,b);
const inverse=a=>M.invert(M.create(),a);
const setup=(vp,eye)=>({vp,eye,inv:inverse(vp)});
const target=(texture,loadOp='clear')=>({view:texture.createView(),loadOp,storeOp:'store',clearValue:[0,0,0,1]});
const ztarget=texture=>({view:texture.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'});
const zipOpen=async buf=>new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
function header(buf) {
  const len=new DataView(buf).getUint32(0,true);
  const root=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,len)));
  return [root,([start,size])=>new Uint8Array(buf,start+4+len,size)];
}
function put(device,array,usage){
  const b=device.createBuffer({size:(array.byteLength+3)&~3,usage,mappedAtCreation:true});
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(array.buffer,array.byteOffset,array.byteLength));
  b.unmap();return b;
}
function planeSet(m){
  const ps=[];
  for(const sign of [-1,1])for(const i of [0,1,2]){
    let p=[0,4,8,12].map(j=>m[j+3]+sign*m[j+i]);
    const n=Math.hypot(...p.slice(0,3));
    ps.push(p.map(x=>x/n));
  }
  return ps;
}
function inside(planes,p,r) {
  for(let i=0;i<6;i++){
    const q=planes[i];
    if(q[0]*p[0]+q[1]*p[1]+q[2]*p[2]+q[3]<-r)return false;
  }
  return true;
}
function bitmapFactory(d){
  const code=`
  @group(0) @binding(0) var tex:texture_2d<f32>;
  @group(0) @binding(1) var s:sampler;
  struct Frag{ @builtin(position) p:vec4f, @location(0) uv:vec2f };
  @vertex fn vs(@builtin(vertex_index) k:u32)->Frag {
    let q=vec2f(f32((k<<1u)&2u),f32(k&2u));
    return Frag(vec4f(q*vec2f(2,-2)+vec2f(-1,1),0,1),q);
  }
  @fragment fn fs(v:Frag)->@location(0) vec4f{
    let c=textureSample(tex,s,v.uv);
    return vec4f(c.rgb,min(1.,c.a*1.075));
  }`;
  const module=d.createShaderModule({code});
  const sampler=d.createSampler({minFilter:'linear',magFilter:'linear'});
  const mips=new Map();
  return async (bytes,srgb=true)=>{
    const bmp=await createImageBitmap(new Blob([bytes],{type:'image/webp'}),{premultiplyAlpha:'none',colorSpaceConversion:'none'});
    const size=[bmp.width,bmp.height],format=srgb?'rgba8unorm-srgb':'rgba8unorm';
    const mipLevelCount=Math.floor(Math.log2(Math.max(...size)))+1;
    if(!mips.has(format))mips.set(format,d.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format}]}}));
    const pipeline=mips.get(format);
    const texture=d.createTexture({format,size,mipLevelCount,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
    d.queue.copyExternalImageToTexture({source:bmp},{texture},size);bmp.close();
    const enc=d.createCommandEncoder();
    const view=i=>texture.createView({baseMipLevel:i,mipLevelCount:1});
    for(let i=1;i<mipLevelCount;i++){
      const pass=enc.beginRenderPass({colorAttachments:[{view:view(i),clearValue:[0,0,0,1],loadOp:'clear',storeOp:'store'}]});
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,d.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:view(i-1)},{binding:1,resource:sampler}]}));
      pass.draw(3);pass.end();
    }
    d.queue.submit([enc.finish()]);
    return texture;
  };
}
export async function openField(canvas,read,progress=()=>{}){
  if(!navigator.gpu)throw Error('当前浏览器未开启 WebGPU，请使用支持硬件加速的 Chrome 或 Edge。');
  const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
  if(!adapter)throw Error('未找到可用的 WebGPU 显卡。请打开浏览器硬件加速。');
  const device=await adapter.requestDevice();
  const fmt=navigator.gpu.getPreferredCanvasFormat(), ctx=canvas.getContext('webgpu');
  ctx.configure({device,format:fmt,alphaMode:'opaque'});
  const errors=[];
  device.addEventListener('uncapturederror',e=>{if(errors.length<4)console.error('GPU',e.error.message);errors.push(e.error.message)});
  const makeShader=async(label,code)=>{
    const m=device.createShaderModule({label,code});
    const info=await m.getCompilationInfo();
    const errs=info.messages.filter(x=>x.type==='error');
    if(errs.length) throw Error(label+' '+errs.map(x=>x.lineNum+' '+x.message).join(' '));
    return m;
  };
  progress(.06);
  const [terrain,post,geo,shading,ambient]=await Promise.all([
    makeShader('Verdant',forest),makeShader('Optics',lens),
    read('geometry').then(zipOpen),read('shading'),read('skylight').then(zipOpen)
  ]);
  device.pushErrorScope('validation');
  const V=GPUShaderStage.VERTEX,F=GPUShaderStage.FRAGMENT,B=V|F;
  const uniform=(binding,visibility=B)=>({binding,visibility,buffer:{type:'uniform'}});
  const tex=(binding,sampleType='float',viewDimension='2d')=>({binding,visibility:F,texture:{sampleType,viewDimension}});
  const sampler=(binding,type='filtering')=>({binding,visibility:F,sampler:{type}});
  const layout=entries=>device.createBindGroupLayout({entries});
  const bind=(layout,resources)=>device.createBindGroup({layout,entries:resources.map((resource,binding)=>({binding,resource})).filter(e=>e.resource)});
  const globalLayout=layout([uniform(0),tex(1,'depth'),sampler(2,'comparison'),tex(3,'float','3d'),sampler(4),tex(5),tex(6),tex(7),tex(8)]);
  const sunLayout=layout([uniform(0),sampler(4)]);
  const matLayout=layout([tex(0),tex(1),uniform(2)]);
  const postLayout=layout([tex(0),tex(1,'depth'),sampler(2),tex(3),uniform(4)]);
  const pipeline=(name,layouts,module,vs,fs,buffers,format,depth,bias=0)=>device.createRenderPipeline({
    label:name,layout:device.createPipelineLayout({bindGroupLayouts:layouts}),
    vertex:{module,entryPoint:vs,buffers},fragment:{module,entryPoint:fs,targets:format?(fs==='grade'?[{format},{format:HDR}]:[{format}]):[]},
    primitive:{topology:'triangle-list',cullMode:'none'},
    depthStencil:depth?{format:Z,depthWriteEnabled:depth==='write',depthCompare:depth==='write'?'less':'always',depthBias:bias,depthBiasSlopeScale:bias?1.5:0}:undefined
  });
  const attr=(shaderLocation,offset,format='float32x3')=>({shaderLocation,offset,format});
  const inputs=[{arrayStride:20,attributes:[attr(0,0),attr(1,12,'snorm8x4'),attr(2,16,'float16x2')]},{arrayStride:48,stepMode:'instance',attributes:[0,1,2,3].map(i=>attr(3+i,12*i))}];
  const ground=pipeline('Forest',[globalLayout,matLayout],terrain,'place','ground',inputs,HDR,'write');
  const shadow=pipeline('Sun visibility',[sunLayout,matLayout],terrain,'place','shadow',inputs,null,'write',2);
  const atmosphere=pipeline('Dome',[globalLayout],terrain,'plane','sky',[],HDR,'read');
  const grade=pipeline('Presentation',[globalLayout,postLayout],post,'plane','grade',[],fmt,false);
  const water=createWater(device);
  const lin=device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear'});
  const repeat=device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',addressModeU:'repeat',addressModeV:'repeat',addressModeW:'repeat',maxAnisotropy:4});
  const compare=device.createSampler({compare:'less-equal',minFilter:'linear',magFilter:'linear'});
  const volume=device.createTexture({size:[160,128,256],dimension:'3d',format:'r8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  device.queue.writeTexture({texture:volume},ambient,{bytesPerRow:160,rowsPerImage:128},[160,128,256]);
  const image=bitmapFactory(device),materials={};
  const [textures,bytes]=header(shading);
  let done=0;
  const jobs=Object.entries(textures);
  const normalDefault=device.createTexture({size:[1,1],format:'rgba8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  device.queue.writeTexture({texture:normalDefault},new Uint8Array([128,128,255,255]),{},[1,1]);
  progress(.39);
  const upload=async()=>{
    while(jobs.length){
      const [k,m]=jobs.shift();
      const color=await image(bytes(m.color));
      const normal=m.normal?await image(bytes(m.normal),false):normalDefault;
      const wind=m.kind===2||m.kind===3?(k==='Leaf25'||k==='Leaf27'||k==='Leaf29'?.052:.016):0;
      const style=k==='Leaf63'?.11:k==='Leaf29'?.04:k==='Study_tjcoefsda'?.52:k==='Study_rdCuF'?.48:k==='Study_ve1hda1'?.17:k==='Study_tlwxfhrfa'?.36:k==='Study_ti4sfikda'?.29:0;
      const props=put(device,new Float32Array([m.kind,wind,1,style]),GPUBufferUsage.UNIFORM);
      const bg=bind(matLayout,[color.createView(),normal.createView(),{buffer:props}]);
      materials[k]={color,normal,bg};
      progress(.39+(++done)*.49/Object.keys(textures).length);
    }
  };
  await Promise.all(Array.from({length:5},upload));
  for(const [key,kind] of Object.entries({Rainleaf:5,Fan:6,Rose:7,Creeper:8})){
    const ref=materials.Understory;
    const props=put(device,new Float32Array([kind,kind===7?.007:kind===6?.024:.013,1,0]),GPUBufferUsage.UNIFORM);
    materials[key]={bg:bind(matLayout,[ref.color.createView(),ref.normal.createView(),{buffer:props}])};
  }
  const [level,g]=header(geo);
  const toGpu=(part)=>part.levels.map(l=>({
    v:put(device,g(l.v),GPUBufferUsage.VERTEX),
    i:put(device,g(l.i),GPUBufferUsage.INDEX),count:l.i[1]/(l.small?2:4),format:l.small?'uint16':'uint32'
  }));
  let maxCount=0;
  const objects=level.models.map(o=>{
    const data=g(o.instances);
    const raw=new Float32Array(data.buffer,data.byteOffset,data.length/4);
    const instances=[];
    const [x,y,z]=o.center;
    for(let i=0;i<raw.length;i+=12){
      const m=raw.subarray(i,i+12);
      const center=[0,1,2].map(j=>m[9+j]+x*m[j]+y*m[3+j]+z*m[6+j]);
      const s=Math.max(...[0,3,6].map(j=>Math.hypot(m[j],m[j+1],m[j+2])));
      instances.push({m,center,r:s*o.radius});
    }
    maxCount+=instances.length;
    const parts=o.parts.map(part=>({mat:materials[part.mat].bg,levels:toGpu(part)}));
    return {name:o.name,instances,parts,hasLod:parts.some(p=>p.levels.length>1)};
  });
  const rt=(w,h,format=HDR)=>device.createTexture({size:[w,h],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
  const sunMap=rt(4096,4096,Z);
  const moss=materials.Understory;
  function viewState(sun=false){
    const ubo=device.createBuffer({size:256,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.UNIFORM});
    const raw=new Float32Array(64);
    const bg=sun?bind(sunLayout,[{buffer:ubo},null,null,null,repeat]):bind(globalLayout,[{buffer:ubo},sunMap.createView(),compare,volume.createView(),repeat,moss.color.createView(),moss.normal.createView(),materials.SpringMoss.color.createView(),materials.SpringMoss.normal.createView()]);
    const instances=device.createBuffer({size:48*maxCount,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
    return {bg,ubo,raw,instances,placements:new Float32Array(maxCount*12)};
  }
  const sunlight=viewState(true),main=viewState(),reflection=viewState();
  const params={sun:[-.034,.984,-.294],power:2.53,tune:[1.495,1.54,.00016,1.18],detail:1,scale:1,mirrorScale:.78,taa:true};
  const temporal=device.createBuffer({size:96,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  let lastCamera,previousTime=-1;
  const offsets=[[0,-.16667],[-.25,.16667],[.25,-.3889],[-.375,-.0556],[.125,.2778],[-.125,-.2778],[.375,.0556],[-.4375,.3889]];
  let sunVP,shadowDirty=true,framebuffers={},cw=0,ch=0,postBg,stats={},frameId=0;
  function configureSun(){
    const [x,y,z]=params.sun;
    const m=Math.hypot(x,y,z);params.sun=[x/m,y/m,z/m];
    const at=[0,3,-1],eye=at.map((v,i)=>v+params.sun[i]*52);
    const sunLook=M.lookAt(M.create(),eye,at,[0,0,-1]);
    sunVP=mul(M.orthoZO(M.create(),-20,20,-24,24,.2,112),sunLook);
    shadowDirty=true;
  }
  configureSun();
  function updateFrame(state,frame,time,ref){
    const a=state.raw;
    a.set(frame.vp,0);a.set(frame.inv,16);a.set(sunVP,32);
    a.set(frame.eye,48);a[51]=time;a.set(params.sun,52);a[55]=params.power;
    a.set([cw,ch,ref?1:0,frameId],56);a.set(params.tune,60);
    device.queue.writeBuffer(state.ubo,0,a);
  }
  function drawGeometry(pass,state,cam,isSun,mirrored){
    const planes=planeSet(cam.vp);
    let k=0,tris=0;
    const all=state.placements;
    pass.setPipeline(isSun?shadow:ground);pass.setBindGroup(0,state.bg);
    pass.setVertexBuffer(1,state.instances);
    for(const model of objects){
      const near=[],far=[];
      const threshold=mirrored?.177:.080;
      for(const s of model.instances){
        const {center:c,r}=s;
        if(!isSun && (mirrored && (cam.eye[1]<0 ? c[1]+r<0 : c[1]-r>0) || !inside(planes,c,r))) continue;
        const d=Math.hypot(c[0]-cam.eye[0],c[1]-cam.eye[1],c[2]-cam.eye[2]);
        if(!isSun && r/d<(mirrored?.015:.006)/params.detail)continue;
        if(!isSun && model.hasLod && r/d<threshold/params.detail)far.push(s);else near.push(s);
      }
      for(let lod=0;lod<2;lod++){
        const group=lod?far:near;
        if(!group.length)continue;
        const base=k;
        for(const s of group)all.set(s.m,12*k++);
        for(const part of model.parts){
          const mesh=part.levels[lod]||part.levels[0];
          pass.setBindGroup(1,part.mat);
          pass.setVertexBuffer(0,mesh.v);pass.setIndexBuffer(mesh.i,mesh.format);
          pass.drawIndexed(mesh.count,group.length,0,0,base);
          tris+=mesh.count*group.length/3;
        }
      }
    }
    if(k>0)device.queue.writeBuffer(state.instances,0,all,0,k*12);
    if(!mirrored&&!isSun)stats={tris,count:k,frame:frameId};
  }
  function resize(w,h){
    w=Math.max(4,w|0);h=Math.max(4,h|0);
    if(cw===w&&ch===h)return;
    cw=canvas.width=w;ch=canvas.height=h;
    for(const t of Object.values(framebuffers))t.destroy();
    const mw=Math.round(w*params.mirrorScale),mh=Math.round(h*params.mirrorScale);
    framebuffers={scene:rt(w,h),depth:rt(w,h,Z),mirror:rt(mw,mh),dMirror:rt(mw,mh,Z),result:rt(w,h),odd:rt(w,h),even:rt(w,h)};lastCamera=null;
    water.resize({...framebuffers,width:w,height:h,sunMap});
    postBg=[framebuffers.odd,framebuffers.even].map(t=>bind(postLayout,[framebuffers.result.createView(),framebuffers.depth.createView(),lin,t.createView(),{buffer:temporal}]));
  }
  function draw(eye,yaw,pitch,time,vfov=54){
    frameId++;
    const projection=M.perspectiveZO(M.create(),vfov*Math.PI/180,cw/ch,.036,maxDistance);
    if(params.taa){
      const [x,y]=offsets[frameId%offsets.length];
      projection[8]+=2*x/cw;projection[9]+=2*y/ch;
    }
    const aim=[eye[0]+Math.sin(yaw)*Math.cos(pitch),eye[1]+Math.sin(pitch),eye[2]-Math.cos(yaw)*Math.cos(pitch)];
    const mirror=p=>[p[0],-p[1],p[2]];
    const camera=(o,a)=>setup(mul(projection,M.lookAt(M.create(),o,a,[0,1,0])),o);
    const real=camera(eye,aim),reflect=camera(mirror(eye),mirror(aim));
    const enc=device.createCommandEncoder();
    if(shadowDirty){
      const sunCam=setup(sunVP,[0,55,0]);updateFrame(sunlight,sunCam,0,false);
      const p=enc.beginRenderPass({colorAttachments:[],depthStencilAttachment:ztarget(sunMap)});
      drawGeometry(p,sunlight,sunCam,true,false);p.end();shadowDirty=false;
    }
    updateFrame(main,real,time,false);updateFrame(reflection,reflect,time,true);
    water.update({vp:real.vp,invVP:real.inv,eye,mirrorVP:reflect.vp,mirrorEye:reflect.eye,time,sunVP,sun:params.sun});
    const {scene,depth,mirror:mir,dMirror,result}=framebuffers;
    function renderView(state,cam,color,depth,ref){
      const pass=enc.beginRenderPass({colorAttachments:[target(color)],depthStencilAttachment:ztarget(depth)});
      pass.setPipeline(atmosphere);pass.setBindGroup(0,state.bg);pass.draw(3);
      drawGeometry(pass,state,cam,false,ref);
      water.drawFalls(pass,ref);pass.end();
    }
    renderView(reflection,reflect,mir,dMirror,true);
    renderView(main,real,scene,depth,false);
    const wet=enc.beginRenderPass({colorAttachments:[target(result)]});
    water.composite(wet);wet.end();
    const history=new Float32Array(24);
    history.set((lastCamera||real).vp);
    history.set((lastCamera||real).eye,16);
    history[19]=lastCamera&&params.taa&&time>=previousTime&&time-previousTime<.18&&Math.sign(lastCamera.eye[1])===Math.sign(eye[1])?1:0;
    history[20]=time-previousTime;
    history[21]=lastCamera&&lastCamera.pitch===pitch&&lastCamera.yaw===yaw&&lastCamera.fov===vfov&&eye.every((v,i)=>lastCamera.eye[i]===v)?1:0;
    device.queue.writeBuffer(temporal,0,history);
    previousTime=time;lastCamera={vp:real.vp,eye:Array.from(real.eye),pitch,yaw,fov:vfov};
    const final=enc.beginRenderPass({colorAttachments:[target(ctx.getCurrentTexture()),target(frameId%2?framebuffers.odd:framebuffers.even)]});
    final.setPipeline(grade);final.setBindGroup(0,main.bg);final.setBindGroup(1,postBg[frameId%2]);
    final.draw(3);final.end();device.queue.submit([enc.finish()]);
    return stats;
  }
  const err=await device.popErrorScope();
  if(err)throw Error(err.message);
  progress(.94);
  return {draw,resize,device,adapter,params,configureSun,errors,get stats(){return stats},destroy(){water.destroy();ctx.unconfigure();device.destroy()}};
}
