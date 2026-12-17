// Where people live, and the woods, drawn with Astra's kit and placed from the 100 m land-use map (lu100.js).
// What each layer adds (README: scale layers) — zooming in brings new kinds of things, not the same things denser:
//   · every distance: the woods, a fixed number of trees in groves and clearings (they never fill in as you come close)
//   · region (L1, 70–25): towns as blocks of machiya, villages as farm clusters, lone houses — simple models
//   · town (L2, below 25): the same places in their fuller models, and what lies around them: the village shrine in the
//     wood's edge, bamboo by the farmyard, rows of hasa-gi (rice-drying trees) along the paddies, fishing harbours
// One layout feeds both layers (the same place, the same direction), so nothing jumps as the models swap. The layout
// has its own random stream, seeded once, so changes elsewhere in the map do not move the villages.
import * as THREE from 'three';
import { P, lonOf, latOf, SURF, renderer } from './scene.js';
import { storeStaticInstanceMatrices } from './map-material-nodes.js';
import { heightAtXZ, inFine } from './relief.js';
import { inPref, onLand, nearSpot, nearModel, nearFixedSite, nearRail, railDistance, clearOfRailUntil, nearRiver, isUnderRidge, NO_TREES, treeKind, spotRadius, spotClear } from './world.js';
import { onTransport } from './transport.js';
import { SPOTS } from './data.js';
import { siteGroundAt } from './site-ground.js';
import { cityReplaces, cityBlocks } from './city.js';
import { instanceByTile, fadeDelays, cleared, CLEAR } from './details.js';
import { shoreBand, shoreAt } from './shore.js';
import { forestRoadClear } from './forest-road.js';
import { waterNear } from './water-map.js';
import { inField, PARCELS } from './fields.js';
import { luAt, luShare, LU, G100 } from './lu100.js';
import { kitParts, KIT_SCALE, KIT } from './kit.js';
import { ART } from './art.js';
import { drawHouses } from './houses.js';
import { setHouseMark } from './far-layers.js';
import { houseMark } from './house-size.js';
import { cedarMat, pineMat, broadMats, autumnTurn, TREE, leafMat } from './trees.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inPilot, pilotScale, pilotTree, setYardContext, yardTree } from './mountain.js';
import { LOOK } from './assets/core/look.js';
import { hasagiTree, riceBay, riceRack } from './assets/parts/village-bits.js';
import { rngFor } from './random.js';
import { SPOT_GROW_MIN } from './scale-law.js';
import { fineYard } from './sight-fine.js';
import { canPlaceFootprint, sampleFootprint } from './placement.js';
import { HOUSE_FOOTPRINTS } from './house-footprints.js';
import { treeGround } from './tree-ground.js';
import { getRoadPaths, addLanes } from './roads.js';
import { VILLAGE, streetIndex, layLanes, layPlots, farmstead, farmsteadSite, FARMSTEAD } from './village-layout.js';
import { buildVillageProps } from './village-props.js';
import { spotPropBlocked, SPOT_PROP_MARGIN } from './spot-clearance.js';

// how the woods are drawn: 'trees' (round trees one by one) or 'groves' (rounded masses of crowns) — two directions to compare
export const WOODS = 'trees';

const YAHIKO = (SPOTS.find(s => s.id === 'yahiko') || { lonlat: [138.826, 37.707] }).lonlat;

let rnd = rngFor('settle');
const streamAt = (kind, x, z) => rngFor(kind, x.toFixed(5), z.toFixed(5));
const houseSite = (x, z, a = 0, r = .045) => canPlaceFootprint(heightAtXZ, x, z, { halfWidth: r, halfDepth: r, rotation: a, maxRise: .035, maxSlope: .3 });
const houseBase = (x, z, a = 0, r = .045) => sampleFootprint(heightAtXZ, x, z, { halfWidth: r, halfDepth: r, rotation: a }).max - .003;
const pick = a => a[Math.floor(rnd() * a.length)];
const [X0, Z0] = P(G100.west, G100.north), [X1, Z1] = P(G100.west + G100.cols * G100.cellLon, G100.north - G100.rows * G100.cellLat);
const land = (x, z) => inPref(lonOf(x), latOf(z));
// for a scan from (X0, Z0) in steps of `step` whose point lies in [x, x + step]: near(i, j) is false where no point of
// that cell, give or take `reach`, can lie on a built cell of the land-use map (a conservative mask; a cell or two to spare)
function builtNear(step, reach) {
  const NX = Math.ceil((X1 - X0) / step) + 2, NZ = Math.ceil((Z1 - Z0) / step) + 2, mark = new Uint8Array(NX * NZ);
  const kx = (P(G100.west + G100.cellLon, 0)[0] - P(G100.west, 0)[0]), kz = (P(0, G100.north - G100.cellLat)[1] - P(0, G100.north)[1]);
  for (let r = 0; r < G100.rows; r++) for (let c = 0; c < G100.cols; c++) {
    if (G100.cls[r * G100.cols + c] !== LU.BUILT) continue;
    const bx0 = X0 + c * kx, bz0 = Z0 + r * kz;
    const i0 = Math.max(0, Math.floor((bx0 - step - reach - X0) / step) - 1), i1 = Math.min(NX - 1, Math.ceil((bx0 + kx + reach - X0) / step) + 1);
    const j0 = Math.max(0, Math.floor((bz0 - step - reach - Z0) / step) - 1), j1 = Math.min(NZ - 1, Math.ceil((bz0 + kz + reach - Z0) / step) + 1);
    for (let j = j0; j <= j1; j++) mark.fill(1, j * NX + i0, j * NX + i1 + 1);
  }
  return (i, j) => i < NX && j < NZ && mark[j * NX + i] === 1;
}
// buildings may come closer to a place's model than trees do: only the model's own footprint at its smallest, up
// close, is kept clear (half the ground set aside for it, spotRadius, times SPOT_GROW_MIN), so a city with a place on
// the map is still a city around it. From afar the model is drawn larger and the houses it covers are not drawn (fade.js)
// (measured from where the model stands: a waterside one steps back from its spot, spotmodels.js faceWater)
const spotDisk = s => { const [sx, sz] = s.model ? [s.model.position.x, s.model.position.z] : P(...s.lonlat); return [sx, sz, Math.min(spotRadius(s) * .5 * SPOT_GROW_MIN, spotClear(s))]; };
// (while buildSettle runs the places stand still, and offSpot is asked millions of times: their discs are worked out
// once for that build; asked at any other time it works them out afresh, as before)
let spotDisks = null, fineBoxes = null;
// A place rebuilt from the asset library (sight-fine.js) is its whole yard: lawn, moat and all, wider than the disc above
// (art review 12-12: a village street and its plots lay across Takada's moat). The village keeps off that rectangle, with
// FINE_ROOM around it; the other places keep their discs as before.
const FINE_ROOM = .012;
const fineBox = s => { const k = s.k0 * SPOT_GROW_MIN, [w, d, cx, cz] = fineYard(s.fine.id, s.fine.unit).map(v => v * k), m = s.model;
  return [m.position.x, m.position.z, Math.cos(m.rotation.y), Math.sin(m.rotation.y), w / 2 + FINE_ROOM, d / 2 + FINE_ROOM, cx, cz]; };
export const fineYardBoxes = () => SPOTS.filter(s => s.fine && s.model).map(fineBox); // (for checks)
const inFineYard = (x, z) => (fineBoxes || SPOTS.filter(s => s.fine && s.model).map(fineBox)).some(([px, pz, c, n, hw, hd, cx, cz]) => {
  const dx = x - px, dz = z - pz; return Math.abs(dx * c - dz * n - cx) < hw && Math.abs(dx * n + dz * c - cz) < hd; });
const offSpot = (x, z) => !nearFixedSite(x, z, .08) && !(spotDisks || SPOTS.map(spotDisk)).some(([sx, sz, r]) => Math.hypot(x - sx, z - sz) < r) && !inFineYard(x, z);
// (houses, woods and fields all keep off the beach and the pine belt behind it: shoreBand, shore.js)
// in a city houses stand close to the railway and the river
// (the railway itself is not asked here: a house beside it is built and shown only while the line, drawn wider from
// afar, leaves it room: world.js clearOfRailUntil)
const freeCity = (x, z) => land(x, z) && !shoreBand(x, z) && offSpot(x, z) && !isUnderRidge(x, z) && !onTransport(x, z) && !nearRiver(x, z, .045) && !cleared(x, z, .08);
// The pieces of a neighbourhood that take a whole cell of the rows, and how often (house-models.js). By the sea a
// villa takes the others' place a quarter of the time.
const PIECES = [['parking', .07, 'flat'], ['konbini', .035, 'flat'], ['roadside', .03, 'flat'], ['grove', .02, 'slate'], ['garden', .06, 'slate']];
const SEASIDE = .15, VILLAS = .25;
const onStreet = (x, z) => [.05, .09].some(r => { for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; if (luAt(x + Math.sin(a) * r, z + Math.cos(a) * r) === LU.ROAD) return true; } return false; });
const FILL_FROM = .2, FILL_REACH = .02; // from how much of a town a place is, and a filler's reach
// the sea, not the edge of the drawn land (Aizu's edge is inland, user 11-13)
const bySea = (x, z) => [[SEASIDE, 0], [-SEASIDE, 0], [0, SEASIDE], [0, -SEASIDE]].some(([a, b]) => !onLand(lonOf(x + a), latOf(z + b)));
const besideRail = (it, reach) => { const until = clearOfRailUntil(it.x, it.z, reach); if (until < 1e5) it.cityLimit = until; return until > 0; };
const freeBuilt = (x, z) => land(x, z) && !shoreBand(x, z) && offSpot(x, z) && !isUnderRidge(x, z) && !nearRail(x, z) && !nearRiver(x, z, .08) && !cleared(x, z, .08); // (.08: a house's own reach, so none overlaps a station house — lint, 11-06)
const free = (x, z, pad) => land(x, z) && !shoreBand(x, z) && !nearSpot(x, z, pad) && !isUnderRidge(x, z) && !nearRail(x, z) && !nearRiver(x, z, .1) && !cleared(x, z);

