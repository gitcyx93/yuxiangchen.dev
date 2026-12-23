// Things that only appear up close, the way games add detail near the camera — and only around the spot you look at:
// a few hand-made landmarks (sized for emphasis, not to scale), plus houses and little forests placed from the land-use grid.
// The houses and trees are cut into square tiles; only the tiles around the view's centre are drawn.
import * as THREE from 'three';
import { ART } from './art.js';
import { requestTree } from './tree-ground.js';
import { addNatureSights, updateNatureSights } from './nature-sight-models.js';
import { freezeStaticMatrices } from './static-matrices.js';
import { rngFor } from './random.js';
const rnd = rngFor('details');
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, renderer, camera, sun, invalidateShadows, controls, P, K, KX, SURF, SEA } from './scene.js';
import { D } from './data.js';
import { G100 } from './lu100.js';
import { CITY_ENABLED, CITY_ANCHORS } from './city-layout.js';
import { bridgeAcross } from './city-water.js';
import { setFade, setLandmarkFade, setSeasonWeight } from './fade.js';
import { houseNodeShareEnabled } from './webgpu-house-node-sharing.js';
import { stageTileObjectFade } from './tile-object-fade.js';
import { heightAtXZ } from './relief.js';
import { groundCols } from './ground.js';
import { across } from './water-map.js';
import { inField } from './fields.js';
import { TREE, TREE_LOAD, cedarMat, pineMat, broadMats, autumnTurn, natureTreeMaterial } from './trees.js';
import { spotPropBlocked } from './spot-clearance.js';
import { nearRail, nearRiver, onLand, onSado, eachCell, NO_TREES, nearSpot, isUnderRidge, treeKind, riverMat, sideMat, mtnMat, treeMats, sakuraMat, topMat } from './world.js';
import { WITHIN, MODEL_FORMS, PIXELS, woodsDetail } from './show-law.js';
import { FADE, STAGE_CHANGE, toward } from './motion-law.js';
import { pilotScale } from './mountain.js';
import { HOUSE_TYPIFY_MAX } from './scale-law.js';
import { progressiveBuilds, enqueueSceneBuild } from './scene-builds.js';
import { nameLayer } from './far-layers.js';
import { houseInstanceMatrix } from './map-material-nodes.js';
import { registerHousePCFTile } from './three-house-pcf-batch.js';
import { registerRigidDetail, rigidDetailBatchSupported } from './three-rigid-detail-batch.js';
import { orderHasaCells, prepareHasaTile, registerHouseColourTile } from './three-house-colour-batch.js';
import { installHousePages } from './house-batch.js';
import { registerStaticHouse } from './native-static-surface.js';
import { stageHouseNodes } from './webgpu-house-node-sharing.js';
import { NATIVE_MAP_REQUESTED, registerNativeHouse } from './native-map/registry.js';
import { hasaMarkIndex, ROOF_SNOW } from './kit.js';
import { SIGHT_FINE_ON, SIGHT_FINE, fineGrove, fineCrownColours } from './sight-fine.js';
import { seasonPalette, seasonUniforms, SEASON_KEYS } from './season-blend.js';
import { fineSightMetre } from './scale-law.js';
import { S } from './state.js';
import { WIND } from './season-blend.js';

// ground kept clear of the map's houses and trees, [x, z, radius]: the airport
export const CLEAR = [];
export const cleared = (x, z, pad = 0) => CLEAR.some(([a, b, r]) => Math.hypot(x - a, z - b) < r + pad); // pad: the thing's own half-size
export const DETAIL_DIST = WITHIN.landmark; // landmarks pop up inside this camera distance
const NEAR_DIST = WITHIN.houses;          // houses and forests start a little closer
const CLOSE_DIST = WITHIN.closeLayer;         // and the closest layer — dense woods, hedgerows, field sheds, bushes, houses along the lanes — closer still
const TILE = 5;                // tile size in map units (about 14 km)
// each tier is drawn between these camera distances [nearer than, farther than]: the county layer (L0, 'far') above 40–45,
// the region layer (L1) from 45 down to 20, the town layer (L2) below 20 (README: scale layers); a thing shown in two
// neighbouring tiers crossfades where they overlap
// lodfar / lodnear: the same things drawn with their simpler model from afar and their fuller one closer, crossfading
// between 26 and 32 — nothing appears or disappears as you zoom, it only gets sharper
// beach: the bathing beaches' parasols and huts (shore.js), only once you are fairly close (user 11-05)
const TIERS = { beach: [WITHIN.beach, 0],
  near: [NEAR_DIST, 0], close: [CLOSE_DIST, 0], lodfar: [Infinity, MODEL_FORMS.plainBeyond], lodnear: [MODEL_FORMS.fullWithin, 0], always: [Infinity, -1], woods: [Infinity, -1] };
