// Ouchi-juku (大内宿), the Edo-period post town on the Aizu-Nishi road, with the soba house Misawaya (三澤屋) on its
// street, as a scene the picture changes over to (scene-switch.js): the wide straight street, a channel of water down
// each side, thatched houses standing in two rows with their ends to the street, the hill with the Koyasu Kannon at
// the north end, fields and wooded slopes on both sides of the valley. Two stops of the guests' first day in one place.
// Built in metres, y up, +x east, +z south; the origin is the middle of the street. The houses are the asset library's
// thatched farmhouse (js/assets/buildings/farmhouses.js minka-thatch), the trees the map's own, no grass tufts. Sources and estimates: OUCHI below.
import * as THREE from 'three';
import { SceneResources, breather } from './scene-resources.js';
import { buildTreeSet, TREE_U } from '../../app/pilots/piecewise/trees.js';
import { buildAsset, makeContext } from '../assets/index.js';
import { canopyMaterial } from './canopy.js';
import { ALONE_GAIN, MAP_GAIN, liftShadows } from './standalone-look.js';
import { DEM } from './ouchijuku-dem.js';

// What the place is like. Sources (gathered 2026-11-26): ja.wikipedia 大内宿; 文化庁 保存地区概要 (下郷町),
// bunka.go.jp/seisaku/bunkazai/shokai/hozonchiku/pdf/94428201_09.pdf; 日大理工 on the channels; OpenStreetMap buildings
// and the street (measured from its outlines); 国土地理院 5 m DEM for heights. [est] marks an estimate.
//   street: about 450 m (Wikipedia), the lined part about 415 m (OSM); the south 200 m run due north, then it bends and
//     the north 270 m run about 26° east of north (OSM); it climbs about 15 m to the north end (DEM 662 → 677 m); an earth
//     road, clay-surfaced instead of asphalt (MLIT). Its width is not published: house fronts about 17 m apart across it
//     (OSM), split here into a 7 m road, a channel and a yard each side [est].
//   channels: down both sides between the road and the yards since 1886 (Wikipedia); width [est].
//   houses: 43 face the street, 33 thatched (Nihon U.); hipped thatch with the end to the street (文化庁); about 10 m
//     frontage and 20–26 m deep (OSM); the honjin (now the exhibition hall) 16.6 × 29.4 m on the east side about 130 m
//     north of the bend (OSM). 21 a side here, the gaps between them [est].
//   Misawaya: on the west side, about 110 m north of the southernmost house, near the bend; 9.8 × 25.8 m (OSM). OSM tags its
//     roof gabled; here it has the library's hipped thatch [est].
//   the north end: the Koyasu Kannon and the viewpoint on a hill about 14 m above the street's end, stone steps up (OSM, DEM).
//   the valley: the 国土地理院 10 m elevation model on a 30 m grid (tools/build_ouchi_dem.py → ouchijuku-dem.js): the east
//     side about +230 m within 1 km and +400–500 m at 1.5–2 km, the west +300–400 m at 1.5–2 km; shown out to 2.4 km when the
//     scene stands alone, flattened to the map's level at the edge inside the map. Which slopes are wooded: [est].
//   look (11-26, against Commons photos 秋の大内宿20201031-IMG 0428 / 0512, Ouchijuku 2006-11-12, Ouchi-juku, Fukushima 01):
//     the road a pale warm sand; stone-lined channels with plank bridges; thatch steeper (rise ÷ half-width 1.4) and thicker
//     at the eaves (0.9 m), a board cap on the ridge; yards full of banners, signs, tables of goods, pots, a red shrub;
//     the hills in runs of orange, red and yellow among dark sugi (canopy.js). The exact numbers of each: [est].
export const OUCHI = Object.freeze({
  street: { south: 200, north: 270, bend: 26, rise: 15, road: 7 },
  channel: { from: .5, width: .7 },              // beyond the road's edge, and its width [est]
  front: 8.5,                                    // the houses' front faces from the street's middle (OSM: 8–9 m)
  houses: 21,                                    // a side
  house: { width: 10, depth: 22 },               // frontage and depth (OSM)
});
// the scene's origin is the bend; its anchor the bend's place (OSM: the street's south end 139.86047, 37.33084 and 200 m
// due north). The trip's own point for Ouchi-juku (139.8577, 37.3345) is some 300 m to the north-west, in the fields.
export const OUCHI_SCENE = Object.freeze({ id: 'ouchi', name: '大内宿', lonlat: [139.8605, 37.3326], radius: 250, enter: 1.8, exit: 2.2 });
const SEASONS = ['spring', 'summer', 'autumn', 'winter'], SIZE = 720, SEG = 240; // (a 3 m grid: the channels are their own meshes now, the ground need not catch them)
const S = OUCHI.street, A = S.bend * Math.PI / 180, LEN = S.south + S.north;
const SOUTH_END = [0, S.south], NORTH_END = [Math.sin(A) * S.north, -Math.cos(A) * S.north];

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash2(xi, yi) * (1 - u) + hash2(xi + 1, yi) * u) * (1 - v) + (hash2(xi, yi + 1) * (1 - u) + hash2(xi + 1, yi + 1) * u) * v; }
function rng(seed) { let s = seed >>> 0; const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; r.range = (a, b) => a + (b - a) * r(); return r; }

