// Niigata city: keep the transport/river skeleton fixed, grow neighbourhoods
// around its actual footprints, not round empty circles. No per-frame repacking.
import * as THREE from 'three';
import { railScale, closeViewWeight, closeViewProportions } from './scale-law.js';
import { hallScale } from './sights/city-hall.js';
import { P, lonOf, latOf, scene, SURF } from './scene.js';
import { D, SPOTS } from './data.js';
import { G100 } from './lu100.js';
import { onLand } from './world.js';
import { heightAtXZ } from './relief.js';
import { trafficItems } from './traffic.js';
import { HOUSE_FOOTPRINTS } from './house-footprints.js';
import { seedFor } from './random.js';
import { VIEW } from './render-policy.js';
import { CITY_ENABLED, CITY_GRID, inCity, inCityCore, inBounds, rectDistance, segmentDistance, segmentRectDistance,
  visibleUntil, houseShrink, stationScale, lineStationScale, citySpotGrow, fittedScale, clamp, CITY_RAIL_SCALE, cityRailWeight } from './city-layout.js';
import { NIIGATA_REGION, registerCityRegion } from './city-regions.js';
import { DEFAULT_WIDTH } from './road-network.js';
import { pilotScale } from './mountain.js'; // (used only while placing, after both modules have loaded)

