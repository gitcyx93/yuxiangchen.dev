// r186-only. Keep Three's projection, LOD, shadow, material and unmodified list order. Prepare once
// per compatible page; emit at the original slots. Caps/icons are consumers, not objects to jump over.
import { LessDepth, LessEqualDepth, Material, Matrix4, NoBlending, NormalBlending, Object3D, PCFShadowMap, REVISION } from 'three';
import { createHousePages, houseIntact, plainHouse, staticHouseLayer } from './static-house-pages.js';

import { ShadowBaseNode } from 'three/webgpu';
import {siteTile,siteIntact} from './static-site-ground.js';
import {paritySunScope} from './static-sun-scope.js';
const instanced=t=>t.layer!=='terrain'&&t.layer!=='places';
const layerFrames=()=>({terrain:frame(),houses:frame(),caps:frame(),icons:frame(),places:frame()});
const identity = new Matrix4(), byScene = new WeakMap();
const same = (a,b) => a?.length===b.length && b.every((v,i)=>v===a[i]);
const frame = () => ({sourceItems:0,threeObjects:0,referenceDraws:0,eligibleItems:0,distinctPages:0,prototypeKeys:0,materialProtoKeys:0,schemaCastKeys:0,withOriginKeys:0,windowGroups:0,prepGroups:0,prepAttempts:0,bundleSubmits:0,coveredDraws:0,coveredInstances:0,cpuSubmissions:0,recordedBundles:0,fallback:{}});
const setsAfterExecute = () => ({attributes:{},bindingGroups:[],pipeline:null,index:null});
export function staticSubmitRequested(query) {
  if(!query.has('gpuPath')&&!query.has('nativeCuts'))return true;
  // Keep the older explicit experimental arms useful as a control/escape hatch.
  return query.getAll('gpuPath').length===1&&query.get('gpuPath')==='native'&&query.getAll('nativeCuts').length===1&&query.get('nativeCuts')==='static';
}
export function staticSurfaceRegistration(renderer,scene,camera,material,sun=null) {
  const backend=renderer?.backend,device=backend?.device;
  if(REVISION!=='186'||!renderer?.isWebGPURenderer||!backend?.isWebGPUBackend||!backend.pipelineUtils?.createBundleEncoder||!device?.pushErrorScope||!device?.popErrorScope)return null;
  const query=new URLSearchParams(globalThis.location?.search);
  const enabled=staticSubmitRequested(query);
  const trace=query.get('staticTrace')==='1';
  if (!enabled&&!trace) return null;
  return installStaticSurface(renderer,scene,camera,material,{enabled,trace,sun,plainHouses:query.get('houseReps')!=='off'}).add;
}
export function registerTerrainColour(scene,tiles,ground,colour){byScene.get(scene)?.setTerrainColour(tiles,ground,colour);}
export function registerStaticHouse(scene,mesh,proto) {byScene.get(scene)?.addHouse(mesh,proto);}

export function registerStaticSiteGround(scene,root){byScene.get(scene)?.addSites(root);}

// Default NormalBlending with transparent=false is actually NO blend in r186. Equal depth can
// still be order-dependent: offset decals, caps, legacy terrain bases and callbacks are fences.
function orderSafe({material:m,object:o},tile,terrainMaterial) {
  return m && !m.transparent && (m.blending===NoBlending||m.blending===NormalBlending) && m.depthTest && m.depthWrite && m.colorWrite &&
    (m.depthFunc===LessEqualDepth||m.depthFunc===LessDepth) && (!m.polygonOffset||tile?.layer==='places') && !m.stencilWrite && !m.alphaToCoverage && !m.alphaTest && (!m.alphaHash||tile?.layer==='places') &&
    !m.wireframe && !m.transmission && !m.transmissionNode && !m.backdropNode && !m.depthNode && !m.depthWriteNode && !m.depthTestNode &&
    !o.occlusionTest && (tile||(!o.userData.roofSnowCap&&o.userData.midSide!==-1&&m!==terrainMaterial)) &&
    o.onBeforeRender===Object3D.prototype.onBeforeRender && o.onAfterRender===Object3D.prototype.onAfterRender && m.onBeforeRender===Material.prototype.onBeforeRender;
}