// along the street: s metres from the south end (to LEN at the north end), u metres east of its middle
export function streetFrame(s) { // the point at s, the street's direction (north-going) and east across it
  if (s <= S.south) return { p: [0, S.south - s], d: [0, -1], e: [1, 0] };
  const t = s - S.south; return { p: [Math.sin(A) * t, -Math.cos(A) * t], d: [Math.sin(A), -Math.cos(A)], e: [Math.cos(A), Math.sin(A)] };
}
function streetCoords(x, z) {
  // the south leg: x = u, z = S.south − s; the north leg: turned by the bend
  const s1 = S.south - z, u1 = x, cs = Math.cos(A), sn = Math.sin(A), t = x * sn - z * cs, u2 = x * cs + z * sn;
  const inSouth = t <= 0, s = inSouth ? s1 : S.south + t, u = inSouth ? u1 : u2;
  return { s, u };
}
const streetY = s => S.rise * clamp(s / LEN);
const at = (s, u) => { const f = streetFrame(s); return [f.p[0] + f.e[0] * u, f.p[1] + f.e[1] * u]; };

// the houses: two rows, ends to the street; the honjin and Misawaya where OSM has them
export const HOUSES = (() => { const r = rng(7), list = [], gap = (LEN - 50) / OUCHI.houses;
  for (const side of [-1, 1]) for (let i = 0; i < OUCHI.houses; i++) {
    let s = 25 + gap * (i + .5) + (r() - .5) * 4, w = OUCHI.house.width * (.88 + .2 * r()), d = OUCHI.house.depth * (.88 + .22 * r()), kind = '';
    if (side > 0 && Math.abs(s - (S.south + 130)) < gap / 2) { s = S.south + 130; w = 16.6; d = 29.4; kind = 'honjin'; }
    if (side < 0 && Math.abs(s - 135) < gap / 2) { s = 135; w = 9.8; d = 25.8; kind = 'misawaya'; }
    if (Math.abs(s - S.south) < 8) s += side * 9; // (keep the bend's corner clear)
    const u = side * (OUCHI.front + d / 2 + r() * 1.5), [x, z] = at(s, u), f = streetFrame(s);
    list.push({ side, s, u, x, z, w, d, kind, ry: Math.atan2(-f.e[1], f.e[0]) + (r() - .5) * .04, seed: 100 + list.length });
  }
  return list; })();
export const MISAWAYA = HOUSES.find(h => h.kind === 'misawaya');
export const STREET = Object.freeze({ length: LEN, at: (s, u) => at(s, u) }); // (for a page that walks people along it)

// The valley round the town from the national elevation model (tools/build_ouchi_dem.py: 30 m grid, 4.8 km square,
// metres above the street's south end). Measured there: the east side rises about 230 m within 1 km and 400–500 m
// within 1.5–2 km; the west 300–400 m at 1.5–2 km. The hills in the photos that fill half the picture are these.
const DEM_H = (() => { const b = atob(DEM.data), v = new Int16Array(b.length / 2); for (let i = 0; i < v.length; i++) v[i] = (b.charCodeAt(2 * i) | b.charCodeAt(2 * i + 1) << 8) << 16 >> 16; return Float32Array.from(v, d => d / 10); })();
export function demAt(x, z) {
  const fx = clamp((x + DEM.half) / DEM.step, 0, DEM.n - 1.001), fz = clamp((z + DEM.half) / DEM.step, 0, DEM.n - 1.001), i = Math.floor(fz), j = Math.floor(fx), u = fx - j, v = fz - i, n = DEM.n;
  return (DEM_H[i * n + j] * (1 - u) + DEM_H[i * n + j + 1] * u) * (1 - v) + (DEM_H[(i + 1) * n + j] * (1 - u) + DEM_H[(i + 1) * n + j + 1] * u) * v;
}

// Two grounds. Inside the map (scene-switch.js passes its renderer) the map draws the valley round the scene, so the
// scene's ground comes back to the map's level 0 at its edge. Alone on a page (app/trip-stops, app/scene-solo: no
// renderer passed) there is no map round it, so the ground is the elevation model to the edge and a backdrop carries
// it on to 2.4 km. build() sets which.
let VALLEY = false;

