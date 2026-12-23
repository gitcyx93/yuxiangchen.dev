import { TRAFFIC_RENDER_WGSL } from './traffic-shaders.js';
import { TRAFFIC_ROW_FLOATS,TRAFFIC_VERTEX_BYTES } from './traffic-pack.js';
import { NATIVE_OWNERSHIP_CPU } from './ownership-cpu.js';
import { makeActivePoseUpload } from './active-pose-upload.js';
import { makePackedUpload } from './packed-upload.js';
import { prepareTrafficSun } from './traffic-sun.js';

export async function buildTrafficGPU({device:d,frameBuffer,format},data){
  const U=GPUBufferUsage,S=GPUShaderStage;
  if(data.state.byteLength>d.limits.maxStorageBufferBindingSize||data.vertices.byteLength>d.limits.maxBufferSize)throw Error('原生交通缓冲超出设备上限');
  const entry=(binding,visibility,type)=>({binding,visibility,buffer:{type}});
  const bindings=d.createBindGroupLayout({entries:[entry(0,S.VERTEX|S.FRAGMENT,'uniform'),entry(1,S.VERTEX,'read-only-storage'),entry(2,S.FRAGMENT,'uniform')]});
  const layout=d.createPipelineLayout({bindGroupLayouts:[bindings]}),module=d.createShaderModule({label:'native-map/traffic',code:TRAFFIC_RENDER_WGSL});
  const attributes=[['float32x3',0],['float32x3',12],['float32x3',24],['float32x2',36],['uint32',44]].map(([format,offset],shaderLocation)=>({format,offset,shaderLocation}));
  const pipeline=await d.createRenderPipelineAsync({label:'native-map/traffic',layout,
    vertex:{module,entryPoint:'vs',buffers:[{arrayStride:TRAFFIC_VERTEX_BYTES,attributes}]},fragment:{module,entryPoint:'fs',targets:[{format:format.color}]},
    primitive:{topology:'triangle-list',cullMode:'back'},depthStencil:{format:format.depth,depthWriteEnabled:true,depthCompare:'less-equal'},multisample:{count:format.samples}});
  const buffers=[];let disposed=false;
  const dispose=()=>{disposed=true;buffers.forEach(b=>b.destroy());};
  const upload=(label,usage,data)=>{
    const b=d.createBuffer({label:`native-map/traffic-${label}`,usage:usage|U.COPY_DST,size:data.byteLength});
    buffers.push(b);d.queue.writeBuffer(b,0,data);return b;
  };
  let error,result;d.pushErrorScope('validation');
  try{
    const activeUpload=NATIVE_OWNERSHIP_CPU&&data.poseStarts?makeActivePoseUpload(data.state,data.poseStarts,data.indirect,TRAFFIC_ROW_FLOATS):null;
    const look=new Float32Array(16),previousState=activeUpload?null:data.state.slice();
    const v=upload('atlas',U.VERTEX,data.vertices),p=upload('poses',U.STORAGE,data.state);
    const align=d.limits.minUniformBufferOffsetAlignment??256;
    const small=makePackedUpload([[data.indirect,4],[look,align]],align);
    const args=d.createBuffer({label:'native-map/traffic-commands-look',usage:U.INDIRECT|U.UNIFORM|U.COPY_DST,size:small.bytes});
    buffers.push(args);small.upload(d.queue,args);
    const {offset,size}=small.slices[1];
    const bindGroup=d.createBindGroup({layout:bindings,entries:[{binding:0,resource:{buffer:frameBuffer}},{binding:1,resource:{buffer:p}},
      {binding:2,resource:{buffer:args,offset,size}}]});
    const bundle=d.createRenderBundleEncoder({label:'native-map/traffic',colorFormats:[format.color],depthStencilFormat:format.depth,sampleCount:format.samples});
    bundle.setPipeline(pipeline);bundle.setBindGroup(0,bindGroup);bundle.setVertexBuffer(0,v);
    for(let i=0;i<data.indirect.length;i+=4)bundle.drawIndirect(args,i*4);
    const uploadPoses=function uploadNativeTrafficPoses(){
      if(activeUpload){activeUpload(d.queue,p);return;}
      const state=data.state;
      for(let i=0;i<state.length;i++){
        if(state[i]===previousState[i])continue;
        d.queue.writeBuffer(p,0,state);previousState.set(state);return;
      }
    };
    result={bundle:bundle.finish(),dispose,prepareSun:(target,sunFrame,packet)=>prepareTrafficSun({d,target,sunFrame,packet,vertex:v,poses:p,
      uploadPoses,alive:()=>!disposed,own:bs=>buffers.push(...bs)}),upload:function uploadNativeTrafficColour({light:l}){
      // CPU already computes the authoritative lane/tunnel/LOD poses for the
      // stock shadow pass. A single additional native pose upload per frame.
      uploadPoses();
      const {sky,ground,fog,fogRange}=l.placeLighting;
      sky.toArray(look,0);ground.toArray(look,4);fog.toArray(look,8);look.set(fogRange,12);
      small.upload(d.queue,args);
    }};
  }catch(e){error=e;}
  let invalid;try{invalid=await d.popErrorScope();}catch(e){error??=e;}
  if(error||invalid){dispose();throw error??Error(invalid.message);}
  return result;
}
