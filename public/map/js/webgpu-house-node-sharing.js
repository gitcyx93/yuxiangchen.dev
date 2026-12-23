import { HalfFloatType, PCFShadowMap, REVISION, Scene, StaticDrawUsage } from 'three';
import { makeIdleStage } from './idle-stage.js';
import { prepareMapInputs } from './map-vertex-input.js';
import { sunMaterialEpoch } from './sun-render-keys.js';

const stageByScene=new WeakMap();
export function stageHouseNodes(scene,mesh){stageByScene.get(scene)?.(mesh);}

const MAX_TEMPLATES = 32;
const copy = (object, extra) => Object.assign(Object.create(Object.getPrototypeOf(object)), object, extra);

export function houseNodeShareEnabled(search, globals = globalThis) {
  const q = new URLSearchParams(search);
  return q.get('houseNodeShare') !== 'off' && !globals.NIIGATA_SCENE_RECIPE && typeof globals.__step !== 'function' &&
    !['dev', 'perf', 'review', 'bakeForest', 'bakeFields', 'bakeTerrain', 'deterministic', 'tier3'].some(k => q.has(k));
}

// A Three r186 NodeBuilderState contains both shareable shader code and values
// captured from its builder's object. Only fixed map house materials and
// layouts we can rebind are eligible. Rebind the two per-mesh inputs; never remove object.uuid from Three's
// actual cache keys (or share a GPU bind group across different storage rows).
export function houseNodeTemplate(state, owner, {shadow=false}={}) {
  if (!state || !owner.instanceMatrix || !Array.isArray(state.bindings) || !Array.isArray(state.nodeAttributes)) return null;
  const matrix = owner.instanceMatrix, colour = owner.instanceColor;
  const matrixSlots = [];
  for (let g = 0; g < state.bindings.length; g++) {
    const group = state.bindings[g];
    for (let i = 0; i < group.bindings.length; i++) {
      const b = group.bindings[i];
      if (!b.isStorageBuffer) continue;
      // Shared groups are not cloned by Three. Unknown storage is not known to
      // be independent of the object, even if its WGSL happens to be identical.
      if (b.attribute !== matrix || group.bindings[0].groupNode?.shared !== false || b.access !== 'readOnly') return null;
      matrixSlots.push([g, i]);
    }
  }
  if (!matrixSlots.length) return null;
  const vertexSlots = [];
  for (let i = 0; i < state.nodeAttributes.length; i++) {
    const a = state.nodeAttributes[i].node?.attribute;
    if (!a) continue; // Named attributes resolve against each render object's own geometry.
    // r186's stock Instance node creates this static wrapper for instanceColor.
    if (!colour || a.array !== colour.array || !a.isInstancedBufferAttribute || a.itemSize !== 3 || a.normalized ||
      a.meshPerAttribute !== 1 || a.usage !== StaticDrawUsage) return null;
    vertexSlots.push(i);
  }
  // The depth-only variant can legitimately omit an owner's instance color.
  if (!shadow && !!colour !== !!vertexSlots.length) return null;

  return object => {
    const attributes = state.nodeAttributes.slice();
    for (const i of vertexSlots) {
      const a = attributes[i];
      attributes[i] = copy(a, { node: copy(a.node, { attribute: object.instanceColor }) });
    }
    return copy(state, { usedTimes: 0, nodeAttributes: attributes, createBindings() {
      const groups = state.createBindings();
      for (const [g, i] of matrixSlots) {
        const b = groups[g].bindings[i];
        b.nodeUniform = copy(b.nodeUniform, { value: object.instanceMatrix });
      }
      return groups;
    } });
  };
}

function format(a) {
  return [a.constructor.name, a.array?.constructor.name, a.itemSize, a.normalized, a.gpuType,
    a.meshPerAttribute ?? a.data?.meshPerAttribute, a.data?.stride, a.offset, a.usage ?? a.data?.usage].join(':');
}

