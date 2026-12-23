import { forestMaterial } from './forest-nodes.js';
import { rememberForestShadowPrefix } from './native-map/forest-shadow-bundles.js';
import { LOOK_COST } from './look-cost.js';
import { makeWoodCellCache,WOOD_ATTRIBUTES } from './forest-cell-cache.js';
// Geometry / octahedral-atlas transition. Complementary screen-door coverage
// avoids transparent sorting, double-dark crowns and per-tree popping.
import * as THREE from 'three';
import { TREE_SHAPE_GLSL, TREE_LOD, treeDetailScale, TREE_CLOSE_VS, TREE_CLOSE_FS, TREE_CHERRY_GLSL } from './nature-species.js';
import { PIXELS, TREE_THINNING, TREE_LOT, markKind } from './show-law.js';
import { CITY_VIEW_UNIFORMS } from './city-view.js';
export { TREE_LOD };
// The form a tree is drawn in (show-law.js rule 1, as the houses in fade.js). A tree too small on screen to be a mark is
// not drawn: the ground's wood colour stands for it. Between every tree and none, each tree left is drawn uTreeTypify
// times its size (scale-law.js treeTypify) and the others step out one by one, each at its own zoom level.
// Returns how much of the tree is drawn: 0 none, 1 all of it, between the two a thinning pattern of pixels.
// uCloseRange: where the close form takes over from the downloaded one (nature-species.js TREE_CLOSE; near-trees.js sets it)
export const TREE_FORM_UNIFORMS = { uCloseRange: { value: new THREE.Vector2(0, 0) }, uTreeTypify: { value: 1 }, uShowFocal: CITY_VIEW_UNIFORMS.uCityViewPixelScale, uViewForward: CITY_VIEW_UNIFORMS.uCityViewForward, uSceneClear: CITY_VIEW_UNIFORMS.uSceneClear, uSceneEdge: CITY_VIEW_UNIFORMS.uSceneEdge };
export const TREE_FORM_GLSL = `
uniform float uTreeTypify, uShowFocal; uniform vec3 uViewForward; uniform vec4 uSceneClear; uniform vec3 uSceneEdge;
float treeShown( vec3 p, vec3 eye, float size, float tone ) {
  if ( uSceneClear.z > 0. && tone < 100. && length( p.xz - uSceneClear.xy ) < uSceneClear.z && dot( p.xz, uSceneEdge.xy ) <= uSceneEdge.z ) return 0.; // (city-view.js uSceneClear; the scene's own trees carry 100 more)
  float pixels = size * uShowFocal / max( .01, dot( p - eye, uViewForward ) );
  float lot = fract( tone * ${TREE_LOT.toFixed(2)} );
  float kept = 1. - smoothstep( pow( uTreeTypify, ${(-TREE_THINNING * 1.15).toFixed(2)} ), pow( uTreeTypify, ${(-TREE_THINNING * .85).toFixed(2)} ) + 1e-4, lot );
  return smoothstep( ${PIXELS.mark[0].toFixed(1)}, ${PIXELS.mark[1].toFixed(1)}, pixels ) * kept;
}
`;
export const LOD_GLSL = `
${TREE_SHAPE_GLSL}
uniform vec3 uViewPos;
uniform float uNearEnabled;
float nearTree( vec3 p, float size ) { return uNearEnabled * ( 1. - smoothstep( ${TREE_LOD.start.toFixed(1)}, ${TREE_LOD.end.toFixed(1)}, distance( uViewPos, p ) / treeDetailScale(size) ) ); }
float lodNoise() { return fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( .06711056, .00583715 ) ) ) ); }
`;
const ATTRS = `
${TREE_SHAPE_GLSL}
attribute vec3 aPos, aNrm; attribute vec4 aInfo; attribute float aLow;
uniform float uShrink, uLowGrow; uniform vec3 uViewPos;
varying vec4 vInfo; varying vec3 vNrm, vWorld; varying float vYaw, vShown;
varying vec3 vMeshNormal, vData; varying float vClose;
${TREE_FORM_GLSL}
${TREE_CLOSE_VS}
`;
const TRANSFORM = `
float size = aInfo.x * mix( 1., uShrink * uLowGrow, aLow );
vShown = treeShown( aPos, uViewPos, size, aInfo.z ); vClose = treeClose( aPos, uViewPos, size ); size *= uTreeTypify;
float yaw = fract( aInfo.z * 13.7 ) * 6.2832, c = cos( yaw ), s = sin( yaw );
vec3 stretched = position * treeShape(aInfo.z);
vec3 world = aPos + vec3( c * stretched.x + s * stretched.z, stretched.y, -s * stretched.x + c * stretched.z ) * size;
vInfo = aInfo; vNrm = aNrm; vWorld = aPos; vYaw = yaw;
vMeshNormal = normal; vData = color;
vec4 mvPosition = viewMatrix * vec4( world, 1. );
gl_Position = projectionMatrix * mvPosition;
`;
const NEAR_VS = `
${ATTRS}
attribute vec3 color;
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
${TRANSFORM}
vec4 worldPosition = vec4( world, 1. );
vec3 shapeNormal = normalize(normal / treeShape(aInfo.z));
vec3 transformedNormal = normalMatrix * vec3( c * shapeNormal.x + s * shapeNormal.z, shapeNormal.y, -s * shapeNormal.x + c * shapeNormal.z );
#include <shadowmap_vertex>
#include <fog_vertex>
}`;
const SHADOW_FS = `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
`;
export function nearMaterial(atlas, fragment, impostorSampleGLSL, seasonGLSL) {
  if (atlas.isNodeMaterial) return forestMaterial(atlas.uniforms,'mesh',atlas.defines);
  const sampling = `varying vec3 vMeshNormal, vData;${TREE_CLOSE_FS}
void impostorSample( out vec4 ic, out vec3 n ) { ic = vec4( vData, 1. ); n = normalize( vMeshNormal ); }`;
  const fs = fragment.replace(impostorSampleGLSL, sampling)
    .replace('void main() {', SHADOW_FS + '\nvoid main() {')
    .replace('if ( lodNoise() < nearTree( vWorld, vInfo.x ) ) discard;', 'if ( lodNoise() >= nearTree( vWorld, vInfo.x ) ) discard;\n  if ( closeNoise() < vClose ) discard; // the close form stands here instead (near-trees.js)')
    .replace('float lum = dot( base,', (fragment.includes('#ifdef TREE_CHERRY') ? '' : TREE_CHERRY_GLSL) + '  float lum = dot( base,')
    // Inject before the output, not by matching its old colour expression: main
    // now multiplies by uDayLight. Preserve day tint and receive real shadows.
    .replace('gl_FragColor = vec4(', 'col *= mix(1., mix(.64, 1., getShadowMask()), uDirect);\n  gl_FragColor = vec4(');
  const material = new THREE.ShaderMaterial({
    vertexShader: NEAR_VS, fragmentShader: fs, defines: { ...atlas.defines },
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...atlas.uniforms },
    lights: true, fog: true, alphaToCoverage: true,
  });
  // Real branch/crown geometry casts shadows; leaf loss and LOD coverage also
  // apply in the sun pass (using the real view position, never the shadow camera).
  const depth = new THREE.ShaderMaterial({
    vertexShader: `${ATTRS}\nattribute vec3 color;\nvoid main() { ${TRANSFORM} }`,
    fragmentShader: `#include <packing>\n${LOD_GLSL}\n${seasonGLSL}
      varying vec4 vInfo; varying vec3 vWorld, vData; varying float vShown;${TREE_CLOSE_FS}
      float formNoise() { return fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ) + vec2( 17., 5. ), vec2( .06711056, .00583715 ) ) ) ); }
      void main() {
        if ( formNoise() >= vShown || closeNoise() < vClose ) discard;
        float alpha = 1. - vInfo.y * seasonAt( vWorld ).w * .55 * step( .5, vData.b );
        ${atlas.defines.SCRUB !== undefined ? 'alpha *= 1. - seasonAt( vWorld ).w * .75;' : ''}
        if ( lodNoise() >= nearTree( vWorld, vInfo.x ) * alpha ) discard;
        gl_FragColor = packDepthToRGBA( gl_FragCoord.z );
      }`, uniforms: material.uniforms,
  });
  material.userData.depth = depth;
  return material;
}
const woodCells=LOOK_COST.forestCells?makeWoodCellCache():null;
const batches = [], gpuNear = new Map(), gpuSources = [];
const FIELDS = ['aPos', 'aNrm', 'aInfo', 'aLow'];