// these cover the whole view, not only a patch around its centre
const WIDE = new Set(['lodfar', 'lodnear']);
// a tier of another layer's own (season-things-layer.js: each season's thing its own mid distances); wide: over the
// whole view, in big tiles, as lodfar is
const OWN_WIDE = new Set();
export function addTier(name, range, wide = false) { TIERS[name] = range; if (wide) { OWN_WIDE.add(name); BIG.add(name); } }
// how far from the point you zoom toward detail is drawn: it starts as a patch in the middle of the screen and,
// as you keep zooming, fills the view — so detail grows out from where you look instead of appearing everywhere at once
const reach = dist => 1.5 + dist * .19;
const details = [];            // {g, k}: landmark groups that grow in with a bounce
let rafts;
const tiles = new Map();       // "i,j" → {x, z, meshes: [], k}: instanced houses and trees of one tile

const fm = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .85, flatShading: true }, o));
const holeMat = fm(0x23262e), woodMat = fm(0x8a5a3b);

function mesh(geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; }
function detail(lon, lat, y = SURF, far = DETAIL_DIST) {
  const [x, z] = P(lon, lat), g = new THREE.Group(); g.position.set(x, y, z); g.visible = false;
  const fade = renderer.backend?.isWebGPUBackend && houseNodeShareEnabled(globalThis.location?.search) ? setLandmarkFade : setFade;
  scene.add(g); details.push({ g, k: 0, far, fade }); return g;
}
// a rough rock: a many-sided column whose corners are pushed in and out and whose top is tilted, so no two are alike
// and none is a neat hexagon; base on y = 0
function rock(r, h, taper = .78) {
  const geo = new THREE.CylinderGeometry(r * taper, r, h, 7, 3); geo.translate(0, h / 2, 0);
  const p = geo.attributes.position, jit = Array.from({ length: 7 }, () => .75 + rnd() * .5), tilt = (rnd() - .5) * .5;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), k = jit[((Math.round(a / (Math.PI * 2 / 7)) % 7) + 7) % 7];
    p.setXYZ(i, x * k, y + (y > h * .9 ? x * tilt : 0), z * k);
  }
  geo.computeVertexNormals(); return geo.toNonIndexed();
}
const pineTop = fm(0x4f7a4c); // Senkaku's tops carry low pines: dark green the year round
function shade(g) { g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); }
function lake(g, rx, rz, y = .1) {
  const w = mesh(new THREE.CircleGeometry(1, 40), riverMat, 0, y, 0); w.rotation.x = -Math.PI / 2; w.scale.set(rx, rz, 1); g.add(w);
  const sh = mesh(new THREE.RingGeometry(1, 1.13, 40), sideMat, 0, y - .01, 0); sh.rotation.x = -Math.PI / 2; sh.scale.set(rx, rz, 1); g.add(sh);
}