// What the ground is: height, kind (0 field · 1 road · 2 yard · 3 channel · 4 wood · 5 steps · 6 plot) and how wooded
// (0–1). The town's strip keeps its own level street; away from it the ground is the elevation model's.
export function siteAt(x, z) {
  const { s, u } = streetCoords(x, z), sc = clamp(s, -60, LEN + 80), base = streetY(sc), au = Math.abs(u);
  const hill = sstep(LEN + 4, LEN + 50, s) * 14 * (1 - sstep(50, 110, au));                                       // the Kannon's hill
  const away = Math.max(sstep(OUCHI.front + 34, OUCHI.front + 110, au), sstep(LEN + 70, LEN + 160, s), sstep(-30, -110, s));
  const dem = demAt(x, z); let h = base + hill + (dem - base - hill) * away, kind = 0;
  const inTown = s > -6 && s < LEN + 4, ch0 = S.road / 2 + OUCHI.channel.from;
  if (inTown && au < S.road / 2) kind = 1;
  else if (inTown && au > ch0 - .2 && au < ch0 + OUCHI.channel.width + .2) kind = 3;
  else if (inTown && au < OUCHI.front + 2.5) kind = 2;                         // the front yard: a few metres of gravel (photos)
  else if (inTown && au < OUCHI.front + 28) kind = 6;                          // round and behind the house: packed earth, a kitchen garden
  else if (s >= LEN + 4 && au < 3 && s < LEN + 50) kind = 5;
  if (!inTown && s < 0 && au < S.road / 2) kind = 1; // (the road on south to the car park)
  // wooded: the slopes above the valley floor (more than about 8 m over the street at that point), ragged; the
  // Kannon's hill. Fields stay on the floor (photos: harvested fields both sides, the wood starting at the foot of the slope)
  const rise = h - base, ragged = (vnoise(x * .02 + 3, z * .02 + 7) - .5) * 10;
  const forest = kind === 0 ? Math.max(sstep(5, 16, rise + ragged + (u > 0 ? 8 : 0)), u > 0 ? sstep(OUCHI.front + 40, OUCHI.front + 60, au + ragged) : 0, hill > 6 ? sstep(6, 12, hill) : 0) * sstep(OUCHI.front + 26, OUCHI.front + 40, au) : 0; // (the east side wooded from right behind the houses' gardens: photos)
  if (kind === 0 && forest > .5) kind = 4;
  if (!VALLEY) { const e = 1 - sstep(320, SIZE / 2 - 4, Math.max(Math.abs(x), Math.abs(z))); h = (base + hill + (h - base - hill) * Math.min(away, .35)) * e; } // (the map's way: low slopes, 0 at the edge)
  return { h, kind, s, u, forest };
}
export const heightAt = (x, z) => siteAt(x, z).h;
const nearHouse = (x, z, pad) => { const { s, u } = streetCoords(x, z); return HOUSES.some(h => Math.abs(s - h.s) < h.w / 2 + pad && Math.abs(u - h.u) < h.d / 2 + pad); };

const C = list => list.map(h => new THREE.Color(h));
// The road and yards measured on the photos (秋の大内宿20201031-IMG 0512, sunlit: the road about 224/195/146, a pale
// warm sand, not grey); the autumn fields harvested and straw-coloured; under the wood a dark litter (the canopy covers it)
const LOOK = { // (bright, matched to the map's model look round here: open grass about 148/151/94, autumn rice 202/161/65; user 11-26: far too dark before)
  field: C(['#a9c070', '#98b45c', '#ccb070', '#eef1f4']), road: C(['#dccca8', '#dfcca4', '#e0c99c', '#f2f2f0']), yard: C(['#c8bea4', '#cabea0', '#cdbf9e', '#f2f4f6']) /* (a step under the roofs' straw, so road and roof part) */,
  channel: C(['#a8a498', '#a6a294', '#a8a290', '#d8dce0']), wood: C(['#8a9a58', '#7a8c48', '#a08c50', '#dce0e4']), steps: C(['#b0ada2', '#b0ada2', '#b0ada2', '#e4e6e8']), plot: C(['#a8a070', '#9aa060', '#bea478', '#eef0f2']),
  channelStone: new THREE.Color('#b4ad9e'), plank: new THREE.Color('#b08a5e'),
};

// the plots: 23 × 31 m, from the houses' fronts outwards, as the scene's street runs (canopy.js paints them)
const FIELD_FRAME = { south: S.south, bend: A, front: OUCHI.front, plot: [23, 31] };

async function buildGround(rest) {
  const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, n = p.count, cols = SEASONS.map(() => new Float32Array(n * 3)), forest = new Float32Array(n), field = new Float32Array(n), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    if (i % (SEG + 1) === 0) await rest();
    const x = p.getX(i), z = p.getZ(i), s = siteAt(x, z); p.setY(i, s.h); forest[i] = s.forest;
    const broad = .88 + .24 * vnoise(x * .02 + 11, z * .02 + 5), fine = .94 + .12 * vnoise(x * .7, z * .7), rows = s.kind === 0 ? .96 + .05 * Math.sin((x + z * .3) * .9) : 1; // (the fields' furrows)
    const key = ['field', 'road', 'yard', 'channel', 'wood', 'steps', 'plot'][s.kind];
    // the fields' plots, banks and rows are painted by the ground's material (canopy.js FIELDS); here only open field or not
    field[i] = s.kind === 0 ? 1 - sstep(.15, .5, s.forest) : 0;
    for (let k = 0; k < 4; k++) { c.copy(LOOK[key][k]); c.multiplyScalar(k === 3 ? .97 + .06 * vnoise(x * .3, z * .3) : broad * fine * rows); c.toArray(cols[k], i * 3); }
  }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(cols[1].slice(), 3)); g.setAttribute('aForest', new THREE.BufferAttribute(forest, 1)); g.setAttribute('aField', new THREE.BufferAttribute(field, 1));
  const canopy = canopyMaterial({ cell: 5.5, sugi: .4, fields: FIELD_FRAME });
  const mesh = new THREE.Mesh(g, canopy); mesh.receiveShadow = true; mesh.name = 'ouchijuku ground';
  const backdrop = VALLEY ? await buildBackdrop(rest) : null;
  return { mesh, backdrop, cols, canopies: [canopy, backdrop?.material].filter(Boolean) };
}

