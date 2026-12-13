// Development helpers, on window.niigataMap (models-v2, user 11-05: check by numbers where we can, and when a picture is
// needed, take it of a still, clean map).
//   clean(true)         a still, clean map for pictures: time stops, labels and panels hidden, mountains in front of the
//                       view no longer turn see-through. Also from the address: ?clean (or ?clean=12.5 to stop at t = 12.5 s)
//   motion(.2)          every change at a fifth of its speed, for looking at it (0 stops, no argument: normal again).
//                       Also from the address: ?motion=0.2
//   look(lon, lat, dist, tilt = .9, turn = 0)   put the camera there at once (no flight), then let the map settle
//   lint()              model and scene errors by code, no picture needed (see lint below): broken geometry, faces
//                       fighting at the same height, trees and houses floating or sunk, trees and houses inside a model
//   check()             placement problems as a list, no picture needed: models sunk into the ground, models overlapping
//                       each other, landmarks standing in the sea. It measures the map as it is drawn now, so look() at the
//                       distance you care about first (e.g. look(138.9, 37.5, 15))
//   kinds()             how many draws and things of each kind are in the scene (show-law.js KINDS), and how many unmarked
//   only('tree')        draw that kind alone (several: only('tree', 'house')); only() draws everything again
import * as THREE from 'three';
import { scene, camera, lonOf, latOf, SURF, SEA } from './scene.js';
import { KINDS, kindOf } from './show-law.js';
import { SHRINK } from './fade.js';
import { SPOTS } from './data.js';
import { S, OPT } from './state.js';
import { onLand } from './world.js';
import { heightAtXZ } from './relief.js';
import { shoreGroundAt } from './shore.js';
import { trafficItems } from './traffic.js';
import { placeView } from './view-pose.js';
import { MOTION } from './motion-law.js';

let saved = null;
export function clean(on = true, t) {
  const hide = [...document.body.children].filter(el => el.id !== 'stage' && el.tagName !== 'SCRIPT');
  if (on) {
    if (!saved) saved = { mtn: OPT.mtn, vis: hide.map(el => [el, el.style.visibility]) };
    OPT.mtn = 'none'; hide.forEach(el => { el.style.visibility = 'hidden'; });
    S.freezeT = t ?? S.lastT ?? 0;
  } else if (saved) {
    OPT.mtn = saved.mtn; saved.vis.forEach(([el, v]) => { el.style.visibility = v; }); saved = null; S.freezeT = null;
  }
}

// how fast the map's time runs: motion(.2) a fifth of the speed, motion(0) stopped, motion() back to normal
export function motion(speed = 1) { MOTION.speed = Number.isFinite(+speed) && +speed >= 0 ? Math.min(+speed, 4) : 1; return MOTION.speed; }

export function look(lon, lat, dist, tilt = .9, turn = 0) {
  placeView(lon, lat, dist, tilt, turn); // turn remains degrees, as in the original console API
  window.niigataMap.settle();
}

// footprint of a group on the ground: its middle and radius (box half-diagonal on the ground), at its scale now
const foot = g => { const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()); return { x: c.x, z: c.z, r: Math.max(s.x, s.z) / 2, y: b.min.y }; };
export function check() {
  const out = [], items = [];
  SPOTS.forEach(s => s.model && s.model.visible && items.push({ name: 'spot ' + s.id, g: s.model, land: false })); // (a place may be a cove or a beach: no sea check)
  const { marks, stations } = trafficItems();
  marks.forEach(g => g.visible && items.push({ name: 'mark ' + (g.name || g.uuid.slice(0, 6)), g, land: true }));
  stations.forEach((g, i) => items.push({ name: 'station ' + i, g, land: false }));
  items.forEach(it => { it.f = foot(it.g); });
  items.forEach(({ name, g, f, land }) => {
    // sunk: the ground on a ring at 70% of the footprint rises above the model's base
    let worst = 0; for (let a = 0; a < 12; a++) { const x = f.x + Math.cos(a * Math.PI / 6) * f.r * .7, z = f.z + Math.sin(a * Math.PI / 6) * f.r * .7; worst = Math.max(worst, SURF + heightAtXZ(x, z) - g.position.y); }
    if (worst > .08) out.push({ kind: 'sunk', name, by: +worst.toFixed(2) });
    if (land && !onLand(lonOf(f.x), latOf(f.z))) out.push({ kind: 'in the sea', name });
  });
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i].f, b = items[j].f, d = Math.hypot(a.x - b.x, a.z - b.z), lap = a.r + b.r - d;
    if (lap > .25 * Math.min(a.r, b.r)) out.push({ kind: 'overlap', name: items[i].name + ' / ' + items[j].name, by: +lap.toFixed(2) });
  }
  return out;
}