// ---------- drawing: each item {asset, x, y, z, a (turn), s (scale)} as instanced pieces in a tier ----------
const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
const put = (it, m) => m.compose(v.set(it.x, SURF + it.y, it.z), q.setFromAxisAngle(up, it.a), sc.setScalar(it.s * pilotScale(it.x, it.z, 'house')));
function draw(items, lod, tier, leafOf = () => undefined) {
  const groups = new Map(); // one batch per asset (and leaf colour)
  items.forEach(it => { const key = it.asset + '|' + (it.leaf ?? '') + '|' + (it.roof ?? ''); (groups.get(key) || groups.set(key, []).get(key)).push(it); });
  // Placement is final before the first draw. In r186 a small ordinary tile compiles
  // its matrix count into WGSL (including the sun pass). Keep one shader layout
  // per material instead of another pipeline each time a differently sized tile enters.
  const made = renderer.backend?.isWebGPUBackend ? im => storeStaticInstanceMatrices(renderer, im) : undefined;
  groups.forEach(list => {
    // how tall the thing stands in its full form: both forms change by that height on screen (details.js formTileOf)
    let top = 0, scale = 0;
    for (const { geo } of kitParts(list[0].asset, 0, leafOf(list[0]), list[0].roof)) { if (!geo.boundingBox) geo.computeBoundingBox(); top = Math.max(top, geo.boundingBox.max.y); }
    for (const it of list) scale = Math.max(scale, it.s * pilotScale(it.x, it.z, 'house'));
    const build = { made, formSize: tier === 'lodnear' || tier === 'lodfar' ? top * scale : 0 };
    if (tier === 'lodfar') build.userData = { villageHeight: top };
    kitParts(list[0].asset, lod, leafOf(list[0]), list[0].roof).forEach(({ geo, mat }) =>
      instanceByTile(list, geo, mat, put, tier, true, () => rnd() * .6, false, {}, build));
  });
}

// ---------- woods: the same trees at every distance ----------
const grove = (x, z) => Math.sin(x * 2.1 + Math.sin(z * 1.8)) * Math.cos(z * 2.7) * .7 + Math.sin(x * .7 - z * 1.1) * .3;
const TREE_ASSET = { cedar: 'tree_cedar', broad: 'tree_beech', pine: 'tree_pine' };
function buildWoods() {
  const trees = [], STEP = .3;
  for (let z = Z0; z < Z1; z += STEP) for (let x = X0; x < X1; x += STEP) {
    for (let k = 0; k < 2; k++) {
      rnd = rngFor('woods-cell', x.toFixed(5), z.toFixed(5), k);
      const tx = x + rnd() * STEP, tz = z + rnd() * STEP, g = grove(tx, tz), r = rnd();
      if (r > (g < -.15 ? .08 : g < .25 ? .4 : .75)) continue; // groves and clearings
      if (luAt(tx, tz) !== LU.FOREST || !free(tx, tz, .15) || spotPropBlocked(tx,tz,.15,'平原树')) continue;
      if (inPilot(lonOf(tx), latOf(tz))) continue; // the mountain pilot draws its own woods there (mountain.js)
      // forest is not one thing: high up it is mountain (rock, alpine grass, snow) with hardly a tree; the upper slopes
      // thin out; the full woods are on the hills and lower slopes
      // (the landmark mountains drawn by hand, relief.json peaks, are low ones made tall: wooded to the top, as in life)
      const lon = lonOf(tx), lat = latOf(tz);
      const hh = inFine(lon, lat) ? 0 : heightAtXZ(tx, tz); if (hh > 1.6 || (hh > 1 && rnd() < .75) || (hh > .6 && rnd() < .3)) continue;
      if (NO_TREES.some(([a, b, rr]) => Math.hypot(lon - a, lat - b) < rr)) continue;
      // out on the plain a lone wood cell among the paddies keeps only a tree now and then: the plain's trees stand in
      // belts along the rivers, round the villages and at the hills' foot, not dotted over the fields (art-v2, 11-05)
      if (hh < .08 && rnd() < .8 && luShare(tx, tz, .25, LU.FOREST, 4) < .3) continue;
      // the old cedars of Yahiko: the shrine stands in a tall, dark cedar wood that runs up the mountain behind it
      const nearShrine = Math.hypot((lon - YAHIKO[0]) * .79, lat - YAHIKO[1]) < .035;
      const kind = nearShrine && rnd() < .8 ? 'cedar' : treeKind(lon, lat, rnd()), y = heightAtXZ(tx, tz);
      // the ground mesh is low-poly and can dip below the smooth height between its corners: sink trees a little (more on
      // slopes) so no trunk floats
      const slope = Math.abs(heightAtXZ(tx + .05, tz) - heightAtXZ(tx - .05, tz)) + Math.abs(heightAtXZ(tx, tz + .05) - heightAtXZ(tx, tz - .05));
      trees.push({ asset: TREE_ASSET[kind] + '_' + pick('abc'), kind, x: tx, y: y - .01 - slope * .6, z: tz, a: rnd() * 6.28, s: KIT_SCALE.tree * (.75 + rnd() * .4),
        leaf: kind === 'broad' ? autumnTurn(tx, tz, y, rnd()) : kind });
    }
  }
  // belts of trees along the rivers through the plain, broken into stretches (art-v2, 11-05, after the bird's-eye maps)
  for (let z = Z0; z < Z1; z += .2) for (let x = X0; x < X1; x += .2) {
    rnd = streamAt('river-trees', x, z);
    const tx = x + rnd() * .2, tz = z + rnd() * .2, lu = luAt(tx, tz);
    if (lu !== LU.PADDY && lu !== LU.FARM && lu !== LU.WASTE) continue;
    if (Math.sin(tx * 3.3 + Math.sin(tz * 2.1) * 2) + Math.sin(tz * 2.6 - tx * .9) < .1 || rnd() < .35) continue; // gaps
    const y = heightAtXZ(tx, tz); if (y > .15 || !nearRiver(tx, tz, .24) || !free(tx, tz, .15) || spotPropBlocked(tx,tz,.15,'河岸树')) continue;
    if (inPilot(lonOf(tx), latOf(tz))) continue;
    const lon = lonOf(tx), lat = latOf(tz); if (NO_TREES.some(([a, b, rr]) => Math.hypot(lon - a, lat - b) < rr)) continue;
    trees.push({ asset: 'tree_beech_' + pick('abc'), kind: 'broad', x: tx, y: y - .01, z: tz, a: rnd() * 6.28, s: KIT_SCALE.tree, leaf: autumnTurn(tx, tz, y, rnd()), belt: true });
  }
  if (WOODS === 'groves') return plantGroves(trees);
  // round, puffy trees one by one, as on the bird's-eye maps (the map's own low-poly trees, trees.js), the same at every distance
  const matOf = it => it.kind === 'cedar' ? cedarMat : it.kind === 'pine' ? pineMat : broadMats[it.leaf];
  const geoOf = it => it.kind === 'cedar' ? TREE.cedar : it.kind === 'pine' ? TREE.pine : it.egg ? TREE.egg : TREE.broad;
  const q4 = new THREE.Quaternion(), sc3 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const putTree = (t, m) => m.compose(v3.set(t.x, SURF + t.y, t.z), q4.setFromAxisAngle(up, t.a), sc3.set(t.sc, t.sc * t.sy, t.sc));
  // the broadleaf trees of the low hills and the plain a little smaller than the mountains' (art-v2, 11-05)
  trees.forEach(t => { rnd = streamAt('tree-shape', t.x, t.z); t.sc = (.5 + rnd() * .3) * (t.kind === 'broad' && t.y < .3 ? .8 : 1); t.sy = .9 + rnd() * .25; t.egg = rnd() < .6; });
  // each tree's fade-in moment, drawn in the order it always was (shape by colour), then one batch per shape (trees.js leafMat)
  const groups = new Map(), byShape = new Map(), delays = new Map();
  trees.forEach(t => { const k = geoOf(t).uuid + matOf(t).uuid; (groups.get(k) || groups.set(k, []).get(k)).push(t); });
  groups.forEach(list => fadeDelays(list, 'woods', () => rnd() * .6, delays));
  trees.forEach(t => { const g = geoOf(t); (byShape.get(g) || byShape.set(g, []).get(g)).push(t); });
  const leafOf = t => t.kind === 'cedar' ? 0 : t.kind === 'pine' ? 1 : 2 + t.leaf;
  byShape.forEach((list, geo) => instanceByTile(list, geo, leafMat, putTree, 'woods', true, delays, false, { aLeaf: leafOf }));
  return trees.length;
}