// The valley beyond the scene's square, out to 2.4 km: the elevation model's 30 m grid, wooded where it is steep or
// high, its colour kept further out than the page's fog would (the photos' hills are bright at 1–2 km). The square's
// edge falls on the grid's lines, so the two grounds meet without a seam (both are the same bilinear surface there).
async function buildBackdrop(rest) {
  const N = DEM.n, H = DEM.half, st = DEM.step, inner = SIZE / 2, pos = [], col = [], fo = [], fi = [], idx = [], ids = new Int32Array(N * N).fill(-1);
  const c = new THREE.Color();
  for (let i = 0; i < N; i++) { if (i % 20 === 0) await rest(); for (let j = 0; j < N; j++) {
    const x = -H + j * st, z = -H + i * st; if (Math.max(Math.abs(x), Math.abs(z)) < inner - .1) continue;
    const s = siteAt(x, z), sl = Math.hypot(demAt(x + 15, z) - demAt(x - 15, z), demAt(x, z + 15) - demAt(x, z - 15)) / 30;
    const f = Math.max(s.forest, sstep(.08, .2, sl)), k = Math.min(1, f);
    ids[i * N + j] = pos.length / 3; pos.push(x, s.h, z); fo.push(k); fi.push(1 - sstep(.15, .5, k));
    c.copy(LOOK.field[1]).lerp(LOOK.wood[1], k).multiplyScalar(.9 + .2 * vnoise(x * .01, z * .01)); col.push(c.r, c.g, c.b);
  } }
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < N - 1; j++) {
    const a = ids[i * N + j], b = ids[i * N + j + 1], d = ids[(i + 1) * N + j], e = ids[(i + 1) * N + j + 1];
    if (a < 0 || b < 0 || d < 0 || e < 0) continue; idx.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aForest', new THREE.Float32BufferAttribute(fo, 1)); g.setAttribute('aField', new THREE.Float32BufferAttribute(fi, 1)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, canopyMaterial({ cell: 6, sugi: .4, haze: .15, fields: FIELD_FRAME })); m.receiveShadow = true; m.name = 'valley (elevation model)'; m.frustumCulled = false;
  m.userData.colors = SEASONS.map((_, k) => { const out = new Float32Array(col.length); for (let i = 0; i < fo.length; i++) { c.copy(LOOK.field[k]).lerp(LOOK.wood[k], fo[i]).toArray(out, i * 3); } return out; });
  return m;
}

