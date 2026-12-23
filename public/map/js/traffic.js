// Things that move about the map besides the Shinkansen and the car ferries (world.js), and a few landmarks from the
// reference pictures that the map lacked. All drawn in code as little toys like the trains (models-v2, user 11-05):
// - a jetfoil racing along the Niigata–Ryotsu line, raised on its foils, spray behind;
// - fishing boats circling off the harbours;
// - a plane taking off from Niigata Airport, looping out over the sea and landing again;
// - Toki Messe's tower in Niigata, lighthouses on the capes, container cranes at the ports, ferry terminals;
// - railway bridges where the tracks cross a river; road bridges share the road geometry;
// - cars, vans and trucks driving connected main roads, keeping left and following their road decks;
// - the Shinkansen stations: Niigata, Tsubame-Sanjo, Nagaoka, Urasa, Joetsu-Myoko, Itoigawa (Echigo-Yuzawa's place model is its station).
// Crowding (Niigata city has the station, the airport, two places and Toki Messe within a few km): everything stands at
// its real spot, placed in order of importance — stations, the airport, the place models, then landmarks — and
// later decorative landmarks move aside, become smaller, or are left out. Niigata Station is a fixed hub;
// it never slides away from its source anchor just to make room for scenery (Niigata city branch, 11-06).
// Hubs and landmarks are small and do not grow from afar like the place models; the stations narrow with the line.
// Boats and aircraft shrink closer in, like the trains; road cars keep their route-matched physical size.
// Landmarks come down toward true size with the houses (SHRINK).
import * as THREE from 'three';
import { scene, camera, renderer, P, K, KX, C0, SURF, SEA, lift, lonOf, latOf, markMovingCaster, spotShadowChanged, SPOT_MOVED } from './scene.js';
import { D, SPOTS } from './data.js';
import { onLand, nearRiver, movers as lineActors } from './world.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAtXZ } from './relief.js';
import { SHRINK, setFade } from './fade.js';
import { SHINKANSEN_STOPS } from './shinkansen-stops.js';
import { trainScale, stationScale, lineStationScale, railScale, CITY_RAIL_SCALE } from './scale-law.js';
import { WITHIN } from './show-law.js';
import { FADE, toward } from './motion-law.js';
import { CITY_VIEW, cityProportionWeight } from './city-view.js';
import { cityLandmarkOrigin } from './city-landmark.js';
import { CLEAR } from './details.js';
import { SIGHT_FINE_ON, fineBuilding } from './sight-fine.js';
import { ROOF_SNOW } from './kit.js';
import { nearModelNodes } from './map-material-nodes.js';
import { stationPlacement, inCity, CITY_ENABLED, CITY_ANCHORS, fittedScale, cityRailWeight } from './city-layout.js';
import { liveTrafficDensity } from './quality.js';
import { NATIVE_TRAFFIC_REQUESTED,registerNativeTraffic } from './native-map/traffic.js';
import { batchTrafficParts } from './traffic-rigid-batch.js';
import { registerRigidDetail,rigidTrafficBatchSupported } from './three-rigid-detail-batch.js';

