import { railNodes, trainNodes, ferryNodes, cherryNodes } from './world-detail-nodes.js';
// The diorama itself: land, sea, mountains, trees, rivers, rail and ferry routes.
import { ART } from './art.js';
import { TABLE } from './tabletop.js';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { renderer } from './map-renderer.js';
import { indexForestRoad } from './forest-road.js';
import { rngFor } from './random.js';
const rnd = rngFor('world');
import { SHINKANSEN_STOPS } from './shinkansen-stops.js';
import { scene, camera, controls, P, C0, lonOf, latOf, K, KX, TOP, SURF, SEA, KM_PER_UNIT, lift, tmat, markMovingCaster } from './scene.js';
import { D, SPOTS } from './data.js';
import { S, OPT } from './state.js';
import { TREE } from './trees.js';
import { fadeMat, setFade } from './fade.js';
import { railScale, trainScale, shinkansenScale, ferryGrow, houseScale, seaRouteScale, smooth } from './scale-law.js';
import { FAR_GEAR } from './far-detail.js';
import { pixelsOf, ridersShown, markKind, REACH, WITHIN, shown } from './show-law.js';
import { BLOOM } from './season-blend.js';
import { FOLLOW, easeStep } from './motion-law.js';
import { CITY_VIEW } from './city-view.js';
import { buildRelief, heightAtXZ } from './relief.js';
import { arrivalContains } from './terrain-sites.js';
import { scenicContains } from './scenic-terrain.js';
import { isPlaceSite } from './place-layout.js';
import { FORMS } from './place-form.js';
import { spotPropBlocked } from './spot-clearance.js';
import { buildTransport, onTransport } from './transport.js';
import { planShore, buildShore, SHORE_GLSL, shoreUniforms, riverUniforms, SHORE_T, FOOT, APRON, shoreSeason, shoreAt } from './shore.js';
import { WATER_T, seaWater, inlandWater, updateWaterQuality } from './water.js';
import { WIND } from './season-blend.js';
import { seaSeason, SEA_ZOOM } from './water-sea.js';
import { updateWaterLight } from './water-light.js';
import { waterNear, WATER100_GLSL } from './water-map.js';
import { traceRiver, landWaterAt } from './river-map.js';
import { rasterLand } from './startup-rasters.js';
import { G100 } from './lu100.js';
import { refineCityCoast } from './city-coast.js';
import { CITY_ENABLED, CITY_RAIL_SCALE, cityRailWeight } from './city-layout.js';
export const riverLines=[];
// on or near the rivers and lakes the ground draws: the city's own water in Niigata city (city-water.js), the 100 m
// network everywhere else (water-map.js; user 11-06)
export const nearRiver=(x,z,padding=.2)=>G100.city?.clearance(x,z,padding) ?? waterNear(x,z,padding);

// MAIN, SADO, AWA: Niigata's own outline, the detail range (houses, fields, woods, labels only inside it). AIZU: the
// Aizu basin next to it (user 11-13, tools/build_beyond_aizu.py), drawn in the same detail; the trip starts there.
// LAND: the real land around it, ending at the real coast (data/land.json, tools/build_land.py): beyond the prefecture's
// border the map goes on as quiet land, not sea (user 11-05: the map will grow to all of Japan).
export let MAIN, SADO, AWA, AIZU = [], LAND, sadoLand = null;
export const DETAIL_RINGS = () => [MAIN, SADO, AWA, AIZU].filter(r => r.length);
export function inside(ring, lon, lat) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (((yi > lat) != (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) c = !c;
  }
  return c;
}
// inside any of the rings, for many points: a grid over the rings. A cell no edge comes near (a cell to spare) lies
// wholly in or out, which its middle tells, counted row by row the way inside() counts; near an edge inside() answers.
// The same answer as inside() everywhere, without walking thousands of points each time.
function insideGrid(rings, st = .005) {
  let w = 1e9, e = -1e9, s = 1e9, n = -1e9;
  rings.forEach(r => r.forEach(([x, y]) => { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }));
  w -= st; s -= st; e += st; n += st;
  const W = Math.ceil((e - w) / st), H = Math.ceil((n - s) / st), near = new Uint8Array(W * H), val = new Uint8Array(W * H);
  const cell = (v, o, N) => Math.min(N - 1, Math.max(0, Math.floor((v - o) / st)));
  rings.forEach(r => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    const a0 = cell(Math.min(xi, xj), w, W) - 1, a1 = cell(Math.max(xi, xj), w, W) + 1, b0 = cell(Math.min(yi, yj), s, H) - 1, b1 = cell(Math.max(yi, yj), s, H) + 1;
    for (let b = Math.max(0, b0); b <= Math.min(H - 1, b1); b++) for (let a = Math.max(0, a0); a <= Math.min(W - 1, a1); a++) near[b * W + a] = 1;
  } });
  for (let b = 0; b < H; b++) {
    const lat = s + (b + .5) * st, xs = rings.map(r => {
      const c = [];
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > lat) != (yj > lat)) c.push((xj - xi) * (lat - yi) / (yj - yi) + xi); }
      return c.sort((a, b) => a - b);
    }), next = new Uint32Array(xs.length);
    for (let a = 0; a < W; a++) {
      if (near[b * W + a]) continue;
      const lon = w + (a + .5) * st;
      // Count crossings strictly to the right, as inside() does. Skipped rings/cells catch up on their next visit.
      for (let r = 0; r < xs.length; r++) {
        const c = xs[r]; let i = next[r];
        while (i < c.length && c[i] <= lon) i++; // include equality and every repeated crossing
        next[r] = i;
        if ((c.length - i) % 2 === 1) { val[b * W + a] = 1; break; } // union of rings, not their combined parity
      }
    }
  }
  return (lon, lat) => {
    const a = Math.floor((lon - w) / st), b = Math.floor((lat - s) / st);
    if (a < 0 || b < 0 || a >= W || b >= H) return false; // beyond every ring's box
    const k = b * W + a;
    return near[k] ? rings.some(r => inside(r, lon, lat)) : val[k] === 1;
  };
}
// in the detail range (Niigata)
let prefGrid = null;
export const inPref = (lon, lat) => prefGrid ? prefGrid(lon, lat) : DETAIL_RINGS().some(r => inside(r, lon, lat));
// on land at all (anywhere in the region): a raster answers away from the coast, the rings themselves near it
const LM = { m: null };
function landMask(precomputed) {
  const { data: m, W, H, w, n, st } = precomputed || rasterLand(LAND, D.land.box);
  const boxes = LAND.map(r => { let a = 1e9, b = -1e9, c2 = 1e9, d = -1e9; r.forEach(([x, y]) => { a = Math.min(a, x); b = Math.max(b, x); c2 = Math.min(c2, y); d = Math.max(d, y); }); return [a, b, c2, d]; });
  Object.assign(LM, { m, W, H, w, n, st, boxes });
}
export function onLand(lon, lat) {
  const { m, W, H, w, n, st } = LM, i = Math.floor((lon - w) / st), j = Math.floor((n - lat) / st);
  if (i < 1 || j < 1 || i >= W - 1 || j >= H - 1) return false;
  const k = j * W + i, v = m[k];
  if (v === m[k - 1] && v === m[k + 1] && v === m[k - W] && v === m[k + W]) return v === 1;
  return LAND.some((r, q) => { const b = LM.boxes[q]; return lon > b[0] && lon < b[1] && lat > b[2] && lat < b[3] && inside(r, lon, lat); });
}
export const onSado = ([lon, lat]) => inside(SADO, lon, lat);