// ---------- lint: what asset pipelines check before a model goes in (cf. the glTF validator), by code ----------
// Returns { counts, issues }: issues are the first few of each kind, with where they are (lon, lat) to look at.
//   geometry   NaN positions, indices out of range, degenerate (zero-area) triangles over 20% of a mesh, a missing texture
//   zfight     two materials of one model with level faces at the same height that overlap: they flicker
//   float/sink trees and houses (instanced) whose bottom is more than 0.05 above / 0.25 below the ground (or the sea) under
//              them (trees on slopes are sunk up to about 0.2 on purpose, settle.js); a part made to sit on something (a roof: its shape starts above its origin) is not checked for floating
//   inside     trees and houses standing inside a place model, a landmark or a station (below its top)
// Like check(), it measures the map as drawn now: look() at the distance you care about first.
const V = new THREE.Vector3(), W = new THREE.Vector3(), M4 = new THREE.Matrix4(), M5 = new THREE.Matrix4();
const where = (x, z) => [+lonOf(x).toFixed(4), +latOf(z).toFixed(4)];
const arrayOf = attribute => attribute?.isInterleavedBufferAttribute ? attribute.data.array : attribute?.array;
const readable = geometry => arrayOf(geometry?.attributes.position) && (!geometry.index || arrayOf(geometry.index));
function geometryIssues(o, out) {
  const g = o.geometry, p = g && g.attributes.position; if (!p) return;
  [o.material].flat().forEach(m => { if (m && m.map && !m.map.image) out.push({ kind: 'geometry', what: 'texture missing', name: o.name || o.uuid.slice(0, 8) }); });
  if (!readable(g)) return;
  const position = arrayOf(p);
  for (let i = 0; i < position.length; i++) if (!Number.isFinite(position[i])) { out.push({ kind: 'geometry', what: 'NaN position', name: o.name || o.uuid.slice(0, 8) }); return; }
  const idx = g.index ? g.index.array : null, n = idx ? idx.length : p.count;
  if (idx) for (let i = 0; i < n; i++) if (idx[i] >= p.count) { out.push({ kind: 'geometry', what: 'index out of range', name: o.name || o.uuid.slice(0, 8) }); return; }
  let bad = 0; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i + 2 < n; i += 3) { a.fromBufferAttribute(p, idx ? idx[i] : i); b.fromBufferAttribute(p, idx ? idx[i + 1] : i + 1); c.fromBufferAttribute(p, idx ? idx[i + 2] : i + 2); if (b.sub(a).cross(c.sub(a)).lengthSq() < 1e-14) bad++; }
  // A cone's tip makes a few zero-area triangles, which is harmless.
  if (bad > n / 3 * .2 && bad > 3) out.push({ kind: 'geometry', what: bad + ' zero-area triangles of ' + (n / 3 | 0), name: o.name || o.uuid.slice(0, 8) });
}
// do two triangles on the ground plane overlap by more than a sliver? (a point of one well inside the other, or two edges
// crossing properly; touching along a shared edge does not count)
const cross2 = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function inTri(p, t, e = 1e-4) { const d1 = cross2(t[0], t[1], p), d2 = cross2(t[1], t[2], p), d3 = cross2(t[2], t[0], p); return (d1 > e && d2 > e && d3 > e) || (d1 < -e && d2 < -e && d3 < -e); }
function trisOverlap(A, B) {
  const cA = [(A[0][0] + A[1][0] + A[2][0]) / 3, (A[0][1] + A[1][1] + A[2][1]) / 3], cB = [(B[0][0] + B[1][0] + B[2][0]) / 3, (B[0][1] + B[1][1] + B[2][1]) / 3];
  if (inTri(cA, B) || inTri(cB, A) || A.some(p => inTri(p, B)) || B.some(p => inTri(p, A))) return true;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const a = A[i], b = A[(i + 1) % 3], c = B[j], d = B[(j + 1) % 3], e = 1e-6;
    if (cross2(a, b, c) * cross2(a, b, d) < -e && cross2(c, d, a) * cross2(c, d, b) < -e) return true;
  }
  return false;
}
// level triangles of each material in a model, by height: two materials sharing a height where their faces overlap flicker
function zfight(name, g, out) {
  const levels = new Map(); g.updateMatrixWorld(true);
  g.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || !o.visible || !readable(o.geometry)) return; const p = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : p.count, mat = [o.material].flat()[0];
    for (let i = 0; i + 2 < n; i += 3) {
      const t = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(p, idx ? idx.getX(i + j) : i + j).applyMatrix4(o.matrixWorld));
      if (Math.abs(t[0].y - t[1].y) > 1e-4 || Math.abs(t[0].y - t[2].y) > 1e-4) continue;
      const nrm = new THREE.Vector3().subVectors(t[1], t[0]).cross(new THREE.Vector3().subVectors(t[2], t[0])); if (nrm.y <= 0) continue; // facing up only
      const key = Math.round(t[0].y * 2e3); if (!levels.has(key)) levels.set(key, []);
      levels.get(key).push({ mat, t: t.map(v => [v.x, v.z]), x0: Math.min(t[0].x, t[1].x, t[2].x), x1: Math.max(t[0].x, t[1].x, t[2].x), z0: Math.min(t[0].z, t[1].z, t[2].z), z1: Math.max(t[0].z, t[1].z, t[2].z) });
    }
  });
  levels.forEach(list => {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const A = list[i], B = list[j]; if (A.mat === B.mat) continue;
      const ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), oz = Math.min(A.z1, B.z1) - Math.max(A.z0, B.z0);
      if (ox > 1e-3 && oz > 1e-3 && trisOverlap(A.t, B.t)) { out.push({ kind: 'zfight', name, at: where((A.x0 + A.x1) / 2, (A.z0 + A.z1) / 2), colours: [A.mat, B.mat].map(m => m.color ? '#' + m.color.getHexString() : '?') }); return; }
    }
  });
}
const describe = o => { const m = [o.material].flat()[0]; return (o.name || o.userData.tier || 'instanced') + ' (' + (m && m.color ? '#' + m.color.getHexString() : '?') + ', ' + o.geometry.type.replace('Geometry', '') + ', ' + o.count + ')'; };
const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0);
export function lint() {
  const out = [];
  scene.traverse(o => { if (o.isMesh) geometryIssues(o, out); });
  const models = [];
  SPOTS.forEach(s => s.model && s.model.visible && models.push(['spot ' + s.id, s.model]));
  const { marks, stations } = trafficItems(); marks.forEach(g => g.visible && models.push(['mark ' + (g.name || 'landmark'), g])); stations.forEach((g, i) => models.push(['station ' + i, g]));
  models.forEach(([name, g]) => zfight(name, g, out));
  // the models' boxes, to find trees and houses inside them
  const boxes = models.map(([name, g]) => {
    const targets = [];
    g.traverse(o => { if (o.isMesh && readable(o.geometry) && Object.values(o.geometry.attributes).every(arrayOf) &&
      (!o.isInstancedMesh || arrayOf(o.instanceMatrix))) targets.push(o); });
    return [name, new THREE.Box3().setFromObject(g), targets];
  });
  scene.traverse(o => {
    if (!o.isInstancedMesh || !o.visible || !o.count || o.userData.aloft || !arrayOf(o.instanceMatrix)) return; // aloft: meant to be in the air (clouds)
    o.updateMatrixWorld();
    if (arrayOf(o.geometry.attributes.position)) o.geometry.computeBoundingBox();
    if (!o.geometry.boundingBox) return;
    const minY = o.geometry.boundingBox.min.y, maxY = o.geometry.boundingBox.max.y, k = o.userData.shrink ? SHRINK.value : 1;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, M4); M5.multiplyMatrices(o.matrixWorld, M4);
      V.set(0, minY * k, 0).applyMatrix4(M5); const bottom = V.y; W.set(0, 0, 0).applyMatrix4(M5);
      const ground = shoreGroundAt(W.x, W.z) ?? (onLand(lonOf(W.x), latOf(W.z)) ? SURF + heightAtXZ(W.x, W.z) : SEA), what = describe(o); // at sea: the sea (or the beach, a rock: shore.js)
      if (minY < .01 && bottom - ground > .05) out.push({ kind: 'float', name: what, by: +(bottom - ground).toFixed(2), at: where(W.x, W.z) });
      else if (ground - bottom > .25 && ground - bottom < maxY * k * .6) out.push({ kind: 'sink', name: what, by: +(ground - bottom).toFixed(2), at: where(W.x, W.z) });
      for (const [name, b, targets] of boxes) if (W.x > b.min.x && W.x < b.max.x && W.z > b.min.z && W.z < b.max.z && bottom < b.max.y - .05) {
        // inside only if the model's own surface right above the base is higher than it (a ray straight down onto the model)
        ray.set(V.set(W.x, b.max.y + 1, W.z), DOWN); const hit = ray.intersectObjects(targets, false)[0];
        if (hit && hit.point.y > bottom + .03) { out.push({ kind: 'inside', name: what + ' in ' + name, by: +(hit.point.y - bottom).toFixed(2), at: where(W.x, W.z) }); break; }
      }
    }
  });
  const counts = {}; out.forEach(x => { counts[x.kind] = (counts[x.kind] || 0) + 1; });
  // keep the report short: the first eight of each kind (and of each model for 'inside')
  const seen = {}, issues = out.filter(x => { const key = x.kind + (x.kind === 'inside' ? x.name.split(' in ')[1] : ''); seen[key] = (seen[key] || 0) + 1; return seen[key] <= 8; });
  return { counts, issues };
}

