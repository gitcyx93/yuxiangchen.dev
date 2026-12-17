import { BATCH_BYTES, FRAME_BYTES, INSTANCE_BYTES, VERTEX_BYTES, INDIRECT_BYTES, packDrawRanges } from './abi.js';
import { HOUSE_CULL_WGSL, HOUSE_SUN_WGSL, houseRenderWGSL } from './shaders.js';
import { writeNativeHouseShadowQuality } from './quality.js';
import { houseFaceAtlas,houseFaceLimits,houseFaceSelector } from './house-faces.js';
import { frontHouseCommands, houseCommandBounds, houseCommandSet } from './house-commands.js';
import { HOUSE_LOOK_BYTES, createHouseLook, updateHouseLook } from './house-look-buffer.js';

const WG=64, SUN_BYTES=112;
const entry=(binding,visibility,type,extra={})=>({binding,visibility,buffer:{type,...extra}});
const keyOf=t=>[t.color,t.depth,t.samples].join('/');

function upload(device,label,data,usage) {
  const b=device.createBuffer({label,size:data.byteLength,usage:usage|GPUBufferUsage.COPY_DST});
  try{device.queue.writeBuffer(b,0,data);}catch(e){b.destroy();throw e;}
  return b;
}

// One write per changed mask. GPU offsets are bytes; Uint32Array offsets and sizes are elements.
function writeFlagSpan(queue,buffer,values,first,previous) {
  let end=values.length;
  if(previous)while(end>first+1&&values[end-1]===previous[end-1])end--;
  queue.writeBuffer(buffer,first*Uint32Array.BYTES_PER_ELEMENT,values,first,end-first);
}

