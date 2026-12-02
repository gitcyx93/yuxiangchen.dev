// 旧齋藤家別邸 (data/sights.json saito_villa) and 西大畑 round it, close up: the ground, the lot and the villa, built
// piece by piece the way the close-up houses are (piece-kit.js, piece-build.js). The street and the neighbours are in
// nishiohata.js, the drawing and the change from the map's own model in saito-scene.js. No scene or DOM state here.
//
// Where it is. The model of the place stands on its point (139.04027, 37.92592: the official page's, just inside the
// gate on 白壁通). Up close the villa is drawn at the close-up houses' size, a metre of the drawn house being
// SAITO_SCENE.metre map units (piece-houses.js: k ≈ .30–.36 round here): the lot's true 85 × 100 m then covers about
// what the map's model covers at its nearest size (sight-models.js saito_villa, k0 · SPOT_GROW_MIN), so the two forms
// match where they change. The district is typified at that size, not surveyed: a few houses where there are many.
//
// Local frame (u, about a metre of the drawn villa): origin the place's point, +x along 白壁通 toward the east-north-east,
// +z across it toward the south-south-east (古町 lies that way), y up from the map's ground. turn: OpenStreetMap's
// 白壁通 runs at about 28° north of east there.
//   as surveyed (OSM 2026-11, the lot way 351038885, 白壁通, the road up the dune on its west, どっぺり坂 to the west;
//   the city's report on the garden: low ground with the house, the annex and the kura in echelon, lawns round them,
//   the pond dug at the foot of the dune, a waterfall down its slope, the tea house on the height)
//   made up: every size and place inside the lot (the garden is shallower than it is: the map's shore lies close north
//   of it), the neighbours, どっぺり坂's place
//   (it is drawn at the district's west edge, nearer than it is), all the street furniture
import { SWITCH_ON } from './near-scenes.js';
import * as THREE from 'three';
import { rng, vary, mix, wallFrame, slopeFrame, V, TILE, STONES } from './piece-kit.js';
import { buildHouse, layRoof, layRidge, PAL, G } from './piece-build.js';

// ?saito=off: the place stays the map's model at every distance (saito-scene.js)
// (11-18: the villa is now a scene the picture changes over to, scene-switch.js; the scene built into the map is kept
// and comes back with ?scenes=inplace. Off, the place is the map's own model at every distance.)
export const SAITO_ON = !SWITCH_ON && new URLSearchParams(globalThis.location?.search || '').get('saito') !== 'off';
const K = 40, KX = K * Math.cos(37.6 * Math.PI / 180); // (scene.js P: kept here so this file stays free of the scene)
const LONLAT = [139.04027, 37.92592];
const SPOT = [(LONLAT[0] - 138.75) * KX, -(LONLAT[1] - 37.62) * K];
// (a little under the close-up houses' .0030–.0036: the map's shore is close north of the lot, and the lot must stay on land)
const METRE = .0029, TURN = .49;
// local u → map
export const toMap = (x, z) => [SPOT[0] + (x * Math.cos(TURN) + z * Math.sin(TURN)) * METRE, SPOT[1] + (-x * Math.sin(TURN) + z * Math.cos(TURN)) * METRE];
const MIDDLE = [-12, -18], REACH = 98, RIM = 14; // the district's middle and reach, local u; over the last RIM its ground thins out onto the map's
// The scene, for whoever switches between the map's forms (exp/tg7-blend): where it is and how big, in map units.
//   center, radius   the circle the close-up form covers (the district is cut at `edge`)
//   anchor           the place's own point: both forms measure the camera's distance from here
//   swap             camera distances (map units): all close-up nearer than [0], all the map's model beyond [1]
//                    (sight-near.js SIGHT_NEAR.swap, so the place's model changes at the same moment)
//   hole             the circle where the map's own houses, trees and small things are not drawn while the close-up
//                    form shows (on this side of `edge`)
//   edge             a line it does not cross: { point, normal } in map units, nothing on the side normal points to
//                    (beyond 白壁通's far kerb: 古町's blocks are exp/tg7-furumachi's)
//   metre, turn      map units per u, and the local frame's turn (three.js rotation.y)
export const SAITO_SCENE = Object.freeze({
  id: 'saito', spot: 'saito_villa', name: '旧齐藤家别邸・西大畑',
  anchor: SPOT, center: toMap(...MIDDLE), radius: +(REACH * METRE).toFixed(4),
  swap: [2.6, 4.6], hole: { center: toMap(...MIDDLE), radius: +((REACH - 10) * METRE).toFixed(4) },
  edge: { point: toMap(0, 21.5), normal: [+Math.sin(TURN).toFixed(4), +Math.cos(TURN).toFixed(4)] },
  metre: METRE, turn: TURN, local: { middle: MIDDLE, reach: REACH, rim: RIM, edgeZ: 21.5 }
});

