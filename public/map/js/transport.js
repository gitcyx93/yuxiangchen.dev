// Railway lines, stations and transport visibility. Roads use the shared road network
// in roads.js; rails keep their existing terrain ribbons and train animation.
import * as THREE from 'three';
import { registerRailColour, railColourBatchSupported } from './three-rail-colour-batch.js';
import { LITE } from './quality.js';
import { ART } from './art.js';
import { networkTrainScale } from './scale-law.js';
import { WITHIN } from './show-law.js';
import { indexForestRoad, indexForestRoadFootprint } from './forest-road.js';
import { scene, camera, renderer, P, SURF, hemi, mapDistanceHaze, markMovingCaster } from './scene.js';
import { D } from './data.js';
import { heightAtXZ } from './relief.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildRoads, updateRoads, roadWinter } from './roads.js';
import { readRouteLight } from './route-look.js';
import { registerNativeRoutes } from './native-map/routes.js';
import { writeRouteStyle } from './native-map/route-pack.js';
import { RAIL_PAINT, makeRailMaterial, paintRails, updateRailPaint } from './rail-paint.js';
import { DAY_UNIFORMS } from './daytime.js';
import { ROOF_SNOW } from './kit.js';
import { nearModelNodes } from './map-material-nodes.js';
export { getRoadPaths, roadReport } from './roads.js';

