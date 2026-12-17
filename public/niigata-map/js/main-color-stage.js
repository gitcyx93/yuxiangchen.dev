import {makeIdleStage} from './idle-stage.js';
import {mainStageWitness} from './main-stage-witness.js';
import {Frustum,Material,Matrix4,Object3D,REVISION,Sphere,Vector3} from 'three';
import {prepareMapInputs} from './map-vertex-input.js';
import {prepareMapMaterialKey} from './map-material-nodes.js';
import {houseMainTemplateKey,houseNodeTemplate} from './webgpu-house-node-sharing.js';
import {lastNativeMainOwns} from './native-map/index.js';

const MAIN_IDLE_MIN_MS=2, MAIN_IDLE_WAIT_MS=90;

// Bound the near/fresh tradeoff inside each frustum tier. No far object can
// overtake an in-view candidate just because it arrived more recently.
export function mainStagePriority(inView,distance,age){
  return (inView?0:4096)+Math.min(3000,Math.max(0,distance))-40*Math.max(0,1-age/1500);
}

// Private staging storage: stock RenderObjects and NodeManager caches are not
// touched here. The caller builds with an isolated builder; it must only call
// take() after confirming Three has no live state for the actual render object.
export function makeMainColorStage({renderer,idle,inputPending,onError,limit=8,onEvent,onDrain,minBudget,timeout,keyOf=ro=>ro.object}){
  const ready=new Map();
  const cache={has:object=>ready.has(object),set(object,result){
    if(ready.size>=limit)ready.delete(ready.keys().next().value);
    ready.set(object,result);
  }};
  const enqueue=makeIdleStage({idle,cache,limit,inputPending,onError,onEvent,onDrain,minBudget,timeout});
  return {
    hasCapacity:enqueue.hasCapacity,canSelect:enqueue.canSelect,useIdle:enqueue.useIdle,
    publish(candidate,{current,build,adapt,accept}){
      const witness=mainStageWitness(candidate,renderer),key=keyOf(candidate);
      return enqueue(key,{current:()=>current()&&witness(candidate),async build(){
        const state=await build();return state&&{state,witness,candidate,adapt:adapt?.(state),accept};
      }});
    },
    take(actual){
      const key=keyOf(actual),result=ready.get(key);
      if(!result)return null;
      ready.delete(key);
      if(result.accept&&!result.accept()){onEvent?.('rejected_passSeed');return null;}
      if(result.witness(actual))return result.state;
      if(result.adapt&&result.witness(result.candidate)&&actual.context===result.candidate.context&&
          actual.lightsNode===result.candidate.lightsNode)return result.adapt(actual.object);
      onEvent?.(`rejected_${result.witness.reason(actual)}`);return null;
    },
  };
}