// ---------- the ground (local u) ----------
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// The garden's depth. Every place below is written for a lot 69 u deep (the map's shore lies close north of it). A
// scene drawn at true size sets globalThis.SAITO_GARDEN_DEPTH (the lot's real 100 m) before this file is first loaded:
// everything behind the house (z < DEEP_FROM: the slope, the height, the tea house, the neighbours' upper plots) then
// stands that much farther back, the dune's slope as much gentler. `deep`: a place as written → where it stands.
export const GARDEN_DEPTH = +globalThis.SAITO_GARDEN_DEPTH || 69, DEEP_FROM = -25;
const DEEP_K = (GARDEN_DEPTH - 37) / 32;
export const deep = z => z >= DEEP_FROM ? z : DEEP_FROM + (z - DEEP_FROM) * DEEP_K;
export const shallow = z => z >= DEEP_FROM ? z : DEEP_FROM + (z - DEEP_FROM) / DEEP_K;
const deepPts = pts => pts.map(([x, z, ...more]) => [x, deep(z), ...more]);
export const LOT = Object.freeze({ x0: -44, x1: 40, z0: deep(-57), z1: 12 });
export const STREET = Object.freeze({ z0: 12.6, z1: 19.4, y: .72 });       // 白壁通
export const WEST_ROAD = Object.freeze({ x0: -53, x1: -46.5 });            // the road up the dune (OSM: tertiary)
export const DOPPERI = Object.freeze({ x0: -87, x1: -83, z0: -6, z1: -48 }); // どっぺり坂, placed nearer than it is
// 新潟砂丘: low by the street, rising to the north; the garden's slope and its height are the dune's own
export function dune(x, zDeep) {
  const z = shallow(zDeep);
  const rise = 5.6 * smooth(-24.5, -44, z);
  return G + rise + .3 * Math.sin(x * .09 + z * .05) * smooth(-24, -38, z) + .2 * Math.sin(x * .21 - z * .13) * smooth(-30, -50, z);
}
// levelled ground: the plots cut into the dune and held by stone walls (石垣)
export const TERRACES = [
  { id: 'villa', x0: LOT.x0, x1: LOT.x1, z0: -25, z1: LOT.z1, y: G },
  { id: 'tea', x0: -26.5, x1: -17.5, z0: -51, z1: -42.5, y: null },
  { id: 'eastLow', x0: 41.5, x1: 63, z0: -22, z1: 12, y: 1.0 },
  { id: 'eastHigh', x0: 41.5, x1: 63, z0: -58, z1: -34, y: 5.8 },
  { id: 'westLow', x0: -80, x1: -55, z0: -20, z1: 12, y: .95 },
  { id: 'westHigh', x0: -80, x1: -55, z0: -58, z1: -30, y: 6.2 }
].map(t => t.id === 'tea' ? { ...t, z0: deep(-46.75) - 4.25, z1: deep(-46.75) + 4.25 } : { ...t, z0: deep(t.z0), z1: deep(t.z1) }) // (the tea house's own terrace keeps its size)
  .map(t => ({ ...t, y: t.y ?? dune((t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2) }));
const inRect = (t, x, z, pad = 0) => x >= t.x0 - pad && x <= t.x1 + pad && z >= t.z0 - pad && z <= t.z1 + pad;
// the pond (池): dug at the dune's foot north of the house; d < 1 inside
export const POND = Object.freeze({ x: -5, z: -19.2, rx: 16.5, rz: 5.4, water: .55 });
export function pondD(x, z) {
  const dx = (x - POND.x) / POND.rx, dz = (z - POND.z) / POND.rz, a = Math.atan2(dz, dx);
  return Math.hypot(dx, dz) / (1 + .14 * Math.sin(2 * a + 1) + .1 * Math.sin(3 * a + .4) - .08 * Math.cos(5 * a));
}
const roadY = z => Math.max(STREET.y, dune(-50, z) - .25);
export function groundAt(x, z) {
  if (z >= STREET.z0 && z <= SAITO_SCENE.local.edgeZ + .5) return STREET.y;
  if (x >= WEST_ROAD.x0 && x <= WEST_ROAD.x1) return roadY(z);
  const p = pondD(x, z); if (p < 1.15 && inRect(TERRACES[0], x, z)) return p < 1 ? POND.water - .25 - .75 * (1 - p * p) : G - (1.15 - p) * 1.5;
  for (const t of TERRACES) if (inRect(t, x, z)) return t.y;
  return dune(x, z);
}
// the ground as the scene draws it: toward the rim of its circle it comes down onto the map's own ground; alpha, how
// much of it is there (it thins out over the rim, so the circle has no edge)
export function sceneGround(x, z) {
  const d = Math.hypot(x - MIDDLE[0], z - MIDDLE[1]), k = 1 - smooth(REACH - RIM, REACH, d);
  return { y: groundAt(x, z) * smooth(0, 1, Math.min(1, k * 1.6)), alpha: k };
}
// what the ground is made of: lawn, moss, gravel, yard (packed earth), asphalt, dune grass, the pond's bed
export function surfaceAt(x, z) {
  if (z >= STREET.z0 - .4 || (x >= WEST_ROAD.x0 && x <= WEST_ROAD.x1)) return 'asphalt';
  if (x >= DOPPERI.x0 - .8 && x <= DOPPERI.x1 + .8 && z <= DOPPERI.z0 && z >= DOPPERI.z1) return 'yard';
  if (inRect(LOT, x, z)) {
    const p = pondD(x, z); if (p < 1) return 'bed';
    if (FOOTPRINTS.some(f => inRect(f, x, z, .8))) return 'gravel';
    if (PATHS.gravel.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1)) return 'gravel';
    if (z > -25 && p > 1.5) return 'lawn';
    return 'moss';
  }
  for (const t of TERRACES.slice(2)) if (inRect(t, x, z)) return 'yard';
  return 'dune';
}

