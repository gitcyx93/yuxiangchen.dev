import { Matrix4, REVISION, Sphere } from 'three';
import { FRAME_BYTES, fitHouseRows, houseAtlasKey, packFrame, packHouseBatches } from './abi.js';
import { NativeHouseGPU } from './gpu.js';
import { NATIVE_MAP_REQUESTED, fixedNativeHouse, nativeHouseSource } from './registry.js';
import { makeNativeHouseWorkerPacker } from './stream-render-source.js';
import { makeNativeSunBridge } from './sun.js';
import { makeNativeLayerStages, nativeMapLayers } from './layers.js';
import { setNativeForestMainPass } from './forest/forest-source.js';
import { NATIVE_OWNERSHIP_CPU,sameFrameUniform } from './ownership-cpu.js';
import {makeProjectionPlan} from './projection-prune.js';
import {houseColourBatchSupported,leaseHouseColourList,makeHouseColourBatches} from '../three-house-colour-batch.js';
import {makeRigidDetailBatches,rigidDetailBatchSupported,rigidTrafficBatchSupported} from '../three-rigid-detail-batch.js';
import {makeResidualPlaceColourBatches,residualPlaceColourSupported} from '../three-place-color-batch.js';
import {fadeMat,plainPlaceFadeSource} from '../fade.js';
import {makeRailColourBatches,railColourBatchSupported} from '../three-rail-colour-batch.js';
import { modelSections } from './model-sections.js';
export { registerNativeMapLayer } from './layers.js';

const installed=new WeakMap(),lastColourOwnership=new WeakMap();
// Read-only hint for the idle compiler. It may defer Three compilation, but
// never changes ownership, invalidation, or the synchronous fallback.
export function lastNativeMainOwns(renderer,scene,camera,object){
  const job=lastColourOwnership.get(renderer);
  if(!job||job.scene!==scene||job.camera!==camera)return false;
  if(job.owned?.members.has(object))return true;
  for(const layer of job.layerFrame.ready)if(layer.name!=='forest'&&layer.members.has(object))return true;
  return false;
}
const matches=(a,b)=>a&&b&&a.color===b.color&&a.depth===b.depth&&a.samples===b.samples;
const noLayeredTarget=c=>!c.camera.isArrayCamera&&!c.occlusionQueryCount&&!c.mrt&&!c.renderTarget.multiview&&c.textures?.length===1;
const SCENE_FORMAT='rgba16float';
const WORKER_PACK=new URLSearchParams(globalThis.location?.search||'').get('nativemapworker')!=='off';

const stableRow=r=>r.mesh.geometry===r.geo&&r.mesh.material===r.mat&&r.mesh.count===r.count&&r.mesh.instanceMatrix===r.matrix&&
  r.matrix.version===r.matrixVersion&&r.mesh.instanceColor===r.colour&&r.colour?.version===r.colourVersion&&
  r.mesh.position.equals(r.position)&&r.mesh.quaternion.equals(r.rotation)&&r.mesh.scale.equals(r.scale)&&r.mesh.userData.fade===1;
function ownership(rows,source,scene,camera,light,pool) {
  const sphere=pool?.sphere??new Sphere(), members=pool?.members??new Set();members.clear();let instances=0;
  const {nearEye=camera.position,nearFar=-1}=light;
  for(let i=0;i<rows.length;i++){
    const row=rows[i],{mesh,count,side,near,level}=row;
    let flag=0;
    if(source.rows.has(mesh)&&mesh.parent===scene&&mesh.visible&&(mesh.layers.mask&1)&&stableRow(row)&&
        (!near||nearFar<=0||mesh.boundingSphere&&
          sphere.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld).distanceToPoint(nearEye)>nearFar)){
      flag=side===1?(level==='fine'?5:level==='plain'?4:2):side===-1?3:1;members.add(mesh);instances+=count;
    }
    rows.flags[i]=flag;
  }
  return {members,instances};
}

export function submitNativePrelude(device,house,layers,inputs,lazy=false){
  const makeEncoder=()=>device.createCommandEncoder({label:'native-map/prelude'});
  let encoder=lazy?null:makeEncoder();
  // Current prelude producers only encode compute passes. Keep the normal
  // command encoder path when the experiment is disabled.
  const target=lazy?{beginComputePass(desc){encoder??=makeEncoder();return encoder.beginComputePass(desc);}}:encoder;
  house?.encode(target);
  for(const layer of layers)layer.encode?.(target,inputs);
  if(!encoder)return;
  device.queue.submit([encoder.finish()]);
  for(const layer of layers)layer.commitCull?.(inputs);
}

