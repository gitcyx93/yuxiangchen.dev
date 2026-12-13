// Railway lines, stations and transport visibility. Roads use the shared road network
// in roads.js; rails keep their existing terrain ribbons and train animation.
import * as THREE from 'three';
import { LITE } from './quality.js';
import { networkTrainScale } from './scale-law.js';
import { WITHIN } from './show-law.js';
import { indexForestRoad, indexForestRoadFootprint } from './forest-road.js';
import { scene, P, SURF } from './scene.js';
import { D } from './data.js';
import { heightAtXZ } from './relief.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildRoads, updateRoads } from './roads.js';
export { getRoadPaths, roadReport } from './roads.js';

// camera distance: starting to show, fully shown
export const SHOW = { trunk: WITHIN.railTrunk, branch: WITHIN.railBranch, road: WITHIN.roadLegacy, station: WITHIN.hubStation };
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
    tierGroups[tier].add(m);
  }
}
// a two-car local train: white body, a green band and an orange one below the windows
function trainCar() {
  const g = new THREE.BoxGeometry(.5, .13, .13).toNonIndexed(); g.translate(0, .065, 0);
  const pos = g.attributes.position, col = [];
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); const c = y > .085 && y < .1 ? [.2, .62, .36] : y > .06 && y <= .085 ? [.93, .55, .2] : [.96, .96, .95]; col.push(...c); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
const carGeo = trainCar(), carMat = { trunk: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, transparent: true, opacity: 0 }) };
carMat.branch = carMat.trunk.clone(); tierMats.trunk.push(carMat.trunk); tierMats.branch.push(carMat.branch);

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
tierMats.station.push(stationMat);

// Reserve the road-bed footprint and rail cells before placing houses, trees and fields.
const cells = new Set();
export const onTransport = (x, z) => cells.has(Math.round(x * 16) + ',' + Math.round(z * 16));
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
  buildLocalTrains();
}
function buildHubStations(T) {
  // stations, each beside its platform and turned along the track
  const st = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  (T.stations || []).forEach(s => {
    if (!isHub(s.n) || shinStop().has(s.n)) return; // Shinkansen stops have their own station model (models-v2, js/traffic.js); only the name here
    const [x, z] = P(...s.at), [x2, z2] = P(s.at[0] + Math.cos(s.a) / .79 * 1e-3, s.at[1] + Math.sin(s.a) * 1e-3), h = heightAtXZ(x, z);
    m.compose(new THREE.Vector3(x, SURF + h, z), q.setFromAxisAngle(up, -Math.atan2(z2 - z, x2 - x)), one.setScalar(1.4));
    st.push(stationGeo.clone().applyMatrix4(m));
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
      const cars = [new THREE.Mesh(carGeo, carMat[tier]), new THREE.Mesh(carGeo, carMat[tier])];
      cars.forEach(c => { c.castShadow = true; tierGroups[tier].add(c); });
      trains.push({ cars, curve, L, tier, off: Math.random(), speed: .35 / L * (.8 + Math.random() * .4) });
    }
  }));
  console.info('transport:', lines.road.length, 'expressway stretches,', lines.rail.length, '+', lines.branch.length, 'railway stretches,', trains.length, 'trains');
}

const p = new THREE.Vector3(), q = new THREE.Vector3();
// while a route is shown (js/route.js) the other lines step back so the highlight stands out (user 11-05); eased
let dimTo = 0, dim = 0;
export const dimTransport = on => { dimTo = on ? 1 : 0; };
// the trip tool (js/route.js) lights the lines up instead, at every distance: "you can go along these" (user 11-06)
let glowTo = 0, glow = 0;
export const glowTransport = k => { glowTo = k; };
export function updateTransport(t, dist) {
  const o = {};
  dim += (dimTo - dim) * .12; const keep = 1 - .72 * dim;
  glow += (glowTo - glow) * .15;
  updateRoads({ dim, highlight: glow });
  for (const tier in SHOW) {
    o[tier] = 1 - THREE.MathUtils.smoothstep(dist, SHOW[tier][1], SHOW[tier][0]);
    if (tier !== 'station') o[tier] = Math.max(o[tier], glow * (tier === 'road' ? .6 : .95));
    tierGroups[tier].visible = o[tier] > .01;
    tierMats[tier].forEach(m => { m.opacity = o[tier] * keep; m.visible = tierGroups[tier].visible; });
  }
  if (o.trunk <= .01) return;
  const k = networkTrainScale(dist); // drawn bigger from afar like the houses, but never longer than a row of them
  trains.forEach(tr => {
    if (o[tr.tier] <= .01) return;
    const raw = ((t * tr.speed + tr.off) % 1 + 1) % 1, u0 = raw < .5 ? raw * 2 : 2 - raw * 2, dir = raw < .5 ? 1 : -1;
    tr.cars.forEach((c, i) => {
      const u = Math.min(.998, Math.max(.002, u0 - dir * i * .55 * k / tr.L));
      tr.curve.getPointAt(u, p); tr.curve.getPointAt(Math.min(.999, Math.max(.001, u + .003 * dir)), q);
      c.scale.setScalar(k); c.position.copy(p); c.position.y += .014; c.lookAt(q.x, c.position.y, q.z); c.rotateY(Math.PI / 2);
    });
  });
}