// ---------- the villa (local u). Footprints: the lot's buildings, x0..x1, z0..z1 ----------
// 主屋: two storeys of the 近代和風, a hip-and-gable roof, glass and paper toward the garden (north), a pent roof all round
// the ground storey; 玄関棟 its porch wing toward the gate; 離れ the annex west of it, a step back (雁行); 渡り廊下 between;
// 南土蔵 by the gate, 北土蔵 at the slope's foot; 松鼓庵 the tea house on the height, 待合 its waiting bench.
const g0 = (x, z) => groundAt(x, z);
const on = (spec) => { const ground = g0(spec.x, spec.z); return { ...spec, ground, top: spec.top + ground - G }; };
export const BUILDINGS = [
  { id: 'main', seed: 11, W: 18, D: 11, nx: 8, nz: 5, x: -6, z: -2, storeys: 2, h1: 3.05, top: 7.4, rise: 2.7, eave: 1.25, over: .9, roof: 'irimoya', h0: .55, style: 'minka',
    sides: { S: ['board', 'window', 'board', 'board', 'window', 'board', 'board', 'window'], E: ['board', 'sashBoard', 'board', 'sashBoard', 'board'], N: ['shoji', 'shoji', 'shoji', 'shoji', 'shoji', 'shoji', 'shoji', 'shoji'], W: ['board', 'shoji', 'shoji', 'shoji', 'board'] },
    upper: { S: ['board', 'sashBoard', 'sashBoard', 'board', 'sashBoard', 'sashBoard', 'board', 'board'], E: ['sashBoard', 'sashBoard', 'board', 'sashBoard', 'sashBoard'], N: ['shoji', 'shoji', 'shoji', 'shoji', 'shoji', 'sashBoard', 'sashBoard', 'sashBoard'], W: ['sashBoard', 'sashBoard', 'board', 'sashBoard', 'sashBoard'] },
    extras: [{ type: 'engawa', side: 'N', from: 0, to: 8, depth: 1.9, pitch: .3, y: 2.8 }, { type: 'pent', side: 'W', from: 0, to: 5, depth: 1.2, pitch: .3, y: 2.8, pad: .1 },
      { type: 'pent', side: 'E', from: 0, to: 5, depth: 1.2, pitch: .3, y: 2.8, pad: .1 }, { type: 'pent', side: 'S', from: 0, to: 8, depth: 1.1, pitch: .3, y: 2.8, pad: .1 }] },
  { id: 'porch', seed: 12, W: 6, D: 5.4, nx: 3, nz: 3, x: 6, z: 1.4, top: 3.7, rise: 2.3, eave: .95, over: .8, roof: 'irimoya', h0: .55, style: 'minka',
    sides: { S: ['half', 'genkan', 'half'], E: ['half', 'window', 'half'], N: ['half', 'half', 'half'], W: 'none' },
    extras: [{ type: 'canopy', side: 'S', from: .7, to: 2.3, depth: 1.5, pitch: .4, y: 2.45, pad: .1 }, { type: 'step', side: 'S', from: 1, to: 2, n: 0 }] },
  { id: 'annex', seed: 13, W: 11, D: 8, nx: 5, nz: 4, x: -27, z: -9, top: 3.45, rise: 2.4, eave: 1.05, over: .8, roof: 'irimoya', h0: .5, style: 'minka',
    sides: { S: ['half', 'window', 'half', 'half', 'window'], E: ['shoji', 'shoji', 'shoji', 'shoji'], N: ['shoji', 'shoji', 'shoji', 'shoji', 'shoji'], W: ['half', 'window', 'half', 'half'] },
    extras: [{ type: 'engawa', side: 'N', from: 0, to: 5, depth: 1.5, pitch: .3, y: 2.3 }, { type: 'engawa', side: 'E', from: 0, to: 4, depth: 1.3, pitch: .3, y: 2.3 }] },
  { id: 'corridor', seed: 17, W: 5.6, D: 2.2, nx: 3, nz: 1, x: -18.2, z: -3.2, top: 2.95, rise: .8, eave: .5, over: .4, h0: .5, style: 'minka',
    sides: { S: ['half', 'window', 'half'], E: 'none', N: ['shoji', 'shoji', 'shoji'], W: 'none' } },
  { id: 'kuraS', seed: 14, W: 5.4, D: 7, nx: 2, nz: 2, x: 30, z: -3, top: 6.3, rise: 2.5, eave: .65, over: .5, rot: Math.PI / 2, style: 'kura', h0: .5, skirt: 1.4,
    sides: { S: ['window'], E: ['plain'], N: ['plain'], W: ['door'] },
    extras: [{ type: 'canopy', side: 'W', from: .3, to: 1.7, depth: .9, pitch: .4, y: 2.6, pad: .1 }, { type: 'step', side: 'W', from: .5, to: 1.5, n: 1 }] },
  { id: 'kuraN', seed: 15, W: 5, D: 6.4, nx: 2, nz: 2, x: -35.5, z: -17, top: 6.0, rise: 2.4, eave: .65, over: .5, style: 'kura', h0: .5, skirt: 1.3,
    sides: { S: ['door'], E: ['window'], N: ['plain'], W: ['window'] },
    extras: [{ type: 'canopy', side: 'S', from: .55, to: 1.45, depth: .9, pitch: .42, y: 2.5, pad: .2 }, { type: 'step', side: 'S', from: .5, to: 1.5, n: 1 }] },
  { id: 'tea', seed: 16, W: 5.2, D: 4.4, nx: 3, nz: 2, x: -22, z: deep(-46.5), top: 2.45, rise: 1.7, eave: .85, over: .6, roof: 'hip', h0: .45, style: 'minka',
    sides: { S: ['shoji', 'shoji', 'half'], E: ['window', 'half'], N: ['half', 'window', 'half'], W: ['half', 'shoji'] },
    extras: [{ type: 'step', side: 'S', from: 0, to: 2, n: 2 }] },
  { id: 'machiai', seed: 18, W: 3.4, D: 2.2, nx: 2, nz: 1, x: 12, z: deep(-48.2), top: 2.3, rise: 1.05, eave: .6, over: .5, h0: .3, style: 'minka',
    sides: { S: ['open', 'open'], E: ['board'], N: ['board', 'board'], W: ['board'] } }
].map(on);
export const FOOTPRINTS = BUILDINGS.map(b => { const t = b.rot ? [b.D, b.W] : [b.W, b.D]; return { id: b.id, x0: b.x - t[0] / 2 - b.eave, x1: b.x + t[0] / 2 + b.eave, z0: b.z - t[1] / 2 - b.eave, z1: b.z + t[1] / 2 + b.eave }; });
export const GATE = Object.freeze({ x: 22, z: LOT.z1, w: 4.6 });
// the garden's ways: gravel (rectangles), stepping stones (飛石, polylines), stone stairs up the slope (x, z0 → z1)
export const PATHS = {
  gravel: [[19.6, -.5, 24.4, 12], [6, 4.2, 24.4, 7.4]],
  stones: [[[-27, -12.6], [-30, -15.7], [-27, -19.2], [-23, -21.6], [-19, -23.8], [-19.5, -26.2]],
    [[-6, -10.1], [-2, -12.2], [4, -13.2], [11, -14.6], [17, -17.1], [19, -21.3], [17, -25.5]],
    [[-16, -9.1], [-19, -11.2], [-22, -12.9]], [[28, -8], [26, -12.2], [21, -15.7]], [[-22, -45.1], [-14, -44.8], [-4, -45.8], [5, -47.5], [10.5, -48.2]]].map(deepPts),
  stairs: [{ x: -19.5, z0: -26, z1: deep(-42.5), w: 1.8 }, { x: 17, z0: -25.5, z1: deep(-45.5), w: 1.6 }]
};
// trees (card trees, near-trees.js): file, place, height in u. Black pines (クロマツ) on the slope and the height and by the
// gate, maples round the pond and up the slope (red in autumn, bare in winter)
export const TREES = [
  ...[[-38, -34.6, 21], [-8, -38.8, 23], [6, -33.9, 19], [26, -39.5, 22], [33, -30.4, 18], [-28, -52.8, 20], [2, -53.5, 22], [30, -52.1, 19], [-12, -50, 17], [-32, -41.6, 19], [37, 6, 15], [-41, 5, 14], [14, -30.4, 16]]
    .map(([x, z, h]) => ({ file: 'tree_pineRoundD', x, z: deep(z), h })),
  ...[[-21, -24.4, 8], [9, -23.4, 7.5], [20, -17.8, 7], [-33, -24.1, 8.5], [-3, -30.4, 8], [22, -32.5, 7.5], [-14, -33.2, 7], [-40, -12.9, 7], [-8, -26.2, 6.5]]
    .map(([x, z, h]) => ({ file: 'tree_plateau', x, z: deep(z), h })),
  ...[[-42, -44.4, 13], [36, -44.4, 12]].map(([x, z, h]) => ({ file: 'tree_detailed', x, z: deep(z), h }))
];
// clipped azaleas (刈込み): mounds that flower in spring; drawn by saito-scene.js in the season's colour
export const SHRUBS = (() => {
  const r = rng(77), out = [];
  const row = (flat, n, s) => { const pts = deepPts(flat); for (let i = 0; i < n; i++) { const t = i / Math.max(1, n - 1), k = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1))), f = t * (pts.length - 1) - k;
    const x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f + r.jit(1), z = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f + r.jit(1); out.push({ x, z, s: s * r.range(.75, 1.2) }); } };
  row([[-34, -26.9], [-20, -28.3], [-6, -27.9], [8, -27.2], [22, -27.6]], 16, 1.5);   // along the slope's foot behind the pond
  row([[-30, -33.9], [-16, -36], [0, -35.3], [12, -37.4], [28, -36]], 12, 1.3);         // up the slope
  row([[-14, -14.3], [-20, -16.4], [-23, -18.5]], 5, 1.1); row([[6, -15.7], [12, -17.1], [16, -19.2]], 5, 1.1);
  row([[-40, 8], [-24, 8.5], [-8, 8.5]], 9, 1.0); row([[30, 8], [36, 2], [36, -8]], 5, 1.0);
  return out;
})();
// shaped garden pines (仕立て松), built piece by piece, with 雪吊り in winter
export const SHAPED = [{ x: -1, z: -11.3, s: 1.15, seed: 1 }, { x: 14, z: -15, s: 1, seed: 2 }, { x: -33, z: -11, s: .9, seed: 3 }, { x: 15.5, z: 6.5, s: 1.05, seed: 4 }, { x: -12, z: 7.5, s: .8, seed: 5 }];

