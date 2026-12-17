// The ground close up (near-site.js): round where the camera looks, the open ground between the houses, the ridges
// between the paddies and the farm tracks grow grass as the camera comes close, anywhere on the map. The map's ground
// stays as it is underneath (ground.js, fields.js); this only adds the tufts, at the distances of the close-up houses
// (near-houses.js), so from afar nothing changes. It is laid square by square round the view and taken away behind it.
//   · open ground: a lawn everywhere a house, a plot, a road, a rail, a paddy or water is not, short along the roads,
//     tall in patches;
//   · ridges (aze): a line of grass along each, as the ridges of Niigata's paddies are;
//   · farm tracks: a strip of grass down the middle, between the wheel ruts.
// Grass takes the season's colour, sways with the map's wind and lies white and low in winter (near-models.js grass).
import * as THREE from 'three';
import { scene, controls } from './scene.js';
import { setFade } from './fade.js';
import { NEAR_ENABLED, NEAR } from './near-site.js';
import { ruralWeight } from './near-scenes.js'; // (village ground: not in a town's middle)
import { NEAR_MATERIALS, NEAR_TUFTS, MEADOW } from './near-models.js';
import { HOUSES_DRAWN } from './houses.js';
import { FIELD_HOOKS } from './fields.js';
import { rngFor } from './random.js';
import { nameLayer } from './far-layers.js';
import { smooth } from './scale-law.js';
import { survey, wave } from './near-surface.js';
import { updateVillageProps, noteTrack } from './village-props.js';
import { updateNearDetail } from './near-detail.js';

export const NEAR_GROUND = Object.freeze({
  step: MEADOW ? .0075 : .005,   // map units between two tufts of the lawn (the meadow's tufts are fewer and larger: near-models.js MEADOW)
  grow: MEADOW ? .8 : 1,         // how much larger a tuft is (the meadow: times 1.0–2.8 each, so a mean of about 1.5 as before)
  bare: MEADOW ? .25 : 1,        // how much of the bare ground stays bare: in the model a village's ground is mostly grass, worn through in places
  cell: .6, reach: 1.1, edge: .35, // laid in squares of `cell` within `reach` of where the camera looks; thins out over the last `edge`
  clear: { house: .004, road: .003, verge: .014, path: .005 }, // kept free round each; `verge`: how far the grass stays short beside a road
  ridgeStep: .0019, trackStep: .0021
});
const radical = k => { let v = 0, f = .5; for (; k; k >>= 1, f /= 2) if (k & 1) v += f; return v; }; // (the Hammersley set's second coordinate)
const CELL = NEAR_GROUND.cell, cellKey = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
const edges = new Map(); let edgeCount = 0; // the ridges and tracks, by the square their middle is in
if (NEAR_ENABLED) FIELD_HOOKS.edge = (quad, kind, heightAt) => { const k = cellKey((quad[0][0] + quad[2][0]) / 2, (quad[0][1] + quad[2][1]) / 2); (edges.get(k) || edges.set(k, []).get(k)).push({ quad, kind, heightAt }); edgeCount++; noteTrack(quad, kind, heightAt); };