// camera distance: starting to show, fully shown
export const SHOW = { trunk: WITHIN.railTrunk, branch: WITHIN.railBranch, road: WITHIN.roadLegacy, station: WITHIN.hubStation };
// the trains on them keep the range the lines had before the lines were kept from afar (show-law.js railTrunk): from
// afar the railway is a thin line, without its riders
const TRAINS_SHOW = { trunk: [70, 45], branch: [45, 28] };
export const STATION_NAME = { trunk: WITHIN.stationNameTrunk, local: WITHIN.stationNameLocal }; // a big station's name shows inside this distance
// only the big stations are on the map (user 11-05): Shinkansen stops and where lines meet (data/network-meta.json, from
// tools/build_network.py); the small ones show only along a route you look up (js/route.js)
let shin = null;
const shinStop = () => shin || (shin = new Set(D['network-meta']?.shinStops || []));
export const isHub = name => !D['network-meta'] || (D['network-meta'].hubs || []).some(h => h[0] === name);
const lines = { road: [], rail: [], branch: [], nat: [] }, trains = [];
// Keep nearby static strips together without turning the whole prefecture into one uncullable mesh.
const LINE_TILE = 4;
const tierGroups = Object.fromEntries(Object.keys(SHOW).map(tier => {
  const g = new THREE.Group(); g.name = 'transport-' + tier; g.visible = false;
  // Geometry is already in map/world coordinates and these identity groups never move.
  g.matrixAutoUpdate = g.matrixWorldAutoUpdate = false;
  return [tier, g];
}));
const mats = {
  rail: new THREE.MeshStandardMaterial({ color: 0x48433e, roughness: .9, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
  railBed: new THREE.MeshStandardMaterial({ color: 0xcbc3b2, roughness: 1, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
};
const tierMats = { trunk: Object.values(mats), branch: [], road: [], station: [] };
mats.branch = mats.rail.clone(); mats.branchBed = mats.railBed.clone(); tierMats.branch.push(mats.branch, mats.branchBed);

// Sample the source line along the terrain, skipping only shared Shinkansen segments.
function runsOf(pts, skip, STEP = .05) {
  const out = []; let run = [];
  const flush = () => { if (run.length >= 2) out.push(run); run = []; };
  const append = (p, depth = 0) => {
    const a = run[run.length - 1];
    if (a && depth < 3) {
      const x = (a.x + p.x) / 2, z = (a.z + p.z) / 2, y = SURF + heightAtXZ(x, z);
      // An extra sample at a terrain crease keeps a short strip from cutting through the hill.
      if (Math.abs(y - (a.y + p.y) / 2) > .006) {
        append(new THREE.Vector3(x, y, z), depth + 1); append(p, depth + 1); return;
      }
    }
    run.push(p);
  };
  const sample = (x, z) => {
    if (skip(x, z)) { flush(); return; }
    const prev = run[run.length - 1];
    if (!prev || prev.x !== x || prev.z !== z) append(new THREE.Vector3(x, SURF + heightAtXZ(x, z), z));
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = P(...pts[i]), [bx, bz] = P(...pts[i + 1]), n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / STEP));
    for (let k = 0; k < n; k++) {
      sample(ax + (bx - ax) * k / n, az + (bz - az) * k / n);
    }
  }
  if (pts.length) sample(...P(...pts[pts.length - 1]));
  flush(); return out;
}
// Sample both edges and the centre so the uphill edge stays on the visible terrain.
function ribbon(run, w, y) {
  const pos = [], idx = [], roadCoord = [];
  let along = 0;
  run.forEach((p, i) => {
    if (i) along += Math.hypot(p.x - run[i - 1].x, p.z - run[i - 1].z);
    const a = run[Math.max(0, i - 1)], b = run[Math.min(run.length - 1, i + 1)];
    let nx = -(b.z - a.z), nz = b.x - a.x; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    for (const side of [1, 0, -1]) {
      const x = p.x + nx * w * side, z = p.z + nz * w * side;
      pos.push(x, SURF + heightAtXZ(x, z) + y, z);
      roadCoord.push(side, along);
    }
    if (i) for (let j = 0; j < 2; j++) { const k = (i - 1) * 3 + j; idx.push(k, k + 3, k + 1, k + 1, k + 3, k + 4); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRoadCoord', new THREE.Float32BufferAttribute(roadCoord, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
// (rail-paint.js) on WebGPU a line's runs are painted into the ground instead of the two raised ribbons
const railPainted = () => RAIL_PAINT.on && renderer.isWebGPURenderer && !renderer.backend?.isWebGLBackend;
let railPaintedNow = false;
function addLineBatches(runs, tier, name, layers) {
  const tiles = new Map();
  for (const run of runs) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of run) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
    // Use the same centreline tile for the bed and its surface; keep each ribbon intact, including its normals.
    const key = Math.floor((minX + maxX) / (2 * LINE_TILE)) + ',' + Math.floor((minZ + maxZ) / (2 * LINE_TILE));
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push(run);
  }
  if (railPainted()) {
    const material = makeRailMaterial(); tierMats[tier].push(material);
    paintRails(tierGroups[tier], tiles.values(), { tier, material, heightAt: heightAtXZ, baseY: SURF });
    railPaintedNow = true; return;
  }
  for (const runs of tiles.values()) for (const [mat, w, y] of layers) {
    const pieces = runs.map(run => ribbon(run, w, y));
    const g = pieces.length === 1 ? pieces[0] : mergeGeometries(pieces);
    if (pieces.length > 1) pieces.forEach(piece => piece.dispose());
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = name;
    // Fading strips do not write depth. Order their physical lifts explicitly so a tile's sort centre cannot
    // put the wide bed over the narrower surface (also keep the higher expressway above roads/railways).
    m.renderOrder = 2 + y;
    m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false;
    const root=tierGroups[tier];root.add(m);
    if(railColourBatchSupported(renderer))registerRailColour(m,root);
  }
}
// A two-car local train (redo-road 4). Before, a white .5 × .13 × .13 box: its bands were coloured by vertex height,
// but a box has vertices only at its top and bottom, so it came out all white, twice as wide as the track and three
// and a half times as long as wide, a white brick on the painted railway and the brightest thing in a night view.
//   proportion: about 6 to 1 long to wide (a real car is about 20 m by 3 m), as wide as the ballast is (at the nearest
//     zoom, networkTrainScale .12, .1 → .012 map units against a branch line's .018 bed), a little taller than wide
//   colours from the design language's game tokens (.pdl/game/tokens.json): the body a light silver, snow #F4F5F2 half
//     way to the far mountains' blue-grey #7E92A4 (#B9C3CB: not white, so it is not brighter than the snow and the
//     white walls; cool, as steel is — a warm grey, snow half way to stone #C1C0BA, read beige under the afternoon sun,
//     12-16); the roof a step darker, stone #8D8A82 half way to the mountains (#868E93); a dark window band, char #121010 a quarter way to the mountain's blue-grey
//     #7E92A4 (#2D3035); under the windows a thin line colour, the trunk lines cloth-blue #4F7FA8 and the branch lines
//     the orange trim #C8683C — the tokens' two small accents, both apart from the green fields and the grey bed, where
//     the greens (pine, leaf) would sink into the paddies
//   at night the windows show the houses' lamp (assets/core/look.js houseShade.lamp) at a little over half its strength,
//     with the lights (DAY_UNIFORMS.uLights), and the silver body takes the night's dark like the land
const CAR = { long: .6, wide: .1, high: .11, gap: .62,
  // the bands up the side, in the car's height: [from, to, what]
  bands: [[0, .05, 'body'], [.05, .06, 'line'], [.06, .09, 'glass'], [.09, .1, 'body'], [.1, .11, 'roof']],
  colour: { body: 0xb9c3cb, roof: 0x868e93, glass: 0x2d3035, line: { trunk: 0x4f7fa8, branch: 0xc8683c } },
  lamp: [1, .58, .22], glow: .6 };
function trainCar(tier) {
  const g = new THREE.BoxGeometry(CAR.long, CAR.high, CAR.wide, 1, Math.round(CAR.high / .01), 1).toNonIndexed(); g.translate(0, CAR.high / 2, 0);
  g.deleteAttribute('uv');
  const pos = g.attributes.position.array, nor = g.attributes.normal.array, body = { p: [], n: [], c: [] }, glass = { p: [], n: [], c: [] };
  const tint = k => new THREE.Color(k === 'line' ? CAR.colour.line[tier] : CAR.colour[k]);
  for (let t = 0; t < pos.length; t += 9) {
    const y = (pos[t + 1] + pos[t + 4] + pos[t + 7]) / 3, up = nor[t + 1];
    const kind = up > .5 ? 'roof' : up < -.5 ? 'body' : CAR.bands.find(([a, b]) => y >= a && y < b + 1e-6)?.[2] ?? 'body';
    const to = kind === 'glass' ? glass : body, c = tint(kind);
    for (let v = 0; v < 9; v += 3) { to.p.push(pos[t + v], pos[t + v + 1], pos[t + v + 2]); to.n.push(nor[t + v], nor[t + v + 1], nor[t + v + 2]); to.c.push(c.r, c.g, c.b); }
  }
  const out = new THREE.BufferGeometry(), all = k => [...body[k], ...glass[k]];
  out.setAttribute('position', new THREE.Float32BufferAttribute(all('p'), 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(all('n'), 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(all('c'), 3));
  out.addGroup(0, body.p.length / 3, 0); out.addGroup(body.p.length / 3, glass.p.length / 3, 1);
  return out;
}
const carGeo = { trunk: trainCar('trunk'), branch: trainCar('branch') }, carMat = {};
for (const tier of ['trunk', 'branch']) {
  carMat[tier] = [new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, transparent: true, opacity: 0 }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3, transparent: true, opacity: 0, emissive: 0x000000 })];
  tierMats[tier].push(...carMat[tier]);
}

// a small station: a long platform beside the track with a little canopy, and a white station house with a red roof
function box(w, h, d, x, y, z, c) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y + h / 2, z); g.deleteAttribute('uv');
  const col = new THREE.Color(c), a = []; for (let i = 0; i < g.attributes.position.count; i++) a.push(col.r, col.g, col.b);
  g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); return g;
}
function gable(w, d, y, rise, x, z, c) {
  const W = w / 2, D = d / 2, v = [[-W, y, -D], [W, y, -D], [W, y, D], [-W, y, D], [-W, y + rise, 0], [W, y + rise, 0]].map(([a, b, e]) => [a + x, b, e + z]);
  const t = [3, 2, 5, 3, 5, 4, 1, 0, 4, 1, 4, 5, 0, 3, 4, 2, 1, 5], pos = [];
  t.forEach(i => pos.push(...v[i]));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0), 3));
  const col = new THREE.Color(c), a = []; for (let i = 0; i < pos.length / 3; i++) a.push(col.r, col.g, col.b);
  g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); return g;
}
const stationGeo = (() => {
  const g = mergeGeometries([
    box(.34, .012, .04, 0, 0, .045, 0xc4bfb5),                   // platform
    box(.2, .004, .03, 0, .042, .045, 0x5e6c78),                 // canopy roof
    ...[-.08, 0, .08].map(x => box(.006, .042, .006, x, .012, .045, 0x8d8a84)),
    box(.11, .045, .06, -.02, 0, .11, 0xf4f1e8),                 // station house
    gable(.124, .074, .045, .03, -.02, .11, 0xa9503a),
  ]); g.computeVertexNormals(); return g;
})();
const stationMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, flatShading: true, transparent: true, opacity: 0 });
// the winter's snow on its roofs and platform, as on the houses; a little of the red roof shows through (it says station)
stationMat.onBeforeCompile = sh => { nearModelNodes(sh, .85); sh.uniforms.uRoofSnow = ROOF_SNOW; };
stationMat.customProgramCacheKey = () => 'transport-station';
tierMats.station.push(stationMat);

