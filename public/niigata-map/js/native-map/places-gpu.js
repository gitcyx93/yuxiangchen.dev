import { PLACE_CULL_WGSL,PLACE_RENDER_WGSL } from './place-shaders.js';
import { PLACE_VERTEX_BYTES } from './places-pack.js';
import { PLACE_SUN_WGSL } from './place-sun-shader.js';
const bind=(binding,visibility,type)=>({binding,visibility,buffer:{type}});
export async function buildPlacesGPU({device:d,frameBuffer,format},data){
  const U=GPUBufferUsage,S=GPUShaderStage;
  const pages=data.draws.length/4, groups=Math.ceil(pages/64);
  if(data.state.byteLength>d.limits.maxStorageBufferBindingSize||data.draws.byteLength>d.limits.maxStorageBufferBindingSize||
    data.bytes.byteLength>d.limits.maxBufferSize||groups>d.limits.maxComputeWorkgroupsPerDimension)throw Error('原生景点页超出设备上限');
  const layout=(visibility,type)=>d.createBindGroupLayout({entries:[bind(0,visibility,'uniform'),bind(1,visibility,'read-only-storage'),bind(2,visibility,type)]});
  const compute=layout(S.COMPUTE,'storage');
  const render=d.createBindGroupLayout({entries:[bind(0,S.VERTEX|S.FRAGMENT,'uniform'),bind(1,S.VERTEX,'read-only-storage'),bind(2,S.FRAGMENT,'uniform')]});
  const pipelineLayout=l=>d.createPipelineLayout({bindGroupLayouts:[l]});
  const c=d.createShaderModule({label:'native-map/place-cull',code:PLACE_CULL_WGSL}),m=d.createShaderModule({label:'native-map/place-colour',code:PLACE_RENDER_WGSL});
  const attributes=[['float32x3',0],['float32x3',12],['float32x4',24],['uint32',40]].map(([format,offset],shaderLocation)=>({format,offset,shaderLocation}));
  const [cull,draw]=await Promise.all([
    d.createComputePipelineAsync({layout:pipelineLayout(compute),compute:{module:c,entryPoint:'cull'}}),
    d.createRenderPipelineAsync({layout:pipelineLayout(render),vertex:{module:m,entryPoint:'vs',buffers:[{arrayStride:PLACE_VERTEX_BYTES,attributes}]},
      fragment:{module:m,entryPoint:'fs',targets:[{format:format.color}]},primitive:{topology:'triangle-list',cullMode:'back'},
      depthStencil:{format:format.depth,depthWriteEnabled:true,depthCompare:'less-equal'},multisample:{count:format.samples}}),
  ]);
  const buffers=[];let disposed=false;
  const dispose=()=>{disposed=true;buffers.forEach(b=>b.destroy());};
  const put=(name,usage,source)=>{
    const buf=d.createBuffer({label:`native-map/places-${name}`,size:source.byteLength,usage:usage|U.COPY_DST});
    buffers.push(buf);d.queue.writeBuffer(buf,0,source);return buf;
  };
  const group=(layout,values)=>d.createBindGroup({layout,entries:values.map((buffer,binding)=>({binding,resource:{buffer}}))});
  let error,result;d.pushErrorScope('validation');
  try{
    const style=new Float32Array(16),previousStyle=style.slice(),previousWorld=data.state.slice();
    const vertex=put('atlas',U.VERTEX,data.bytes),world=put('world',U.STORAGE,data.state),cmd=put('commands',U.STORAGE|U.INDIRECT,data.draws),lights=put('style',U.UNIFORM,style);
    const cc=group(compute,[frameBuffer,world,cmd]),rc=group(render,[frameBuffer,world,lights]);
    const encoder=d.createRenderBundleEncoder({label:'native-map/places',colorFormats:[format.color],depthStencilFormat:format.depth,sampleCount:format.samples});
    encoder.setPipeline(draw);encoder.setBindGroup(0,rc);encoder.setVertexBuffer(0,vertex);
    for(let i=0;i<pages;i++)encoder.drawIndirect(cmd,i*16);
    const uploadWorld=()=>{
      if(data.state.some((v,i)=>v!==previousWorld[i])){d.queue.writeBuffer(world,0,data.state);previousWorld.set(data.state);}
    };
    const dispatch=(encoder,pipeline,bindGroup,label)=>{
      const pass=encoder.beginComputePass({label});
      pass.setPipeline(pipeline);pass.setBindGroup(0,bindGroup);pass.dispatchWorkgroups(groups);pass.end();
    };
    result={bundle:encoder.finish(),dispose,async prepareSun(target,sunFrame){
      const shadow=d.createShaderModule({label:'native-map/place-sun',code:PLACE_SUN_WGSL});
      const shadowLayout=d.createBindGroupLayout({entries:[bind(0,S.VERTEX,'uniform'),bind(1,S.VERTEX,'read-only-storage')]});
      const [classify,cast]=await Promise.all([
        d.createComputePipelineAsync({layout:pipelineLayout(compute),compute:{module:c,entryPoint:'cull',constants:{sunView:1}}}),
        d.createRenderPipelineAsync({label:'native-map/place-sun',layout:pipelineLayout(shadowLayout),
          vertex:{module:shadow,entryPoint:'vs',buffers:[{arrayStride:PLACE_VERTEX_BYTES,attributes:[attributes[0],attributes[3]]}]},
          fragment:{module:shadow,entryPoint:'fs',targets:[{format:target.color,writeMask:0}]},primitive:{topology:'triangle-list',cullMode:'front'},
          depthStencil:{format:target.depth,depthWriteEnabled:true,depthCompare:'less-equal'},multisample:{count:target.samples}}),
      ]);
      if(disposed)return null;
      const at=buffers.length;
      d.pushErrorScope('validation');let ready,error;
      try{
        const args=put('sun-commands',U.STORAGE|U.INDIRECT,data.draws);
        const classifyGroup=group(compute,[sunFrame,world,args]),castGroup=group(shadowLayout,[sunFrame,world]);
        const b=d.createRenderBundleEncoder({label:'native-map/places-sun',colorFormats:[target.color],depthStencilFormat:target.depth,sampleCount:target.samples});
        b.setPipeline(cast);b.setBindGroup(0,castGroup);b.setVertexBuffer(0,vertex);
        for(let i=0;i<pages;i++)b.drawIndirect(args,i*16);
        ready={bundle:b.finish(),encode(encoder){uploadWorld();dispatch(encoder,classify,classifyGroup,'native-map/places-cull-sun');}};
      }catch(e){error=e;}
      let invalid;try{invalid=await d.popErrorScope();}catch(e){error??=e;}
      if(error||invalid){buffers.splice(at,1).forEach(b=>b.destroy());throw error??Error(invalid.message);}
      return disposed?null:ready;
    },encode(encoder,{light}){
      uploadWorld();
      const {sky,ground,fog,fogRange}=light.placeLighting;
      sky.toArray(style,0);ground.toArray(style,4);fog.toArray(style,8);style.set(fogRange,12);
      if(style.some((v,i)=>v!==previousStyle[i])){d.queue.writeBuffer(lights,0,style);previousStyle.set(style);}
      dispatch(encoder,cull,cc,'native-map/places-cull');
    }};
  }catch(e){error=e;}
  let gpuError;try{gpuError=await d.popErrorScope();}catch(e){error??=e;}
  if(error||gpuError){dispose();throw error??Error(gpuError.message);}
  return result;
}