// ---------- the pieces ----------
const T = (x, y, z, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
const GRANITE = '#9d978b', DARKWOOD = '#2c2622', BLACKBOARD = '#26221f', ROPE = '#cdb88a', PINE = ['#33502f', '#3b5a33', '#2e4a2b', '#44613a'];
// a frame along a line on the ground: x from a to b, z out to the right of the way (wallFrame's outward)
const lineFrame = (ax, y, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az); return wallFrame(V(ax, y, az), V(-(bz - az) / L, 0, (bx - ax) / L)); };
// a thing between two points, its y along a → b (piece-kit stuff's box from its foot): a rope, a trunk, a leg
function along(P, stuff, a, b, w, col, o) {
  const d = b.clone().sub(a), L = d.length(), y = d.normalize(), x = Math.abs(y.y) > .95 ? V(1, 0, 0) : V(0, 1, 0).cross(y).normalize(), z = x.clone().cross(y);
  P.put(stuff, new THREE.Matrix4().makeBasis(x, y, z).setPosition(a), [0, L / 2, 0], [w, L, w], col, null, o);
}

// 黒板塀: a stone footing, posts, black boards with battens, a tiled coping. f: x along, z toward the outside; the run is
// laid in bays, each standing on the ground at its middle (on the slope they step up, the footing taking the rise)
export function blackFence(P, pts, h, r, { gaps = [], ground = groundAt } = {}) {
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 1.8)), w = L / n;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, xa = ax + (bx - ax) * t0, za = az + (bz - az) * t0, xb = ax + (bx - ax) * t1, zb = az + (bz - az) * t1;
      if (gaps.some(([gx, gz, gr]) => Math.hypot((xa + xb) / 2 - gx, (za + zb) / 2 - gz) < gr)) continue;
      const lo = Math.min(ground(xa, za), ground(xb, zb), ground((xa + xb) / 2, (za + zb) / 2)), hi = Math.max(ground(xa, za), ground(xb, zb)), y = lo + .02;
      const f = lineFrame(xa, y, za, xb, zb), base = .3 + (hi - lo);
      P.put('cut', f, [w / 2, base / 2 - .35, 0], [w + .03, base + .7, .34], vary(GRANITE, r, .06, .05));
      const y0 = base, hh = h - .3;
      P.put('timber', f, [0, y0 + hh / 2, -.03], [.14, hh, .14], vary(DARKWOOD, r, .05));
      const k2 = Math.max(2, Math.round(w / .24)), bw = w / k2;
      for (let j = 0; j < k2; j++) P.put('board', f, [(j + .5) * bw, y0 + .05 + (hh - .2) / 2, .03], [bw - .008, hh - .2 - r() * .02, .025], vary(BLACKBOARD, r, .08, .06), [0, 0, r.jit(.004)], { tier: 'near' });
      P.put('board', f, [w / 2, y0 + .05 + (hh - .2) / 2, .03], [w, hh - .2, .03], vary(BLACKBOARD, r, .04), null, { tier: 'mid' });
      for (let j = 1; j < Math.round(w / .45); j++) P.put('lath', f, [j * w / Math.round(w / .45), y0 + hh / 2, .055], [.035, hh - .25, .03], vary(DARKWOOD, r, .05), null, { tier: 'near' });
      for (const yy of [y0 + .12, y0 + hh - .1]) P.put('timber', f, [w / 2, yy, .05], [w, .07, .04], vary(DARKWOOD, r, .05));
      // the coping: a capping rail, a course of eave tiles each way, a half-round ridge, snow on it in winter
      const yc = y0 + hh;
      P.put('timber', f, [w / 2, yc + .03, 0], [w + .02, .08, .3], vary(DARKWOOD, r, .05));
      const nt = Math.max(1, Math.round(w / TILE.ew));
      for (const s of [1, -1]) for (let j = 0; j < nt; j++) P.put('tileEave', f, [(j + .5) * w / nt, yc + .1, s * .14], [w / nt / TILE.ew, .9, .75], vary(PAL.tile, r, .05, .05), s > 0 ? [.42, 0, 0] : [.42, Math.PI, 0], { tier: 'near' });
      P.put('tileBox', f, [w / 2, yc + .1, 0], [w, .08, .5], vary(PAL.tile, r, .04), null, { tier: 'mid' });
      P.put('cap', f, [w / 2, yc + .14, 0], [w + .01, .13, .14], vary(PAL.tileDark, r, .05));
      P.put('snow', f, [w / 2, yc + .2, 0], [w - .05, .22, .44], '#f4f7fb');
      P.put('proxy', f, [w / 2, y0 + hh / 2, 0], [w, hh + .3, .12], '#000');
    }
  }
}
// 白壁: the villa's street wall. A granite plinth in cut blocks, white plaster in panels between slightly proud piers,
// a tiled coping each way, and before it the low black railing (駒寄せ) of the photographs
export function whiteWall(P, pts, h, r, { gaps = [] } = {}) {
  const white = () => vary('#eeebe3', r, .015, .02);
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 3.6)), w = L / n;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, xa = ax + (bx - ax) * t0, za = az + (bz - az) * t0, xb = ax + (bx - ax) * t1, zb = az + (bz - az) * t1;
      if (gaps.some(([gx, gz, gr]) => Math.hypot((xa + xb) / 2 - gx, (za + zb) / 2 - gz) < gr)) continue;
      const y = Math.min(groundAt(xa, za), groundAt(xb, zb)), f = lineFrame(xa, y, za, xb, zb), plinth = .55;
      for (let x = 0; x < w - .05;) { const bw = Math.min(r.range(.8, 1.2), w - x); P.put('cut', f, [x + bw / 2, plinth / 2 - .2, .02], [bw - .02, plinth + .4, .46], vary('#b9b3a6', r, .05, .04)); x += bw; }
      P.put('plaster', f, [w / 2, plinth + (h - plinth) / 2, 0], [w, h - plinth, .34], white());
      P.put('plaster', f, [0, plinth + (h - plinth) / 2, .03], [.42, h - plinth, .4], white());
      P.put('dark', f, [w / 2, h - .12, .18], [w, .16, .02], '#7a776f'); // the coping's shadow line
      const nt = Math.max(1, Math.round(w / TILE.ew));
      for (const s of [1, -1]) for (let j = 0; j < nt; j++) P.put('tileEave', f, [(j + .5) * w / nt, h + .08, s * .2], [w / nt / TILE.ew, 1, .9], vary(PAL.tile, r, .05, .05), s > 0 ? [.4, 0, 0] : [.4, Math.PI, 0], { tier: 'near' });
      P.put('tileBox', f, [w / 2, h + .08, 0], [w, .08, .62], vary(PAL.tile, r, .04), null, { tier: 'mid' });
      P.put('cap', f, [w / 2, h + .14, 0], [w + .01, .15, .17], vary(PAL.tileDark, r, .05));
      P.put('snow', f, [w / 2, h + .22, 0], [w - .05, .24, .55], '#f4f7fb');
      P.put('proxy', f, [w / 2, h / 2, 0], [w, h, .34], '#000');
      // 駒寄せ: posts and two rails a stride before the wall
      for (let x = .4; x < w; x += .45) P.put('timber', f, [x, .5, .75], [.07, .9, .07], vary('#1f1d1c', r, .05), null, { tier: 'near' });
      for (const yy of [.3, .85]) P.put('timber', f, [w / 2, yy, .75], [w, .06, .06], vary('#1f1d1c', r, .05));
    }
  }
}
// the main house's upper veranda toward the garden: a rail on posts with round-holed panels (the photographs' 丸窓 balusters)
function balcony(P, b, r) {
  const y = b.ground + b.h0 + .14 + b.h1 + .1, z = b.z - b.D / 2 - .25, x0 = b.x - b.W / 2 + .3, x1 = b.x - b.W / 2 + b.W * 5 / 8, f = T(0, y, z), wood = () => vary('#6b4a33', r, .06);
  P.put('board', f, [(x0 + x1) / 2, 0, 0], [x1 - x0, .08, .5], wood());
  for (const yy of [.32, .82]) P.put('timber', f, [(x0 + x1) / 2, yy, -.05], [x1 - x0, .07, .08], wood());
  for (let x = x0; x <= x1 + .01; x += .3) { P.put('board', f, [x, .57, -.05], [.26, .42, .03], wood(), null, { tier: 'near' }); P.put('dark', f, [x, .57, -.03], [.12, .12, .03], '#2b2018', null, { tier: 'near' }); }
  for (let x = x0; x <= x1 + .01; x += (x1 - x0) / 4) P.put('timber', f, [x, .45, -.05], [.1, .95, .1], wood());
}
// 石垣: a retaining wall of rough granite in courses, leaning back, a cut coping; f: x along, z out of the face,
// y = 0 its foot, h high
export function stoneWall(P, f, len, h, r, { moss = .2 } = {}) {
  const rows = Math.max(1, Math.round(h / .55)), rh = h / rows;
  for (let j = 0; j < rows; j++) {
    const back = (rows - 1 - j) * .06 - j * .02; let x = -(j % 2) * .35;
    while (x < len) { const w = Math.min(r.range(.55, 1.05), len - Math.max(0, x)), xa = Math.max(0, x); if (w > .12) {
      const col = r() < moss ? mix(GRANITE, PAL.stoneMoss, r.range(.3, .7)) : vary(r() < .3 ? '#8f8a7e' : GRANITE, r, .1, .07, .02);
      P.put('stone', f, [xa + w / 2, j * rh + rh / 2, .12 + back + r.jit(.03)], [w * 1.04, rh * 1.08, .5], col, [r() < .5 ? 0 : Math.PI, r.jit(.08), r() < .5 ? 0 : Math.PI], { tier: 'near' }); }
      x += w; }
  }
  P.put('cut', f, [len / 2, h / 2, .1], [len, h, .42], vary(GRANITE, r, .04), null, { tier: 'mid' });
  P.put('cut', f, [len / 2, h + .06, .05], [len + .05, .16, .55], vary('#a8a296', r, .04));
  P.put('proxy', f, [len / 2, h / 2, -.2], [len, h, .4], '#000');
}
// the stone walls a terrace needs: on each side, where the ground beyond lies more than a little higher or lower
export function terraceWalls(P, t, r, skip = () => false) {
  const sides = [[t.x0, t.z1, t.x1, t.z1], [t.x1, t.z1, t.x1, t.z0], [t.x1, t.z0, t.x0, t.z0], [t.x0, t.z0, t.x0, t.z1]]; // (outward: +z, +x, -z, -x)
  for (const [ax, az, bx, bz] of sides) {
    const L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L, n = Math.ceil(L / 3);
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, xm = ax + (bx - ax) * (t0 + t1) / 2, zm = az + (bz - az) * (t0 + t1) / 2; if (skip(xm, zm)) continue;
      const out = groundAt(xm + nx * 1.2, zm + nz * 1.2), dh = t.y - out; if (Math.abs(dh) < .35) continue;
      const xa = ax + (bx - ax) * t0, za = az + (bz - az) * t0, xb = ax + (bx - ax) * t1, zb = az + (bz - az) * t1;
      if (dh > 0) stoneWall(P, lineFrame(xa + nx * .3, out - .2, za + nz * .3, xb + nx * .3, zb + nz * .3), L / n, dh + .2, r); // holding the terrace up
      else stoneWall(P, lineFrame(xb - nx * .3, t.y - .2, zb - nz * .3, xa - nx * .3, za - nz * .3), L / n, -dh + .2, r); // holding the dune back
    }
  }
}
// 薬医門: the main gate, two great posts and two lesser behind, a beam, a tiled gable roof, its leaves open inward
function mainGate(P, x, z, w, r) {
  const y = groundAt(x, z - 1), f = T(x, y, z), post = () => vary(DARKWOOD, r, .05), top = 3.1;
  for (const s of [-1, 1]) { P.put('timber', f, [s * w / 2, top / 2, .2], [.32, top, .3], post()); P.put('timber', f, [s * w / 2, (top - .4) / 2, -1.3], [.2, top - .4, .2], post());
    P.put('cut', f, [s * w / 2, .05, .2], [.55, .2, .5], vary(GRANITE, r, .05)); P.put('timber', f, [s * w / 2, top - .55, -.55], [.14, .14, 1.7], post());
    P.put('board', T(x + s * (w / 2 - .12), y, z - .15, s * -1.25), [-s * w / 4, 1.35, 0], [w / 2 - .2, 2.5, .08], vary('#3a2e25', r, .05)); }
  P.put('timber', f, [0, top - .15, .2], [w + 1.2, .34, .26], post());
  P.put('board', f, [0, top - .6, .27], [.7, .35, .04], vary('#4b3a2a', r, .05)); // the name board
  for (const s of [-1, 1]) { // a plastered bay either side of the opening, boarded below, as the photographs show
    P.put('plaster', f, [s * (w / 2 + .85), 1.9, .1], [1.4, 1.5, .2], vary('#eeebe3', r, .015)); P.put('board', f, [s * (w / 2 + .85), .62, .12], [1.4, 1.05, .14], vary('#4a3527', r, .05));
    P.put('timber', f, [s * (w / 2 + 1.6), top / 2, .1], [.22, top, .24], post()); }
  const Wr = w + 2.4, p = .52, L = 1.85, ridgeY = top + .95, zc = -.5;
  for (const d of [1, -1]) layRoof(P, f.clone().multiply(slopeFrame(V(-d * Wr / 2, ridgeY, zc), V(0, 0, d), p)), () => [0, Wr], L, r,
    { rafters: true, barges: [{ side: -1, z0: 0, z1: L }, { side: 1, z0: 0, z1: L }] });
  layRidge(P, f.clone().multiply(T(-Wr / 2 + .05, ridgeY + .03, zc)), Wr - .1, r, { courses: 2, scale: .8 });
  P.put('stone', f, [0, .02, 1.6], [2.4, .16, 1.4], vary(GRANITE, r, .05)); // the step stone at the street
}
// 石灯籠. kind 'kasuga' (tall, on a post) or 'yukimi' (low, three legs, a wide hat); s its size
export function lantern(P, x, z, kind, s, r) {
  const y = groundAt(x, z), f = T(x, y, z, r() * 6.28).multiply(new THREE.Matrix4().makeScale(s, s, s)), c = () => vary(GRANITE, r, .05, .04), moss = () => mix(GRANITE, PAL.stoneMoss, r.range(.15, .5));
  if (kind === 'yukimi') {
    for (let i = 0; i < 3; i++) { const a = i * 2.094; along(P, 'cut', V(Math.cos(a) * .55, -.1, Math.sin(a) * .55).applyMatrix4(f), V(Math.cos(a) * .3, .62, Math.sin(a) * .3).applyMatrix4(f), .13 * s, c()); }
    P.put('cut', f, [0, .66, 0], [.7, .1, .7], c()); P.put('cut', f, [0, .76, 0], [.48, .4, .48], c());
    for (const a of [0, Math.PI / 2]) { P.put('paper', f, [0, .95, 0], [.3, .22, .5], '#efe2c4', [0, a, 0]); }
    for (let i = 0; i < 6; i++) P.put('cut', f, [0, 1.2, 0], [1.45, .1, .62], i % 2 ? moss() : c(), [0, i * Math.PI / 6, -.0]);
    P.put('stone', f, [0, 1.25, 0], [1.3, .22, 1.3], moss()); P.put('stone', f, [0, 1.42, 0], [.22, .26, .22], c());
    return;
  }
  P.put('cut', f, [0, .1, 0], [.8, .2, .8], c()); P.put('cut', f, [0, .26, 0], [.5, .14, .5], c());
  for (const a of [0, Math.PI / 3, 2 * Math.PI / 3]) P.put('cut', f, [0, .95, 0], [.22, 1.3, .13], c(), [0, a, 0]);
  P.put('cut', f, [0, 1.62, 0], [.62, .16, .62], c());
  P.put('cut', f, [0, 1.95, 0], [.5, .5, .5], c());
  for (const a of [0, Math.PI / 2]) P.put('paper', f, [0, 1.98, 0], [.24, .26, .52], '#efe2c4', [0, a, 0]);
  for (let i = 0; i < 3; i++) P.put('cut', f, [0, 2.26 + i * .05, 0], [.98 - i * .2, .1, .98 - i * .2], i ? c() : moss(), [0, i * .52, 0]);
  P.put('stone', f, [0, 2.48, 0], [.2, .26, .2], c());
}
// a garden rock (庭石); flat for a stepping stone
export const rock = (P, x, z, w, h, r, { sink = .35, col = null, ry = r() * 6.28 } = {}) =>
  P.put(r.pick(STONES), T(x, groundAt(x, z), z), [0, h * (.5 - sink), 0], [w, h, w * r.range(.65, 1)], col || (r() < .3 ? mix(GRANITE, PAL.stoneMoss, r.range(.2, .6)) : vary(r() < .4 ? '#8e8a82' : '#a39d90', r, .1, .08, .02)), [r.jit(.08), ry, r.jit(.08)]);