export const seaMat = tmat(0x47a6d6, { roughness: .6 });
export const topMat = tmat(0x9cc46c, { roughness: .95 }, renderer.isWebGPURenderer ? MeshStandardNodeMaterial : THREE.MeshStandardMaterial);
export const sideMat = new THREE.MeshStandardMaterial({ color: 0xc4b495, roughness: .9 });
// the cliff darkens toward its foot, where it meets the sea (a soft seam instead of a hard line)
sideMat.onBeforeCompile = sh => {
  sh.vertexShader = 'varying float vCliffY;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n vCliffY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;');
  sh.fragmentShader = 'varying float vCliffY;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= mix( .62, 1., smoothstep( ${(SEA - .2).toFixed(2)}, ${(SEA + 1.3).toFixed(2)}, vCliffY ) );`);
  // along the coast (shore.js): the land's sloping edge is sand on sandy shores, rock on rocky ones; water where a river crosses it
  Object.assign(sh.uniforms, shoreUniforms(), riverUniforms());
  sh.vertexShader = 'varying vec3 vSideW;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n vSideW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
  sh.fragmentShader = 'varying vec3 vSideW;\n' + SHORE_GLSL + '\n' + WATER100_GLSL + '\nfloat cut1( float v ) { float aa = max( fwidth( v ), .01 ); return smoothstep( -aa, aa, v ); }\n' + sh.fragmentShader
    .replace('void main() {', 'void main() {\n float shorePixelSize = length( fwidth( vSideW.xz ) );')
    .replace('#include <color_fragment>', `#include <color_fragment>
  { vec3 s = shoreAt( vSideW.xz ); vec3 side = mix( rockAt( vSideW.xz, vSideW.y, shorePixelSize ), sandAt( vSideW.xz, s.x - apronAt( vSideW.xz ), shorePixelSize ), smoothstep( .45, .8, s.y ) ); side = mix( side, vec3( .3, .62, .78 ), max( mouthAt( vSideW.xz, 0. ).z, cut1( -water100( vSideW.xz ).x ) ) ); diffuseColor.rgb = mix( diffuseColor.rgb, side, s.z ); }`); // a river's mouth: water down the edge
};
export const riverMat = tmat(0x4aa8dc, { roughness: .3, side: THREE.DoubleSide });
// Map rivers are shaded on the land itself, not a second floating ribbon.
inlandWater(riverMat); // raised pond models
// Raised place models have no river ribbon coordinates, but still need the correct water type.
// Keep the legacy riverMat for lakes/ponds; shared colours still follow the season without changing other scenery.
export const modelRiverMat = riverMat.clone(), coveMat = riverMat.clone(), poolMat = riverMat.clone();
modelRiverMat.color = poolMat.color = riverMat.color; coveMat.color = seaMat.color;
inlandWater(modelRiverMat, 'river'); inlandWater(coveMat, 'sea'); inlandWater(poolMat, 'pool');
export const mtnMat = [tmat(0x6fb36a, { flatShading: true }), tmat(0x5aa25f, { flatShading: true }), tmat(0x7fbf73, { flatShading: true })];
export const treeMats = [tmat(0xe2702b, { flatShading: true }), tmat(0xe8a93a, { flatShading: true })];
// cherry trees: pink only in spring, and only where they really are (Takada, Kajikawa, Murakatsu)
export const sakuraMat = tmat(0xf7b6ca, { flatShading: true });
{ // the cherries' crowns swell as the blossom opens (season-blend.js BLOOM)
  const before = sakuraMat.onBeforeCompile, key = sakuraMat.customProgramCacheKey.call(sakuraMat);
  sakuraMat.onBeforeCompile = (sh, r) => {
    before?.call(sakuraMat, sh, r); cherryNodes(sh); sh.uniforms.uBloom = BLOOM;
    sh.vertexShader = 'uniform float uBloom;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed *= uBloom;');
  };
  sakuraMat.customProgramCacheKey = () => 'cherry-bloom:' + key;
}
export const padMats = [0xf0c64a, 0xe8b93c, 0xf5d063, 0xe2ae35].map(c => tmat(c, { roughness: 1 }));
export const snowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: .6 });

export const movers = [], mtns = [];

// What the ground is, from a simplified 1 km land-use grid (data/landuse.json, MLIT land-use mesh):
// H dense town · h town · v village among fields · r rice paddies · a other farmland · f forest · w water · o other · . sea
export function landAt(lon, lat) {
  const G = D.landuse, row = G.rows[Math.floor((G.north - lat) / G.cellLat)];
  return row ? row[Math.floor((lon - G.west) / G.cellLon)] || '.' : '.';
}
// calls fn(kind, lon, lat) with the centre of every land cell
export function eachCell(fn) {
  const G = D.landuse;
  G.rows.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c] !== '.') fn(row[c], G.west + (c + .5) * G.cellLon, G.north - (r + .5) * G.cellLat); });
}
// landmark sites stay clear of trees: [lon, lat, radius°]
// which kind of tree grows here: black pine near the sea, otherwise cedar or broadleaf (pick is a 0..1 random number)
export function treeKind(lon, lat, pick) {
  const d = .03, coast = [[d, 0], [-d, 0], [0, d], [0, -d]].some(([a, b]) => !onLand(lon + a, lat + b));
  // cedars stand in planted stands a km or two across, not one by one among the broadleaf trees: mixed tree by tree,
  // the dark cedars and the bright autumn crowns made a salt-and-pepper speckle (art-v2, 11-05)
  const stand = Math.sin(lon * 95 + Math.sin(lat * 70) * 1.4) * Math.cos(lat * 85 - lon * 35);
  return coast ? 'pine' : pick < (stand > .3 ? .85 : .1) ? 'cedar' : 'broad';
}
// (Mt. Yahiko used to be kept bare here, from the days it was a hand-made cone; it is wooded to the top in life)
export const NO_TREES = [[138.209, 36.879, .05]];
// each place on the map stands on its own little model (spotmodels.js); this is how much ground it takes
export const TIER_SCALE = { S: 1.25, A: 1, B: .85 };
export const spotRadius = s => 1.9 * TIER_SCALE[s.tier] * (s.scale || 1); // scale: a place drawn bigger than its tier (data/spots.json)
// is map point (x, z) on a place's model, with pad units to spare?
// the ground a place keeps clear of fields, houses and woods: its model's footprint, or less where the place says so
// (clear, data/spots.json: the model is drawn big only from afar, and covers what stands around it then)
// (footR: the model's own reach at a middle zoom, set when it is built, spotmodels.js; the model may stand on its close-up's
// anchor rather than its spot, so it is measured where the model is — models-v2, found by niigataMap.lint())
// (a district is the town and a landform is the land, place-form.js: they keep only their model's own footprint clear,
// half its radius, so the houses, fields and woods around them run up to them)
// (an ordinary sight is never drawn larger than life, scale-law.js sightGrow: it keeps only what its model stands on.
// Kept at the size of a place that grows, each of them emptied the fields for two kilometres around)
const growsFromAfar = s => s.signature || s.cityModel || s.site || s.area;
export const spotClear = s => s.terrainSite ? 0 : !growsFromAfar(s) && s.clear === undefined ? (s.footR ? s.footR / .62 : spotRadius(s) * .2)
  : Math.max(s.clear ?? spotRadius(s) * (FORMS[s.form]?.ownGround === false ? .5 : 1), s.footR ?? 0);
function reachesSpot(s, x, z, radius) {
  let sx, sz;
  if (s.model) { sx = s.model.position.x; sz = s.model.position.z; }
  else [sx, sz] = P(...s.lonlat);
  const dx = x - sx, dz = z - sz, reach = radius + 1e-9;
  // Reject only the padded box; the exact circular test still decides near its boundary.
  if (Math.abs(dx) > reach || Math.abs(dz) > reach) return false;
  return Math.hypot(dx, dz) < radius;
}
// is anything of radius `pad` at (x, z) reaching into a place's model? (always counts its own size, unlike nearSpot's pad)
const onSite = (s,x,z,pad) => scenicContains(s.id,x,z,pad) || arrivalContains(s,x,z,pad,P);
export const nearFixedSite = (x, z, pad = 0) => SPOTS.some(s => s.terrainSite ? onSite(s,x,z,pad)
  : isPlaceSite(s) && reachesSpot(s,x,z,spotClear(s)+pad));
export const nearModel = (x, z, pad = 0) => spotPropBlocked(x,z,pad,'岸松／林团') || SPOTS.some(s => s.terrainSite ? onSite(s,x,z,pad) : reachesSpot(s, x, z, spotClear(s) + pad));
// (skip: places left out of the test, for a caller that weighs them by their real footprint instead: settle.js harbours)
export const nearSpot = (x, z, pad = 0, skip) => SPOTS.some(s => !skip?.(s) && (s.terrainSite ? onSite(s,x,z,pad) : reachesSpot(s, x, z, spotClear(s) + (s.clear === undefined ? pad : 0))));