// The channels: water in a stone-lined trough down each side of the road, a plank bridge across at each house's
// gate (photos: Ouchi-juku, Fukushima 01 and Ouchijuku 2006-11-12: rough stones a hand high, clear water, boards
// laid across). One stone every 45 cm a side [est]; instanced, about 50 k triangles in all.
function buildChannels() {
  const group = new THREE.Group(); group.name = 'channels'; const w = OUCHI.channel.width, ch0 = S.road / 2 + OUCHI.channel.from;
  const water = new THREE.MeshStandardMaterial({ color: '#7cc0d0', roughness: .15, metalness: 0, emissive: '#3a8aa0', emissiveIntensity: .3 }); // (the map's bright river blue, not a dark ditch)
  for (const side of [-1, 1]) { const u = side * (ch0 + w / 2), pos = [], n = 94;
    for (let i = 0; i < n; i++) { const s0 = LEN * i / n, s1 = LEN * (i + 1) / n, q = [[s0, -1], [s0, 1], [s1, 1], [s1, -1]].map(([ss, k]) => { const [x, z] = at(ss, u + k * w / 2); return [x, streetY(ss) - .05, z]; });
      for (const k of side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) pos.push(...q[k]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, water); m.receiveShadow = true; group.add(m); }
  const stones = [], r = rng(31);
  for (const side of [-1, 1]) for (const edge of [0, 1]) for (let ss = 0; ss < LEN; ss += .45) {
    const uu = side * (ch0 + (edge ? w + .14 : -.14)), [x, z] = at(ss + (r() - .5) * .1, uu), f = streetFrame(ss);
    stones.push({ x, y: streetY(ss) + .02, z, sx: .34 + r() * .14, sy: .14 + r() * .1, sz: .26 + r() * .08, ry: Math.atan2(-f.d[1], f.d[0]) + (r() - .5) * .4, t: .8 + .35 * r() }); }
  const sg = new THREE.IcosahedronGeometry(.5, 0), sm = new THREE.MeshStandardMaterial({ roughness: .95, flatShading: true });
  const im = new THREE.InstancedMesh(sg, sm, stones.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  stones.forEach((o, i) => { M.compose(v.set(o.x, o.y, o.z), q.setFromEuler(e.set(0, o.ry, 0)), sc.set(o.sx, o.sy, o.sz)); im.setMatrixAt(i, M); im.setColorAt(i, c.copy(LOOK.channelStone).multiplyScalar(o.t)); });
  im.castShadow = im.receiveShadow = true; im.name = 'channel stones'; group.add(im);
  // plank bridges at each house's gate
  const planks = [];
  for (const h of HOUSES) for (let k = 0; k < 4; k++) { const [x, z] = at(h.s - .45 + k * .3 + (h.seed % 3) * 1.2 - 1.2, h.side * (ch0 + w / 2)), f = streetFrame(h.s); planks.push({ x, y: streetY(h.s) + .14, z, ry: Math.atan2(-f.e[1], f.e[0]), t: .8 + .4 * r() }); }
  const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(w + .7, .06, .28), new THREE.MeshStandardMaterial({ roughness: .9 }), planks.length);
  planks.forEach((o, i) => { M.compose(v.set(o.x, o.y, o.z), q.setFromEuler(e.set(0, o.ry, 0)), sc.set(1, 1, 1)); pm.setMatrixAt(i, M); pm.setColorAt(i, c.copy(LOOK.plank).multiplyScalar(o.t)); });
  pm.castShadow = pm.receiveShadow = true; pm.name = 'plank bridges'; group.add(pm);
  return group;
}

// No grass tufts: on the pale fields they read as scattered sticks (user 11-26: keep it simple, bright). The ground's
// colour carries the grass and the fields; the grass of the Hoshitoge scene is not used here.

// trees: sugi and keyaki on the slopes, a persimmon or a cherry behind some houses, the Kannon's hill wooded [est]
const CELL = 50;
async function buildTrees(r, rest) {
  const cells = new Map(), place = (x, z, kind, h, noNear = false) => { const s = siteAt(x, z); if (s.kind === 1 || s.kind === 3 || s.kind === 5 || nearHouse(x, z, 1)) return;
    const key = Math.floor(x / CELL) + ',' + Math.floor(z / CELL); if (!cells.has(key)) cells.set(key, { i: Math.floor(x / CELL), j: Math.floor(z / CELL), list: [] });
    cells.get(key).list.push({ x, y: s.h - .1, z, h, kind, noNear }); };
  // the wood's front: real trees where the slope starts, within about 200 m of the street; beyond it the canopy painted on
  // the ground (canopy.js) carries the wood, so the trees are as many as before but all where they can be seen as trees
  for (let i = 0; i < 2600; i++) { const x = (r() - .5) * 680, z = (r() - .5) * 680, s = siteAt(x, z), au = Math.abs(s.u);
    if (s.forest < .5 || au > 150 || r() > 1.05 - au / 150) continue; place(x, z, vnoise(x * .025, z * .025) > .5 ? 'sugi' : r() < .55 ? 'maple' : 'keyaki', 12 + r() * 9, true); }
  for (const h of HOUSES) if (r() < .45) { const [x, z] = at(h.s + (r() - .5) * 6, h.u + h.side * (h.d / 2 + 5 + r() * 6)); place(x, z, r() < .6 ? 'kaki' : 'cherry', 5 + r() * 3); }
  for (const h of HOUSES) if (r() < .3) { const [x, z] = at(h.s + h.side * (h.w / 2 + 1.2), h.side * (OUCHI.front + 1.5)); place(x, z, 'maple', 3 + r() * 1.5); } // (a small maple at the yard's corner)
  for (let i = 0; i < 14; i++) { const [x, z] = at(LEN + 20 + r() * 40, (r() - .5) * 60); if (!nearHouse(x, z, 2)) place(x, z, r() < .5 ? 'sugi' : 'keyaki', 14 + r() * 6); } // (the Kannon's hill)
  const leafU = { uAutumn: { value: 0 }, uSpring: { value: 0 } };
  const yearly = src => { const m = src.clone(); m.onBeforeCompile = (sh, rd) => { src.onBeforeCompile(sh, rd); Object.assign(sh.uniforms, leafU);
      sh.vertexShader = 'varying vec3 vLeafW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  { vec4 lw = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
    lw = instanceMatrix * lw;
  #endif
    vLeafW = (modelMatrix * lw).xyz; }`);
      sh.fragmentShader = 'uniform float uAutumn, uSpring; varying vec3 vLeafW;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', `{ float lfL = dot(diffuseColor.rgb, vec3(.3, .59, .11));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.2, .82) + vec3(.03, .05, 0.), uSpring * .8);
  float hue = fract(sin(dot(floor(vLeafW.xz / 5.), vec2(12.9898, 78.233))) * 43758.5453); // (by place: neighbouring crowns turn differently, as the photos' hill)
  vec3 autumn = hue < .35 ? vec3(2.4, 1.05, .25) : hue < .55 ? vec3(2.3, .8, .22) : hue < .85 ? vec3(2.4, 1.4, .32) : vec3(1.7, 1.2, .4); // (ochre, orange, gold, olive-brown: the map's autumn, no pink-reds)
  diffuseColor.rgb = mix(diffuseColor.rgb, lfL * autumn * (.9 + .3 * smoothstep(.1, .4, lfL)), uAutumn * .94); }
#include <roughnessmap_fragment>`); };
    m.customProgramCacheKey = () => 'ouchi-yearly-leaves'; return m; };
  const group = new THREE.Group(), leaves = [], materials = []; group.name = 'trees';
  for (const { i, j, list } of cells.values()) {
    await rest();
    const cx = (i + .5) * CELL, cz = (j + .5) * CELL, sphere = new THREE.Sphere(new THREE.Vector3(cx, heightAt(cx, cz) + 10, cz), CELL * .72 + 24);
    const set = buildTreeSet(list, 9100 + i * 71 + j * 13, { sphere }), dm = yearly(set.material); materials.push(set.material, set.depth, dm);
    for (const m of set.group.children) if (m.userData.deciduous) { m.material = dm; leaves.push(m); }
    group.add(set.group);
  }
  return { group, materials, setSeason(k) { leafU.uSpring.value = k === 0 ? 1 : 0; leafU.uAutumn.value = k === 2 ? 1 : 0; for (const m of leaves) m.visible = k !== 3; } };
}