const movers = [], marks = [];
// fishing boats: how many there are, and how many the traffic density setting sends out now (animateTraffic)
const fishing = { boats: 0, out: 0 };
// (the cars on the roads are gone, 12-16: the owner had them removed until they are made again, with cause, near by)
export const trafficItems = () => ({ marks, stations, movers, fishing }); // for checks (devtools.js, tools/graphics-water-traffic-smoke.cjs)
const plainTrafficMaterials=new WeakSet(),rigidTrafficParts=new WeakSet();
const M = (c, o = {}) => {
  const material=new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .6, flatShading: true }, o));
  if(Object.keys(o).every(k=>k==='roughness'||k==='metalness'))plainTrafficMaterials.add(material);
  return material;
};
// a roof's material: the winter's snow on what faces the sky, as on the houses and the landmarks (house-look-nodes.js)
const roofM = (c, o = {}) => {
  const material=new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .6, flatShading: true }, o));
  material.onBeforeCompile=sh=>{ nearModelNodes(sh,1); sh.uniforms.uRoofSnow=ROOF_SNOW; };
  material.customProgramCacheKey=()=>'traffic-roof';
  return material;
};
const WHITE = M(0xf6f6f3), NAVY = M(0x1c3a78), RED = M(0xd8402f), GLASS = M(0x2a3442), BLUE = M(0x2f6fc0);
const wet = (x, z) => !onLand(x / KX + C0[0], C0[1] - z / K);
const toLonLat = (x, z) => [x / KX + C0[0], C0[1] - z / K];
function add(g, geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); if(plainTrafficMaterials.has(mat))rigidTrafficParts.add(m); return m; }
// a white fan of foam, bright at the stern (z = 0) and gone `len` behind it
function wake(len, w0, w1) {
  const pos = [], col = [], idx = [], N = 10;
  for (let i = 0; i <= N; i++) {
    const f = i / N, z = -len * f, hw = w0 + (w1 - w0) * f, a = Math.pow(1 - f, 1.3);
    pos.push(-hw, 0, z, -hw * .4, 0, z, hw * .4, 0, z, hw, 0, z); col.push(1, 1, 1, 0, 1, 1, 1, a, 1, 1, 1, a, 1, 1, 1, 0);
    if (i < N) for (let k = i * 4, j = 0; j < 3; j++) idx.push(k + j, k + j + 4, k + j + 1, k + j + 1, k + j + 4, k + j + 5);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 2; return m;
}

// ---------- the jetfoil: a short, rounded white hull with a navy skirt and a red line, up on two foils ----------
function jetfoil() {
  const g = new THREE.Group(), s = new THREE.Group(); s.position.y = .1; g.add(s); // the hull rides above the water
  const hull = new THREE.CapsuleGeometry(.13, .55, 4, 10); hull.rotateX(Math.PI / 2); hull.scale(1, .9, 1);
  add(s, hull, WHITE, 0, .08, 0);
  const skirt = new THREE.CapsuleGeometry(.135, .55, 4, 10); skirt.rotateX(Math.PI / 2); skirt.scale(1, .45, 1); add(s, skirt, NAVY, 0, .03, 0);
  add(s, new THREE.BoxGeometry(.275, .025, .6), RED, 0, .1, 0);                          // the red line along the side
  add(s, new THREE.BoxGeometry(.2, .1, .42), WHITE, 0, .2, -.03);                         // the upper deck
  add(s, new THREE.BoxGeometry(.205, .035, .38), GLASS, 0, .21, -.03);                    // its windows
  add(s, new THREE.BoxGeometry(.06, .1, .02), WHITE, 0, -.06, .26); add(s, new THREE.BoxGeometry(.3, .015, .05), NAVY, 0, -.1, .26); // front foil
  [-.11, .11].forEach(x => add(s, new THREE.BoxGeometry(.02, .1, .02), WHITE, x, -.06, -.2)); add(s, new THREE.BoxGeometry(.32, .015, .05), NAVY, 0, -.1, -.2); // rear foils
  const w = wake(1.1, .05, .3); w.position.set(0, .01, -.3); g.add(w);
  return g;
}

// ---------- a fishing boat: white hull, small blue wheelhouse aft, a mast ----------
function fishingBoat(c) {
  const g = new THREE.Group(), sh = new THREE.Shape();
  sh.moveTo(-.07, -.17); sh.lineTo(.07, -.17); sh.lineTo(.07, .07); sh.quadraticCurveTo(.07, .15, 0, .2); sh.quadraticCurveTo(-.07, .15, -.07, .07); sh.lineTo(-.07, -.17);
  const hg = new THREE.ExtrudeGeometry(sh, { depth: .07, bevelEnabled: false }); hg.rotateX(-Math.PI / 2); hg.translate(0, -.02, 0); // the shape's y becomes -z: bow at -z
  hg.rotateY(Math.PI); add(g, hg, WHITE);                                                  // bow to +z
  add(g, new THREE.BoxGeometry(.1, .07, .09), M(c), 0, .085, -.06); add(g, new THREE.BoxGeometry(.105, .02, .095), GLASS, 0, .1, -.06);
  add(g, new THREE.CylinderGeometry(.006, .006, .16, 4), WHITE, 0, .13, .04);
  const w = wake(.45, .03, .12); w.position.set(0, .006, -.17); g.add(w);
  return g;
}

// ---------- a plane: white body, swept wings, a blue tail ----------
function plane() {
  const g = new THREE.Group();
  const body = new THREE.CapsuleGeometry(.045, .5, 4, 10); body.rotateX(Math.PI / 2); add(g, body, WHITE);
  const wing = new THREE.Shape(); wing.moveTo(0, .06); wing.lineTo(.32, -.06); wing.lineTo(.32, -.11); wing.lineTo(0, -.06); wing.lineTo(-.32, -.11); wing.lineTo(-.32, -.06); wing.lineTo(0, .06);
  const wg = new THREE.ExtrudeGeometry(wing, { depth: .012, bevelEnabled: false }); wg.rotateX(Math.PI / 2); add(g, wg, WHITE, 0, -.005, .03);
  const tail = new THREE.Shape(); tail.moveTo(0, .1); tail.lineTo(.13, -.03); tail.lineTo(.13, -.06); tail.lineTo(0, .02); tail.lineTo(-.13, -.06); tail.lineTo(-.13, -.03); tail.lineTo(0, .1);
  const tg = new THREE.ExtrudeGeometry(tail, { depth: .01, bevelEnabled: false }); tg.rotateX(Math.PI / 2); add(g, tg, WHITE, 0, .01, -.24);
  const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(-.1, 0); fin.lineTo(-.04, .13); fin.lineTo(.0, .13); fin.lineTo(.05, 0);
  const fg = new THREE.ExtrudeGeometry(fin, { depth: .01, bevelEnabled: false }); fg.rotateY(Math.PI / 2); add(g, fg, BLUE, -.005, .03, -.26);
  [-.15, .15].forEach(x => { const e = new THREE.CylinderGeometry(.022, .022, .08, 8); e.rotateX(Math.PI / 2); add(g, e, M(0xb9c0c8), x, -.035, .06); });
  return g;
}

// the nearest point to (lon, lat) on land with the sea close by: a cape's tip, a quay — where a lighthouse or a crane stands
function coastNear(lon, lat, r = .04) {
  let best = null, bd = Infinity;
  for (let i = -16; i <= 16; i++) for (let j = -16; j <= 16; j++) {
    const lo = lon + i * r / 16, la = lat + j * r / 16;
    if (!onLand(lo, la)) continue;
    const sea = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => !onLand(lo + a * .006, la + b * .006));
    const d = Math.hypot(i, j); if (sea && d < bd) { bd = d; best = [lo, la]; }
  }
  return best;
}
// ground already taken: [x, z, radius]. Stations and the airport first, then the place models' own footprints
const taken = [];
const clash = (x, z, r) => taken.some(([a, b, rr]) => Math.hypot(x - a, z - b) < r + rr);
// a free spot for something of radius r near (x, z): where it is if free, else the nearest free point within `reach`
// (on land if it must be), else the same search at a smaller size; null if nothing fits
function freeSpot(x, z, r, reach = .55, landOnly = true) {
  for (const k of [1, .75, .55]) for (let d = 0; d <= reach + 1e-6; d += .05) for (let a = 0; a < (d ? 16 : 1); a++) {
    const px = x + Math.cos(a * Math.PI / 8) * d, pz = z + Math.sin(a * Math.PI / 8) * d;
    if (!clash(px, pz, r * k) && (!landOnly || !wet(px, pz))) return [px, pz, k];
  }
  return null;
}
// stand a landmark group on the ground at (lon, lat), moved aside if that ground is taken; it shrinks toward true size
// with the houses
function place(g, lon, lat, r = .3) {
  const [x0, z0] = P(lon, lat), f = inCity(lon, lat) ? [x0, z0, 1] : freeSpot(x0, z0, r); if (!f) return null;
  const [x, z, k] = f; g.position.set(x, SURF + heightAtXZ(x, z), z); g.userData.k = k; scene.add(g); marks.push(g);
  taken.push([x, z, r * k]); CLEAR.push([x, z, r * k + .1]);
  g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return g;
}
// which way the open sea is from a point on land (map angle about y, for Object3D.rotation.y facing +z)
function seaward(lon, lat) {
  let sx = 0, sz = 0; for (let a = 0; a < 16; a++) { const c = Math.cos(a * Math.PI / 8), s = Math.sin(a * Math.PI / 8); if (!onLand(lon + c * .02, lat + s * .02)) { sx += c * KX; sz -= s * K; } }
  return Math.atan2(sx, sz);
}

