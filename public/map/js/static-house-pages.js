// Static instance pages per material + prototype. No compute, indirect draws, reordered instance rows,
// world-space baking or visibility proxy. Direct firstInstance selects a source's original local rows.
import { Object3D } from 'three';
import { StorageInstancedBufferAttribute } from 'three/webgpu';
import { installTileTransform, makeStaticPrototypePage } from './house-batch.js';

// 字节上限只防失控，不省显存（主人 12-23）。64 块是另一回事：来一块新瓦片就整页重抄，页越大每次重抄越久。
const PAGE_BYTES = 64 * 1024 * 1024, TOTAL_BYTES = 512 * 1024 * 1024, MAX_TILES = 64;
// Extra colour-only pages have their own small budget; do not displace the existing hot pages.
const PLAIN_BYTES = 64 * 1024 * 1024;
const matrixAttr = a => new StorageInstancedBufferAttribute(a, 16);
const full = g => !g.groups.length && g.drawRange.start === 0 && g.drawRange.count === Infinity;
const stockHooks = m => m.onBeforeRender === Object3D.prototype.onBeforeRender && m.onAfterRender === Object3D.prototype.onAfterRender &&
  m.onBeforeShadow === Object3D.prototype.onBeforeShadow && m.onAfterShadow === Object3D.prototype.onAfterShadow;
// Snapshot source identities/versions. The retired indirect lane's packing and submission are not used.
function houseSource(m) {
  if (!m.isInstancedMesh || !stockHooks(m) || !fixedHouse(m) || !m.instanceMatrix.isStorageInstancedBufferAttribute || m.material.transparent ||
      m.material.wireframe || !m.material.depthWrite || !m.boundingSphere || !full(m.geometry)) return null;
  const g=m.geometry, fields=Object.entries(g.attributes).filter(([k])=>!k.startsWith('mapPacked_')).sort(([a],[b])=>a.localeCompare(b));
  const pos=g.attributes.position, index=g.index, n=m.count;
  if (!Number.isSafeInteger(n) || n<=0 || n!==m.instanceMatrix.count || !pos?.count ||
      (index && (index.itemSize!==1 || ![Uint8Array,Uint16Array,Uint32Array].includes(index.array.constructor))) ||
      fields.some(([,a])=>a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array) || a.normalized ||
        (a.isInstancedBufferAttribute ? a.meshPerAttribute!==1 || a.count!==n : a.count!==pos.count)) ||
      (m.instanceColor && (m.instanceColor.itemSize!==3 || m.instanceColor.count!==n || !(m.instanceColor.array instanceof Float32Array)))) return null;
  const attrs=[...fields.map(([,a])=>a),m.instanceMatrix,m.instanceColor,index].filter(Boolean);
  return {mesh:m,n,geometry:g,fields,attrs,versions:attrs.map(a=>a.version),index,material:m.material,
    depth:m.customDepthMaterial,distance:m.customDistanceMaterial,receive:m.receiveShadow,matrix:m.instanceMatrix,color:m.instanceColor,
    position:m.position.clone(),localBound:m.boundingSphere.clone()};
}
function currentAttributes(s,attributes) {
  for(let i=0;i<s.fields.length;i++){
    const field=s.fields[i];
    if(attributes[field[0]]!==field[1])return false;
  }
  for(let i=0;i<s.attrs.length;i++)if(s.attrs[i].version!==s.versions[i])return false;
  return true;
}
function currentPrototype(t,s) {
  const proto=t.grid.proto;
  for(let i=0;i<s.fields.length;i++){
    const field=s.fields[i],a=field[1];
    if(!a.isInstancedBufferAttribute&&proto.attributes[field[0]]!==a)return false;
  }
  // Packed streams may be added after registration; only count source fields.
  const keys=Object.keys(t.mesh.geometry.attributes);
  let count=0;
  for(let i=0;i<keys.length;i++)if(!keys[i].startsWith('mapPacked_'))count++;
  return count===s.fields.length;
}
function currentSource(s) {
  const m=s.mesh, g=m.geometry, e=m.matrixWorld.elements, p=s.position;
  return g===s.geometry && full(g) && g.index===s.index && m.count===s.n && m.material===s.material &&
    m.customDepthMaterial===s.depth && m.customDistanceMaterial===s.distance && m.receiveShadow===s.receive &&
    !m.material.wireframe && !m.material.transparent && m.material.depthWrite && m.instanceMatrix===s.matrix && m.instanceColor===s.color &&
    stockHooks(m) && m.boundingSphere?.equals(s.localBound) && m.frustumCulled && e[12]===p.x && e[13]===p.y && e[14]===p.z &&
    e[0]===1 && e[5]===1 && e[10]===1 && e[1]===0 && e[2]===0 && e[4]===0 && e[6]===0 && e[8]===0 && e[9]===0 &&
    currentAttributes(s,g.attributes);
}
// Pure admission predicate also exercised on captured tile sequences in the offline page audit.
export function splitHousePage(grid,bytes,n,rowLimit,bufLimit){
  if(!grid)return 'newKey';
  if(grid.tiles.size>=MAX_TILES)return 'tilesLimit';
  if(grid.bytes+bytes>PAGE_BYTES)return 'bytesLimit';
  return (grid.rows+n)*64>rowLimit||grid.bytes+bytes>bufLimit?'deviceLimit':null;
}
// Caps (including icon caps and the always-tier caps with no midSwap) have their own pages and denominator.
export const plainHouse = m => m?.isInstancedMesh && !m.userData.roofSnowCap && m.userData.midSide===undefined &&
  (m.userData.nearSwap===undefined || m.userData.nearSwap==='plain');