export function installStaticSurface(renderer,scene,camera,material,{enabled,trace,sun=null,plainHouses=false}) {
  const backend=renderer.backend, device=backend.device, members=new WeakMap(), grids=new WeakMap(), removers=new Set();
  const report=scene.userData.nativeStaticSurface={enabled:!!(enabled&&REVISION==='186'&&backend.pipelineUtils?.createBundleEncoder&&device?.pushErrorScope&&device?.popErrorScope),trace,
    registered:0,registeredByLayer:{terrain:0,houses:0,caps:0,icons:0,places:0},housePageBytes:0,plainHousePageBytes:0,frame:0,lastFrame:null,failures:0,lastError:null};
  let dead=false,f=null,sunFrames=null,active=false;const siteGrids=new WeakMap(),sunScope=sun?paritySunScope(sun,renderer):null;
  const houses=createHousePages(renderer,scene,report);
  const failure=e=>{if(!dead){report.failures++;report.lastError=String(e?.message||e);}};
  function register(t) {
    const {mesh,geo,layer}=t;members.set(mesh,t);t.firstSun=true;report.registered++;report.registeredByLayer[layer]++;
    const remove=()=>{members.delete(mesh);t.cache=t.sunCache=null;removers.delete(remove);report.registered--;report.registeredByLayer[layer]--;
      if(instanced(t))houses.remove(t);mesh.removeEventListener('removed',remove);geo.removeEventListener('dispose',remove);};
    removers.add(remove);mesh.addEventListener('removed',remove);geo.addEventListener('dispose',remove);
  }
  function addSites(root){if(dead||root.parent!==scene)return;for(const m of root.children){if(members.has(m))continue;const t=siteTile(m,root,siteGrids);if(t)register(t);}}
  function add(mesh,full,shadowIndex=null) {
    if(dead||members.has(mesh)||mesh.parent!==scene||!mesh.geometry.index)return;
    let grid=grids.get(full);
    const tile={mesh,geo:mesh.geometry,index:mesh.geometry.index,version:mesh.geometry.index.version,grid,cache:null,layer:'terrain',shadowIndex:shadowIndex??mesh.geometry.index,shadowVersion:(shadowIndex??mesh.geometry.index).version,beforeShadow:mesh.onBeforeShadow,afterShadow:mesh.onAfterShadow,knownSwap:!!shadowIndex};
    if(!grid){grid=tile.grid={anchor:tile,attrs:Object.entries(full.attributes),signature:null};grids.set(full,grid);}register(tile);
  }
  function setTerrainColour(tiles,ground,colour) {
    if(dead||ground!==material)return;
    for(const mesh of tiles){
      const t=members.get(mesh);
      if(t?.layer!=='terrain'||t.geo!==mesh.geometry||mesh.parent!==scene)continue;
      // A rebake can change both atlases without replacing the material or its bind group.
      t.colour=colour;t.firstColour=true;t.cache=null;t.grid.signature=null;
    }
  }
  function addHouse(mesh,proto) {
    const plain=plainHouse(mesh);
    if(!dead && (!plain || (plainHouses && report.enabled)) && staticHouseLayer(mesh) && mesh.parent===scene && !members.has(mesh)) {
      const t=houses.add(mesh,proto);
      if(plain && t.reason)return; // Unsupported new members go straight through Three.
      t.firstColour=true;register(t);
    }
  }
  function intact(t,source) {
    const m=t.mesh,g=m.geometry;
    return members.has(m)&&m.parent===scene&&m.material===source&&m.receiveShadow&&!m.occlusionTest&&m.type==='Mesh'&&m.count===1&&
      !m.morphTargetInfluences&&m.matrixWorld.equals(identity)&&m.onBeforeRender===Object3D.prototype.onBeforeRender&&m.onAfterRender===Object3D.prototype.onAfterRender&&
      g===t.geo&&g.index===t.index&&t.index.version===t.version&&g.indirect==null&&g.drawRange.start===0&&g.drawRange.count===Infinity&&!g.groups.length&&
      !g.isInstancedBufferGeometry&&Object.keys(g.attributes).length===t.grid.attrs.length&&t.grid.attrs.every(([k,a])=>g.attributes[k]===a);
  }
  function mainPass(c,id) {
    return report.enabled&&id===null&&c?.camera===camera&&!camera.isArrayCamera&&!renderer.highPrecision&&!renderer.xr?.isPresenting&&
      !renderer._currentRenderBundle&&!renderer.getRenderObjectFunction()&&!renderer.getMRT()&&!c.occlusionQueryCount&&(c.textures?.length??1)===1&&!c.renderTarget?.multiview;
  }
  function sunPass(c,id){if(!sun?.isDirectionalLight||sun.shadow.camera!==c?.camera||!sun.shadow.map||c.renderTarget!==sun.shadow.map||renderer.shadowMap?.type!==PCFShadowMap||!scene.overrideMaterial?.isShadowPassMaterial||renderer.getMRT()||renderer._callDepth!==1)return false;
    const ctx={light:sun,shadow:sun.shadow},stock=ShadowBaseNode.prototype.getShadowRenderObjectFunction.call(ctx,renderer,sun.shadow);
    return report.enabled&&id===null&&scene.overrideMaterial===ShadowBaseNode.prototype.getShadowMaterial.call(ctx)&&renderer.getRenderObjectFunction()===stock&&renderer._currentRenderObjectFunction===stock&&!stock.useVelocity&&
      !c.camera.isArrayCamera&&!renderer.highPrecision&&!renderer.xr?.isPresenting&&!renderer._currentRenderBundle&&!c.occlusionQueryCount&&!c.renderTarget?.multiview;
  }
  function shadowHooks(t){const o=t.mesh;return t.layer==='terrain'&&t.knownSwap?o.onBeforeShadow===t.beforeShadow&&o.onAfterShadow===t.afterShadow&&t.shadowIndex.version===t.shadowVersion:
    o.onBeforeShadow===Object3D.prototype.onBeforeShadow&&o.onAfterShadow===Object3D.prototype.onAfterShadow;}
  function reason(t,item,shadow=false) {
    if(shadow && (!t.mesh.castShadow||!shadowHooks(t)||!item.material.allowOverride||item.material.displacementMap||item.material.alphaMap||item.material.clippingPlanes?.length))return 'shadow-state';
    if(shadow?t.firstSun:t.firstColour) return 'first-source'; // first actual main-colour selection, even long after publication
    if(t.reason)return t.reason;
    if(!orderSafe(item,t,material))return 'order-barrier';
    if(item.geometry!==t.geo||item.material!==t.mesh.material||item.group||!t.mesh.visible)return 'source-changed';
    if(t.layer==='places')return siteIntact(t,scene)&&siteIntact(t.grid.anchor,scene)?null:'site-changed';
    if(instanced(t))return houseIntact(t,scene)?houses.pending(t):'instance-lod-fade';
    const anchor=t.grid.anchor,source=shadow?material:(t.colour??material);
    return (shadow||anchor.colour===t.colour)&&intact(t,source)&&intact(anchor,source)&&anchor.mesh.castShadow===t.mesh.castShadow?null:'source-changed';
  }
  const boundary=(a,b)=>!a||a.groupOrder!==b.groupOrder||(a.renderOrder??a.object.renderOrder)!==(b.renderOrder??b.object.renderOrder)||a.clippingContext!==b.clippingContext;
  // A decal, coverage test, cap or icon is a DRAW-order fence. It does not by itself change a
  // different page's shader/bindings. Unknown callbacks, changing sources or pass state DO invalidate
  // preparation. Never buffer a draw across ANY intervening stock object, even a harmless one.
  function keepPreparation(it,why){
    const m=it.material,o=it.object;
    return (!why||why==='order-barrier'||why==='page-tail') && !m.transparent && (m.blending===NormalBlending||m.blending===NoBlending) &&
      m.depthTest && m.depthWrite && m.colorWrite && (m.depthFunc===LessEqualDepth||m.depthFunc===LessDepth) && !m.stencilWrite && !m.wireframe &&
      !m.transmission && !m.transmissionNode && !m.backdropNode && !m.depthNode && !m.depthWriteNode && !m.depthTestNode && !o.occlusionTest &&
      o.onBeforeRender===Object3D.prototype.onBeforeRender && o.onAfterRender===Object3D.prototype.onAfterRender && m.onBeforeRender===Material.prototype.onBeforeRender;
  }
  function plan(list,f,shadow,member) {
    const at=new Array(list.length),reasons=new Map(),open=new Map(),window=f?new Set():null,seen=f?[new Set(),new Set()]:null;
    const census=f?new Map():null;let prev=null;
    for(let i=0;i<list.length;i++){
      const it=list[i],t=member(it.object);if(boundary(prev,it)){open.clear();window?.clear();}prev=it;
      const why=t?reason(t,it,shadow):null;
      if(shadow&&!t&&it.object.castShadow&&(it.object.onBeforeShadow!==Object3D.prototype.onBeforeShadow||it.object.onAfterShadow!==Object3D.prototype.onAfterShadow)){open.clear();window?.clear();}
      if(!t||why){if(t)reasons.set(i,why);if(why||!orderSafe(it,null,material)){window?.clear();if(!keepPreparation(it,why))open.clear();}continue;}
      const cast=+t.mesh.castShadow;let pair=open.get(t.grid);if(!pair)open.set(t.grid,pair=[]);
      let group=pair[cast];if(!group){pair[cast]=group={grid:t.grid,rows:[]};if(f)f[t.layer].prepGroups++;}
      group.rows.push(t);at[i]=group;
      if(f){const s=f[t.layer];s.eligibleItems++;if(!window.has(group)){s.windowGroups++;window.add(group);}if(!seen[cast].has(t.grid)){s.distinctPages++;seen[cast].add(t.grid);}
        if(instanced(t)){
          let sets=census.get(t.layer);if(!sets)census.set(t.layer,sets=[new Set(),new Set(),new Set(),new Set()]);
          const p=t.grid.proto.id,m=t.mesh.material.id,k=t.grid.key+':'+cast, values=[p,p+':'+m,k,k+':'+t.source.position.toArray().join(',')];
          ['prototypeKeys','materialProtoKeys','schemaCastKeys','withOriginKeys'].forEach((name,j)=>{if(!sets[j].has(values[j])){sets[j].add(values[j]);s[name]++;}});
        }}
    }
    return {at,reasons};
  }
  // One complete bundle per original command. Only consecutive ready commands from the same prepared page
  // may share executeBundles; no sort or gather moves a command out of its original slot.
  // Terrain borrows the original tile indices. Houses bind one immutable prototype page and select
  // that tile's exact instance range with direct draw[Indexed](...,firstInstance), NOT indirect.
  function record(ro,group,c,rep,f,shadow,viewToken) {
    const cache=shadow?'sunCache':'cache',signature=shadow?'sunSignature':'signature',actualMaterial=shadow?scene.overrideMaterial:rep.material;
    const run=group.rows,{grid,layer}=run[0], house=instanced(run[0]),site=layer==='places', data=backend.get(c),pass=data.currentPass;
    if(!pass?.executeBundles||data.occlusionQuerySet||!data.currentSets||data.bundleEncoders||ro.material!==actualMaterial||ro.getIndex()!==rep.geometry.index)return 'pass';
    const pd=backend.get(ro.pipeline),groups=ro.getBindings().slice(),bind=groups.map(b=>backend.get(b).group),vertex=ro.getVertexBuffers().slice(),vb=vertex.map(v=>backend.get(v).buffer);
    if(!pd.pipeline||pd.error||bind.some(b=>!b)||vb.some(b=>!b)||(!house&&!site&&vertex.some(v=>!grid.attrs.some(([,a])=>a===v))))return 'bindings';
    const ownsMatrices=()=>!house||groups.some(g=>g.bindings?.some(b=>b.isStorageBuffer&&b.attribute===rep.instanceMatrix));
    if(!ownsMatrices())return 'matrix-binding';
    const names=site?vertex.map(v=>grid.anchor.fields.find(([,a])=>a===v)?.[0]):null;
    if(site&&names.some(k=>!k))return 'site-bindings';
    const indexOf=t=>house?rep.geometry.index:site?null:shadow?t.shadowIndex:t.index;
    const utils=backend.utils,sig=[c,viewToken,rep,actualMaterial,actualMaterial.version,pd.pipeline,rep.material.version,...utils.getCurrentColorFormats(c),utils.getCurrentDepthStencilFormat(c),c.sampleCount,bind.length,...bind,...vb];
    if(!same(grid[signature],sig))grid[signature]=sig;
    const commands=[],missing=[];
    for(const t of run){
      const idx=indexOf(t), buffer=idx?backend.get(idx).buffer:null, format=idx?.array instanceof Uint32Array?'uint32':idx?.array instanceof Uint16Array?'uint16':null;
      if(idx&&(!buffer||!format))return 'index-not-resident';
      const buffers=site?names.map(k=>backend.get(t.geo.attributes[k]).buffer):vb;
      if(buffers.some(b=>!b))return 'vertex-not-resident';
      const count=idx?.count??(site?t.geo:rep.geometry).attributes.position.count, n=house?t.source.n:1, first=house?t.firstInstance:0;
      if(!count||!Number.isSafeInteger(first)||first<0||first+n>rep.count)return 'range';
      const old=t[cache];
      if(old?.sig===grid[signature]&&same(old.buffers,buffers)&&old.buffer===buffer&&old.count===count&&old.format===format&&old.first===first&&old.n===n){
        if(old.state==='failed')return 'validation';commands.push(old.state==='ready'?old.bundle:null);
      }else{missing.push({t,buffer,buffers,format,count,n,first});commands.push(null);}
    }
    if(missing.length){
      const records=[];device.pushErrorScope('validation');
      try{for(const {t,buffer,buffers,format,count,n,first} of missing){
        const rec=t[cache]={sig:grid[signature],buffer,buffers,format,count,n,first,state:'pending'};records.push(rec);
        const enc=backend.pipelineUtils.createBundleEncoder(c,'map.static.'+(shadow?'sun.':'')+layer);enc.setPipeline(pd.pipeline);
        bind.forEach((b,i)=>enc.setBindGroup(i,b));buffers.forEach((b,i)=>enc.setVertexBuffer(i,b));
        if(buffer){enc.setIndexBuffer(buffer,format);enc.drawIndexed(count,n,0,0,first);}else enc.draw(count,n,0,first);
        rec.bundle=enc.finish();if(f)f[layer].recordedBundles++;
      }}catch(e){records.forEach(r=>{r.state='failed';});failure(e);}
      finally{const failed=e=>{failure(e);records.forEach(r=>{r.state='failed';r.bundle=null;});};
        device.popErrorScope().then(e=>{if(e)failed(e);else if(!dead)for(const r of records)if(r.state==='pending')r.state='ready';},failed);}
      return 'recording';
    }
    if(commands.includes(null))return 'recording';
    const token=grid[signature],version=rep.material.version,pipeline=pd.pipeline,repRO=ro.pipeline;
    let checked=-1,valid=false;
    group.live=(t,stamp)=>{const idx=indexOf(t),cmd=t[cache];
      if(checked!==stamp){checked=stamp;valid=grid[signature]===token && (!house||grid.mesh===rep) && ro.pipeline===repRO &&
        backend.get(repRO).pipeline===pipeline && !backend.get(repRO).error && data.currentPass===pass && actualMaterial===ro.material && (!shadow||scene.overrideMaterial===actualMaterial) &&
        rep.material.version===version && ownsMatrices() && same(ro.getBindings(),groups) && same(ro.getVertexBuffers(),vertex) &&
        groups.every((b,i)=>backend.get(b).group===bind[i]) && vertex.every((v,i)=>backend.get(v).buffer===vb[i]);}
      return valid && cmd?.sig===token && cmd.state==='ready' && (!site||names.every((k,i)=>backend.get(t.geo.attributes[k]).buffer===cmd.buffers[i])) && (!idx||backend.get(idx).buffer===cmd.buffer);
    };return null;
  }
  const before=scene.onBeforeRender,after=scene.onAfterRender,render=renderer._renderObjects;
  const begin=scene.onBeforeRender=function(r,s,cam,...rest){before.call(this,r,s,cam,...rest);
    if(r===renderer&&cam===camera&&!scene.overrideMaterial&&!renderer._compilationPromises&&renderer._callDepth===0){active=true;if(report.enabled){try{houses.begin();}catch(e){failure(e);}}if(trace){report.frame++;f=layerFrames();sunFrames=layerFrames();}}};
  const end=scene.onAfterRender=function(r,s,cam,...rest){if(r===renderer&&cam===camera&&!scene.overrideMaterial&&active&&renderer._callDepth<0){
    report.lastFrame=f?{...f.terrain,layers:f,sun:sunFrames}:null;active=false;f=null;sunFrames=null;}after.call(this,r,s,cam,...rest);};
  const oldInfo=renderer.info.update;let counting=false;
  const observed=function(o,...args){const layer=counting&&renderer._currentRenderContext===counting.context&&members.get(o)?.layer;
    if(layer&&counting.stats){counting.stats[layer].referenceDraws++;counting.stats[layer].cpuSubmissions++;}return oldInfo.call(this,o,...args);};
  if(trace)renderer.info.update=observed;
  const wrapped=renderer._renderObjects=function(list,cam,world,lights,id=null){
    const normal=()=>render.call(this,list,cam,world,lights,id);
    const shadow=!!sun&&cam===sun.shadow.camera&&!!scene.overrideMaterial?.isShadowPassMaterial&&renderer._callDepth===1;
    if(dead||!active||world!==scene||(!shadow&&(cam!==camera||scene.overrideMaterial||renderer._callDepth!==0))||renderer._compilationPromises)return normal();
    // Plain house expansion is colour-only; the sun retains its original stock casters.
    const member=shadow?o=>{const t=o.castShadow?members.get(o):null;return t?.plain?null:t;}:o=>{
      const t=members.get(o);return t?.plain&&t.grid.tiles.size<2?null:t;
    };
    if(!list.some(it=>member(it.object)))return normal();
    return dispatch.call(this,list,cam,world,lights,id,shadow,member,shadow?sunFrames:f);
  };
  function dispatch(list,cam,world,lights,id,shadow,member,f){
    const c=renderer._currentRenderContext,cache=shadow?'sunCache':'cache';
    const viewToken=shadow&&sunPass(c,id)?sunScope.enter(c):null,allowed=shadow?viewToken!==null:mainPass(c,id);
    if(shadow&&report.enabled&&!allowed)sunScope.reset(); // a reference-only arm never warms or invalidates a candidate
    if(trace&&shadow&&viewToken)report.sunViewSerial=viewToken.serial;
    if(!allowed&&!trace)return render.call(this,list,cam,world,lights,id);
    let stamp=0;
    const {at,reasons}=allowed?plan(list,f,shadow,member):{at:[],reasons:new Map()};
    // One consecutive group per flush. Keep scratch local to this dispatch:
    // preparing the colour pass can recursively dispatch a shadow pass.
    const pending=[],items=[],bundles=[];
    let pendingGroup=null;
    const original=(item,t,why)=>{
      const s=f?.[t.layer];if(s){s.threeObjects++;s.fallback[why]=(s.fallback[why]||0)+1;}
      const was=counting;counting={context:c,stats:f};
      const key=shadow?'firstSun':'firstColour',prev=renderer.info.update;
      const warm=allowed&&t[key]&&(shadow||t.layer!=='terrain'||(item.geometry===t.geo&&item.material===(t.colour??material)));
      if(warm)renderer.info.update=function(o,...args){if(o===t.mesh&&renderer._currentRenderContext===c)t[key]=false;return prev.call(this,o,...args);};
      try{render.call(this,[item],cam,world,lights,id);}finally{if(warm)renderer.info.update=prev;counting=was;}
    };
    const flush=()=>{
      if(!pending.length)return;
      const data=backend.get(c);let why=null;
      ++stamp;if(shadow&&!sunScope.matches(viewToken,c)){sunScope.reset();why='stale-sun-view';}
      else for(let i=0;i<pending.length;i++){
        const t=pending[i];
        if(reason(t,items[i],shadow)||!pendingGroup.live(t,stamp)){why='stale-binding-or-source';break;}
      }
      if(!why)try{
        // WebGPU consumes the sequence synchronously; don't allocate a new
        // array for each run or a wrapper object for every tile.
        for(const t of pending)bundles.push(t[cache].bundle);
        data.currentPass.executeBundles(bundles);
      }catch(e){failure(e);why='encode-error';}finally{data.currentSets=setsAfterExecute();}
      if(why){for(let i=0;i<pending.length;i++)original(items[i],pending[i],why);}
      else{const s=f?.[pending[0].layer];if(s){s.bundleSubmits++;s.cpuSubmissions++;s.coveredDraws+=pending.length;}
        for(const t of pending){if(s)s.coveredInstances+=t[cache].n;renderer.info.update(t.mesh,t[cache].count,t[cache].n);}}
      pending.length=items.length=bundles.length=0;
      pendingGroup=null;
    };
    for(let i=0;i<list.length;i++){
      const item=list[i],t=member(item.object);
      if(!t){flush();let j=i+1;while(j<list.length&&!member(list[j].object))j++;render.call(this,list.slice(i,j),cam,world,lights,id);i=j-1;continue;}
      const s=f?.[t.layer];if(s)s.sourceItems++;
      const group=at[i];let why=reasons.get(i)||(allowed?'singleton':'reference-pass');
      if(group?.rows.length>1){
        if(!group.prepared){
          // updateBefore can recurse into the shadow pass. Issue all earlier commands first.
          flush();group.prepared=true;
          try{why=instanced(t)?houses.prepare(t.grid,group.rows):null;}catch(e){failure(e);why='page-build';}
          const rep=why?null:instanced(t)?t.grid.mesh:shadow&&!shadowHooks(t.grid.anchor)?t.mesh:t.grid.anchor.mesh;
          // Depth must be bit-exact. The attribute-sourced world matrix of a multi-origin page
          // changes rasterisation at some Metal shadow texels. Keep the original caster shader there.
          if(shadow&&instanced(t)&&rep?.geometry.hasAttribute('aHouseTileOrigin'))why='sun-origin-precision';
          if(!why){
            if(instanced(t)){rep.castShadow=t.mesh.castShadow;rep.layers.mask=t.mesh.layers.mask;}
            const draw=backend.draw;why='not-encoded';backend.draw=function(ro,info){
              if(ro.object!==rep||ro.camera!==cam||ro.context!==c)return draw.call(this,ro,info);
              try{why=record(ro,group,c,rep,f,shadow,viewToken);}catch(e){failure(e);why='encode-error';}
            };
            try{if(s){s.threeObjects++;s.prepAttempts++;}this._currentRenderObjectFunction(rep,world,cam,rep.geometry,rep.material,null,lights,item.clippingContext,id);}
            catch(e){failure(e);why='prepare-error';}finally{backend.draw=draw;}
          }
          group.reason=why;
        }
        why=group.reason;
        if(!why){
          if(pending.length&&(pendingGroup!==group||boundary(items[items.length-1],item)))flush();
          pendingGroup=group;pending.push(t);items.push(item);continue;
        }
      }
      flush();original(item,t,why);
    }
    flush();
  };
  const origDispose=renderer.dispose,destroy=renderer.dispose=function(...args){dispose();return origDispose.apply(this,args);};
  function dispose(){dead=true;active=false;f=null;for(const remove of removers)remove();houses.dispose();if(byScene.get(scene)===api)byScene.delete(scene);
    if(renderer._renderObjects===wrapped)renderer._renderObjects=render;if(renderer.info.update===observed)renderer.info.update=oldInfo;
    if(scene.onBeforeRender===begin)scene.onBeforeRender=before;if(scene.onAfterRender===end)scene.onAfterRender=after;if(renderer.dispose===destroy)renderer.dispose=origDispose;}
  const api={add,setTerrainColour,addHouse,addSites,dispose};byScene.set(scene,api);return api;
}