// Startup builds the world in two parts (main.js): the sea, land and relief are enough for the opening picture;
// the routes, roads and rivers follow while that picture is already on screen.
const seaBoard = () => { const [x0, z0] = P(TABLE.board[0], TABLE.board[3]), [x1, z1] = P(TABLE.board[1], TABLE.board[2]); return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 }; };
export function buildWorldBase(rasters = null) {
  ({ main: MAIN, sado: SADO, awa: AWA, aizu: AIZU = [] } = D.outline); LAND = D.land.rings; landMask(rasters?.land); prefGrid = insideGrid(DETAIL_RINGS());
  const shoreBuilt = planShore(LAND); // the built-up field is only needed while planning shore paths below
  const oceanMat = renderer.isWebGPURenderer ? new MeshBasicNodeMaterial() : new THREE.MeshBasicMaterial(); // its own shading, no lighting (water.js seaWater); seaMat keeps the season's colour for the coves
  seaWater(oceanMat, LAND); // the sea's colours, surf and caps, from the real coastline (water.js)

  // ---------- sea ----------
  // the waves live in the fragment shader (water.js): the sea is one flat quad
  // (the map began as this 300-unit square around Niigata. The tabletop, tabletop.js, is the whole board of Japan: there
  // the one sea reaches the board's rim, so no second sheet of another colour has to meet it along the square's edge)
  const board = typeof ART !== 'undefined' && ART.mini ? seaBoard() : null; // (the light scene too: the rest of Japan lies round the region there as well)
  const seaGeo = new THREE.PlaneGeometry(board ? board.w : 300, board ? board.d : 300);
  seaGeo.rotateX(-Math.PI / 2);
  const sea = new THREE.Mesh(seaGeo, oceanMat); sea.position.y = SEA; sea.receiveShadow = false; sea.name = 'ocean';
  if (board) sea.position.set(board.cx, SEA, board.cz);
  sea.renderOrder = 1; scene.add(sea); // after the land, so the sea under it is never shaded

  // ---------- land: the real coastline extruded into a slab just above the sea ----------
  // (the region's edges are cut straight; the camera never shows them, and the haze closes over them, scene.js)
  const shapeOf = ring => { const s = new THREE.Shape(); ring.forEach((p, i) => { const [x, z] = P(p[0], p[1]); i ? s.lineTo(x, -z) : s.moveTo(x, -z); }); return s; };
  LAND.forEach(ring => {
    const g = new THREE.ExtrudeGeometry(shapeOf(ring), { depth: TOP + .6, bevelEnabled: true, bevelThickness: SURF - TOP, bevelSize: .35, bevelSegments: 2, steps: 1 });
    g.rotateX(-Math.PI / 2); g.translate(0, -.6, 0);
    if (CITY_ENABLED && ring.some(([lon, lat]) => lon > 138.98 && lon < 139.17 && lat > 37.87 && lat < 37.99)) {
      const smaller = new THREE.ExtrudeGeometry(shapeOf(ring), { depth: TOP + .6, bevelEnabled: true, bevelThickness: SURF - TOP, bevelSize: .025, bevelSegments: 2, steps: 1 });
      smaller.rotateX(-Math.PI / 2); smaller.translate(0, -.6, 0);
      refineCityCoast(g, smaller, lonOf, latOf, shoreAt);
    }
    const m = new THREE.Mesh(g, [topMat, sideMat]); m.castShadow = m.receiveShadow = true;
    // Let the relief write depth first. The slab still fills plains and coast gaps before the sea (1).
    m.renderOrder = .5; scene.add(m);
    if (inside(ring, 138.4, 38.0)) sadoLand = m;
  });

  // ---------- mountains: ridgelines along Niigata's real ranges, plus two named peaks drawn as single cones ----------
  // [spine as [lon, lat] points, top height, half-width, snow line]
  // the mountains are the ground itself everywhere now: Sado's drawn summits and the mainland's real elevations (relief.js);
  // the old ridgelines and single cones (ridge, peak, RIDGES below) are no longer built
  buildRelief();
  buildShore(shoreBuilt);
}
// rice paddies, towns and forest floors are painted onto the land itself (ground.js)
export function buildWorldRoutes() {
  buildRoutes();
  // expressways and railways (transport.js): houses and fields keep off them as off the Shinkansen
  buildTransport((x, z) => nearRail(x, z));

  // ---------- rivers: water-guided routes for the unified ground water mask ----------
  // Shinano: Nagano border → Tokamachi → Ojiya → Nagaoka → Sanjo → Niigata city
  river([[138.575, 37.015], [138.64, 37.012], [138.7, 37.05], [138.745, 37.1], [138.77, 37.16], [138.83, 37.24], [138.805, 37.3], [138.82, 37.38], [138.835, 37.45], [138.87, 37.52],
    [138.93, 37.6], [138.98, 37.68], [139.0, 37.76], [139.03, 37.84], [139.05, 37.9], [139.065, 37.944]], .35, .95);
  // Agano: Fukushima border → Gosen → past Hyoko → sea east of Niigata city
  river([[139.555, 37.66], [139.46, 37.69], [139.36, 37.7], [139.27, 37.735], [139.2, 37.79], [139.16, 37.86], [139.135, 37.92], [139.125, 37.963]], .35, .8);

  // (the scale is no longer a striped rod afloat in the sea: it is a line in the label layer, ruler.js)

  SPOTS.forEach(s => s.sado = onSado(s.lonlat));
}

