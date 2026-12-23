import { Box3,Sphere,Vector3 } from 'three';
import { TRAFFIC_SUN_CULL_WGSL,TRAFFIC_SUN_RENDER_WGSL } from './traffic-sun-shaders.js';
import { TRAFFIC_VERTEX_BYTES } from './traffic-pack.js';

// Use main traffic's current dense poses, but publish a separate list of
// visible actor IDs and draw arguments for the light camera.
export function packTrafficSun(pages,vertices){
  const assemblyPages=pages.map((p,index)=>({p,index})).filter(({p})=>p.kind==='assembly');
  const rows=new Uint32Array(assemblyPages.length*8),floats=new Float32Array(rows.buffer),draws=new Uint32Array(assemblyPages.length*4);
  const capacity=assemblyPages.reduce((end,{p})=>Math.max(end,p.base+p.capacity),0);
  const box=new Box3(),point=new Vector3(),sphere=new Sphere(),data=new Float32Array(vertices),stride=TRAFFIC_VERTEX_BYTES/4;
  assemblyPages.forEach(({p},i)=>{
    box.makeEmpty();
    for(let j=p.start;j<p.end;j++)box.expandByPoint(point.fromArray(data,j*stride));
    box.getBoundingSphere(sphere);sphere.center.toArray(floats,i*8);floats[i*8+3]=sphere.radius*1.00001+1e-6;
    rows[i*8+4]=p.base;draws.set([p.end-p.start,0,p.start,0],i*4);
  });
  return {rows,draws,capacity,select(owned,list){
    const members=new Set();
    assemblyPages.forEach(({p:{rows:parts}},i)=>{
      const safe=parts.every(({mesh})=>owned.has(mesh)&&list.get(mesh)===true);
      rows[i*8+5]=safe?1:0;
      if(safe)for(const {mesh} of parts)members.add(mesh);
    });
    return members;
  }};
}

export async function prepareTrafficSun({d,target,sunFrame,vertex,poses,packet,uploadPoses,alive,own}){
  const {rows,draws,capacity}=packet;if(!draws.length)return null;
  const S=GPUShaderStage,U=GPUBufferUsage;
  const layout=(visibility,...types)=>d.createBindGroupLayout({entries:types.map((type,binding)=>({binding,visibility,buffer:{type}}))});
  const c=layout(S.COMPUTE,'uniform','read-only-storage','read-only-storage','storage','storage'),r=d.createBindGroupLayout({entries:[
    {binding:0,visibility:S.VERTEX,buffer:{type:'uniform'}},{binding:1,visibility:S.VERTEX,buffer:{type:'read-only-storage'}},
    {binding:4,visibility:S.VERTEX,buffer:{type:'read-only-storage'}},
  ]});
  const pipelineLayout=l=>d.createPipelineLayout({bindGroupLayouts:[l]});
  const module=d.createShaderModule({label:'native-map/traffic-sun',code:TRAFFIC_SUN_RENDER_WGSL});
  const [classify,cast]=await Promise.all([
    d.createComputePipelineAsync({layout:pipelineLayout(c),compute:{module:d.createShaderModule({code:TRAFFIC_SUN_CULL_WGSL}),entryPoint:'cull'}}),
    d.createRenderPipelineAsync({label:'native-map/traffic-sun',layout:pipelineLayout(r),vertex:{module,entryPoint:'vs',buffers:[{arrayStride:TRAFFIC_VERTEX_BYTES,
      attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:4,offset:44,format:'uint32'}]}]},
      fragment:{module,entryPoint:'fs',targets:[{format:target.color,writeMask:0}]},primitive:{topology:'triangle-list',cullMode:'front'},
      depthStencil:{format:target.depth,depthWriteEnabled:true,depthCompare:'less-equal'},multisample:{count:target.samples}}),
  ]);
  if(!alive())return null;
  const staged=[],put=(usage,data)=>{
    const b=d.createBuffer({usage:usage|U.COPY_DST,size:data.byteLength});staged.push(b);d.queue.writeBuffer(b,0,data);return b;
  };
  const group=(layout,bs)=>d.createBindGroup({layout,entries:bs.map((buffer,binding)=>({binding,resource:{buffer}}))});
  let result,error;d.pushErrorScope('validation');
  try{
    const candidates=put(U.STORAGE,rows),args=put(U.STORAGE|U.INDIRECT,draws),visible=put(U.STORAGE,new Uint32Array(capacity));
    const cc=group(c,[sunFrame,poses,candidates,args,visible]);
    const rc=d.createBindGroup({layout:r,entries:[sunFrame,poses,visible].map((buffer,i)=>({binding:i===2?4:i,resource:{buffer}}))});
    const b=d.createRenderBundleEncoder({label:'native-map/traffic-sun',colorFormats:[target.color],depthStencilFormat:target.depth,sampleCount:target.samples});
    b.setPipeline(cast);b.setBindGroup(0,rc);b.setVertexBuffer(0,vertex);
    for(let i=0;i<draws.length;i+=4)b.drawIndirect(args,i*4);
    const prior=rows.slice();
    result={bundle:b.finish(),encode(enc){
      uploadPoses();if(rows.some((v,i)=>v!==prior[i])){d.queue.writeBuffer(candidates,0,rows);prior.set(rows);}
      const pass=enc.beginComputePass({label:'native-map/traffic-cull-sun'});pass.setPipeline(classify);pass.setBindGroup(0,cc);
      pass.dispatchWorkgroups(Math.ceil(draws.length/4/64));pass.end();
    }};
  }catch(e){error=e;}
  let invalid;try{invalid=await d.popErrorScope();}catch(e){error??=e;}
  if(error||invalid||!alive())staged.forEach(b=>b.destroy());else own(staged);
  if(error||invalid)throw error??Error(invalid.message);
  return alive()?result:null;
}