const feet = [], roads = [], homes = [];
let ready = false;
const nearCity = (x, z) => inCity(lonOf(x), latOf(z));
export const cityReplaces = (x, z) => ready && (inCityCore(lonOf(x), latOf(z)) || inBounds(lonOf(x), latOf(z), [139.09,139.133,37.942,37.969]));
function localBounds(g) {
  g.updateMatrixWorld(true);
  const inverse = g.matrixWorld.clone().invert(), box = new THREE.Box3();
  g.traverse(o => {
    if (!o.isMesh) return;
    for (let p = o; p && p !== g; p = p.parent) if (p.userData.anim) return;
    o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(o.matrixWorld)));
  });
  return box.isEmpty() ? null : [box.min.x, box.min.z, box.max.x, box.max.z];
}
// Up close the station, the tower and the villa settle to a smaller size (scale-law.js closeViewProportions; traffic.js and
// spotmodels.js draw them so); the halls keep their own (hallScale).
const closeSize = d => closeViewProportions(closeViewWeight(d)).landmarkScale;
function footprint(g, scaleAt, name = g?.name, settles = false) {
  if (!g || !nearCity(g.position.x, g.position.z)) return;
  const box = localBounds(g); if (!box) return;
  const maximum = g.userData.cityScaleMax;
  feet.push({ name, solid: solidFoot(g, box), x: g.position.x, z: g.position.z, a: g.rotation.y, box,
    scaleAt: d => fittedScale(scaleAt(d), maximum),
    drawnAt: d => fittedScale(scaleAt(d), maximum) * (settles ? closeSize(d) : 1) });
}
// Fit the symbol inside its bank without changing its proportions or its anchor.
// Icons can still show the full model. Geometry, shadows and hit targets share the root scale.
function fitSymbol(g, scale, turnable = false) {
  const box = localBounds(g); if (!box) return 1;
  let ca = Math.cos(g.rotation.y), sa = Math.sin(g.rotation.y);
  const fits = k => {
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const u = (box[0] + (box[2] - box[0]) * i / 8) * scale * k;
      const v = (box[1] + (box[3] - box[1]) * j / 8) * scale * k;
      const x = g.position.x + ca * u + sa * v, z = g.position.z - sa * u + ca * v;
      if (G100.city.water(x, z) > .47 || !onLand(lonOf(x), latOf(z))) return false;
    }
    return true;
  };
  const start = g.rotation.y;
  let best = { k: 0, angle: start };
  for (let i = 0; i < (turnable ? 12 : 1); i++) {
    const angle = start + i * Math.PI / 12;
    ca = Math.cos(angle); sa = Math.sin(angle);
    let k = 1;
    while (k > .08 && !fits(k)) k *= .9;
    if (k > best.k) best = { k, angle };
  }
  const k = best.k; g.rotation.y = best.angle;
  g.userData.cityXZ = k; // retained in the agent report as the fit ratio
  g.userData.cityScaleMax = scale * k;
  return k;
}
function addRoad(points, width, grow, street = false) {
  // (drawn: half the line as roads.js and the tracks draw it; `width` also keeps the older passes' wide verge)
  const drawn = grow ? null : width * .55; grow ??= () => 1;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (!nearCity((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
    roads.push({ a, b, width, grow, street, drawn });
  }
}
export function prepareCity() {
  if (!CITY_ENABLED || !G100.city) return;
  feet.length = roads.length = homes.length = 0;
  for (const s of SPOTS) if (s.cityModel) {
    const plot = s.model.userData.hallPlot;
    fitSymbol(s.model, plot?.town ?? s.k0 * .65, s.id === 'piabandai');
    footprint(s.model, d => plot ? hallScale(s.model, d) : s.k0 * citySpotGrow(d), s.id);
  } else if (s.fine?.id === 'saito_villa') footprint(s.model, d => s.k0 * citySpotGrow(d), s.id, true);
  const traffic = trafficItems();
  for (const g of traffic.marks) if (nearCity(g.position.x, g.position.z)) {
    fitSymbol(g, g.userData.k);
    footprint(g, d => houseShrink(d) * g.userData.k, g.name, true);
  }
  for (const g of traffic.stations) footprint(g, g.userData.sides ? lineStationScale : stationScale, g.name, true);
  const airport = scene.getObjectByName('niigataAirport');
  if (airport) { // pieces rather than an airport-sized circle: runway, apron and terminal
    const root = airport.position.clone();
    airport.updateMatrixWorld(true);
    for (const child of airport.children) if (child.isMesh && child.geometry.boundingBox?.min.y !== Infinity) {
      const b = new THREE.Box3().setFromObject(child);
      feet.push({ name: 'airport-part', x: root.x, z: root.z, a: 0,
        box: [b.min.x - root.x, b.min.z - root.z, b.max.x - root.x, b.max.z - root.z], scaleAt: () => 1 });
    }
  }
  footprint(scene.getObjectByName('bandaiBridge'), () => 1);
  const T = D.transport;
  for (const [key, w] of [['roads', .03], ['expressways', .05], ['railways', .026], ['branches', .022]])
    for (const pts of T?.[key] || []) addRoad(pts.map(p => P(...p)), w, undefined, key === 'roads');
  for (const r of D.map.routes.filter(r => r.kind === 'rail')) {
    const curve = new THREE.CatmullRomCurve3(r.points.map(p => { const [x, z] = P(...p); return new THREE.Vector3(x, 0, z); }), false, 'catmullrom', .3);
    const points = curve.getSpacedPoints(2400);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], weight = cityRailWeight(lonOf((a.x + b.x) / 2), latOf((a.z + b.z) / 2));
      addRoad([[a.x, a.z], [b.x, b.z]], .44 * .7, d => (1 - weight) * railScale(d) + weight * CITY_RAIL_SCALE);
    }
  }
  ready = true;
}
function blockers(x, z, radius, house) {
  // Preselect once per house; the visibility search then evaluates only its nearby obstacles.
  const f = feet.filter(q => rectDistance(x, z, q, q.scaleAt(85)) < radius + .018);
  const r = roads.map(q => [q, segmentDistance(x, z, q.a, q.b)])
    .filter(([q, d]) => d < q.width * q.grow(85) + radius + .008);
  if (house) {
    const box = { x, z, a: house.a, box: [-house.halfWidth, -house.halfDepth, house.halfWidth, house.halfDepth] };
    const padded = { ...house, halfWidth: house.halfWidth + .006, halfDepth: house.halfDepth + .006 };
    const roadGaps = r.map(([road]) => [road, segmentRectDistance(road.a, road.b, box)]);
    return d => f.some(q => {
      const scale = q.scaleAt(d), ca = Math.cos(q.a), sa = Math.sin(q.a);
      const u = (q.box[0] + q.box[2]) * scale / 2, v = (q.box[1] + q.box[3]) * scale / 2;
      return housesOverlap(padded, { x: q.x + ca * u + sa * v, z: q.z - sa * u + ca * v, a: q.a,
        halfWidth: (q.box[2] - q.box[0]) * scale / 2, halfDepth: (q.box[3] - q.box[1]) * scale / 2 });
    }) || roadGaps.some(([q, gap]) => gap < q.width * q.grow(d) + .005);
  }
  return d => f.some(q => rectDistance(x, z, q, q.scaleAt(d)) < radius + .018)
    || r.some(([q, distance]) => distance < q.width * q.grow(d) + radius + .008);
}
function houseEnvelope(it) {
  const f = HOUSE_FOOTPRINTS[it.type];
  return { ...it, cityRegion: inCityCore(lonOf(it.x), latOf(it.z)) ? 1 : 0,
    halfWidth: f.halfWidth * it.s, halfDepth: f.halfDepth * it.s };
}
function housesOverlap(a, b) {
  const axes = it => [[Math.cos(it.a), -Math.sin(it.a)], [Math.sin(it.a), Math.cos(it.a)]];
  const aa = axes(a), bb = axes(b), dx = b.x - a.x, dz = b.z - a.z;
  const reach = (it, basis, axis) => it.halfWidth * Math.abs(basis[0][0] * axis[0] + basis[0][1] * axis[1])
    + it.halfDepth * Math.abs(basis[1][0] * axis[0] + basis[1][1] * axis[1]);
  return [...aa, ...bb].every(axis => Math.abs(dx * axis[0] + dz * axis[1])
    < reach(a, aa, axis) + reach(b, bb, axis) - 1e-9);
}
function dryHouse(house) {
  const ca = Math.cos(house.a), sa = Math.sin(house.a);
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const u = house.halfWidth * i / 2, v = house.halfDepth * j / 2;
    const x = house.x + u * ca + v * sa, z = house.z - u * sa + v * ca;
    if (G100.city.water(x, z) > .47 || !onLand(lonOf(x), latOf(z))) return false;
  }
  return true;
}
function fitCityHouse(it, type = it.type) {
  const house = houseEnvelope({ ...it, type });
  if (homes.some(other => other !== it && housesOverlap(house, other))) return null;
  if (!dryHouse(house)) return null;
  house.r = Math.hypot(house.halfWidth, house.halfDepth);
  house.cityLimit = visibleUntil(blockers(house.x, house.z, house.r, house));
  const shownAtTownView = Math.min(it.cityLimit, VIEW.minDistance / .85);
  if (house.cityLimit < 7.1 || house.cityLimit < shownAtTownView) return null;
  house.roof = ['office', 'apartment'].includes(type) ? 'flat' : type === 'warehouse' ? 'blue'
    : house.roof === 'flat' ? HOUSE_FOOTPRINTS[type].roof : house.roof;
  return house;
}
const DISTRICT_MODELS = {
  station: ['shop', 'office', 'corner', 'apartment'],
  bandai: ['office', 'shop', 'corner', 'apartment'],
  furumachi: ['shop', 'apartment', 'corner', 'office'],
  waterfront: ['warehouse', 'shop', 'rowhouse'],
  residential: ['rowhouse', 'civic', 'shop']
};
function districtHouse(it) {
  const choices = DISTRICT_MODELS[it.district], start = seedFor('city-model', it.x, it.z) % choices.length;
  for (let i = 0; i < choices.length; i++) {
    const house = fitCityHouse(it, choices[(start + i) % choices.length]);
    if (house) return house;
  }
  return null;
}
// A house of the core is kept if it fits from this zoom level inward: the roads and railways drawn wider from afar
// take their room as the view pulls back, and the houses beside them sink away (it was 7.1: only houses that fit
// from afar were built, and the middle stayed bare up close).
const CORE_NEAR = 2.6;
// The centre close up (2026-12-23): the passes above keep houses apart by their full catalogue size, but houses.js
// draws them here at pilotScale (.7), so half of the ground between them lay bare and the centre read as a village
// under a far view full of towers. The passes above also leave each place its whole bounding box and each road three
// times its drawn width. This last pass leaves every house above where it is and puts more of the same
// types, at the sizes they already have here, into what is still open, measured as
// drawn: a road by its own width (road-network.js), a place by the ground its model really covers (solidFoot). Rows follow the city's
// grid with a lane every DENSE.lane; `heat` is 1 at Niigata station and falls off away from it and from the other
// clusters: it sets how many lots are built, how many of those are offices and flats, and how tall those stand.
// (the owner, the same day) No kitchen gardens, bare lawns or little car parks in the core: their plots are given up
// first and built on, and one that no building fits grows trees. The groves, walled gardens and one pocket park in
// four stay.
const GIVEN_UP = h => h.cityRegion && (['plot', 'yard', 'parking'].includes(h.type) || (h.type === 'pocket' && seedFor('city-park', h.x, h.z) % 4 !== 0));
const DENSE = Object.freeze({ step: .016, lane: .2, laneWidth: .022, gap: .003, reach: 1.25, open: .15, verge: .004, solid: 48,
  apron: .018, square: { out: .19, radius: .05 } }); // round the station: a strip on every side, and its square toward 万代橋