function lighthouse(cape) {
  const g = new THREE.Group();
  add(g, new THREE.CylinderGeometry(.045, .07, .42, 10), WHITE, 0, .21, 0);
  add(g, new THREE.CylinderGeometry(.055, .055, .02, 10), M(0x333333), 0, .43, 0);
  add(g, new THREE.CylinderGeometry(.04, .04, .06, 8), M(0xfff1b8, { emissive: 0xffd76a, emissiveIntensity: .6 }), 0, .47, 0);
  add(g, new THREE.ConeGeometry(.05, .05, 8), RED, 0, .525, 0);
  add(g, new THREE.BoxGeometry(.14, .08, .1), WHITE, .1, .04, .06); add(g, new THREE.ConeGeometry(.1, .05, 4), RED, .1, .105, .06).rotation.y = Math.PI / 4;
  g.userData.within = WITHIN.lighthouse; return place(g, ...cape, .18);
}
// a ferry terminal on the quay where the ferry and jetfoil come in: a two-storey white hall with a blue band and glass,
// a covered boarding bridge reaching out over the water, the pier under it (Niigata, Ryotsu, Naoetsu, Ogi)
function terminal(quay, big) {
  const g = new THREE.Group(), [lon, lat] = quay; g.rotation.y = seaward(lon, lat); const k = big ? 1.25 : 1;
  add(g, new THREE.BoxGeometry(.55 * k, .22, .3 * k), WHITE, 0, .11, -.05);
  add(g, new THREE.BoxGeometry(.56 * k, .07, .31 * k), M(0x5f7d96, { roughness: .3 }), 0, .13, -.05);
  add(g, new THREE.BoxGeometry(.57 * k, .03, .32 * k), BLUE, 0, .215, -.05);
  add(g, new THREE.BoxGeometry(.2, .1, .14), WHITE, .12 * k, .27, -.05);                  // the waiting room upstairs
  add(g, new THREE.BoxGeometry(.06, .05, .5), M(0xe9edf0), .15 * k, .2, .32);              // the boarding bridge
  add(g, new THREE.BoxGeometry(.18, .04, .6), M(0xc9c5bc), .15 * k, .02, .35);            // the pier
  g.userData.within = WITHIN.crane; return place(g, lon, lat, .35);
}
function cranes(quay, n) {
  const g = new THREE.Group(), red = M(0xd64a3a), [lon, lat] = quay; g.rotation.y = seaward(lon, lat);
  for (let i = 0; i < n; i++) { // a gantry crane: two legs either side, the boom reaching out over the water
    const c = new THREE.Group(); c.position.x = (i - (n - 1) / 2) * .32; g.add(c);
    [[-.1, -.08], [.1, -.08], [-.1, .08], [.1, .08]].forEach(([x, z]) => add(c, new THREE.BoxGeometry(.025, .42, .025), i % 2 ? WHITE : red, x, .21, z));
    add(c, new THREE.BoxGeometry(.24, .05, .2), WHITE, 0, .42, 0);
    add(c, new THREE.BoxGeometry(.05, .04, .7), i % 2 ? WHITE : red, 0, .46, .18);                // the boom, out over the water (+z)
    add(c, new THREE.BoxGeometry(.08, .06, .08), WHITE, 0, .51, -.04);
  }
  const cols = [0xd64a3a, 0x2f6fc0, 0x3c9a5a, 0xe0a63a, 0x8a8f96];                                // containers stacked behind the quay
  for (let i = 0; i < 12; i++) add(g, new THREE.BoxGeometry(.13, .05, .055), M(cols[i % 5]), -.36 + (i % 6) * .14, .025 + (i > 5 ? .05 : 0), -.28 - (i % 2) * .065);
  g.userData.within = WITHIN.harbour; return place(g, lon, lat, .45);
}
// The long exhibition hall sits beside the slender hotel and observation tower.
function tokiMesse() {
  const g = new THREE.Group(), tower = new THREE.Group(), hall = new THREE.Group();
  tower.name = 'nikkoTower'; hall.name = 'tokiExhibitionHall'; g.add(tower, hall);
  const pale = M(0xe9edf0), glass = M(0x5f7d96, { roughness: .3, metalness: .2 });
  add(tower, new THREE.BoxGeometry(.2, 1.3, .15), glass, 0, .65, 0);
  [[-.1, -.075], [.1, -.075], [-.1, .075], [.1, .075]].forEach(([x, z]) => add(tower, new THREE.BoxGeometry(.028, 1.32, .028), pale, x, .66, z));
  const mullion = M(0xa8bbc6, { roughness: .5 });
  for (const x of [-.05, 0, .05]) for (const z of [-.076, .076])
    add(tower, new THREE.BoxGeometry(.006, 1.19, .003), mullion, x, .62, z);
  for (const y of [.32, .58, .84, 1.10])
    add(tower, new THREE.BoxGeometry(.203, .007, .153), mullion, 0, y, 0);
  add(tower, new THREE.BoxGeometry(.224, .065, .174), M(0x879fae, { roughness: .25 }), 0, 1.27, 0);
  add(tower, new THREE.BoxGeometry(.23, .018, .18), pale, 0, 1.31, 0);
  const snowy = roofM(0xe9edf0);
  add(tower, new THREE.BoxGeometry(.22, .05, .17), snowy, 0, 1.35, 0);
  add(tower, new THREE.CylinderGeometry(.007, .007, .16, 4), pale, 0, 1.455, 0);
  hall.position.set(.43, 0, .03);
  add(hall, new THREE.BoxGeometry(.64, .13, .30), M(0xf0eee6), 0, .065, 0);
  add(hall, new THREE.BoxGeometry(.62, .065, .012), glass, 0, .066, .156);
  add(hall, new THREE.BoxGeometry(.67, .024, .33), snowy, 0, .146, 0);
  add(hall, new THREE.BoxGeometry(.61, .009, .27), snowy, 0, .163, -.01);
  for (const x of [-.27, -.18, -.09, 0, .09, .18, .27])
    add(hall, new THREE.BoxGeometry(.012, .092, .018), pale, x, .055, .166);
  add(hall, new THREE.BoxGeometry(.68, .009, .07), M(0xd5d0c4), 0, .005, .185);
  g.name = 'tokiMesse'; return place(g, ...(CITY_ENABLED ? CITY_ANCHORS.toki : [139.0582, 37.9278]), .14);
}