function eligibleLayout(o, g) {
  const u = o.userData, matrix = o.instanceMatrix, colour = o.instanceColor;
  const signedLod = u.midSide === 1 || u.midSide === -1;
  // The fixed fade provenance comes from setFade()'s house-only sharing path.
  // Keep private fades, scene-specific pieces and unmarked props on stock.
  const houseLod = signedLod ? g.hasAttribute('aMidSwap') : u.midSide === undefined &&
    u.fixedFadeSource?.userData.cityViewRole === 'house' && !g.hasAttribute('aMidSwap');
  return o.isInstancedMesh && houseLod && u.tier === 'always' && u.fade === 1 && u.fixedFadeSource &&
    (!u.roofSnowCap || (g.hasAttribute('aSnowLift') && g.hasAttribute('aSnowSlide') && !colour)) &&
    !u.nearScene && !u.hole && u.seasonWeight === undefined && u.nearSwap !== 'fine' &&
    matrix?.isStorageInstancedBufferAttribute && matrix.itemSize === 16 && matrix.usage === StaticDrawUsage &&
    (!colour || (colour.isInstancedBufferAttribute && !colour.isStorageInstancedBufferAttribute && colour.itemSize === 3 &&
      colour.array instanceof Float32Array && !colour.normalized && colour.meshPerAttribute === 1 && colour.usage === StaticDrawUsage)) &&
    !o.morphTexture && !Object.keys(g.morphAttributes).length;
}

const tileReuseStats=new Map([['wood','tileWoodReused'],['leaf','tileLeafReused'],['frontage','tileFrontageReused'],['village','tileVillageReused'],['pine','tilePineReused']]);
function eligibleTileFade(o,g){
  const matrix=o.instanceMatrix;
  return o.isInstancedMesh&&tileReuseStats.has(o.userData.tileObjectFade)&&Number.isFinite(o.userData.tileFadeDraw)&&
    matrix?.isStorageInstancedBufferAttribute&&matrix.itemSize===16&&matrix.usage===StaticDrawUsage&&
    !o.instanceColor&&!o.morphTexture&&!Object.keys(g.morphAttributes).length;
}

function eligibleMain(ro, camera) {
  const m=ro.material, target=ro.context?.renderTarget;
  // Single-sample HDR is the main pass on high-DPI displays. Its layout is
  // still isolated by the render context, and never used for a display pass.
  return ro.camera===camera&&(target?.samples===4||target?.samples===0)&&target.texture.type===HalfFloatType&&
    m===ro.object.material&&!m.transparent&&!m.isShadowPassMaterial&&!m.clippingPlanes?.length;
}

function eligibleSun(ro, renderer, sun) {
  const m=ro.material, source=renderer._currentSourceMaterial;
  return sun&&ro.camera===sun.camera&&ro.context?.renderTarget===sun.map&&ro.scene.overrideMaterial===m&&
    renderer.shadowMap.type===PCFShadowMap&&!renderer.shadowMap.transmitted&&!renderer.reversedDepthBuffer&&
    !renderer.getMRT?.()&&m.isShadowPassMaterial&&
    source&&source===ro.object.material&&!source.transparent&&!source.clippingPlanes?.length&&
    !m.transparent&&!m.alphaTest&&!m.alphaMap&&!m.displacementMap&&!m.clippingPlanes?.length;
}

const plainShadowSource=source=>source?.isMaterial&&!source.transparent&&!source.alphaTest&&!source.alphaMap&&!source.displacementMap&&
  !source.clippingPlanes?.length&&!source.map&&!source.colorNode&&!source.castShadowNode&&!source.maskNode&&!source.maskShadowNode&&
  !source.positionNode&&!source.castShadowPositionNode&&!source.depthNode;
const sunSeedKey=(o,source)=>`${o.receiveShadow}/${source.side}/${source.shadowSide}`;
const layoutKey=(o,g)=>[o.receiveShadow,o.matrixWorld.determinantAffine()<0,o.userData.midSide??'',!!o.userData.roofSnowCap,
  o.userData.nearSwap??'',format(o.instanceMatrix),o.instanceColor&&format(o.instanceColor),g.index&&format(g.index),
  ...Object.keys(g.attributes).sort().map(name=>`${name}:${format(g.attributes[name])}`)].join('|');