// The source geometries never enter the render tree. A pass publishes a dense
// prefix in source order and leaves the common prefix (including GPU versions)
// untouched. Each pass owns its buffers: a recursive shadow render must never
// overwrite a vertex buffer referenced by the main pass.
export function forestPrefix(shape, material, depth = false) {
  const mesh = markKind(new THREE.Mesh(new THREE.InstancedBufferGeometry(), material), 'tree');
  mesh.geometry.instanceCount = 0;
  Object.assign(mesh.userData, { aloft: false, pilotWoods: true });
  mesh.castShadow = depth;
  if(depth)rememberForestShadowPrefix(mesh);
  mesh.customDepthMaterial = material.userData.depth;
  mesh.receiveShadow = true;
  mesh.frustumCulled = mesh.matrixAutoUpdate = mesh.visible = false;
  return { mesh, shape, previous: [], room: 0, useWoodCells:!!(material.isNodeMaterial&&woodCells) };
}
// r186 WebGPU issues one writeBuffer per range. Allow one extra write only
// to skip at least 16 KiB of untouched Float32 data, even after missed draws.
const MIN_PREFIX_GAP = 4096;
function addPrefixRanges(attr, lo, hi, gapStart, gapEnd) {
  if (gapEnd > gapStart) {
    attr.addUpdateRange(lo, gapStart - lo);
    attr.addUpdateRange(gapEnd, hi - gapEnd);
  } else attr.addUpdateRange(lo, hi - lo);
}
function queuePrefixRanges(attr, lo, hi, gapStart, gapEnd) {
  const ranges = attr.updateRanges;
  if (ranges.length) {
    addPrefixRanges(attr, lo, hi, gapStart, gapEnd);
    // A cached shadow can skip multiple uploads. Cover the union, never
    // cutting a hole through an older write that is still awaiting a draw.
    ranges.sort((a, b) => a.start - b.start);
    lo = ranges[0].start; hi = lo + ranges[0].count;
    gapStart = gapEnd = 0;
    for (let i = 1; i < ranges.length; i++) {
      const { start, count } = ranges[i];
      if (start - hi >= MIN_PREFIX_GAP && start - hi > gapEnd - gapStart) {
        gapStart = hi; gapEnd = start;
      }
      hi = Math.max(hi, start + count);
    }
    attr.clearUpdateRanges();
  }
  addPrefixRanges(attr, lo, hi, gapStart, gapEnd);
  attr.needsUpdate = true;
}
export function publishForestPrefix(pool, groups, indexed = false) {
  const { mesh, previous } = pool;
  let count = 0, first = Infinity, endRow = 0;
  if (indexed) {
    // Near IDs already correspond one-to-one to output rows. Compare in place:
    // even a stationary view publishes these lists on every Three pass.
    for (const group of groups) for (const i of group.ids) {
      const id = group.base + i;
      if (previous[count] !== id) {
        if (first === Infinity) first = count;
        previous[count] = id;
        endRow = count + 1;
      }
      count++;
    }
    if (previous.length !== count) previous.length = count;
  } else {
    // Far tiles can have different row counts. Compare the borrowed list
    // before saving it, since the caller reuses it for the next species.
    let change = groups.length;
    for (let i = 0; i < groups.length; i++) {
      if (first === Infinity && previous[i] !== groups[i]) {
        first = count;
        change = i;
      }
      count += groups[i].geometry.instanceCount;
    }
    endRow = count;
    // Only an aligned tail can keep its existing offsets.
    if (count === mesh.geometry.instanceCount) {
      let a = groups.length, b = previous.length;
      while (a > change && b > change && groups[a - 1] === previous[b - 1]) {
        endRow -= groups[a - 1].geometry.instanceCount;
        a--; b--;
      }
    }
    for (let i = change; i < groups.length; i++) previous[i] = groups[i];
    if (previous.length !== groups.length) previous.length = groups.length;
  }
  if (first === Infinity) {
    mesh.geometry.instanceCount = count;
    return count;
  }
  const fields=pool.useWoodCells?[...FIELDS,...WOOD_ATTRIBUTES]:FIELDS;
  const grow = count > pool.room;
  if (grow) {
    const room = Math.max(256, pool.room * 2, count);
    const old = mesh.geometry, g = new THREE.InstancedBufferGeometry();
    g.index = pool.shape.index?.clone() ?? null;
    // Own these attributes too: Three disposes all attributes of the old geometry.
    for (const [name, attr] of Object.entries(pool.shape.attributes)) g.setAttribute(name, attr.clone());
    for (const name of fields) {
      const size = groups[0].geometry.attributes[name]?.itemSize??4;
      // Three WebGPU uploads DynamicDrawUsage on every draw, even at the same version.
      g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(room * size), size));
    }
    pool.room = room; mesh.geometry = g;
    old.dispose();
    first = 0;
    endRow = count;
  }
  const g = mesh.geometry;
  if (first < endRow) {
    for (const name of fields) {
      const attr = g.attributes[name], n = attr.itemSize, dst = attr.array;
      let out = first * n, skip = first, lo = Infinity, hi = 0;
      const end = endRow * n;
      const slot=pool.useWoodCells?WOOD_ATTRIBUTES.indexOf(name):-1;
      let gapStart = 0, gapEnd = 0;
      const mark = (start, limit) => {
        if (lo === Infinity) lo = start;
        else if (start - hi >= MIN_PREFIX_GAP && start - hi > gapEnd - gapStart) {
          gapStart = hi; gapEnd = start;
        }
        hi = limit;
      };
      const put=value=>{
        if(grow || !Object.is(dst[out],value)){
          dst[out]=value;mark(out,out+1);
        }
        out++;
      };
      const writeMissing=()=>{put(0);put(0);put(0);put(1);};
      for (const group of groups) {
        const size=indexed?group.ids.length:group.geometry.instanceCount;
        if(skip>=size){skip-=size;continue;}
        const src=slot<0?group.geometry.attributes[name].array:woodCells.get(group.geometry.attributes.aPos)?.[slot];
        if (indexed) {
          const ids = group.ids;
          for (let j=skip;j<ids.length && out<end;j++){
            if(src){for(let k=0;k<n;k++)put(src[ids[j]*n+k]);}else writeMissing();
          }
        } else if(src) {
          if(grow){dst.set(src,out);out+=src.length;}
          else {
            // Keep bulk copies for far pages: scan only equal edges, then
            // copy the changed interval. Constant attributes don't write.
            const length=Math.min(src.length,end-out);
            let left=0,right=length;
            while(left<right && Object.is(dst[out+left],src[left]))left++;
            while(right>left && Object.is(dst[out+right-1],src[right-1]))right--;
            if(left<right){
              dst.set(src.subarray(left,right),out+left);
              mark(out+left,out+right);
            }
            out+=length;
          }
        } else {
          for(let j=0;j<size && out<end;j++)writeMissing();
        }
        if(out>=end)break;
        skip = 0;
      }
      // A fresh GPU buffer already takes the whole array on its first draw.
      // A different tree ID can still have identical packed data, especially normals.
      if (grow || lo===Infinity) continue;
      queuePrefixRanges(attr, lo, hi, gapStart, gapEnd);
    }
  }
  g.instanceCount = count;
  return count;
}

