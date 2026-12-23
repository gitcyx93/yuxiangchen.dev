// The 100–200 m lattice is immutable for placement, raycasts and shadows.
// Only the distant colour pass can fold vertices of the two regional grids.
import { LITE } from './quality.js';
import { registerTerrainShadowTile } from './native-map/terrain-shadow-batch.js';
import * as THREE from 'three';
import { fetchResource, resourceFailure } from './resource-loader.js';
import { optionalBake, unpackArray } from './baked-data.js';
import { adaptiveQuads, overviewSurface, terrainMacro } from './adaptive-terrain.js';
import { sampleElevation, TERRAIN_INSET, stitchBoundary, surfaceBorderWeights, blendSurfaceBorder, inheritSurfaceContext, linearizeBoundary, shadowIndices } from './terrain-surface.js';
export const FINE_SURFACE = { value: 0 };
export const bakingTerrain = new URLSearchParams(location.search).has('bakeTerrain');
import { shapeYahiko } from './yahiko.js';
import { ART } from './art.js';
// Ground shapers added from outside (nature-sights.js registers itself when main.js loads it): a direct import here
// would pull scene.js, and with it the renderer, into every page and test that only reads the fine surface.
export const SURFACE_SHAPERS = [];
let cache = null, residual = null, cacheKey = null;
export const surfaceCacheKey = () => cache ? cacheKey : null;
export async function loadFineSurface() {
  if (bakingTerrain) {
    const m = await fetchResource('data/terrain-residual.json');
    const bytes = await fetchResource('data/terrain-residual.png', { type: 'buffer' });
    const bitmap = await createImageBitmap(new Blob([bytes]), { colorSpaceConversion: 'none' });
    const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bitmap, 0, 0);
    const p = ctx.getImageData(0, 0, c.width, c.height).data, values = new Float32Array(c.width * c.height);
    for (let i = 0; i < values.length; i++) values[i] = ((p[i*4]*256+p[i*4+1]-32768)/32767) * m.range * p[i*4+2]/255;
    residual = { ...m, values }; bitmap.close(); return;
  }
  cache = await optionalBake(LITE ? 'data/terrain-surface-lite.json' : 'data/terrain-surface.json', async data => {
    if (data.version !== 2 || !Array.isArray(data.grids) || !data.grids.length || data.grids.length > 64) throw new Error('Invalid surface bake');
    const names = new Set(data.grids.map(g => g.name));
    if (names.size !== data.grids.length || data.grids.some(g => typeof g.name !== 'string' ||
        (g.parentName && (!names.has(g.parentName) || g.parentName === g.name)) || (g.blendParent && !g.parentName)))
      throw new Error('Invalid surface parents');
    for (const g of data.grids) {
      const seen = new Set([g.name]); let p = g;
      while (p.parentName) {
        if (seen.has(p.parentName)) throw new Error('Cyclic surface parents');
        seen.add(p.parentName); p = data.grids.find(q => q.name === p.parentName);
      }
    }
    cacheKey = data.key;
    return Promise.all(data.grids.map(async g => {
      if (![g.west,g.east,g.south,g.north,g.nx,g.ny].every(Number.isFinite) || !Number.isInteger(g.nx) || !Number.isInteger(g.ny) || g.east<=g.west || g.north<=g.south || g.nx<1 || g.ny<1 || g.nx>2500 || g.ny>2500) throw new Error('Invalid surface grid');
      const packed = await unpackArray(g.height, Uint16Array, (g.nx+1)*(g.ny+1));
      const coverage = await unpackArray(g.coverage, Uint8Array, g.nx*g.ny);
      const { height: unusedHeight, coverage: unusedCoverage, ...meta } = g;
      const heights=new Float32Array(packed.length);for(let i=0;i<packed.length;i++)heights[i]=packed[i]/4096;
      return { ...meta, h: heights, coverage };
    }));
  });
}
export function fineResidual(lon, lat, base) {
  if (!residual || base < .06) return 0;
  const r=residual,u=(lon-r.west)/r.step,v=(r.north-lat)/r.step;
  if(u<0||v<0||u>r.width-1||v>r.height-1)return 0;
  // The map already exaggerates vertical scale about ninefold. Keep the real
  // drainage/ridge directions without exaggerating each 150m fold into a spike.
  const delta = sampleElevation(r.values,r.width,r.height,u,v);
  return .2 * Math.tanh(delta * .35 / .2) * THREE.MathUtils.smoothstep(base,.06,.6);
}
// Merge neighbouring tiles only inside one height grid. Keep their original
// triangle/index data (including the separately simplified sun mesh).
function* tilePages(tiles,batch){
  if(!batch){for(const [key,indices] of tiles)yield {key,chunks:[indices],tiles:[key]};return;}
  const pages=new Map();
  for(const [key,indices] of tiles){
    const [x,y]=key.split(',').map(Number), pageKey=`${x>>1},${y>>1}`;
    let page=pages.get(pageKey);
    if(!page){page={key:`${(x>>1)*2},${(y>>1)*2}`,chunks:[],tiles:[]};pages.set(pageKey,page);}
    page.chunks.push(indices);
    page.tiles.push(key);
  }
  yield* pages.values();
}
function joinedIndices(chunks,ArrayType){
  const data=new ArrayType(chunks.reduce((sum,items)=>sum+items.length,0));
  let offset=0;for(const items of chunks){data.set(items,offset);offset+=items.length;}
  return data;
}
export function buildCachedSurface({ scene, material, project, surface, registerTile, batch=false }) {
  if (!cache) return null;
  const pending=[], ordered=[], byName=new Map(cache.map(g=>[g.name,g]));
  const visit=g=>{if(ordered.includes(g))return;if(g.parentName)visit(byName.get(g.parentName));ordered.push(g);};
  cache.forEach(visit);
  for (const g of ordered) {
    const { nx,ny,h }=g, W=nx+1, pos=new Float32Array(h.length*3), cav=new Float32Array(h.length);
    if (ART.model) { shapeYahiko(g, project); for (const shape of SURFACE_SHAPERS) shape(g, project); }
    const adaptive = g.name==='Beyond' ? null : adaptiveQuads(g);
    g.parent = g.parentName ? byName.get(g.parentName) : null;
    // Quantizing each grid independently can leave a small seam mismatch.
    // Restore the parent's exact triangles before positions/normals are made;
    // adaptive simplification deliberately leaves every seam unsimplified.
    if (g.edgeStep) linearizeBoundary(g, ['h'], g.edgeStep);
    if (g.parent) stitchBoundary(g, g.parent, ['h'], g.seamBounds || g);
    const radius=Math.max(1,Math.round(.02/((g.north-g.south)/ny)));
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const k=j*W+i,lon=g.west+(g.east-g.west)*i/nx,lat=g.south+(g.north-g.south)*j/ny;
      const [x,z]=project(lon,lat);pos.set([x,surface-TERRAIN_INSET+h[k],z],k*3);
      cav[k]=h[k]-(h[j*W+Math.max(0,i-radius)]+h[j*W+Math.min(nx,i+radius)]+h[Math.max(0,j-radius)*W+i]+h[Math.min(ny,j+radius)*W+i])/4;
    }
    g.tint=h;g.cav=cav;
    const [bx0,bz0]=project(g.west,g.south),[bx1,bz1]=project(g.east,g.north);
    g.macro=terrainMacro(g,(bx1-bx0)/nx,(bz0-bz1)/ny);
    const all=[],tiles=new Map(), STEP=48;
    const append=(i,j,size,mask)=>{
      if(!mask)return;
      const a=j*W+i,b=a+size,c=a+size*W,d=c+size,key=Math.floor(i/STEP)+','+Math.floor(j/STEP);
      if(!tiles.has(key))tiles.set(key,[]);const list=tiles.get(key);
      if(mask&1){all.push(a,b,c);list.push(a,b,c);}if(mask&2){all.push(b,d,c);list.push(b,d,c);}
    };
    if(adaptive)for(const q of adaptive.quads)append(q.i,q.j,q.size,q.mask);
    else for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)append(i,j,1,g.coverage[j*nx+i]);
    g.renderedTriangles=all.length/3;
    const full=new THREE.BufferGeometry();full.setAttribute('position',new THREE.BufferAttribute(pos,3));
    full.setAttribute('aRelief',new THREE.BufferAttribute(h,1));full.setAttribute('aRidge',new THREE.BufferAttribute(cav,1));full.setIndex(all);full.computeVertexNormals();g.normal=full.attributes.normal.array;
    if (g.blendParent && g.parent) {
      inheritSurfaceContext(g, g.parent);
      blendSurfaceBorder(g, g.parent, surfaceBorderWeights(g, project), ['normal']);
    }
    if(adaptive){adaptive.fill(g.normal,3);adaptive.fill(g.cav);adaptive.fill(g.macro,4);}
    if(g.edgeStep)linearizeBoundary(g,['normal','cav','macro'],g.edgeStep);
    if(g.parent)stitchBoundary(g,g.parent,['normal','cav','macro'],g.seamBounds||g);
    full.setAttribute('aTerrainMacro',new THREE.BufferAttribute(g.macro,4,true));
    if (!LITE && material.isNodeMaterial && (g.name==='Mainland' || g.name==='Sado')) {
      const {target,shape}=overviewSurface(g,pos);
      full.setAttribute('aOverviewPosition',new THREE.BufferAttribute(target,3));
      full.setAttribute('aOverviewShape',new THREE.BufferAttribute(shape,4,true));
    }
    pending.push({g,full,tiles});
  }
  for(const {g,full,tiles} of pending)for(const {key,chunks,tiles:members} of tilePages(tiles,batch)){
    const geo=new THREE.BufferGeometry();for(const [name,attr] of Object.entries(full.attributes))geo.setAttribute(name,attr);
    const indices=chunks.length>1?joinedIndices(chunks,full.index.array.constructor):chunks[0];
    geo.setIndex(Array.isArray(indices)?indices:new THREE.BufferAttribute(indices,1));const box=new THREE.Box3(),v=new THREE.Vector3();for(const k of indices)box.expandByPoint(v.fromBufferAttribute(full.attributes.position,k));
    geo.boundingBox=box;geo.boundingSphere=box.getBoundingSphere(new THREE.Sphere());
    const mesh=new THREE.Mesh(geo,material);mesh.name='terrain:'+g.name+':'+key;mesh.receiveShadow=mesh.castShadow=true;
    mesh.matrixAutoUpdate=false;
    // Batched geometry is in world coordinates with a fixed root.
    if(batch)mesh.matrixWorldAutoUpdate=false;
    let shadowIndex=geo.index;
    if(!LITE && g.name!=='Beyond'){
      const fullIndex=geo.index;
      const chunks=members.map(key=>{
        const [tx,ty]=key.split(',').map(Number);
        return shadowIndices(g,tx*48,ty*48,Math.min(g.nx,(tx+1)*48),Math.min(g.ny,(ty+1)*48));
      });
      const shadow=new THREE.BufferAttribute(joinedIndices(chunks,Uint32Array),1);
      shadowIndex=shadow;
      mesh.onBeforeShadow=()=>{geo.setIndex(shadow);};mesh.onAfterShadow=()=>{geo.setIndex(fullIndex);};
    }
    scene.add(mesh);
    if (shadowIndex !== geo.index) registerTerrainShadowTile(mesh, full, shadowIndex);
    registerTile?.(mesh, full, shadowIndex);
  }
  FINE_SURFACE.value=1;return cache;
}
export function surfaceBakeStatus(){return {ready:!!cache,fine:FINE_SURFACE.value,baking:bakingTerrain};}