const RAFTS = { lonlat: [138.437, 38.064], w: .1, d: .07 }; // Lake Kamo's oyster racks: where, and each one's size in map units
export function buildDetails() {
  // Lake Kamo on Sado: the coastline already shows it as water joined to Ryotsu Bay, so just the oyster rafts float on it
  {
    // (12-12: they were eight slabs .3 across, each wider than the ferry terminal, and lay on the shore east of the lake.
    // Now racks of poles a third that size, on the lake itself.)
    const g = rafts = detail(RAFTS.lonlat[0], RAFTS.lonlat[1], SEA), { w, d } = RAFTS;
    for (let i = 0; i < 8; i++) { const x = (i % 4 - 1.5) * w * 1.45, z = (Math.floor(i / 4) - .5) * d * 1.7;
      for (let k = 0; k < 4; k++) g.add(mesh(new THREE.BoxGeometry(w, .012, .008), woodMat, x, .075, z + (k / 3 - .5) * d));
      for (let k = 0; k < 5; k++) g.add(mesh(new THREE.BoxGeometry(.008, .012, d), woodMat, x + (k / 4 - .5) * w, .085, z)); }
    shade(g);
  }

  // Senkaku Bay's stacks, Imori Pond, Lake Daigenta (nature-sight-models.js); the older flat pictures draw the pond below
  if (ART.model) addNatureSights(detail, g => { const d = details.find(d => d.g === g); d.fade(g, d.k); });
  else {
    const g = detail(138.209, 36.879); lake(g, 1.1, .8);
    const tri = (pts, c, o, y) => {
      const sh = new THREE.Shape(); pts.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]));
      const m = mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o }), 0, y, 0); m.rotation.x = -Math.PI / 2; g.add(m);
    };
    tri([[-.85, .45], [-.85, -.45], [.55, 0]], 0x3f7f4f, .55, .12); tri([[.15, .13], [.15, -.13], [.55, 0]], 0xffffff, .8, .125);
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * .3 + i * .5, x=Math.cos(a)*1.35, z=Math.sin(a)*1.05;
      g.add(mesh(TREE.cedar, natureTreeMaterial(treeMats[1]),x,0,z));
    }
    shade(g);
  }

  // Niigata: Bandai Bridge (万代橋), six low stone arches across the Shinano between Bandai and Furumachi, coming closer
  // (below 30). It follows the map's river (water-map.js, the 100 m network): it stands on the river at its surveyed
  // spot, square across it, as long as the river is wide there; the city's own water (city-water.js) fits it finally
  {
    const g = detail(139.0545, 37.9175, SURF, 30), stone = fm(0xdcd4c0);
    let L = .62;
    const a = across(g.position.x, g.position.z); // the river there (water-map.js): its middle, which way across, how wide
    if (a) { g.position.x = a.x; g.position.z = a.z; g.rotation.y = Math.atan2(-a.dz, a.dx); L = Math.max(.12, a.width + .05); } // the deck (local x) across
    const fitted = bridgeAcross(G100.city, ...P(139.0545, 37.9175), Math.sin(g.rotation.y), Math.cos(g.rotation.y));
    if (fitted) { g.position.x = fitted.x; g.position.z = fitted.z; g.rotation.y = fitted.angle; L = fitted.length; }
    g.name = 'bandaiBridge';
    const n = 6, w = L / n;
    g.add(mesh(new THREE.BoxGeometry(L + .06, .014, .055), stone, 0, .05, 0));
    [-.0285, .0285].forEach(z => g.add(mesh(new THREE.BoxGeometry(L + .06, .01, .006), stone, 0, .062, z))); // parapets
    for (let i = 0; i < n; i++) {
      const arch = mesh(new THREE.TorusGeometry(w * .42, .007, 4, 10, Math.PI), stone, -L / 2 + w * (i + .5), .04 - w * .42 + .012, 0);
      arch.scale.z = 6; g.add(arch);
      if (i) g.add(mesh(new THREE.BoxGeometry(.016, .06, .05), stone, -L / 2 + w * i, .02, 0)); // piers
    }
    shade(g); if(rigidDetailBatchSupported(renderer))registerRigidDetail(g);
  }

  // Senkaku Bay on Sado: jagged rocks standing in the sea along the cliffs, and a tour boat. Only stacks clear of the
  // land are kept, so none ends up on the shore (Aikawa is just to the south). They are the cliffs' own pale stone with
  // green tops, a little lower than the land, so they read as pieces broken off the coast rather than towers
  {
    const [lon0, lat0] = [138.232, 38.089], g = detail(lon0, lat0, 0); // the stacks stand from the sea floor, so only their tops show
    for (let i = 0; i < 16; i++) {
      // broad blocks of uneven height close under the cliff, a few smaller ones further out
      const out = rnd(), h = (1.35 + rnd() * .55 - out * .4) * .2, r = (.26 + rnd() * .14 - out * .12) * .38, x = -.24 - out * .5, z = (i - 8) * .12 + (rnd() - .5) * .06; // (sizes were five times this: one wall of rock, not stacks)
      if ([[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([a, b]) => onLand(lon0 + (x + a) / KX, lat0 - (z + b) / K))) continue;
      if (ART.model) { for (let k = 0; k < 8; k++) rnd(); if (rnd() < .75) for (let k = 0; k < 10; k++) rnd(); continue; } // (the stacks are nature-sight-models.js's; what is built after keeps its own draws)
      g.add(mesh(rock(r, h), sideMat, x, -.04, z));
      if (rnd() < .75) g.add(mesh(rock(r * .62, .05, .5), pineTop, x + (rnd() - .5) * r * .3, h - .07, z + (rnd() - .5) * r * .3)); // a tuft of pines on top
    }
    // the sightseeing boat: a yellow hull with a pointed bow, a white cabin with wide windows (a plain box until 11-06)
    const boat = new THREE.Group(); boat.position.set(-.75, .02, .1);
    const hs = new THREE.Shape(); hs.moveTo(-.06, -.15); hs.lineTo(.06, -.15); hs.lineTo(.06, .07); hs.quadraticCurveTo(.06, .13, 0, .17); hs.quadraticCurveTo(-.06, .13, -.06, .07); hs.lineTo(-.06, -.15);
    const hg = new THREE.ExtrudeGeometry(hs, { depth: .05, bevelEnabled: false }); hg.rotateX(-Math.PI / 2); boat.add(mesh(hg, fm(0xffd23f)));
    boat.add(mesh(new THREE.BoxGeometry(.1, .05, .14), fm(0xf6f6f3), 0, .075, .0), mesh(new THREE.BoxGeometry(.104, .025, .144), holeMat, 0, .08, 0), mesh(new THREE.BoxGeometry(.11, .01, .15), fm(0x2f6fc0), 0, .105, 0));
    if (!onLand(lon0 - .75 / KX, lat0 - .1 / K)) g.add(boat);
    shade(g);
  }

  // Niigata Airport, by the coast north-east of the city: the main runway (roughly east–west), a terminal, the control
  // tower and a plane at the gate. Sized for the eye like the other landmarks; houses and trees keep off it (CLEAR)
  {
    const [lon0, lat0] = CITY_ENABLED ? CITY_ANCHORS.airport : [139.093, 37.95], g = detail(lon0, lat0), ry = -.17; // west of the (widely drawn) Agano river mouth, as the real one is
    g.name = 'niigataAirport'; if (CITY_ENABLED) g.scale.setScalar(.65);
    const tarmac = fm(0x8d9096), paint = fm(0xffffff), wall = fm(0xeef1f3), glass = fm(0x6f97b8);
    const rw = mesh(new THREE.BoxGeometry(1.4, .03, .2), tarmac, 0, .015, 0); rw.rotation.y = ry; g.add(rw);
    for (let i = 0; i < 7; i++) { const m = mesh(new THREE.BoxGeometry(.1, .01, .025), paint, (i - 3) * .19, .035, 0); m.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), ry); m.rotation.y = ry; g.add(m); }
    const ap = mesh(new THREE.BoxGeometry(.5, .025, .26), tarmac, .2, .012, .3); ap.rotation.y = ry; g.add(ap); // apron
    const tm = mesh(new THREE.BoxGeometry(.46, .12, .14), wall, .2, .06, .5); tm.rotation.y = ry; g.add(tm);
    const tg = mesh(new THREE.BoxGeometry(.47, .035, .15), glass, .2, .08, .5); tg.rotation.y = ry; g.add(tg);
    g.add(mesh(new THREE.CylinderGeometry(.025, .03, .3, 6), wall, -.12, .15, .5), mesh(new THREE.CylinderGeometry(.05, .04, .06, 8), glass, -.12, .33, .5));
    // a plane at the gate: fuselage, wings and tail
    const pl = new THREE.Group(); pl.position.set(.2, .05, .28); pl.rotation.y = ry + Math.PI / 2; g.add(pl);
    const body = mesh(new THREE.CylinderGeometry(.025, .02, .3, 8), paint, 0, 0, 0); body.rotation.x = Math.PI / 2; pl.add(body);
    pl.add(mesh(new THREE.BoxGeometry(.3, .008, .06), paint, 0, 0, .01), mesh(new THREE.BoxGeometry(.1, .006, .03), paint, 0, .01, -.13), mesh(new THREE.BoxGeometry(.006, .06, .04), fm(0x2b6cb0), 0, .035, -.13));
    shade(g); if(rigidDetailBatchSupported(renderer))registerRigidDetail(g); CLEAR.push([...P(lon0, lat0), 1.1]);
  }

  // cherry rows where Niigata goes to see the blossom: the Kajikawa embankment in Shibata, and Murakatsu Park in Gosen
  // (the third, Takada castle, is part of the Takada place model)
  cherries(139.335, 37.948, 15, 2.6, .5); cherries(139.185, 37.687, 9, 1.2, -.3);

  // A hidden group still needs its actual fade materials before the first
  // approach, not a separate private program for every piece on that frame.
  if (ART.model) for (const d of details) d.fade(d.g, d.k);

  // houses, villages and woods: settle.js (buildSettle), from the 100 m land-use grid and Astra's kit.
  // (The code-built towns, woods and closest layer they replace are in the Git history, before 2026-10-31.)
}
// a line of cherry trees along a riverbank or a park path
// (art review 12-11) The rows were fifteen round crowns each larger than a block of houses. Now a row is the asset
// library's cherries planted stem by stem, at the rebuilt places' scale (scale-law.js fineSightMetre: 1.4 times the
// houses'), both sides of the path about a crown apart [est: ROW]; from afar each is the old round crown brought down
// to the tree's own size. The library's trees are built the first time the camera comes within SIGHT_FINE.row + 6 and
// again when the season changes; the two forms change at SIGHT_FINE.row (a cut, not a dither).
// ?sightfine=off: the old rows.
const ROW = Object.freeze({ height: [6.5, 8.5], apart: 9.5, side: 5.5 }), fineRows = [];
function cherries(lon, lat, n, len, angle) {
  if (!ART.model && !SIGHT_FINE_ON) return oldCherries(lon, lat, n, len, angle);
  const g = detail(lon, lat), [px, pz] = P(lon, lat), u = fineSightMetre(), stems = [];
  TREE.broad.computeBoundingBox(); const { min, max } = TREE.broad.boundingBox, tall = max.y - min.y, wide = Math.max(max.x - min.x, max.z - min.z);
  // (the old row drew this many numbers from the details' random stream: drawn still, so what is built after it is unchanged)
  for (let i = 0, drawn = Math.round(n * Math.min(2, .6 / pilotScale(px, pz, 'row'))); i < drawn; i++) rnd();
  const hash01 = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
  const count = Math.max(2, Math.round(len / (ROW.apart * u)));
  for (let i = 0; i < count; i++) for (const e of [-1, 1]) {
    const along = (i / (count - 1) - .5) * len + (e > 0 ? ROW.apart * u * .5 : 0), side = e * ROW.side * u, x = Math.cos(angle) * along - Math.sin(angle) * side, z = Math.sin(angle) * along + Math.cos(angle) * side;
    const h = ROW.height[0] + (ROW.height[1] - ROW.height[0]) * hash01(i * 2 + e, lon);
    if (spotPropBlocked(px + x, pz + z, h * u * .6, '手摆樱树')) continue;
    if (ART.model) {
      requestTree(px+x,SURF+heightAtXZ(px+x,pz+z),pz+z,h*u,2,hash01(i+e,lat));
      continue;
    }
    stems.push({ x: x / u, z: z / u, h, kind: 'sakura' });
    const c = mesh(TREE.broad, rowFar(), x, heightAtXZ(px + x, pz + z), z); c.scale.set(h * 1.3 * u / wide, h * u / tall, h * 1.3 * u / wide); g.add(c);
  }
  if (ART.model) return;
  shade(g); fineRows.push({ g, px, pz, u, stems, near: null, season: null, pending: false });
}
// the far crowns wear the close trees' own colours for the season (as the rebuilt places' do: sight-fine.js), so the
// row does not change colour where the two forms change over
let rowFarMat = null;
const rowFar = () => rowFarMat ||= (() => { const m = new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true }); const c = fineCrownColours('sakura');
  seasonPalette(m, SEASON_KEYS.map(k => new THREE.Color().setRGB(...c[k]))); return m; })();
