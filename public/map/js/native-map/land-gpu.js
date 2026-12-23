import { LAND_CULL_WGSL, LAND_RENDER_WGSL } from './land-shaders.js';
import { LAND_LOOK, lookBytes } from '../look-wgsl/tables.js';
import { makeStaticCullMemo } from './cull-memo.js';
import { ColorManagement } from 'three';
import { snowCoverRows, SNOW_BARE, bareRgb } from '../snow-cover.js'; // (地面线 12-10: snow by place, see LAND_SNOW_ROWS)

const SUN_BYTES = 112; // (gpu.js: the shadow matrix, its settings, the tap size and the coarse map's)
// (地面线 12-10) after the style's two rows: where snow lies (snowSpace, snowRule: look-wgsl/snow-cover.wgsl.js) and the
// winter colours where it does not (top, forest, slope, paddy, ridge; Style in land-shaders.js)
const LAND_SNOW_ROWS = 7, BARE_KEYS = ['groundTop', 'groundForest', 'groundSlope', 'paddy', 'ridge'];
function setRow(v,i,x,y,z,w) {
  x=Math.fround(x);y=Math.fround(y);z=Math.fround(z);w=Math.fround(w);
  let changed=false;
  if(v[i]!==x){v[i]=x;changed=true;}
  if(v[i+1]!==y){v[i+1]=y;changed=true;}
  if(v[i+2]!==z){v[i+2]=z;changed=true;}
  if(v[i+3]!==w){v[i+3]=w;changed=true;}
  return changed;
}
const WORKGROUP = 64, INDIRECT_BYTES = 20, MAX_LAYER_BYTES = 512 * 1024 * 1024;
const params = new URLSearchParams(globalThis.location?.search);
const TIGHT_BOUNDS = params.get('landboxcull') !== '0';
const binding = (binding, visibility, type) => ({ binding, visibility, buffer: { type } });
const uniformVertex = (shaderLocation, offset, format) => ({ shaderLocation, offset, format });
const fieldBuffers = [{ arrayStride: 48, attributes: [uniformVertex(0, 0, 'float32x3'), uniformVertex(1, 12, 'float32x3'),
  uniformVertex(2, 24, 'float32x4'), uniformVertex(3, 40, 'float32'), uniformVertex(4, 44, 'float32')] }];
const groundBuffers = [...[0, 1].map(i => ({ arrayStride: 12, attributes: [uniformVertex(i, 0, 'float32x3')] })),
  {arrayStride:8,attributes:[uniformVertex(2,0,'float32x2')]}];

function checkIndex(index, vertices) {
  if (!index.length || index.length % 3) throw Error('原生地块索引布局无效');
  for (const i of index) if (i >= vertices) throw Error('原生地块索引越界');
}
export function validateLandFieldPage(page) {
  const { vertices, indices, vertexLayout: layout, vertexStride } = page;
  if (page.layer !== 'fields' || (page.layout !== 'model-paddy' || layout?.surface !== 44) || vertexStride !== 12 ||
    layout?.position !== 0 || layout.normal !== 12 || layout.paddy !== 24 || layout.snowLift !== 40 ||
    !(vertices instanceof Float32Array) || !vertices.length || vertices.length % 12 || !(indices instanceof Uint32Array)) throw Error('原生田块页字段不符');
  checkIndex(indices, vertices.length / 12);
  return page;
}
export function landDrawData(rows) {
  const bounds = new Float32Array(rows.length * 8), draws = new Uint32Array(rows.length * 5);
  for (const [i, row] of rows.entries()) {
    const b = row.bounds;
    if (!Array.isArray(b) || b.length !== 6 || !b.every(Number.isFinite) || b.slice(0, 3).some((v, j) => v > b[j+3])) throw Error('原生地块包围盒无效');
    const x=(b[0]+b[3])/2, y=(b[1]+b[4])/2, z=(b[2]+b[5])/2;
    bounds.set([x,y,z,Math.hypot(b[3]-x,b[4]-y,b[5]-z)+1e-4,
      b[3]-x,b[4]-y,b[5]-z,0],i*8);
    draws[i*5]=(row.index ?? row.indices).length; // cull overwrites instanceCount for every record
  }
  return { bounds, draws };
}