// the lawn grows in villages, towns and farmland (world.js landAt): not on the sea, in the woods (their floor is their own) or a city's middle
const cells = new Map(), kept = {}, surfaced = { lots: 0, paths: 0 };
function instanced(cell, kind, list) {
  if (!list.length) return; const src = NEAR_TUFTS[kind], g = new THREE.BufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
  const delay = new Float32Array(list.length), im = new THREE.InstancedMesh(g, NEAR_MATERIALS.grass, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  list.forEach((t, i) => { delay[i] = t.lot * .6; im.setMatrixAt(i, m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.turn), s.set(t.s, t.s * t.tall, t.s))); im.setColorAt(i, c.setRGB(t.tone * t.warm, t.tone, t.tone * (2 - t.warm) * .96)); });
  g.setAttribute('aDelay', new THREE.InstancedBufferAttribute(delay, 1)); im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
  im.userData.shrink = false; im.userData.tier = 'always'; im.userData.nearScene = true; im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'near-grass-' + kind;
  scene.add(im); nameLayer(im, 'houses'); cell.meshes.push(im); setFade(im, 0);
}
function clear(cell) { for (const m of cell.meshes) { m.removeFromParent(); m.geometry.dispose(); [m.material].flat().forEach(x => x.dispose()); m.customDepthMaterial?.dispose(); m.dispose(); } cell.meshes.length = 0; }
// one square of ground: i, j its place in the grid
function build(i, j) {
  const x0 = i * CELL, z0 = j * CELL, cx = x0 + CELL / 2, cz = z0 + CELL / 2, cell = { i, j, x: cx, z: cz, meshes: [], houses: HOUSES_DRAWN.length, k: -1 };
  const r = rngFor('near-ground', i, j), lawn = [], tall = [], verge = [], G = NEAR_GROUND, ground = survey(x0, z0, CELL, rngFor('near-surface', i, j));
  // (the meadow: one kind of grass, the variety is in each tuft's own tone over broad drifts of yellow-green and deep green)
  const tuft = MEADOW
    // (12-09: each tuft scaled 1.0–2.8 across and 0.70–1.86 times a random number squared in height — most short, a few
    // tall — the art lab's grass study, 原; `grow` keeps the lawn's mean spread where it was)
    ? (x, z, y, s, patch) => ({ x, z, y, s: s * G.grow * (1 + 1.8 * r()), tall: (.7 + 1.16 * r()) * Math.max(.12, r() * r()), turn: r() * 6.283, lot: r(), tone: (.8 + .4 * r()) * (.84 + .3 * patch), warm: 1 + .26 * (patch - .5) + .1 * (r() - .5) })
    : (x, z, y, s, patch) => ({ x, z, y, s, tall: .8 + .4 * r(), turn: r() * 6.283, lot: r(), tone: (.9 + .2 * r()) * (.9 + .16 * patch), warm: 1 + .1 * (patch - .5) + .05 * (r() - .5) });
  // (the meadow, 12-09: tufts placed by a Hammersley set, evenly spread with no clumping and no bald patches, shifted by a
  // random offset per square so neighbouring squares do not repeat — the art lab's grass study, 原; elsewhere a jittered grid)
  const spots = [], side = Math.round(CELL / G.step);
  if (MEADOW) { const n = side * side, ox = r(), oz = r(); for (let k = 0; k < n; k++) spots.push([x0 + ((k + .5) / n + ox) % 1 * CELL, z0 + (radical(k) + oz) % 1 * CELL]); }
  else for (let z = z0; z < z0 + CELL - 1e-6; z += G.step) for (let xa = x0; xa < x0 + CELL - 1e-6; xa += G.step) spots.push([xa + r() * G.step, z + r() * G.step]);
  for (const [x, zz] of spots) {
    const flag = ground.flagAt(x, zz), pick = r(), size = r();
    // (near-surface.js: where the lawn's land is, off the water and the railway; what is bare; how high the ground stands)
    if (!flag) { kept.other = (kept.other || 0) + 1; continue; }
    const o = ground.at(x, zz); if (flag === 1 && o.plot > .03 && wave(x * 1.9 + 5, zz * 1.9) < .62) { kept.city = (kept.city || 0) + 1; continue; }
    const road = o.road, off = o.field ? 'field' : o.plot < G.clear.house ? 'plot' : road < G.clear.road ? 'road' : o.path < G.clear.path ? 'path' : 'grass';
    kept[off] = (kept[off] || 0) + 1; if (off !== 'grass') continue;
    const patch = wave(x, zz), y = ground.heightOn(x, zz) - .0012, beside = smooth(road, G.clear.road, G.clear.verge), bare = ground.bareAt(x, zz), edge = o.plot < .012 || road < .008;
    // bare ground keeps a tuft here and there; weeds stand tall against a plot's edge and at the foot of a road
    if (pick < bare * G.bare * (edge ? .7 : .93)) { kept.bare = (kept.bare || 0) + 1; continue; }
    if ((beside > .9 && patch > .62 && size < .3) || (edge && size < .16)) tall.push(tuft(x, zz, y, (.9 + .3 * r()) * (edge ? .7 : 1), patch)); else lawn.push(tuft(x, zz, y, (.75 + .5 * r()) * (MEADOW ? (.3 + .7 * beside) * (.45 + .55 * smooth(o.plot, G.clear.house, .02)) * (.5 + .5 * smooth(o.path, G.clear.path, .016)) : .6 + .4 * beside), patch)); // (the meadow: the grass grows shorter toward a road, a path and a house's foot, so it thins out instead of ending in a line)
  }
  // the paddies' ridges and the farm tracks
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], at = (q, u, v) => mix(mix(q[0], q[1], u), mix(q[3], q[2], u), v), len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (const { quad, kind, heightAt } of edges.get(i + ',' + j) || []) {
    const along = len(quad[0], quad[1]) >= len(quad[0], quad[3]), L = along ? len(quad[0], quad[1]) : len(quad[0], quad[3]), n = Math.round(L / (kind === 'ridge' ? G.ridgeStep : G.trackStep));
    for (let e = 0; e < n; e++) { const u = (e + r()) / n, v = kind === 'ridge' ? .5 + (e % 2 ? .22 : -.22) + .1 * (r() - .5) : .4 + .2 * r(), [x, z] = along ? at(quad, u, v) : at(quad, v, u);
      verge.push(tuft(x, z, heightAt(x, z), kind === 'ridge' ? .8 + .5 * r() : .95 + .35 * r(), wave(x, z))); }
  }
  instanced(cell, 'lawn', lawn); instanced(cell, 'tall', tall); instanced(cell, 'verge', verge);
  for (const mesh of ground.meshes()) { mesh.userData.shrink = false; mesh.userData.tier = 'always'; mesh.userData.nearScene = true; scene.add(mesh); nameLayer(mesh, 'houses'); cell.meshes.push(mesh); setFade(mesh, 0); }
  surfaced.lots += ground.lots; surfaced.paths += ground.paths;
  return cell;
}
export function updateNearGround(dist) {
  if (!NEAR_ENABLED) return;
  updateVillageProps(dist); // (the villages' street furniture comes in with the close-up ground)
  updateNearDetail(dist);   // (… and, nearer still, the ground's small things one by one)
  const G = NEAR_GROUND, close = 1 - smooth(dist, NEAR.swap[0], NEAR.swap[1]), tx = controls.target.x, tz = controls.target.z;
  if (close > 0) { // one square a frame, the nearest first
    let best = null;
    for (let i = Math.floor((tx - G.reach) / CELL); i <= Math.floor((tx + G.reach) / CELL); i++) for (let j = Math.floor((tz - G.reach) / CELL); j <= Math.floor((tz + G.reach) / CELL); j++) {
      const key = i + ',' + j, cell = cells.get(key), d = Math.hypot((i + .5) * CELL - tx, (j + .5) * CELL - tz);
      // (houses are still being laid while the map loads: a square is laid again round the new ones)
      if (d < G.reach + CELL * .5 && (!cell || cell.houses !== HOUSES_DRAWN.length) && (!best || d < best.d) && ruralWeight((i + .5) * CELL, (j + .5) * CELL, CELL * .72)) best = { i, j, d, key };
    }
    if (best) { const old = cells.get(best.key); if (old) clear(old); cells.set(best.key, build(best.i, best.j)); }
  }
  for (const [key, cell] of cells) {
    const d = Math.hypot(cell.x - tx, cell.z - tz);
    if (d > G.reach + CELL * 2 || (close <= 0 && d > G.reach + CELL)) { clear(cell); cells.delete(key); continue; }
    const k = close * (1 - smooth(d, G.reach - G.edge, G.reach + CELL * .5));
    if (k !== cell.k) { cell.k = k; cell.meshes.forEach(m => setFade(m, k)); }
  }
}
export const nearGroundReport = () => { const meshes = [...cells.values()].flatMap(c => c.meshes), tufts = {}; meshes.forEach(m => { tufts[m.name] = (tufts[m.name] || 0) + m.count; });
  return { squares: cells.size, tufts, triangles: meshes.reduce((n, m) => n + m.count * m.geometry.attributes.position.count / 3, 0), edges: edgeCount, ground: { ...kept }, surface: { ...surfaced } }; };