// ---------- Shinkansen stations: platforms either side of the line under long canopies, the station house beside ----------
const STATIONS = SHINKANSEN_STOPS;
const stations = [], CANOPY = roofM(0xc9d2da);
// inner: where a platform's inner edge is built, from the line's middle; line: half the embankment's top (world.js RAIL_W .44) and a little room
const STATION_FIT = Object.freeze({ inner: .235, line: .25 });
function station(curve, u, big, name) {
  const p = curve.getPointAt(u), t = curve.getTangentAt(u), g = new THREE.Group(), L = big ? 1.5 : 1, roof = big ? roofM(0xdfe6ec) : CANOPY;
  if (name) { g.name = 'station:' + name; g.userData.stationName = name; }
  g.position.copy(p); g.position.y = Math.max(p.y, ...[-.5, 0, .5].flatMap(a => [0, .6].map(b => SURF + heightAtXZ(p.x + t.x * a + t.z * b, p.z + t.z * a - t.x * b)))); g.rotation.y = Math.atan2(t.x, t.z); // on the highest ground under it (where the line runs in a tunnel)
  // Each side of the line is its own group (platform, posts, canopy, and the station house on its side), so the two
  // can close up to the line as it narrows (animateTraffic, STATION_FIT): the station keeps its own size on screen
  // (scale-law.js lineStationScale) while its platforms always stand at the embankment's edge. Niigata Station (big)
  // is the city's landmark, not a thing on the line: its sides stay where they are built and it keeps stationScale.
  const sides = [-1, 1].map(sd => { const side = new THREE.Group(); g.add(side); return side; });
  if (!big) { g.userData.sides = sides; g.userData.cityRail = cityRailWeight(lonOf(p.x), latOf(p.z)); }
  [-1, 1].forEach((sd, i) => {
    add(sides[i], new THREE.BoxGeometry(.13, .1, L), M(0xd8d2c6), sd * .3, .05, 0);                         // the platform
    for (let k = 0; k < 4; k++) add(sides[i], new THREE.BoxGeometry(.015, .32, .015), M(0x8a949e), sd * .3, .26, -L * .4 + k * L * .8 / 3);
    if (!big) { const c = add(sides[i], new THREE.BoxGeometry(.22, .025, L * .9), roof, sd * .3, .43, 0); c.rotation.z = -sd * .12; }
  });
  const fine = big && SIGHT_FINE_ON; // (art3 sights 12-13: Niigata Station from the asset library; ?sightfine=off: as it was)
  if (fine) { // one big shed over all tracks: a shallow silver vault on its ribs, not the two flat white boards it was
    const vault = new THREE.CylinderGeometry(1, 1, L * .95, 18, 1, true, -.62, 1.24).rotateX(-Math.PI / 2); vault.scale(.86 / (2 * Math.sin(.62)), .5, 1);
    const shed = new THREE.Mesh(vault, roofM(0xc8d0d6, { roughness: .45, metalness: .25, side: THREE.DoubleSide })); shed.position.y = .46 - .5 * Math.cos(.62); shed.castShadow = true; g.add(shed);
    for (let k = 0; k < 7; k++) add(g, new THREE.BoxGeometry(.88, .012, .012), M(0x8e979f), 0, .462, -L * .45 + k * L * .9 / 6);
  } else if (big) { add(g, new THREE.BoxGeometry(.86, .03, L * .95), roof, 0, .46, 0); add(g, new THREE.BoxGeometry(.6, .05, L * .95), M(0xeef3f6), 0, .49, 0); } // one big shed over all tracks
  // the station house beside the line: white with a glass band and a green JR stripe
  const w = big ? .45 : .26, d = big ? 1 : .5, h = big ? .36 : .26, x = .3 + .065 + w / 2 + .02;
  if (fine) { // the library's modern hall (modern.js): white panels, the glass front and canopy toward the town, lit at night; 1 unit = 100 m
    const hall = fineBuilding('modern-hall', { length: d * 100, width: w * 100, height: h * 100, glass: .55, canopy: 1, skin: 0 }, .01, 4120, ROOF_SNOW);
    hall.position.set(x, 0, 0); hall.rotation.y = -Math.PI / 2; hall.name = 'niigataStationHall'; sides[1].add(hall);
    add(sides[1], new THREE.BoxGeometry(w * .98, .02, d * .99), M(0x2e9a4a), x, h * .9, 0); // (the green JR band, kept: it says JR from afar)
  } else {
  add(sides[1], new THREE.BoxGeometry(w, h, d), M(0xf4f4f1), x, h / 2, 0);
  add(sides[1], new THREE.BoxGeometry(w + .005, h * .32, d + .005), M(0x5f7d96, { roughness: .3 }), x, h * .55, 0);
  add(sides[1], new THREE.BoxGeometry(w + .008, .025, d + .008), M(0x2e9a4a), x, h * .9, 0);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  g.name = big ? 'niigataStation' : 'shinkansenStation';
  scene.add(g); stations.push(g);
  const [cx, cz] = [p.x + Math.cos(-g.rotation.y) * x, p.z + Math.sin(-g.rotation.y) * x];
  taken.push([p.x, p.z, L * .55], [cx, cz, Math.max(w, d) * .6]); CLEAR.push([p.x, p.z, L * .6], [cx, cz, Math.max(w, d) * .6 + .08]); // houses keep off the station house too
}

// a loop round a point on the water, kept off the land: the boat circles off its harbour
function seaLoop(lon, lat) {
  const [x0, z0] = P(lon, lat);
  for (let d = .4; d < 3; d += .2) for (let a = 0; a < 12; a++) {
    const cx = x0 + Math.cos(a * Math.PI / 6) * d, cz = z0 + Math.sin(a * Math.PI / 6) * d, r = .45;
    let ok = true; for (let k = 0; k < 16 && ok; k++) ok = wet(cx + Math.cos(k * Math.PI / 8) * r * 1.4, cz + Math.sin(k * Math.PI / 8) * r * 1.1);
    if (ok) return new THREE.CatmullRomCurve3(Array.from({ length: 8 }, (_, k) => { const t = k * Math.PI / 4; return new THREE.Vector3(cx + Math.cos(t) * r * 1.2 * (1 + .2 * Math.sin(2 * t)), SEA + .02, cz + Math.sin(t) * r * .8); }), true);
  }
  return null;
}


// ---------- railway bridges: a deck under the track, girders along its sides and
// piers down into the water. One merged mesh per kind of line; each comes in with its line (transport.js SHOW) ----------
const bridges = [];
function bcol(g, c) { const col = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = col.r; a[i + 1] = col.g; a[i + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
function bpiece(list, w, h, d, x, y, z, ry, c) { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.deleteAttribute('uv'); g.rotateY(ry); g.translate(x, y, z); list.push(bcol(g, c)); }
function buildBridges() {
  const T = D.transport; if (!T) return;
  // [lines, half width of the line, girder colour, shown within]
  [[T.railways, .03, 0x8a4a3a, WITHIN.railBridgeTrunk], [T.branches || [], .026, 0x8a4a3a, WITHIN.railBridgeBranch]].forEach(([set, hw, girder, within]) => {
    const parts = [];
    set.forEach(l => {
      // walk the line in short steps; a run of steps over a river (wider than a ditch) is a bridge
      let run = [];
      const flush = () => {
        if (run.length >= 2) {
          const a = run[0], b = run[run.length - 1], ext = .05, dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) + ext * 2, ry = Math.atan2(dx, dz);
          if (L > .12) {
            const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2, y = SURF + .006;
            bpiece(parts, hw * 2.3, .014, L, cx, y - .007, cz, ry, 0xb8b4ac);                                          // deck
            [-1, 1].forEach(sd => bpiece(parts, .008, .03, L, cx + Math.cos(ry) * sd * hw * 1.15, y - .02, cz - Math.sin(ry) * sd * hw * 1.15, ry, girder)); // girders
            const n = Math.max(1, Math.round(L / .14)); for (let i = 1; i < n; i++) { const f = i / n - .5; bpiece(parts, hw * 1.6, .12, .014, cx + Math.sin(ry) * f * L, y - .08, cz + Math.cos(ry) * f * L, ry, 0xa8a49c); } // piers
          }
        }
        run = [];
      };
      for (let i = 0; i < l.length - 1; i++) {
        const [ax, az] = P(...l[i]), [bx, bz] = P(...l[i + 1]), n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / .025));
        for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; if (nearRiver(x, z, 0) && heightAtXZ(x, z) < .05) run.push({ x, z }); else flush(); }
      }
      flush();
    });
    if (!parts.length) return;
    const geo = mergeGeometries(parts); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, flatShading: true }));
    m.castShadow = m.receiveShadow = true; m.userData.within = within; m.userData.wide = true; m.name = 'bridges'; scene.add(m); bridges.push(m);
  });
}