export function makeBridge(renderer,{makeGPU=d=>new NativeHouseGPU(d),pack=packHouseBatches,packer='sync',now=()=>performance.now()}={}) {
  const backend=renderer.backend, device=backend.device, {queue}=device;
  const report={path:'reference',packer,generation:0,sources:0,instances:0,batches:0,atlasReused:false,error:null,
    shadowReceiver:false,shadowCasterTiles:0,shadowLayerCasters:0,shadowPlaceBatches:0,shadowPlaceSources:0,shadowForestPrefixes:0,shadowHouseRejected:{},reusedStaticCulls:0,sunError:null,registeredSources:0,registeredInstances:0,threeHouseRenderObjects:0,rejected:{},layers:{}};
  const frame=new Float32Array(FRAME_BYTES/4), vp=new Matrix4();
  const housePool=NATIVE_OWNERSHIP_CPU?{sphere:new Sphere(),members:new Set()}:null;
  const lastFrame=new Float32Array(frame.length);
  let frameWritten=false;
  const project=renderer._projectObject, begin=backend.beginRender, disposeRenderer=renderer.dispose, drawObject=renderer._renderObjectDirect;
  let census=null;
  const countDraw=function(object,material,scene,camera,lights,group,clipping,passId){
    if(census&&camera===census.camera&&renderer.getRenderTarget()===census.target&&
        (object.userData?.layer==='houses'||object.isInstancedMesh&&material.userData?.cityViewRole==='house'))census.three++;
    return drawObject.call(this,object,material,scene,camera,lights,group,clipping,passId);
  };
  if(drawObject)renderer._renderObjectDirect=countDraw;
  let gpu, active, snapshot, building, lost=false;
  const solar=makeNativeSunBridge(renderer,{job:()=>active,deviceGPU:()=>gpu});
  const houseBatches=houseColourBatchSupported(renderer)?makeHouseColourBatches():null;
  const detailColours=rigidDetailBatchSupported(renderer)?makeRigidDetailBatches():null;
  const trafficColours=rigidTrafficBatchSupported(renderer)?makeRigidDetailBatches({kind:'traffic'}):null;
  const placeBatches=residualPlaceColourSupported(renderer)?makeResidualPlaceColourBatches(plainPlaceFadeSource,fadeMat):null;
  function layerHas(object){
    const ready=active?.layerFrame.ready;
    if(!ready)return undefined;
    for(let i=0;i<ready.length;i++)if(ready[i].members.has(object))return true;
    return false;
  }
  const trimModels=modelSections();
  const colourBatches=(houseBatches||placeBatches||detailColours||trafficColours)?((list,scene,owned)=>{
    list=trimModels(list,active.camera);
    if(houseBatches)list=houseBatches(list,scene,owned);
    if(detailColours)list=detailColours(list,scene,owned);
    if(trafficColours)list=trafficColours(list,scene,{has:layerHas});
    if(!placeBatches)return list;
    return placeBatches(list,scene,{has:o=>owned?.has(o)||layerHas(o)});
  }):null;
  const rails=railColourBatchSupported(renderer)?makeRailColourBatches():null;
  const railColourBatches=rails?((list,scene,owned)=>rails(trimModels(list,active.camera),scene,owned)):null;
  const layers=makeNativeLayerStages(device,{now});
  const needGPU=()=>gpu??=makeGPU(device);
  function fail(e){report.error=String(e?.message??e);}
  function retire(s){if(s)queue.onSubmittedWorkDone().then(s.destroy,s.destroy);}
  function readFormat(c) {
    if(!noLayeredTarget(c))return null;
    const color=backend.utils.getCurrentColorFormats(c)[0], depth=backend.utils.getCurrentDepthStencilFormat(c), samples=backend.utils.getSampleCount(c.sampleCount);
    return color===SCENE_FORMAT&&depth?{color,depth,samples}:null;
  }
  // Main colour can leave projection; the sun bridge only drops casters at
  // the real shadow draw seam so its own not-ready fallback stays lossless.
  let projectingColour=false;
  const projection=makeProjectionPlan({reuse:new URLSearchParams(globalThis.location?.search).get('nativeProjectionCache')!=='0'});
  const projectMap=function(object,camera,groupOrder,renderList,clipping){
    if(active?.ownsColour&&camera===active.camera&&renderer.getRenderTarget()===active.target){
      const ready=active.layerFrame.ready;
      if(object===active.scene&&!projectingColour&&!renderer._compilationPromises){
        projectingColour=true;
        try{return projection.run(object,active.owned?.members,ready,project,this,camera,groupOrder,renderList,clipping);}
        finally{projectingColour=false;}
      }
      if(!projectingColour||object.children?.length){
        if(active.owned?.members.has(object))return;
        for(let i=0;i<ready.length;i++)if(ready[i].members.has(object))return;
      }
    }
    return project.call(this,object,camera,groupOrder,renderList,clipping);
  };
  renderer._projectObject=projectMap;
  const beginMap=function(c){
    const result=begin.call(this,c), job=active;
    if(!job||lost||renderer._compilationPromises)return result;
    if(c.camera!==job.camera||c.renderTarget!==job.target){solar.begin(c,job);return result;}
    const format=readFormat(c);
    job.seenFormat=format;
    if(!job.ownsColour||!format||job.snapshot&&!matches(job.snapshot.format,format))return result;
    const owned=job.layerFrame.ready,formatKey=layers.formatKey(format);
    for(const layer of owned)if(layer.format!==formatKey||!layers.current(job.layerFrame,layer))return result;
    const pass=backend.get(c).currentPass;
    if(!pass?.executeBundles)return result;
    const {camera,light,target,clock}=job;
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    packFrame(frame,vp,camera.position,light.direction,light.colour,clock,clock.height??target.height);
    try {
      gpu.updateLook?.(light);
      if(!frameWritten||!sameFrameUniform(frame,lastFrame)){
        queue.writeBuffer(gpu.frame,0,frame);lastFrame.set(frame);frameWritten=true;
      }
      const snap=job.snapshot;
      if(snap?.updateSources){
        const {flags,lastFlags}=snap;
        for(let i=0;i<flags.length;i++)if(flags[i]!==lastFlags[i]){
          snap.updateSources(flags,i,lastFlags);lastFlags.set(flags);break;
        }
      }
      // Three has opened, but not submitted, its render encoder. Queue one
      // shared prelude now so its writes precede all recorded indirect draws.
      const house=job.snapshot,inputs={clock,light,cullFrame:frame,reusedCull:0};
      for(const layer of owned)layer.upload?.(inputs);
      let encode=!!house,lazy=!house;
      for(const layer of owned)if(layer.encode){encode=true;if(!layer.commitCull)lazy=false;}
      // Only cache-aware producers promise to use the compute-only lazy encoder.
      if(encode)submitNativePrelude(device,house,owned,inputs,lazy);
      job.reusedStaticCulls=inputs.reusedCull;
      const bundles=[];
      // One receiver for the frame: the houses and the layers that take the sun's shadow (the fields and the ground) read the same map.
      let receiver;
      if(house||owned.some(layer=>layer.bundlesFor)){
        try{receiver=solar.receiver(job);}catch(e){job.sunError=String(e?.message??e);}
      }
      if(house){bundles.push(house.bundleFor?.(receiver,frame,house.flags)??house.bundle);job.shadowReceiver=!!receiver;}
      for(const layer of owned)bundles.push(...(receiver&&layer.bundlesFor?.(receiver)||layer.bundles));
      pass.executeBundles(bundles);
      // executeBundles clears the bound state; the next stock draw starts fresh.
      backend.get(c).currentSets={attributes:{},bindingGroups:[],pipeline:null,index:null};
      job.drawn=true;
      if((colourBatches||railColourBatches)&&!renderer._currentRenderBundle&&!job.scene.overrideMaterial&&typeof renderer._renderObjects==='function'){
        job.releaseHouseColourList?.();
        job.releaseHouseColourList=leaseHouseColourList(renderer,c,job,colourBatches,railColourBatches);
      }
    }catch(e){fail(e);}
    return result;
  };
  backend.beginRender=beginMap;
  function stage(job) {
    const {source,seenFormat:format}=job;
    if(!source?.rows.size||job.light.houses===false||!format||building||report.error||lost||now()-source.changedAt<90||
        snapshot?.generation===source.generation&&matches(snapshot.format,format))return;
    const generation=source.generation, fixed=[...source.rows.values()].filter(({mesh,proto})=>fixedNativeHouse(mesh,proto,job.scene)),rows=fitHouseRows(fixed,device.limits);
    report.oversizedSources=fixed.length-rows.length;
    if(!rows.length)return;
    needGPU();
    const memberIds=rows.map(({mesh})=>mesh.id), atlasKey=houseAtlasKey(rows);
    const inputs=rows.map(({mesh})=>({mesh,geo:mesh.geometry,mat:mesh.material,count:mesh.count,matrix:mesh.instanceMatrix,matrixVersion:mesh.instanceMatrix.version,
      colour:mesh.instanceColor,colourVersion:mesh.instanceColor?.version,position:mesh.position.clone(),rotation:mesh.quaternion.clone(),scale:mesh.scale.clone(),
      side:mesh.userData.midSide,level:mesh.userData.fineForm,near:mesh.userData.nearSwap==='plain'}));
    const current=()=>!lost&&source.generation===generation&&houseAtlasKey(rows)===atlasKey&&inputs.every(stableRow);
    building=Promise.resolve().then(()=>pack(rows,{generation,memberIds})).then(data=>{
      if(!current())return null;
      if(packer==='worker'&&(data.kind!=='house-packed'||data.generation!==generation||data.memberIds?.length!==memberIds.length||
          !memberIds.every((id,i)=>data.memberIds[i]===id)))throw Error('原生房屋接管回执不符');
      return gpu.build(data,format,atlasKey,rows.length);
    }).then(next=>{
      if(!next)return;
      if(!current()){retire(next);return;}
      const flags=inputs.flags=new Uint32Array(rows.length);
      retire(snapshot);snapshot={...next,format,generation,inputs,flags,lastFlags:flags.slice(),members:new Set(rows.map(r=>r.mesh)),
        stockSun:rows.some(({mesh})=>mesh.userData.roofSnowCap||mesh.userData.midSide||mesh.userData.nearSwap||mesh.geometry.hasAttribute('aCityLimit'))};
    },error=>{if(!lost)fail(error);}).finally(()=>{building=null;});
  }
  function dispose(){
    lost=true;if(renderer._projectObject===projectMap)renderer._projectObject=project;
    if(backend.beginRender===beginMap)backend.beginRender=begin;
    if(renderer._renderObjectDirect===countDraw)renderer._renderObjectDirect=drawObject;
    lastColourOwnership.delete(renderer);projection.clear();solar.dispose();layers.dispose();retire(snapshot);snapshot=null;gpu?.dispose();pack.dispose?.();
  }
  renderer.dispose=function(...args){dispose();return disposeRenderer.apply(this,args);};
  device.lost?.then(()=>{lost=true;report.path='reference';report.error='WebGPU 设备已丢失';});
  return {report,dispose,render(scene,camera,target,source,light,clock,draw){
    const allowed=!lost&&!report.error&&camera.layers.mask===1&&(!scene.background||scene.background.isColor)&&
      !renderer.localClippingEnabled&&!renderer.getMRT()&&!renderer.xr?.isPresenting&&!renderer.highPrecision&&!renderer.reversedDepthBuffer;
    report.path='reference';report.sources=report.instances=report.batches=report.shadowCasterTiles=report.shadowLayerCasters=report.shadowPlaceBatches=report.shadowPlaceSources=report.shadowForestPrefixes=0;
    report.shadowReceiver=false;report.sunError=null;report.layers={};report.shadowHouseRejected={};report.shadowHouseState='no-sun-pass';report.shadowHouseOverlap=null;report.reusedStaticCulls=0;
    report.threeHouseRenderObjects=0;
    report.registeredSources=source?.rows.size??0;report.registeredInstances=snapshot?.instances??0;report.rejected=source?.rejected??{};
    lastColourOwnership.delete(renderer);
    if(!allowed)return draw();
    const layerFrame=layers.gather(scene,camera,target);
    if(!source?.rows.size&&!layerFrame.active.length){
      report.layers=layers.report(layerFrame,false);
      if(source)report.layers.houses={drawn:false,sources:0,error:null,stats:null,reason:'no-eligible-house',rejected:{...source.rejected}};
      return draw();
    }
    const owned=light.houses!==false&&snapshot&&source?ownership(snapshot.inputs,source,scene,camera,light,housePool):null;
    const house=owned?.members.size?snapshot:null;
    const job={scene,camera,target,source,light,clock,snapshot:house,owned,layerFrame,ownsColour:!!house||!!layerFrame.ready.length,seenFormat:null,drawn:false};
    active=job;
    let forest;
    for(const layer of layerFrame.ready)if(layer.name==='forest'){forest=layer;break;}
    if(forest)setNativeForestMainPass(scene,{camera,target,forest});
    const counter=census={camera,target,three:0};
    let result;
    try{
    try{result=draw();}finally{job.releaseHouseColourList?.();solar.releasePass();active=null;if(forest)setNativeForestMainPass(scene,null);}
    if(job.ownsColour&&!job.drawn){counter.three=0;result=draw();}
    }finally{census=null;}
    report.threeHouseRenderObjects=counter.three; // changed target/scope: redraw without omitting stock colour
    projection.report(report);
    if(job.drawn){
      lastColourOwnership.set(renderer,job);
      report.path='native';
      if(house){report.generation=house.generation;report.sources=owned.members.size;report.instances=owned.instances;
        report.batches=house.batches;report.atlasReused=!!house.atlasReused;}
    }
    report.shadowReceiver=!!job.shadowReceiver;report.shadowCasterTiles=job.sunPass?.owned??0;report.shadowLayerCasters=job.sunPass?.ownedLayerCasters??0;
    report.shadowPlaceBatches=job.sunPass?.placeBatches??0;report.shadowPlaceSources=job.sunPass?.placeSources??0;
    report.shadowForestPrefixes=job.sunPass?.nativePrefixes??0;
    report.shadowHouseRejected=job.sunPass?.houseRejected??{};
    report.shadowHouseState=job.sunPass?.houseState??(job.sunPass?'no-caster-list':'no-sun-pass');
    report.shadowHouseOverlap=job.sunPass?.houseOverlap??null;
    report.reusedStaticCulls=job.drawn?(job.reusedStaticCulls??0):0;
    report.sunError=job.sunError??job.sunPass?.prefixError??job.snapshot?.sun?.error??null;
    try{
      stage(job);solar.stage(job);
      if(job.seenFormat&&layerFrame.active.length)layers.stage(layerFrame,job.seenFormat,needGPU().frame);
    }catch(e){fail(e);}
    report.layers=layers.report(layerFrame,job.drawn,job.seenFormat);
    if(source){
      const live=!!house&&job.drawn;
      report.layers.houses={drawn:live,sources:report.sources,error:report.error,
        stats:live?{instances:report.instances,pages:house.batches,batches:house.batches}:null,
        reason:live?null:light.houses===false?'layer-hidden':!source.rows.size?'no-eligible-house':report.error?'prepare-or-pass-error':
          !job.seenFormat?'unsupported-pass':building?'preparing':house?'pass-fallback':'not-ready',rejected:{...source.rejected}};
    }
    return result;
  }};
}

export function renderNativeMapScene(renderer,scene,camera,target,light,clock,draw) {
  const source=nativeHouseSource(scene);
  if(!NATIVE_MAP_REQUESTED||!renderer.backend?.isWebGPUBackend||REVISION!=='186'||
      !renderer.backend.device||typeof renderer._projectObject!=='function'||typeof renderer.backend.beginRender!=='function')return draw();
  let bridge=installed.get(renderer);
  if(!bridge&&!source&&!nativeMapLayers(scene).size)return draw();
  if(!bridge){
    bridge=makeBridge(renderer,WORKER_PACK ? {pack:makeNativeHouseWorkerPacker(),packer:'worker'} : undefined);
    installed.set(renderer,bridge);
  }
  return bridge.render(scene,camera,target,source,light,clock,draw);
}

export function nativeMapReport(renderer) {
  const r=installed.get(renderer)?.report;
  return r?{...r}:{path:'reference',sources:0,instances:0,batches:0,error:null};
}