export const staticHouseLayer = m => m?.isInstancedMesh && (m.userData.roofSnowCap===true ? 'caps' : m.userData.midSide===1 ? 'houses' : m.userData.midSide===-1 ? 'icons' : plainHouse(m) ? 'houses' : null);
const fixedHouse = m => m.userData.tier === 'always' && m.userData.fade === 1 &&
  m.userData.fixedFadeSource && m.userData.nearSwap !== 'fine' && !m.userData.hole &&
  !m.userData.rise && m.userData.seasonWeight === undefined && !m.userData.nearScene && !m.occlusionTest;

export function houseIntact(t, scene) {
  const s = t.source, m = t.mesh;
  return !!s && !t.removed && m.parent === scene && staticHouseLayer(m)===t.layer && m.userData.midSide===t.side && fixedHouse(m) && m.userData.fixedFadeSource === t.fixed &&
    m.userData.nearSwap === t.near && (t.layer!=='caps'||(!m.castShadow&&!m.receiveShadow)) && m.geometry.indirect == null && !m.morphTargetInfluences && currentSource(s) &&
    m.matrixWorld.elements[3]===0 && m.matrixWorld.elements[7]===0 && m.matrixWorld.elements[11]===0 && m.matrixWorld.elements[15]===1 &&
    t.grid.proto.index===s.index && t.grid.proto.drawRange.start===0 && t.grid.proto.drawRange.count===Infinity &&
    currentPrototype(t,s);
}
export function createHousePages(renderer, scene, report) {
  const buckets = new Map(), resident = new Set(), requested = new Set(), plainRequested = new Set();
  let undo, remainingBuilds = 0, remainingPlainBuilds = 0, tick = 0;
  const queueOf = g => g.plain ? plainRequested : requested;
  // Cumulative diagnostic (not a hot-view dispatch counter). A new immutable generation keeps the
  // logical page; only a genuine capacity/device split creates a new grid for the same exact key.
  const stats=report.trace?(report.pageLifecycle=Object.fromEntries(['houses','icons','caps'].map(k=>[k,{newKey:0,tilesLimit:0,bytesLimit:0,deviceLimit:0,joinedResident:0,built:0,renewed:0,copiedRows:0,peakSnapshotBytes:0}]))):null;
  function add(mesh, proto) {
    const t = { mesh, geo:mesh.geometry, layer:staticHouseLayer(mesh), side:mesh.userData.midSide, fixed:mesh.userData.fixedFadeSource, near:mesh.userData.nearSwap, plain:plainHouse(mesh), cache:null };
    // Unsupported members are still counted and rendered via their own original mesh.
    if (!report.enabled) return t;
    if (!mesh.userData.fixedFadeSource || mesh.userData.fade !== 1 || mesh.userData.seasonWeight !== undefined) { t.reason='private-fade'; return t; }
    const s = houseSource(mesh), g = mesh.geometry, swap = g.getAttribute('aMidSwap');
    const hasSide=t.side===1||t.side===-1;
    const validSide=hasSide ? swap?.isInstancedBufferAttribute && swap.itemSize===1 && swap.array.every(v=>v===t.side) : (t.plain || t.layer==='caps') && t.side===undefined && !swap;
    const lift=g.getAttribute('aSnowLift'),slide=g.getAttribute('aSnowSlide');
    if(t.layer==='caps' && (lift?.itemSize!==1 || slide?.itemSize!==3 || lift.isInstancedBufferAttribute || slide.isInstancedBufferAttribute || mesh.castShadow || mesh.receiveShadow)) {t.reason='snow-layout';return t;}
    if (!s || !proto || !validSide ||
        s.index !== proto.index || proto.drawRange.start || proto.drawRange.count !== Infinity ||
        s.color && (s.color.meshPerAttribute !== 1 || s.color.normalized) || !s.matrix.isStorageInstancedBufferAttribute ||
        s.fields.filter(([,a])=>!a.isInstancedBufferAttribute).length !== Object.keys(proto.attributes).length ||
        s.fields.some(([k,a])=>!a.isInstancedBufferAttribute && proto.getAttribute(k)!==a)) { t.reason='unsupported-source'; return t; }
    const fields = s.fields.filter(([,a])=>a.isInstancedBufferAttribute);
    const key = JSON.stringify([t.layer,t.side,proto.id,s.material.id,s.depth?.id,s.distance?.id,s.receive,!!s.color,t.near,fields.map(([k,a])=>[k,a.itemSize])]);
    const base = (s.index?.array.byteLength || 0) + Object.values(proto.attributes).reduce((n,a)=>n+a.array.byteLength,0);
    // Conservative logical reservation includes a copy for possible mapPacked vertex streams and four
    // tile-matrix columns per row. This is a bound on page payload, not measured VRAM.
    const bytes = 2 * s.n * (64 + 64 + (s.color ? 12 : 0) + fields.reduce((n,[,a])=>n+4*a.itemSize,0));
    if (base*2+bytes>PAGE_BYTES) { t.reason='page-limit'; return t; }
    const limits=renderer.backend.device.limits||{}, rowLimit=limits.maxStorageBufferBindingSize??Infinity, bufLimit=limits.maxBufferSize??Infinity;
    if(s.n*64>rowLimit || 2*base+bytes>bufLimit){t.reason='device-limit';return t;}
    let grid = buckets.get(key);
    const split=splitHousePage(grid,bytes,s.n,rowLimit,bufLimit);
    if(split){
      grid={proto,key,tiles:new Set(),rows:0,bytes:2*base,liveBytes:0,signature:null,mesh:null,layer:t.layer,plain:t.plain};buckets.set(key,grid);
      if(stats)stats[t.layer][split]++;
    }else if(grid.mesh && stats)stats[t.layer].joinedResident++;
    grid.lastJoin=tick;grid.rows+=s.n;grid.bytes+=bytes;grid.tiles.add(t);Object.assign(t,{source:s,grid,bytes});return t;
  }
  function disposeMesh(m) {
    m.geometry.dispose();m.dispose();renderer._attributes?.delete(m.instanceMatrix);if(m.instanceColor)renderer._attributes?.delete(m.instanceColor);
  }
  function build(grid) {
    if(grid.error)return grid.error;
    if(!(grid.plain ? remainingPlainBuilds : remainingBuilds))return 'build-budget';
    // Account for BOTH generations during replacement, not just the net growth.
    const peak=report.housePageBytes+grid.bytes;
    const used=grid.plain ? report.plainHousePageBytes : report.housePageBytes-report.plainHousePageBytes;
    if(used+grid.bytes>(grid.plain ? PLAIN_BYTES : TOTAL_BYTES))return 'resident-budget';
    if(grid.tiles.size<2)return 'no-compatible-pair';
    const tiles=[];let n=0;
    for(const t of grid.tiles)if(houseIntact(t,scene)){tiles.push(t);n+=t.source.n;}
    if(tiles.length<2)return 'no-compatible-pair';
    const limits=renderer.backend.device.limits||{};
    if(n*64>(limits.maxStorageBufferBindingSize??Infinity)||grid.bytes>(limits.maxBufferSize??Infinity)||
       tiles[0].source.fields.length+4+(tiles[0].source.color?1:0)>(limits.maxVertexAttributes??16))return 'device-limit';
    if(grid.plain)remainingPlainBuilds--;else remainingBuilds--;
    const old=grid.mesh;let next;
    try{undo??=installTileTransform(renderer.backend);next=makeStaticPrototypePage(grid.proto,tiles.map(t=>t.mesh),matrixAttr);}
    catch(e){grid.error='page-build';throw e;}
    // No GPU buffer is resized or overwritten. A new representative owns fresh geometry, storage,
    // origin columns and colours, including transitions from one common origin to multiple origins.
    for(const t of grid.tiles){t.cache=t.sunCache=null;t.firstInstance=undefined;}
    let first=0;for(const t of tiles){t.firstInstance=first;first+=t.source.n;}
    grid.mesh=next;grid.signature=grid.sunSignature=null;
    const delta=grid.bytes-grid.liveBytes;report.housePageBytes+=delta;
    if(grid.plain)report.plainHousePageBytes+=delta;
    grid.liveBytes=grid.bytes;resident.add(grid);
    if(stats){const s=stats[grid.layer];s[old?'renewed':'built']++;s.copiedRows+=n;s.peakSnapshotBytes=Math.max(s.peakSnapshotBytes,peak);}
    if(old)disposeMesh(old);return null;
  }
  function prepare(grid,run){
    if(!grid.mesh){const why=build(grid);if(why)return why;}
    return run.some(t=>t.firstInstance===undefined)?'no-page-row':null;
  }
  function pending(t){const g=t.grid;if(!g.mesh||t.firstInstance!==undefined)return null;
    if(g.error)return g.error;
    const queue=queueOf(g);if(!queue.has(g)){g.requestedAt=tick;queue.add(g);}return g.tailReason||'page-tail';}
  function begin(){
    tick++;remainingBuilds=4;remainingPlainBuilds=1;
    // Only between top-level views: r186 finishRender submitted the previous command buffer before
    // its onAfterRender. Never retire a representative while a pass may still refer to it.
    // Coalesce streaming publications. Old rows keep using the old immutable mesh; newcomers use
    // their original mesh until a fresh snapshot & its validation are ready. Bound starvation.
    for(const queue of [requested,plainRequested])for(const g of queue){
      if(!(g.plain?remainingPlainBuilds:remainingBuilds))break;
      if(tick-g.lastJoin<3 && tick-g.requestedAt<8)continue;
      queue.delete(g);g.tailReason=build(g);
    }
  }
  function release(grid){queueOf(grid).delete(grid);if(!resident.delete(grid))return;
    const m=grid.mesh;grid.mesh=null;grid.signature=grid.sunSignature=null;report.housePageBytes-=grid.liveBytes;
    if(grid.plain)report.plainHousePageBytes-=grid.liveBytes;
    grid.liveBytes=0;disposeMesh(m);}
  return {add,prepare,pending,begin,remove(t){t.removed=true;const g=t.grid;if(!g)return;
    g.tiles.delete(t);g.bytes-=t.bytes;g.rows-=t.source.n;
    if(!g.tiles.size){queueOf(g).delete(g);if(buckets.get(g.key)===g)buckets.delete(g.key);queueMicrotask(()=>release(g));}
  },dispose(){for(const g of resident)release(g);buckets.clear();requested.clear();plainRequested.clear();undo?.();}};
}