export class NativeLandGPU {
  constructor(device, frame) {
    this.device=device;this.frame=frame;this.pipelines=new Map();
    const {COMPUTE,VERTEX,FRAGMENT}=GPUShaderStage, {UNIFORM,COPY_DST}=GPUBufferUsage;
    this.style=device.createBuffer({label:'native-map/land-style',size:96+LAND_SNOW_ROWS*16,usage:UNIFORM|COPY_DST}); // (season, options, the frame's light: 96 bytes; 地面线 12-10: + snow rows)
    const look=lookBytes(LAND_LOOK);
    this.look=device.createBuffer({label:'native-map/field-look',size:look.byteLength,usage:UNIFORM|COPY_DST});
    device.queue.writeBuffer(this.look,0,look);
    this.bareHex=new Array(BARE_KEYS.length);
    this.styleValues=new Float32Array(24+LAND_SNOW_ROWS*4);this.styleReady=false; // (地面线 12-10: + snow rows)
    this.cullLayout=device.createBindGroupLayout({entries:[binding(0,COMPUTE,'uniform'),binding(1,COMPUTE,'read-only-storage'),binding(2,COMPUTE,'storage')]});
    this.drawLayout=device.createBindGroupLayout({entries:[binding(0,VERTEX|FRAGMENT,'uniform'),binding(1,VERTEX|FRAGMENT,'uniform'),binding(2,FRAGMENT,'uniform')]});
    // The sun's shadow map and how to read it (gpu.js receiveLayout: the same three entries, so the house's receiver binds here).
    // Until Three has baked one, an empty read whose strength is zero leaves the land fully lit.
    this.receiveLayout=device.createBindGroupLayout({entries:[{binding:0,visibility:FRAGMENT,buffer:{type:'uniform',minBindingSize:SUN_BYTES}},
      {binding:1,visibility:FRAGMENT,texture:{sampleType:'depth',viewDimension:'2d'}},{binding:2,visibility:FRAGMENT,sampler:{type:'comparison'}},
      {binding:3,visibility:FRAGMENT,texture:{sampleType:'unfilterable-float',viewDimension:'2d'}}]});
    this.unlitDepth=device.createTexture({label:'native-map/land-unlit-depth',size:[1,1],format:'depth24plus',usage:GPUTextureUsage.TEXTURE_BINDING});
    this.noCoarse=device.createTexture({label:'native-map/land-no-coarse',size:[1,1],format:'rg32float',usage:GPUTextureUsage.TEXTURE_BINDING});
    this.unlitRead=device.createBuffer({label:'native-map/land-unlit-read',size:SUN_BYTES,usage:UNIFORM|COPY_DST});
    this.unlit={group:device.createBindGroup({layout:this.receiveLayout,entries:[{binding:0,resource:{buffer:this.unlitRead}},
      {binding:1,resource:this.unlitDepth.createView({aspect:'depth-only'})},{binding:2,resource:device.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear'})},
      {binding:3,resource:this.noCoarse.createView()}]})};
    this.drawPipelineLayout=device.createPipelineLayout({bindGroupLayouts:[this.drawLayout,this.receiveLayout]});
    const layout=device.createPipelineLayout({bindGroupLayouts:[this.cullLayout]});
    const module=device.createShaderModule({label:'native-map/land-cull',code:LAND_CULL_WGSL});
    this.compute=device.createComputePipelineAsync({label:'native-map/land-cull',layout,compute:{module,entryPoint:'cull',constants:{tightBounds:Number(TIGHT_BOUNDS)}}});
    this.compute.catch(()=>{});
    this.renderCode=device.createShaderModule({label:'native-map/land-materials',code:LAND_RENDER_WGSL});
  }
  updateStyle({ season=[0,1,0,0], snowLies=1, snowLine=99 }, light) {
    const v=this.styleValues;
    let dirty=!this.styleReady;
    // The scene's sky light, ground light and air (night-grade.js hands the houses the same values); without them the shader keeps its old constants.
    const {sky,ground,fog,fogRange}=light??{};
    if(sky&&ground&&fog){
      if(setRow(v,8,1,0,0,0))dirty=true;
      if(setRow(v,12,sky.r,sky.g,sky.b,fogRange?.near??0))dirty=true;
      if(setRow(v,16,ground.r,ground.g,ground.b,fogRange?.far??1))dirty=true;
      if(setRow(v,20,fog.r,fog.g,fog.b,fogRange?.amount??0))dirty=true;
    }else{
      for(let i=8;i<24;i+=4)if(setRow(v,i,0,0,0,0))dirty=true;
    }
    for(let i=0;i<6;i++) {
      const n=Math.fround(i<4?season[i]:i===4?snowLies:snowLine);
      if(v[i]!==n){v[i]=n;dirty=true;}
    }
    // (地面线 12-10) the snow's rule and the bare winter colours (they change only when the map's space is set)
    const snow=snowCoverRows();
    for(let i=0;i<2;i++){
      const row=snow[i];
      if(setRow(v,24+4*i,row[0],row[1],row[2],row[3]))dirty=true;
    }
    // Cache only numeric palette entries; map setup can populate them after GPU creation.
    const {enabled,workingColorSpace}=ColorManagement;
    const sameSpace=this.colorEnabled===enabled&&this.colorSpace===workingColorSpace;
    for(let i=0;i<BARE_KEYS.length;i++){
      const key=BARE_KEYS[i],hex=SNOW_BARE[key];
      if(sameSpace&&typeof hex==='number'&&this.bareHex[i]===hex)continue;
      const rgb=bareRgb(key);
      if(setRow(v,32+4*i,rgb[0],rgb[1],rgb[2],0))dirty=true;
      this.bareHex[i]=hex;
    }
    this.colorEnabled=enabled;this.colorSpace=workingColorSpace;
    if(dirty){this.device.queue.writeBuffer(this.style,0,v);this.styleReady=true;}
  }
  pipeline(kind, t) {
    const key=[kind,t.color,t.depth,t.samples].join('/');
    if(!this.pipelines.has(key)) this.pipelines.set(key,this.device.createRenderPipelineAsync({label:`native-map/${kind}`,
      layout:this.drawPipelineLayout,vertex:{module:this.renderCode,entryPoint:kind+'VS',buffers:kind==='field'?fieldBuffers:groundBuffers},
      fragment:{module:this.renderCode,entryPoint:kind+'FS',targets:[{format:t.color}]},
      primitive:{topology:'triangle-list',cullMode:'back'},depthStencil:{format:t.depth,depthWriteEnabled:true,depthCompare:'less-equal'},multisample:{count:t.samples}}));
    return this.pipelines.get(key);
  }
  async build(kind, rows, target) {
    if(!rows.length || !['field','ground'].includes(kind)) throw Error('原生地块没有可绘制页');
    const {device:d,frame,style}=this,U=GPUBufferUsage, {bounds,draws}=landDrawData(rows);
    const groups=Math.ceil(rows.length/WORKGROUP);
    if(Math.max(bounds.byteLength,draws.byteLength)>d.limits.maxStorageBufferBindingSize||groups>d.limits.maxComputeWorkgroupsPerDimension)
      throw Error('原生地块剔除缓冲超限');
    const [pipeline,compute]=await Promise.all([this.pipeline(kind,target),this.compute]);
    let allocated=0;
    const buffers=[], create=(label,data,usage)=>{
      // writeBuffer requires 4-byte writes; pad a u16 triangle list when needed.
      const size=Math.ceil(data.byteLength/4)*4;
      allocated+=size;
      if(!size||size>d.limits.maxBufferSize||allocated>MAX_LAYER_BYTES)throw Error('原生地块缓冲超限');
      const b=d.createBuffer({label:`native-map/${kind}-${label}`,size,usage:usage|U.COPY_DST});buffers.push(b);
      if(size===data.byteLength)d.queue.writeBuffer(b,0,data);
      else{const padded=new Uint8Array(size);padded.set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));d.queue.writeBuffer(b,0,padded);}
      return b;
    };
    const bind=(layout,items)=>d.createBindGroup({layout,entries:items.map((buffer,binding)=>({binding,resource:{buffer}}))});
    let result, syncError;
    d.pushErrorScope('validation');
    try {
      const boundsBuffer=create('bounds',bounds,U.STORAGE),args=create('draws',draws,U.STORAGE|U.INDIRECT);
      const cull=bind(this.cullLayout,[frame,boundsBuffer,args]), styleBind=bind(this.drawLayout,[frame,style,this.look]);
      // The draws are listed once and recorded per shadow receiver: a bundle keeps the bind group it was recorded with.
      const steps=[],encoder={setVertexBuffer:(...a)=>steps.push(b=>b.setVertexBuffer(...a)),setIndexBuffer:(...a)=>steps.push(b=>b.setIndexBuffer(...a)),
        drawIndexedIndirect:(...a)=>steps.push(b=>b.drawIndexedIndirect(...a))};
      const record=receiver=>{
        const b=d.createRenderBundleEncoder({label:`native-map/${kind}-bundle`,colorFormats:[target.color],depthStencilFormat:target.depth,sampleCount:target.samples});
        b.setPipeline(pipeline);b.setBindGroup(0,styleBind);b.setBindGroup(1,receiver.group);
        for(const step of steps)step(b);
        return b.finish();
      };
      const groundStreams=new Map();
      for(const [i,row] of rows.entries()) {
        let index;
        if(kind==='field'){
          validateLandFieldPage(row);index=row.indices;
          encoder.setVertexBuffer(0,create('vertices',row.vertices,U.VERTEX));
        }else{
          const p=row.full.attributes.position,n=row.full.attributes.normal;
          if(!(p.array instanceof Float32Array)||!(n.array instanceof Float32Array)||p.itemSize!==3||n.itemSize!==3||p.count!==n.count)
            throw Error('原生地表顶点布局无效');
          index=row.index;checkIndex(index,p.count);
          let streams=groundStreams.get(row.full);
          if(!streams){
            const {aRelief:h,aRidge:r}=row.full.attributes, features=new Float32Array(p.count*2);
            for(let j=0;j<p.count;j++){features[j*2]=h?.array[j]??p.array[j*3+1];features[j*2+1]=r?.array[j]??0;}
            groundStreams.set(row.full,streams=[create('positions',p.array,U.VERTEX),create('normals',n.array,U.VERTEX),create('relief',features,U.VERTEX)]);
          }
          for(let k=0;k<streams.length;k++)encoder.setVertexBuffer(k,streams[k]);
        }
        encoder.setIndexBuffer(create('indices',index,U.INDEX),index instanceof Uint16Array?'uint16':'uint32');
        encoder.drawIndexedIndirect(args,i*INDIRECT_BYTES);
      }
      // LAND_CULL only reads the immutable page spheres and the packed VP.
      const memo=makeStaticCullMemo(16);
      const lit=new WeakMap();
      result={bundle:record(this.unlit),bundleFor:receiver=>{
        if(!receiver?.group)return null;
        let b=lit.get(receiver);if(!b)lit.set(receiver,b=record(receiver));return b;
      },pages:rows.length,commitCull:memo.submitted,encode(encoder,inputs){
        if(memo.reuse(inputs?.cullFrame,inputs)){inputs.reusedCull++;return;}
        const p=encoder.beginComputePass({label:`native-map/${kind}-cull`});
        p.setPipeline(compute);p.setBindGroup(0,cull);p.dispatchWorkgroups(groups);p.end();
      },destroy:()=>buffers.forEach(b=>b.destroy())};
    }catch(error){syncError=error;}
    let error;
    try{error=await d.popErrorScope();}catch(e){error=e;}
    if(error||syncError){buffers.forEach(b=>b.destroy());throw syncError??Error(error.message);}
    return result;
  }
  dispose(){this.style.destroy();this.look.destroy();this.unlitRead.destroy();this.unlitDepth.destroy();this.noCoarse.destroy();}
}