// the houses and the street's things, from the asset library
function buildTown(snow, wind, season) {
  const group = new THREE.Group(); group.name = 'town (asset library)'; const gain = { value: VALLEY ? ALONE_GAIN : MAP_GAIN };
  const put = (name, params, x, z, ry, seed, s = season) => { const o = buildAsset(name, params, makeContext({ seed, snow, wind, gain, season: s })).object; o.position.set(x, heightAt(x, z), z); o.rotation.y = ry; group.add(o); return o; };
  for (const h of HOUSES) {
    // (the asset's length runs along its own x: turned so it runs back from the street and the end faces it)
    put('minka-thatch', { length: h.d, width: h.w, footing: .6, moss: 0, veranda: h.kind ? 0 : 1, pitch: 1.4, eave: .9, ridgeCap: 1, toy: 1, detail: h.kind || Math.abs(h.s - 200) < 90 ? .6 : .45 }, h.x, h.z, h.ry, h.seed); // (clean thatch: few rings are enough, so fewer triangles than the straw-by-straw roof)
    if (h.seed % 3 === 0) { const [x, z] = at(h.s - h.w / 2 - .8, h.u - h.side * (h.d / 2 - 3)); put('firewood', { length: 2.6 }, x, z, h.ry + Math.PI / 2, h.seed + 1); }
  }
  // Misawaya: a stone lantern at its yard's corner [est]
  { const [x, z] = at(MISAWAYA.s + MISAWAYA.w / 2 + 1.5, -(OUCHI.front + 1)); put('stone-lantern', {}, x, z, 0, 5); }
  // the Koyasu Kannon on its hill at the north end, stone lanterns at the foot of the steps
  { const [x, z] = at(LEN + 48, 0); put('hokora', {}, x, z, Math.PI - A, 6); }
  for (const k of [-1, 1]) { const [x, z] = at(LEN + 6, k * 3); put('stone-lantern', {}, x, z, 0, 7 + k); }
  buildLife(put);
  buildFronts(put);
  group.userData.hasa = buildHasa(put);
  return group;
}

// Rice drying on hasa racks in the cut fields, autumn only (photos of the Aizu valley in October: a rack along a plot's
// bank, the sheaves hung in rows). A few near the street, where the fields would otherwise be one flat colour; about
// 6 k triangles a rack.
function buildHasa(put) {
  const g = new THREE.Group(); g.name = 'hasa (autumn)'; const [L, W] = FIELD_FRAME.plot;
  for (let i = 0; i < 12; i++) for (const side of [-1, 1]) for (let j = 1; j < 5; j++) {
    if (hash2(i * 7 + 3, j * 13 + (side > 0 ? 1 : 0)) > .2) continue;
    const sAt = (i + .5) * L, u = side * (OUCHI.front + j * W + 1.2), [x, z] = at(sAt, u), [x0, z0] = at(sAt - 5, u), [x1, z1] = at(sAt + 5, u);
    if ([[x, z], [x0, z0], [x1, z1]].some(([a, b]) => { const t = siteAt(a, b); return t.kind !== 0 || t.forest > .15; })) continue;
    const f = streetFrame(sAt), o = put('hasa', { length: 9 }, x, z, Math.atan2(-f.e[1], f.e[0]) + Math.PI / 2, 900 + i * 10 + j + (side > 0 ? 5 : 0), 'autumn');
    o.removeFromParent(); g.add(o);
  }
  return g;
}