function updateFineRows(dist) {
  for (const r of fineRows) {
    const d = Math.hypot(camera.position.x - r.px, camera.position.y, camera.position.z - r.pz);
    if (d < SIGHT_FINE.row + 6 && !r.pending && (!r.near || r.season !== S.season)) { r.pending = true; const season = S.season;
      setTimeout(() => { try { const near = fineGrove(r.stems, r.u, { season, wind: WIND, seed: 7, heightAt: (x, z) => heightAtXZ(r.px + x, r.pz + z) });
        near.position.set(r.px, SURF, r.pz); near.name = 'fine-row';
        if (r.near) { r.near.traverse(o => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) m.dispose(); } }); scene.remove(r.near); }
        scene.add(near); r.near = near; r.season = season; invalidateShadows(); } catch (e) { console.error('fine row', e); } r.pending = false; }, 0); }
    const close = !!r.near && d < SIGHT_FINE.row;
    if (r.near && r.near.visible !== close) { r.near.visible = close; invalidateShadows(); }
    r.g.visible = !close;
  }
}
function oldCherries(lon, lat, n, len, angle) {
  const g = detail(lon, lat), trunk = fm(0x6b4a32), [px, pz] = P(lon, lat), k = pilotScale(px, pz, 'row'); // (smaller trees, more of them, inside the mountain pilot)
  n = Math.round(n * Math.min(2, .6 / k));
  TREE.broad.computeBoundingBox();
  const { min, max } = TREE.broad.boundingBox;
  const crown = Math.hypot(Math.max(-min.x, max.x), Math.max(-min.z, max.z)) * (1 + TREE_LOAD.wide);
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1) - .5) * len, side = (i % 2 ? .28 : -.28) * Math.sqrt(k), x = Math.cos(angle) * u - Math.sin(angle) * side, z = Math.sin(angle) * u + Math.cos(angle) * side, s = (.8 + rnd() * .35) * k;
    // This hand-placed row bypasses the settlement and forest plan; check its crown too.
    if (spotPropBlocked(px + x, pz + z, s * crown, '手摆樱树')) continue;
    const c = mesh(TREE.broad, natureTreeMaterial(sakuraMat), x, heightAtXZ(px+x,pz+z), z); c.scale.setScalar(s); g.add(c);
  }
  shade(g);
}