// every mountain piece has its own materials so it can turn see-through on its own; colours still follow the season
const MTN_HEX = [0x6fb36a, 0x5aa25f, 0x7fbf73];
function mtnMats(k) { const m = tmat(MTN_HEX[k], { flatShading: true, transparent: true }); m.userData.k = k; const sn = snowMat.clone(); sn.transparent = true; return [m, sn]; }
// Roughly where the ranges run (simplified, sized for a diorama, not surveyed):
const RIDGES = [
  // along the borders: Naeba → Tanigawa → Hiragatake (Gunma), then north past Okutadami toward Fukushima
  [[[138.55, 36.86], [138.69, 36.84], [138.82, 36.81], [138.93, 36.84], [139.05, 36.88], [139.17, 36.93], [139.27, 37.03], [139.34, 37.16]], 5.4, 2.4, 3.6],
  [[[138.95, 37.09], [139.02, 37.12], [139.09, 37.13], [139.17, 37.21], [139.24, 37.33], [139.35, 37.46], [139.46, 37.59]], 5.2, 2.4, 3.5], // Echigo Sanzan → Asakusa
  [[[139.50, 37.72], [139.60, 37.80], [139.70, 37.86], [139.76, 37.95]], 4.8, 2.4, 3.4],                                                   // Iide
  [[[139.62, 38.04], [139.70, 38.15], [139.76, 38.27], [139.72, 38.38], [139.64, 38.46]], 4.4, 2.2, 3.3],                                 // Asahi
  [[[137.68, 36.82], [137.80, 36.78], [137.92, 36.80], [138.00, 36.84]], 6.0, 2.4, 4.0],                                                   // the far end of the Northern Alps
  [[[137.98, 36.96], [138.03, 36.93], [138.07, 36.89]], 3.6, 1.5, 3.0],                                                                    // Yakeyama and Hiuchi, beside Myoko
  [[[138.35, 37.00], [138.44, 37.08], [138.52, 37.18], [138.58, 37.30], [138.64, 37.40]], 2.4, 1.9, 9],                                    // Higashikubiki hills
  [[[138.86, 37.18], [138.90, 37.28], [138.93, 37.38]], 2.2, 1.6, 9],                                                                      // Uonuma hills
  [[[139.24, 37.76], [139.29, 37.84], [139.33, 37.93]], 2.4, 1.5, 9],                                                                      // Gozu, east of the plain
  [[[138.82, 37.75], [138.85, 37.79], [138.89, 37.83]], 1.6, 1.0, 9]                                                                       // Kakuda hills, north of Yahiko
  // Sado's Osado and Kosado ranges are the ground's relief now (relief.js, data/relief.json)
];
// map squares (1 unit) covered by a ridge: the flat-ground trees and houses leave them alone
export const underRidge = new Set();
export const isUnderRidge = (x, z) => underRidge.has(Math.floor(x) + ',' + Math.floor(z));
// A ridge: a strip of land following the spine, highest along the middle, with a few summits along its length and ragged,
// faceted sides. It fades out at the coast and the prefecture border, and dips around any place model in its way.
// Cut into short pieces so each piece can turn see-through or lower on its own (updateMountains).
function ridge(spine, H, W, snowLine) {
  const curve = new THREE.CatmullRomCurve3(spine.map(([lo, la]) => { const [x, z] = P(lo, la); return new THREE.Vector3(x, 0, z); }), false, 'catmullrom', .5);
  const len = curve.getLength(), N = Math.max(8, Math.round(len / .8)), M = 10;
  const summits = Array.from({ length: 2 + Math.round(len / 9) }, () => [rnd(), .5 + rnd() * .5, .06 + rnd() * .08]);
  const grid = []; // grid[i][j] = [x, y, z]
  for (let i = 0; i <= N; i++) {
    const u = i / N, p = curve.getPointAt(u), t = curve.getTangentAt(u), nx = -t.z, nz = t.x;
    let hu = .45; summits.forEach(([c, a, sd]) => { hu += a * Math.exp(-((u - c) ** 2) / (2 * sd * sd)); });
    hu = Math.min(1, hu) * THREE.MathUtils.smoothstep(u, 0, .12) * THREE.MathUtils.smoothstep(1 - u, 0, .12);
    const wu = W * (.8 + .4 * Math.sin(u * 9 + spine.length) * .5 + rnd() * .2), row = [];
    for (let j = 0; j <= M; j++) {
      const v = j / M * 2 - 1, x = p.x + nx * v * wu + (rnd() - .5) * .35, z = p.z + nz * v * wu + (rnd() - .5) * .35;
      const lon = lonOf(x), lat = latOf(z);
      const land = [[0, 0], [.5, 0], [-.5, 0], [0, .5], [0, -.5]].filter(([a, b]) => onLand(lon + a / KX, lat - b / K)).length / 5;
      const clear = SPOTS.reduce((k, s) => { if(s.terrainSite)return k;const [sx, sz] = P(...s.lonlat); return Math.min(k, THREE.MathUtils.smoothstep(Math.hypot(x - sx, z - sz), spotRadius(s), spotRadius(s) + 2.2)); }, 1);
      const y = j === 0 || j === M ? 0 : H * hu * Math.pow(1 - Math.abs(v), 1.5) * (.8 + rnd() * .35) * THREE.MathUtils.smoothstep(land, .2, .8) * clear;
      row.push([x, y, z, land > 0]);
    }
    grid.push(row);
  }
  const PIECE = 8;
  for (let i0 = 0; i0 < N; i0 += PIECE) {
    const i1 = Math.min(N, i0 + PIECE), tris = [];
    for (let i = i0; i < i1; i++) for (let j = 0; j < M; j++) {
      const a = grid[i][j], b = grid[i + 1][j], c = grid[i][j + 1], d = grid[i + 1][j + 1];
      if (!(a[3] && b[3] && c[3] && d[3])) continue; // only over land
      tris.push([a, c, b], [b, c, d]); // wound so the faces point up
    }
    if (!tris.length) continue;
    let cx = 0, cz = 0, top = 0; tris.forEach(t => t.forEach(q => { cx += q[0]; cz += q[2]; top = Math.max(top, q[1]); })); cx /= tris.length * 3; cz /= tris.length * 3;
    if (top < .25) continue;
    // faces above the snow line get the snow material: low-poly snow patches on the high tops
    const pos = [], snowPos = [];
    tris.forEach(t => { const out = (t[0][1] + t[1][1] + t[2][1]) / 3 > snowLine ? snowPos : pos; t.forEach(q => out.push(q[0] - cx, q[1], q[2] - cz)); });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([...pos, ...snowPos], 3));
    geo.addGroup(0, pos.length / 3, 0); geo.addGroup(pos.length / 3, snowPos.length / 3, 1); geo.computeVertexNormals();
    const k = Math.floor(rnd() * 3), [mat, sn] = mtnMats(k), m = new THREE.Mesh(geo, [mat, sn]); m.castShadow = m.receiveShadow = true;
    const g = new THREE.Group(); g.add(m); g.position.set(cx, SURF - .1, cz); scene.add(g);
    // forest on the lower slopes: little cones standing on the faces, in a darker shade of the slope's own colour
    const trees = [];
    tris.forEach(t => {
      const avg = (t[0][1] + t[1][1] + t[2][1]) / 3;
      if (avg > .25) { const x = (t[0][0] + t[1][0] + t[2][0]) / 3, z = (t[0][2] + t[1][2] + t[2][2]) / 3; underRidge.add(Math.floor(x) + ',' + Math.floor(z)); }
      if (avg < .2 || avg > Math.min(snowLine * .85, H * .8)) return;
      for (let n = 0; n < 2; n++) {
        if (rnd() < .35) continue;
        let a = rnd(), b = rnd(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
        const q = [0, 1, 2].map(i => t[0][i] + (t[1][i] - t[0][i]) * a + (t[2][i] - t[0][i]) * b);
        trees.push(q);
      }
    });
    // broadleaf in a darker shade of the slope (so they turn with the season), evergreen cedars higher up
    const treeMat = mtnMats((k + 1) % 3)[0]; treeMat.userData.dark = true; treeMat.vertexColors = true;
    const everMat = tmat(0x3f7a4a, { flatShading: true, transparent: true, vertexColors: true }); everMat.userData.ever = true;
    // the same size as every other tree on the map, coming down toward true size up close (fade.js SHRINK)
    [treeMat, everMat].forEach(m => { m.defines = { ...m.defines, FADE_SHRINK: '' }; fadeMat(m); });
    const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3();
    [['broad', treeMat, q => q[1] < H * .42], ['cedar', everMat, q => q[1] >= H * .42]].forEach(([kind, mat, here]) => {
      const list = trees.filter(here); if (!list.length) return;
      const im = new THREE.InstancedMesh(TREE[kind], mat, list.length);
      list.forEach(([x, y, z], i) => { const s = .65 + rnd() * .35; M4.compose(V.set(x - cx, y - .05, z - cz), Q.setFromAxisAngle(UPV, rnd() * 6), V2.set(s, s * (.9 + rnd() * .3), s)); im.setMatrixAt(i, M4); });
      im.castShadow = true; im.computeBoundingSphere(); g.add(markKind(im, 'tree'));
    });
    let r = 0; tris.forEach(t => t.forEach(q => { r = Math.max(r, Math.hypot(q[0] - cx, q[2] - cz)); }));
    mtns.push({ g, mats: [mat, sn, treeMat, everMat], h: top, r: r * .7, op: 1 });
  }
}
const UPV = new THREE.Vector3(0, 1, 0), V2 = new THREE.Vector3();
function peak(lon, lat, h, r, k, snow, base = SURF - .1) {
  const [x, z] = P(lon, lat), g = new THREE.Group(), hh = h + SURF - base, [mat, sn] = mtnMats(k);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(r, hh, 8), mat); cone.position.y = hh / 2; cone.castShadow = cone.receiveShadow = true; g.add(cone);
  if (snow) { const sh = hh * snow, cap = new THREE.Mesh(new THREE.ConeGeometry(r * snow * 1.03, sh, 8), sn); cap.position.y = hh - sh / 2 + .01; g.add(cap); }
  g.position.set(x, base, z); scene.add(g); mtns.push({ g, mats: [mat, sn], h: hh, r, op: 1, peak: true });
}

function river(pts, w0, w1) {
  const guide=pts.map(p=>{const [x,z]=P(...p);return {x,z};});
  const route=traceRiver(D.landuse,guide,P);
  // Original water cells supply broad reaches. Only missing connections need a narrow channel.
  const curve=new THREE.CatmullRomCurve3(route.map(p=>new THREE.Vector3(p.x,0,p.z)),false,'centripetal');
  const samples=curve.getSpacedPoints(route.length*3);
  const line=samples.map((p,i)=>({x:p.x,z:p.z,radius:(w0+(w1-w0)*i/(samples.length-1))*.22}));
  riverLines.push(line);
}

