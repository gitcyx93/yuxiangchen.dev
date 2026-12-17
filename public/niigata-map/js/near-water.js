import { riverEdgeNodes, bankPlantNodes } from './near-nature-nodes.js';
// The water's edge close up (near-site.js): along rivers, streams, channels and lakes the bank gets a shoreline as the
// camera comes close, anywhere on the map. The ground keeps painting the water itself (ground.js, water-map.js); this
// adds what stands on and along its edge, laid square by square round the view and taken away behind it, at the
// distances of the close-up houses, so from afar nothing changes.
//   · the shoreline: a pale band of shallow water inside the edge, a thin bright line where it laps, wet dark earth
//     just outside. Drawn on the same signed distance the ground draws the water with (waterSD), so the two agree.
//   · reeds (ヨシ) standing in the shallows and tall grass on the bank, in loose stands with gaps between them;
//   · stones at the waterline, half in the water: a few on an open bank, a close row where a road or a paddy runs
//     along the water (the stone edging of a channel), boulders in a mountain stream;
//   · willows (near-flora.js) here and there on a lowland bank, leaning over the water.
// Reeds and willows take the season's colour and sway with the map's wind. ?nearwater=off leaves the banks as before.
// Not in the middle of Niigata city: its water is drawn from its own raster (city-water.js), with quays for banks.
import * as THREE from 'three';
import { scene, controls, SURF, lonOf, latOf } from './scene.js';
import { setFade } from './fade.js';
import { heightAtXZ } from './relief.js';
import { NEAR_ENABLED, NEAR } from './near-site.js';
import { sceneWeight } from './near-scenes.js';
import { waterSD, CELL as WATER_CELL } from './water-map.js';
import { G100 } from './lu100.js';
import { HOUSES_DRAWN, HOUSE_FOOTPRINTS } from './houses.js';
import { PARCELS } from './fields.js';
import { getRoadPaths } from './roads.js';
import { railDistance, nearRail, onRail, nearSpot, onLand, landAt } from './world.js';
import { cleared } from './details.js';
import { rngFor } from './random.js';
import { nameLayer } from './far-layers.js';
import { smooth } from './scale-law.js';
import { SEASON_GLSL, seasonUniforms, seasonPalette, WIND_GLSL, windUniforms } from './season-blend.js';
import { willowForms, FLORA_U, rng } from './near-flora.js';

export const NEAR_WATER = Object.freeze({
  enabled: NEAR_ENABLED && new URLSearchParams(globalThis.location?.search || '').get('nearwater') !== 'off',
  cell: .6, reach: 1.1, edge: .35,   // as near-ground.js: squares of `cell` within `reach` of where the camera looks
  step: .006,                        // the grid the shoreline is drawn on and the plants are sown on, map units
  shallow: .014, wet: .007,          // the pale band inside the edge, the dark earth outside it
  reeds: [-.0045, .0035], grass: [.0035, .013], stones: [-.0028, .0026], willow: [.008, .026], // where each stands: distance from the edge, + on land
  clear: { road: .005, lined: .015, house: .006, rail: .03 } // kept free round each; `lined`: a road or paddy this near makes the bank a stone edge
});
const W = NEAR_WATER, CELL = W.cell, U = FLORA_U;
// broad soft patches, the same everywhere on the map: where the reeds stand thick
const wave = (x, z) => .5 + .25 * (Math.sin(x * 61 + 2 * Math.sin(z * 37)) + Math.sin(z * 53 - 1.7 * Math.sin(x * 29 + 1)));

