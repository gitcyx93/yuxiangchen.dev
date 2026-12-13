// 西大畑 round 旧齋藤家別邸, close up (saito-villa.js has the frame, the ground and the villa): 白壁通 in front of the
// villa, the road up the dune on its west, the old merchants' houses either side behind black board fences on stone
// walls, the dune's pines, どっぺり坂's steps. Typified at the close-up houses' size: a few houses for the many there are.
// As surveyed (OpenStreetMap, 2026-11): 白壁通 and the road up the dune and their directions, どっぺり坂 west of the villa
// as a stair up the dune. Made up: every house, the lane along the dune's top, the street's furniture, どっぺり坂's
// exact place (nearer the villa than it is: the district is drawn larger than life). No scene or DOM state here.
import * as THREE from 'three';
import { rng, vary, mix, V } from './piece-kit.js';
import { buildHouse, PAL, G } from './piece-build.js';
import { groundAt, dune, TERRACES, STREET, WEST_ROAD, DOPPERI, LOT, blackFence, stoneWall, terraceWalls, lantern, rock, shapedPine, deep } from './saito-villa.js';

const T = (x, y, z, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
const terrace = id => TERRACES.find(t => t.id === id);
const on = (spec0) => { const spec = { ...spec0, z: deep(spec0.z) }, ground = groundAt(spec.x, spec.z); return { ...spec, ground, top: spec.top + ground - G }; }; // (deep: saito-villa.js, the garden's depth)
// the neighbours: old merchants' and doctors' houses of the Taishō and early Shōwa years, two storeys under hip or
// hip-and-gable roofs of grey tile, plaster above boards; kura behind; small houses on the dune's top
export const HOUSES = [
  // east of the villa: a two-storey house by the street, its kura behind, a second house up on the terrace
  { seed: 31, W: 12, D: 8.5, nx: 6, nz: 4, x: 52, z: -3, storeys: 2, h1: 2.9, top: 6.9, rise: 2.3, eave: 1, over: .8, roof: 'hip', h0: .5, style: 'minka',
    sides: { S: ['half', 'window', 'half', 'genkan', 'half', 'window'], E: ['half', 'half', 'window', 'half'], N: ['shoji', 'shoji', 'half', 'shoji', 'shoji', 'half'], W: ['half', 'window', 'half', 'half'] },
    upper: { S: ['plaster', 'sash', 'plaster', 'sash', 'sash', 'plaster'], E: ['plaster', 'sash', 'plaster', 'plaster'], N: ['sash', 'sash', 'plaster', 'sash', 'sash', 'plaster'], W: ['plaster', 'sash', 'sash', 'plaster'] },
    extras: [{ type: 'pent', side: 'S', from: 0, to: 6, depth: 1.1, pitch: .3, y: 2.7, pad: .1 }, { type: 'step', side: 'S', from: 3, to: 4, n: 1 }] },
  { seed: 32, W: 4.6, D: 6, nx: 2, nz: 2, x: 57, z: -14, top: 5.4, rise: 2.3, eave: .6, over: .5, style: 'kura', h0: .45, skirt: 1.3,
    sides: { S: ['door'], E: ['window'], N: ['plain'], W: ['window'] }, extras: [{ type: 'canopy', side: 'S', from: .55, to: 1.45, depth: .8, pitch: .42, y: 2.4, pad: .2 }] },
  { seed: 33, W: 10, D: 7, nx: 5, nz: 3, x: 53, z: -45, top: 3.4, rise: 2.4, eave: .95, over: .7, roof: 'irimoya', h0: .5, style: 'minka',
    sides: { S: ['shoji', 'shoji', 'half', 'genkan', 'half'], E: ['half', 'window', 'half'], N: ['half', 'window', 'half', 'half', 'window'], W: ['half', 'half', 'window'] },
    extras: [{ type: 'engawa', side: 'S', from: 0, to: 2, depth: 1.4, pitch: .3, y: 2.2 }] },
  // west, across the road up the dune: a house by the street with a pent-roofed front, and one up on its stone terrace
  { seed: 34, W: 11, D: 8, nx: 5, nz: 4, x: -67, z: -4, storeys: 2, h1: 2.8, top: 6.6, rise: 2.0, eave: .95, over: .75, roof: 'irimoya', h0: .45, style: 'minka',
    sides: { S: ['window', 'half', 'genkan', 'half', 'window'], E: ['half', 'window', 'half', 'half'], N: ['half', 'shoji', 'shoji', 'half', 'half'], W: ['half', 'half', 'window', 'half'] },
    upper: { S: ['sash', 'plaster', 'sash', 'sash', 'plaster'], E: ['plaster', 'sash', 'plaster', 'plaster'], N: ['sash', 'plaster', 'sash', 'sash', 'plaster'], W: ['plaster', 'sash', 'plaster', 'plaster'] },
    extras: [{ type: 'pent', side: 'S', from: 0, to: 5, depth: 1, pitch: .3, y: 2.6, pad: .1 }, { type: 'step', side: 'S', from: 2, to: 3, n: 1 }] },
  { seed: 35, W: 10, D: 7.5, nx: 5, nz: 3, x: -68, z: -44, top: 3.5, rise: 2.4, eave: 1, over: .7, roof: 'hip', h0: .5, style: 'minka',
    sides: { S: ['half', 'shoji', 'shoji', 'shoji', 'half'], E: ['half', 'window', 'half'], N: ['half', 'window', 'half', 'half', 'window'], W: ['window', 'half', 'half'] },
    extras: [{ type: 'engawa', side: 'S', from: 1, to: 4, depth: 1.4, pitch: .3, y: 2.25 }] }
].map(on);
// the district's trees (near-trees.js card trees): black pines on the dune (the old sand-break wood, 砂防林) and in the
// gardens, a zelkova and a cherry, persimmons in the yards
export const TREES = [
  ...[[-60, -62, 20], [-46, -60, 19], [-30, -62, 21], [-12, -64, 20], [6, -62, 22], [24, -63, 19], [44, -62, 21], [58, -60, 18], [-90, -40, 17], [-92, -14, 15],
    [-76, -52, 19], [-60, -34, 16], [60, -40, 18], [46, -54, 17], [-60, 4, 13], [46, 4, 14], [-84, -56, 18], [-90, -2, 14]]
    .map(([x, z, h]) => ({ file: 'tree_pineRoundD', x, z: deep(z), h })),
  { file: 'tree_detailed', x: 58, z: -27, h: 15 }, { file: 'tree_default', x: -75, z: -22, h: 9 },
  { file: 'tree_small', x: -60, z: -16, h: 6 }, { file: 'tree_small', x: 46, z: -16, h: 6.5 }, { file: 'tree_plateau', x: -62, z: deep(-50), h: 7 }, { file: 'tree_plateau', x: 58, z: deep(-52), h: 7.5 }
];
export const SHAPED = [{ x: -62, z: 6.5, s: .85, seed: 11 }, { x: 47, z: 6.2, s: .9, seed: 12 }, { x: -63, z: deep(-37), s: .9, seed: 13 }];

// 白壁通: the side ditches' concrete covers (側溝), the snow-melting pipe's nozzles down the middle (消雪パイプ), concrete
// poles with a lamp; the road up the dune and the lane the same
function street(P, r) {
  const y = STREET.y, x0 = -92, x1 = 66;
  for (const z of [STREET.z0 + .35, STREET.z1 - .35]) for (let x = x0; x < x1; x += 1) P.put('cut', T(x + .5, y, z), [0, -.02, 0], [.96, .1, .62], vary('#a7a397', r, .05, .04), [0, r.jit(.01), 0]);
  for (let x = x0 + 2; x < x1; x += 4.5) P.put('steel', T(x, y, (STREET.z0 + STREET.z1) / 2), [0, .02, 0], [.12, .06, .12], vary('#8a6d4f', r, .1));
  for (const x of [-72, -34, 4, 34, 58]) { // utility poles on the street's north side, a lamp on each
    const z = STREET.z0 + .8, h = 9.5; P.put('cut', T(x, y, z), [0, h / 2, 0], [.32, h, .32], vary('#b4b0a6', r, .03));
    P.put('steel', T(x, y, z), [.5, h - 2.6, .3], [1.1, .08, .08], '#6b6e70'); P.put('glass', T(x, y, z), [1.05, h - 2.72, .3], [.32, .1, .2], '#f0eadb');
    P.put('steel', T(x, y, z), [0, h - .8, 0], [1.6, .1, .1], '#5f6264'); }
  // the road up the dune: its kerbs
  for (let z = 12; z > deep(-60); z -= 1.2) for (const x of [WEST_ROAD.x0 + .2, WEST_ROAD.x1 - .2]) { const yy = groundAt((WEST_ROAD.x0 + WEST_ROAD.x1) / 2, z);
    P.put('cut', T(x, yy, z), [0, .02, 0], [.3, .14, 1.16], vary('#aaa69b', r, .05)); }
}
// どっぺり坂: a straight flight of concrete steps up the dune with a rail down its middle, walls either side
function dopperi(P, r) {
  const { x0, x1, z0, z1 } = DOPPERI, xm = (x0 + x1) / 2, y0 = groundAt(xm, z0), y1 = dune(xm, z1), n = Math.round((y1 - y0) / .17), dz = (z1 - z0) / n;
  for (let i = 0; i < n; i++) { const z = z0 + (i + .5) * dz, y = y0 + (y1 - y0) * (i + 1) / n;
    P.put('cut', T(xm, y, z), [0, -.3, 0], [x1 - x0, .6, Math.abs(dz) + .04], vary('#b3ada0', r, .04, .03)); P.put('cut', T(xm, y, z), [0, .005, Math.abs(dz) * .4], [x1 - x0 - .1, .02, .08], '#8d877c'); }
  for (let i = 0; i <= n; i += 3) { const z = z0 + i * dz, y = y0 + (y1 - y0) * i / n; P.put('steel', T(xm, y, z), [0, .45, 0], [.06, .9, .06], '#7a7d7f'); }
  const top = V(xm, y1 + .9, z1), foot = V(xm, y0 + .9, z0), d = top.clone().sub(foot), L = d.length(), Y = d.normalize(), X = V(1, 0, 0), Z = X.clone().cross(Y);
  P.put('steel', new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(foot), [0, L / 2, 0], [.07, L, .07], '#8b8e90');
  for (let z = z0; z > z1; z -= 2) { const y = groundAt(x0 - 1.5, z); P.put('leaf', T(x0 - 1, Math.max(y, y0 + (y1 - y0) * (z - z0) / (z1 - z0)), z), [0, .5, 0], [1.4, 1.4, 2], vary('#456b3c', r, .08, .08)); }
}
// stair: どっぺり坂 at the district's west edge (false where the scene lays it on its true place: scenes/niigata-town.js)
export function buildNishiohata(P, { dopperi: stair = true, pines = true } = {}) {
  const r = rng(5212);
  for (const h of HOUSES) buildHouse(P, h);
  for (const id of ['eastLow', 'eastHigh', 'westLow', 'westHigh']) terraceWalls(P, terrace(id), r, (x, z) => z > STREET.z0 - 1 || (x > WEST_ROAD.x0 - 1 && x < WEST_ROAD.x1 + 1));
  // fences: along the street either side of the villa (with a gate gap), and round the terraces' tops
  blackFence(P, [[42, 12], [63, 12]], 2.1, r, { gaps: [[52.5, 12, 2]] });
  blackFence(P, [[-80, 12], [-55, 12]], 2.1, r, { gaps: [[-67, 12, 2]] });
  blackFence(P, [[-54.6, 12], [-54.6, -22]], 2.0, r);
  blackFence(P, [[-54.6, deep(-30)], [-54.6, deep(-58)]], 1.9, r);
  blackFence(P, [[41.5, deep(-34)], [63, deep(-34)]], 1.7, r);
  blackFence(P, [[-80, deep(-30)], [-55, deep(-30)]], 1.6, r);
  for (const [x, z] of [[52.5, 12], [-67, 12]]) { // a plain roofed gate's posts and a stone step at each gap
    const y = groundAt(x, z - 1); for (const s of [-1, 1]) P.put('timber', T(x + s * 1.75, y, z), [0, 1.35, 0], [.24, 2.7, .24], vary('#2c2622', r, .05));
    P.put('timber', T(x, y, z), [0, 2.65, 0], [4.2, .22, .26], vary('#2c2622', r, .05)); rock(P, x, z + 1.4, 2, .3, r, { sink: .4 }); }
  street(P, r); if (stair) dopperi(P, r);
  lantern(P, -62, deep(-48), 'kasuga', .8, r); lantern(P, 50, -12, 'kasuga', .75, r);
  for (const [x, z, w] of [[-60, -46, 1.6], [60, -44, 1.4], [-74, -36, 1.3]]) rock(P, x, deep(z), w, w * .6, r);
  if (pines) for (const t of SHAPED) shapedPine(P, t.x, t.z, t.s, t.seed);
  return P;
}
export { LOT };
