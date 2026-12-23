// Piece-built houses, part 5: in the map. The ordinary house types that have a piece-built form (piece-types.js) are
// drawn in three tiers by each house's own distance from the camera:
//   near    the largest few houses on screen (PIECES.nearCount): every piece
//   middle  out to the close-up range (near-site.js NEAR.swap): tiles, frame and boards as plain boxes, the tiles'
//           rolls drawn by the shader, lattices as one panel
//   beyond  the plain form (house-models.js), as before
// Only inside a close-up scene (near-scenes.js); toward its edge each house keeps the plain form from its own point on.
// Neighbouring tiers change places pixel by pixel (the dither of fade.js NEAR_SWAP, measured at the house's foot), so a
// house is never drawn twice or not at all. The close-up form of these types keeps only its yard (near-models.js
// nearYard): the house in it is the piece-built one.
// Drawing: one instanced mesh per kind of piece per patch of the map (PATCH units square), filled with the houses of
// that patch that are in a tier now, so all houses take about a draw per kind per patch in view; a patch outside the
// view is culled whole, in the shadow pass too. Only the stand-ins (kind proxy: walls and roof planes) cast shadows.
// A house's pieces are placed once (bakeHouse) and kept while it is near; a patch is refilled only when the set of
// houses or tiers in it changes, which the camera's moving by SLACK may bring.
// ?pieces=off leaves the close-up houses as they were (the carved close-up forms of near-models.js).
import * as THREE from 'three';
import { scene, camera } from './scene.js';
import { NEAR_SWAP } from './fade.js';
import { NEAR, NEAR_ENABLED } from './near-site.js';
import { sceneWeight } from './near-scenes.js';
import { ROOF_SNOW, ROOF_SNOW_FULL } from './kit.js';
import { SNOW_LIES } from './season-blend.js';
import { DAY_UNIFORMS } from './daytime.js';
import { CITY_VIEW_UNIFORMS } from './city-view.js';
import { uNearLight, KIND_LIGHT } from './near-light.js';
import { houseLook, spot, houseForm } from './houses.js';
import { nearYardVariants } from './near-models.js';
import { PIECE_KINDS, KIND_NAMES, ROLE, bakeHouse } from './piece-kit.js';
import { pieceMaterial, pieceDepthMaterial } from './piece-material.js';
import { pieceTemplate, toneOf, PIECE_TYPES } from './piece-types.js';
import { ROLE_REF } from './piece-build.js';
import { yardTemplate, yardSite } from './piece-yard.js';
import { disposePieceMesh, trimIdlePiecePatches } from './piece-cache.js';
import { groundTemplate } from './piece-ground.js';

const query = new URLSearchParams(globalThis.location?.search || '');
export const PIECES_ENABLED = NEAR_ENABLED && query.get('pieces') !== 'off';
const GROUND_ON = query.get('ground') !== 'off'; // ?ground=off: the plots' ground as it was, without its stones and weeds (piece-ground.js)
export const PIECES = Object.freeze({
  nearCount: 6,        // this many houses in view, the largest on screen, are drawn with all their pieces
  reach: 1.6,          // … if nearer the camera than this (map units)
  hold: 1.3,           // a near house counts this much larger, so it does not swap with one of its size
  fade: .6,            // seconds a house takes to change between the near and the middle tier
  patch: 3,            // the patches of the map one draw covers (map units)
  slack: .06,          // the camera moves this far before the patches are looked at again
  keep: 1000000,       // placed pieces kept for houses that have gone out of range
  idleBytes: 64 * 1024 * 1024 // instance buffers kept for recently visited patches, excluding patches still in range
});
const U = {
  uNearEye: NEAR_SWAP.uNearEye, uNearRange: NEAR_SWAP.uNearRange, uPieceTime: { value: 0 }, uPieceFade: { value: PIECES.fade },
  uPieceOn: { value: 1 }, uRoofSnow: ROOF_SNOW, uSnowLies: SNOW_LIES, uLights: DAY_UNIFORMS.uLights, uNearLight, uPlaceHoles: CITY_VIEW_UNIFORMS.uPlaceHoles,
  uSceneClear: CITY_VIEW_UNIFORMS.uSceneClear, uSceneEdge: CITY_VIEW_UNIFORMS.uSceneEdge
};
const MAT = { snowFull: ROOF_SNOW_FULL, foot: KIND_LIGHT.house };
// (the city's piece-built scenes, city-block.js, draw with the same materials: one set of uniforms)
export const PIECE_UNIFORMS = U, PIECE_MATERIAL_OPTIONS = MAT;

