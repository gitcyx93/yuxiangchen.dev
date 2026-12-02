// Niigata city: keep the transport/river skeleton fixed, grow neighbourhoods
// around its actual footprints, not round empty circles. No per-frame repacking.
import * as THREE from 'three';
import { railScale } from './scale-law.js';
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
  visibleUntil, houseShrink, stationScale, citySpotGrow, fittedScale, clamp, CITY_RAIL_SCALE, cityRailWeight } from './city-layout.js';
import { NIIGATA_REGION, registerCityRegion } from './city-regions.js';
import { FURUMACHI_ON, furumachiHouses, inFurumachi } from './furumachi.js';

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
function footprint(g, scaleAt, name = g?.name) {
  if (!g || !nearCity(g.position.x, g.position.z)) return;
  const box = localBounds(g); if (!box) return;
  const maximum = g.userData.cityScaleMax;
  feet.push({ name, x: g.position.x, z: g.position.z, a: g.rotation.y, box,
    scaleAt: d => fittedScale(scaleAt(d), maximum) });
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
function addRoad(points, width, grow = () => 1, street = false) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (!nearCity((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
    roads.push({ a, b, width, grow, street });
  }
}
export function prepareCity() {
  if (!CITY_ENABLED || !G100.city) return;
  feet.length = roads.length = homes.length = 0;
  for (const s of SPOTS) if (s.cityModel) {
    fitSymbol(s.model, s.k0 * .65, s.id === 'piabandai');
    footprint(s.model, d => s.k0 * citySpotGrow(d), s.id);
  }
  const traffic = trafficItems();
  for (const g of traffic.marks) if (nearCity(g.position.x, g.position.z)) {
    fitSymbol(g, g.userData.k);
    footprint(g, d => houseShrink(d) * g.userData.k);
  }
  for (const g of traffic.stations) footprint(g, stationScale);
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
  // 古町: the houses its close-up scene stands for (furumachi.js), in the place of the city's own there
  if (FURUMACHI_ON) {
    for (let i = homes.length - 1; i >= 0; i--) if (inFurumachi(homes[i].x, homes[i].z, homes[i].r ?? .03)) homes.splice(i, 1);
    for (const it of furumachiHouses(HOUSE_FOOTPRINTS, heightAtXZ(...P(139.04285, 37.92225)))) {
      const house = houseEnvelope(it); house.cityRegion = 0; /* (not merged into the city's far roof blocks: each stays the house its scene stands on) */ house.cityLimit = Math.max(4.5, visibleUntil(blockers(house.x, house.z, house.r, house), CORE_NEAR)); homes.push(house);
    }
  }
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
  const collisions = visible.filter(h => blockers(h.x, h.z, h.r, h)(distance));
  const wet = visible.filter(h => !dryHouse(h));
  const groups = Object.fromEntries(['station','bandai','furumachi','waterfront','residential']
    .map(id => [id, homes.filter(h => h.district === id).length]));
  return { enabled: ready, houses: homes.length, visible: visible.length, groups, collisions: collisions.length,
    regionalHouses: NIIGATA_REGION.houses.length, roofBlocks: NIIGATA_REGION.blocks.length, regionView: NIIGATA_REGION.view,
    infill: homes.filter(h => h.infill).length,
    frontage: homes.filter(h => h.frontage).length,
    byType: Object.fromEntries([...new Set(homes.map(h => h.type))].map(type => [type, homes.filter(h => h.type === type).length])),
    waterOverlap: wet.length, fixedAnchors: feet.filter(f => ['niigataStation','tokiMesse','piabandai','bandaiBridge'].includes(f.name))
      .map(f => ({ name: f.name, lonlat: [lonOf(f.x), latOf(f.z)] })),
    symbols: SPOTS.filter(s => s.cityModel).map(s => ({ id: s.id, fit: s.model.userData.cityXZ, scale: s.model.scale.toArray() })).concat(trafficItems().marks.filter(g => nearCity(g.position.x,g.position.z)).map(g => ({ id: g.name, fit:g.userData.cityXZ, scale:g.scale.toArray() }))) };
}