// Shinkansen lines are drawn like the rest of the ground's features: a low embankment laid along the land in the
// warm grey of the close-ups' roads, so they sit in the map like a river does instead of standing on it. Where a
// mountain is in the way the line runs in a tunnel, as the real ones do (Shiozawa, Daishimizu, the Hokuriku line's
// tunnels): a portal at each end, and the trains go in and come out there (tunnels, 11-05). Small toy-like E7 trains run on them.
// Ferries are dashed lines with a boat shuttling along.
// Closer than 30 the lines get narrower and the trains and boats smaller at the pace you approach (THIN),
// so on screen they still never get smaller, and up close a line is not a wall.
const THIN = { value: 1 };
const railScaleAt = (scale, x, z) => THREE.MathUtils.lerp(scale, CITY_RAIL_SCALE, cityRailWeight(lonOf(x), latOf(z)));
// eighth-unit squares the railway passes through: houses and trees leave them (and their neighbours) clear
let railLast = null; const railPoints = new Map(); // the railway's own line, sampled, by cell: for houses that stand beside it
const railCells = new Set(), ferryMat = new THREE.MeshStandardMaterial({ color: 0xf5efe0, roughness: .6 }); // the sea route's dashes: the labels' warm paper white
// (eighth-unit squares: quarter units kept about 1 km clear either side, a bare strip through every town on the line)
// (for houses in a city: only the cell the line itself runs through, about 170 m either side. nearRail keeps a
// neighbouring cell clear as well, which in a city of several lines emptied whole districts)
export const onRail = (x, z) => railCells.has(Math.round(x * 8) + ',' + Math.round(z * 8)) || onTransport(x, z);
export function railDistance(x, z) {
  const i = Math.round(x * 8), j = Math.round(z * 8); let best = Infinity;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const pts = railPoints.get((i + a) + ',' + (j + b)); if (pts) for (let k = 0; k < pts.length; k += 4) { // each entry is one short piece of the line
      const ax = pts[k], az = pts[k + 1], dx = pts[k + 2] - ax, dz = pts[k + 3] - az, len = dx * dx + dz * dz, u = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len)) : 0;
      best = Math.min(best, Math.hypot(ax + dx * u - x, az + dz * u - z));
    } }
  return best;
}
// The railway is drawn wider than true from afar and narrows as the view comes close (scale-law.js railScale), and
// houses shrink too. So a house beside the line is built where it truly fits, and is simply not drawn from the zoom
// level outward at which the widened line would reach it: zooming in, the line narrows and the town closes up to it;
// zooming out, the line takes its room and the houses beside it step away (docs/map-rules.md, section 5).
// Returns that zoom level: 0 if the house never fits, 1e5 if the line never reaches it.
export function clearOfRailUntil(x, z, reach) {
  const d = railDistance(x, z); if (d === Infinity) return 1e5;
  const blocked = zoom => d < RAIL_W * railScale(zoom) * .5 + reach * houseScale(zoom) + .004;
  if (blocked(RAIL_NEAR)) return 0; if (!blocked(REACH)) return 1e5;
  let a = RAIL_NEAR, b = REACH; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (blocked(m)) b = m; else a = m; }
  return a;
}
export const nearRail = (x, z) => { const i = Math.round(x * 8), j = Math.round(z * 8); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (railCells.has((i + a) + ',' + (j + b))) return true; return onTransport(x, z); };
// a line whose width follows THIN: each vertex knows the middle of its cross-section (aCentre) and is pulled toward it
function thinning(mat, extra) {
  mat.onBeforeCompile = sh => {
    railNodes(sh,CITY_RAIL_SCALE,extra?TRACK_W:0);
    sh.uniforms.uThin = THIN;
    sh.vertexShader = 'attribute vec3 aCentre;\nattribute float aCityRail;\nuniform float uThin;\nvarying float vRailThin;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vRailThin = mix(uThin, ${CITY_RAIL_SCALE.toFixed(4)}, aCityRail);
      transformed = aCentre + ( transformed - aCentre ) * vRailThin;`);
    if (extra) extra(sh);
  };
  mat.customProgramCacheKey = () => 'thin-city-fixed' + (extra ? extra.toString().length : 0); // with and without the extra step are different programs
  return mat;
}
// embankment width and height (overview): pale, a little brighter than the ground so the line reads from afar, with a
// dark track strip down the middle (TRACK) — the map's way of saying "railway" without a loud colour
// (RAIL was 0xe6dfd2, near white: in the sun at the middle distances the embankment, two houses wide by the trains' rule
// (scale-law.js RAILWAY_TO_HOUSES), was the brightest and largest thing in view. A weathered concrete instead: still
// paler than fields and roads, darker than a white wall, so the houses beside it come first.)
const RAIL_NEAR = 3; // the closest view a house beside the line must still fit in
const RAIL_W = .44, RAIL_H = .1, RAIL = 0xc2bbab, TRACK = 0x59606b;
const railMat = thinning(new THREE.MeshStandardMaterial({ color: RAIL, roughness: .9, flatShading: true }));
// the track strip: from afar one dark line; once it is wide enough on screen it shows two rails on sleepers.
// aRail = (distance along the line, position across: ±1 at the top edges). The sleepers' spacing follows the strip's
// width in whole steps (two patterns blended), so they keep their look at every zoom without sliding along the line.
const TRACK_W = RAIL_W * .32;
const trackMat = thinning(new THREE.MeshStandardMaterial({ color: TRACK, roughness: .7, flatShading: true }), sh => {
  sh.vertexShader = 'attribute vec2 aRail;\nvarying vec2 vRail;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRail = aRail;');
  sh.fragmentShader = 'varying float vRailThin;\nvarying vec2 vRail;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    float a = abs( vRail.y ), lv = log2( vRailThin ), l0 = floor( lv ), fr = lv - l0;
    float t0 = fract( vRail.x / ( ${TRACK_W.toFixed(4)} * exp2( l0 ) ) * 1.3 ), t1 = fract( vRail.x / ( ${TRACK_W.toFixed(4)} * exp2( l0 + 1.0 ) ) * 1.3 );
    float tie = mix( step( t0, .34 ), step( t1, .34 ), fr ) * step( a, .92 );
    float rail = smoothstep( .38, .46, a ) * ( 1.0 - smoothstep( .6, .68, a ) );
    vec3 c = mix( vec3( .66, .63, .58 ), vec3( .47, .4, .34 ), tie );                       // ballast, wooden sleepers
    c = mix( c, vec3( .2, .22, .25 ), rail );                                                  // the two rails
    float shown = 1.0 - smoothstep( .12, .3, fwidth( vRail.y ) );                              // only once there is room
    diffuseColor.rgb = mix( diffuseColor.rgb, c, shown );
  }`);
});
// the embankment: a flat-topped strip with sloping sides, following the curve on the ground
// inside: the stretches (0..1 along the curve, tunnelsOf) where the line is in a mountain. Nothing is drawn there:
// the ground dips between two ridges of one tunnel, and the strip showed on the slope as a grey sliver above the
// portal (Muikamachi, 12-11). A piece that is only partly inside stays, so the line still runs into its portal.
function embankment(curve, n, W = RAIL_W, H = RAIL_H, base = -.03, inside = []) {
  const buried = i => inside.some(([a, b]) => i / n > a && (i + 1) / n < b);
  const pos = [], centre = [], rail = [], city = [], idx = [], up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(), L = curve.getLength();
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n); side.crossVectors(curve.getTangentAt(i / n), up).setY(0).normalize();
    const weight = cityRailWeight(lonOf(p.x), latOf(p.z));
    [[-.7, base], [-.5, H], [.5, H], [.7, base]].forEach(([w, h]) => { pos.push(p.x + side.x * w * W, p.y + h, p.z + side.z * w * W); centre.push(p.x, p.y, p.z); rail.push(L * i / n, w / .5); city.push(weight); });
    if (i < n && !buried(i)) for (let k = 0; k < 3; k++) { const a = i * 4 + k, b = a + 4; idx.push(a, a + 1, b, a + 1, b + 1, b); } // wound to face up and out
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aCentre', new THREE.Float32BufferAttribute(centre, 3));
  geo.setAttribute('aRail', new THREE.Float32BufferAttribute(rail, 2)); geo.setAttribute('aCityRail', new THREE.Float32BufferAttribute(city, 1)); geo.setIndex(idx); geo.computeVertexNormals(); return geo;
}