// ---------- the houses ----------
const houses = [], grid = new Map(), CELL = 1;
const SPAN = { farm: 14, home: 9, town: 8, kura: 6, shed: 6, garden: 8 }; // a house's width in u, for its size on screen
const cellKey = (i, j) => i * 100003 + j;
const tintOf = (hex, ref) => { const a = new THREE.Color(hex), b = new THREE.Color(ref); return [a.r / b.r, a.g / b.g, a.b / b.b]; };
const REF = Object.fromEntries(Object.entries(ROLE_REF).map(([role, hex]) => [role, new THREE.Color(hex)]));
function addHouses(type, list, place, roof) {
  const m = new THREE.Matrix4(), s = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Quaternion();
  for (const it of list) {
    place(it, m); m.decompose(p, q, s);
    const look = houseLook(it), roofC = roof(it), snow = (it.sy || 1) > 1;
    const tint = {
      [ROLE.wall]: [look.wall.r / REF[ROLE.wall].r, look.wall.g / REF[ROLE.wall].g, look.wall.b / REF[ROLE.wall].b],
      [ROLE.boards]: [look.boards.r / REF[ROLE.boards].r, look.boards.g / REF[ROLE.boards].g, look.boards.b / REF[ROLE.boards].b],
      [ROLE.roof]: [roofC.r / REF[ROLE.roof].r, roofC.g / REF[ROLE.roof].g, roofC.b / REF[ROLE.roof].b],
      [ROLE.timber]: look.timber
    };
    const { form, metal } = houseForm(it); // (the same form and roof as its middle-distance house: houses.js)
    const h = { id: houses.length, it, type, matrix: m.clone(), x: p.x, y: p.y, z: p.z, metre: .01 * s.x, form, metal, tone: toneOf(it, spot), yard: yardSite(it, spot), tint,
      scene: sceneWeight(p.x, p.z), patch: null, baked: null, bakedMask: 0, bakedCount: 0, used: 0, near: false, nearT: 1e-3, show: -1e-3, span: SPAN[type] || 8 };
    h.patch = patchOf(h); houses.push(h);
    const k = cellKey(Math.floor(p.x / CELL), Math.floor(p.z / CELL)); (grid.get(k) || grid.set(k, []).get(k)).push(h);
  }
}
export const PIECE_HOOK = PIECES_ENABLED ? { types: new Set(PIECE_TYPES), yards: nearYardVariants, add: addHouses } : null;