const drawn = o => o.isMesh || o.isPoints || o.isLine;
export function kinds() {
  const out = Object.fromEntries([...KINDS, 'unmarked'].map(k => [k, { draws: 0, things: 0 }]));
  scene.traverse(o => { if (!drawn(o)) return; const row = out[kindOf(o) || 'unmarked']; row.draws++; row.things += o.count ?? o.geometry?.instanceCount ?? 1; });
  return out;
}
// A layer of its own for the chosen kinds: the camera then looks at that layer only, the lights shine on both.
const ONLY_LAYER = 1;
export function only(...wanted) {
  for (const k of wanted) if (!KINDS.includes(k)) throw new RangeError(`Unknown kind: ${k} (one of ${KINDS.join(', ')})`);
  scene.traverse(o => {
    if (o.isLight) o.layers.enable(ONLY_LAYER);
    else if (drawn(o)) o.layers[wanted.includes(kindOf(o)) ? 'enable' : 'disable'](ONLY_LAYER);
  });
  camera.layers.set(wanted.length ? ONLY_LAYER : 0);
  return wanted.length ? kinds() : 'all';
}
export function initDev() {
  Object.assign(window.niigataMap, { clean, look, check, lint, motion, kinds, only });
  const q = new URLSearchParams(location.search); if (q.has('clean')) clean(true, parseFloat(q.get('clean')) || 0);
}
