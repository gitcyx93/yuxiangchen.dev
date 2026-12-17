import {FOREST_INSTANCE_BYTES,FOREST_VERTEX_BYTES,FOREST_TIERS} from './stream-forest.js';
import {FOREST_COMPUTE_WGSL,FOREST_RENDER_WGSL} from './forest-shaders.js';
import {FOREST_LOOK_ROWS,writeForestLook} from '../../look-wgsl/tables.js';
import {nativeForestTierMask} from '../quality.js';
import {NATIVE_OWNERSHIP_CPU} from '../ownership-cpu.js';
import {makeStaticCullMemo} from '../cull-memo.js';
import {QUALITY_BUILD} from '../../quality.js';
import {FOREST_QUALITY_ROW} from '../../look-wgsl/tables.js';
import {makeForestLookUpload} from './look-upload.js';
const summer=[0,1,0,0];

const binding=(binding,visibility,type,extra={})=>({binding,visibility,buffer:{type,...extra}});
const INDIRECT_BYTES=20, WG=64;
export function setNativeForestRanges(look,{vegetationLod=1,viewDistance=1}={}){
  look[FOREST_QUALITY_ROW*4+1]=vegetationLod;
  look[FOREST_QUALITY_ROW*4+2]=viewDistance;
}

export class NativeForestGPU {
  constructor(device,frameBuffer,tierMask=nativeForestTierMask()){
    this.device=device;this.frame=frameBuffer;this.pipelines=new Map();this.tierMask=tierMask;
    const S=GPUShaderStage;
    this.cullLayout=device.createBindGroupLayout({entries:[binding(0,S.COMPUTE,'uniform'),binding(1,S.COMPUTE,'read-only-storage'),
      binding(2,S.COMPUTE,'storage'),binding(3,S.COMPUTE,'storage'),binding(4,S.COMPUTE,'uniform')]});
    this.drawLayout=device.createBindGroupLayout({entries:[binding(0,S.VERTEX|S.FRAGMENT,'uniform'),binding(1,S.VERTEX,'read-only-storage'),
      binding(2,S.VERTEX,'read-only-storage'),binding(3,S.FRAGMENT,'uniform')]});
    this.tierLayout=device.createBindGroupLayout({entries:[binding(0,S.VERTEX|S.FRAGMENT,'uniform',{hasDynamicOffset:true,minBindingSize:4})]});
    this.renderLayout=device.createPipelineLayout({bindGroupLayouts:[this.drawLayout,this.tierLayout]});
    const layout=device.createPipelineLayout({bindGroupLayouts:[this.cullLayout]});
    const module=device.createShaderModule({label:'native-map/forest-classify',code:FOREST_COMPUTE_WGSL});
    this.compute=Promise.all(['reset','classify'].map(entryPoint=>device.createComputePipelineAsync({layout,compute:{module,entryPoint}})));
    this.compute.catch(()=>{});
    this.renderModule=device.createShaderModule({label:'native-map/forest-colour',code:FOREST_RENDER_WGSL});
  }
  pipeline(t){
    const key=`${t.color}/${t.depth}/${t.samples}`;
    if(!this.pipelines.has(key))this.pipelines.set(key,this.device.createRenderPipelineAsync({
      label:'native-map/forest-draw',layout:this.renderLayout,
      vertex:{module:this.renderModule,entryPoint:'vs',buffers:[{arrayStride:FOREST_VERTEX_BYTES,attributes:[{shaderLocation:0,offset:0,format:'float32x4'}]}]},
      fragment:{module:this.renderModule,entryPoint:'fs',targets:[{format:t.color}]},primitive:{topology:'triangle-list'},
      depthStencil:{format:t.depth,depthWriteEnabled:true,depthCompare:'less-equal'},multisample:{count:t.samples,alphaToCoverageEnabled:t.samples>1}
    }));
    return this.pipelines.get(key);
  }
  async build({vertex,index,instance,n,ranges},target){
    const d=this.device,U=GPUBufferUsage;
    if(!Number.isSafeInteger(n)||n<1||!(instance instanceof Float32Array)||instance.byteLength!==n*FOREST_INSTANCE_BYTES||
      !(vertex instanceof Float32Array)||!vertex.length||vertex.byteLength%FOREST_VERTEX_BYTES||!(index instanceof Uint32Array)||!index.length||
      !Array.isArray(ranges)||ranges.length!==FOREST_TIERS||index.some(x=>x>=vertex.byteLength/FOREST_VERTEX_BYTES))throw Error('森林包布局错误');
    const visBytes=n*FOREST_TIERS*4, stride=d.limits.minUniformBufferOffsetAlignment, groups=Math.ceil(n/WG);
    if(Math.max(visBytes,instance.byteLength)>d.limits.maxStorageBufferBindingSize||
      Math.max(visBytes,instance.byteLength,vertex.byteLength,index.byteLength,stride*FOREST_TIERS)>d.limits.maxBufferSize||
      groups>d.limits.maxComputeWorkgroupsPerDimension)throw Error('森林包超出设备容量');
    const args=new Uint32Array(FOREST_TIERS*5), tiers=new Uint32Array(stride*FOREST_TIERS/4);
    for(let i=0;i<FOREST_TIERS;i++){
      const {indexCount,firstIndex}=ranges[i];
      if(!Number.isSafeInteger(indexCount)||indexCount<3||indexCount%3||!Number.isSafeInteger(firstIndex)||firstIndex<0||firstIndex+indexCount>index.length)
        throw Error('森林绘制范围错误');
      args[i*5]=indexCount;args[i*5+2]=firstIndex;tiers[i*stride/4]=i;
    }
    const [[reset,classify],pipeline]=await Promise.all([this.compute,this.pipeline(target)]);
    const buffers=[], create=(label,usage,size,data)=>{
      const b=d.createBuffer({label:`native-map/forest-${label}`,usage:usage|(data?U.COPY_DST:0),size});buffers.push(b);
      if(data)d.queue.writeBuffer(b,0,data);
      return b;
    };
    const upload=(label,usage,data)=>create(label,usage,data.byteLength,data);
    const group=(layout,bs)=>d.createBindGroup({layout,entries:bs.map((buffer,binding)=>({binding,resource:{buffer}}))});
    let result,thrown;
    d.pushErrorScope('validation');
    try{
      const vb=upload('geometry',U.VERTEX,vertex), ib=upload('indices',U.INDEX,index), trees=upload('trees',U.STORAGE,instance);
      const visible=create('visible',U.STORAGE,visBytes), indirect=upload('indirect',U.STORAGE|U.INDIRECT,args);
      const tierBuffer=upload('levels',U.UNIFORM,tiers);
      const mask=this.tierMask,look=new Float32Array(FOREST_LOOK_ROWS*4);
      // Density already took effect in the shared mountain tile source. The
      // panel reloads for these two controls; they are constant per asset.
      setNativeForestRanges(look,QUALITY_BUILD);
      writeForestLook(look,summer,undefined,1,mask);
      const style=upload('look',U.UNIFORM,look),uploadLook=makeForestLookUpload(look,mask,NATIVE_OWNERSHIP_CPU);
      const cull=group(this.cullLayout,[this.frame,trees,visible,indirect,style]), draw=group(this.drawLayout,[this.frame,trees,visible,style]);
      const level=d.createBindGroup({layout:this.tierLayout,entries:[{binding:0,resource:{buffer:tierBuffer,size:4}}]});
      const b=d.createRenderBundleEncoder({label:'native-map/forest-bundle',colorFormats:[target.color],depthStencilFormat:target.depth,sampleCount:target.samples});
      b.setPipeline(pipeline);b.setVertexBuffer(0,vb);b.setIndexBuffer(ib,'uint32');b.setBindGroup(0,draw);
      let batches=0;
      for(let i=0;i<FOREST_TIERS;i++)if(mask&(1<<i)){b.setBindGroup(1,level,[i*stride]);b.drawIndexedIndirect(indirect,i*INDIRECT_BYTES);batches++;}
      // The asset's tier mask is constant; classifier reads VP, eye XYZ and
      // target height (for pixel size), but never season, time or lighting.
      const memo=makeStaticCullMemo(20);
      result={bundle:b.finish(),instances:n,batches,commitCull:memo.submitted,destroy:()=>buffers.forEach(x=>x.destroy()),encode(encoder,inputs){
        uploadLook(d.queue,style,inputs?.clock);
        if(memo.reuse(inputs?.cullFrame,inputs)){inputs.reusedCull++;return;}
        const p=encoder.beginComputePass({label:'native-map/forest-select'});
        p.setBindGroup(0,cull);p.setPipeline(reset);p.dispatchWorkgroups(1);
        p.setPipeline(classify);p.dispatchWorkgroups(groups);p.end();
      }};
    }catch(e){thrown=e;}
    const error=await d.popErrorScope();
    if(error||thrown){buffers.forEach(x=>x.destroy());throw thrown??Error(error.message);}
    return result;
  }
}