// 飛石: stones a stride apart along a way
function steppingStones(P, pts, r) {
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / .95));
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, side = (i % 2 ? .18 : -.18), x = ax + (bx - ax) * t + side * -(bz - az) / L, z = az + (bz - az) * t + side * (bx - ax) / L;
      if (pondD(x, z) < 1.05) continue; rock(P, x, z, r.range(.6, .82), .2, r, { sink: .3 }); }
  }
}
// stone stairs up the slope: a tread of cut stone at each rise, set into the dune
function stairs(P, { x, z0, z1, w }, r) {
  const y0 = groundAt(x, z0), y1 = groundAt(x, z1), n = Math.max(2, Math.round((y1 - y0) / .2)), dz = (z1 - z0) / n;
  for (let i = 0; i < n; i++) { const z = z0 + (i + .5) * dz, y = y0 + (y1 - y0) * (i + 1) / n;
    P.put('cut', T(x + r.jit(.08), y, z), [0, -.25, 0], [w + r.jit(.1), .5, Math.abs(dz) + .08], vary(r() < .25 ? mix(GRANITE, PAL.stoneMoss, .4) : GRANITE, r, .06), [0, r.jit(.03), 0]);
    if (i % 3 === 0) for (const s of [-1, 1]) rock(P, x + s * (w / 2 + .45), z, r.range(.5, .8), .4, r); }
}
// the pond's edge: stones all round, larger ones where it turns, a stone bridge over its waist, an island rock
function pondEdge(P, r) {
  const N = 110;
  for (let i = 0; i < N; i++) {
    const a = i / N * 6.283, dx = Math.cos(a), dz = Math.sin(a); let lo = .5, hi = 1.6;
    for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (pondD(POND.x + dx * POND.rx * m, POND.z + dz * POND.rz * m) < 1) lo = m; else hi = m; }
    const x = POND.x + dx * POND.rx * lo, z = POND.z + dz * POND.rz * lo, big = r() < .12;
    P.put(r.pick(STONES), T(x, POND.water - .1, z), [0, 0, 0], big ? [1.6, .9, 1.2] : [r.range(.7, 1.1), r.range(.35, .55), r.range(.6, .9)],
      r() < .3 ? mix(GRANITE, PAL.stoneMoss, r.range(.3, .7)) : vary('#8f8a80', r, .1, .08), [r.jit(.1), r() * 6.28, r.jit(.1)]);
  }
  // a slab bridge (石橋) of two stones over the pond's waist, east of its middle
  const bx = POND.x + 5.5, bz0 = POND.z - POND.rz * .78, bz1 = POND.z + POND.rz * .78, L = bz1 - bz0;
  for (const [a, b] of [[bz0 - .6, bz0 + L / 2 + .1], [bz0 + L / 2 - .1, bz1 + .6]]) P.put('cut', T(bx, POND.water + .32, (a + b) / 2, .06), [0, 0, 0], [1.25, .3, b - a], vary('#a39d90', r, .05));
  for (const z of [bz0 + L / 2]) P.put('cut', T(bx, POND.water - .3, z), [0, 0, 0], [.6, 1.1, .6], vary(GRANITE, r, .05));
  for (const [x, z, w] of [[POND.x - 6, POND.z - .6, 2.6], [POND.x - 4.6, POND.z + .8, 1.2]]) P.put('stone', T(x, POND.water - .4, z), [0, 0, 0], [w, w * .7, w * .8], vary('#7f7b72', r, .08), [0, r() * 6, 0]);
}
// 大滝: a fall down the slope into the pond's north edge, stones stacked either side, the water white where it falls
function waterfall(P, r) {
  const x = -11, top = deep(-29.5), foot = POND.z - POND.rz * .85, yTop = groundAt(x, top) + .4, yFoot = POND.water;
  for (let i = 0; i < 14; i++) { const t = i / 13, z = top + (foot - top) * t, y = yTop + (yFoot - yTop) * t;
    for (const s of [-1, 1]) P.put('stone', T(x + s * r.range(1.1, 1.8), y - .2, z), [0, 0, 0], [r.range(1.1, 1.9), r.range(.7, 1.3), r.range(1, 1.6)], r() < .4 ? mix(GRANITE, PAL.stoneMoss, .5) : vary('#7d7970', r, .1), [r.jit(.2), r() * 6, r.jit(.2)]); }
  const steps = [[top, yTop], [top + (foot - top) * .45, yTop - (yTop - yFoot) * .3], [foot + 1.2, yTop - (yTop - yFoot) * .55]];
  steps.forEach(([z, y], i) => {
    const next = steps[i + 1] || [foot, yFoot];
    P.put('cut', T(x, y - .25, (z + next[0]) / 2), [0, 0, 0], [1.4, .35, Math.abs(next[0] - z) + .2], vary('#6f6b62', r, .06)); // the bed
    P.put('pane', T(x, y - .05, (z + next[0]) / 2), [0, 0, 0], [1.05, .06, Math.abs(next[0] - z)], '#a9c6cc'); // the running water
    along(P, 'pane', V(x, next[1] - .05, next[0] - .05), V(x, y - .02, next[0] - .05), 1.0, '#e9f3f4'); // the fall at its lip
  });
  P.put('stone', T(x, yTop + .3, top - 1), [0, 0, 0], [2.4, 1.6, 1.8], vary('#77736b', r, .08), [0, .7, 0]);
}
// 仕立て松: a pine pruned for the garden. A trunk that leans and turns back, limbs out to flat clipped pads of needles
// in tiers, the pads dark and shaggy; in winter a mast with straw ropes from its top to the pads (雪吊り), and snow on
// the pads. The ropes and the snow are 'snow' pieces: they grow with the winter's snow (piece-material.js).
export function shapedPine(P, x, z, s, seed) {
  const r = rng(900 + seed), y = groundAt(x, z), lean = r() * 6.28, turn = r.range(.3, .55) * s, H = 5.2 * s;
  const trunk = [V(x, y, z)];
  for (let i = 1; i <= 5; i++) { const t = i / 5, bend = Math.sin(t * 2.6) * turn * 2.2; trunk.push(V(x + Math.cos(lean) * bend + r.jit(.15), y + H * t, z + Math.sin(lean) * bend + r.jit(.15))); }
  const bark = () => vary('#4c3b30', r, .08, .05);
  for (let i = 0; i < 5; i++) along(P, 'timber', trunk[i], trunk[i + 1], (.42 - i * .06) * s, bark());
  const pads = [], tiers = [[.38, 2.6], [.55, 2.2], [.72, 1.8], [.86, 1.5], [1.0, 1.15]];
  tiers.forEach(([t, reach], k) => {
    const at = trunk[Math.min(5, Math.round(t * 5))].clone().lerp(trunk[Math.min(5, Math.ceil(t * 5))], .5), arms = k === 4 ? 1 : r() < .5 ? 2 : 1;
    for (let j = 0; j < arms; j++) {
      const a = lean + (j ? Math.PI * r.range(.7, 1.3) : r.jit(1.2)) + k * 1.9, d = k === 4 ? 0 : reach * s * r.range(.85, 1.15);
      const c = V(at.x + Math.cos(a) * d, at.y + r.range(-.1, .25) * s, at.z + Math.sin(a) * d);
      if (d) along(P, 'timber', at, c, .16 * s, bark());
      pads.push({ c, w: (1.5 - k * .12) * s * r.range(.9, 1.15) });
    }
  });
  for (const { c, w } of pads) {
    const n = Math.round(9 + w * 4);
    for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * w * .75;
      P.put('leaf', null, [c.x + Math.cos(a) * d, c.y + r.range(-.05, .2) * s + (1 - d / w) * .2 * s, c.z + Math.sin(a) * d], [r.range(.55, .85) * s, r.range(.26, .38) * s, r.range(.5, .8) * s], vary(r.pick(PINE), r, .08, .08, .015), [r.jit(.25), r() * 6, r.jit(.25)]); }
    P.put('leaf', null, [c.x, c.y + .05 * s, c.z], [w * 1.7, .42 * s, w * 1.5], vary(PINE[0], r, .05), [0, r() * 6, 0], { tier: 'mid' });
    P.put('snow', null, [c.x, c.y + .22 * s, c.z], [w * 1.25, .3 * s, w * 1.1], '#f4f7fb', [0, r() * 6, 0]);
    P.put('proxy', null, [c.x, c.y, c.z], [w * 1.6, .4 * s, w * 1.4], '#000');
  }
  // 雪吊り: the mast stands from the trunk's foot to above the crown; ropes fall from its top to the pads' rims
  const mastTop = V(x, y + H + 2.4 * s, z);
  P.put('snow', T(x + .25, y, z), [0, (H + 2.4 * s) / 2, 0], [.09, H + 2.4 * s, .09], '#b9a77c');
  for (const { c, w } of pads) for (let i = 0; i < 4; i++) { const a = i * 1.571 + r() * .5, end = V(c.x + Math.cos(a) * w * .8, c.y + .1, c.z + Math.sin(a) * w * .8);
    along(P, 'snow', end, mastTop, .035, ROPE); }
}