// Reserve the road-bed footprint and rail cells before placing houses, trees and fields.
const cells = new Set();
export const onTransport = (x, z) => cells.has(Math.round(x * 16) + ',' + Math.round(z * 16));
// how far the nearest drawn station house is (the hub stations below), map units: for what must stand clear of the house itself
const hubAt = [];
export const hubStationDistance = (x, z) => hubAt.reduce((d, [sx, sz]) => Math.min(d, Math.hypot(x - sx, z - sz)), Infinity);
export function buildTransport(nearShinkansen) {
  const T = D.transport; if (!T) return;
  Object.values(tierGroups).forEach(g => scene.add(g));
  if (LITE) {
    // A terrain-following centreline per source segment, batched by layer. No junction solving, road beds or train curves.
    overviewLines(T.roadFeatures?.filter(f => f.structure !== 'tunnel').map(f => f.points) ?? [...(T.expressways || []), ...(T.roads || [])], 'road', 0xd5b289);
    overviewLines(T.railways, 'trunk', 0x675e55);
    overviewLines(T.branches || [], 'branch', 0x837972);
  } else buildNetworkLayers(T, nearShinkansen);
  buildHubStations(T);
}
function overviewLines(paths, tier, color) {
  const pos = [];
  for (const path of paths) {
    let last;
    for (const pair of path) {
      const [x,z] = P(...pair), point = [x, SURF + heightAtXZ(x,z) + .018, z];
      if (last) pos.push(...last, ...point); last = point;
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  const m = new THREE.LineBasicMaterial({ color, transparent:true, depthWrite:false });
  tierMats[tier].push(m); tierGroups[tier].add(new THREE.LineSegments(g,m));
}
function buildNetworkLayers(T, nearShinkansen) {
  const roads = buildRoads({ onFootprint: indexForestRoadFootprint });
  // Extract rails before road reservation enters onTransport: nearShinkansen also
  // checks those cells, and crossings must not be mistaken for duplicate tracks.
  T.railways.forEach(l => lines.rail.push(...runsOf(l, nearShinkansen)));
  (T.branches || []).forEach(l => lines.branch.push(...runsOf(l, nearShinkansen)));
  for (const route of roads.routes) {
    const target = route.kind === 'expressway' ? lines.road : lines.nat;
    const visible = route.points.filter(p => p.structure !== 'tunnel');
    target.push(visible);
    for (const p of visible) {
      const width = Math.max(p.halfWidth ?? route.halfWidth, .25 * (p.targetHalfWidth ?? route.halfWidth));
      for (const side of [-2.05, -1, 1, 2.05]) {
        cells.add(Math.round((p.x + p.nx * width * side) * 16) + ',' + Math.round((p.z + p.nz * width * side) * 16));
      }
    }
  }
  [...lines.road, ...lines.rail, ...lines.branch, ...lines.nat].forEach(run => run.forEach(p => cells.add(Math.round(p.x * 16) + ',' + Math.round(p.z * 16))));
  indexForestRoad(lines.rail, .026); indexForestRoad(lines.branch, .022);
  addLineBatches(lines.rail, 'trunk', 'railway', [[mats.railBed, .026, .01], [mats.rail, .012, .014]]);
  addLineBatches(lines.branch, 'branch', 'railway', [[mats.branchBed, .022, .01], [mats.branch, .01, .014]]);
  installNativeRails('trunk');installNativeRails('branch');
  buildLocalTrains();
}
// Keep Three alpha blending on partially faded rails. Only full-opacity
// static ribbons (not stations, animated trains, or lite lines) are eligible.
function installNativeRails(tier){
  const root=tierGroups[tier],members=root.children.filter(mesh=>mesh.name==='railway');
  registerNativeRoutes(scene,`rail-${tier}`,{
    ordinary:()=>root.visible&&members.some(m=>m.material.opacity!==1)?'rail-alpha-blend':null,
    readAir:out=>readRouteLight(out,hemi,scene.fog,mapDistanceHaze),
    candidates:()=>({rejected:{},rows:members.map(mesh=>{
      const {geometry,material}=mesh,{position,normal}=geometry.attributes;
      return {mesh,position,normal,count:position.count,bias:material.polygonOffsetUnits,rail:true,
        pieces:[{indices:geometry.index.array,bounds:geometry.boundingSphere}],
        valid:()=>mesh.parent===root&&root.parent===scene&&mesh.geometry===geometry&&mesh.material===material,
        enabled:()=>scene.visible&&root.visible&&mesh.visible&&material.visible&&(mesh.layers.mask&1)!==0,
        style:(out,at)=>writeRouteStyle(out,at,material.color),
      };
    })}),
  });
}
function buildHubStations(T) {
  // stations, each beside its platform and turned along the track
  const st = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  (T.stations || []).forEach(s => {
    if (!isHub(s.n) || shinStop().has(s.n)) return; // Shinkansen stops have their own station model (models-v2, js/traffic.js); only the name here
    const [x, z] = P(...s.at), [x2, z2] = P(s.at[0] + Math.cos(s.a) / .79 * 1e-3, s.at[1] + Math.sin(s.a) * 1e-3), h = heightAtXZ(x, z);
    m.compose(new THREE.Vector3(x, SURF + h, z), q.setFromAxisAngle(up, -Math.atan2(z2 - z, x2 - x)), one.setScalar(1.4));
    st.push(stationGeo.clone().applyMatrix4(m)); hubAt.push([x, z]);
    if (ART.model) {
      // Register the actual turned platform and building, not just the rail centreline.
      for (const [cx,cz,w,d] of [[0,.045,.18,.027],[-.02,.11,.065,.04]]) {
        indexForestRoadFootprint([[-w,-d],[w,-d],[w,d],[-w,d]].map(([a,b])=>new THREE.Vector3(cx+a,0,cz+b).applyMatrix4(m)));
      }
    }
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) cells.add((Math.round(x * 16) + i) + ',' + (Math.round(z * 16) + j)); // houses keep off it
  });
  if (st.length) { const sm = new THREE.Mesh(mergeGeometries(st), stationMat); sm.castShadow = sm.receiveShadow = true; sm.name = 'stations'; sm.matrixAutoUpdate = sm.matrixWorldAutoUpdate = false; tierGroups.station.add(sm); }
}
function buildLocalTrains() {
  // trains: one every ~6 units of line, running at their own pace, back and forth along each stretch
  [['trunk', lines.rail], ['branch', lines.branch]].forEach(([tier, rs]) => rs.forEach(run => {
    const curve = new THREE.CatmullRomCurve3(run, false, 'centripetal'), L = curve.getLength();
    if (L < 1.5) return;
    for (let i = 0; i < 1 + Math.floor(L / 6); i++) {
      const cars = [new THREE.Mesh(carGeo[tier], carMat[tier]), new THREE.Mesh(carGeo[tier], carMat[tier])];
      cars.forEach(c => { c.castShadow = true; markMovingCaster(c); tierGroups[tier].add(c); });
      trains.push({ cars, curve, L, tier, off: Math.random(), speed: .35 / L * (.8 + Math.random() * .4) });
    }
  }));
  console.info('transport:', lines.road.length, 'expressway stretches,', lines.rail.length, '+', lines.branch.length, 'railway stretches,', trains.length, 'trains');
}

const p = new THREE.Vector3(), q = new THREE.Vector3(), tierOpacity = {};
// while a route is shown (js/route.js) the other lines step back so the highlight stands out (user 11-05); eased
let dimTo = 0, dim = 0;
export const dimTransport = on => { dimTo = on ? 1 : 0; };
// the trip tool (js/route.js) lights the lines up instead, at every distance: "you can go along these" (user 11-06)
let glowTo = 0, glow = 0;
export const glowTransport = k => { glowTo = k; };
export function updateTransport(t, dist) {
  const o = tierOpacity;
  dim += (dimTo - dim) * .12; const keep = 1 - .72 * dim;
  glow += (glowTo - glow) * .15;
  updateRoads({ dim, highlight: glow });
  if (railPaintedNow) updateRailPaint(camera, { winter: roadWinter(), height: renderer.domElement?.clientHeight || globalThis.innerHeight || 800 });
  for (const tier in SHOW) {
    o[tier] = 1 - THREE.MathUtils.smoothstep(dist, SHOW[tier][1], SHOW[tier][0]);
    if (tier !== 'station') o[tier] = Math.max(o[tier], glow * (tier === 'road' ? .6 : .95));
    const visible = o[tier] > .01, opacity = o[tier] * keep;
    tierGroups[tier].visible = visible;
    for (const m of tierMats[tier]) { m.opacity = opacity; m.visible = visible; }
  }
  if (o.trunk <= .01) return;
  const k = networkTrainScale(dist); // drawn bigger from afar like the houses, but never longer than a row of them
  const lit = DAY_UNIFORMS.uLights.value * CAR.glow; // the windows' lamp at night (CAR)
  for (const tier of ['trunk', 'branch']) carMat[tier][1].emissive.setRGB(CAR.lamp[0] * lit, CAR.lamp[1] * lit, CAR.lamp[2] * lit);
  for (const tr of trains) {
    const riding = 1 - THREE.MathUtils.smoothstep(dist, TRAINS_SHOW[tr.tier][1], TRAINS_SHOW[tr.tier][0]) > .01 || glow > .01;
    for (const c of tr.cars) c.visible = riding;
    if (o[tr.tier] <= .01 || !riding) continue;
    const raw = ((t * tr.speed + tr.off) % 1 + 1) % 1, u0 = raw < .5 ? raw * 2 : 2 - raw * 2, dir = raw < .5 ? 1 : -1;
    for (let i = 0; i < tr.cars.length; i++) {
      const c = tr.cars[i];
      const u = Math.min(.998, Math.max(.002, u0 - dir * i * CAR.gap * k / tr.L));
      tr.curve.getPointAt(u, p); tr.curve.getPointAt(Math.min(.999, Math.max(.001, u + .003 * dir)), q);
      c.scale.setScalar(k); c.position.copy(p); c.position.y += railPaintedNow ? RAIL_PAINT.lift : .014; c.lookAt(q.x, c.position.y, q.z); c.rotateY(Math.PI / 2); // (on the painted bed, or on the old ribbon's top)
    }
  }
}
