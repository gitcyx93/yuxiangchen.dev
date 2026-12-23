import { natureDetailNodes } from './near-nature-nodes.js';
// The ground's small things close up: within a ring round where the camera looks, the ground between and beside the
// houses is laid with real things one by one (ground-kit.js, the technique study's own shapes) — pebbles swept to the
// foot of a kerb and kicked along a path's edges, weeds where nobody walks (a wall's foot, a kerb's foot, the ragged
// border between bare earth and turf), flat rosettes on trodden ground, moss cushions where it stays damp, fallen
// leaves in drifts and against walls, puddles in the low places of bare ground. Outside the ring the ground stays as
// it is (near-surface.js paints it, near-ground.js grows its grass); the ring is laid square by square as the camera
// moves and taken away behind it. What is where comes from near-surface.js `survey`, so nothing lies on a road, under
// a house, in a paddy or on water. In winter the snow covers it: weeds lie low and pale, leaves are gone, stones and
// moss turn white, puddles freeze.
// ?detail=off: without it.
import * as THREE from 'three';
import { scene, controls } from './scene.js';
import { setFade } from './fade.js';
import { NEAR_ENABLED } from './near-site.js';
import { HOUSES_DRAWN } from './houses.js';
import { rngFor } from './random.js';
import { nameLayer } from './far-layers.js';
import { smooth } from './scale-law.js';
import { survey } from './near-surface.js';
import { seasonUniforms, SEASON_GLSL, windUniforms, WIND_GLSL } from './season-blend.js';
import { pebbleGeometry, mossGeometry, plantKinds, leafGeometry, puddleGeometry } from './ground-kit.js';
import { ruralWeight } from './near-scenes.js'; // (village ground: not in a town's middle)
import { disposePieceMesh } from './piece-cache.js';

const query = new URLSearchParams(globalThis.location?.search || '');
export const NEAR_DETAIL = Object.freeze({
  on: NEAR_ENABLED && query.get('detail') !== 'off',
  metre: .007,                 // a metre of the close-up houses, in map units (piece-houses.js: about .0066 … .0077)
  cell: .15, reach: .45, edge: .12, // laid in squares of `cell` within `reach` of where the camera looks, thinning over the last `edge`
  show: [1.3, 2.1],            // the camera nearer than this: all there; further than that: none
  size: 2.1,                   // the small things are drawn this much larger than life, as the map's grass and houses are
  tries: 5200                  // places looked at in each square
});
const D = NEAR_DETAIL, M = D.metre, BIG = D.metre * D.size, CELL = D.cell;

// smooth noise, 0 … 1, the same everywhere on the map
const hash = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, z) { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; }

