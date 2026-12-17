import { ROUTE_VERTEX_BYTES,ROUTE_STYLE_BYTES,makeRouteFrame,routeDrawRuns } from './route-pack.js';
import { ROUTE_RENDER_WGSL } from './route-shaders.js';
import { snowCoverRows } from '../snow-cover.js'; // (地面线 12-10)

// AIR: readRouteLight's twelve, the village mask's grid, the snow rule (8), the road lamps' six rows (route-look.js
// readRoadLamps) and the houses' map's grid (地面线 12-10; nightroad 12-12)
const AIR_BYTES=208, EMPTY_MASK={red:new Uint8Array(1),width:1,height:1,grid:[0,0,1,1]};
function changed(a,b){
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])return true;
  return false;
}
export async function buildNativeRoutes({device:d,frameBuffer,format},packet,readAir,village=EMPTY_MASK,settled=EMPTY_MASK){
  const {sources,spans,vertex,index,rejected}=packet,U=GPUBufferUsage,S=GPUShaderStage;
  const styleBytes=sources.length*ROUTE_STYLE_BYTES;
  if(Math.max(village.width,village.height,settled.width,settled.height)>d.limits.maxTextureDimension2D)throw Error('村落标线遮罩超出纹理尺寸限制');
  if(styleBytes>d.limits.maxStorageBufferBindingSize||Math.max(vertex.byteLength,index.byteLength)>d.limits.maxBufferSize)
    throw Error('路线原生缓冲超出设备限制');
  const module=d.createShaderModule({label:'native-map/routes',code:ROUTE_RENDER_WGSL});
  const layout=d.createBindGroupLayout({entries:[
    {binding:0,visibility:S.VERTEX|S.FRAGMENT,buffer:{type:'uniform'}},
    {binding:1,visibility:S.FRAGMENT,buffer:{type:'read-only-storage'}},
    {binding:2,visibility:S.FRAGMENT,buffer:{type:'uniform',minBindingSize:AIR_BYTES}},
    {binding:3,visibility:S.FRAGMENT,texture:{sampleType:'float'}},
    {binding:4,visibility:S.FRAGMENT,sampler:{type:'filtering'}},
    {binding:5,visibility:S.FRAGMENT,texture:{sampleType:'float'}}, // (the houses' map, for the lamps on the road)
  ]}),pipelineLayout=d.createPipelineLayout({bindGroupLayouts:[layout]});
  const groups=[{bias:-2,rail:false},{bias:-3,rail:false},{bias:-2,rail:true},{bias:-3,rail:true}]
    .filter(({bias,rail})=>spans.some(row=>row.bias===bias&&row.rail===rail));
  const pipes=await Promise.all(groups.map(({bias,rail})=>d.createRenderPipelineAsync({layout:pipelineLayout,
    label:`native-map/routes${bias}`,vertex:{module,entryPoint:'vs',buffers:[{arrayStride:ROUTE_VERTEX_BYTES,attributes:[
      {shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'},{shaderLocation:2,offset:24,format:'uint32'},{shaderLocation:3,offset:28,format:'float32x3'}]}]},
    fragment:{module,entryPoint:'fs',targets:[{format:format.color}]},
    primitive:{topology:'triangle-list',cullMode:'none'},// (rails write depth like the roads: native draws come first in the pass, and a ribbon that left no depth was painted over
      // by every ground tile Three still draws after it — the Shinetsu line vanished wherever the land beside it stayed on Three)
      depthStencil:{format:format.depth,depthWriteEnabled:true,depthCompare:'less-equal',
      depthBias:bias,depthBiasSlopeScale:bias},multisample:{count:format.samples},
  })));
  const owned=[];
  const buffer=(name,size,usage)=>{const b=d.createBuffer({label:`native-map/route-${name}`,size,usage:usage|U.COPY_DST});owned.push(b);return b;};
  const upload=(name,data,usage)=>{const b=buffer(name,data.byteLength,usage);d.queue.writeBuffer(b,0,data);return b;};
  const state=makeRouteFrame(packet),air=new Float32Array(AIR_BYTES/4);
  const lastAir=air.slice(),lastStyle=state.style.slice(),lastActive=state.active.slice(),runs=[];
  let disposed=false,job,error;
  const dispose=()=>{if(!disposed){disposed=true;owned.forEach(b=>b.destroy());}};
  d.pushErrorScope('validation');
  try{
    const vb=upload('vertices',vertex,U.VERTEX),ib=upload('indices',index,U.INDEX);
    const style=buffer('style',styleBytes,U.STORAGE),weather=buffer('air',AIR_BYTES,U.UNIFORM);
    const size={width:village.width,height:village.height};
    const mask=d.createTexture({label:'native-map/road-village-mask',size,format:'r8unorm',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING});
    owned.push(mask);d.queue.writeTexture({texture:mask},village.red,{bytesPerRow:village.width},size);air.set(village.grid,12);
    const houseSize={width:settled.width,height:settled.height};
    const houses=d.createTexture({label:'native-map/road-houses',size:houseSize,format:'r8unorm',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING});
    owned.push(houses);d.queue.writeTexture({texture:houses},settled.red,{bytesPerRow:settled.width},houseSize);air.set(settled.grid,48);
    const sampler=d.createSampler({magFilter:'linear',minFilter:'linear'});
    const entries=[frameBuffer,style,weather].map((b,binding)=>({binding,resource:{buffer:b}}));
    entries.push({binding:3,resource:mask.createView()},{binding:4,resource:sampler},{binding:5,resource:houses.createView()});
    const g=d.createBindGroup({layout,entries});
    // The bundle holds only the spans in view (makeRouteFrame), each run of
    // index-adjacent spans as one direct draw; it is re-recorded when that set
    // changes. (It used to hold one indirect draw per span, most of them with
    // no instance, every frame.)
    const bundles=[];let drawCount=0;
    const record=()=>{
      const bundle=d.createRenderBundleEncoder({label:'native-map/routes',colorFormats:[format.color],depthStencilFormat:format.depth,sampleCount:format.samples});
      let n=0;
      groups.forEach(({bias,rail},j)=>{
        routeDrawRuns(spans,state.active,bias,rail,runs);if(!runs.length)return;
        if(!n){bundle.setVertexBuffer(0,vb);bundle.setIndexBuffer(ib,'uint32');bundle.setBindGroup(0,g);}
        bundle.setPipeline(pipes[j]);
        for(let k=0;k<runs.length;k+=2){bundle.drawIndexed(runs[k+1],1,runs[k],0,0);n++;}
      });
      bundles[0]=bundle.finish();drawCount=n;
    };
    record();
    const stats={sources:sources.length,spans:spans.length,visibleSpans:0,draws:0,drawnTriangles:0,rerecords:0,triangles:index.length/3,budgetRejected:rejected,
      initialUploadBytes:vertex.byteLength+index.byteLength+village.red.byteLength+settled.red.byteLength};
    job={bundles,get bundle(){return bundles[0];},stats,dispose,update(camera){
      stats.visibleSpans=state.update(camera);readAir(air);
      const snow=snowCoverRows();
      air.set(snow[0],16);air.set(snow[1],20); // (地面线 12-10)
      if(changed(air,lastAir)){d.queue.writeBuffer(weather,0,air);lastAir.set(air);}
      if(changed(state.style,lastStyle)){d.queue.writeBuffer(style,0,state.style);lastStyle.set(state.style);}
      if(changed(state.active,lastActive)){
        lastActive.set(state.active);record();stats.rerecords++;
        let t=0;for(let i=0;i<spans.length;i++)if(state.active[i])t+=spans[i].count;
        stats.drawnTriangles=t/3;
      }
      stats.draws=drawCount;
    }};
  }catch(e){error=e;}
  const validation=await d.popErrorScope();
  if(validation||error){dispose();throw error??Error(validation.message);}
  return job;
}