const keyPrefix=(ro,source,version=ro.material.version)=>{
  const m=ro.material;
  return [source?'sun':'main',m.id,version,ro.context.id,source?'depth':ro.context.renderTarget.samples,ro.initialNodesCacheKey,ro.clippingContextCacheKey,
    source?.id,source?.version,source?m.side:'',
    ...(source?[m.positionNode,m.colorNode,m.depthNode].flatMap(n=>[n?.id,n?.version]):[])].join('|');
};

export function houseMainTemplateKey(ro){
  return eligibleMain(ro,ro.camera)&&(eligibleLayout(ro.object,ro.geometry)||eligibleTileFade(ro.object,ro.geometry))?
    keyPrefix(ro,null)+'|'+layoutKey(ro.object,ro.geometry):null;
}

export function installHouseNodeSharing({ renderer, scene, camera, sun, enabled, warmSun=false, idle=globalThis.requestIdleCallback?.bind(globalThis) }) {
  const nodes = renderer._nodes;
  if (!enabled || REVISION !== '186' || !renderer.backend?.isWebGPUBackend || !nodes?.nodeBuilderCache || !nodes.getForRenderCacheKey) return null;
  const templates=new Map(),tileTemplates=new Map([...tileReuseStats.keys()].map(k=>[k,new Map()])),
    tileShadowTemplates=new Map([...tileReuseStats.keys()].map(k=>[k,new Map()])),
    shadowTemplates=new Map(),lookups=new WeakMap();
  const stock = nodes.getForRender;
  const counts = { builtTemplates: 0, reused: 0, rejectedLayouts: 0 };
  const seeds=new Map(), warm={published:0,seeded:0,noSeed:0,rejectedLayout:0,alreadyCached:0,queued:0,built:0,errors:0,hits:0};
  const warmed=new WeakSet();
  if(warmSun&&idle&&sun) {
    const enqueue=makeIdleStage({idle,cache:shadowTemplates,inputPending:()=>globalThis.navigator?.scheduling?.isInputPending?.()===true,
      onEvent:event=>{warm[event]=(warm[event]??0)+1;},
      onError:error=>{warm.errors++;warm.lastError=String(error?.message??error);}});
    const emptyScene=new Scene();
    stageByScene.set(scene,o=>{
      const source=o.material,g=o.geometry;
      warm.published++;
      if(!eligibleLayout(o,g)||!plainShadowSource(source)){warm.rejectedLayout++;return;}
      const seed=seeds.get(sunSeedKey(o,source));
      if(!seed){warm.noSeed++;return;}
      // Finalize exactly the same input aliases the first live draw would use.
      // The renderer reuses this preparation; do not reject based on raw slot count.
      prepareMapInputs(g,1+!!o.instanceColor,renderer.backend.device?.limits?.maxVertexBuffers);
      const matrix=o.instanceMatrix, colour=o.instanceColor;
      const sourceVersion=source.version, layout=layoutKey(o,g), key=keyPrefix(seed.ref,source,`e${seed.ref.material.version}`)+'|'+layout;
      if(shadowTemplates.has(key)){warm.alreadyCached++;return;}
      const current=()=>shadowTemplates.size<MAX_TEMPLATES&&o.parent===scene&&o.material===source&&o.geometry===g&&
        o.instanceMatrix===matrix&&o.instanceColor===colour&&plainShadowSource(source)&&
        source.version===sourceVersion&&sunMaterialEpoch(seed.material)===seed.ref.material.version&&sun.map===seed.target&&
        seeds.get(sunSeedKey(o,source))===seed&&eligibleLayout(o,g)&&layoutKey(o,g)===layout;
      if(enqueue(key,{current,async build(){
        // Isolated builder: no RenderObject, nodeBuilderCache, bind groups or renderer scene hooks.
        const builder=renderer.backend.createNodeBuilder(o,renderer);
        builder.material=seed.snapshot;builder.context.material=seed.snapshot;
        builder.scene=emptyScene;builder.camera=seed.camera;
        await builder.buildAsync();
        const factory=houseNodeTemplate(nodes._createNodeBuilderState(builder),o,{shadow:true});
        if(factory){warm.built++;warmed.add(factory);}
        return factory;
      }}))warm.queued++;
    });
  }

  nodes.getForRender = function(ro, async = false) {
    // Three still owns cache keys and reference counts. Avoid an async miss's
    // race with a real draw; only the synchronous builder can publish templates.
    if (async || ro.scene !== scene) return stock.apply(this, arguments);
    const shadow=eligibleSun(ro,renderer,sun);
    const shadowSource=shadow?renderer._currentSourceMaterial:null;
    let version=ro.material.version;
    if(shadow) {
      const m=ro.material, base=sun.shadowNode?.getShadowMaterial?.();
      if(m===base) version=`e${sunMaterialEpoch(m)}`;
      if(warmSun&&idle) {
        const clipping=ro.clippingContext;
        if(m===base&&!m.positionNode&&!m.depthNode&&!clipping?.unionClippingCount&&!clipping?.intersectionPlanes?.length&&plainShadowSource(shadowSource)){
          const epoch=sunMaterialEpoch(m);
          const kind=sunSeedKey(ro.object,shadowSource), previous=seeds.get(kind), p=previous?.ref;
          if(!p||previous.material!==m||p.material.version!==epoch||p.material.side!==m.side||p.material.colorNode!==m.colorNode||
              p.context.id!==ro.context.id||p.initialNodesCacheKey!==ro.initialNodesCacheKey||p.clippingContextCacheKey!==ro.clippingContextCacheKey){
            const snapshot=m.clone();snapshot.isShadowPassMaterial=true;
            const ref={material:{id:m.id,version:epoch,side:m.side,colorNode:m.colorNode},context:{id:ro.context.id},
              initialNodesCacheKey:ro.initialNodesCacheKey,clippingContextCacheKey:ro.clippingContextCacheKey};
            warm.seeded++;
            seeds.set(kind,{ref,material:m,target:sun.map,camera:ro.camera.clone(),snapshot});
          }
        }
      }
    }
    const tileFade=eligibleTileFade(ro.object,ro.geometry)&&ro.object.userData.tileObjectFade;
    if((!shadow&&!eligibleMain(ro,camera))||(!tileFade&&!eligibleLayout(ro.object,ro.geometry)))return stock.apply(this,arguments);
    const realKey = this.getForRenderCacheKey(ro);
    if (this.get(ro).nodeBuilderState || this.nodeBuilderCache.has(realKey)) return stock.apply(this, arguments);
    const { object: o, material: m, geometry: g } = ro;
    const cache=shadow?(tileShadowTemplates.get(tileFade)??shadowTemplates):(tileTemplates.get(tileFade)??templates);
    let key = shadow ? null : lookups.get(ro);
    if (!key) {
      const prefix=keyPrefix(ro,shadowSource,version);
      key=prefix+'|'+layoutKey(o,g);
      if (!shadow) lookups.set(ro, key);
    }
    const template = cache.get(key);
    if (template) {
      this.nodeBuilderCache.set(realKey, template(o));
      counts.reused++;
      if(tileFade){
        const stat=tileReuseStats.get(tileFade);
        counts[stat]=(counts[stat]??0)+1;
        if(shadow)counts[stat+'Shadow']=(counts[stat+'Shadow']??0)+1;
      }
      if(warmed.has(template))warm.hits++;
      return stock.apply(this, arguments);
    }
    const state = stock.apply(this, arguments);
    if (template === undefined && cache.size < MAX_TEMPLATES) {
      const factory = houseNodeTemplate(state, o,{shadow});
      cache.set(key, factory);
      if (factory) counts.builtTemplates++;
      else counts.rejectedLayouts++;
    }
    return state;
  };
  return { stats: () => ({ ...counts }), warmStats: () => ({...warm}) };
}