// the woods as groves: each patch of wood one rounded, bumpy mass of crowns (a few shapes, turned and sized differently),
// lit from above — the trees are not told apart, as on the bird's-eye maps' hillsides
const GROVES = Array.from({ length: 4 }, () => {
  const parts = [], n = 6 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.28, d = Math.sqrt(rnd()) * .55, r = .26 + rnd() * .2, g = new THREE.IcosahedronGeometry(r, 1);
    g.scale(1, .82, 1); g.translate(Math.cos(a) * d, r * .7 + rnd() * .1, Math.sin(a) * d);
    const pos = g.attributes.position, col = [];
    for (let j = 0; j < pos.count; j++) { const k = .72 + .36 * Math.min(1, Math.max(0, pos.getY(j) / .6)); col.push(k, k, k); } // darker below, lit on top
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.deleteAttribute('uv'); parts.push(g);
  }
  return mergeGeometries(parts);
});
function plantGroves(trees) {
  // one grove per cell of a coarse grid wherever trees stand; it takes the most common kind of tree there
  const CELL = .42, cells = new Map();
  trees.forEach(t => { const k = Math.floor(t.x / CELL) + ',' + Math.floor(t.z / CELL); (cells.get(k) || cells.set(k, []).get(k)).push(t); });
  const groves = [];
  cells.forEach(list => {
    if (list.length < 2 && rnd() < .5) return;
    const t = list[Math.floor(rnd() * list.length)], cx = list.reduce((s, u) => s + u.x, 0) / list.length, cz = list.reduce((s, u) => s + u.z, 0) / list.length;
    // a grove is as wide as its crown: it keeps that far off the place models and landmarks (its trees each kept off
    // them, but the merged crown at their middle can reach in — found by niigataMap.lint(), 11-05)
    const size = .32 + Math.min(list.length, 6) * .035 + .06;
    if (nearModel(cx, cz, size) || CLEAR.some(([a, b, r]) => Math.hypot(cx - a, cz - b) < r + size)) return;
    groves.push({ x: cx, y: heightAtXZ(cx, cz) - .03, z: cz, a: rnd() * 6.28, s: .32 + Math.min(list.length, 6) * .035 + rnd() * .06, shape: Math.floor(rnd() * GROVES.length), kind: t.kind, leaf: t.leaf });
  });
  const matOf = g => g.kind === 'cedar' ? cedarMat : g.kind === 'pine' ? pineMat : broadMats[g.leaf];
  const q4 = new THREE.Quaternion(), sc3 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const put = (g, m) => m.compose(v3.set(g.x, SURF + g.y, g.z), q4.setFromAxisAngle(up, g.a), sc3.set(g.s, g.s, g.s));
  const groups = new Map();
  groves.forEach(g => { const k = g.shape + '|' + matOf(g).uuid; (groups.get(k) || groups.set(k, []).get(k)).push(g); });
  groups.forEach(list => instanceByTile(list, GROVES[list[0].shape], matOf(list[0]), put, 'woods', true, () => rnd() * .6, false));
  return groves.length;
}

// ---------- settlements ----------
// which way a place faces: toward the nearest road on the land-use map, else along its town's grain
const townGrain = (x, z) => (Math.floor(Math.sin(Math.floor(x / 4) * 12.9898 + Math.floor(z / 4) * 78.233) * 43758.5453) & 3) * Math.PI / 2 + .25 * Math.sin(x * .3 + z * .2);
function facing(x, z) {
  for (const r of [.05, .1, .16, .24]) for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, dx = Math.sin(a), dz = Math.cos(a);
    if (luAt(x + dx * r, z + dz * r) === LU.ROAD) return a; // the model's front (+z) toward the road
  }
  return townGrain(x, z);
}
// Buildings keep their placement coordinates/radii; only nearby centres can overlap a new one.
const PLACED_CELL = .5, placed = new Map();
let maxPlacedRadius = 0;
function rememberPlaced(it) {
  const key = Math.floor(it.x / PLACED_CELL) + ',' + Math.floor(it.z / PLACED_CELL);
  if (!placed.has(key)) placed.set(key, []);
  placed.get(key).push(it); maxPlacedRadius = Math.max(maxPlacedRadius, it.r);
  return it;
}
function room(x, z, r) {
  const reach = r + maxPlacedRadius + 1e-9;
  for (let b = Math.floor((z - reach) / PLACED_CELL); b <= Math.floor((z + reach) / PLACED_CELL); b++) {
    for (let a = Math.floor((x - reach) / PLACED_CELL); a <= Math.floor((x + reach) / PLACED_CELL); a++) {
      const nearby = placed.get(a + ',' + b);
      if (nearby?.some(p => Math.hypot(p.x - x, p.z - z) < p.r + r)) return false;
    }
  }
  return true;
}
function settle(x, z, asset, r, a = facing(x, z)) {
  const y = asset.startsWith('tree_') ? heightAtXZ(x, z) : houseBase(x, z, a, Math.min(r, .12)), it = { asset, x, y, z, a, s: KIT_SCALE.house, r };
  return rememberPlaced(it);
}
// After the bird's-eye maps (user 11-01: their houses are not bigger, but spread better — not strung out in lines — and
// better looking; and a town is more than houses): the buildings are drawn in code (houses.js).
//   · village: a loose cluster of farmhouses, homes, a storehouse or shed, each turned its own way within the street's
//     grain, with yard trees (屋敷林) among them; roofs mostly red-brown, some slate
//   · farm: a farmhouse or two with their trees, out among the fields
//   · town: houses packed along a grid of streets (every few rows a street is left open), white mid-rise blocks in the
//     centre, now and then a temple's great roof or a long school, a few street trees
// the middle of a big city: white blocks, taller toward its heart (Niigata: Bandai and Furumachi either side of the
// Shinano), 0 outside; [lon, lat, radius in map units]
// [lon, lat, radius in map units, how strong]. After the aerial photographs (reference branch, real-photos): besides
// Niigata only Nagaoka has a cluster of large buildings, west of its station; Takada, Naoetsu, Sanjo, Kashiwazaki and
// Shibata are fine-grained low houses right up to their stations, with a block here and there.
const CITIES = [[139.052, 37.917, 1.6, 1], [138.848, 37.4475, .36, .7]].map(([lon, lat, r, s]) => [...P(lon, lat), r, s]);
// every other city by how much of the land around it is built over (within about 3 km each way): from .3, a town, to
// .8, all city. Measured at the stations: Nagaoka .66, Takada and Naoetsu .56, Tsubame-Sanjo .59, Kashiwazaki .48,
// Shibata .39; Murakami, Tokamachi, Itoigawa .2. So Nagaoka's middle gets mid-rise blocks, lower than Niigata's.
const urbanAt = (x, z) => Math.max(0, Math.min(1, (luShare(x, z, 1, LU.BUILT, 8) - .3) / .5));
const cityAt = (x, z) => Math.max(urbanAt(x, z), CITIES.slice(0, 1).reduce((k, [cx, cz, r]) => Math.max(k, 1 - Math.hypot(x - cx, z - cz) / r), 0));
// How much a place is the tall middle of a city, for its blocks of several floors: Japanese cities are low, houses of
// two floors nearly everywhere, with blocks round the main station and the old centre and a handful of towers. Built-
// over land alone makes no towers (a dense suburb is still houses), and Niigata's own middle falls off quickly.
const tallAt = (x, z) => Math.max(urbanAt(x, z) * .15, CITIES.reduce((k, [cx, cz, r, s]) => Math.max(k, s * Math.pow(Math.max(0, 1 - Math.hypot(x - cx, z - cz) / r), 2)), 0));
// The look of a place's houses, by where it is, so the map reads as this part of Japan and not as anywhere:
//   · the plain and the coast: dark silver-grey tile roofs nearly everywhere, some blue, few red-brown;
//   · the snow country inland (Uonuma, Tokamachi, Tsunan, Yuzawa; Myoko): painted metal roofs, red-brown and blue
//     among the grey, on houses raised a floor above the snow, so they stand taller than the plain's.
// A character, not a survey: two looks, told apart by where the deep snow lies.
const snowCountry = (x, z) => { const lon = lonOf(x), lat = latOf(z); return (lat < 37.33 && lon > 138.5 && lon - 138.5 > (lat - 36.9) * .2) || (lat < 37.06 && lon < 138.36); };
const SNOW_HOUSE_HEIGHT = 1.22;
let roofAt = null; // [x, z] of the house being roofed
const pickRoof = (red) => {
  const snow = roofAt && snowCountry(roofAt[0], roofAt[1]), share = red * (snow ? .95 : .3);
  return rnd() < share ? (rnd() < .7 ? 'red' : 'terracotta') : (rnd() < (snow ? .5 : .78) ? 'slate' : 'blue');
};