// ---------- what it is drawn with ----------
// kind: 'plant' bends in the wind, lies low and pale under snow, yellows in autumn; 'leaf' is gone under snow;
// 'stone' and 'moss' turn white; 'water' mirrors the sky at a low angle and freezes
function material(kind) {
  const plant = kind === 'plant', leaf = kind === 'leaf', water = kind === 'water';
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: water ? .06 : kind === 'stone' ? .9 : 1, vertexColors: plant, side: plant || leaf ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = sh => {
    natureDetailNodes(sh,kind,BIG);
    Object.assign(sh.uniforms, seasonUniforms, windUniforms);
    sh.vertexShader = `varying vec4 vDetailSeason;\n${SEASON_GLSL}\n${WIND_GLSL}\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec4 detailAt = vec4( 0., 0., 0., 1. );
    #ifdef USE_INSTANCING
      detailAt = instanceMatrix * detailAt;
    #endif
    vec3 detailPlace = ( modelMatrix * detailAt ).xyz; vDetailSeason = seasonAt( detailPlace );
    ${plant ? `float detailUp = position.y * ${(1 / BIG).toFixed(2)}, detailStand = 1. - vDetailSeason.w;
    transformed.y *= 1. - .62 * vDetailSeason.w;
    transformed.xz += uWindDir * ( windSway( detailPlace.xz ) * .2 + uWind * .05 * sin( uWindT * 3.1 + detailPlace.x * 610. + detailPlace.z * 470. ) ) * detailUp * detailUp * detailStand * ${BIG.toFixed(4)};` : ''}
    ${leaf ? 'transformed *= 1. - vDetailSeason.w;' : ''} }`);
    sh.fragmentShader = 'varying vec4 vDetailSeason;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
  { float snow = vDetailSeason.w;
    ${plant ? 'diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .5, .4, .13 ), vDetailSeason.z * .5 ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .78, .74, .6 ), snow * .8 );' : ''}
    ${kind === 'stone' || kind === 'moss' ? 'diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .93, .95, .97 ), snow * .92 );' : ''}
    ${water ? `float glance = pow( 1. - abs( dot( normalize( vViewPosition ), normalize( vNormal ) ) ), 2.5 );
    diffuseColor.rgb = mix( mix( vec3( .1, .13, .15 ), vec3( .52, .66, .78 ), .25 + .75 * glance ), vec3( .86, .9, .94 ), snow );` : ''} }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${water ? 'roughnessFactor = mix( roughnessFactor, .5, vDetailSeason.w );' : ''}`);
    if (plant || leaf) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => 'near-detail:' + kind;
  return m;
}
let KIT = null;
function kit() {
  if (KIT) return KIT;
  const sized = g => g.scale(BIG, BIG, BIG), plants = plantKinds(20261118), mats = { stone: material('stone'), moss: material('moss'), plant: material('plant'), leaf: material('leaf'), water: material('water') };
  KIT = { pebbleA: [sized(pebbleGeometry(31)), mats.stone], pebbleB: [sized(pebbleGeometry(47)), mats.stone], moss: [sized(mossGeometry()), mats.moss], leaf: [sized(leafGeometry()), mats.leaf],
    puddle: [sized(puddleGeometry(5)), mats.water], ...Object.fromEntries(Object.entries(plants).map(([k, g]) => [k, [sized(g), mats.plant]])) };
  return KIT;
}
const PEB = [0x8f8a80, 0xa39c8e, 0x6f6a63, 0xb5ada0, 0x9a9388, 0x7d7870, 0xc2bbae, 0x9a8468, 0x585450, 0x7d858a].map(h => new THREE.Color(h));
const MOSS = [0x5a6a36, 0x74863f, 0x8c9a50, 0x667a3a].map(h => new THREE.Color(h));
const LEAF = [0xa58a5a, 0xb89a5c, 0x8a6e48, 0xc4aa62, 0x9a7a4a, 0xa86c40, 0xcdb468, 0x7c8048, 0xa09858].map(h => new THREE.Color(h));

// ---------- one square ----------
const cells = new Map(), laid = {};
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
function build(i, j) {
  const x0 = i * CELL, z0 = j * CELL, cell = { x: x0 + CELL / 2, z: z0 + CELL / 2, meshes: [], houses: HOUSES_DRAWN.length, k: -1 };
  const r = rngFor('near-detail', i, j), g = survey(x0, z0, CELL, rngFor('near-detail-surface', i, j)), K = kit(), lists = {};
  const put = (kind, x, z, sx, sy, sz, c, tone = 1, tilt = .2, lift = 0) => { (lists[kind] ||= []).push({ x, y: g.heightOn(x, z) + lift * BIG, z, sx, sy, sz, turn: r() * 6.283, rx: (r() * 2 - 1) * tilt, rz: (r() * 2 - 1) * tilt, r: c.r * tone, g: c.g * tone, b: c.b * tone }); laid[kind] = (laid[kind] || 0) + 1; };
  const pebble = (x, z, s) => put(r() < .5 ? 'pebbleA' : 'pebbleB', x, z, s * (.8 + .7 * r()), s * (.55 + .4 * r()), s * (.7 + .4 * r()), PEB[Math.floor(r() * PEB.length)], .9 + .2 * r(), .25, s * .15);
  const weed = (kind, x, z, s) => put(kind, x, z, s, s * (.8 + .45 * r()), s, _c.setRGB(.82 + .3 * r(), .86 + .26 * r(), .75 + .25 * r()), 1, .08);
  const moss = (x, z, s) => put('moss', x, z, s * (.8 + .6 * r()), s * (.3 + .2 * r()), s * (.8 + .5 * r()), MOSS[Math.floor(r() * MOSS.length)], .88 + .24 * r(), .15, -s * .1);
  const leaf = (x, z) => { const s = .09 + .09 * r(); put('leaf', x, z, s, s * (.5 + 1.1 * r()), s * (.7 + .4 * r()), LEAF[Math.floor(r() * LEAF.length)], .88 + .24 * r(), .35, .01); };
  const pick = (...kinds) => kinds[Math.floor(r() * kinds.length)];
  for (let t = 0; t < D.tries; t++) {
    const x = x0 + r() * CELL, z = z0 + r() * CELL, u = r(), v = r();
    if (!g.flagAt(x, z)) continue;
    const o = g.at(x, z); if (o.field || o.road < .0009 || o.plot < .0006) continue;
    const rd = o.road / M, pd = o.plot / M, path = o.path / M, yard = !!o.inPlot, bare = g.bareAt(x, z);
    const damp = noise(x * 150 + 7, z * 150 - 3), drift = noise(x * 210 - 11, z * 210 + 5), edge = Math.min(1, bare * (1 - bare) * 4);
    const wall = pd < 1.5 ? 1 - smooth(pd, .2, 1.5) : 0, kerb = rd < 1.3 ? 1 - smooth(rd, .15, 1.3) : 0, way = path < 1.8 ? smooth(path, .4, .9) * (1 - smooth(path, 1.0, 1.8)) : 0, trodden = path < .6;
    // pebbles: swept to the kerb's foot, kicked to a path's sides, at a wall's foot, a few anywhere bare
    let w = kerb * .7 + way * .3 + wall * .42 + bare * .09 + edge * .1; if ((w = u - w) < 0) { pebble(x, z, (.05 + .07 * r()) * (r() < .05 ? 2 : 1)); if (kerb > .5 && v < .5) pebble(x + (r() - .5) * .3 * BIG, z + (r() - .5) * .3 * BIG, .04 + .04 * r()); continue; }
    if (trodden) { if (w < .012) weed('rosette', x, z, .14 + .12 * r()); continue; }
    // leaves: in drifts, against walls and kerbs
    let lw = smooth(drift, .56, .78) * .4 + wall * .16 + kerb * .14; if ((w -= lw) < 0) { leaf(x, z); continue; }
    // moss: the damp patches near a wall and along a kerb's foot
    lw = smooth(damp, .45, .7) * (wall * .5 + kerb * .22 + (pd < 3 ? .05 : 0)); if ((w -= lw) < 0) { const s = .16 + .26 * r(); moss(x, z, s); if (v < .6) for (let k = 0; k < 2; k++) moss(x + (r() - .5) * s * 1.6 * BIG, z + (r() - .5) * s * 1.6 * BIG, s * (.4 + .4 * r())); continue; }
    // weeds: wall feet and kerb feet nobody walks along, the ragged border of bare ground and turf, tall ones out of the turf
    lw = (wall * .42 + kerb * .3 + edge * .2) * (yard ? .7 : 1);
    if ((w -= lw) < 0) { const k = wall > kerb ? (damp > .55 ? pick('broad', 'broad', 'tuft') : pick('tuft', 'tuft', 'tall', 'rosette', 'broad')) : pick('tuft', 'tall', 'tuft', 'rosette');
      weed(k, x, z, k === 'tall' ? .5 + .5 * r() : k === 'broad' ? .3 + .22 * r() : k === 'rosette' ? .16 + .14 * r() : .25 + .3 * r()); continue; }
    if (bare > .45) { if (w < .035) weed('rosette', x, z, .13 + .13 * r()); else if (w < .05) weed('tuft', x, z, .14 + .16 * r()); continue; } // plantain: the plant of trodden ground
    if (w < .02) weed(pick('tall', 'tall', 'broad'), x, z, .5 + .55 * r()); else if (w < .06 && damp > .66) weed('broad', x, z, .3 + .25 * r());
  }
  // puddles: the low places of bare, open ground and of the ways in
  for (let t = 0; t < 14; t++) { const x = x0 + r() * CELL, z = z0 + r() * CELL; if (!g.flagAt(x, z) || noise(x * 95 - 7, z * 95) < .6) continue; // (near-surface.js: where its earth is damp)
    const o = g.at(x, z); if (o.field || o.road < .004 || o.plot < .012 || g.bareAt(x, z) < .6) continue;
    const s = .35 + .55 * r(), k = .5 + .5 * r(); (lists.puddle ||= []).push({ x, y: g.heightOn(x, z) + .012 * BIG, z, sx: s, sy: 1, sz: s * k, turn: r() * 6.283, rx: 0, rz: 0, r: 1, g: 1, b: 1 }); laid.puddle = (laid.puddle || 0) + 1;
    for (let e = 0; e < 7; e++) { const a = r() * 6.283; pebble(x + Math.cos(a) * s * 1.1 * BIG, z + Math.sin(a) * s * k * 1.1 * BIG, .04 + .05 * r()); } }
  for (const [kind, list] of Object.entries(lists)) {
    const [geometry, mat] = K[kind], shape = new THREE.BufferGeometry(); for (const k in geometry.attributes) shape.setAttribute(k, geometry.attributes[k]); if (geometry.index) shape.setIndex(geometry.index);
    const im = new THREE.InstancedMesh(shape, mat, list.length);
    im.userData.pieceBase = geometry; // the kit's vertex/index buffers are also used by the neighbouring squares
    list.forEach((t, n) => { im.setMatrixAt(n, _m.compose(_p.set(t.x, t.y, t.z), _q.setFromEuler(_e.set(t.rx, t.turn, t.rz, 'YXZ')), _s.set(t.sx, t.sy, t.sz))); im.setColorAt(n, _c.setRGB(t.r, t.g, t.b)); });
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.name = 'near-detail-' + kind; im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere();
    im.userData.shrink = false; im.userData.tier = 'always'; im.userData.nearScene = true; if (kind === 'puddle') im.renderOrder = 1.6;
    scene.add(im); nameLayer(im, 'houses'); cell.meshes.push(im); setFade(im, 0);
  }
  return cell;
}
function clear(cell) {
  for (const m of cell.meshes) {
    disposePieceMesh(m);
    // setFade gave this mesh its own materials; the kit's geometry and source material stay shared.
    [m.material].flat().forEach(x => x.dispose()); m.customDepthMaterial?.dispose();
  }
  cell.meshes.length = 0;
}

export function updateNearDetail(dist) {
  if (!D.on) return;
  const close = 1 - smooth(dist, D.show[0], D.show[1]), tx = controls.target.x, tz = controls.target.z;
  if (close > 0) { // one square a frame, the nearest first
    let best = null;
    for (let i = Math.floor((tx - D.reach) / CELL); i <= Math.floor((tx + D.reach) / CELL); i++) for (let j = Math.floor((tz - D.reach) / CELL); j <= Math.floor((tz + D.reach) / CELL); j++) {
      const key = i + ',' + j, cell = cells.get(key), d = Math.hypot((i + .5) * CELL - tx, (j + .5) * CELL - tz);
      if (d < D.reach + CELL * .5 && (!cell || cell.houses !== HOUSES_DRAWN.length) && (!best || d < best.d) && ruralWeight((i + .5) * CELL, (j + .5) * CELL, CELL * .72)) best = { i, j, d, key };
    }
    if (best) { const old = cells.get(best.key); if (old) clear(old); cells.set(best.key, build(best.i, best.j)); }
  }
  for (const [key, cell] of cells) {
    const d = Math.hypot(cell.x - tx, cell.z - tz);
    if (d > D.reach + CELL * 3 || (close <= 0 && d > D.reach + CELL)) { clear(cell); cells.delete(key); continue; }
    const k = close * (1 - smooth(d, D.reach - D.edge, D.reach + CELL * .5));
    if (k !== cell.k) { cell.k = k; cell.meshes.forEach(m => setFade(m, k)); }
  }
}
export const nearDetailReport = () => ({ squares: cells.size, things: { ...laid } });