const DENSE_SIZES = { office: [.38, .03], apartment: [.34, .03], corner: [.36, .14], shop: [.36, .14], rowhouse: [.38, .06] };
// The ground a model covers, as a raster of its own box (DENSE.solid cells along the longer side, one cell of margin):
// (rect, scale) → whether a house stands on it. The things that move are left out, as in localBounds.
// Taken with the box, in prepareCity: a place's model changes later (its close-up arrives, its parts move), and the
// houses must stand the same at every start.
function solidFoot(g, [x0, z0, x1, z1]) {
  const cell = Math.max(x1 - x0, z1 - z0) / DENSE.solid, a = g.rotation.y, ox = g.position.x, oz = g.position.z;
  const cols = Math.ceil((x1 - x0) / cell) + 3, rows = Math.ceil((z1 - z0) / cell) + 3, hit = new Uint8Array(cols * rows), full = new Uint8Array(cols * rows);
  const mark = (x, z) => { const c = Math.floor((x - x0) / cell) + 1, r = Math.floor((z - z0) / cell) + 1;
    if (c >= 0 && c < cols && r >= 0 && r < rows) hit[r * cols + c] = 1; };
  g.updateMatrixWorld(true);
  const inverse = g.matrixWorld.clone().invert(), m = new THREE.Matrix4(), one = new THREE.Matrix4(), v = [0, 1, 2].map(() => new THREE.Vector3());
  g.traverse(o => {
    if (!o.isMesh) return;
    for (let p = o; p && p !== g; p = p.parent) if (p.userData.anim) return;
    const at = o.geometry.attributes.position, index = o.geometry.index, n = index ? index.count : at.count;
    for (let k = 0; k < (o.isInstancedMesh ? o.count : 1); k++) {
      m.copy(inverse).multiply(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(k, one); m.multiply(one); }
      for (let t = 0; t + 2 < n; t += 3) {
        v.forEach((p, i) => p.fromBufferAttribute(at, index ? index.getX(t + i) : t + i).applyMatrix4(m));
        const [a, b, c] = v, steps = Math.max(1, Math.min(200, Math.ceil(Math.max(Math.hypot(b.x - a.x, b.z - a.z), Math.hypot(c.x - a.x, c.z - a.z), Math.hypot(c.x - b.x, c.z - b.z)) / cell)));
        for (let i = 0; i <= steps; i++) for (let j = 0; i + j <= steps; j++) mark(a.x + ((b.x - a.x) * i + (c.x - a.x) * j) / steps, a.z + ((b.z - a.z) * i + (c.z - a.z) * j) / steps);
      }
    }
  });
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (hit[r * cols + c])
    for (let j = Math.max(0, r - 1); j <= Math.min(rows - 1, r + 1); j++) for (let i = Math.max(0, c - 1); i <= Math.min(cols - 1, c + 1); i++) full[j * cols + i] = 1;
  const ca = Math.cos(a), sa = Math.sin(a);
  return (rect, scale) => {
    const far = Math.hypot(rect.halfWidth, rect.halfDepth) / scale + 2 * cell, ex = (rect.x - ox) / scale, ez = (rect.z - oz) / scale;
    const eu = ex * ca - ez * sa, ev = ex * sa + ez * ca;
    if (eu < x0 - far || eu > x1 + far || ev < z0 - far || ev > z1 + far) return false;
    const c = Math.cos(rect.a), s = Math.sin(rect.a), pace = cell * scale, nu = Math.ceil(2 * rect.halfWidth / pace), nv = Math.ceil(2 * rect.halfDepth / pace);
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const p = rect.halfWidth * (2 * i / nu - 1), q = rect.halfDepth * (2 * j / nv - 1), dx = rect.x + p * c + q * s - ox, dz = rect.z - p * s + q * c - oz;
      const col = Math.floor(((dx * ca - dz * sa) / scale - x0) / cell) + 1, row = Math.floor(((dx * sa + dz * ca) / scale - z0) / cell) + 1;
      if (col >= 0 && col < cols && row >= 0 && row < rows && full[row * cols + col]) return true;
    }
    return false;
  };
}
let denseBlocked = null;
function fillCityCentre(cx, cz, districtAt) {
  const { step, lane, laneWidth, gap, reach, open } = DENSE, ca = Math.cos(CITY_GRID.angle), sa = Math.sin(CITY_GRID.angle);
  const [sx, sz] = P(139.063, 37.912), CELL = .2, cells = new Map(), around = new Map();
  const drawn = it => { const f = HOUSE_FOOTPRINTS[it.type], k = it.s * pilotScale(it.x, it.z, 'house');
    return { x: it.x, z: it.z, a: it.a, halfWidth: f.halfWidth * k + gap, halfDepth: f.halfDepth * k + gap }; };
  const cellOf = v => Math.floor(v / CELL), keep = rect => { const key = cellOf(rect.x) + ',' + cellOf(rect.z);
    (cells.get(key) || cells.set(key, []).get(key)).push(rect); };
  const taken = rect => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++)
    if (cells.get((cellOf(rect.x) + i) + ',' + (cellOf(rect.z) + j))?.some(other => housesOverlap(rect, other))) return true; return false; };
  // the roads and places that can touch a house in a cell, found once a cell
  const nearby = (x, z) => { const i = cellOf(x), j = cellOf(z), key = i + ',' + j; let near = around.get(key);
    if (!near) { const mx = (i + .5) * CELL, mz = (j + .5) * CELL, r = CELL * .71 + .1;
      around.set(key, near = { feet: feet.filter(f => rectDistance(mx, mz, f, f.scaleAt(85)) < r),
        roads: streets.filter(q => segmentDistance(mx, mz, q.a, q.b) < q.width * q.grow(85) + r) }); }
    return near; };
  // the streets as the map draws them, the local ones too
  const streets = roads.slice();
  for (const f of D.transport?.roadFeatures || []) { const points = f.points.map(p => P(...p)), half = DEFAULT_WIDTH[f.kind] ?? DEFAULT_WIDTH.national;
    for (let i = 1; i < points.length; i++) if (nearCity(points[i][0], points[i][1])) streets.push({ a: points[i - 1], b: points[i], width: half, grow: () => 1, drawn: half }); }
  const station = feet.find(f => f.name === 'niigataStation'), bridge = feet.find(f => f.name === 'bandaiBridge');
  let square = null;
  if (station && bridge) { const dx = bridge.x - station.x, dz = bridge.z - station.z, k = DENSE.square.out / Math.hypot(dx, dz); square = [station.x + dx * k, station.z + dz * k]; }
  const blocked = (rect, near) => {
    const box = { x: rect.x, z: rect.z, a: rect.a, box: [-rect.halfWidth, -rect.halfDepth, rect.halfWidth, rect.halfDepth] }, r = Math.hypot(rect.halfWidth, rect.halfDepth);
    const gaps = near.roads.map(q => [q, segmentRectDistance(q.a, q.b, box)]);
    const wide = { ...rect, halfWidth: rect.halfWidth + DENSE.apron, halfDepth: rect.halfDepth + DENSE.apron };
    const inSquare = square && rectDistance(...square, box) < DENSE.square.radius;
    return d => inSquare || gaps.some(([q, space]) => space < (q.drawn ?? q.width * q.grow(d)) + DENSE.verge)
      || near.feet.some(f => f.solid ? f.solid(f === station ? wide : rect, f.drawnAt(d)) : rectDistance(rect.x, rect.z, f, f.scaleAt(d)) < r + .01);
  };
  denseBlocked = h => blocked(drawn(h), nearby(h.x, h.z)); // (cityReport)
  const sites = homes.filter(GIVEN_UP), kept = homes.filter(h => !GIVEN_UP(h));
  homes.length = 0; homes.push(...kept); homes.forEach(h => keep(drawn(h)));
  const heatAt = (x, z) => { const district = districtAt(x, z), w = Math.max(0, district.weight);
    return { heat: Math.max(clamp(1 - Math.hypot(x - sx, z - sz) / reach, 0, 1), w * .8), id: w > 0 ? district.d.id : 'residential' }; };
  // one building about (x, z), the first type that fits; angle: the way its lot lies
  const build = (x, z, y, angle, seed) => {
    const { heat, id } = heatAt(x, z), roll = (seed % 1009) / 1009, size = (seed % 211) / 211, tall = (seed % 307) / 307;
    const block = .2 + .65 * heat, first = roll < block * .55 ? 'office' : roll < block ? 'apartment' : roll < block + (1 - block) * .5 ? 'shop' : 'corner';
    for (const type of new Set([first, 'apartment', 'corner', 'shop', 'rowhouse'])) {
      const [s0, s1] = DENSE_SIZES[type], midrise = type === 'office' || type === 'apartment';
      const it = { type, x, y, z, s: s0 + s1 * size, a: angle + (seed % 4) * Math.PI / 2,
        sy: midrise ? 1 + heat * (.2 + tall * .6) : 1, // (within the heights the blocks above have)
        roof: midrise ? 'flat' : HOUSE_FOOTPRINTS[type].roof, district: id };
      const rect = drawn(it); if (taken(rect)) continue;
      const stands = blocked(rect, nearby(x, z)); if (stands(CORE_NEAR) || !dryHouse(rect)) continue;
      homes.push({ ...it, r: Math.hypot(rect.halfWidth, rect.halfDepth), cityLimit: visibleUntil(stands, CORE_NEAR), cityRegion: 1,
        halfWidth: rect.halfWidth, halfDepth: rect.halfDepth, infill: true, dense: true });
      keep(rect); return true;
    }
    return false;
  };
  // the plots given up: on the spot, else a little beside it
  for (const h of sites) { const seed = seedFor('city-given-up', h.x, h.z);
    for (let n = 0; n < 9; n++) { const turn = (n + seed % 8) * Math.PI / 4, out = n ? .016 : 0, x = h.x + Math.cos(turn) * out, z = h.z + Math.sin(turn) * out;
      if (build(x, z, heightAtXZ(x, z), CITY_GRID.angle, seed + n)) break; } }
  const lot = v => ((v % lane) + lane) % lane, NARROWEST = .0168; // half the depth of the narrowest building, as drawn with its gap
  const filled = (x, z) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++)
    for (const q of cells.get((cellOf(x) + i) + ',' + (cellOf(z) + j)) || []) { const dx = x - q.x, dz = z - q.z, c = Math.cos(q.a), s = Math.sin(q.a);
      if (Math.abs(dx * c - dz * s) < q.halfWidth + NARROWEST * .7 && Math.abs(dx * s + dz * c) < q.halfDepth + NARROWEST * .7) return true; } return false; };
  for (let j = -120; j <= 120; j++) for (let i = -140; i <= 140; i++) {
    const u = i * step, v = j * step, x = cx + ca * u + sa * v, z = cz - sa * u + ca * v;
    if (lot(u) < laneWidth || lot(v) < laneWidth) continue;
    if (!inCityCore(lonOf(x), latOf(z)) || ![5, 6, 7].includes(G100.city.classAt(x, z)) || filled(x, z)) continue; // (6, 7: a road's or railway's 100 m square; the line itself is kept clear below)
    const y = heightAtXZ(x, z); if (y > .25) continue;
    // open lots are whole ones, three steps wide, so what is left free is a yard and not a thinner row
    if (seedFor('city-dense-lot', Math.floor(i / 3), Math.floor(j / 3)) % 1000 >= 1000 * (1 - open * (1 - heatAt(x, z).heat))) continue;
    build(x, z, y, CITY_GRID.angle, seedFor('city-dense', i, j));
  }
  // what is left of a given-up plot: trees, not bare ground
  for (const h of sites) { const f = HOUSE_FOOTPRINTS.trees, green = { ...h, type: 'trees', roof: 'slate', s: .8, sy: 1, halfWidth: f.halfWidth * .8, halfDepth: f.halfDepth * .8, r: Math.hypot(f.halfWidth, f.halfDepth) * .8 };
    const rect = drawn(green); if (!taken(rect)) { homes.push(green); keep(rect); } }
}
export function cityBlocks() {
  if (!ready) return [];
  let seed = 1162026;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const [cx, cz] = P(...CITY_GRID.at), ca = Math.cos(CITY_GRID.angle), sa = Math.sin(CITY_GRID.angle), step = CITY_GRID.step;
  const districts = [
    // After the aerial photographs (reference branch, docs/visual-references/real-photos): Niigata is a carpet of low
    // houses with three compact clusters of blocks about ten floors high, Furumachi on the island the largest, Bandai
    // and the station across the river, and one or two real towers. `high` is the share of plots carrying a block at a
    // cluster's very middle; it falls off to nothing at the cluster's edge.
    { id: 'station', at: P(139.063, 37.912), radius: .5, high: .7 },
    { id: 'bandai', at: P(139.055, 37.916), radius: .45, high: .75 },
    { id: 'furumachi', at: P(139.043, 37.923), radius: .55, high: .8 },
    { id: 'waterfront', at: P(139.062, 37.931), radius: .37, high: .08 }
  ];
  const districtAt = (x, z) => districts.map(d => ({ d, weight: 1 - Math.hypot(x - d.at[0], z - d.at[1]) / d.radius }))
    .sort((a, b) => b.weight - a.weight)[0];
  homes.length = 0;
  const infill = [];
  for (let j = -92; j <= 92; j++) for (let i = -105; i <= 105; i++) {
    const jitter = rnd(), mix = rnd(), height = rnd(), colour = rnd(); // stable slots, not render-frame randomness
    const wasStreet = (i + 400) % 4 === 0 || (j + 400) % 5 === 0;
    // (off the lattice by up to a third of a plot, and turned a little: streets of houses, not a parade)
    const wobble = seedFor('city-wobble', i, j), u = i * step + ((wobble % 97) / 97 - .5) * step * .6, v = j * step + ((wobble % 89) / 89 - .5) * step * .6, x = cx + ca * u + sa * v, z = cz - sa * u + ca * v;
    if (!cityReplaces(x, z) || G100.city.classAt(x, z) !== 5 || !onLand(lonOf(x), latOf(z))) continue;
    // Keep actual parks, transport land and waterfront aprons. This is infill only on source built land.
    const district = districtAt(x, z);
    const w = Math.max(0, district.weight), high = Math.sqrt(w) * district.d.high;
    // one plot in six of the houses is a piece of the neighbourhood (house-models.js), as in the towns
    const pieceRoll = seedFor('city-piece', i, j) % 100, piece = pieceRoll < 5 ? 'parking' : pieceRoll < 8 ? 'konbini' : pieceRoll < 13 ? 'garden' : pieceRoll < 15 ? 'grove' : pieceRoll < 17 ? 'roadside' : null;
    const type = mix < high * .48 ? 'office' : mix < high * .88 ? 'apartment' : piece || (mix < .72 ? 'town' : 'home');
    const midrise = type === 'office' || type === 'apartment';
    const s = type === 'office' ? .38 + jitter * .03 : type === 'apartment' ? .34 + jitter * .03 : piece === type ? .5 : .36 + jitter * .16; // sized to the plots, so neighbours do not push each other out
    const form = HOUSE_FOOTPRINTS[type], radius = Math.hypot(form.halfWidth, form.halfDepth) * s;
    const y = heightAtXZ(x, z); if (y > .25) continue;
    const house = houseEnvelope({ type, x, y, z, a: CITY_GRID.angle + (colour < .5 ? 0 : Math.PI) + ((wobble % 61) / 61 - .5) * .5, s,
      sy: midrise ? (height > .96 && w > .6 ? 1.9 : 1.05 + high * (.15 + height * .55)) : 1, // a block is about ten floors; one plot in twenty-five at a cluster's heart is a tower
      roof: midrise || ['parking', 'konbini', 'roadside'].includes(type) ? 'flat' : colour < .66 ? 'slate' : colour < .9 ? 'blue' : 'red', // grey and dark blue roofs, few red (the photographs)
      r: radius, district: w > 0 ? district.d.id : 'residential' });
    let placed = house;
    const fits = h => { if (!dryHouse(h) || homes.some(other => housesOverlap(h, other))) return false; h.cityLimit = visibleUntil(blockers(h.x, h.z, h.r, h), CORE_NEAR); return h.cityLimit >= CORE_NEAR; };
    if (!fits(house)) {
      // no house fits this plot: it is a pocket park, a kitchen garden, a small car park or a clump of trees instead
      const fill = ['trees', 'plot', 'pocket', 'yard'][wobble % 4], f = HOUSE_FOOTPRINTS[fill], fs = .8;
      placed = houseEnvelope({ type: fill, x, y, z, a: CITY_GRID.angle + ((wobble % 61) / 61 - .5) * 1.2, s: fs, sy: 1, roof: fill === 'yard' ? 'flat' : 'slate',
        r: Math.hypot(f.halfWidth, f.halfDepth) * fs, district: 'residential' });
      if (!fits(placed)) continue;
    }
    (wasStreet && placed === house ? infill : homes).push(placed);
  }
  // Keep the established anchors and scale. A larger model uses the space around
  // that anchor when it is available; the existing building remains otherwise.
  for (const house of homes) if (seedFor('city-variety', house.x, house.z) % 3 === 0) {
    const replacement = districtHouse(house);
    if (replacement) Object.assign(house, replacement);
  }
  // The real road network already leaves its own corridors. Revisit the old
  // empty grid rows only after the original buildings have kept their places.
  for (const house of infill) {
    const added = districtHouse(house) || fitCityHouse(house);
    if (added) homes.push({ ...added, infill: true });
  }
  // Add the remaining pockets from the actual streets, with fronts facing the
  // road. The established houses keep their own positions, sizes and turns.
  for (const road of roads) {
    if (!road.street) continue;
    const dx = road.b[0] - road.a[0], dz = road.b[1] - road.a[1], length = Math.hypot(dx, dz);
    if (length < .018) continue;
    const nx = -dz / length, nz = dx / length, count = Math.max(1, Math.ceil(length / .14));
    for (let i = 0; i < count; i++) for (const side of [-1, 1]) {
      const seed = seedFor('city-frontage', ...road.a, ...road.b, i, side);
      const t = (i + .35 + (seed % 251) / 1000) / count;
      const rx = road.a[0] + dx * t, rz = road.a[1] + dz * t;
      const district = districtAt(rx, rz), id = district.weight > 0 ? district.d.id : 'residential';
      const choices = DISTRICT_MODELS[id], start = seed % choices.length, s = .66 + (seed % 97) / 970;
      for (let k = 0; k < choices.length; k++) {
        const type = choices[(start + k) % choices.length], f = HOUSE_FOOTPRINTS[type];
        const r = Math.hypot(f.halfWidth, f.halfDepth) * s, offset = road.width + r + .012;
        const x = rx + nx * side * offset, z = rz + nz * side * offset;
        if (!cityReplaces(x, z) || G100.city.classAt(x, z) !== 5) continue;
        const y = heightAtXZ(x, z); if (y > .25) continue;
        const house = fitCityHouse({ type, x, y, z, a: Math.atan2(-nx * side, -nz * side), s, sy: 1,
          roof: f.roof, r, cityLimit: 1e5, district: id });
        if (!house) continue;
        homes.push({ ...house, infill: true, frontage: true }); break;
      }
    }
  }
  fillCityCentre(cx, cz, districtAt);
  registerCityRegion(homes.filter(h => h.cityRegion), {
    origin: [cx, cz], angle: CITY_GRID.angle, surface: SURF,
    focus: { x: cx, y: SURF + heightAtXZ(cx, cz), z: cz }, accepts: acceptsRoofBlock
  });
  return homes;
}