// ---------- tiles: points are sorted into the tile they fall in, and each tile gets its own small instanced meshes ----------
// tier: 'near' (from NEAR_DIST in), 'close' (from CLOSE_DIST in) — or 'always' (shown at every distance, not faded)
// The close tier uses small tiles and a short reach: it is dense, so only what is around the view's centre is drawn
const CLOSE_TILE = 1.2, closeReach = dist => .5 + dist * .45;
function tileOf(x, z, tier) {
  const S = tier === 'close' ? CLOSE_TILE : TILE, i = Math.floor(x / S), j = Math.floor(z / S), key = tier + i + ',' + j;
  if (!tiles.has(key)) tiles.set(key, { x: (i + .5) * S, z: (j + .5) * S, tier, meshes: [], k: 0, to: 0 });
  return tiles.get(key);
}
// items: [{x, z, ...}]; place(item, matrix, index, mesh) fills in each instance; geos and mats go together.
// shadows: false for things that neither cast nor take shadows (the soft contact shadows themselves)
// the woods (settle.js): drawn at every distance, but from afar only about a fifth of the trees stand, so the woods read
// as the ground's colour (ground.js paints their masses and autumn hillsides); coming closer the rest fill in, each tree
// at its own moment (the dithered fade, fade.js) — the picture grows into trees instead of being covered by them
const woods = [], always = []; let woodsK = -1, alwaysShadow = true;
// Harvest's colour shader discards these racks and sheaves outside autumn,
// but the sun override does not. Keep the supporting trees in all seasons.
const harvestTiles = [];
function harvestPresent() {
  const w = seasonUniforms.uSeasonWeights.value;
  return w[2] > 0 || (seasonUniforms.uSeasonActive.value > 0 && (w[6] > 0 || w[10] > 0 || w[14] > 0));
}
let harvestOn = harvestPresent();
function updateHarvestTiles() {
  const present = harvestPresent();
  if (present === harvestOn) return;
  harvestOn = present;
  for (const tile of harvestTiles) setSeasonWeight(tile, +present);
  if (harvestTiles.length) invalidateShadows();
}
let housePages;
function webGPUHousePages() {
  return housePages ??= installHousePages({ renderer, scene, camera, shadowCamera: sun.shadow.camera,
    batch: new URLSearchParams(globalThis.location?.search).get('housebatch') === 'on',
    matrixAttribute: array => houseInstanceMatrix(renderer, array), register: mesh => nameLayer(mesh, 'houses'),
    invalidate: invalidateShadows, snow: () => ROOF_SNOW.value });
}
const HOUSE_SHADOW_DIST = WITHIN.houseShadow;
const woodsAt = woodsDetail;
// tiers drawn over the whole map at once (no tile fades on its own) use big tiles: few draws, and still culled up close
const BIG_TILE = 10, BIG = new Set(['always', 'woods', 'lodfar', 'lodnear']);
const bigTileOf = (x, z, tier) => {
  const i = Math.floor(x / BIG_TILE), j = Math.floor(z / BIG_TILE), key = tier + ':big' + i + ',' + j;
  if (!tiles.has(key)) tiles.set(key, { x: (i + .5) * BIG_TILE, z: (j + .5) * BIG_TILE, tier, meshes: [], k: 0, to: 0 });
  return tiles.get(key);
};
// A model with two forms changes between them by its height on screen (show-law.js rule 1, PIXELS.detail), and never
// from farther out than MODEL_FORMS: a row of hasa-gi a few pixels tall was drawn in full, 6,300 triangles to a bay of
// rice, from zoom level 32 in — nine tenths of the frame's triangles at 15. size: the full form's height in map units.
// The batches still merge by the place's own tile (batch), whatever the heights of the things in it.
const formTileOf = (x, z, tier, size) => {
  const batch = bigTileOf(x, z, tier), key = batch.x + ',' + batch.z + tier + '@' + size.toFixed(4);
  if (!tiles.has(key)) tiles.set(key, { x: batch.x, z: batch.z, tier, size, batch, meshes: [], k: 0, to: 0 });
  return tiles.get(key);
};
// Every instance gets its own small delay, so a block of houses fills in one by one instead of all at once (fade.js).
// The delays are drawn tile by tile, in the order the small tiles hand out the items, so a thing keeps its moment
// however it is batched. delays: a Map to add to (several batches can share one draw order)
export function fadeDelays(items, tier, delay = () => rnd() * .6, delays = new Map()) {
  const S = tier === 'close' ? CLOSE_TILE : TILE, small = new Map();
  items.forEach(it => { const k = Math.floor(it.x / S) + ',' + Math.floor(it.z / S); if (!small.has(k)) small.set(k, []); small.get(k).push(it); });
  small.forEach(list => list.forEach(it => delays.set(it, delay())));
  return delays;
}
// Bounds are measured before placement: the house callers supply their maximum axis scale. Snow can move beyond
// its source vertices, and the house shader can enlarge the model about its foot, including its entry overshoot.
function houseBuildRadius(geo) {
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  let lift = 0, slide = 0;
  const snowLift = geo.attributes.aSnowLift, snowSlide = geo.attributes.aSnowSlide;
  if (snowLift) for (let i = 0; i < snowLift.count; i++) lift = Math.max(lift, Math.abs(snowLift.getX(i)));
  if (snowSlide) for (let i = 0; i < snowSlide.count; i++) slide = Math.max(slide, Math.hypot(snowSlide.getX(i), snowSlide.getY(i), snowSlide.getZ(i)));
  return (geo.boundingSphere.radius + geo.boundingSphere.center.length() + lift + slide) * HOUSE_TYPIFY_MAX * 1.08 * (1 + STAGE_CHANGE.stretch);
}
// items: [{x, z, ...}]; place(item, matrix, index, mesh) fills in each instance; delay: a function drawing each delay, or
// a Map from fadeDelays; attrs: extra per-instance attributes, { name: item => number }. Only house callers opt into
// deferred construction with { houseScale: item => maximumAxisScale }; other placement callbacks stay synchronous.
export function instanceByTile(items, geo, mat, place, tier = 'near', shadows = true, delay = () => rnd() * .6, shrink = true, attrs = {}, build = null) {
  const delays = delay instanceof Map ? delay : fadeDelays(items, tier, delay), byTile = new Map();
  const formSize = build?.formSize > 0 ? build.formSize : 0; // (only the two-form tiers pass one: settle.js draw)
  items.forEach(it => { const t = formSize ? formTileOf(it.x, it.z, tier, formSize) : BIG.has(tier) ? bigTileOf(it.x, it.z, tier) : tileOf(it.x, it.z, tier); if (!byTile.has(t)) byTile.set(t, []); byTile.get(t).push(it); });
  const hasa = formSize && WIDE.has(tier) && !geo.index && /^scene_hasa(gi_[abc]|rice|rack)$/.test(items[0]?.asset) &&
    renderer.backend?.device?.features?.has('indirect-first-instance');
  const house = typeof build?.houseScale === 'function', deferred = progressiveBuilds && house;
  const radius = deferred && byTile.size ? houseBuildRadius(geo) : 0, m = new THREE.Matrix4();
  const buildBatch = (list, t) => {
    // earliest first: a mesh that is only partly in (the woods from afar) draws just the instances that show (woodsCount)
    list.sort((a, b) => delays.get(a) - delays.get(b));
    const ranges = hasa && orderHasaCells(list, BIG_TILE / 16);
    let im, dl, boundMatrix, boundSphere, offset = 0;
    const attributes = []; for (const key in attrs) attributes.push([key, attrs[key]]);
    const step = () => {
      if (!im) {
        // Allocate only when the view first gives this batch a turn. Its incomplete matrices never enter the scene.
        const g2 = new THREE.BufferGeometry(); for (const k in geo.attributes) g2.setAttribute(k, geo.attributes[k]); g2.index = geo.index;
        dl = new Float32Array(list.length); g2.setAttribute('aDelay', new THREE.InstancedBufferAttribute(dl, 1));
        for (const [key] of attributes) g2.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1));
        im = new THREE.InstancedMesh(g2, mat, deferred ? 0 : list.length); im.position.set(t.x, SURF, t.z); im.userData.shrink = shrink; im.userData.delays = dl; if (build?.userData) Object.assign(im.userData, build.userData);
        if (deferred) {
          // The zero-count constructor avoids initializing every matrix before this batch has filled its first chunk.
          im.instanceMatrix = houseInstanceMatrix(renderer, new Float32Array(list.length * 16)); im.count = list.length;
          g2.computeBoundingSphere(); im.boundingSphere = new THREE.Sphere().makeEmpty(); boundMatrix = new THREE.Matrix4(); boundSphere = new THREE.Sphere();
        } else if (renderer.backend?.isWebGPUBackend) {
          im.instanceMatrix = houseInstanceMatrix(renderer, im.instanceMatrix.array);
        }
      }
      const end = deferred ? Math.min(list.length, offset + 256) : list.length;
      for (let i = offset; i < end; i++) dl[i] = delays.get(list[i]);
      for (const [key, value] of attributes) {
        const array = im.geometry.attributes[key].array;
        for (let i = offset; i < end; i++) array[i] = value(list[i], i);
      }
      for (let i = offset; i < end; i++) {
        place(list[i], m, i, im); m.elements[12] -= t.x; m.elements[13] -= SURF; m.elements[14] -= t.z; im.setMatrixAt(i, m);
        // Read the stored float matrix, just as computeBoundingSphere does, but keep its work inside this chunk.
        if (deferred) { im.getMatrixAt(i, boundMatrix); im.boundingSphere.union(boundSphere.copy(im.geometry.boundingSphere).applyMatrix4(boundMatrix)); }
      }
      offset = end; if (offset < list.length) return false;
      im.castShadow = im.receiveShadow = shadows; if (!deferred) im.computeBoundingSphere(); im.userData.tier = tier;
      const pages = house && renderer.isWebGPURenderer ? webGPUHousePages() : null;
      const beforePublish = build?.beforePublish;
      if(tier!=='always'&&tier!=='woods'&&(mat.name==='wood'||mat.name==='leaf')&&renderer.backend?.isWebGPUBackend&&
          houseNodeShareEnabled(globalThis.location?.search)&&!im.userData.hole&&!mat.transparent&&!mat.isNodeMaterial&&
          !mat.clippingPlanes?.length&&!im.instanceColor){
        const q=new URLSearchParams(globalThis.location?.search);
        const enabled=mat.name==='wood'?q.get('tileWoodNodes')!=='off':q.get('tileLeafNodes')!=='off';
        if(enabled){
          im.userData.tileObjectFade=mat.name;
          if(!im.instanceMatrix.isStorageInstancedBufferAttribute)im.instanceMatrix=houseInstanceMatrix(renderer,im.instanceMatrix.array);
          im.instanceMatrix.needsUpdate=true;
        }
      } else if (tier !== 'always' && !im.userData.tileObjectFade) {
        stageTileObjectFade(im, renderer, tier === 'woods' ? 'pine' : 'village');
      }
      if (!pages && !beforePublish) scene.add(im);
      if (pages && build.roofSnowCap) im.userData.roofSnowCap = true;
      if (tier === 'woods') { setFade(im, woodsK < 0 ? 1 : woodsK); if (woodsK >= 0) woodsCount(im, woodsK); woods.push(im); }
      else if (tier === 'always') {
        setFade(im, 1);
        if (shadows) im.castShadow = im.castShadow && alwaysShadow;
        if (pages && !beforePublish && !build.made && pages.add(geo, im, shadows)) return true;
        if (shadows) always.push(im);
      }
      else { setFade(im, t.k); t.meshes.push(im); }
      if (mat.userData.harvestOnly) {
        harvestTiles.push(im);
        setSeasonWeight(im, +harvestOn);
      }
      beforePublish?.(im);
      if (pages || beforePublish) scene.add(im);
      if (house) nameLayer(im, 'houses');
      build?.made?.(im);
      if (ranges) {
        // Diameter of a foliage clump in the model's metres. A shadow-only
        // index range never replaces the visible crown, even at county scale.
        const tree = list[0].asset.startsWith('scene_hasagi_');
        const shadowStep = tree && tier === 'lodnear' ? .5 : mat.name === 'leaf' ? 1.5 : 0;
        const mark = (shadowStep || tier === 'lodfar') && hasaMarkIndex(geo, mat, shadowStep);
        prepareHasaTile(im, ranges, mark, shadowStep);
      } else if (renderer.backend?.isWebGPUBackend) {
        if (im.userData.midSide === 1 || tier === 'lodnear') registerHousePCFTile(im, t.batch ?? t);
        if (WIDE.has(tier)) registerHouseColourTile(im, t.batch ?? t, mat);
      }
      // Tile placement is baked; fades change attributes, counts and uniforms, not the mesh pose.
      freezeStaticMatrices(im);
      if (pages) { registerStaticHouse(scene, im, geo); stageHouseNodes(scene,im); }
      if (house && renderer.isWebGPURenderer && NATIVE_MAP_REQUESTED) registerNativeHouse(scene, im, geo);
      return true;
    };
    if (deferred) {
      const box = new THREE.Box3(), origin = new THREE.Vector3(); let objectRadius = 0;
      for (const it of list) {
        box.expandByPoint(origin.set(it.x, SURF + (it.y ?? 0), it.z));
        objectRadius = Math.max(objectRadius, radius * build.houseScale(it));
      }
      const bounds = box.getBoundingSphere(new THREE.Sphere()); bounds.radius += objectRadius;
      enqueueSceneBuild(bounds, step, { minPixels: 1, objectRadius });
    } else step();
  };
  // A 10-unit tile can put millions of twig and leaf triangles in both
  // frusta for just one visible row. Split only expensive full-detail draws.
  // Keep the original tile's origin, fade and indirect batch in both passes.
  const foliage = renderer.backend?.isWebGPUBackend && formSize && tier === 'lodnear' &&
    (mat.name === 'wood' || mat.name === 'leaf');
  if (hasa || !foliage) return byTile.forEach(buildBatch);
  const vertices = geo.index?.count ?? geo.attributes.position.count, side = BIG_TILE / 4;
  byTile.forEach((list, tile) => {
    if (list.length * vertices < 240000) return buildBatch(list, tile);
    const cells = new Map();
    for (const item of list) {
      const key = Math.floor(item.x / side) + ',' + Math.floor(item.z / side);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(item);
    }
    for (const cell of cells.values()) buildBatch(cell, tile);
  });
}
// an instance shows once fade × 1.6 passes its delay (fade.js): the woods' meshes draw only that many, the rest are skipped
function woodsCount(im, fade) {
  const dl = im.userData.delays, lim = fade * 1.6; let n = 0;
  while (n < dl.length && dl[n] < lim) n++;
  im.count = n;
}