// Reuse the fuller models on the existing lots. A separate stream keeps every
// settlement, roof colour and tree in its original place.
function restoreHouseVariety(homes, neighbours, trees) {
  const envelope = (h, type = h.type) => {
    const spec = HOUSE_FOOTPRINTS[type], s = h.s || 1;
    return { x: h.x, z: h.z, a: h.a || 0, halfWidth: spec.halfWidth * s, halfDepth: spec.halfDepth * s };
  };
  const overlaps = (a, b) => {
    const axes = r => [[Math.cos(r.a), -Math.sin(r.a)], [Math.sin(r.a), Math.cos(r.a)]];
    const aa = axes(a), bb = axes(b), dx = b.x - a.x, dz = b.z - a.z;
    const radius = (r, basis, axis) => r.halfWidth * Math.abs(basis[0][0] * axis[0] + basis[0][1] * axis[1])
      + r.halfDepth * Math.abs(basis[1][0] * axis[0] + basis[1][1] * axis[1]);
    return [...aa, ...bb].every(axis => Math.abs(dx * axis[0] + dz * axis[1]) < radius(a, aa, axis) + radius(b, bb, axis));
  };
  const cells = new Map(), footprints = new Map(); let widest = 0;
  const index = (owner, rect) => {
    const key = Math.floor(rect.x / PLACED_CELL) + ',' + Math.floor(rect.z / PLACED_CELL);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(owner); footprints.set(owner, rect);
    widest = Math.max(widest, Math.hypot(rect.halfWidth, rect.halfDepth));
  };
  neighbours.forEach(h => index(h, envelope(h)));
  trees.forEach(t => index(t, { x: t.x, z: t.z, a: 0, halfWidth: .009, halfDepth: .009 }));
  const fits = (owner, rect) => {
    const reach = widest + Math.hypot(rect.halfWidth, rect.halfDepth);
    for (let j = Math.floor((rect.z - reach) / PLACED_CELL); j <= Math.floor((rect.z + reach) / PLACED_CELL); j++) {
      for (let i = Math.floor((rect.x - reach) / PLACED_CELL); i <= Math.floor((rect.x + reach) / PLACED_CELL); i++) {
        if (cells.get(i + ',' + j)?.some(other => other !== owner && overlaps(rect, footprints.get(other)))) return null;
      }
    }
    const c = Math.cos(rect.a), s = Math.sin(rect.a);
    for (const u of [-rect.halfWidth, 0, rect.halfWidth]) for (const v of [-rect.halfDepth, 0, rect.halfDepth]) {
      const x = rect.x + u * c + v * s, z = rect.z - u * s + v * c;
      if (!land(x, z) || inField(x, z) || nearFixedSite(x, z, .006) || nearRiver(x, z, .006) || nearRail(x, z) || cleared(x, z, .006)) return null;
    }
    const terrain = sampleFootprint(heightAtXZ, rect.x, rect.z,
      { halfWidth: rect.halfWidth, halfDepth: rect.halfDepth, rotation: rect.a });
    return Number.isFinite(terrain.max) && terrain.rise <= .035 && terrain.slope <= .3 ? terrain : null;
  };
  for (const h of homes) {
    if (h.settlementKind !== 'town') continue;
    const roll = streamAt('settlement-model', h.x, h.z)();
    const type = h.type === 'block' ? (roll < .42 ? 'apartment' : roll < .68 && (h.sy || 1) < 1.6 ? 'office' : null)
      : h.type === 'school' || h.type === 'temple' ? (roll < .45 ? 'civic' : null)
      : h.type === 'kura' ? (roll < .42 ? 'warehouse' : null)
      : h.type === 'town' ? (roll < .20 ? 'rowhouse' : roll < .38 ? 'shop' : roll < .48 ? 'corner' : null)
      : h.type === 'home' ? (roll < .15 ? 'shop' : roll < .22 ? 'corner' : null) : null;
    if (!type) continue;
    const rect = envelope(h, type), terrain = fits(h, rect); if (!terrain) continue;
    h.type = type; h.y = terrain.max - .003;
    if (type === 'apartment' || type === 'office') h.roof = 'flat';
    else if (type === 'warehouse') h.roof = 'blue';
    else if (type === 'civic') h.roof = 'slate';
    h.r = Math.hypot(rect.halfWidth, rect.halfDepth);
    footprints.set(h, rect); widest = Math.max(widest, h.r); maxPlacedRadius = Math.max(maxPlacedRadius, h.r);
  }
}
function cluster(x0, z0, kind, out, trees, core = 0) {
  rnd = streamAt('settlement-' + kind, x0, z0);
  const grain = facing(x0, z0), here = [];
  const ok = (x, z, gap) => !here.some(h => Math.hypot(h.x - x, h.z - z) < gap) && room(x, z, .01) && freeBuilt(x, z) && !inField(x, z) && houseSite(x, z);
  const add = (type, x, z, a, roof) => {
    const r = type === 'school' || type === 'temple' ? .09 : .045;
    if (!houseSite(x, z, a, r)) return null;
    const it = { type, x, y: houseBase(x, z, a, r), z, a, roof, r: .05, settlementKind: kind }; here.push(it); rememberPlaced(it);
    if ((type === 'home' || type === 'town') && snowCountry(x, z)) it.sy = SNOW_HOUSE_HEIGHT;
    return it;
  };
  if (kind === 'town') {
    // a street grid turned to the town's grain: plots .072 apart, every fourth column and fifth row left as a street
    const R = .34 + .08 * cityAt(x0, z0), ca = Math.cos(grain), sa = Math.sin(grain), G = .072;
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
      if (((i + 400) % 4) === 0 || ((j + 400) % 5) === 0) continue; // streets
      const u = i * G + (rnd() - .5) * .012, w = j * G + (rnd() - .5) * .012, x = x0 + u * ca + w * sa, z = z0 - u * sa + w * ca, d = Math.hypot(u, w);
      if (d > R * (.8 + rnd() * .3) || rnd() < .06 || !ok(x, z, .055)) continue;
      const city = cityAt(x, z), centre = (core > .75 && d < .14) || rnd() < city * .85;
      const tall = tallAt(x, z), type = centre && rnd() < .08 + tall * .34 ? 'block' : rnd() < .75 ? 'town' : rnd() < .5 ? 'home' : 'kura'; // (was half to nearly all of a centre's plots)
      // a town is not only houses: now and then a plot is a car park, a store, a garden house or the shrine's grove
      const piece = type === 'block' ? null : (r => r < .05 ? ['parking', 'flat'] : r < .075 ? ['konbini', 'flat'] : r < .125 ? ['garden', 'slate'] : r < .14 ? ['grove', 'slate'] : null)(rnd());
      roofAt = [x, z]; const it = piece ? add(piece[0], x, z, grain + (rnd() < .5 ? 0 : Math.PI), piece[1]) : add(type, x, z, grain + (rnd() < .5 ? 0 : Math.PI) + (rnd() - .5) * .08, type === 'block' ? 'flat' : pickRoof(.5));
      if (it && type === 'block' && city > 0) it.sy = 1 + tall * (.3 + rnd() * 1.2); // taller toward the middle (was up to five and a half times a house)
    }
    // a temple or a school at the edge of some towns
    if (rnd() < .35) for (let t = 0; t < 10; t++) {
      const a = rnd() * 6.28, x = x0 + Math.sin(a) * R * .9, z = z0 + Math.cos(a) * R * .9, type = rnd() < .5 ? 'temple' : 'school';
      if (ok(x, z, .14)) { add(type, x, z, grain, type === 'temple' ? 'slate' : 'red'); break; }
    }
    for (let t = 0; t < 6; t++) { // street trees
      const a = rnd() * 6.28, r = R * rnd(), x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r;
      if (ok(x, z, .05)) { const t = { asset: 'tree_beech_' + pick('abc'), x, y: heightAtXZ(x, z) - .01, z, a: rnd() * 6.28, s: KIT_SCALE.tree * (.5 + rnd() * .2) }; if (!pilotTree(x, z)) trees.push(t); } // (same random draws either way)
    }
  } else {
    const [n0, n1, R] = kind === 'village' ? [3, 6, .17] : [1, 2, .07];
    const n = n0 + Math.floor(rnd() * (n1 - n0 + 1));
    for (let t = 0; t < n * 8 && here.length < n; t++) {
      const a = rnd() * 6.28, r = R * Math.sqrt(rnd()), x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r;
      if (!ok(x, z, .1)) continue;
      const type = here.length === 0 ? 'farm' : pick(['farm', 'home', 'home', 'kura', 'shed']);
      roofAt = [x, z]; add(type, x, z, grain + (rnd() - .5) * .9 + (rnd() < .3 ? Math.PI / 2 : 0), pickRoof(type === 'kura' ? .1 : .6));
    }
    const k = kind === 'village' ? 5 : 2; // yard trees among and around the houses
    for (let t = 0; t < k * 4; t++) {
      const a = rnd() * 6.28, r = R * (.4 + rnd() * .9), x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r;
      if (here.some(h => Math.hypot(h.x - x, h.z - z) < .06) || !free(x, z, .04) || inField(x, z) || rnd() < .45) continue;
      const cedar = rnd() >= .7, t = { asset: (cedar ? 'tree_cedar_' : 'tree_beech_') + pick('abc'), x, y: heightAtXZ(x, z) - .01, z, a: rnd() * 6.28, s: KIT_SCALE.tree * (.6 + rnd() * .3) };
      if (!pilotTree(x, z, cedar)) trees.push(t); // (same random draws either way, so villages elsewhere don't move)
    }
  }
  out.push(...here);
  return here.length ? { x: x0, z: z0 } : null;
}
// ---------- a village's plan: lanes and the plots along them (village-layout.js) ----------
// Below VILLAGE_CITY (how much of a city a place is, cityAt) the built land is laid as Japanese villages are, by rule:
// narrow lanes off the through roads, plots fronting onto them, each house facing its street; which fabric (town
// street, hamlet, scattered farmsteads) from how built-over the land is. The cities keep their streets of rows above.
// Every house stands on built land of the land-use map (the extent is real; the houses are illustrated).
export const VILLAGE_CITY = .5;
// what was laid, for what goes along it: the lanes (roads.js draws them), the plots with their houses (fences and gates
// run along plot.poly / plot.frontage), the street furniture (village-props.js)
export const VILLAGE_PLAN = { lanes: [], roads: [], plots: [], houses: [], fabric: { town: 0, hamlet: 0, farmstead: 0 } };
// (keyed by a number, not a string: the same cells, without building a string on each of millions of asks)
const memo = (step, fn) => { const m = new Map(); return (x, z) => { const i = Math.round(x / step), j = Math.round(z / step);
  const k = Math.abs(i) < 1e6 && Math.abs(j) < 1e6 ? (i + 1e6) * 4e6 + (j + 1e6) : i + ',' + j; let v = m.get(k); if (v === undefined) m.set(k, v = fn(x, z)); return v; }; };
