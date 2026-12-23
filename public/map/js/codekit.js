// Scene pieces drawn in code instead of Astra's first kit (models-v2, user 11-05: "make the scenes ourselves in code,
// above all what needs no fine design"): a village shrine, a fishing harbour, a row of hasa-gi. They go into the same
// KIT table as the Blender models (kit.js), in metres at true size, one geometry per material name with vertex colours,
// so settle.js places and draws them exactly as before. Sizes and facing match the old ones:
//   shrine  36 × 38 m, faces +z (the village): torii, stone path, hall, lanterns, cedars
//   harbour 64 × 46 m, faces +z (the sea): quay, two breakwater arms, piers, boats, sheds
//   hasa    32 m row along x: a line of trimmed trees with bars between them (rice hung on them in autumn: the leaves)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const C = new THREE.Color();
// a piece: geometry placed in the scene's own metres, painted one colour (the kit's materials read vertex colours)
function piece(parts, mat, geo, col, x = 0, y = 0, z = 0, ry = 0) {
  geo = geo.index ? geo.toNonIndexed() : geo; geo.rotateY(ry); geo.translate(x, y, z);
  for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
  C.set(col); const c = new Float32Array(geo.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) { c[i] = C.r; c[i + 1] = C.g; c[i + 2] = C.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  (parts[mat] = parts[mat] || []).push(geo);
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
const cyl = (r0, r1, h, n = 8) => new THREE.CylinderGeometry(r0, r1, h, n).translate(0, h / 2, 0);
function gable(w, d, h, over = .6) { // a pitched roof along x, eaves overhanging
  const s = new THREE.Shape(); s.moveTo(-d / 2 - over, 0); s.lineTo(d / 2 + over, 0); s.lineTo(0, h); s.lineTo(-d / 2 - over, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: w + over * 2, bevelEnabled: false }); g.translate(0, 0, -(w + over * 2) / 2); g.rotateY(Math.PI / 2); return g;
}
const done = parts => { const lod = Object.entries(parts).map(([name, gs]) => ({ name, geo: mergeGeometries(gs) })); return lod; };

function shrine() {
  const p = {}, RED = 0xd8402f, STONE = 0xb9b2a6, WOOD = 0x8a5a3c;
  piece(p, 'stone', box(4, .3, 26), STONE, 0, 0, 3);                                      // the approach
  // the torii at the front
  [-2.6, 2.6].forEach(x => piece(p, 'accent', cyl(.35, .4, 6), RED, x, 0, 14));
  piece(p, 'accent', box(7.6, .6, .9), RED, 0, 5.6, 14); piece(p, 'accent', box(6.4, .4, .6), RED, 0, 4.6, 14);
  piece(p, 'wood', box(8.4, .35, 1.1), 0x2b2b2b, 0, 6.2, 14);
  // the hall: a wooden body on a stone base, a big gable roof, a short worship porch
  piece(p, 'stone', box(11, .8, 9), STONE, 0, 0, -8);
  piece(p, 'wood', box(8, 4.2, 6.5), WOOD, 0, .8, -8.5);
  piece(p, 'wall', box(5, 2.4, .2), 0xf2ede4, 0, 1.4, -5.15);
  piece(p, 'roof', gable(9, 7.5, 4.2, 1.2), 0x6d8f86, 0, 5, -8.5);
  piece(p, 'roof', gable(3.2, 3, 1.6, .4), 0x6d8f86, 0, 3.6, -4.2, Math.PI / 2);         // the porch roof, across
  [-1.4, 1.4].forEach(x => piece(p, 'wood', box(.35, 3.6, .35), WOOD, x, 0, -3.6));
  // stone lanterns either side of the path
  [-3.2, 3.2].forEach(x => { piece(p, 'stone', cyl(.25, .35, 1.6, 6), STONE, x, 0, 6); piece(p, 'stone', box(1, .7, 1), STONE, x, 1.6, 6); piece(p, 'stone', new THREE.ConeGeometry(.8, .6, 4).translate(0, .3, 0), STONE, x, 2.3, 6, Math.PI / 4); });
  // old cedars around the hall
  [[-12, -12], [12, -11], [-14, 0], [14, 2], [-9, -17], [8, -17], [0, -18]].forEach(([x, z], i) => {
    piece(p, 'wood', cyl(.5, .7, 4, 6), 0x5b4030, x, 0, z);
    piece(p, 'leaf', new THREE.ConeGeometry(3.4 - (i % 3) * .3, 11 + (i % 2) * 2, 7).translate(0, 5.5, 0), 0x777777, x, 3, z);
  });
  return done(p);
}

function harbour() {
  const p = {}, CONC = 0xc9c5bc, STONE = 0x9a948a;
  piece(p, 'stone', box(60, 1.4, 12), CONC, 0, 0, -6);                                   // the quay along the shore
  // breakwaters: an arm out from each end, turning in, leaving a mouth in the middle
  [-1, 1].forEach(s => { piece(p, 'stone', box(4, 2.2, 26), STONE, s * 29, 0, 13); piece(p, 'stone', box(18, 2.2, 4), STONE, s * 21, 0, 24); });
  [-14, 0, 14].forEach(x => piece(p, 'wood', box(2.2, .9, 10), 0x8a7a66, x, .3, 5));       // piers
  // boats tied up: white hulls, blue or red wheelhouses
  [[-18, 8, 0x2f6fc0], [-10, 9, 0xd64a3a], [5, 8.5, 0x2f6fc0], [9, 7, 0x3c9a5a], [19, 9, 0xd64a3a]].forEach(([x, z, c], i) => {
    const ry = (i % 2 ? .1 : -.08);
    piece(p, 'wall', box(2.6, 1.2, 8), 0xf6f6f3, x, 0, z, ry);
    piece(p, 'accent', box(2, 1.6, 2.4), c, x, 1.2, z - 2, ry);
    piece(p, 'glass', box(2.05, .5, 2.45), 0x2a3442, x, 2.2, z - 2, ry);
    piece(p, 'metal', cyl(.12, .12, 4, 4), 0xdddddd, x, 1.2, z + 1.5);
  });
  // sheds and the market hall behind the quay
  [[-20, -16, 14, 8], [0, -17, 18, 10], [21, -16, 12, 8]].forEach(([x, z, w, d], i) => {
    piece(p, 'wall', box(w, 4.2, d), i === 1 ? 0xeef0f0 : 0xd9d3c4, x, 0, z);
    piece(p, 'roof', gable(w, d, 2.4, .5), i === 1 ? 0x58708c : 0x8a5040, x, 4.2, z);
  });
  return done(p);
}

function hasa() {
  const p = {}, WOOD = 0x6b5038;
  for (let i = 0; i < 9; i++) {
    const x = -15 + i * 3.75, h = 7 + (i % 3) * .6;
    piece(p, 'wood', cyl(.22, .3, h, 6), WOOD, x, 0, 0);
    piece(p, 'leaf', new THREE.IcosahedronGeometry(1.3, 0).scale(1, 1.2, 1), 0x6a6a6a, x, h + .6, 0); // the trimmed crown
  }
  [2.2, 3.6, 5].forEach(y => piece(p, 'wood', box(31, .18, .18), 0x8a6a48, 0, y, 0));          // the bars rice is hung on
  return done(p);
}

// put the code-made pieces into the kit table, under the names settle.js asks for
export function registerCodeScenes(KIT) {
  [['scene_shrine_a', shrine, [36, 12, 38]], ['scene_harbor_a', harbour, [64, 6, 46]], ['scene_hasa_a', hasa, [32, 9, 2]]].forEach(([asset, make, size]) => {
    const lod = make(); KIT[asset] = { lod0: lod, lod1: lod, size };
  });
}