// The street's life (user 11-26: life before fineness; how it is placed follows games, docs in the comments below).
// Rules taken from them, each with its source:
//   · a thing is always being used by someone: a grill has its cook, a stall its seller, a bench its sitters (Horizon
//     Forbidden West, GDC 2023: the sawmill nobody worked was a failure);
//   · people stand in small groups round one point of interest, not spread evenly (Hitman's crowd groups);
//   · one person, one action, and a clear outline (Team Fortress 2's silhouettes); the action is a slow loop with long
//     pauses (Horizon), here the material's bow (look.js nod);
//   · life that is not people counts too: smoke, cloth, hung persimmons (Mafia III's ambient detail).
// The busiest is round Misawaya and the bend, where the camera looks; toward the ends of the street it thins out.
// Where each group stands is made up [est]; the kinds of thing (negi soba, grilled iwana round a fire, dried persimmons,
// red-felt benches) are what the place is known for.
export const LIFE = [];
function buildLife(put) {
  const r = rng(1202), face = (x, z, tx, tz) => Math.atan2(-(tz - z), tx - x); // (people face +x: turned to look at tx, tz)
  let seed = 500;
  // role: what the person is doing, for a page that lets them move (app/trip-stops/play.js): vendor, cook, queue, sitter,
  // watcher, shopper, walker (in a group along the street) or kid
  const person = (outfit, pose, x, z, tx, tz, role = {}) => { const o = put('person', { outfit, pose }, x, z, face(x, z, tx, tz) + (r() - .5) * .3, seed++); o.userData.role = { outfit, ...role }; LIFE.push({ what: 'person', outfit, x, z }); return o; };
  const yard = (s, side, u) => at(s, side * u); // a point in a front yard, u metres from the street's middle
  // Misawaya: a queue at its door along the yard, a seller bowing at the noren
  { const m = MISAWAYA, [dx, dz] = yard(m.s - 1, -1, OUCHI.front - 1.4), [cx, cz] = yard(m.s, -1, 2); // (out from under the eaves, where the camera sees them)
    person(1, 1, dx, dz, cx, cz, { kind: 'vendor', front: [cx, cz] });
    const slots = Array.from({ length: 6 }, (_, i) => yard(m.s + 1 + i * .9, -1, OUCHI.front - 2.4 - (i % 2) * .5));
    slots.forEach(([x, z], i) => person(i === 3 ? 3 : 2, 0, x, z, dx, dz, { kind: 'queue', slot: i, slots, door: [dx, dz] }));
    const [bx, bz] = yard(m.s - 6, -1, 5.5); put('chaya-bench', { length: 2 }, bx, bz, face(bx, bz, cx, cz) + Math.PI / 2, seed++);
    for (const k of [-.5, .5]) { const [x, z] = yard(m.s - 6 + k, -1, 5.5); person(2, 2, x, z, cx, cz, { kind: 'sitter' }); } }
  // grilled fish round a fire in three yards, a cook bent over it, people watching
  for (const [s, side] of [[95, 1], [240, -1], [320, 1]]) {
    const [gx, gz] = yard(s, side, 5.5); put('fish-grill', { fish: 10 }, gx, gz, 0, seed++); LIFE.push({ what: 'grill', x: gx, z: gz });
    const [cx, cz] = yard(s, side, 7); person(1, 1, cx, cz, gx, gz, { kind: 'cook', at: [gx, gz] });
    for (let i = 0; i < 2 + (s < 250 ? 1 : 0); i++) { const a = r() * 3 + 1.5, [x, z] = [gx + Math.cos(a) * 1.6, gz + Math.sin(a) * 1.6], kid = r() < .25; person(kid ? 3 : 2, 0, x, z, gx, gz, { kind: kid ? 'kid' : 'watcher', at: [gx, gz] }); }
  }
  // stalls in the front yards, each with its seller behind it and now and then a customer before it
  for (const [s, side] of [[60, -1], [150, 1], [185, -1], [215, 1], [275, 1], [300, -1], [360, -1]]) {
    const [x, z] = yard(s, side, 6.2), f = streetFrame(s), ry = Math.atan2(-f.d[1], f.d[0]);
    put('stall', { length: 2.4 }, x, z, ry, seed++); LIFE.push({ what: 'stall', x, z });
    const [px, pz] = yard(s, side, 7.2), [cx, cz] = yard(s, side, 4.6); person(1, 0, px, pz, cx, cz, { kind: 'vendor', front: [cx, cz], stall: s, side });
    if (r() < .6) person(r() < .3 ? 0 : 2, 0, cx, cz, px, pz, { kind: 'shopper', at: [px, pz] });
  }
  // a few small groups along the street, walking up toward the north end (Hitman: groups, not single dots)
  for (const [g, s] of [45, 120, 175, 205, 250, 330, 400].entries()) { const n = 2 + Math.floor(r() * 3), [tx, tz] = at(s + 30, 0);
    for (let i = 0; i < n; i++) { const ds = (r() - .5) * 2, u = (r() - .5) * 4, [x, z] = at(s + ds, u), kid = i > 0 && r() < .25; person(i === 0 && r() < .3 ? 0 : kid ? 3 : 2, 0, x, z, tx, tz, { kind: kid ? 'kid' : 'walker', group: g, s: s + ds, u, leader: i === 0 }); } }
  // at the foot of the Kannon's steps, people turned to look back down the street
  { const [tx, tz] = at(LEN - 120, 0); for (let i = 0; i < 4; i++) { const [x, z] = at(LEN + 8 + r() * 3, (r() - .5) * 5); person(2, 0, x, z, tx, tz, { kind: 'watcher', at: [tx, tz] }); } }
}
// The front yards: banners, standing signs, tables of goods, pots and a round shrub turned red (photos: every house
// on the street is a shop or a soba house, its yard crowded with these; js/assets/props/shopfront.js). Thinner toward
// the street's ends, none where a stall or a grill already stands. Where each thing stands is made up [est].
function buildFronts(put) {
  const r = rng(77); let seed = 900; const busy = (x, z) => LIFE.some(l => l.what !== 'person' && Math.hypot(l.x - x, l.z - z) < 3.2);
  for (const h of HOUSES) {
    const mid = 1 - sstep(140, 240, Math.abs(h.s - 200)); if (r() > .45 + .5 * mid) continue;
    const f = streetFrame(h.s), ry = Math.atan2(h.side * f.e[0], h.side * f.e[1]); // (the things face −z: turned to face the street)
    const thing = (name, params, ds, u, turn = 0) => { const [x, z] = at(h.s + ds, h.side * u); if (busy(x, z)) return; put(name, params, x, z, ry + turn, seed++); };
    const hw = h.w / 2;
    thing('nobori', { colour: Math.floor(r() * 3), height: 2.8 + r() * .8 }, -hw + .6 + r() * .6, 5.2);
    if (r() < .6) thing('nobori', { colour: Math.floor(r() * 3), height: 2.8 + r() * .8 }, -hw + 1.4 + r() * .6, 5.2);
    thing('shop-sign', { dark: r() < .4 ? 1 : 0, height: 1.1 + r() * .5 }, hw * .3 + r(), 5.6, (r() - .5) * .4);
    if (r() < .8) thing('goods-table', { length: 1.2 + r() * .8 }, (r() - .5) * hw, OUCHI.front - .7);
    for (let i = 0; i < 1 + Math.floor(r() * 3); i++) thing('potted-plant', { size: .4 + r() * .3 }, -hw * .2 + i * .7 + r() * .2, OUCHI.front - .25);
    if (r() < .7) thing('shrub', { size: .6 + r() * .4 }, hw - .7, 5.4 + r() * 1.2);
  }
}