// all of the villa's pieces, into P (a PieceRecorder), in local u
// pines: the clipped garden pines built of pieces (false where the scene plants its own trees there: scenes/niigata-town.js)
export function buildVilla(P, { pines = true } = {}) {
  const r = rng(4021);
  for (const b of BUILDINGS) buildHouse(P, b);
  mainGate(P, GATE.x, GATE.z, GATE.w, r);
  balcony(P, BUILDINGS[0], r);
  const { x0, x1, z0, z1 } = LOT;
  whiteWall(P, [[x0, z1], [x1, z1]], 2.6, r, { gaps: [[GATE.x, GATE.z, GATE.w / 2 + 1.6]] });       // along 白壁通: the white wall the street is named for
  blackFence(P, [[x1, z1], [x1, z0]], 2.1, r); blackFence(P, [[x0, z0], [x0, z1]], 2.1, r);            // east, west (up the dune road)
  blackFence(P, [[x1, z0], [x0, z0]], 1.7, r);                                                         // along the dune's top
  pondEdge(P, r); waterfall(P, r);
  for (const pts of PATHS.stones) steppingStones(P, pts, r);
  for (const s of PATHS.stairs) stairs(P, s, r);
  // the approach from the gate: a paved way (延段) of cut stones set in the gravel
  for (let z = 10.5; z > 5; z -= .85) for (let k = 0; k < 2; k++) P.put('cut', T(22 + (k - .5) * 1.1 + r.jit(.1), G, z + r.jit(.1)), [0, .03, 0], [r.range(.8, 1.05), .14, .72], vary('#a49e92', r, .06), [0, r.jit(.05), 0]);
  for (let x = 20.5; x > 9; x -= .9) P.put('cut', T(x, G, 5.8 + r.jit(.1)), [0, .03, 0], [.78, .14, r.range(1.3, 1.7)], vary('#a49e92', r, .06), [0, r.jit(.05), 0]);
  // the lanterns: a snow-viewing lantern on the pond's edge, tall ones by the ways and the tea house
  lantern(P, 4.5, -13.2, 'yukimi', 1.15, r); lantern(P, -23, -18, 'kasuga', .95, r); lantern(P, 18, 3.4, 'kasuga', 1, r);
  lantern(P, -15.5, deep(-43.5), 'kasuga', .8, r); lantern(P, 19.5, -23, 'yukimi', .85, r);
  // rocks: the slope's great stones, a few on the lawn's edge and by the kura
  for (const [x, z, w] of [[-26, -30.4, 2.4], [-10, -34.6, 1.8], [4, -29.3, 2.1], [24, -29, 2.6], [30, -36, 1.9], [-36, -37.4, 2.2], [-4, -40.9, 1.6], [10, -43, 1.7], [-30, -23.8, 1.5], [26, -20.6, 1.3], [-12, -13.9, 1.1], [-38, -24.8, 1.6]])
    rock(P, x, deep(z), w, w * .6, r);
  // the water basin (蹲踞) at the tea house: a stone bowl, the stones round it, a bamboo spout
  { const x = -17.5, z = deep(-48.5), y = groundAt(x, z); rock(P, x, z, 1, .55, r, { sink: .2 }); P.put('pane', T(x, y + .38, z), [0, 0, 0], [.4, .04, .4], '#3d5658');
    for (const [dx, dz] of [[-.9, .6], [.9, .5], [0, 1.1]]) rock(P, x + dx, z + dz, .6, .3, r); along(P, 'lath', V(x + .9, y + .2, z - .9), V(x + .3, y + .62, z - .2), .07, '#8a8a4e'); }
  if (pines) for (const t of SHAPED) shapedPine(P, t.x, t.z, t.s, t.seed);
  return P;
}