export function addGPUNearSource(scene, geometry, shape, material, register) {
  let species = gpuNear.get(material);
  if (!species) {
    const main = forestPrefix(shape, material), shadow = forestPrefix(shape, material, true);
    main.mesh.userData.pilotNear = shadow.mesh.userData.pilotNear = true;
    species = { main, shadow, sources: [], selected: null, groups: [], size: 0,enabledValue:undefined };
    gpuNear.set(material, species);
    register(main.mesh); register(shadow.mesh);
  }
  // The close-form hook sees original tile order and immutable attribute arrays;
  // only its list of selected indices is compacted, never a per-tile vertex buffer.
  const ids = [], near = { geometry: shape, material, userData: { source: geometry, selection: ids } };
  const entry = { geometry, near, ids, species,base: species.size, candidates: [], candidateEpoch: -1 };
  species.size += geometry.instanceCount;
  species.sources.push(entry); gpuSources.push(entry);
  entry.cardSource = NEAR_TREE_HOOKS.added?.(scene, near);
  return species;
}
const NEAR_MOVE = .28, NEAR_TURN = .012;
const nearAnchor = new THREE.Vector3(), nearProjection = new THREE.Matrix4(), nearFrustum = new THREE.Frustum();
let nearEpoch = 0;
function rebuildNearCandidates(entry, parented, atAnchor) {
  const { geometry, candidates, ids } = entry, { aPos: pos, aInfo: info } = geometry.attributes;
  candidates.length = 0;
  for (let i=0; i<geometry.instanceCount; i++) {
    const size=info.getX(i), radius=Math.max(.35,size*2), reach=TREE_LOD.end*treeDetailScale(size)+radius;
    const p=treeSphere.center.fromBufferAttribute(pos,i);p.y+=size*.5;
    const range=reach+NEAR_MOVE;
    // With unchanged projection, a plane's signed distance changes by at most
    // the translation plus normal delta * distance from the anchor. Any tree
    // the exact selector can use is inside this padded distance and frustum.
    const distance2=p.distanceToSquared(nearAnchor);
    if (!(distance2<=range*range)) continue;
    // On the anchor frame the exact and padded frusta have identical planes.
    // An exact hit is also a padded hit; only misses need the wider check.
    const reach2=reach*reach;
    if (atAnchor && distance2<=reach2 && intersectsNearTreeSphere(frustum.planes,p.x,p.y,p.z,radius)) {
      ids.push(i);
    } else if (!parented) {
      treeSphere.radius=radius+NEAR_MOVE+NEAR_TURN*range+1e-6;
      if (!nearFrustum.intersectsSphere(treeSphere)) continue;
    }
    candidates.push(i,p.x,p.y,p.z,radius,reach2);
  }
  entry.candidateEpoch=nearEpoch;
}
function planesTurned(planes,prior){
  for(let i=0;i<6;i++)if(planes[i].normal.distanceToSquared(prior[i].normal)>NEAR_TURN*NEAR_TURN)return true;
  return false;
}
export function intersectsNearTreeSphere(planes,x,y,z,radius){
  // Same arithmetic and strict boundary as Three's Frustum.intersectsSphere.
  // Candidate centres already live in a dense scalar array.
  for(let i=0;i<6;i++){
    const {normal:n,constant}=planes[i];
    if(n.x*x+n.y*y+n.z*z+constant < -radius)return false;
  }
  return true;
}
const gpuLast=new THREE.Matrix4(), selectedCards = [];
let lastWinterLots = false;
export function selectGPUNearTrees(camera) {
  camera.updateMatrixWorld();
  matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  // The near prefix depends on the winter handoff even at a stationary eye.
  const winterLots = NEAR_TREE_HOOKS.winterLots?.() ?? false;
  let changed = winterLots !== lastWinterLots;
  lastWinterLots = winterLots;
  for(const [material,species] of gpuNear){
    const value=material.uniforms.uNearEnabled.value;
    if(!Object.is(value,species.enabledValue)){species.enabledValue=value;changed=true;}
  }
  if(gpuSources.length===lastSourceCount&&matrix.equals(gpuLast)&&!changed)return false;
  lastSourceCount=gpuSources.length;gpuLast.copy(matrix);
  // Match the legacy selector's default clip convention (separate from Three's pass culling).
  frustum.setFromProjectionMatrix(matrix);
  const eye=camera.position, parented=!!camera.parent;
  const atAnchor = !nearEpoch || parented || !nearProjection.equals(camera.projectionMatrix) || eye.distanceToSquared(nearAnchor)>NEAR_MOVE*NEAR_MOVE ||
      planesTurned(frustum.planes,nearFrustum.planes);
  if (atAnchor) {
    nearEpoch++;nearAnchor.copy(eye);nearProjection.copy(camera.projectionMatrix);nearFrustum.copy(frustum);
  }
  // Keep source order, but don't rescan empty tiles for every render pass.
  // The close-form hook can compact these IDs further, even between passes.
  // Until the first selection, callers can publish directly from source IDs.
  selectedCards.length = 0;
  for (const species of gpuNear.values()) (species.selected ??= []).length = 0;
  for (const entry of gpuSources) {
    const { near, geometry, ids, candidates,species }=entry;
    ids.length=0;
    const sphere=geometry.boundingSphere;
    if (species.enabledValue>0 && eye.distanceTo(sphere.center)-sphere.radius<TREE_LOD.end*1.2 && frustum.intersectsSphere(sphere)) {
      if (entry.candidateEpoch!==nearEpoch) rebuildNearCandidates(entry,parented,atAnchor);
      // A fresh epoch already emitted exact IDs. Tiles first visited later in
      // the epoch still need the current eye and planes, not the anchor's.
      if (!atAnchor) for(let j=0;j<candidates.length;j+=6) {
        const x=candidates[j+1],y=candidates[j+2],z=candidates[j+3],dx=x-eye.x,dy=y-eye.y,dz=z-eye.z;
        if(dx*dx+dy*dy+dz*dz>candidates[j+5])continue;
        if(intersectsNearTreeSphere(frustum.planes,x,y,z,candidates[j+4]))ids.push(candidates[j]);
      }
    } else if (entry.candidateEpoch!==nearEpoch) candidates.length=0;
    near.visible=ids.length>0;
    if (near.visible) {
      species.selected.push(entry);
      // Unlike species lists, cards must retain global tile registration order.
      if (entry.cardSource) selectedCards.push(entry.cardSource);
    }
  }
  NEAR_TREE_HOOKS.updated?.(camera, batches.length ? undefined : selectedCards, frustum, winterLots);
  return true;
}
let lastSourceCount = -1;
export function publishGPUNearTrees(species, view, depth) {
  const { groups } = species;
  groups.length = 0;
  for (const source of species.selected ?? species.sources) if (source.ids.length && view.intersectsSphere(source.geometry.boundingSphere)) groups.push(source);
  return publishForestPrefix(depth ? species.shadow : species.main, groups, true);
}
// added returns an optional card source. The selection and frustum passed to
// updated are borrowed for this call only; standalone updates rebuild the view.
export const NEAR_TREE_HOOKS = { added: null, updated: null, winterLots: null };
export function addNearTrees(scene, source, geometry, material) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = geometry.index;
  for (const [name, attr] of Object.entries(geometry.attributes)) g.setAttribute(name, attr);
  for (const name of ['aPos', 'aNrm', 'aInfo', 'aLow']) {
    const attr = source.geometry.attributes[name];
    g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(attr.array.length), attr.itemSize).setUsage(THREE.DynamicDrawUsage));
  }
  g.instanceCount = source.geometry.instanceCount;
  g.boundingBox = source.geometry.boundingBox.clone(); g.boundingSphere = source.geometry.boundingSphere.clone();
  const mesh = markKind(new THREE.Mesh(g, material), 'tree');
  mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = material.userData.depth;
  mesh.userData.pilotWoods = true; mesh.userData.pilotNear = true; mesh.userData.aloft = false;
  mesh.userData.source = source.geometry;
  mesh.visible = false; scene.add(mesh); batches.push(mesh);
  NEAR_TREE_HOOKS.added?.(scene, mesh);
}
const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), last = new THREE.Matrix4().makeScale(0, 0, 0);
const treeSphere = new THREE.Sphere();
let lastEnabled = '';
export function updateNearTrees(camera) {
  camera.updateMatrixWorld();
  matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const enabled = batches.map(m => m.material.uniforms.uNearEnabled.value).join('');
  if (matrix.equals(last) && enabled === lastEnabled) return;
  lastEnabled = enabled;
  last.copy(matrix); frustum.setFromProjectionMatrix(matrix);
  for (const mesh of batches) {
    const sphere = mesh.geometry.boundingSphere;
    mesh.visible = mesh.material.uniforms.uNearEnabled.value > 0 && camera.position.distanceTo(sphere.center) - sphere.radius < TREE_LOD.end * 1.2 && frustum.intersectsSphere(sphere);
    if (!mesh.visible) continue;
    const source = mesh.userData.source, pos = source.attributes.aPos, info = source.attributes.aInfo;
    let count = 0;
    for (let i = 0; i < source.instanceCount; i++) {
      treeSphere.center.fromBufferAttribute(pos, i); treeSphere.center.y += info.getX(i) * .5;
      // Include a margin for trees just offscreen that cast shadows into view.
      treeSphere.radius = Math.max(.35, info.getX(i) * 2);
      if (camera.position.distanceTo(treeSphere.center) > TREE_LOD.end * treeDetailScale(info.getX(i)) + treeSphere.radius || !frustum.intersectsSphere(treeSphere)) continue;
      for (const name of ['aPos', 'aNrm', 'aInfo', 'aLow']) {
        const src = source.attributes[name], dst = mesh.geometry.attributes[name], n = src.itemSize;
        for (let k = 0; k < n; k++) dst.array[count * n + k] = src.array[i * n + k];
      }
      count++;
    }
    mesh.geometry.instanceCount = count; mesh.visible = count > 0;
    for (const name of ['aPos', 'aNrm', 'aInfo', 'aLow']) mesh.geometry.attributes[name].needsUpdate = true;
  }
  NEAR_TREE_HOOKS.updated?.(camera);
}
export const nearTreeStats = () => {
  const meshes = gpuNear.size ? [...gpuNear.values()].map(s => s.main.mesh) : batches;
  return { batches: meshes.length, activeBatches: meshes.filter(m => m.visible).length,
    activeInstances: meshes.reduce((n, m) => n + (m.visible ? m.geometry.instanceCount : 0), 0) };
};