// ---------- the patches ----------
const patches = new Map(), geometry = {}, depthMaterial = {};
function patchOf(h) {
  const i = Math.floor(h.x / PIECES.patch), j = Math.floor(h.z / PIECES.patch), key = i + ',' + j;
  if (!patches.has(key)) patches.set(key, { key, x: (i + .5) * PIECES.patch, z: (j + .5) * PIECES.patch, meshes: {}, sig: '', houses: [], lastUsed: 0 });
  return patches.get(key);
}
const ATTRS = [['m', 16], ['c', 3], ['pw', 4], ['pm', 4], ['house', 4]];
function meshFor(patch, kind, n) {
  let im = patch.meshes[kind];
  if (im && im.userData.capacity >= n) return im;
  if (im) disposePieceMesh(im);
  const capacity = Math.max(64, Math.ceil(n * 1.3)), base = geometry[kind] ||= PIECE_KINDS[kind].make(), g = new THREE.BufferGeometry();
  for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
  for (const [name, size] of [['aPw', 4], ['aPm', 4], ['aHouse', 4], ['aShow', 1]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage));
  im = new THREE.InstancedMesh(g, pieceMaterial(kind, U, MAT), capacity);
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
  im.position.set(patch.x, 0, patch.z); im.updateMatrixWorld(true); im.matrixAutoUpdate = false;
  im.castShadow = !!PIECE_KINDS[kind].proxy; im.receiveShadow = !PIECE_KINDS[kind].proxy;
  if (im.castShadow) im.customDepthMaterial = depthMaterial[kind] ||= pieceDepthMaterial(kind, U, MAT);
  im.name = 'pieces:' + kind; im.userData.capacity = capacity; im.userData.kind = 'house'; im.userData.pieces = true;
  im.userData.pieceBase = base; // these vertex attributes belong to the shared piece template, not this patch
  im.boundingSphere = new THREE.Sphere(); im.frustumCulled = true;
  scene.add(im); patch.meshes[kind] = im; return im;
}
const _local = new THREE.Matrix4(), EMPTY = { n: 0 };
function joinParts(list) {
  const out = { n: list.reduce((n, g) => n + g.n, 0) };
  for (const [key] of ATTRS) { const a = new Float32Array(list.reduce((n, g) => n + g[key].length, 0)); let o = 0; for (const g of list) { a.set(g[key], o); o += g[key].length; } out[key] = a; }
  return out;
}
// a house's pieces of the tiers in mask, placed (a house in the middle distance never places its near pieces)
function bake(h, mask) {
  const missing = mask & ~h.bakedMask; if (!missing) return h.baked;
  _local.makeTranslation(-h.patch.x, 0, -h.patch.z).multiply(h.matrix);
  h.baked ||= {};
  // the house, its yard (piece-yard.js) and the ground at its foot (piece-ground.js), one after the other in each kind's arrays
  const parts = [pieceTemplate(h.type, h.form, h.tone, h.metal), yardTemplate(h.type, h.form, h.yard), GROUND_ON && groundTemplate(h.type, h.form, h.yard)].filter(Boolean)
    .map(t => bakeHouse(t, _local, h.tint, [h.x, h.y, h.z], h.metre, missing));
  for (const kind of KIND_NAMES) for (let i = 0; i < 3; i++) {
    const got = parts.map(b => b[kind]?.[i]).filter(Boolean); if (!got.length) continue;
    const g = got.length === 1 ? got[0] : joinParts(got), own = h.baked[kind] ||= [EMPTY, EMPTY, EMPTY];
    own[i] = g; h.bakedCount += g.n; baked += g.n;
  }
  h.bakedMask |= missing; return h.baked;
}
let baked = 0;
function forget(frame) { // keep the placed pieces of the houses used most lately
  if (baked <= PIECES.keep) return;
  const held = houses.filter(h => h.baked && h.used < frame).sort((a, b) => a.used - b.used);
  for (const h of held) { if (baked <= PIECES.keep * .7) break; h.baked = null; h.bakedMask = 0; baked -= h.bakedCount; h.bakedCount = 0; }
}
// groups: bit 1 the pieces of both tiers, 2 the near tier's, 4 the middle one's
function fill(patch, list) {
  const total = {};
  for (const kind of KIND_NAMES) total[kind] = 0;
  for (const { h, mask } of list) { const b = bake(h, mask); for (const kind in b) for (let g = 0; g < 3; g++) if (mask & (1 << g)) total[kind] += b[kind][g]?.n || 0; }
  let radius = 0; const cx = list.reduce((s, e) => s + e.h.x, 0) / list.length, cz = list.reduce((s, e) => s + e.h.z, 0) / list.length;
  for (const { h } of list) radius = Math.max(radius, Math.hypot(h.x - cx, h.z - cz) + h.metre * 14);
  for (const kind of KIND_NAMES) {
    const n = total[kind]; let im = patch.meshes[kind];
    if (!n) { if (im) { im.visible = false; im.count = 0; } continue; }
    im = meshFor(patch, kind, n); im.visible = true; im.count = n;
    const dst = { m: im.instanceMatrix, c: im.instanceColor, pw: im.geometry.attributes.aPw, pm: im.geometry.attributes.aPm, house: im.geometry.attributes.aHouse, show: im.geometry.attributes.aShow };
    let o = 0;
    for (const { h, mask } of list) { const b = h.baked[kind]; if (!b) continue;
      for (let g = 0; g < 3; g++) { if (!(mask & (1 << g)) || !b[g]?.n) continue; const part = b[g];
        for (const [key, size] of ATTRS) dst[key].array.set(part[key], o * size);
        // a house that has only one tier's pieces here lets them take the whole of its pixels (aPm.w 0: both tiers)
        if (g && !(mask & (g === 1 ? 4 : 2))) { const pm = dst.pm.array; for (let i = 0; i < part.n; i++) pm[(o + i) * 4 + 3] = 0; }
        dst.show.array.fill(h.show, o, o + part.n);
        o += part.n; } }
    for (const [key, size] of [...ATTRS, ['show', 1]]) { const a = dst[key]; a.clearUpdateRanges(); a.addUpdateRange(0, n * size); a.needsUpdate = true; }
    im.boundingSphere.center.set(cx - patch.x, (list[0].h.y) + .05, cz - patch.z); im.boundingSphere.radius = radius + .1;
  }
}