export function buildTraffic() {
  buildBridges();
  // the place models' footprints first (their spots are fixed); then the stations, each snapped to the nearest point of a
  // Shinkansen line. Niigata is pinned to its shared source anchor; other stations retain the previous local search.
  const spotFeet = [];
  SPOTS.forEach(s => { if (!s.model) return; const b = new THREE.Box3().setFromObject(s.model), sz = b.getSize(new THREE.Vector3()); spotFeet.push([s.model.position.x, s.model.position.z, Math.max(sz.x, sz.z) / s.model.scale.x * s.k0 * .45]); });
  const lines = D.map.routes.filter(r => r.kind === 'rail').map(r => new THREE.CatmullRomCurve3(r.points.map(p => lift(p[0], p[1], SURF + .02)), false, 'catmullrom', .3)); // world.js's own curves
  STATIONS.forEach(([lon, lat, big, name]) => {
    const fixed = name === '新潟', at = fixed && D.niigataStation ? D.niigataStation.lonlat : [lon, lat];
    const [x, z] = P(...at), choice = stationPlacement(lines, x, z, spotFeet, { fixed, radius: big ? .85 : .65 });
    // In particular, do not clamp the terminus to u=.985: that moves it by 1.5% of the entire railway.
    if (choice) station(choice.curve, choice.u, !!big, name);
  });
  taken.push([...P(...(CITY_ENABLED ? CITY_ANCHORS.airport : [139.093, 37.95])), .8]);                                                     // the airport (details.js)
  taken.push(...spotFeet);
  // the jetfoil: on the Niigata–Ryotsu line, turning round where the water ends, like the ferry
  const fr = D.map.routes.find(r => r.kind !== 'rail' && Math.abs(r.points[0][0] - 139.06) < .05);
  if (fr) {
    const a = lift(...fr.points[0], SEA + .02), b = lift(...fr.points[1], SEA + .02), mid = a.clone().lerp(b, .5);
    mid.add(new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize().multiplyScalar(a.distanceTo(b) * .12)); // the ferry's own curve
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b); let u0 = 0, u1 = 1;
    const ok = u => { const p = curve.getPointAt(u); return wet(p.x, p.z); }; while (u0 < .4 && !ok(u0)) u0 += .005; while (u1 > .6 && !ok(u1)) u1 -= .005;
    const j = jetfoil(); scene.add(j); movers.push({ obj: j, curve, speed: .06, off: .3, ping: true, u0: u0 + .03, u1: u1 - .03, side: .35 });
  }
  // fishing boats off the harbours: Teradomari, Ryotsu, Ogi, Naoetsu, Iwafune, Nou, Aikawa
  [[138.758, 37.64, 0xd64a3a], [138.44, 38.085, 0x2f6fc0], [138.28, 37.81, 0x3c9a5a], [138.245, 37.18, 0x2f6fc0], [139.44, 38.2, 0xd64a3a], [137.98, 37.1, 0xe0a63a], [138.24, 38.03, 0x3c9a5a]].forEach(([lon, lat, c], i) => {
    const curve = seaLoop(lon, lat); if (!curve) return;
    const b = fishingBoat(c); scene.add(b); b.userData.within = WITHIN.fishingBoat; movers.push({ obj: b, curve, speed: .018 + (i % 3) * .004, off: i * .37, bob: .01 });
  });
  // the plane: rolls down the runway, lifts off, loops out over the sea and comes back in to land
  {
    const [ax, az] = P(...(CITY_ENABLED ? CITY_ANCHORS.airport : [139.093, 37.95])), ry = -.17, up = new THREE.Vector3(0, 1, 0), y0 = SURF + .08;
    const pts = [[-.9, 0, 0], [0, 0, 0], [.9, 0, .1], [2.4, -.3, .8], [3.6, -1.6, 1.6], [3.2, -3.8, 2.1], [0, -4.8, 2.2], [-3.2, -3.6, 1.9], [-4.4, -1.4, 1.3], [-3.6, 0, .6], [-2.1, 0, .15]]
      .map(([x, z, h]) => new THREE.Vector3(x * (CITY_ENABLED ? .65 : 1), 0, z * (CITY_ENABLED ? .65 : 1)).applyAxisAngle(up, ry).add(new THREE.Vector3(ax, y0 + h, az)));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal'), p = plane(); scene.add(p);
    movers.push({ obj: p, curve, speed: .02, off: .1, fly: true });
  }
  for (const { obj, fly } of movers) if (!fly) obj.traverse(o => { if (o.castShadow) markMovingCaster(o); });
  // ferry terminals where the boats come in (data/transit.json ports): Niigata's bigger
  Object.entries(D.transit?.ports || {}).forEach(([id, [lon, lat]]) => { const q = coastNear(lon, lat, .05); if (q) { const g = terminal(q, id === 'ngt'); if (g) g.name = 'terminal ' + id; } });
  // landmarks
  tokiMesse();
  [[138.515, 38.327], [138.531, 38.066], [138.813, 37.76], [137.86, 37.045], [139.42, 38.19]].forEach(([lon, lat]) => { const c = coastNear(lon, lat); if (c) { const g = lighthouse(c); if (g) g.name = 'lighthouse ' + lon + ',' + lat; } });
  [[139.225, 37.985, 2], [138.245, 37.185, 1]].forEach(([lon, lat, n]) => { const q = coastNear(lon, lat, .05); if (q) { const g = cranes(q, n); if (g) g.name = 'cranes ' + lon + ',' + lat; } });
  if(renderer.backend?.isWebGPUBackend&&new URLSearchParams(globalThis.location?.search||'').get('trafficrigidbatch')!=='off'){
    // These are static assemblies (the root may be scaled with zoom). Do not
    // move or rebake live movers, bridge pages, or transparent wakes here.
    for(const root of [...stations,...marks])batchTrafficParts(root,rigidTrafficParts);
  }
  if(rigidTrafficBatchSupported(renderer))for(const {obj} of movers){
    registerRigidDetail(obj,{kind:'traffic',authored:o=>rigidTrafficParts.has(o)});
  }
  if(NATIVE_TRAFFIC_REQUESTED)registerNativeTraffic(scene,{movers:movers.map(m=>m.obj),special:lineActors.length});
}