const urbanMemo = memo(.05, urbanAt), cityMemo = memo(.05, cityAt), shareMemo = memo(.025, (x, z) => luShare(x, z, .2, LU.BUILT, 6));
const villageGround = (x, z) => land(x, z) && !shoreBand(x, z) && offSpot(x, z) && !isUnderRidge(x, z) && !cleared(x, z, .02);
const areaAt = memo(.012, (x, z) => luAt(x, z) === LU.BUILT && cityMemo(x, z) < VILLAGE_CITY && villageGround(x, z) && !inField(x, z) && !nearRiver(x, z, .012));
// the plan's fabric where a plot fronts: thinly built land is scattered farmsteads; the through road where it runs
// through a built-over stretch is a town street; the rest is hamlet
function fabricAt(x, z, onRoad, mainStreet = onRoad) {
  if (!areaAt(x, z)) return null;
  const f = shareMemo(x, z), u = urbanMemo(x, z);
  if (f < .3) return 'farmstead';
  // a town street along the through road, and along a main lane where the land round about is a town's
  if ((onRoad && f >= .5 && u >= .08) || (mainStreet && f >= .6 && u >= .15) || (f >= .85 && u >= .28)) return 'town';
  return 'hamlet';
}
function pickVillageType(fabric, r, x, z) {
  if (fabric === 'farmstead') return 'farm';
  if (fabric === 'town') return r() < .82 ? 'town' : 'home';
  // the more of a town round about, the fewer farms among the homes
  // (a narrow two-floor house on a narrower plot now and then, so a hamlet's lanes close up)
  return r() < Math.max(.12, Math.min(.42, .45 - urbanMemo(x, z) * .9)) ? 'farm' : r() < .35 ? 'town' : 'home';
}
const villageFootprint = type => { const f = HOUSE_FOOTPRINTS[type]; return { hw: f.halfWidth, hd: f.halfDepth }; };
// a house's whole footprint on built village land, level enough, clear of the map's other houses, rivers and the railway
const why = VILLAGE_PLAN.why = {}, no = k => { why[k] = (why[k] || 0) + 1; return false; }; // (why a house was not laid: for the console)
function villageFits(rect) {
  if (!areaAt(rect.x, rect.z)) return no('area');
  const c = Math.cos(rect.a), s = Math.sin(rect.a);
  for (const [u, v] of [[-1, 1], [1, 1], [1, -1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const x = rect.x + u * rect.hw * c + v * rect.hd * s, z = rect.z - u * rect.hw * s + v * rect.hd * c, lu = luAt(x, z);
    if (lu !== LU.BUILT && lu !== LU.ROAD && lu !== LU.OTHER) return no('lu');
    if (!villageGround(x, z) || inField(x, z) || nearRiver(x, z, .006)) return no('ground');
  }
  if (!room(rect.x, rect.z, Math.min(rect.hw, rect.hd) * .9)) return no('room');
  const t = sampleFootprint(heightAtXZ, rect.x, rect.z, { halfWidth: rect.hw, halfDepth: rect.hd, rotation: rect.a });
  return Number.isFinite(t.max) && t.rise <= .035 && t.slope <= .3 || no('terrain');
}
// a laid house as the map's item
function villageItem(h, out) {
  const r = Math.hypot(h.hw, h.hd); rnd = streamAt('village-roof', h.x, h.z); roofAt = [h.x, h.z];
  const it = { type: h.type, x: h.x, y: houseBase(h.x, h.z, h.a, Math.min(r, .12)) - rnd() * .0006, z: h.z, a: h.a, s: h.s, roof: pickRoof(h.type === 'kura' ? .1 : h.type === 'town' ? .45 : .6),
    r: Math.min(h.hw, h.hd), settlementKind: h.fabric === 'town' ? 'town' : 'village', fabric: h.fabric, plot: h.plot, road: h.road ?? 1, role: h.role };
  if ((it.type === 'home' || it.type === 'town') && snowCountry(h.x, h.z)) it.sy = SNOW_HOUSE_HEIGHT;
  if (!besideRail(it, Math.max(h.hw, h.hd))) { no('rail'); return null; }
  out.push(it); rememberPlaced(it); VILLAGE_PLAN.houses.push(it); VILLAGE_PLAN.fabric[h.fabric]++;
  return it;
}
const plotOf = (plot, list) => { plot.houses = list; plot.id = VILLAGE_PLAN.plots.length; VILLAGE_PLAN.plots.push(plot); };
function layVillages(all, seeds, villages) {
  const streets = streetIndex(), roads = [];
  getRoadPaths().forEach((route, n) => {
    if (route.kind === 'expressway') return;
    // the stretches of a road that run on the ground (not in a tunnel); each its own street
    let run = [];
    const flush = () => { if (run.length > 1) roads.push({ id: n + '.' + roads.length, halfWidth: route.halfWidth, points: run }); run = []; };
    for (const p of route.points) { if (p.structure === 'tunnel') { flush(); continue; } run.push({ x: p.x, z: p.z, y: p.y, halfWidth: p.halfWidth ?? route.halfWidth, bridge: p.structure === 'bridge' }); }
    flush();
  });
  roads.forEach(road => { for (let i = 1; i < road.points.length; i++) { const a = road.points[i - 1], b = road.points[i];
    streets.add({ ax: a.x, az: a.z, bx: b.x, bz: b.z, h: Math.max(a.halfWidth, b.halfWidth), street: 'road:' + road.id }); } });
  // only the roads that pass through village land carry plots or lanes
  const through = roads.filter(road => road.points.some((p, i) => i % 3 === 0 && (areaAt(p.x + .07, p.z) || areaAt(p.x - .07, p.z) || areaAt(p.x, p.z + .07) || areaAt(p.x, p.z - .07))));
  // built village land no street reaches yet, a seed every so often (layLanes takes each that is still far from one)
  for (let z = Z0; z < Z1; z += .07) for (let x = X0; x < X1; x += .07) { const cx = x + .035, cz = z + .035; if (luAt(cx, cz) === LU.BUILT && areaAt(cx, cz)) seeds.push([cx, cz, facing(cx, cz)]); }
  const lanes = layLanes({ area: areaAt, free: (x, z) => land(x, z) && !nearRiver(x, z, .012) && railDistance(x, z) > .03 && !cleared(x, z, .01), rand: rngFor, streets, roads: through, seeds,
    spacing: (x, z) => fabricAt(x, z, true) === 'town' ? 1.9 : 1 });
  // A fill point can only be village land on built land (areaAt asks luAt === BUILT first), and areaAt's memo answers for
  // .006 round it. So a .025 cell whose point, widened by that, can reach no built cell of the land-use map adds nothing
  // and is passed over before its random numbers are drawn: 10 million cells, about 1% of them near built land (this
  // loop was most of the whole scene's start-up). The same cells are visited in the same order: the plan is unchanged.
  const near = builtNear(.025, .012); const fill = [];
  for (let z = Z0, j = 0; z < Z1; z += .025, j++) for (let x = X0, i = 0; x < X1; x += .025, i++) {
    if (!near(i, j)) continue;
    const r = streamAt('village-fill', x, z), fx = x + r() * .025, fz = z + r() * .025; if (areaAt(fx, fz)) fill.push([fx, fz]); }
  const { houses } = layPlots({ streets, lanes, roads: through, fill, smallStores: ART.model, fabricAt, pickType: pickVillageType, footprint: villageFootprint, fits: villageFits, rand: rngFor,
    yardOk: (x, z) => !inField(x, z) && !nearRiver(x, z, .004) && luAt(x, z) !== LU.WATER && land(x, z) });
  // a plot keeps only the houses that are drawn (the railway may take one: besideRail)
  const byPlot = new Map(); why.laid = houses.length;
  for (const h of houses) { const it = villageItem(h, all); if (it) (byPlot.get(h.plot) || byPlot.set(h.plot, []).get(h.plot)).push(it); }
  byPlot.forEach((list, plot) => plotOf(plot, list));
  byPlot.forEach((list, p) => { p.compound = p.compound && byPlot.has(p.compound) ? p.compound.id : null; });
  VILLAGE_PLAN.lanes.push(...lanes.filter(l => byPlot.size && l.points.length > 1));
  const fronted = new Set(VILLAGE_PLAN.plots.map(p => p.street)); VILLAGE_PLAN.roads.push(...through.filter(r => fronted.has('road:' + r.id)));
  // (a village's middle for its shrine, bamboo and hasa-gi stays its land-use node, as before: buildSettlements)
  VILLAGE_PLAN.lanes.push(...farmTracks(streets), ...approaches(streets));
  // (no lane across a rebuilt place's yard: six ran through them, one over Takada's moat, 12-12)
  { const kept = VILLAGE_PLAN.lanes.filter(l => !l.points.some(p => inFineYard(p.x, p.z))); VILLAGE_PLAN.lanes.length = 0; VILLAGE_PLAN.lanes.push(...kept); }
  addLanes(VILLAGE_PLAN.lanes, { houses: VILLAGE_PLAN.houses });
}
// which village house a yard tree at (x, z) belongs to (the nearest within its plot's reach), and how far the nearest
// lane's edge is: mountain.js yardTree chooses and sizes the tree by it
function villageYardContext(all) {
  const C = .2, cells = new Map(), lanes = streetIndex();
  for (const h of all) { if (!HOUSE_FOOTPRINTS[h.type]) continue; const k = Math.floor(h.x / C) + ',' + Math.floor(h.z / C); (cells.get(k) || cells.set(k, []).get(k)).push(h); }
  for (const l of VILLAGE_PLAN.lanes) for (let i = 1; i < l.points.length; i++) { const a = l.points[i - 1], b = l.points[i]; lanes.add({ ax: a.x, az: a.z, bx: b.x, bz: b.z, h: l.half + P_CHANNEL, street: l.id }); }
  return (x, z) => {
    let best = null;
    for (let i = Math.floor(x / C) - 1; i <= Math.floor(x / C) + 1; i++) for (let j = Math.floor(z / C) - 1; j <= Math.floor(z / C) + 1; j++)
      for (const h of cells.get(i + ',' + j) || []) { const d = Math.hypot(h.x - x, h.z - z); if (d < .14 && (!best || d < best.d)) best = { d, h }; }
    if (!best) return null;
    const f = HOUSE_FOOTPRINTS[best.h.type], hit = lanes.nearest(x, z, .05);
    return { house: { x: best.h.x, z: best.h.z, type: best.h.type, height: f.height * (best.h.s || 1) * (best.h.sy || 1) * pilotScale(x, z, 'house'), metre: .01 * (best.h.s || 1) * pilotScale(x, z, 'house') }, fabric: best.h.fabric || 'city', lane: hit ? hit.d : 1 };
  };
}
const P_CHANNEL = .009; // (a lane's channel beside it: village-props.js)
// a track from each farmstead's yard to the nearest street, along the open ground between the paddies (none across one)
function farmTracks(streets) {
  const out = [];
  for (const plot of VILLAGE_PLAN.plots) {
    if (plot.fabric !== 'farmstead' || plot.houses[0]?.role !== 'main') continue;
    const [a, b] = plot.frontage, sx = (a[0] + b[0]) / 2 + plot.front[0] * .004, sz = (a[1] + b[1]) / 2 + plot.front[1] * .004;
    const tries = [];
    for (let k = 0; k < 8; k++) { const ang = k * Math.PI / 4, hit = streets.nearest(sx + Math.sin(ang) * .2, sz + Math.cos(ang) * .2, .25); if (hit) tries.push(hit); }
    tries.sort((p, q) => Math.hypot(p.px - sx, p.pz - sz) - Math.hypot(q.px - sx, q.pz - sz));
    for (const hit of tries) {
      const L = Math.hypot(hit.px - sx, hit.pz - sz); if (L > .45) break;
      // out of the yard first, then on to the street: a bend at the yard's gate
      const gx = sx + plot.front[0] * .025, gz = sz + plot.front[1] * .025, pts = [{ x: sx, z: sz }];
      let open = true;
      for (const [ax, az, bx, bz] of [[sx, sz, gx, gz], [gx, gz, hit.px, hit.pz]]) { const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / .012));
        for (let i = 1; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; if (i < n || bx !== hit.px) { if (inField(x, z) || nearRiver(x, z, .006) || !land(x, z)) { open = false; break; } } pts.push({ x, z }); }
        if (!open) break; }
      if (!open) continue;
      out.push({ id: 'track:' + out.length, depth: 2, track: true, from: null, joined: hit.seg.street, half: .0045, points: pts }); break;
    }
  }
  return out;
}
// a sight standing among a village's houses gets its own approach from the nearest road to its model's foot. (The
// ground round it stays the sight's: docs/map-rules.md, close up a sight takes its model's own width, and the houses
// keep off it, offSpot; its model's lawn is that ground.)
function approaches(streets) {
  const out = [];
  for (const s of SPOTS) {
    if (!s.model) continue; const x = s.model.position.x, z = s.model.position.z;
    if (!VILLAGE_PLAN.houses.some(h => Math.hypot(h.x - x, h.z - z) < .8)) continue;
    const hit = streets.nearest(x, z, .9); if (!hit) continue;
    const L = Math.hypot(hit.px - x, hit.pz - z), stop = Math.min(.14, L * .4), ex = x + (hit.px - x) / L * stop, ez = z + (hit.pz - z) / L * stop;
    const n = Math.ceil((L - stop) / .015), pts = [];
    for (let i = 0; i <= n; i++) { const t = i / n, bend = Math.sin(t * Math.PI) * .02; pts.push({ x: hit.px + (ex - hit.px) * t - (ez - hit.pz) / L * bend, z: hit.pz + (ez - hit.pz) * t + (ex - hit.px) / L * bend }); }
    // (it ends at the shore of the place's own pond, site-ground.js)
    const dry = pts.findIndex(p => siteGroundAt(p.x, p.z, .01) === 'water'); if (dry >= 0) pts.length = dry;
    if (pts.length < 2) continue;
    out.push({ id: 'approach:' + s.id, depth: 2, approach: true, from: hit.seg.street, joined: null, half: .0065, points: pts });
  }
  return out;
}
// a farmstead out among the fields (散居): its compound faces south, a windbreak behind it (its plot's trees)
function lone(x, z, all) {
  const r = streamAt('farmstead', x, z), fits = rect => {
    const c = Math.cos(rect.a), s = Math.sin(rect.a);
    if (!free(rect.x, rect.z, .02)) return no('lone-free');
    for (const [u, v] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { const px = rect.x + u * rect.hw * c + v * rect.hd * s, pz = rect.z - u * rect.hw * s + v * rect.hd * c;
      if (!land(px, pz) || inField(px, pz) || nearRiver(px, pz, .006)) return no('lone-corner'); }
    const t = sampleFootprint(heightAtXZ, rect.x, rect.z, { halfWidth: rect.hw, halfDepth: rect.hd, rotation: rect.a });
    return (room(rect.x, rect.z, .16) || no('lone-room')) && (Number.isFinite(t.max) && t.rise <= .035 && t.slope <= .3 || no('lone-terrain')); };
  const laid = farmstead(x, z, r, villageFootprint, fits); if (!laid) return null;
  const list = laid.map(h => villageItem(h, all)).filter(Boolean); if (!list.length) return null;
  list.forEach(it => plotOf(it.plot, [it]));
  list.forEach(it => { it.plot.compound = it.plot.compound ? it.plot.compound.id : null; });
  return { x, z };
}
function buildSettlements() {
  const STEP = .22, nodes = [];
  for (let z = Z0; z < Z1; z += STEP) for (let x = X0; x < X1; x += STEP) {
    const cx = x + STEP / 2, cz = z + STEP / 2;
    if (luAt(cx, cz) !== LU.BUILT && luAt(cx + .05, cz) !== LU.BUILT && luAt(cx, cz + .05) !== LU.BUILT) continue;
    nodes.push({ x: cx, z: cz, f: luShare(cx, cz, .2, LU.BUILT, 6) });
  }
  nodes.sort((a, b) => b.f - a.f);
  const blocks = [], villages = [], houses = [], all = [], yard = [], centres = [], seeds = [];
  const near = (x, z, r) => centres.some(c => Math.hypot(c.x - x, c.z - z) < r);
  for (const n of nodes) {
    rnd = streamAt('settlement-node', n.x, n.z);
    const x = n.x + (rnd() - .5) * .08, z = n.z + (rnd() - .5) * .08;
    if (inField(x, z) || !freeBuilt(x, z) || !houseSite(x, z)) continue;
    const kind = n.f >= .55 ? 'town' : n.f >= .25 ? 'village' : n.f >= .03 ? 'farm' : null;
    if (!kind || near(x, z, kind === 'town' ? .5 - .18 * cityAt(x, z) - (n.f > .85 ? .1 : 0) : kind === 'village' ? .32 : .2)) continue; // a big city's blocks close up, and so do a town's where it is all built over
    // below the city (VILLAGE_CITY) a place is laid as a village's plan instead, lanes and plots (layVillages below):
    // its node is only a seed for that and a centre for what lies round it
    if (cityAt(x, z) < VILLAGE_CITY) { seeds.push([x, z, facing(x, z)]); centres.push({ x, z }); if (kind === 'village') villages.push({ x, z }); continue; }
    const c = cluster(x, z, kind, all, yard, n.f); if (!c) continue;
    centres.push(c); (kind === 'town' ? blocks : kind === 'village' ? villages : houses).push(c);
  }
  // farmhouses out among the fields, a house or two with their trees (the generalized land-use map has merged the lone
  // built cells away, so they are scattered here on open farmland near the towns and villages)
  // (散居: at the sites the fields left them, village-layout.js farmsteadSite)
  // DOCUMENTED EXCEPTION to "houses stand only on built land" (the land-use map's extent is real): a farmstead stands on a
  // paddy or field cell. The generalized 100 m land-use map has merged the plain's lone farm compounds into the paddies
  // round them, so their real extent is not in it; the old generator placed its lone farms the same way.
  for (let j = Math.floor(Z0 / FARMSTEAD.grid); j <= Math.ceil(Z1 / FARMSTEAD.grid); j++) for (let i = Math.floor(X0 / FARMSTEAD.grid); i <= Math.ceil(X1 / FARMSTEAD.grid); i++) {
    const site = farmsteadSite(i, j, rngFor, luAt, LU); if (!site) continue;
    const [fx, fz] = site;
    if (inField(fx, fz) || !free(fx, fz, .1) || !houseSite(fx, fz) || cityAt(fx, fz) >= VILLAGE_CITY) continue;
    const c = lone(fx, fz, all); if (c) { centres.push(c); houses.push(c); }
  }
  // infill: built-up land the town and village clusters left open (between their round blocks) gets houses here and
  // there, so a city's outskirts read as built over instead of pale empty ground
  let infill = 0;
  for (let z = Z0; z < Z1; z += .1) for (let x = X0; x < X1; x += .1) {
    rnd = streamAt('infill-cell', x, z);
    // a few tries in each cell, so a plot beside a road or a river is not left empty because the first point fell on it;
    // the more of a city this is, the fewer plots are left open, and some of them carry a mid-rise block
    // (a city's built land is filled: up to four houses to a cell at its densest, where a town's cell gets one)
    if (cityAt(x + .05, z + .05) < VILLAGE_CITY) continue; // (a village's plan, below)
    const want = 1 + Math.floor(cityAt(x + .05, z + .05) * 3.4); let got = 0;
    // where a city is dense its plots are the four quarters of the cell, in rows: houses shrink to less than half
    // their size up close, and scattered points left most of the ground bare there
    const ROW_REACH = .022; // a row house's reach: two of them fit at the rows' pitch of .05 (a house's usual reach, .05, kept every second plot empty)
    const rows = want >= 2, QUARTERS = [[.025, .025], [.075, .025], [.025, .075], [.075, .075]];
    if (rows) { // one cell in five or so is something other than houses
      const cx = x + .05, cz = z + .05, roll = rnd(), sea = bySea(cx, cz); let sum = sea ? VILLAS : 0, piece = sea && roll < VILLAS ? ['villa', 0, 'blue'] : null;
      if (!piece) for (const p of PIECES) { sum += p[1]; if (roll < sum) { piece = p; break; } }
      if (piece && (piece[0] === 'konbini' || piece[0] === 'roadside') && !onStreet(cx, cz)) piece = PIECES[4]; // no road here: a garden house instead
      const use = luAt(cx, cz);
      if (piece && (use === LU.BUILT || use === LU.ROAD || use === LU.OTHER) && luShare(cx, cz, .2, LU.BUILT, 6) >= .5 && room(cx, cz, .05) && freeCity(cx, cz) && !inField(cx, cz) && houseSite(cx, cz)) {
        const a = facing(cx, cz), it = { type: piece[0], x: cx, y: houseBase(cx, cz, a), z: cz, a, roof: piece[2], r: .05, settlementKind: 'town' };
        if (besideRail(it, .05)) { all.push(it); rememberPlaced(it); infill++; continue; }
      }
    }
    for (let t = 0; t < (rows ? 4 : 1 + want * 2); t++) {
      const jx = rnd(), jz = rnd(), fx = x + (rows ? QUARTERS[t][0] + (jx - .5) * .03 : jx * .1), fz = z + (rows ? QUARTERS[t][1] + (jz - .5) * .03 : jz * .1); // (loosely: a real street's houses are not on a lattice)
      // in a city the land-use grid calls much of the middle road or other use; among built land that is city too
      const city = cityAt(fx, fz), use = luAt(fx, fz), urban = city > .3;
      if (use !== LU.BUILT && !(urban && (use === LU.ROAD || use === LU.OTHER))) continue;
      if (rnd() < .35 * (1 - city)) { if (rows) continue; break; }
      if (!room(fx, fz, rows ? ROW_REACH : .05) || !(urban ? freeCity : freeBuilt)(fx, fz) || inField(fx, fz) || !houseSite(fx, fz)) continue;
      if (luShare(fx, fz, .2, LU.BUILT, 6) < .5) break; // only inside towns, not every lone built cell
      const tall = tallAt(fx, fz), type = rnd() < (rows ? tall * .45 : tall * tall * .25) ? 'block' : rnd() < .7 ? 'home' : rnd() < .5 ? 'town' : 'kura', a = facing(fx, fz) + (rnd() - .5) * (rows ? .7 : .3);
      roofAt = [fx, fz]; const it = { type, x: fx, y: houseBase(fx, fz, a), z: fz, a, roof: type === 'block' ? 'flat' : pickRoof(.55), r: rows ? ROW_REACH : .05, settlementKind: 'town' };
      if (type !== 'block' && type !== 'kura' && snowCountry(fx, fz)) it.sy = SNOW_HOUSE_HEIGHT;
      if (type === 'block') it.sy = 1 + tall * (.2 + rnd() * .9);
      if (urban && !besideRail(it, .05)) continue; // (a house's real half-width, not its reach among the rows)
      if (rows && type !== 'block') it.s = .8 + rnd() * .4; // houses of unequal size
      all.push(it); rememberPlaced(it); infill++; if (++got >= (rows ? 4 : want)) break;
    }
  }
  layVillages(all, seeds, villages);
  const city = cityBlocks();
  // No bare ground in a town: every plot of built land that carries no house is something else, a pocket park, a
  // kitchen garden, a small car park or a clump of trees. Also inside the Niigata core, round its own houses.
  city.forEach(h => rememberPlaced({ x: h.x, z: h.z, r: Math.min(.05, h.r ?? .04) }));
  let fillers = 0;
  for (let z = Z0; z < Z1; z += .05) for (let x = X0; x < X1; x += .05) {
    const use = luAt(x, z); if (use !== LU.BUILT && use !== LU.OTHER) continue;
    if (cityAt(x, z) < Math.max(FILL_FROM, VILLAGE_CITY)) continue;
    rnd = streamAt('fill-plot', x, z);
    const fx = x + (rnd() - .5) * .03, fz = z + (rnd() - .5) * .03, roll = rnd();
    if (!room(fx, fz, FILL_REACH) || !freeCity(fx, fz) || inField(fx, fz) || luShare(fx, fz, .2, LU.BUILT, 6) < .5 || !houseSite(fx, fz, 0, FILL_REACH)) continue;
    const type = roll < .3 ? 'trees' : roll < .55 ? 'plot' : roll < .8 ? 'pocket' : 'yard', a = facing(fx, fz) + (rnd() - .5) * .8;
    const it = { type, x: fx, y: houseBase(fx, fz, a, FILL_REACH), z: fz, a, roof: type === 'yard' ? 'flat' : 'slate', r: FILL_REACH, s: .9 + rnd() * .5, settlementKind: 'town', filler: true };
    if (!besideRail(it, FILL_REACH)) continue;
    all.push(it); rememberPlaced(it); fillers++;
  }
  console.info('settlements: fillers', fillers);
  const townHouses = all.filter(it => it.filler || !cityReplaces(it.x, it.z)), shown = townHouses.concat(city);
  const shownYard = yard.filter(it => !cityReplaces(it.x, it.z));
  restoreHouseVariety(townHouses, shown, shownYard);
  if (ART.model) {
    for (const h of shown) treeGround.house(h, pilotScale(h.x,h.z,'house'));
    for (const lane of VILLAGE_PLAN.lanes) treeGround.path(lane.points, lane.half + P_CHANNEL);
  }
  setYardContext(villageYardContext(shown));
  drawHouses(shown, rnd); draw(shownYard, 1, 'lodfar'); draw(shownYard, 0, 'lodnear');
  plantHomeWindbreaks();
  setYardContext(null);
  const byType = {}; townHouses.forEach(h => { byType[h.type] = (byType[h.type] || 0) + 1; });
  buildVillageProps(VILLAGE_PLAN);
  console.info('settlements: village plan', VILLAGE_PLAN.lanes.length, 'lanes,', VILLAGE_PLAN.plots.length, 'plots,', JSON.stringify(VILLAGE_PLAN.fabric));
  console.info('settlements:', infill, 'infill,', blocks.length, 'towns,', villages.length, 'villages,', houses.length, 'farms,', all.length, 'houses,', yard.length, 'yard trees, models:', JSON.stringify(byType));
  return { blocks: blocks.filter(it => !cityReplaces(it.x, it.z)), villages: villages.filter(it => !cityReplaces(it.x, it.z)), houses }; // the city supplies its own streets; no extra generic hamlet/harbour on top
}

// ---------- the hamlets' windbreaks, hasa-gi rows and rice racks (B3, 12-09) ----------
// After niigata-art-lab scene-desc/DESIGN.md (「二」「四」「五」「七」) and japan-community/DESIGN-PARTS.md:
//   · 屋敷林: a farm compound's row of cedars is mountain.js's (plantVillageGroves, 12–18 m since B3); a hamlet's other
//     houses get two to four at their plot's north-west corner, half of them (west and back: the winter wind is from the
//     north-west — the design's choice, 估), none in a town street's plot
//   · はさ木: a row along one edge of some paddies by the hamlets, on the levee just outside the paddy, a tree every
//     2.5 m (2–3 m), every tree of a row leaning the same way; in autumn half the rows carry one stretch of 5–10 bays of
//     rice (the design: one or two stretches a block)
//   · 稲架: some other paddies by the hamlets get a free-standing bamboo rack of 4–8 bays on a levee, autumn only
// The rates are 估: the design says only "in some hamlets", japan-look/README.md that the rows remain in a few.
export const HASA = Object.freeze({ rows: .3, perHamlet: 2, racks: .08, rice: .5, spacing: 2.5, metre: .0075, tone: .25, windbreak: .5 });
const PLOT_TOP = .009; // (houses.js: a plot's top above its house's base)
function insideHouse(h, x, z, pad) {
  const f = HOUSE_FOOTPRINTS[h.type]; if (!f) return Math.hypot(h.x - x, h.z - z) < .03 + pad;
  const k = (h.s || 1) * pilotScale(h.x, h.z, 'house'), ux = x - h.x, uz = z - h.z, c = Math.cos(h.a ?? 0), s = Math.sin(h.a ?? 0);
  return Math.abs(ux * c - uz * s) < f.halfWidth * k + pad && Math.abs(ux * s + uz * c) < f.halfDepth * k + pad;
}
function plantHomeWindbreaks() {
  let n = 0;
  for (const plot of VILLAGE_PLAN.plots) {
    const main = plot.houses?.find(h => h.role === 'main'), poly = plot.poly;
    if (!main || !poly || main.type === 'farm' || plot.fabric === 'town' || plot.yard === 'back' || !HOUSE_FOOTPRINTS[main.type]) continue;
    const r = rngFor('home-windbreak', main.x.toFixed(4), main.z.toFixed(4)); if (r() > HASA.windbreak) continue;
    const k = (main.s || 1) * pilotScale(main.x, main.z, 'house'), metre = .01 * k, y = SURF + (main.y ?? heightAtXZ(main.x, main.z)) + PLOT_TOP * k;
    // the plot's corner farthest to the north-west, and the two edges from it
    let ci = 0; poly.forEach((p, i) => { if (p[0] + p[1] < poly[ci][0] + poly[ci][1]) ci = i; });
    const c = poly[ci], want = 2 + Math.floor(r() * 3);
    for (let t = 0; t < want; t++) {
      const e = poly[(ci + (t % 2 ? 1 : 3)) % 4], along = (1.5 + 3 * Math.floor(t / 2) + r()) * metre, L = Math.hypot(e[0] - c[0], e[1] - c[1]) || 1;
      const cx = poly.reduce((a, p) => a + p[0], 0) / 4, cz = poly.reduce((a, p) => a + p[1], 0) / 4, ix = cx - c[0], iz = cz - c[1], il = Math.hypot(ix, iz) || 1;
      const x = c[0] + (e[0] - c[0]) / L * along + ix / il * 1.5 * metre, z = c[1] + (e[1] - c[1]) / L * along + iz / il * 1.5 * metre;
      if (plot.houses.some(h => insideHouse(h, x, z, 1.2 * metre))) continue;
      const before = yardTree(x, y, z, metre * (12 + 6 * r()), 'cedar', 'windbreak'); if (before) n++;
    }
  }
  console.info('settlements: home windbreak cedars asked', n);
}
function hasaForms() {
  if (KIT.scene_hasagi_a) return;
  [...'abc'].forEach(v => {
    const fine = hasagiTree(LOOK, rngFor('hasagi-form', v), true, HASA.tone), plain = hasagiTree(LOOK, rngFor('hasagi-form', v), false, HASA.tone);
    const leaf = geo => ({ name: 'leaf', geo, soft: true, leafPalette: LOOK.colors.hasagi });
    KIT['scene_hasagi_' + v] = { lod0: [{ name: 'wood', geo: fine.wood }, leaf(fine.leaf)], lod1: [{ name: 'wood', geo: plain.wood }, leaf(plain.leaf)], size: [4.5, fine.height, 3] };
  });
  KIT.scene_hasarice = { lod0: [{ name: 'wood', geo: riceBay(LOOK, rngFor('hasa-rice'), true, HASA.spacing), autumn: true }], lod1: [{ name: 'wood', geo: riceBay(LOOK, rngFor('hasa-rice'), false, HASA.spacing), autumn: true }], size: [2.5, 4, .7] };
  const rf = riceRack(LOOK, rngFor('rice-rack'), true), rp = riceRack(LOOK, rngFor('rice-rack'), false);
  KIT.scene_hasarack = { lod0: [{ name: 'wood', geo: rf.pole, autumn: true }, { name: 'wood', geo: rf.rice, autumn: true }], lod1: [{ name: 'wood', geo: rp.pole, autumn: true }, { name: 'wood', geo: rp.rice, autumn: true }], size: [2.5, 1.9, 1] };
}
export const HASA_COUNTS = { rows: 0, trees: 0, rice: 0, racks: 0 }, HASA_SITES = []; // (where each row and rack starts: for review tools)
// Working rice racks and bamboo are special agricultural assets, not forest
// billboards. Their bases still obey every reservation used by the ordinary woods.
export const farmRoots = [];
function safeFarmRoot(x,z) {
  if(!ART.model)return true;
  const use=luAt(x,z), coast=shoreAt(x,z);
  return ![LU.WATER,LU.BEACH,LU.ROAD,LU.RAIL].includes(use) && onLand(lonOf(x),latOf(z)) &&
    (!coast || coast.d<-.09 && (coast.d<=-.36 || use===LU.FOREST || coast.pine>0)) &&
    !waterNear(x,z,.01) && !nearRiver(x,z,.01) && forestRoadClear(x,z,.005) && !treeGround.conflict(x,z);
}
function hasaRows() {
  hasaForms();
  const out = [], M = HASA.metre, cells = new Set(), C = .25, perCell = new Map();
  for (const h of VILLAGE_PLAN.houses) if (h.fabric !== 'town') cells.add(Math.floor(h.x / C) + ',' + Math.floor(h.z / C));
  const byHamlet = (x, z) => { const i = Math.floor(x / C), j = Math.floor(z / C); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (cells.has((i + a) + ',' + (j + b))) return true; return false; };
  const ok = (x, z) => land(x, z) && !shoreBand(x, z) && offSpot(x, z) && !spotPropBlocked(x,z,HASA.metre*2.8,'稻架／はさ木') && !nearRail(x, z) && !nearRiver(x, z, .012) && !onTransport(x, z) && !cleared(x, z, .02) && luAt(x, z) !== LU.WATER && luAt(x, z) !== LU.BUILT && !isUnderRidge(x, z);
  for (const p of PARCELS) {
    if (p.fill || luAt(p.x, p.z) !== LU.PADDY || !byHamlet(p.x, p.z)) continue; // (rice is hung by paddies, not by the vegetable fields)
    const r = rngFor('hasagi-row', p.x.toFixed(4), p.z.toFixed(4)), roll = r(), Mp = M * pilotScale(p.x, p.z, 'house'); // (distances: a metre as the houses here are drawn)
    if (roll >= HASA.rows + HASA.racks) continue;
    const e = Math.floor(r() * 4), a0 = p.q[e], b0 = p.q[(e + 1) % 4], L = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]); if (L < 12 * Mp) continue;
    const tx = (b0[0] - a0[0]) / L, tz = (b0[1] - a0[1]) / L, mx = (a0[0] + b0[0]) / 2 - p.x, mz = (a0[1] + b0[1]) / 2 - p.z, out1 = (tz * mx - tx * mz) > 0 ? 1 : -1;
    const nx = tz * out1, nz = -tx * out1, turn = Math.atan2(-tz, tx);
    const cell = Math.floor(p.x / .5) + ',' + Math.floor(p.z / .5);
    if (roll < HASA.rows && (perCell.get(cell) || 0) < HASA.perHamlet) { // a row on the levee, .8 m outside the paddy (two at most to a hamlet's stretch of paddies, .5 across)
      perCell.set(cell, (perCell.get(cell) || 0) + 1);
      const n = Math.min(60, Math.floor((L - 3 * Mp) / (HASA.spacing * Mp))), flip = r() < .5, v = 'abc'[Math.floor(r() * 3)], at = [];
      for (let i = 0; i < n; i++) {
        const s = 1.5 * Mp + i * HASA.spacing * Mp + (r() - .5) * .3 * Mp, x = a0[0] + tx * s + nx * .8 * Mp, z = a0[1] + tz * s + nz * .8 * Mp, w = 'abc'[(i + 'abc'.indexOf(v) + Math.floor(r() * 2)) % 3];
        if (!ok(x, z) || !safeFarmRoot(x,z)) { at.push(null); continue; }
        if(ART.model)farmRoots.push([x,z,'hasa']);
        const it = { asset: 'scene_hasagi_' + w, x, y: heightAtXZ(x, z) - .0004, z, a: turn + (flip ? Math.PI : 0) + (r() - .5) * .3, s: M * (.92 + .16 * r()) };
        out.push(it); at.push(it); HASA_COUNTS.trees++;
      }
      HASA_COUNTS.rows++; if (at.find(Boolean)) HASA_SITES.push({ kind: 'row', x: at.find(Boolean).x, z: at.find(Boolean).z, rice: false });
      if (r() < HASA.rice && n >= 8) { const bays = 5 + Math.floor(r() * 6), from = Math.floor(r() * Math.max(1, n - bays));
        for (let i = from; i < Math.min(n - 1, from + bays); i++) { const t = at[i]; if (!t || !at[i + 1]) continue;
          out.push({ asset: 'scene_hasarice', x: t.x, y: t.y, z: t.z, a: turn, s: M }); HASA_COUNTS.rice++; if (HASA_SITES.at(-1)) HASA_SITES.at(-1).rice = true; } }
    } else if (roll >= HASA.rows) { // a rack on the paddy's levee, 1.5 m outside it (inside, the standing rice hid it)
      const bays = 4 + Math.floor(r() * 5), from = 3 * Mp + r() * Math.max(0, L - (bays * 2.5 + 6) * Mp);
      for (let i = 0; i < bays; i++) { const s = from + i * 2.5 * Mp, x = a0[0] + tx * s + nx * 1.5 * Mp, z = a0[1] + tz * s + nz * 1.5 * Mp;
        if (!ok(x, z)) continue; out.push({ asset: 'scene_hasarack', x, y: heightAtXZ(x, z), z, a: turn, s: M }); HASA_COUNTS.racks++; }
      if (bays) HASA_SITES.push({ kind: 'rack', x: a0[0] + tx * from + nx * 1.5 * Mp, z: a0[1] + tz * from + nz * 1.5 * Mp, rice: true });
    }
  }
  console.info('settlements: hasa-gi', JSON.stringify(HASA_COUNTS));
  return out;
}