// where the landmark groups stand that are showing (mountains step aside for them, world.js)
export const landmarkPositions = () => details.filter(d => d.k > .5).map(d => d.g.position);
export function updateDetails(dt, t, dist) {
  updateFineRows(dist);
  updateNatureSights();
  updateHarvestTiles();
  const cx = controls.target.x, cz = controls.target.z, R = reach(dist);
  const wk = woodsAt(dist); if (Math.abs(wk - woodsK) > .01) { woodsK = wk; woods.forEach(m => { setFade(m, wk); woodsCount(m, wk); }); }
  // houses' shadows are a pixel or two from afar: they stop casting there (the shadow pass is as big as the picture)
  const hs = dist < HOUSE_SHADOW_DIST; if (hs !== alwaysShadow) { alwaysShadow = hs; always.forEach(m => { m.castShadow = hs; }); housePages?.setShadow(hs); }
  // landmarks fade in where they stand when close, and out when far (with some slack, so zooming back and forth doesn't flicker)
  details.forEach(d => {
    const dd = Math.hypot(d.g.position.x - cx, d.g.position.z - cz);
    if (dist < d.far && dd < R + 3) d.to = 1; else if (dist > d.far * 1.12 || dd > R * 1.3 + 5) d.to = 0;
    const to = d.to || 0; if (d.k === to) return;
    d.k = toward(d.k, to, dt, FADE); d.fade(d.g, d.k);
  });
  // houses and trees: each tile on its own, if its middle is within reach of the point you look at and the camera is
  // close enough for its tier
  const focal = innerHeight / (2 * Math.tan(camera.fov * Math.PI / 360));
  tiles.forEach(tl => {
    const near = tl.tier !== 'close', d = Math.hypot(tl.x - cx, tl.z - cz), r = WIDE.has(tl.tier) || OWN_WIDE.has(tl.tier) ? Infinity : near ? R + TILE * .35 : closeReach(dist) + CLOSE_TILE * .5;
    let [hi, lo] = TIERS[tl.tier];
    // (a thing of this height is PIXELS.detail px tall at the view's centre from size · focal / px away)
    if (tl.size) { if (tl.tier === 'lodnear') hi = Math.min(hi, tl.size * focal / PIXELS.detail[0]); else lo = Math.min(lo, tl.size * focal / PIXELS.detail[1]); }
    if (dist < hi && dist > lo && d < r) tl.to = 1; else if (dist > hi * 1.12 || dist < lo * .9 || d > r * 1.3 + 1) tl.to = 0;
    if (tl.k === tl.to) return;
    tl.k = toward(tl.k, tl.to, dt, FADE);
    tl.meshes.forEach(m => setFade(m, tl.k));
  });
}