// ---------- each frame ----------
// Which houses are near: the nearCount largest on screen (their size over their distance), among those in view and
// within PIECES.reach; a house already near counts a little larger (hold), so two of about the same size do not take
// turns. A house that joins or leaves the near tier changes over PIECES.fade seconds, pixel by pixel (aShow: when it
// changed, its sign whether it is near now), its middle pieces held until the change is done.
const last = new THREE.Vector3(1e9, 0, 0), forward = new THREE.Vector3(), lastForward = new THREE.Vector3();
const frustum = new THREE.Frustum(), viewProj = new THREE.Matrix4(), ball = new THREE.Sphere();
const clock = () => performance.now() / 1000;
let frame = 0, stats = null, settleAt = Infinity;
export function updatePieceHouses() {
  if (!PIECES_ENABLED || !houses.length) return;
  frame++;
  const eye = camera.position, range = NEAR.swap[1], now = clock();
  U.uPieceTime.value = now;
  camera.getWorldDirection(forward);
  const moved = eye.distanceTo(last) > PIECES.slack || forward.dot(lastForward) < .985;
  let changed = false;
  if (moved || !stats) {
    last.copy(eye); lastForward.copy(forward);
    camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const reach = range + PIECES.slack, c0 = Math.floor((eye.x - reach) / CELL), c1 = Math.floor((eye.x + reach) / CELL), r0 = Math.floor((eye.z - reach) / CELL), r1 = Math.floor((eye.z + reach) / CELL);
    const ranked = [], seen = [];
    for (let i = c0; i <= c1; i++) for (let j = r0; j <= r1; j++) for (const h of grid.get(cellKey(i, j)) || []) {
      if (!h.scene) continue; // (outside every close-up scene a house keeps its plain form: near-scenes.js)
      const d = Math.hypot(h.x - eye.x, h.y - eye.y, h.z - eye.z); if (d > reach) continue;
      h.d = d; seen.push(h); ball.center.set(h.x, h.y + h.metre * 4, h.z); ball.radius = h.metre * 9;
      if (d < PIECES.reach && frustum.intersectsSphere(ball)) ranked.push({ h, size: h.metre * h.span / d * (h.near ? PIECES.hold : 1) });
    }
    ranked.sort((a, b) => b.size - a.size);
    const want = new Set(ranked.slice(0, PIECES.nearCount).map(e => e.h));
    for (const h of [...stats?.seen || [], ...seen]) { const on = want.has(h); if (on !== h.near) { h.near = on; h.nearT = now; changed = true; settleAt = Math.min(settleAt, now + PIECES.fade); } }
    stats = { seen };
  }
  if (moved || changed || now >= settleAt) refill(now, range);
}
function refill(now, range) {
  const s = PIECES.slack, byPatch = new Map();
  let nearN = 0, midN = 0; settleAt = Infinity;
  for (const h of stats.seen) {
    if (h.d - s >= range && !h.near) continue;
    const moving = now - h.nearT < PIECES.fade; if (moving) settleAt = Math.min(settleAt, h.nearT + PIECES.fade);
    const near = h.near || moving, mid = !h.near || moving, mask = 1 | (near ? 2 : 0) | (mid ? 4 : 0);
    h.show = h.near ? h.nearT : -h.nearT;
    nearN += near; midN += mid; h.used = frame;
    (byPatch.get(h.patch) || byPatch.set(h.patch, []).get(h.patch)).push({ h, mask });
  }
  for (const patch of patches.values()) {
    const list = byPatch.get(patch) || [], sig = list.map(e => e.h.id * 8 + e.mask + ':' + e.h.show).join(',');
    if (list.length) patch.lastUsed = frame;
    if (sig === patch.sig) continue; patch.sig = sig;
    if (!list.length) { for (const im of Object.values(patch.meshes)) { im.visible = false; im.count = 0; } continue; }
    fill(patch, list);
  }
  // Keep a small cache for a return trip; buffers from the rest of the visited map must leave both CPU and GPU.
  stats.idleBytes = trimIdlePiecePatches(patches, PIECES.idleBytes);
  forget(frame);
  stats.nearN = nearN; stats.midN = midN;
}
// the piece-built houses nearest a point (for reviews and tools): [{ type, form, x, z, a }]
export function pieceHousesNear(x, z, type = null, n = 5) {
  return houses.filter(h => !type || h.type === type).map(h => ({ h, d: Math.hypot(h.x - x, h.z - z) })).sort((a, b) => a.d - b.d).slice(0, n)
    .map(({ h }) => ({ type: h.type, form: h.form, metal: h.metal, wall: houseLook(h.it).name, snow: (h.it.sy || 1) > 1, x: +h.x.toFixed(4), y: +h.y.toFixed(4), z: +h.z.toFixed(4), a: +(h.it.a ?? 0).toFixed(3), k: +(h.metre * 100).toFixed(3), site: h.yard, fabric: h.it.fabric ?? null, role: h.it.role ?? null }));
}
export function pieceReport() {
  const meshes = [...patches.values()].flatMap(p => Object.values(p.meshes)).filter(m => m.visible && m.count);
  const count = kind => meshes.filter(m => m.name === 'pieces:' + kind).reduce((n, m) => n + m.count, 0);
  return { enabled: PIECES_ENABLED, houses: houses.length, nearHouses: stats?.nearN ?? 0, inRange: (stats?.nearN ?? 0) + (stats?.midN ?? 0), midHouses: stats?.midN ?? 0,
    meshes: meshes.length, pieces: meshes.reduce((n, m) => n + m.count, 0),
    tiles: count('tile') + count('tileEave'), midTiles: count('tileMid'), baked, idleBufferBytes: stats?.idleBytes ?? 0 };
}
