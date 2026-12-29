import {W,H,F,EYE,TILT,ROOT,buildScene,masksFor} from './scene.js';

import surface from './lake.wgsl';
import uncover from './uncover.wgsl';
const source=path=>path==='lake.wgsl'?surface:uncover;
async function moduleFrom(device,label,code){
  const mod=device.createShaderModule({label,code});
  const info=await mod.getCompilationInfo();
  const bad=info.messages.filter(m=>m.type==='error');
  if(bad.length)throw Error(bad.map(m=>label+' '+m.lineNum+':'+m.linePos+' '+m.message).join('\n'));
  return mod;
}
function readPixels(image) {
  const c=document.createElement('canvas');c.width=W;c.height=H;
  const c2=c.getContext('2d',{willReadFrequently:true,colorSpace:'srgb'});
  c2.drawImage(image,0,0,W,H);
  return c2.getImageData(0,0,W,H).data;
}

export async function renderer(canvas,image,surroundings,report) {
  if(!navigator.gpu)throw new Error('浏览器未启用 WebGPU，请使用新版 Chrome、Edge 或 Safari。');
  const [adapter,mainCode,fillCode]=await Promise.all([
    navigator.gpu.requestAdapter({powerPreference:'high-performance'}),source('lake.wgsl'),source('uncover.wgsl')]);
  if(!adapter)throw new Error('未找到可用的 WebGPU 设备，请启用浏览器硬件加速。');
  const device=await adapter.requestDevice();
  const ctx=canvas.getContext('webgpu');
  if(!ctx)throw new Error('无法打开 WebGPU 画布。');
  const format=navigator.gpu.getPreferredCanvasFormat();
  device.addEventListener('uncapturederror',e=>report(e.error));
  device.lost.then(info=>{if(info.reason!=='destroyed')report(Error('WebGPU 设备已断开。'+info.message))});
  ctx.configure({device,format,alphaMode:'opaque',colorSpace:'srgb',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
  device.pushErrorScope('validation');
  const [module,kernel]=await Promise.all([
    moduleFrom(device,'lake',mainCode),moduleFrom(device,'hidden surfaces',fillCode)]);
  const makeTexture=(label,data)=>{
    const texture=device.createTexture({
      label,size:[W,H],format:'rgba8unorm',
      usage:GPUTextureUsage.TEXTURE_BINDING|(data?GPUTextureUsage.COPY_DST:GPUTextureUsage.STORAGE_BINDING)
    });
    if(data)device.queue.writeTexture({texture},data,{bytesPerRow:W*4},[W,H]);
    return texture.createView();
  };
  const panorama=device.createTexture({
    label:'Surroundings beyond the calibrated frame',
    size:[surroundings.naturalWidth,surroundings.naturalHeight],format:'rgba8unorm',
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT
  });
  device.queue.copyExternalImageToTexture({source:surroundings},{texture:panorama},[surroundings.naturalWidth,surroundings.naturalHeight]);
  const pixels=readPixels(image);
  const film=makeTexture('Calibrated colour',pixels);
  const labels=masksFor(pixels);
  const masks=makeTexture('Surface IDs',labels);
  const behind=makeTexture('Disocclusions');
  const fill=await device.createComputePipelineAsync({layout:'auto',compute:{module:kernel,entryPoint:'fill'}});
  const init=device.createCommandEncoder();
  const pre=init.beginComputePass();
  pre.setPipeline(fill);
  pre.setBindGroup(0,device.createBindGroup({layout:fill.getBindGroupLayout(0),
    entries:[film,masks,behind].map((resource,binding)=>({binding,resource}))}));
  pre.dispatchWorkgroups(Math.ceil(W/8),Math.ceil(H/8));
  pre.end();
  device.queue.submit([init.finish()]);

  const {vertices,indices,ranges}=buildScene(pixels,labels);
  const buf=(data,usage)=>{
    const b=device.createBuffer({size:data.byteLength,usage:usage|GPUBufferUsage.COPY_DST});
    device.queue.writeBuffer(b,0,data);
    return b;
  };
  const vb=buf(vertices,GPUBufferUsage.VERTEX);
  const ib=buf(indices,GPUBufferUsage.INDEX);
  const uniforms=new Float32Array(72);
  const camera=buf(uniforms,GPUBufferUsage.UNIFORM);
  const vis=GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const bgl=device.createBindGroupLayout({entries:[
    {binding:0,visibility:vis,buffer:{type:'uniform'}},
    ...[1,2,3].map(binding=>({binding,visibility:GPUShaderStage.FRAGMENT,texture:{}})),
    {binding:4,visibility:GPUShaderStage.FRAGMENT,sampler:{}},
    {binding:5,visibility:GPUShaderStage.FRAGMENT,texture:{}}
  ]});
  const layout=device.createPipelineLayout({bindGroupLayouts:[bgl]});
  const sampler=device.createSampler({magFilter:'linear',minFilter:'linear'});
  const frameGroup=device.createBindGroup({layout:bgl,entries:[{buffer:camera},film,masks,behind,sampler,panorama.createView()].map((resource,binding)=>({binding,resource}))});
  const blend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha',operation:'add'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'}};
  const depthStencil={format:'depth24plus',depthWriteEnabled:true,depthCompare:'less-equal'};
  const [scene,particles]=await Promise.all([
    device.createRenderPipelineAsync({
      label:'Photogrammetric projection and lake',layout,
      vertex:{module,entryPoint:'vert',buffers:[{arrayStride:24,attributes:[
        {shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x2'},{shaderLocation:2,offset:20,format:'float32'}]}]},
      fragment:{module,entryPoint:'fragment',targets:[{format,blend}]},
      primitive:{topology:'triangle-list',cullMode:'none'},depthStencil
    }),
    device.createRenderPipelineAsync({
      label:'Pebble and water drops',layout,
      vertex:{module,entryPoint:'particle'},
      fragment:{module,entryPoint:'drops',targets:[{format,blend}]},
      primitive:{topology:'triangle-list',cullMode:'none'},depthStencil
    })
  ]);
  const error=await device.popErrorScope();
  if(error)throw error;
  let depth,w=0,h=0;
  function resize(width,height){
    if(width===w&&height===h)return;
    w=width;h=height;
    canvas.width=w;canvas.height=h;
    if(depth)depth.destroy();
    depth=device.createTexture({size:[w,h],format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});
  }
  function draw(state){
    const {x,y,z,time,yaw,pitch,halfW,halfH,activity,hits,pebble}=state;
    const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(pitch),d=Math.sin(pitch);
    uniforms.set([
      x,y,z,time,
      a,0,-b,halfW,
      b*d,c,a*d,halfH,
      b*c,-d,a*c,activity,
      EYE,F,Math.sin(TILT),Math.cos(TILT),
      ROOT,w,h,0,
      0,0,0,0,
      ...pebble
    ]);
    uniforms.set(hits,32);
    device.queue.writeBuffer(camera,0,uniforms);
    const enc=device.createCommandEncoder();
    const target=ctx.getCurrentTexture();
    const pass=enc.beginRenderPass({
      colorAttachments:[{view:target.createView(),clearValue:[.125,.228,.275,1],loadOp:'clear',storeOp:'store'}],
      depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}
    });
    pass.setPipeline(scene);
    pass.setBindGroup(0,frameGroup);
    pass.setVertexBuffer(0,vb);
    pass.setIndexBuffer(ib,'uint32');
    for(const id of ['mountain','water','tree','leaves','limbs','branch']){
      if(id==='leaves'&&state.activity===0)continue;
      const range=ranges[id];
      pass.drawIndexed(range.count,1,range.start);
    }
    if(pebble[3]>0||state.recent>0){
      pass.setPipeline(particles);
      pass.draw(6,1+28*10);
    }
    pass.end();
    device.queue.submit([enc.finish()]);
  }
  return {resize,draw,settled:()=>device.queue.onSubmittedWorkDone(),info:{vendor:adapter.info?.vendor||'',architecture:adapter.info?.architecture||'',triangles:indices.length/3,vertices:vertices.length/6}};
}