export function installMainColorStage({renderer,scene,camera,enabled,idle=globalThis.requestIdleCallback?.bind(globalThis)}){
  const nodes=renderer._nodes;
  if(!enabled||!idle||REVISION!=='186'||!renderer.backend?.isWebGPUBackend||!nodes?._createNodeBuilderState)return null;
  const stats={seen:0,queued:0,built:0,hits:0,errors:0};
  const inputs=()=>globalThis.navigator?.scheduling?.isInputPending?.()===true;
  // Outside the existing template whitelist the state can capture an object.
  // Include its actual permutation; identical WGSL alone does not prove safe reuse.
  const keyOf=ro=>houseMainTemplateKey(ro)??
    `${ro.object.id}/${ro.material.id}/${ro.material.version}/${ro.geometry.id}/${ro.context.id}/${ro.initialCacheKey}`;
  const stage=makeMainColorStage({renderer,idle,inputPending:inputs,limit:32,onDrain:schedule,keyOf,
    minBudget:MAIN_IDLE_MIN_MS,timeout:MAIN_IDLE_WAIT_MS,
    onEvent:e=>{stats[e]=(stats[e]??0)+1;},
    onError:e=>{stats.errors++;stats.lastError=String(e?.message??e);}});
  const pending=new Map(),watched=new WeakSet(),seen=new WeakMap(),multiSelected=new WeakMap(),sample=[],scores=[];
  const frustum=new Frustum(),vp=new Matrix4(),sphere=new Sphere(),world=new Vector3();
  let seed,scheduled=false;
  const eligibleObject=o=>o.isMesh&&o.geometry&&!o.isSkinnedMesh&&!o.isBatchedMesh&&!o.morphTargetInfluences&&
    o.onBeforeRender===Object3D.prototype.onBeforeRender;
  const eligibleMaterial=m=>m?.isMaterial&&!m.transparent&&!m.clippingPlanes?.length&&m.onBeforeRender===Material.prototype.onBeforeRender;
  const rendered=(o,m)=>seen.get(o)?.get(m)===o.geometry;
  const uses=(o,m)=>Array.isArray(o.material)?o.material.includes(m):o.material===m;
  const admits=(o,m)=>eligibleMaterial(m)&&!rendered(o,m);
  function live(o){
    if(!o.layers.test(camera.layers)||o.isInstancedMesh&&o.count===0)return false;
    while(o&&o!==scene){if(!o.visible)return false;o=o.parent;}
    return o===scene;
  }
  const inScene=o=>{while(o&&o!==scene)o=o.parent;return o===scene;};
  function schedule(){
    if(scheduled||!seed||!pending.size||!stage.canSelect())return;
    scheduled=true;
    idle(deadline=>{
      scheduled=false;
      const remaining=deadline.timeRemaining();
      stats.selectionCallbacks=(stats.selectionCallbacks??0)+1;
      stats.selectionBudgetMs=(stats.selectionBudgetMs??0)+remaining;
      if(!inputs()&&(deadline.didTimeout||remaining>=MAIN_IDLE_MIN_MS)){
        sample.length=scores.length=0;
        frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem,camera.reversedDepth);
        const now=performance.now();
        let nativeDeferred=0;
        for(const [o,arrival] of pending){
          if(!live(o))continue;
          if(lastNativeMainOwns(renderer,scene,camera,o)){nativeDeferred++;continue;}
          const bounds=o.isInstancedMesh?o.boundingSphere:o.geometry?.boundingSphere;
          if(bounds)sphere.copy(bounds).applyMatrix4(o.matrixWorld);
          else sphere.set(world.setFromMatrixPosition(o.matrixWorld),0);
          const d=camera.position.distanceTo(sphere.center)-sphere.radius;
          const score=mainStagePriority(!o.frustumCulled||frustum.intersectsSphere(sphere),d,now-arrival);
          let i=sample.length;
          if(i===6){i--;if(score>=scores[i])continue;}
          while(i&&score<scores[i-1]){scores[i]=scores[i-1];sample[i]=sample[i-1];i--;}
          scores[i]=score;sample[i]=o;
        }
        stats.lastNativeDeferred=nativeDeferred;
        stats.maxNativeDeferred=Math.max(stats.maxNativeDeferred??0,nativeDeferred);
        for(let i=0;i<sample.length&&i<6&&stage.hasCapacity();i++){
          const o=sample[i],arrival=pending.get(o);pending.delete(o);
          if(!inScene(o)||!eligibleObject(o))continue;
          const materials=o.material;
          if(!Array.isArray(materials)){
            if(admits(o,materials)&&enqueue(o,materials))break;
            continue;
          }
          // Keep the rest of a multi-material mesh for the next selection.
          // Ready/shared permutations are skipped by the bounded compiler queue.
          if(materials.some(m=>admits(o,m)&&enqueue(o,m,true))){pending.set(o,arrival);break;}
        }
        sample.length=scores.length=0;stage.useIdle(deadline);
      }
      schedule();
    },{timeout:MAIN_IDLE_WAIT_MS});
  }
  function added({child}){
    const arrival=performance.now();
    child.traverse(o=>{
      if(!watched.has(o)){watched.add(o);o.addEventListener('childadded',added);o.addEventListener('childremoved',removed);}
      if(!eligibleObject(o))return;
      const m=o.material;
      if(Array.isArray(m)?!m.some(a=>admits(o,a)):!admits(o,m))return;
      stats.seen++;pending.set(o,arrival);
    });
    schedule();
  }
  function removed({child}){child.traverse(o=>pending.delete(o));}
  function enqueue(o,m,multi=false){
    const s=seed,g=o.geometry,lights=s.lights;
    prepareMapInputs(g,+!!o.instanceMatrix+!!o.instanceColor,renderer.backend.device?.limits?.maxVertexBuffers);
    prepareMapMaterialKey(renderer,o,m);
    const ro=Object.assign(Object.create(s.proto),{object:o,geometry:g,material:m,context:s.context,scene,camera,
      lightsNode:s.lightsNode,_nodes:nodes,renderer,clippingContext:s.clippingContext,clippingContextCacheKey:''});
    // Read the actual pass hash, rather than updating the live NodeManager
    // callHashCache from an idle callback with no render target bound.
    const dynamic=s.dynamic.get(o.receiveShadow);
    if(dynamic===undefined)return;
    ro.initialNodesCacheKey=dynamic;ro.initialCacheKey=ro.getMaterialCacheKey()+dynamic;
    const stockKey=nodes.getForRenderCacheKey(ro);
    if(nodes.nodeBuilderCache.has(stockKey)){stats.stockAlreadyReady=(stats.stockAlreadyReady??0)+1;return;}
    const shared=houseMainTemplateKey(ro);
    let selected,signature;
    if(multi){
      selected=multiSelected.get(o);
      if(!selected)multiSelected.set(o,selected=new WeakMap());
      signature=keyOf(ro);
      if(selected.get(m)===signature)return false;
    }
    const queued=stage.publish(ro,{current:()=>!nodes.nodeBuilderCache.has(stockKey)&&!rendered(o,m)&&uses(o,m)&&inScene(o)&&seed===s&&eligibleObject(o)&&eligibleMaterial(m),
      accept:()=>seed===s,adapt:shared?state=>houseNodeTemplate(state,o):null,async build(){
      // Render target/viewport selection is local to the compiler. It never
      // changes renderer._currentRenderContext or invokes scene render hooks.
      const facade=Object.create(renderer);
      Object.defineProperties(facade,{_currentRenderContext:{value:s.context},getRenderTarget:{value:()=>s.boundTarget},
        getOutputRenderTarget:{value:()=>s.outputTarget},getMRT:{value:()=>null},toneMapping:{value:s.toneMapping},
        outputColorSpace:{value:s.outputColorSpace}});
      // Run Three's real builder factory on a private receiver, not compileAsync
      // on the shared renderer (which can publish a state during a live draw).
      const compiler=Object.create(nodes);
      Object.defineProperty(compiler,'renderer',{value:facade});
      const builder=nodes._createNodeBuilder.call(compiler,ro,m);
      // Three restores a scene's light list when its render ends (Lighting.finishRender),
      // so between frames the live LightsNode is empty and a build here would be unlit.
      // Build against the main pass's own lights on a private receiver.
      builder.lightsNode=Object.create(s.lightsNode,{_lights:{value:lights}});
      await builder.buildAsync();
      stats.built++;
      return nodes._createNodeBuilderState(builder);
    }});
    if(queued){stats.queued++;if(multi)selected.set(m,signature);}
    return queued;
  }
  scene.addEventListener('childadded',added);scene.addEventListener('childremoved',removed);
  for(const child of scene.children)added({child});
  const stock=nodes.getForRender;
  nodes.getForRender=function(ro,async=false){
    const c=ro.context;
    if(!async&&ro.scene===scene&&ro.camera===camera&&uses(ro.object,ro.material)&&c?.renderTarget&&
        !scene.overrideMaterial&&!renderer.getMRT()&&!c.renderTarget.multiview&&!ro.clippingContextCacheKey&&
        !renderer.debug.onNodeBuilderCreated){
      const boundTarget=renderer.getRenderTarget(),outputTarget=renderer.getOutputRenderTarget();
      if(!seed||seed.context!==c||seed.lightsNode!==ro.lightsNode||seed.target!==c.renderTarget||
          seed.boundTarget!==boundTarget||seed.outputTarget!==outputTarget||seed.toneMapping!==renderer.toneMapping||seed.outputColorSpace!==renderer.outputColorSpace){
        const proto=Object.getPrototypeOf(ro),other={receiveShadow:!ro.object.receiveShadow};
        const alternate=proto.getDynamicCacheKey.call({object:other,renderer,camera,scene,
          material:ro.material,lightsNode:ro.lightsNode,_nodes:nodes});
        seed={context:c,lightsNode:ro.lightsNode,target:c.renderTarget,boundTarget,outputTarget,
          toneMapping:renderer.toneMapping,outputColorSpace:renderer.outputColorSpace,clippingContext:ro.clippingContext,
          lights:ro.lightsNode.getLights().slice(),proto,dynamic:new Map([[other.receiveShadow,alternate]])};schedule();
      }
      // The pass hash covers the light set: a new hash means the lights may have changed.
      if(seed.dynamic.get(ro.object.receiveShadow)!==ro.initialNodesCacheKey){
        seed.dynamic.set(ro.object.receiveShadow,ro.initialNodesCacheKey);seed.lights=ro.lightsNode.getLights().slice();
      }
      const key=this.getForRenderCacheKey(ro);
      if(!this.get(ro).nodeBuilderState&&!this.nodeBuilderCache.has(key)){
        const warm=stage.take(ro);
        if(warm){this.nodeBuilderCache.set(key,warm);stats.hits++;}
      }
      const o=ro.object,m=ro.material;
      let known=seen.get(o);if(!known)seen.set(o,known=new WeakMap());
      if(known.get(m)!==ro.geometry)known.set(m,ro.geometry);
      if(!Array.isArray(o.material))pending.delete(o);
    }
    return stock.apply(this,arguments);
  };
  return ()=>({...stats,waiting:pending.size});
}