// ---------- what the town layer adds around them ----------
function buildSurroundings({ blocks, villages }) {
  const extra = [];
  // a shrine in the edge of the wood near a village (most villages have one), facing the village
  villages.forEach(v0 => {
    rnd = streamAt('village-shrine', v0.x, v0.z);
    if (rnd() > .45) return;
    for (const r of [.45, .6, .75]) for (let i = 0; i < 8; i++) {
      const a = (i + rnd()) * Math.PI / 4, x = v0.x + Math.sin(a) * r, z = v0.z + Math.cos(a) * r;
      if (luAt(x, z) !== LU.FOREST || !room(x, z, .24) || !free(x, z, .2) || inField(x, z) || !houseSite(x, z, 0, .12)) continue;
      extra.push(settle(x, z, 'scene_shrine_a', .24, Math.atan2(v0.x - x, v0.z - z))); return;
    }
  });
  // bamboo by some farmyards
  villages.forEach(v0 => {
    rnd = streamAt('village-bamboo', v0.x, v0.z);
    if (rnd() > .35) return;
    for (let i = 0; i < 3; i++) {
      const a = rnd() * 6.28, x = v0.x + Math.sin(a) * .36, z = v0.z + Math.cos(a) * .36;
      if (room(x, z, .03) && free(x, z, .1) && !inField(x, z) && safeFarmRoot(x,z)) {
        if(ART.model)farmRoots.push([x,z,'bamboo']);
        extra.push(Object.assign(settle(x, z, 'tree_bamboo_' + pick('abc'), .03, rnd() * 6.28), { s: KIT_SCALE.tree * .8 }));
      }
    }
  });
  // hasa-gi rows はさ木 along the paddies' edges by the hamlets, and rice racks in some paddies (autumn): hasaRows below
  const rows = hasaRows();
  // fishing harbours where a town meets the sea, facing it
  const harbours = [];
  [...blocks, ...villages].forEach(t => {
    rnd = streamAt('fishing-harbour', t.x, t.z);
    if (harbours.some(h => Math.hypot(h.x - t.x, h.z - t.z) < 2.2)) return;
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, dx = Math.sin(a), dz = Math.cos(a);
      const ground = (x, z) => onLand(lonOf(x), latOf(z)); // a harbour faces the sea, not the edge of the drawn land
      if (ground(t.x + dx * .45, t.z + dz * .45)) continue;
      let r = .2; while (r < .45 && ground(t.x + dx * r, t.z + dz * r)) r += .03; // the shore
      const x = t.x + dx * (r - .08), z = t.z + dz * (r - .08);
      // (a rebuilt place, sight-fine.js, by its real footprint, crowns and all, not the circle round its longest side: once
      // Myosenji was drawn 1.4 times larger that circle took Sawata's harbour, which stood well clear of it, 12-13)
      if (!room(x, z, .2) || nearSpot(x, z, .3, s => s.fine) || spotPropBlocked(x, z, .2 + SPOT_PROP_MARGIN)) continue;
      harbours.push(settle(x, z, 'scene_harbor_a', .2, a)); return;
    }
  });
  const leaf = it => it.asset.startsWith('tree_bamboo') ? broadMats[2].color : undefined;
  const around = [...extra, ...harbours, ...rows].filter(it => !spotPropBlocked(it.x,it.z,it.s*(KIT[it.asset]?.size?.[0] || 2)/2,'村落零件'));
  draw(around, 1, 'lodfar', leaf); draw(around, 0, 'lodnear', leaf);
  return extra.length + harbours.length + rows.length;
}

export function buildSettle() {
  setHouseMark(houseMark);
  spotDisks = SPOTS.map(spotDisk); fineBoxes = SPOTS.filter(s => s.fine && s.model).map(fineBox);
  try {
    const trees = ART.model ? 0 : buildWoods(), s = buildSettlements(), around = buildSurroundings(s);
    return { trees, blocks: s.blocks.length, villages: s.villages.length, houses: s.houses.length, around };
  } finally { spotDisks = null; fineBoxes = null; }
}
