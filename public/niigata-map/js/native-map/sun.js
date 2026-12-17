import { Matrix4, Object3D, PCFShadowMap, REVISION } from 'three';
import { ShadowBaseNode } from 'three/webgpu';
import { FRAME_BYTES, packFrame } from './abi.js';
import { makeSunLayerStages,NATIVE_SUN_CASTERS_REQUESTED,NATIVE_PREFIX_DEPTH_REQUESTED } from './sun-layer.js';
import { makeForestShadowBundles } from './forest-shadow-bundles.js';
import { NATIVE_HOUSE_PARTIAL_SUN,partialHouseSunFlags } from './house-sun-sources.js';
import { sameFrameUniform } from './ownership-cpu.js';
import { housePCFBatchSupported, makeHousePCFBatches } from '../three-house-pcf-batch.js';

const info=Object3D.prototype, key=t=>`${t.color}/${t.depth}/${t.samples}`;
const resetBindings=data=>{data.currentSets={attributes:{},bindingGroups:[],pipeline:null,index:null};};

// Keep Three as the owner of the sunlight camera, map and invalidation cadence.
// Its nested shadow submission precedes the outer map submission on the same queue.
const HOUSE_CASTERS=new URLSearchParams(globalThis.location?.search).get('nativemaphousesun')!=='off';
import { batchPlaceShadows } from './place-shadow-batch.js';
import { makeRigidDetailBatches,rigidDetailBatchSupported,rigidTrafficBatchSupported } from '../three-rigid-detail-batch.js';
import { makeTerrainShadowBatches } from './terrain-shadow-batch.js';
import { modelSections } from './model-sections.js';
import { nativeCoarse } from '../sun-coarse.js';
const params=new URLSearchParams(globalThis.location?.search||'');
const placeBatch=params.get('nativemapsun')!=='off'&&params.get('nativemapplaceshadowbatch')!=='off';
export function makeNativeSunBridge(renderer,{job,deviceGPU,layerCasters=NATIVE_SUN_CASTERS_REQUESTED,partialHouses=NATIVE_HOUSE_PARTIAL_SUN,houseCasters=HOUSE_CASTERS}) {
  const backend=renderer.backend,d=backend.device;
  const batchHouses=housePCFBatchSupported(renderer)?makeHousePCFBatches():null;
  const finish=backend.finishRender;
  let lease;
  function releasePass(){
    if(lease&&renderer._renderObjects===lease.wrap)renderer._renderObjects=lease.stock;
    lease=null;
  }
  const vp=new Matrix4(), frame=new Float32Array(FRAME_BYTES/4),lastFrame=new Float32Array(FRAME_BYTES/4);
  let lastBuffer=null;
  const layers=layerCasters?makeSunLayerStages():null;
  const forest=NATIVE_PREFIX_DEPTH_REQUESTED?makeForestShadowBundles(backend,{pass:()=>job()?.sunPass}):null;
  let baked=null;
  const detailShadows=params.get('nativemapsun')!=='off'&&rigidDetailBatchSupported(renderer)?makeRigidDetailBatches({shadow:true}):null;
  const trafficShadows=params.get('nativemapsun')!=='off'&&rigidTrafficBatchSupported(renderer)?makeRigidDetailBatches({shadow:true,kind:'traffic'}):null;
  const terrainBatch=params.get('nativemapsun')==='off'||params.get('terrainpcfbatch')==='0'?null:makeTerrainShadowBatches();
  const supported=light=>light?.isDirectionalLight&&renderer.shadowMap?.enabled&&renderer.shadowMap.type===PCFShadowMap&&
    !renderer.shadowMap.transmitted&&!renderer.reversedDepthBuffer;
  function begin(c,active) {
    const sun=active.light.sun, sh=sun?.shadow;
    if(!supported(sun)||c.camera!==sh.camera||c.renderTarget!==sh.map||!c.depthTexture||c.depthTexture!==sh.map.depthTexture||
        !active.scene.overrideMaterial?.isShadowPassMaterial||c.camera.isArrayCamera||c.occlusionQueryCount||c.mrt||c.textures?.length!==1||
        c.renderTarget.multiview||backend.utils.getSampleCount(c.sampleCount)!==1)return;
    const color=backend.utils.getCurrentColorFormats(c)[0],depth=backend.utils.getCurrentDepthStencilFormat(c);
    if(!color||!depth)return;
    active.sunPass={c,format:{color,depth,samples:1},drawn:false,checked:false,owned:0};
    // Install at the actual attachment boundary, after other Three wrappers
    // are registered, so we see the complete list before parity slices it.
    releasePass();
    const stock=renderer._renderObjects;
    if(typeof stock==='function'){
      const wrap=function(...args){return dispatchMapSun.call(this,stock,...args);};
      lease={c,stock,wrap};renderer._renderObjects=wrap;
    }
  }
  function receiver(active) {
    const sun=active.light.sun, sh=sun?.shadow, gpu=deviceGPU();
    if(!gpu||!baked||!supported(sun)||baked.sun!==sun||baked.target!==sh.map||baked.depth!==sh.map.depthTexture||
        baked.depthVersion!==baked.depth.version||baked.width!==sh.mapSize.width||baked.height!==sh.mapSize.height||
        backend.get(baked.depth).texture!==baked.texture)return null;
    // The coarse map (sun-coarse.js) is built right after each bake; widened by k ≥ 2 blocks, it covers these short taps at any zoom.
    const coarse=nativeCoarse(backend,baked.width);
    if(!baked.receiver||baked.coarse!==coarse.texture){
      baked.receiver=gpu.receiver(baked.texture,coarse.texture);baked.coarse=coarse.texture;
      gpu.updateReceiver(baked.receiver,baked.values,baked.width,baked.height,coarse.values);
    }
    return baked.receiver;
  }
  const finishMapSun=function(c,...args){
    if(lease?.c===c)releasePass();
    const result=finish.call(this,c,...args),active=job(),p=active?.sunPass;
    if(!p||p.c!==c)return result;
    const sun=active.light.sun, sh=sun.shadow, depth=c.depthTexture, texture=backend.get(depth).texture;
    if(!texture)return result;
    const values={matrix:sh.matrix.clone(),bias:sh.bias,normalBias:sh.normalBias,intensity:sh.intensity,radius:sh.radius};
    baked={sun,target:sh.map,depth,texture,depthVersion:depth.version,width:c.width,height:c.height,values,receiver:null};
    // If the enclosing main bundle already uses this texture, its GPU work
    // sees the write below only after the nested shadow buffer has executed.
    try{receiver(active);}catch(error){active.sunError=String(error?.message??error);baked=null;}
    return result;
  };
  function stockShadowNodes(active,scene){
    if(REVISION!=='186'||typeof renderer._getShadowNodes!=='function')return null;
    const light=active.light.sun,shadow=light.shadow,ctx={light,shadow};
    const override=ShadowBaseNode.prototype.getShadowMaterial.call(ctx);
    const stock=ShadowBaseNode.prototype.getShadowRenderObjectFunction.call(ctx,renderer,shadow);
    return scene.overrideMaterial===override&&renderer._currentRenderObjectFunction===stock&&!stock.useVelocity?mat=>renderer._getShadowNodes(mat):null;
  }
  const trimModels=modelSections();
  const dispatchMapSun=function(next,list,camera,scene,lights,passId=null){
    const active=job(),p=active?.sunPass, snapshot=active?.snapshot;
    if(!p||p.dispatchingStock||p.c!==renderer._currentRenderContext||camera!==p.c.camera||scene!==active.scene||passId!==null)
      return next.call(this,list,camera,scene,lights,passId);
    if(list.length&&!p.checked&&camera.layers.mask===1){
      const state=snapshot?.sun;
      // Partial rows are individually intersected with current colour ownership
      // (registration, identity, pose and visibility), so an unrelated streamed
      // tile must not invalidate every already-packed caster in this generation.
      const houseReady=houseCasters&&snapshot&&state?.ready&&state.key===key(p.format)&&
        (partialHouses||active.source.generation===snapshot.generation&&!snapshot.stockSun&&active.owned?.members.size===snapshot.members.size);
      let houseMembers=null;
      if(houseReady&&partialHouses){
        try{
          const picked=partialHouseSunFlags(snapshot,active,list,stockShadowNodes(active,scene));
          houseMembers=picked.members;
          if(!p.houseOverlap||picked.overlap.list>=p.houseOverlap.list){p.houseRejected=picked.reasons;p.houseOverlap=picked.overlap;}
        }catch(error){active.sunError=String(error?.message??error);}
      }
      let selected;
      if(layers){
        try{
          const error=layers.error(active.layerFrame.ready,p.format);if(error)active.sunError??=error;
          selected=layers.select(active.layerFrame.ready,p.format,list);
        }catch(error){active.sunError=String(error?.message??error);}
      }
      // A shadow context may emit more than one list. Keep the baseline house
      // retry behaviour, and don't run an empty new-layer dispatch.
      p.checked=!!((partialHouses?houseMembers?.size:houseReady)||selected?.jobs.length);
      p.houseState=!houseCasters?'off':!snapshot?'no-colour-snapshot':!state?.ready?'not-ready':
        !houseReady?'ineligible':partialHouses&&!houseMembers?.size?'no-matching-casters':'ready';
      // V1 has no per-row dynamic caster mask. Only replace an intact all-caster
      // cohort. When zoom disables, a layer hides, or a hook changes any member,
      // keep the stock shadow list rather than casting a stale extra silhouette.
      const covered=()=>list.some(it=>snapshot.members.has(it.object)&&it.object.castShadow);
      const eligible=()=>{
        if(camera.layers.mask!==1||!covered())return false;
        for(const m of snapshot.members)if(!m.castShadow||!m.visible||m.parent!==scene||!(m.layers.mask&1)||
          m.onBeforeShadow!==info.onBeforeShadow||m.onAfterShadow!==info.onAfterShadow||!m.material.allowOverride||m.material.displacementMap||
          m.material.alphaMap||m.material.clippingPlanes?.length)return false;
        return true;
      };
      const data=backend.get(p.c),gpu=deviceGPU();
      if(!partialHouses&&houseReady&&eligible())houseMembers=snapshot.members;
      const house=houseMembers?.size?state.ready:null;
      const jobs=selected?.jobs??[];
      if((house||jobs.length)&&data.currentPass?.executeBundles&&gpu?.sunFrame){
        try{
          vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
          packFrame(frame,vp,camera.position,active.light.direction,active.light.colour,active.clock,0);
          if(lastBuffer!==gpu.sunFrame||!sameFrameUniform(frame,lastFrame)){
            d.queue.writeBuffer(gpu.sunFrame,0,frame);
            lastFrame.set(frame);lastBuffer=gpu.sunFrame;
          }
          const enc=d.createCommandEncoder({label:'native-map/sun-prelude'});
          house?.encode(enc,partialHouses?snapshot.sunFlags:snapshot.lastFlags,frame);for(const caster of jobs)caster.encode(enc);
          d.queue.submit([enc.finish()]);
          data.currentPass.executeBundles([...(house?[house.bundle]:[]),...jobs.map(x=>x.bundle)]);resetBindings(data);
          p.drawn=true;p.owned=house?houseMembers.size:0;
          p.members=new Set(house?houseMembers:[]);
          if(selected)for(const member of selected.members)p.members.add(member);
          p.ownedLayerCasters=p.members.size-p.owned;
        }catch(error){active.sunError=String(error?.message??error);}
      }
    }
    // Before readiness native casts nothing, and no item is removed. Do not
    // project-cull shadow objects first; the render-list seam has the real target.
    let remaining=p.drawn?list.filter(it=>!p.members.has(it.object)):list;
    remaining=trimModels(remaining,camera,true);
    if((placeBatch||batchHouses||terrainBatch||detailShadows||trafficShadows)&&camera.layers.mask===1&&remaining.length){
      try{
        const readNodes=stockShadowNodes(active,scene);
        if(readNodes){
          // Reuse #199 only on Three's residual items, never on tiles
          // already submitted by the native caster or its layer bundles.
          if(batchHouses)remaining=batchHouses(remaining,scene,renderer);
          if(detailShadows)remaining=detailShadows(remaining,scene,null,readNodes);
          if(trafficShadows)remaining=trafficShadows(remaining,scene,null,readNodes);
          if(placeBatch){
            const batched=batchPlaceShadows(remaining,readNodes,scene);
            remaining=batched.list;
            p.placeBatches=(p.placeBatches??0)+batched.batches;
            p.placeSources=(p.placeSources??0)+batched.sources;
          }
          if(terrainBatch)remaining=terrainBatch(remaining,readNodes,scene);
        }
      }catch(error){active.sunError=String(error?.message??error);}
    }
    p.dispatchingStock=true;
    try{return next.call(this,remaining,camera,scene,lights,passId);}
    finally{p.dispatchingStock=false;}
  };
  if(typeof finish==='function')backend.finishRender=finishMapSun;
  return {begin,receiver,releasePass,stage(active) {
    const p=active?.sunPass,s=active?.snapshot;
    if(!p)return;
    const gpu=deviceGPU();
    if(gpu?.sunFrame)layers?.stage(active.layerFrame.ready,p.format,gpu.sunFrame);
    if(!houseCasters||!s?.prepareSun||s.stockSun&&!partialHouses)return;
    const id=key(p.format);
    if(s.sun?.key===id||s.sun?.pending)return;
    const next=s.sun={key:id,pending:true,ready:null,error:null};
    if(partialHouses)s.sunFlags??=new Uint32Array(s.inputs.length);
    Promise.resolve().then(()=>s.prepareSun(p.format,partialHouses)).then(ready=>{next.ready=ready;},error=>{
      next.error=String(error?.message??error);
    }).finally(()=>{next.pending=false;});
  },dispose(){
    baked=null;releasePass();forest?.dispose();
    if(backend.finishRender===finishMapSun)backend.finishRender=finish;
  }};
}