export class NativeHouseGPU {
  constructor(device) {
    this.device=device;this.pipelines=new Map();this.atlases=new Map();
    const S=GPUShaderStage,U=GPUBufferUsage;
    this.frame=device.createBuffer({label:'native-map/frame',size:FRAME_BYTES,usage:U.UNIFORM|U.COPY_DST});
    this.look=device.createBuffer({label:'native-map/house-look',size:HOUSE_LOOK_BYTES,usage:U.UNIFORM|U.COPY_DST});
    this.lookValues=createHouseLook();this.lookUploaded=false;
    this.sunFrame=device.createBuffer({label:'native-map/sun-frame',size:FRAME_BYTES,usage:U.UNIFORM|U.COPY_DST});
    this.cullLayout=device.createBindGroupLayout({entries:[entry(0,S.COMPUTE,'uniform'),entry(1,S.COMPUTE,'read-only-storage'),
      entry(2,S.COMPUTE,'storage'),entry(3,S.COMPUTE,'storage'),entry(4,S.COMPUTE,'read-only-storage'),entry(5,S.COMPUTE,'read-only-storage'),entry(6,S.COMPUTE,'uniform')]});
    this.drawLayout=device.createBindGroupLayout({entries:[entry(0,S.VERTEX|S.FRAGMENT,'uniform'),entry(1,S.VERTEX,'read-only-storage'),entry(2,S.VERTEX,'read-only-storage'),entry(3,S.VERTEX,'read-only-storage'),entry(4,S.VERTEX|S.FRAGMENT,'uniform')]});
    this.rangeLayout=device.createBindGroupLayout({entries:[entry(0,S.VERTEX|S.FRAGMENT,'uniform',{hasDynamicOffset:true,minBindingSize:BATCH_BYTES})]});
    const layout=device.createPipelineLayout({bindGroupLayouts:[this.cullLayout]});
    this.receiveLayout=device.createBindGroupLayout({entries:[entry(0,S.FRAGMENT,'uniform',{minBindingSize:SUN_BYTES}),
      {binding:1,visibility:S.FRAGMENT,texture:{sampleType:'depth',viewDimension:'2d'}},
      {binding:2,visibility:S.FRAGMENT,sampler:{type:'comparison'}},
      {binding:3,visibility:S.FRAGMENT,texture:{sampleType:'unfilterable-float',viewDimension:'2d'}}]});
    this.renderLayout=device.createPipelineLayout({bindGroupLayouts:[this.drawLayout,this.rangeLayout,this.receiveLayout]});
    this.sunLayout=device.createPipelineLayout({bindGroupLayouts:[this.drawLayout,this.rangeLayout]});
    this.sunSampler=device.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear'});
    this.sunReaders=new WeakMap();this.sunReadBuffers=new Set();this.sunValues=new Float32Array(SUN_BYTES/4);
    this.unlitDepth=device.createTexture({label:'native-map/unlit-depth',size:[1,1],format:'depth24plus',usage:GPUTextureUsage.TEXTURE_BINDING});
    // (no coarse map yet: the receiver says so, coarse.x 0, and this stands in its binding)
    this.noCoarse=device.createTexture({label:'native-map/no-coarse',size:[1,1],format:'rg32float',usage:GPUTextureUsage.TEXTURE_BINDING});
    this.unlitReceiver=this.receiver(this.unlitDepth);
    const code=device.createShaderModule({label:'native-map/house-cull',code:HOUSE_CULL_WGSL});
    this.renderCode=device.createShaderModule({label:'native-map/house-material',code:houseRenderWGSL()});
    this.sunCode=device.createShaderModule({label:'native-map/house-sun',code:HOUSE_SUN_WGSL});
    this.compute=Promise.all(['reset','cull'].map(entryPoint=>device.createComputePipelineAsync({label:`native-map/house-${entryPoint}`,layout,compute:{module:code,entryPoint}})));
    // Read when building a generation; attach a rejection handler immediately.
    this.compute.catch(()=>{});
    this.stockDepthCull=()=>this.depthCull??=device.createComputePipelineAsync({label:'native-map/stock-house-depth-cull',layout,
      compute:{module:code,entryPoint:'cull',constants:{stockHouseDepth:1}}});
  }
  updateLook(light) {
    const changed=updateHouseLook(this.lookValues,light);
    if(changed||!this.lookUploaded){this.device.queue.writeBuffer(this.look,0,this.lookValues);this.lookUploaded=true;}
  }
  // (a new receiver, so new bundles, when the coarse map it reads changes; the uniform buffer is kept)
  receiver(texture,coarse=null) {
    let r=this.sunReaders.get(texture);if(r&&r.coarse===coarse)return r;
    const d=this.device,U=GPUBufferUsage,buffer=r?.buffer??d.createBuffer({label:'native-map/sun-read',size:SUN_BYTES,usage:U.UNIFORM|U.COPY_DST});
    r={buffer,coarse,group:d.createBindGroup({layout:this.receiveLayout,entries:[{binding:0,resource:{buffer}},
      {binding:1,resource:texture.createView({aspect:'depth-only'})},{binding:2,resource:this.sunSampler},
      {binding:3,resource:(coarse??this.noCoarse).createView()}]})};
    this.sunReaders.set(texture,r);this.sunReadBuffers.add(buffer);return r;
  }
  updateReceiver(receiver,shadow,width,height,coarse=null) {
    const out=this.sunValues;out.set(shadow.matrix.elements,0);
    out[16]=shadow.bias;out[17]=shadow.normalBias;out[18]=shadow.intensity;out[19]=1;
    writeNativeHouseShadowQuality(out,shadow.radius,width,height);
    out.set(receiver.coarse&&coarse||[0,0,0,0],24);
    const prior=receiver.lastValues;
    if(prior&&out.every((value,i)=>Object.is(value,prior[i])))return;
    this.device.queue.writeBuffer(receiver.buffer,0,out);
    if(prior)prior.set(out);else receiver.lastValues=out.slice();
  }
  pipeline(t,sun=false,partial=false,cullMode='none') {
    const key=cullMode+':'+(partial?'partial-sun:':sun?'sun:':'map:')+keyOf(t);let p=this.pipelines.get(key);
    if(!p) {
      const module=sun?this.sunCode:this.renderCode, pos={shaderLocation:0,offset:0,format:'float32x3'};
      p=this.device.createRenderPipelineAsync({label:sun?'native-map/houses-sun':'native-map/houses',layout:sun?this.sunLayout:this.renderLayout,
        vertex:{module,entryPoint:'vs',...(sun?{constants:{partialSun:+partial}}:{}),buffers:[{arrayStride:VERTEX_BYTES,attributes:sun?[pos]:[pos,{shaderLocation:1,offset:12,format:'float32x3'},
          {shaderLocation:2,offset:24,format:'uint32'},{shaderLocation:3,offset:28,format:'float32x3'}]}]},
        fragment:{module,entryPoint:'fs',targets:[sun?{format:t.color,writeMask:0}:{format:t.color}]},
        primitive:{topology:'triangle-list',cullMode},
        depthStencil:{format:t.depth,depthWriteEnabled:true,depthCompare:'less-equal'},multisample:{count:t.samples}});
      this.pipelines.set(key,p);
    }
    return p;
  }
  acquireAtlas(key,vertex,index,ranges) {
    const sig=[vertex.byteLength,index.byteLength,...ranges.map(r=>`${r.baseVertex}/${r.firstIndex}/${r.indexCount}`)].join(';');
    const prior=this.atlases.get(key);
    if(prior?.sig===sig){prior.refs++;return {atlas:prior,reused:true};}
    const d=this.device,U=GPUBufferUsage;
    const faces=houseFaceAtlas(vertex,index,ranges,d.limits.maxBufferSize);
    const vb=upload(d,'native-map/vertices',vertex,U.VERTEX);let ib;
    try{ib=upload(d,'native-map/indices',faces.index,U.INDEX);}catch(e){vb.destroy();throw e;}
    const atlas={key,sig,vb,ib,spans:faces.spans,refs:1};this.atlases.set(key,atlas);
    return {atlas,reused:false};
  }
  releaseAtlas(atlas) {
    if(!atlas||--atlas.refs)return;
    if(this.atlases.get(atlas.key)===atlas)this.atlases.delete(atlas.key);
    atlas.vb.destroy();atlas.ib.destroy();
  }
  async build(packet,target,atlasKey=Symbol(),sourceCount=1) {
    const {device:d}=this, U=GPUBufferUsage, {vertex,index,instance,indirect,ranges,instances}=packet;
    if(!Number.isSafeInteger(instances)||instances<1||!Array.isArray(ranges)||!ranges.length||
        !(vertex instanceof Float32Array)||!vertex.length||vertex.byteLength%VERTEX_BYTES||!(index instanceof Uint32Array)||!index.length||
        !(instance instanceof Float32Array)||instance.byteLength!==instances*INSTANCE_BYTES||
        !(indirect instanceof Uint32Array)||indirect.byteLength!==ranges.length*INDIRECT_BYTES)throw Error('原生房屋数据布局无效');
    let written=0;
    for(let i=0;i<ranges.length;i++) {
      const {visibleBase,count,indexCount,firstIndex,baseVertex}=ranges[i], at=i*5;
      if(visibleBase!==written||!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(indexCount)||indexCount<1||
          !Number.isSafeInteger(firstIndex)||firstIndex<0||firstIndex+indexCount>index.length||!Number.isSafeInteger(baseVertex)||baseVertex<0||baseVertex>=vertex.byteLength/VERTEX_BYTES||
          (i>0&&baseVertex<=ranges[i-1].baseVertex)||
          indirect[at]!==indexCount||indirect[at+1]!==0||indirect[at+2]!==firstIndex||indirect[at+3]!==baseVertex||indirect[at+4]!==0)throw Error('原生房屋间接绘制范围无效');
      written+=count;
    }
    if(written!==instances)throw Error('原生房屋可见表容量不符');
    const alignment=d.limits.minUniformBufferOffsetAlignment, stride=Math.ceil(BATCH_BYTES/alignment)*alignment;
    const bases=Uint32Array.from(ranges,r=>r.visibleBase), visibleBytes=instances*4;
    if(Math.max(instance.byteLength,indirect.byteLength,visibleBytes,bases.byteLength)>d.limits.maxStorageBufferBindingSize ||
        Math.max(vertex.byteLength,index.byteLength,instance.byteLength,visibleBytes,indirect.byteLength,stride*ranges.length)>d.limits.maxBufferSize ||
        Math.ceil(Math.max(instances,ranges.length)/WG)>d.limits.maxComputeWorkgroupsPerDimension) throw Error('原生房屋缓冲超出设备限制');
    // Only the opaque body rejects every back face. Roofs and snow keep
    // both sides, including the underside of projecting eaves.
    const bodies=ranges.map(({visibleBase,count})=>{
      for(let i=visibleBase;i<visibleBase+count;i++)if(instance[i*20+18]%4!==1)return false;
      return count>0;
    });
    const single=bodies.includes(true);
    const [[reset,cull],pipeline,walls]=await Promise.all([this.compute,this.pipeline(target),single&&this.pipeline(target,false,false,'back')]);
    const buffers=[], create=(label,data,usage)=>{const b=upload(d,`native-map/${label}`,data,usage);buffers.push(b);return b;};
    const group=(layout,items)=>d.createBindGroup({layout,entries:items.map((buffer,binding)=>({binding,resource:{buffer}}))});
    d.pushErrorScope('validation');
    let result, encodeError, atlas, destroyed=false;
    const destroy=()=>{if(destroyed)return;destroyed=true;buffers.forEach(b=>b.destroy());this.releaseAtlas(atlas);};
    try {
      const selected=this.acquireAtlas(atlasKey,vertex,index,ranges);atlas=selected.atlas;
      const {vb,ib}=atlas, rangeData=packDrawRanges(ranges,stride);
      const data=create('instances',instance,U.STORAGE),args=create('draws',indirect,U.STORAGE|U.INDIRECT),base=create('bases',bases,U.STORAGE);
      const visible=d.createBuffer({label:'native-map/visible',size:visibleBytes,usage:U.STORAGE});buffers.push(visible);
      const offsets=create('ranges',rangeData,U.UNIFORM);
      const flags=create('source-flags',new Uint32Array(sourceCount),U.STORAGE);
      const classify=group(this.cullLayout,[this.frame,data,visible,args,base,flags,this.look]), draw=group(this.drawLayout,[this.frame,data,visible,flags,this.look]);
      const rg=d.createBindGroup({layout:this.rangeLayout,entries:[{binding:0,resource:{buffer:offsets,size:BATCH_BYTES}}]});
      const bounds=houseCommandBounds(instance,ranges);
      const limits=houseFaceLimits(atlas.spans,instance,ranges,bodies);
      const selectColour=houseFaceSelector(limits,d.queue,args);
      const record=(t,g,p,a,label,receiver,active,order=null,oneSided=walls,faces=bodies)=>{
        const b=d.createRenderBundleEncoder({label,colorFormats:[t.color],depthStencilFormat:t.depth,sampleCount:t.samples});
        b.setPipeline(p);b.setVertexBuffer(0,vb);b.setIndexBuffer(ib,'uint32');b.setBindGroup(0,g);
        if(receiver)b.setBindGroup(2,receiver.group);
        let current=p;
        for(let j=0,n=order?order.length:ranges.length;j<n;j++){
          const i=order?order[j]:j;
          if(!active[i])continue;
          const next=oneSided&&faces[i]?oneSided:p;
          if(next!==current){b.setPipeline(next);current=next;}
          b.setBindGroup(1,rg,[i*stride]);b.drawIndexedIndirect(a,i*INDIRECT_BYTES);
        }
        return b.finish();
      };
      const encode=(encoder,g,label,classifier=cull)=>{
        const p=encoder.beginComputePass({label});p.setPipeline(reset);p.setBindGroup(0,g);
        p.dispatchWorkgroups(Math.ceil(ranges.length/WG));p.setPipeline(classifier);p.dispatchWorkgroups(Math.ceil(instances/WG));p.end();
      };
      const colour=houseCommandSet(bounds);
      let lastReceiver=this.unlitReceiver;
      let bundle=record(target,draw,pipeline,args,'native-map/house-bundle',lastReceiver,colour.active);
      result={bundle,instances,batches:ranges.length,atlasReused:selected.reused,destroy,
        updateSources:(values,first=0,previous)=>writeFlagSpan(d.queue,flags,values,first,previous),
        bundleFor:(receiver,frame,mask)=>{
          selectColour(frame);
          const r=receiver??this.unlitReceiver;
          if(colour.update(frame,mask)||r!==lastReceiver){
            const label=receiver?'native-map/house-bundle-sun':'native-map/house-bundle';
            // No new invalidation: a camera move alone never re-records the bundle.
            const order=frame&&mask?frontHouseCommands(bounds,colour.active,frame,mask):null;
            bundle=record(target,draw,pipeline,args,label,r,colour.active,order);lastReceiver=r;
          }
          return bundle;
        },
        encode:encoder=>encode(encoder,classify,'native-map/cull'),
        prepareSun:async (t,partial=false)=>{
          const [p,depthCull,backs]=await Promise.all([this.pipeline(t,true,partial),partial?this.stockDepthCull():cull,
            partial&&single&&this.pipeline(t,true,true,'front')]);if(destroyed)return null;
          d.pushErrorScope('validation');
          let pass, prepareError;
          try{
            const a=create('sun-draws',indirect,U.STORAGE|U.INDIRECT);
            const vis=d.createBuffer({label:'native-map/sun-visible',size:visibleBytes,usage:U.STORAGE});buffers.push(vis);
            const sunFlags=partial?create('sun-source-flags',new Uint32Array(sourceCount),U.STORAGE):flags;
            const ci=group(this.cullLayout,[this.sunFrame,data,vis,a,base,sunFlags,this.look]),dg=group(this.drawLayout,[this.sunFrame,data,vis,sunFlags,this.look]);
            const last=new Uint32Array(sourceCount);
            const sun=houseCommandSet(bounds,partial);
            // The stock PCF dispatcher reverses FrontSide. An explicit
            // shadowSide or a mixed range must retain the shader's own test.
            const faces=new Uint8Array(ranges.length);
            const selectSun=houseFaceSelector(limits,d.queue,a,true);
            const shadowBundle=()=>record(t,dg,p,a,'native-map/house-shadow',null,sun.active,null,backs,faces);
            pass={bundle:shadowBundle(),encode(encoder,mask,frame){
              if(partial&&mask?.length!==sourceCount)throw Error('原生房屋太阳源掩码长度不符');
              let changed=false;
              if(partial){
                const first=mask.findIndex((x,i)=>x!==last[i]);
                if(first>=0){
                  writeFlagSpan(d.queue,sunFlags,mask,first,last);last.set(mask);
                  if(backs)for(let i=0;i<bounds.length;i++)if(bodies[i]){
                    const only=+bounds[i].every(({slot})=>!mask[slot]||mask[slot]===2);
                    if(only!==faces[i]){faces[i]=only;changed=true;}
                  }
                }
              }
              if(backs)selectSun(frame,faces);
              if(sun.update(frame,mask)||changed)pass.bundle=shadowBundle();
              encode(encoder,ci,'native-map/sun-cull',depthCull);
            }};
          }catch(e){prepareError=e;}
          const err=await d.popErrorScope();
          if(err||prepareError)throw prepareError??Error(err.message);
          return destroyed?null:pass;
        }};
    }catch(error){encodeError=error;}
    const error=await d.popErrorScope();
    if(error||encodeError){destroy();throw encodeError??Error(error.message);}
    return result;
  }
  dispose(){this.frame.destroy();this.sunFrame.destroy();this.look.destroy();this.unlitDepth.destroy();this.noCoarse.destroy();for(const b of this.sunReadBuffers)b.destroy();this.sunReadBuffers.clear();}
}