// Curves write into these targets; only copied positions and rotations survive the loop.
const p = new THREE.Vector3(), q = new THREE.Vector3(), ahead = new THREE.Vector3(), tmp = new THREE.Vector3();
// zoom tiers: lighthouses, cranes and fishing boats come in below `within` (userData), fading in place; the stations,
// Toki Messe, the jetfoil and the plane stay at every distance, so from afar Niigata reads as its station and tower
let lastT = null;
// The plane's shadow is seen (a dark plane on the fields, from Kakuda), so it keeps it. It is drawn over the saved
// static sun map like a landmark's (scene.js updateSpotShadows): each frame it moved, and scene.js puts back and draws
// again only where its shadow was and is, once that is a texel away. Before, the caster audit found it moved every 30
// frames and drew the whole 4096² map again for it.
const planeShadowAt = new THREE.Vector3();
function tier(o, zoom, dt, enabled=true) {
  const w = o.userData.within; if (!w) return;
  // each thing by its own distance from the camera, so a low view shows the near ones and not the far ones;
  // the bridges are one mesh over the whole map and go by the zoom level
  const dist = o.userData.wide ? zoom : camera.position.distanceTo(o.position);
  const cur = o.userData.fv ?? 1, to = !enabled ? 0 : dist < w ? 1 : dist > w * 1.08 ? 0 : cur;
  const v = toward(cur, to, dt, FADE);
  if (v !== cur) { o.userData.fv = v; setFade(o, v); }
}
export function animateTraffic(t, dist) {
  const dt = lastT === null ? 1 : Math.min(.1, Math.max(0, t - lastT)); lastT = t;
  const density=liveTrafficDensity();
  marks.forEach(g => tier(g, dist, dt)); bridges.forEach(b => tier(b, dist, dt));
  const k = trainScale(dist);
  let boats=0,out=0;
  movers.forEach(m => {
    const enabled=!m.bob||(boats++*.61803398875)%1<density;
    if(m.bob&&enabled)out++;
    tier(m.obj,dist,dt,enabled);
    if(!enabled&&m.obj.userData.fv===0)return;
    if (m.obj.scale.x !== k) m.obj.scale.setScalar(k);
    const raw = ((t * m.speed + m.off) % 1 + 1) % 1; let u = raw, fwd = 1;
    if (m.ping) { u = m.u0 + (m.u1 - m.u0) * (raw < .5 ? raw * 2 : 2 - raw * 2); fwd = raw < .5 ? 1 : -1; }
    m.curve.getPointAt(u, p);
    m.curve.getPointAt(m.curve.closed ? (u + .003) % 1 : THREE.MathUtils.clamp(u + .003 * fwd, 0, 1), q);
    if (m.ping && m.side) { tmp.set(q.z - p.z, 0, p.x - q.x).normalize().multiplyScalar(m.side * fwd); p.add(tmp); q.add(tmp); } // keeps to its own side of the ferry's line
    m.obj.position.copy(p); if (m.bob) m.obj.position.y += Math.sin(t * 2 + m.off * 9) * m.bob * k;
    if (m.fly) { // the plane leans into its turns and points along its climb
      m.obj.lookAt(q); m.curve.getPointAt((u + .02) % 1, ahead);
      const turn = ((ahead.x - q.x) * (q.z - p.z) - (ahead.z - q.z) * (q.x - p.x)) * 40;
      m.obj.rotateZ(THREE.MathUtils.clamp(turn, -.5, .5));
      if (!m.obj.position.equals(planeShadowAt)) { planeShadowAt.copy(m.obj.position); spotShadowChanged(m.obj, SPOT_MOVED); }
    } else m.obj.lookAt(q.x, m.obj.position.y, q.z);
  });
  fishing.boats=boats; fishing.out=out;
  const s = SHRINK.value;
  marks.forEach(g => {
    const origin = cityLandmarkOrigin(g);
    const local = cityProportionWeight(origin.x, origin.z);
    const v = fittedScale(s * g.userData.k, g.userData.cityScaleMax) * (1 + (CITY_VIEW.landmarkScale - 1) * local);
    if (g.scale.x !== v) g.scale.setScalar(v);
  });
  const kc = stationScale(dist), kl = lineStationScale(dist), kr = railScale(dist);
  stations.forEach(g => {
    const origin = cityLandmarkOrigin(g);
    const local = cityProportionWeight(origin.x, origin.z);
    const v = (g.userData.sides ? kl : kc) * (1 + (CITY_VIEW.landmarkScale - 1) * local);
    if (g.scale.x !== v) g.scale.setScalar(v);
    if (!g.userData.sides) return;
    // the platforms' inner edges (at STATION_FIT.inner in the station's own units) come in to the embankment's edge
    const rail = kr + (CITY_RAIL_SCALE - kr) * (g.userData.cityRail || 0);
    const shift = Math.min(0, STATION_FIT.line * rail / v - STATION_FIT.inner);
    g.userData.sides.forEach((side, i) => { const x = (i ? 1 : -1) * shift; if (side.position.x !== x) side.position.x = x; });
  });
}