function acceptsRoofBlock(block) {
  const radius = Math.hypot(block.width, block.depth) / 2;
  const nearbyFeet = feet.filter(f => rectDistance(block.x, block.z, f, f.scaleAt(85)) < radius + .018);
  const nearbyRoads = roads.filter(r => segmentDistance(block.x, block.z, r.a, r.b) < radius + r.width * r.grow(85) + .008);
  const ca = Math.cos(block.a), sa = Math.sin(block.a);
  const nx = Math.max(2, Math.ceil(block.width / .025)), nz = Math.max(2, Math.ceil(block.depth / .025));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const u = block.width * (i / nx - .5), v = block.depth * (j / nz - .5);
    const x = block.x + ca * u + sa * v, z = block.z - sa * u + ca * v;
    if (G100.city.water(x, z) > .47 || !onLand(lonOf(x), latOf(z))) return false;
    if (nearbyFeet.some(f => rectDistance(x, z, f, f.scaleAt(85)) < .008)) return false;
    if (nearbyRoads.some(r => segmentDistance(x, z, r.a, r.b) < r.width * r.grow(85) + .004)) return false;
  }
  return true;
}
export const cityHouses = () => homes;
// Agent-only diagnostics: useful at any view without adding a visible panel.
export function cityReport(distance = 9) {
  const visible = homes.filter(h => h.cityLimit > distance);
  const collisions = visible.filter(h => (h.dense ? denseBlocked(h) : blockers(h.x, h.z, h.r, h))(distance));
  const wet = visible.filter(h => !dryHouse(h));
  const groups = Object.fromEntries(['station','bandai','furumachi','waterfront','residential']
    .map(id => [id, homes.filter(h => h.district === id).length]));
  return { enabled: ready, houses: homes.length, visible: visible.length, groups, collisions: collisions.length,
    regionalHouses: NIIGATA_REGION.houses.length, roofBlocks: NIIGATA_REGION.blocks.length, regionView: NIIGATA_REGION.view,
    infill: homes.filter(h => h.infill).length,
    frontage: homes.filter(h => h.frontage).length,
    dense: homes.filter(h => h.dense).length,
    byType: Object.fromEntries([...new Set(homes.map(h => h.type))].map(type => [type, homes.filter(h => h.type === type).length])),
    waterOverlap: wet.length, fixedAnchors: feet.filter(f => ['niigataStation','tokiMesse','piabandai','bandaiBridge'].includes(f.name))
      .map(f => ({ name: f.name, lonlat: [lonOf(f.x), latOf(f.z)] })),
    symbols: SPOTS.filter(s => s.cityModel).map(s => ({ id: s.id, fit: s.model.userData.cityXZ, scale: s.model.scale.toArray() })).concat(trafficItems().marks.filter(g => nearCity(g.position.x,g.position.z)).map(g => ({ id: g.name, fit:g.userData.cityXZ, scale:g.scale.toArray() }))) };
}