// smoke over each grill: a few puffs rising and thinning (as the Hoshitoge farm's chimney)
function buildSmoke() {
  const g = new THREE.Group(), puffs = [], geo = new THREE.IcosahedronGeometry(1, 1);
  for (const o of LIFE.filter(l => l.what === 'grill')) for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#e8e6e0', roughness: 1, transparent: true, opacity: 0, depthWrite: false })); g.add(m);
    puffs.push({ m, x: o.x, z: o.z, y: heightAt(o.x, o.z) + .7, phase: i / 6 }); }
  g.name = 'smoke';
  return { group: g, update(t) { for (const k of puffs) { const u = (t * .11 + k.phase) % 1; k.m.position.set(k.x + u * 1.2 + Math.sin(u * 8 + k.phase * 20) * .15, k.y + u * 4.5, k.z + u * .4); k.m.scale.setScalar(.2 + u * .8); k.m.material.opacity = .45 * Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 1.2; } } };
}

export default {
  id: OUCHI_SCENE.id, anchor: OUCHI_SCENE.lonlat, heading: 0,
  bounds: { radius: OUCHI_SCENE.radius, near: 14, apron: 60 },
  // views for a page that shows the stops (app/trip-stops): the street seen from the south, and Misawaya close
  views: {
    get street() { const [x, z] = at(LEN - 150, 0); return { target: [x, streetY(LEN - 150) + 30, z], distance: 200, tilt: 1.4 }; }, // (low, up the street to the Kannon's hill, the hills behind it filling the top half: the photos' view)
    get misawaya() { const [x, z] = at(MISAWAYA.s, -OUCHI.front + 2); return { target: [x, heightAt(x, z) + 3, z], distance: 58, tilt: 1.18, turn: -.3 }; },
  },
  async build({ signal, season, renderer } = {}) {
    VALLEY = !renderer; const resources = new SceneResources(signal);
    try { return await buildScene(resources, SEASONS.includes(season) ? season : 'autumn'); }
    catch (error) { resources.dispose(); throw error; }
  },
};

async function buildScene(resources, initialSeason) {
  const rest = breather(() => resources.check());
  resources.check();
  const r = rng(20261202), group = new THREE.Group(); group.name = 'ouchijuku'; if (VALLEY) liftShadows(group);
  const materials = []; resources.own(group, { materials });
  const ground = await buildGround(rest); group.add(ground.mesh, buildChannels()); if (ground.backdrop) group.add(ground.backdrop);
  const snow = { value: 0 }, wind = { strength: { value: .65 }, direction: { value: new THREE.Vector2(.8, .6) }, time: { value: 0 } };
  let season = initialSeason, town = buildTown(snow, wind, season); group.add(town); await rest();
  const hasa = town.userData.hasa; group.add(hasa);
  const smoke = buildSmoke(); group.add(smoke.group);
  const trees = await buildTrees(r, rest); group.add(trees.group); materials.push(...trees.materials);
  const eye = new THREE.Vector3(); let focal = 1000; ground.mesh.frustumCulled = false;
  ground.mesh.onBeforeRender = (renderer, scene, camera) => { if (camera.isOrthographicCamera) return;
    group.worldToLocal(eye.copy(camera.position)); focal = renderer.domElement.clientHeight / 2 * camera.projectionMatrix.elements[5]; };
  function setSeason(k) {
    ground.mesh.geometry.attributes.color.array.set(ground.cols[k]); ground.mesh.geometry.attributes.color.needsUpdate = true;
    if (ground.backdrop) { ground.backdrop.geometry.attributes.color.array.set(ground.backdrop.userData.colors[k]); ground.backdrop.geometry.attributes.color.needsUpdate = true; } for (const m of ground.canopies) m.userData.setSeason(k);
    trees.setSeason(k); hasa.visible = k === 2;
  }
  setSeason(SEASONS.indexOf(season));
  return { group, heightAt, staticTransforms: true,
    update(t, env) {
      if (resources.closed) return;
      if (env?.season && env.season !== season && SEASONS.includes(env.season)) { season = env.season; setSeason(SEASONS.indexOf(season)); }
      snow.value = env?.roofSnow ?? 0; wind.time.value = t || 0; smoke.update(t || 0);
      TREE_U.uTime.value = t || 0; TREE_U.uEye.value.copy(eye); TREE_U.uFocalPx.value = focal; if (env?.sunDir) TREE_U.uSunW.value.copy(env.sunDir);
    },
    dispose() { resources.dispose(); } };
}