// One car of an E7 Shinkansen, as a little toy like the place models. The E7's colours: an ivory body, sky-blue top
// and roof, a copper line between them, a dark window band; a lead car's long nose tapers in height and width to a
// low rounded tip (+z), and the copper line and the blue sweep down it with the shape. Each car is one smooth loft of
// cross-sections; aBand (0 at the skirt, 1 on the roof) carries where the colours go, so they follow the nose.
const CAR_W = .34, CAR_H = .3, NOSE = .46;
const E7_PROFILE = [[-.5, 0], [-.5, .62], [-.45, .84], [-.3, .97], [-.12, 1], [.12, 1], [.3, .97], [.45, .84], [.5, .62], [.5, 0]];
const carMats = {};
function carMat(len, nose) {
  const key = len + '/' + nose; if (carMats[key]) return carMats[key];
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .45, metalness: .05 });
  const win = nose ? [-len / 2 + .06, len / 2 - NOSE + .02] : [-len / 2 + .05, len / 2 - .05], cab = len / 2 - NOSE;
  m.onBeforeCompile = sh => {
    trainNodes(sh,win,cab,nose);
    sh.vertexShader = 'attribute float aBand;\nvarying float vBand; varying vec3 vCar; varying vec3 vCarN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBand = aBand; vCar = position; vCarN = normal;');
    sh.fragmentShader = 'varying float vBand; varying vec3 vCar; varying vec3 vCarN;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    float b = vBand, aa = max( fwidth( b ), .004 ), side = step( .55, abs( vCarN.x ) );
    vec3 c = vec3( .96, .94, .88 );                                                               // ivory
    c = mix( vec3( .45, .47, .5 ), c, smoothstep( .1 - aa, .1 + aa, b ) );                         // grey skirt
    c = mix( c, vec3( .72, .45, .26 ), smoothstep( .66 - aa, .66 + aa, b ) );                       // copper line
    c = mix( c, vec3( .32, .62, .86 ), smoothstep( .73 - aa, .73 + aa, b ) );                       // sky-blue top and roof
    float along = step( ${win[0].toFixed(3)}, vCar.z ) * step( vCar.z, ${win[1].toFixed(3)} );
    c = mix( c, vec3( .16, .2, .27 ), side * along * smoothstep( .47 - aa, .47 + aa, b ) * ( 1.0 - smoothstep( .59 - aa, .59 + aa, b ) ) ); // windows
    ${nose ? `float ws = smoothstep( ${(cab + .05).toFixed(3)}, ${(cab + .08).toFixed(3)}, vCar.z ) * ( 1.0 - smoothstep( ${(cab + .19).toFixed(3)}, ${(cab + .22).toFixed(3)}, vCar.z ) );
    c = mix( c, vec3( .1, .13, .18 ), ws * smoothstep( .8 - aa, .8 + aa, b ) );                   // windscreen` : ''}
    diffuseColor.rgb = c;
  }`);
  };
  return carMats[key] = m;
}
function e7Car(len, nose) {
  const z0 = -len / 2, z1 = len / 2, P = E7_PROFILE, n = P.length, pos = [], band = [], idx = [];
  // section size along the car: full, then on a lead car the nose comes down and in toward a low tip
  const size = z => { const t = nose ? Math.max(0, (z - (z1 - NOSE)) / NOSE) : 0; return [CAR_W * (1 - .42 * Math.pow(t, 2.2)), CAR_H * (1 - .74 * Math.pow(t, 1.35))]; };
  const zs = []; const N = nose ? 14 : 2; for (let i = 0; i <= N; i++) zs.push(nose && i > 0 ? z1 - NOSE + NOSE * (i - 1) / (N - 1) : z0 + (i ? (z1 - z0) * i / N : 0));
  if (nose) zs[0] = z0;
  zs.forEach((z, i) => {
    const [w, h] = size(z);
    P.forEach(([sx, sy]) => { pos.push(sx * w, .02 + sy * h, z); band.push(sy); });
    if (i) for (let k = 0; k < n - 1; k++) { const a = (i - 1) * n + k, b2 = a + n; idx.push(a, b2, a + 1, a + 1, b2, b2 + 1); }
  });
  // end caps: flat at the coupling end, a small fan at the nose tip
  [[0, -1], [zs.length - 1, 1]].forEach(([i, dir]) => {
    const z = zs[i], [w, h] = size(z), c = pos.length / 3; pos.push(0, .02 + h * .5, z + (dir > 0 && nose ? .03 : 0)); band.push(.5);
    P.forEach(([sx, sy]) => { pos.push(sx * w, .02 + sy * h, z); band.push(sy); });
    for (let k = 0; k < n - 1; k++) dir > 0 ? idx.push(c, c + 2 + k, c + 1 + k) : idx.push(c, c + 1 + k, c + 2 + k); // wound to face outward
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aBand', new THREE.Float32BufferAttribute(band, 1)); geo.setIndex(idx); geo.computeVertexNormals();
  const g = new THREE.Group(), body = new THREE.Mesh(geo, carMat(len, nose)); body.castShadow = true; markMovingCaster(body); g.add(body); g.name = 'e7-car';
  return g;
}

// The Sado Kisen car ferry, as a little toy like the trains: a long white hull with a pointed bow (+z), a navy waistline
// and a thin sky-blue line under it; three white decks stepping up toward the bridge, each with a dark window band;
// a funnel in the company's colours (white, blue band, red top) aft; orange lifeboats; a white wake fanning out astern.
// Origin = the waterline. About the length of a three-car train, and low, so it reads as a ship, not a building.
const FERRY_L = 1.7, FERRY_W = .36, FERRY_S = 1.15; // drawn at 1.7 long, shown 15% bigger
let ferryParts = null;
function ferryBodyMat() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7, flatShading: true });
  m.onBeforeCompile = sh => {
    ferryNodes(sh);
    sh.vertexShader = 'varying vec3 vFy; varying vec3 vFn;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFy = position; vFn = normal;');
    sh.fragmentShader = 'varying vec3 vFy; varying vec3 vFn;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    float y = vFy.y, aa = max( fwidth( y ), .002 ), wall = 1.0 - step( .6, abs( vFn.y ) );
    #define BAND(a, b) ( smoothstep( a - aa, a + aa, y ) * ( 1.0 - smoothstep( b - aa, b + aa, y ) ) )
    vec3 c = vec3( .96, .96, .95 );
    c = mix( c, vec3( .1, .22, .52 ), BAND( -.2, .075 ) * wall );                // navy hull below the waist
    c = mix( c, vec3( .25, .6, .9 ), BAND( .11, .14 ) * wall );                  // sky-blue line
    c = mix( c, vec3( .08, .11, .18 ), ( BAND( .25, .29 ) + BAND( .38, .415 ) + BAND( .505, .555 ) ) * wall ); // windows
    diffuseColor.rgb = c;
  }`);
  };
  return m;
}
function ferryHull() {
  // deck outline seen from above: square stern, straight sides, a long point at the bow
  const L = FERRY_L, W = FERRY_W, s = new THREE.Shape(), b = L * .18;
  s.moveTo(-W / 2, L / 2); s.lineTo(W / 2, L / 2); // the stern (the shape's y becomes -z)
  s.lineTo(W / 2, -b); s.quadraticCurveTo(W / 2, -L / 2 + .12, 0, -L / 2); s.quadraticCurveTo(-W / 2, -L / 2 + .12, -W / 2, -b);
  s.lineTo(-W / 2, L / 2 - .02);
  const g = new THREE.ExtrudeGeometry(s, { depth: .34, bevelEnabled: true, bevelThickness: .015, bevelSize: .015, bevelSegments: 1, curveSegments: 6 });
  g.rotateX(-Math.PI / 2); g.translate(0, -.12, 0); // from just under the water up to the main deck at .22
  return g;
}
function ferryDeck(w, h, z0, z1, y0, round) {
  const g = round ? new THREE.CylinderGeometry(w / 2, w / 2, h, 10, 1) : new THREE.BoxGeometry(w, h, z1 - z0);
  if (round) g.scale(1, 1, (z1 - z0) / w);
  g.translate(0, y0 + h / 2, (z0 + z1) / 2); return g;
}
function ferry() {
  if (!ferryParts) {
    const body = ferryBodyMat(), funnel = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6, flatShading: true });
    funnel.onBeforeCompile = sh => {
      ferryNodes(sh,true);
      sh.vertexShader = 'varying float vFy;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFy = position.y;');
      sh.fragmentShader = 'varying float vFy;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  { float aa = max( fwidth( vFy ), .002 ); vec3 c = vec3( .96, .96, .95 );
    c = mix( c, vec3( .14, .36, .72 ), smoothstep( -.03 - aa, -.03 + aa, vFy ) * ( 1.0 - smoothstep( .04 - aa, .04 + aa, vFy ) ) );
    c = mix( c, vec3( .86, .2, .2 ), smoothstep( .085 - aa, .085 + aa, vFy ) );
    diffuseColor.rgb = c; }`);
    };
    const fg = new THREE.CylinderGeometry(.06, .072, .28, 10); fg.scale(1, 1, 1.5); // an oval funnel
    const wakeGeo = (() => { // foam churned up astern: white and solid at the ship, spreading and gone 1.8 lengths back
      const pos = [], col = [], idx = [], N = 14, z0 = -FERRY_L / 2 + .03, len = FERRY_L * 1.8;
      for (let i = 0; i <= N; i++) {
        const f = i / N, z = z0 - len * f, hw = FERRY_W * (.5 + 1.1 * f), a = Math.pow(1 - f, 1.3);
        // across: clear edge, foam, clear edge (the edges soft so it has no hard outline)
        pos.push(-hw, 0, z, -hw * .45, 0, z, hw * .45, 0, z, hw, 0, z);
        col.push(1, 1, 1, 0, 1, 1, 1, a, 1, 1, 1, a, 1, 1, 1, 0);
        if (i < N) for (let k = i * 4, j = 0; j < 3; j++) idx.push(k + j, k + j + 4, k + j + 1, k + j + 1, k + j + 4, k + j + 5);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); return g;
    })();
    const wakeMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    // the decks: a long lower one (cars inside), a shorter passenger deck, the bridge forward with wings
    const decks = [ferryDeck(FERRY_W * .86, .13, -.62, .42, .22), ferryDeck(FERRY_W * .78, .13, -.5, .3, .35), ferryDeck(FERRY_W * .98, .11, .08, .3, .48)];
    ferryParts = { body, funnel, fg, decks, hull: ferryHull(), wakeGeo, wakeMat, boat: new THREE.BoxGeometry(.05, .04, .16), orange: new THREE.MeshStandardMaterial({ color: 0xf28a2e, roughness: .7 }) };
  }
  const F = ferryParts, g = new THREE.Group(), ship = new THREE.Group(); g.userData.ferry = true; ship.scale.setScalar(FERRY_S); g.add(ship);
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = mat !== F.wakeMat; if (m.castShadow) markMovingCaster(m); ship.add(m); return m; };
  add(F.hull, F.body); F.decks.forEach(d => add(d, F.body));
  const fun = add(F.fg, F.funnel, 0, .61, -.36); fun.rotation.x = -.12; // raked back a little
  [-1, 1].forEach(sd => [-.25, -.02].forEach(z => add(F.boat, F.orange, sd * FERRY_W * .41, .4, z)));
  const wake = add(F.wakeGeo, F.wakeMat, 0, .012, 0); wake.renderOrder = 2;
  return g;
}

// One draw per ferry route. Keep a bound for the widest zoom level, including the dashes
// temporarily hidden under the ship: revealing one must not depend on the previous frame's bounds.
const dashGeometry = new THREE.BoxGeometry(.2, .02, 1), dashPose = new THREE.Object3D();
function ferryRoute(curve) {
  const pts = curve.getPoints(80), segments = [];
  const mesh = new THREE.InstancedMesh(dashGeometry, ferryMat, 40);
  mesh.name = 'ferry-route'; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < pts.length - 1; i += 2) {
    dashPose.position.copy(pts[i]).lerp(pts[i + 1], .5); dashPose.position.y = SEA + .03;
    dashPose.lookAt(pts[i + 1].x, dashPose.position.y, pts[i + 1].z);
    const d = { position: dashPose.position.clone(), quaternion: dashPose.quaternion.clone(), length: pts[i].distanceTo(pts[i + 1]), visible: true,
      land: onLand(lonOf(pts[i].x), latOf(pts[i].z)) || onLand(lonOf(pts[i + 1].x), latOf(pts[i + 1].z)) }; // no dashes over the land at the ports
    segments.push(d); dashPose.scale.set(2.2, 1, d.length); dashPose.updateMatrix(); mesh.setMatrixAt(i / 2, dashPose.matrix);
  }
  mesh.computeBoundingBox(); mesh.computeBoundingSphere();
  segments.forEach((d, i) => {
    dashPose.position.copy(d.position); dashPose.quaternion.copy(d.quaternion); dashPose.scale.set(1, 1, d.length);
    dashPose.updateMatrix(); mesh.setMatrixAt(i, dashPose.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true; mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
  scene.add(mesh); return { mesh, segments, width: 1 };
}

// A tunnel portal: a pale concrete face with an arched opening, dark inside, standing across the line where it goes
// into the mountain, its back sunk into the slope. Sized to the embankment (and thinned with it, THIN).
const portalMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c6, roughness: .85 }), holeMat = new THREE.MeshBasicMaterial({ color: 0x23262b });
function portal() {
  const W = RAIL_W * .85, H = RAIL_H + .36, r = RAIL_W * .42, sh = new THREE.Shape();
  sh.moveTo(-W, 0); sh.lineTo(W, 0); sh.lineTo(W, H); sh.lineTo(-W, H); sh.lineTo(-W, 0);
  const hole = new THREE.Path(); hole.moveTo(-r, RAIL_H * .5); hole.lineTo(r, RAIL_H * .5); hole.lineTo(r, RAIL_H + .05); hole.absarc(0, RAIL_H + .05, r, 0, Math.PI, false); hole.lineTo(-r, RAIL_H * .5);
  sh.holes.push(hole);
  const face = new THREE.ExtrudeGeometry(sh, { depth: .12, bevelEnabled: false }); face.translate(0, 0, -.12); // (a thick face, so it reads from the side too)
  // a short dark tube behind the opening, so you look into darkness, not into the hill's inside
  const back = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(hole.getPoints())), holeMat); back.position.z = -.2;
  const g = new THREE.Group(); const f = new THREE.Mesh(face, portalMat); f.castShadow = f.receiveShadow = true; g.add(f, back); g.name = 'rail-portal'; return g;
}
const portals = [];
// The line climbs with the valleys it runs along (Yuzawa and Urasa stand in mountain valleys, well above the plain):
// its height follows the valley floor — the lowest ground within about a km and a half either way, smoothed — so it is
// out in the open in the valleys and goes into the mountain only where a range stands across it (tunnels, 11-05)
function valleyLine(flat) {
  const N = 400, L = flat.getLength(), pts = [], g = [];
  for (let i = 0; i <= N; i++) { const p = flat.getPointAt(i / N); pts.push(p); g.push(Math.max(0, heightAtXZ(p.x, p.z))); }
  const win = n => Math.max(1, Math.round(n / L * N)), lowest = [], prof = [];
  for (let i = 0; i <= N; i++) { let m = Infinity; for (let j = Math.max(0, i - win(.6)); j <= Math.min(N, i + win(.6)); j++) m = Math.min(m, g[j]); lowest.push(m); }
  for (let i = 0; i <= N; i++) { let sum = 0, c = 0; for (let j = Math.max(0, i - win(.4)); j <= Math.min(N, i + win(.4)); j++) { sum += lowest[j]; c++; } prof.push(Math.min(sum / c, g[i])); }
  return new THREE.CatmullRomCurve3(pts.map((p, i) => new THREE.Vector3(p.x, p.y + prof[i], p.z)), false, 'catmullrom', .3);
}
// where along a line (0..1) it is inside a mountain: the ground there stands above the line. Short
// dips between two stretches are bridged (the line stays inside), very short humps ignored.
// (TUNNEL_GAP was .25. Between two tunnels the line often lies along a hillside for a unit or so, level with the
// ground and half sunk in it: it showed as a grey sliver on the slope with no portal at either end (Muikamachi, 12-11).
// A stretch in the open shorter than this now stays inside, unless a station stands in it (Urasa's is .4 long).)
const TUNNEL_GAP = 1.7;
function tunnelsOf(curve) {
  const N = 1600, L = curve.getLength(), inside = [], stops = SHINKANSEN_STOPS.map(([lon, lat]) => P(lon, lat));
  const stopIn = (a, b) => { for (let u = a; u <= b; u += 1 / N) { const p = curve.getPointAt(u); if (stops.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < .8)) return true; } return false; };
  for (let i = 0; i <= N; i++) { const p = curve.getPointAt(i / N); inside.push(heightAtXZ(p.x, p.z) > (p.y - SURF) + .04); } // from where the slope starts to rise over the line, so the portal stands at the hill's foot
  let spans = []; for (let i = 0; i <= N; i++) if (inside[i]) { const a = i; while (i < N && inside[i + 1]) i++; spans.push([a / N, i / N]); }
  spans = spans.reduce((out, s) => { const l = out[out.length - 1]; if (l && ((s[0] - l[1]) * L < .25 || ((s[0] - l[1]) * L < TUNNEL_GAP && !stopIn(l[1], s[0])))) l[1] = s[1]; else out.push(s); return out; }, []);
  return spans.filter(([a, b]) => (b - a) * L > .3);
}
function buildRoutes() {
  D.map.routes.forEach(r => {
    if (r.kind === 'rail') {
      const flat = new THREE.CatmullRomCurve3(r.points.map(p => lift(p[0], p[1], SURF + .02)), false, 'catmullrom', .3); // just above the rivers, so it crosses them
      const curve = valleyLine(flat);
      let surfaceRun = [];
      const flushForestRail = () => { if(surfaceRun.length>1)indexForestRoad([surfaceRun],RAIL_W*.7);surfaceRun=[]; };
      for (let i = 0; i <= 1600; i++) {
        const p = curve.getPointAt(i / 1600); railCells.add(Math.round(p.x * 8) + ',' + Math.round(p.z * 8)); { if (i) for (const q of [p, railLast]) { const k = Math.round(q.x * 8) + ',' + Math.round(q.z * 8); if (!railPoints.has(k)) railPoints.set(k, []); railPoints.get(k).push(railLast.x, railLast.z, p.x, p.z); } railLast = p; }
        if(heightAtXZ(p.x,p.z) > p.y-SURF+.04)flushForestRail();else surfaceRun.push(p);
      }
      flushForestRail();
      const tunnels = tunnelsOf(curve);
      const line = new THREE.Mesh(embankment(curve, 600, RAIL_W, RAIL_H, -.03, tunnels), railMat); line.receiveShadow = true; line.frustumCulled = false; scene.add(line);
      tunnels.forEach(span => span.forEach((u, e) => { // a portal at each end, facing out of the mountain
        const p = curve.getPointAt(u), out = curve.getTangentAt(u).setY(0).normalize().multiplyScalar(e ? 1 : -1);
        const g = portal(); g.position.set(p.x, p.y, p.z); g.lookAt(p.x + out.x, p.y, p.z + out.z);
        g.userData.home = { p, out }; portals.push(g); scene.add(g);
      }));
      const track = new THREE.Mesh(embankment(curve, 600, TRACK_W, RAIL_H + .025, RAIL_H - .01, tunnels), trackMat); track.receiveShadow = true; track.frustumCulled = false; scene.add(track);
      if (r.toTokyo) { // a small flat arrow at the end of the line, pointing on toward Tokyo
        const p0 = curve.getPointAt(0), dir = p0.clone().sub(curve.getPointAt(.02)).setY(0).normalize();
        const sh = new THREE.Shape(); sh.moveTo(0, .55); sh.lineTo(.4, 0); sh.lineTo(-.4, 0); sh.lineTo(0, .55);
        const ag = new THREE.ExtrudeGeometry(sh, { depth: RAIL_H, bevelEnabled: false }); ag.rotateX(-Math.PI / 2);
        const arrow = new THREE.Mesh(ag, railMat.clone()); arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
        arrow.userData.home = { p0, dir }; arrows.push(arrow); scene.add(arrow);
      }
      // two trains, one each way: three cars, each following the line on its own so the train bends round curves
      const L = curve.getLength(), cars = [[.78, 1], [.65, 0], [.78, -1]];
      for (let k = 0; k < 2; k++) {
        let back = 0;
        cars.forEach(([len, nose]) => {
          const car = e7Car(len, nose !== 0); if (nose < 0) car.children.forEach(c => { c.rotation.y += Math.PI; });
          // how far behind the lead this car runs, at full size; it closes up as the train shrinks (animateWorld)
          scene.add(car); movers.push({ obj: car, curve, speed: .045, off: k * .5, behind: (back + len / 2) / L, dir: k ? -1 : 1, lift: RAIL_H + .025, tunnels }); back += len + .03;
        });
      }
    } else {
      const a = lift(...r.points[0], SEA + .03), b = lift(...r.points[1], SEA + .03); // the ferry's waterline
      const mid = a.clone().lerp(b, .5); mid.add(new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize().multiplyScalar(a.distanceTo(b) * .12));
      // the route: pale dashes lying flat on the water, the way sea routes are drawn on maps
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b), route = ferryRoute(curve);
      const boat = ferry();
      // the boat turns round where the water ends, so it never sails into the land at either port
      let u0 = 0, u1 = 1; const wet = u => { const p = curve.getPointAt(u); return !onLand(p.x / KX + C0[0], C0[1] - p.z / K); };
      while (u0 < .4 && !wet(u0)) u0 += .005; while (u1 > .6 && !wet(u1)) u1 -= .005;
      scene.add(boat); movers.push({ obj: boat, curve, speed: .03, off: 0, dir: 1, ping: true, lift: 0, u0: u0 + .02, u1: u1 - .02, bob: .006, roll: .025, grow: true, dashes: route });
    }
  });
}
const arrows = [];

// trains run, boats shuttle; the line is a thin strip from afar and a railway with its trains up close (THIN)
export function animateWorld(t, dist) {
  shoreSeason(); seaSeason(); updateWaterLight(); updateWaterQuality(); SEA_ZOOM.value = dist; WATER_T.value = t; SHORE_T.value = t; WIND.time.value = t;
  const kl = railScale(dist);
  if (THIN.value !== kl) {
    THIN.value = kl;
    arrows.forEach(a => { const { p0, dir } = a.userData.home; a.scale.setScalar(kl); a.position.copy(p0).addScaledVector(dir, .05 * kl); });
  }
  // from afar a portal's pale face is wider and brighter than the thin line it stands on: a run of tunnels read as a
  // string of white blocks (12-11). Each sinks away by its own distance from the camera over the far view's gear
  // (far-detail.js FAR_GEAR.portals) and the line alone is left.
  portals.forEach(g => { const k = 1 - smooth(g.position.distanceTo(camera.position), ...FAR_GEAR.portals);
    g.visible = k > 0; if (k > 0) g.scale.setScalar(railScaleAt(kl, g.position.x, g.position.z) * Math.max(k, .001)); });
  const kt = trainScale(dist), kr = shinkansenScale(dist); // boats; the Shinkansen's trains
  movers.forEach(m => {
    // City trains keep the same proportions as their fixed track and station.
    // All cars use the lead position so their spacing remains consistent.
    let moverK = kt;
    if (m.tunnels) {
      const phase = ((t * m.speed + m.off) % 1 + 1) % 1;
      const lead = m.curve.getPointAt(m.dir < 0 ? 1 - phase : phase);
      moverK = railScaleAt(kr, lead.x, lead.z);
    }
    // the ferry also grows a little in the overview, like the place icons, so it is still seen at sea from afar
    const ks = m.grow ? moverK * ferryGrow(dist) : moverK;
    if (m.obj.scale.x !== ks) m.obj.scale.setScalar(ks);
    const raw = ((t * m.speed + m.off - (m.behind || 0) * moverK) % 1 + 1) % 1; let u = raw;
    if (m.ping) { u = raw < .5 ? raw * 2 : 2 - raw * 2; u = m.u0 + (m.u1 - m.u0) * u; }
    if (m.dir < 0) u = 1 - u;
    u = Math.min(.998, Math.max(.002, u));
    const fwd = (m.ping ? (raw < .5 ? 1 : -1) : 1) * (m.dir < 0 ? -1 : 1);
    const p = m.curve.getPointAt(u), q = m.curve.getPointAt(Math.min(.999, Math.max(.001, u + .002 * fwd)));
    if (m.tunnels) {
      // a train is drawn where its line is wide enough on screen to be a railway (show-law.js), judged where the train is
      const shown = Math.round(ridersShown(pixelsOf(RAIL_W * railScaleAt(kr, p.x, p.z), camera.position.distanceTo(p), CITY_VIEW.pixelScale)) * 16) / 16;
      if (m.shown !== shown) { m.shown = shown; setFade(m.obj, shown); }
      m.obj.visible = shown > 0 && !m.tunnels.some(([a, b]) => u > a && u < b); // in a tunnel: out of sight, between its portals
    }
    m.obj.position.copy(p); m.obj.position.y += m.lift * (m.tunnels ? railScaleAt(kl, p.x, p.z) : kl) + (m.bob ? Math.sin(t * 2) * m.bob * kt : 0); m.obj.lookAt(q.x, m.obj.position.y, q.z);
    if (m.roll) m.obj.rotateZ(Math.sin(t * 1.3) * m.roll); // a big ship rolls slowly
    if (m.dashes) { // the route's dashes give way under the ship and its wake, so the line never runs through the boat
      const L = FERRY_L * FERRY_S * ks, fx = q.x - p.x, fz = q.z - p.z, fl = Math.hypot(fx, fz) || 1;
      const route = m.dashes, kd = seaRouteScale(dist), widthChanged = route.width !== kd; let changed = false;
      route.segments.forEach((d, i) => {
        const dx = d.position.x - p.x, dz = d.position.z - p.z, along = (dx * fx + dz * fz) / fl, across = Math.abs(dx * fz - dz * fx) / fl;
        const visible = !d.land && !(across < L * .4 && along < L * .65 && along > -L * 2.2);
        if (!widthChanged && visible === d.visible) return;
        d.visible = visible; dashPose.position.copy(d.position); dashPose.quaternion.copy(d.quaternion);
        dashPose.scale.set(visible ? kd : 0, visible ? 1 : 0, visible ? d.length : 0);
        dashPose.updateMatrix(); route.mesh.setMatrixAt(i, dashPose.matrix); changed = true;
      });
      route.width = kd; if (changed) route.mesh.instanceMatrix.needsUpdate = true;
    }
  });
}

// ---------- mountains in the way: fade the ones in front of what you look at, and/or lower them up close ----------
const right = new THREE.Vector3(), mp = new THREE.Vector3();
export function updateMountains(dist, dt, landmarkPositions) {
  const xray = OPT.mtn === 'xray' || OPT.mtn === 'both', flat = OPT.mtn === 'flat' || OPT.mtn === 'both';
  const sy = flat ? .4 + .6 * THREE.MathUtils.clamp((dist - 35) / 75, 0, 1) : 1;
  if (xray && S.frame % 3 === 0) {
    // points that matter on screen: the spot you are looking at, plus flags and landmarks when close
    const keys = [controls.target.clone()];
    if (dist < 90) {
      SPOTS.forEach(s => { if (!s.el.classList.contains('gone')) keys.push(new THREE.Vector3(s.top.x, SURF, s.top.z)); });
      landmarkPositions.forEach(p => keys.push(p.clone()));
    }
    const ks = keys.map(k => { const d = k.distanceTo(camera.position); k.project(camera); return { x: k.x, y: k.y, d }; });
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    mtns.forEach(m => {
      const g = m.g, dm = g.position.distanceTo(camera.position);
      if (dm < dist * .5) { m.occ = true; return; } // right next to the camera
      mp.copy(g.position).project(camera); const bx = mp.x, by = mp.y;
      mp.copy(g.position).addScaledVector(right, m.r * .8).project(camera); const rx = Math.abs(mp.x - bx);
      mp.copy(g.position); mp.y += m.h * g.scale.y; mp.project(camera); const ty = mp.y;
      m.occ = ks.some(k => k.d > dm + 1 && Math.abs(k.x - bx) < rx && k.y > by - .02 && k.y < ty);
    });
  }
  mtns.forEach(m => {
    const ty = m.peak ? Math.max(sy, .8) : sy;
    if (Math.abs(m.g.scale.y - ty) > .002) m.g.scale.y += (ty - m.g.scale.y) * easeStep(dt, FOLLOW.mountainHeight);
    const to = xray && m.occ ? .2 : 1;
    if (Math.abs(m.op - to) > .004) { m.op += (to - m.op) * easeStep(dt, FOLLOW.mountainSeeThrough); m.mats.forEach(x => { x.opacity = m.op; x.depthWrite = m.op > .97; }); }
  });
}