// ---------- materials ----------
// colour by the season where the thing stands; sway: how far the wind moves what is free to move (uv.y)
function seasonal(material, colours, key, sway = 0, blades = false) {
  const palette = { value: seasonPalette(material, colours) };
  material.onBeforeCompile = sh => {
    bankPlantNodes(sh,'uTint',sway);
    Object.assign(sh.uniforms, seasonUniforms, windUniforms, { uTint: palette });
    sh.vertexShader = `varying vec4 vTintSeason;\n${SEASON_GLSL}\n${WIND_GLSL}\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec4 tintAt = vec4( position, 1. );
    #ifdef USE_INSTANCING
      tintAt = instanceMatrix * tintAt;
    #endif
    vec3 tintPlace = ( modelMatrix * tintAt ).xyz; vTintSeason = seasonAt( tintPlace );
    #ifdef USE_INSTANCING
      vec2 tintRoot = ( modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. ) ).xz;
    #else
      vec2 tintRoot = tintPlace.xz;
    #endif
    vec2 push = uWindDir * ( windSway( tintRoot ) * .7 + uWind * .3 * sin( uWindT * 2.3 + tintRoot.x * 410. + tintRoot.y * 370. + position.y * 40. ) ) * uv.y * ${sway.toFixed(4)};
    #ifdef USE_INSTANCING
      push = ( vec4( push.x, 0., push.y, 0. ) * instanceMatrix ).xz / dot( instanceMatrix[0].xyz, instanceMatrix[0].xyz );
    #endif
    transformed.xz += push; }`);
    sh.fragmentShader = `varying vec4 vTintSeason; uniform vec3 uTint[4];\n${SEASON_GLSL}\n` + sh.fragmentShader
      .replace('#include <color_fragment>', 'diffuseColor.rgb = seasonMix( uTint, vTintSeason );\n#include <color_fragment>');
    if (blades) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', 'normal = normalize( vNormal );\n#include <normal_fragment_maps>'); // (both sides of a blade take the light alike)
  };
  material.customProgramCacheKey = () => key; return material;
}
const MATS = {};
function materials() {
  if (MATS.reed) return MATS;
  // reeds: fresh in spring, deep green in summer, straw from autumn and standing pale through the winter
  MATS.reed = seasonal(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), [0xa6d468, 0x86bb55, 0xd0b96a, 0xdccfa8], 'near-water-reed', .012, true);
  MATS.stone = seasonal(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 }), [0xb9b6a8, 0xb3b3a4, 0xbbb2a2, 0xe2e6e8], 'near-water-stone');
  MATS.bark = seasonal(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), [0xffffff, 0xffffff, 0xffffff, 0xf2f4f6], 'near-water-bark');
  // willow: yellow-green as it leafs out, grey-green in summer, yellow in autumn, snow on its twigs in winter
  MATS.willow = seasonal(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), [0xb4d86c, 0x86b95c, 0xcdb956, 0xe9eeee], 'near-water-willow', .006);
  // the shoreline: its colour and how much of it shows come from the distance to the edge (aEdge, map units, + on land)
  const shore = MATS.shore = new THREE.MeshStandardMaterial({ roughness: .85, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  shore.onBeforeCompile = sh => {
    riverEdgeNodes(sh,W.shallow,W.wet);
    Object.assign(sh.uniforms, seasonUniforms);
    sh.vertexShader = `attribute float aEdge; varying float vEdge; varying vec4 vShoreSeason;\n${SEASON_GLSL}\n` + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vEdge = aEdge; vShoreSeason = seasonAt( ( modelMatrix * vec4( position, 1. ) ).xyz );');
    sh.fragmentShader = 'varying float vEdge; varying vec4 vShoreSeason;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  { float aa = fwidth( vEdge ) + 1e-5, land = smoothstep( -aa, aa, vEdge ), inward = max( 0., -vEdge ) / ${W.shallow.toFixed(4)};
    float shallow = ( 1. - smoothstep( 0., 1., inward ) ), lap = 1. - smoothstep( 0., ${(W.shallow * .09).toFixed(5)} + aa, abs( vEdge + ${(W.shallow * .1).toFixed(5)} ) );
    float wet = 1. - smoothstep( 0., ${W.wet.toFixed(4)}, vEdge ), dark = 1. - smoothstep( 0., ${(W.wet * .3).toFixed(5)}, vEdge ), snow = vShoreSeason.w;
    // in the water: the bed shows pale through the shallows, a bright line where it laps; on land: wet dark earth at the edge, drying to pale mud
    vec3 waterTone = mix( vec3( .70, .90, .82 ), vec3( .96, .99, .98 ), lap * .85 ), bankTone = mix( mix( vec3( .66, .58, .42 ), vec3( .33, .26, .17 ), dark ), vec3( .86, .9, .93 ), snow );
    diffuseColor.rgb = mix( waterTone, bankTone, land );
    diffuseColor.a = mix( max( shallow * shallow * .78, lap * .85 ), max( wet * .62, dark * .85 ) * mix( 1., .9, snow ), land ); }`);
  };
  shore.customProgramCacheKey = () => 'near-water-shore';
  return MATS;
}

// ---------- the small shapes, one of each kind, in map units ----------
const FORMS = {};
function forms() {
  if (FORMS.reed) return FORMS;
  // a stand of reeds: blades from one root, each bent its own way; uv.y is its height (the wind moves the tips)
  const blades = (count, tall, wide, spread, seed) => {
    const r = rng(seed), pos = [], nor = [], col = [], uv = [];
    for (let b = 0; b < count; b++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * spread, x0 = Math.cos(a) * d, z0 = Math.sin(a) * d, h = tall * (.6 + .5 * r()), w = wide * (.7 + .6 * r()), lean = (.1 + .3 * r()) * h, la = a + (r() - .5) * 2, face = r() * 3.14, tone = .82 + .3 * r();
      const fx = Math.cos(face), fz = Math.sin(face), at = t => [x0 + Math.cos(la) * lean * t * t, h * t, z0 + Math.sin(la) * lean * t * t], width = t => w * (1 - t * t * .6);
      const add = (t, s) => { const p = at(t), k = width(t) * s; pos.push((p[0] + fx * k) * U, p[1] * U, (p[2] + fz * k) * U); nor.push(-fz * .35, .85, fx * .35); const c = tone * (.7 + .42 * t); col.push(c, c, c * .96); uv.push(0, t * tall / 1.7); };
      add(0, -1); add(0, 1); add(.55, 1); add(0, -1); add(.55, 1); add(.55, -1); add(.55, -1); add(.55, 1); add(1, 0); // three triangles a blade
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
  };
  FORMS.reed = blades(12, 1.7, .055, .34, 5); FORMS.grass = blades(10, .85, .05, .32, 9);
  // a water-worn stone: round, a little flat, paler on top
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .16 * Math.sin(x * 2.7 + 1) * Math.cos(z * 3.1) + .08 * Math.sin(y * 5);
    g.attributes.normal.setXYZ(i, x, y, z); p.setXYZ(i, x * k, y * k * .62, z * k * .82); const s = .78 + .22 * smooth(y, -.3, .8); c[i * 3] = s; c[i * 3 + 1] = s; c[i * 3 + 2] = s; }
  g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); FORMS.stone = g;
  return FORMS;
}

// ---------- what keeps the plants off: roads (and their bridges), house plots, paddies ----------
function obstacles(inSite) {
  const SIZE = .1, cells = new Map(), key = (x, z) => Math.floor(x / SIZE) + ',' + Math.floor(z / SIZE);
  const add = (x0, z0, x1, z1, thing) => { for (let i = Math.floor(x0 / SIZE); i <= Math.floor(x1 / SIZE); i++) for (let j = Math.floor(z0 / SIZE); j <= Math.floor(z1 / SIZE); j++) { const k = i + ',' + j; (cells.get(k) || cells.set(k, []).get(k)).push(thing); } };
  for (const it of HOUSES_DRAWN) { const f = HOUSE_FOOTPRINTS[it.type]; if (!f || !inSite(it.x, it.z, .2)) continue; const r = Math.hypot(f.halfWidth, f.halfDepth) + W.clear.house; add(it.x - r, it.z - r, it.x + r, it.z + r, { house: r, x: it.x, z: it.z }); }
  for (const route of getRoadPaths()) for (let i = 1; i < route.points.length; i++) { const a = route.points[i - 1], b = route.points[i]; if (a.structure === 'tunnel' || (!inSite(a.x, a.z, .3) && !inSite(b.x, b.z, .3))) continue;
    const h = Math.max(a.halfWidth ?? route.halfWidth, b.halfWidth ?? route.halfWidth), pad = h + W.clear.lined;
    add(Math.min(a.x, b.x) - pad, Math.min(a.z, b.z) - pad, Math.max(a.x, b.x) + pad, Math.max(a.z, b.z) + pad, { ax: a.x, az: a.z, bx: b.x, bz: b.z, h }); }
  const side = (a, b, x, z) => (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
  for (const { q } of PARCELS) { if (!inSite(q[0][0], q[0][1], .6)) continue; add(Math.min(...q.map(p => p[0])), Math.min(...q.map(p => p[1])), Math.max(...q.map(p => p[0])), Math.max(...q.map(p => p[1])), { q }); }
  // distance to the nearest road's edge; -1 on a house's plot, -2 in a paddy
  return (x, z) => {
    let road = 9; for (const o of cells.get(key(x, z)) || []) {
      if (o.q) { const s = [0, 1, 2, 3].map(i => side(o.q[i], o.q[(i + 1) % 4], x, z)); if (s.every(v => v >= 0) || s.every(v => v <= 0)) return -2; continue; }
      if (o.house) { if (Math.hypot(x - o.x, z - o.z) < o.house) return -1; continue; }
      const ex = o.bx - o.ax, ez = o.bz - o.az, t = Math.max(0, Math.min(1, ((x - o.ax) * ex + (z - o.az) * ez) / (ex * ex + ez * ez || 1)));
      road = Math.min(road, Math.hypot(x - o.ax - ex * t, z - o.az - ez * t) - o.h);
    }
    return road;
  };
}

// ---------- one square of the map ----------
const cells = new Map(), counts = { squares: 0, shore: 0, reed: 0, grass: 0, stone: 0, willow: 0 };
function instanced(cell, name, geometry, material, list, shadow = false) {
  if (!list.length) return; const g = new THREE.BufferGeometry(); for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]); if (geometry.index) g.setIndex(geometry.index);
  const delay = new Float32Array(list.length), im = new THREE.InstancedMesh(g, material, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  list.forEach((t, i) => { delay[i] = t.lot * .6; im.setMatrixAt(i, m.compose(p.set(t.x, t.y, t.z), q.setFromEuler(e.set(t.tip || 0, t.turn, 0, 'YXZ')), s.set(t.s, t.s * (t.tall || 1), t.s))); im.setColorAt(i, c.setRGB(t.tone * (t.warm || 1), t.tone, t.tone * (2 - (t.warm || 1)))); });
  g.setAttribute('aDelay', new THREE.InstancedBufferAttribute(delay, 1)); im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
  im.userData.shrink = false; im.userData.tier = 'always'; im.userData.nearScene = true; im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'near-water-' + name;
  scene.add(im); nameLayer(im, 'houses'); cell.meshes.push(im); setFade(im, 0); counts[name] = (counts[name] || 0) + list.length;
}
function clear(cell) { for (const m of cell.meshes) { m.removeFromParent(); m.geometry.dispose(); [m.material].flat().forEach(x => x.dispose()); m.customDepthMaterial?.dispose(); m.dispose?.(); } cell.meshes.length = 0; }
function build(i, j) {
  const x0 = i * CELL, z0 = j * CELL, cx = x0 + CELL / 2, cz = z0 + CELL / 2, cell = { i, j, x: cx, z: cz, meshes: [], houses: HOUSES_DRAWN.length, k: -1 };
  const edge = (x, z) => waterSD(x, z) * WATER_CELL; // map units, + on land
  // a square with no water in or beside it costs 36 look-ups
  let any = false; for (let a = 0; a <= 5 && !any; a++) for (let b = 0; b <= 5; b++) if (Math.abs(edge(x0 + a * CELL / 5, z0 + b * CELL / 5)) < CELL / 5 + W.willow[1]) { any = true; break; }
  if (!any || G100.city?.inside(cx, cz, -CELL)) return cell;
  const n = Math.round(CELL / W.step), d = new Float32Array((n + 1) * (n + 1)), at = (a, b) => d[b * (n + 1) + a];
  for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) d[b * (n + 1) + a] = edge(x0 + a * W.step, z0 + b * W.step);
  // the shoreline: the grid's squares that the band crosses
  const pos = [], aEdge = [], lo = -W.shallow, hi = W.wet;
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const q = [at(a, b), at(a + 1, b), at(a + 1, b + 1), at(a, b + 1)]; if (Math.min(...q) > hi || Math.max(...q) < lo) continue;
    const xs = [x0 + a * W.step, x0 + (a + 1) * W.step], zs = [z0 + b * W.step, z0 + (b + 1) * W.step], P = [[xs[0], zs[0]], [xs[1], zs[0]], [xs[1], zs[1]], [xs[0], zs[1]]];
    for (const k of [0, 3, 1, 1, 3, 2]) { pos.push(P[k][0], SURF + heightAtXZ(P[k][0], P[k][1]) + .0005, P[k][1]); aEdge.push(q[k]); }
  }
  if (pos.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aEdge', new THREE.Float32BufferAttribute(aEdge, 1));
    const normal = new Float32Array(pos.length); for (let k = 1; k < normal.length; k += 3) normal[k] = 1; g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    const mesh = new THREE.Mesh(g, materials().shore); mesh.name = 'near-water-shore'; mesh.receiveShadow = true; mesh.renderOrder = 2; mesh.userData.tier = 'always'; mesh.userData.nearScene = true;
    scene.add(mesh); nameLayer(mesh, 'houses'); cell.meshes.push(mesh); setFade(mesh, 0); counts.shore += pos.length / 9;
  }
  // what stands along it
  const inSite = (x, z, pad = 0) => Math.abs(x - cx) < CELL / 2 + pad && Math.abs(z - cz) < CELL / 2 + pad, near = obstacles(inSite), r = rngFor('near-water', i, j);
  const reeds = [], grass = [], stones = [], M = materials(), F = forms(), within = (v, [a, b]) => v >= a && v < b;
  const thing = (x, z, lift, s, extra) => ({ x, z, y: SURF + heightAtXZ(x, z) + lift, s, turn: r() * 6.283, lot: r(), tone: .88 + .24 * r(), ...extra });
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const here = at(a, b); if (here < W.reeds[0] - W.step || here > W.grass[1] + W.step) continue;
    for (let k = 0; k < 3; k++) { // three tries a grid square
      const fx = r(), fz = r(), x = x0 + (a + fx) * W.step, z = z0 + (b + fz) * W.step, lot = r();
      const e = (at(a, b) * (1 - fx) + at(a + 1, b) * fx) * (1 - fz) + (at(a, b + 1) * (1 - fx) + at(a + 1, b + 1) * fx) * fz;
      if (e < W.reeds[0] || e > W.grass[1]) continue;
      const road = near(x, z); if (road === -1 || road < W.clear.road) continue; // a house's plot, a road or the bridge it crosses on
      // which way the land lies from here, and what is a few steps up the bank
      const gx = at(a + 1, b) - at(a, b), gz = at(a, b + 1) - at(a, b), gl = Math.hypot(gx, gz) || 1, ux = x + gx / gl * (W.clear.lined - e), uz = z + gz / gl * (W.clear.lined - e), up = near(ux, uz);
      const lined = road === -2 || road < W.clear.lined || up === -2 || up < W.clear.road, lon = lonOf(x), lat = latOf(z), land = onLand(lon, lat) ? landAt(lon, lat) : '.', wild = land === 'f', patch = wave(x, z);
      if (within(e, W.stones) && lot < (lined ? .55 : wild ? .35 : patch < .42 ? .26 : .06)) { const big = wild && r() < .3; stones.push(thing(x, z, -.0002, U * (big ? .6 + .6 * r() : .2 + .42 * r() * r()) * (lined ? .85 : 1), { tall: .7 + .5 * r(), tip: (r() - .5) * .5, warm: 1 + .05 * (r() - .5) })); continue; }
      if (lined || road === -2 || railDistance(x, z) < W.clear.rail || onRail(x, z) || nearSpot(x, z, .01)) continue;
      const stand = smooth(patch, .42, .6) * (wild ? .35 : 1);
      if (within(e, W.reeds)) { if (lot < .8 * stand) reeds.push(thing(x, z, -.0004, .8 + .5 * r(), { tall: .8 + .45 * r(), warm: 1 + .1 * (r() - .5) })); }
      else if (e >= W.grass[0] && lot < .42 * (stand * .8 + .2) * (1 - smooth(e, W.grass[0], W.grass[1]) * .7)) grass.push(thing(x, z, 0, .8 + .5 * r(), { tall: .75 + .5 * r(), warm: 1.04 + .1 * (r() - .5) }));
    }
  }
  instanced(cell, 'reed', F.reed, M.reed, reeds); instanced(cell, 'grass', F.grass, M.reed, grass); instanced(cell, 'stone', F.stone, M.stone, stones);
  // willows: one here and there on a lowland bank, away from roads, paddies and houses, turned to lean over the water
  const forms3 = willowForms(), trees = forms3.map(() => []), GAP = .075;
  for (let z = z0; z < z0 + CELL - 1e-6; z += GAP) for (let xa = x0; xa < x0 + CELL - 1e-6; xa += GAP) {
    const x = xa + r() * GAP, zz = z + r() * GAP, pick = r(), lot = r(), e = edge(x, zz); if (!within(e, W.willow) || lot > .5 * smooth(wave(zz * .31 + 4, x * .27), .4, .6)) continue;
    const lon = lonOf(x), lat = latOf(zz), land = onLand(lon, lat) ? landAt(lon, lat) : '.'; if (land === 'f' || land === '.' || land === 'H' || heightAtXZ(x, zz) > .08) continue;
    if (near(x, zz) < .02 || railDistance(x, zz) < .05 || nearRail(x, zz) || nearSpot(x, zz, .04) || cleared(x, zz, .04)) continue;
    const gx = edge(x + .004, zz) - edge(x - .004, zz), gz = edge(x, zz + .004) - edge(x, zz - .004);
    trees[pick * forms3.length | 0].push({ ...thing(x, zz, 0, .85 + .4 * r(), { tall: .9 + .2 * r(), warm: 1 + .06 * (r() - .5) }), turn: Math.atan2(gz, -gx) + (r() - .5) * .7 });
  }
  trees.forEach((list, k) => { instanced(cell, 'willow', forms3[k].leaf, M.willow, list, true); instanced(cell, 'willow-bark', forms3[k].bark, M.bark, list, true); });
  counts.squares++;
  return cell;
}

// every frame: lay one square (the nearest first), fade each by the camera's distance and its own from the view's middle
export function updateNearWater(dist) {
  if (!W.enabled) return;
  const close = 1 - smooth(dist, NEAR.swap[0], NEAR.swap[1]), tx = controls.target.x, tz = controls.target.z;
  if (close > 0) {
    let best = null;
    for (let i = Math.floor((tx - W.reach) / CELL); i <= Math.floor((tx + W.reach) / CELL); i++) for (let j = Math.floor((tz - W.reach) / CELL); j <= Math.floor((tz + W.reach) / CELL); j++) {
      const key = i + ',' + j, cell = cells.get(key), d = Math.hypot((i + .5) * CELL - tx, (j + .5) * CELL - tz);
      if (d < W.reach + CELL * .5 && (!cell || cell.houses !== HOUSES_DRAWN.length) && (!best || d < best.d) && sceneWeight((i + .5) * CELL, (j + .5) * CELL, CELL * .72)) best = { i, j, d, key };
    }
    if (best) { const old = cells.get(best.key); if (old) clear(old); cells.set(best.key, build(best.i, best.j)); }
  }
  for (const [key, cell] of cells) {
    const d = Math.hypot(cell.x - tx, cell.z - tz);
    if (d > W.reach + CELL * 2 || (close <= 0 && d > W.reach + CELL)) { clear(cell); cells.delete(key); continue; }
    const k = close * (1 - smooth(d, W.reach - W.edge, W.reach + CELL * .5));
    if (k !== cell.k) { cell.k = k; cell.meshes.forEach(m => setFade(m, k)); }
  }
}
export const nearWaterReport = () => { const meshes = [...cells.values()].flatMap(c => c.meshes);
  return { squares: cells.size, draws: meshes.filter(m => m.visible).length, triangles: meshes.reduce((n, m) => n + (m.count || 1) * (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0), laid: { ...counts } }; };
