// Yahiko shrine (彌彦神社, Echigo's first shrine) as a scene the picture changes over to (scene-switch.js): the precinct
// as it is laid out, in the cedar wood at the east foot of Mt Yahiko, the mountain rising behind. Second round (b4-yahiko
// 12-09): real ground, real places, a whole wood.
//
// Axes: metres, y up; +z is the way the halls face (azimuth 118°, east-south-east, toward the town), −z the mountain
// (azimuth 298°: `heading`); +x to the right looking at the halls from the approach (azimuth 28°). The origin is the
// anchor below (in the front court, between the gate and the dance pavilion). The ground: the GSI 10 m elevation model
// (tools/build_yahiko_dem.py → data/scenes/yahiko-dem.json), heights about the origin's.
//
// Where everything stands, and where the numbers come from (gathered 2026-12-09; [est] is an estimate):
//   places and footprints: OpenStreetMap (© OpenStreetMap contributors, ODbL), the precinct's mapped buildings
//     (彌彦神社 拝殿, 本殿, 随神門, 祈祷殿, 社務所, 宝物殿, 参集殿, 斎館, 舞殿, 楽舎, 神馬舎, 手水舎, 絵馬殿, 授与所, 一の鳥居,
//     二の鳥居, 玉の橋, 鹿苑, 日本鶏舎, 相撲場, 御神木) and the approach (表参道), turned into the axes above; the shrine's own map
//     (yahiko-jinjya.or.jp 境内案内図) for the order of things along the approach.
//   the halls: burned 1912, rebuilt in 1916 to Itō Chūta's design; the main hall 三間社流造, the worship hall 入母屋造向拝付;
//     the gate 1940; the first torii a vermilion 両部鳥居 about 6 m; the deer kept for the Man'yōshū poem; 玉の橋 the bridge
//     the god crosses — yahiko-jinjya.or.jp 境内を巡る; ja.wikipedia 彌彦神社 (the registered buildings, 1998).
//   the ground: 地理院タイル（標高タイル（基盤地図情報数値標高モデル））を加工して作成 (DEM10B, 10 m).
//   [est]: each building's height and its asset's look; the courts' and the approach's flattening; the stream's line
//     (between the two bridges as mapped, beyond them drawn on); the wood's mix (sugi most, broadleaves near the open
//     places and up the mountain) and the trees' heights (sugi 22–40 m, broadleaves 8–20 m); the lanterns' spacing; the
//     people and the deer. Not built: the velodrome east of the precinct (wood in its place), the town's houses west and
//     south (beyond the edge), the great torii on the road (3 km away).
import * as THREE from 'three';
import { SceneResources, breather } from './scene-resources.js';
import { buildAsset, makeContext } from '../assets/index.js';
import { ALONE_GAIN, MAP_GAIN, liftShadows } from './standalone-look.js';
import { WIND } from '../season-blend.js';

export const YAHIKO_SCENE = Object.freeze({ id: 'yahiko', name: '弥彦神社', lonlat: [138.82701, 37.70627], radius: 180, enter: 1.8, exit: 2.2 });
export const HEADING = 298; // degrees clockwise from north that the scene's −z points to (the halls face 118°: OpenStreetMap, the haiden's outline)
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const DEM_URL = new URL('../../data/scenes/yahiko-dem.json', import.meta.url);

// The scene's edge: the precinct, and behind it a wide piece of the mountain (star-shaped about the origin:
// scene-switch.js apronRings). Its ground reaches APRON + 12 m beyond, under the band where it fades to the map.
export const EDGE = Object.freeze([[-135, 165], [140, 165], [140, -120], [480, -500], [480, -780], [-480, -780], [-480, -500], [-135, -120]]);
const APRON = 80, REACH = APRON + 12;

// ---------- the ground: the elevation model ----------
const RAD = Math.PI / 180, AX = [Math.sin((HEADING + 90) * RAD), Math.cos((HEADING + 90) * RAD)], AZ = [Math.sin((HEADING + 180) * RAD), Math.cos((HEADING + 180) * RAD)];
// scene (x, z) → metres east and south of the origin
const toMap = (x, z) => [x * AX[0] + z * AZ[0], -(x * AX[1] + z * AZ[1])];
export function decodeDem(json) {
  const bin = atob(json.data), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const dm = new Int16Array(bytes.buffer), h = new Float32Array(dm.length); for (let i = 0; i < dm.length; i++) h[i] = dm[i] / 10;
  return { n: json.n, step: json.step, half: json.half, h };
}
let DEM = null, ZERO = 0;
export function useDem(json) { DEM = decodeDem(json); ZERO = 0; ZERO = demAt(0, 0); return DEM; }
// Catmull-Rom across the 10 m grid, so the slopes are smooth and not creased at every post
const cr = (a, b, c, d, t) => b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
export function demAt(x, z) {
  if (!DEM) return 0;
  const [e, s] = toMap(x, z), { n, step, half, h } = DEM, c = Math.min(n - 1.001, Math.max(0, (e + half) / step)), r = Math.min(n - 1.001, Math.max(0, (s + half) / step));
  const j = Math.floor(c), i = Math.floor(r), fc = c - j, fr = r - i, g = (a, b) => h[Math.min(n - 1, Math.max(0, a)) * n + Math.min(n - 1, Math.max(0, b))];
  const row = a => cr(g(a, j - 1), g(a, j), g(a, j + 1), g(a, j + 2), fc);
  return cr(row(i - 1), row(i), row(i + 1), row(i + 2), fr) - ZERO;
}

// ---------- the plan ----------
// Every place in the axes above, [x, z], and its footprint where the asset is sized to it: OpenStreetMap, as above.
export const PLAN = Object.freeze({
  honden: [-1, -125], haiden: [0, -90], heiden: [0, -107], wing: [-18.5, -103.5], gate: [0, -51], kitoden: [36, -103],
  juyoWest: [-20, -49], gateEast: [18.5, -50], shamusho: [85, -73], annex: [55, -55], kyukei: [-47, -19],
  kagura: [21, 12], gakusha: [27, 25], sanshu: [49, 18], saikan: [64, 43], shinme: [6, 50], torii2: [0, 60], turn: [0, 96],
  temizuya: [-6, 87], emaden: [-27, 82], juyo: [-5, 105], hyakudo: [-4, 96], shinboku: [21, 77], kyuhonden: [37, 79], homotsu: [61, 75],
  rokuen: [67, 148], keisha: [61, 131], sumo: [-20, 136], bridge: [-91, 119], torii1: [-105, 123], tama: [-100, 83],
});
// the approach (表参道), from the gate out through the second torii, the turn, the stone bridge and the first torii
export const WAY = Object.freeze([[0, -46], [0, 96], [-34, 105], [-67, 114], [-86, 118], [-105, 123], [-140, 131]]);
// the shrine's stream (御手洗川): through the two bridges as mapped; north and south of them [est]
const STREAM = [[-118, -60], [-110, 0], [-104, 45], [-100, 83], [-94, 104], [-91, 119], [-95, 145], [-103, 175], [-110, 210]];
const COMPOUND = { x0: -34, x1: 19, z0: -114, z1: -47 };    // the corridors' court (回廊 [est] round the halls as mapped)
const TERRACE = { x0: -11, x1: 9, z0: -137, z1: -114, up: 2.2 }; // the main hall's terrace behind it [est: height]
const FRONT = { x0: -18, x1: 36, z0: -47, z1: 74 };           // the front court, the gate to the second torii
// the court's level: the ground's at its front, where the gate stands (the halls behind on what is cut level)
const courtHeight = () => demAt(0, -60);
const TURN = { x0: -34, x1: 8, z0: 74, z1: 112 };              // the little court at the turn (手水舎, 絵馬殿, 授与所)

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash2(xi, yi) * (1 - u) + hash2(xi + 1, yi) * u) * (1 - v) + (hash2(xi, yi + 1) * (1 - u) + hash2(xi + 1, yi + 1) * u) * v; }
function rng(seed) { let s = seed >>> 0; const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; r.range = (a, b) => a + (b - a) * r(); return r; }
const rectDist = (q, x, z) => Math.hypot(Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.z0 - z, 0, z - q.z1)) - (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 ? Math.min(x - q.x0, q.x1 - x, z - q.z0, q.z1 - z) : 0);
// distance to a polyline, and the point on it
function lineNear(L, x, z) {
  let best = Infinity, px = 0, pz = 0;
  for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)), d = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (d < best) { best = d; px = ax + ex * t; pz = az + ez * t; } }
  return { d: best, x: px, z: pz };
}
// signed distance to the edge polygon (negative inside)
export function edgeDistance(x, z, P = EDGE) {
  let d = Infinity, inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, az] = P[j], [bx, bz] = P[i], ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez));
    d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t)); if ((az > z) !== (bz > z) && x < ax + (z - az) / (bz - az) * ex) inside = !inside; }
  return inside ? -d : d;
}

// The buildings' footprints [x, z, half-length, half-width, turn] (for the ground and the trees to keep clear of)
const FOOT = [];
// What the ground is: height and kind. kind: 0 moss and grass in the open, 1 gravel (courts, approach), 2 the terrace's
// stone edge, 3 the stream's bed, 4 the wood's floor, 5 bare earth (the deer park, the sumo ring)
export function siteAt(x, z) {
  const way = lineNear(WAY, x, z), st = lineNear(STREAM, x, z), base = demAt(x, z);
  let h = base + (vnoise(x * .05, z * .05) - .5) * 1.2, kind = 4;
  const open = Math.min(rectDist(FRONT, x, z), rectDist(TURN, x, z), rectDist(COMPOUND, x, z));
  // the courts: each laid level at its own height (the compound's and the turn's), the front court a smooth slope
  const court = rectDist(COMPOUND, x, z), cH = courtHeight(), terr = rectDist(TERRACE, x, z), tH = cH + TERRACE.up;
  if (open < 0) kind = 1;
  { const k = 1 - sstep(0, 8, open); h = h * (1 - k) + (base + (vnoise(x * .3, z * .3) - .5) * .05) * k; }
  { const k = 1 - sstep(0, 7, court); h = h * (1 - k) + cH * k; }
  { const k = 1 - sstep(0, 1.2, terr); h = h * (1 - k) + tH * k; if (terr < 0) kind = 1; else if (terr < 1.2 && court > -1) kind = 2; }
  // the approach: level across, following the ground along it
  if (way.d < 9) { const k = 1 - sstep(4.5, 9, way.d); h = h * (1 - k) + demAt(way.x, way.z) * k; if (way.d < 4.5) kind = 1; else if (kind === 4 && way.d < 9) kind = 0; }
  if (kind === 4 && open < 10) kind = 0;
  // the stream: a bed 2 m down, 4 m across, its banks
  if (st.d < 7) { const bed = 1 - sstep(2, 7, st.d); h = h * (1 - bed) + (demAt(st.x, st.z) - 2.2) * bed; if (st.d < 3) kind = 3; }
  if ((x - PLAN.rokuen[0]) ** 2 / 400 + (z - PLAN.rokuen[1]) ** 2 / 144 < 1) kind = 5;
  return { h, kind, way: way.d, stream: st.d, open };
}
export const heightAt = (x, z) => edgeDistance(x, z) > REACH ? 0 : siteAt(x, z).h;

// ---------- the ground's mesh ----------
const C = list => list.map(h => new THREE.Color(h));
// colours as the map's own ground round the place reads, the wood's floor dark under its crowns [est]
const LOOK = {
  grass: C(['#8fae58', '#7ea24e', '#a09a58', '#eef1f4']), gravel: C(['#c9c0aa', '#cbc2ac', '#c7bea8', '#eef0f0']), edge: C(['#a8a193', '#a8a193', '#a8a193', '#d8dadc']),
  bed: C(['#5e6656', '#5a6452', '#5e6052', '#8a949c']), floor: C(['#4a5a30', '#3c4c2a', '#6a5430', '#dfe3e6']), earth: C(['#9a8460', '#94805c', '#9a845e', '#e6e8ea']),
  water: C(['#5f8f8a', '#4f8682', '#56827c', '#8aa0a8']),
};
const KINDS = ['grass', 'gravel', 'edge', 'bed', 'floor', 'earth'];
// a grid finer near the precinct (2 m) than on the mountain (10 m), the same lines all the way across (no cracks)
function axis(lo, hi, fineLo, fineHi, fine, coarse) {
  const out = []; let v = lo; while (v < fineLo) { out.push(v); v += coarse; } v = fineLo; while (v < fineHi) { out.push(v); v += fine; } v = fineHi; while (v < hi) { out.push(v); v += coarse; } out.push(hi); return out;
}
async function buildGround(rest) {
  const xs = axis(-480 - REACH, 480 + REACH, -150, 150, 2, 10), zs = axis(-780 - REACH, 165 + REACH, -210, 180, 2, 10), nx = xs.length, nz = zs.length;
  const pos = new Float32Array(nx * nz * 3), cols = SEASONS.map(() => new Float32Array(nx * nz * 3)), keep = new Uint8Array(nx * nz), c = new THREE.Color();
  for (let j = 0; j < nz; j++) { if (j % 8 === 0) await rest();
    for (let i = 0; i < nx; i++) { const x = xs[i], z = zs[j], k = j * nx + i, e = edgeDistance(x, z); keep[k] = e < REACH ? 1 : 0;
      const s = e < REACH + 12 ? siteAt(x, z) : { h: demAt(x, z), kind: 4, way: 99 }; pos.set([x, s.h, z], k * 3);
      const broad = .88 + .24 * vnoise(x * .02 + 11, z * .02 + 5), fine = .92 + .16 * vnoise(x * .6, z * .6), lit = s.kind === 4 ? .8 + .4 * vnoise(x * .12 + 3, z * .12 + 7) : 1; // (the floor dappled: crowns' gaps)
      for (let q = 0; q < 4; q++) { c.copy(LOOK[KINDS[s.kind]][q]); c.multiplyScalar(q === 3 ? .96 + .06 * vnoise(x * .3, z * .3) : broad * fine * lit); c.toArray(cols[q], k * 3); } } }
  const index = [];
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
    if (keep[a] || keep[b] || keep[d] || keep[e]) index.push(a, d, b, b, d, e); }
  const g = new THREE.BufferGeometry(); g.setIndex(index); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cols[1].slice(), 3)); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })); mesh.receiveShadow = true; mesh.name = 'yahiko ground';
  // the stream's water: a ribbon along its line, a little below the banks
  const wp = [], wi = [];
  const pts = []; for (let i = 1; i < STREAM.length; i++) { const [ax, az] = STREAM[i - 1], [bx, bz] = STREAM[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3); for (let k = 0; k < n; k++) pts.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); }
  pts.push(STREAM[STREAM.length - 1]); for (let i = pts.length - 1; i >= 0; i--) if (edgeDistance(...pts[i]) > 4) pts.splice(i, 1); // (only inside the edge: beyond it the map's own picture)
  pts.forEach(([x, z], k) => { const [px, pz] = pts[Math.max(0, k - 1)], [qx, qz] = pts[Math.min(pts.length - 1, k + 1)], L = Math.hypot(qx - px, qz - pz), ox = -(qz - pz) / L, oz = (qx - px) / L, y = demAt(x, z) - 1.6;
    wp.push(x + ox * 2.6, y, z + oz * 2.6, x - ox * 2.6, y, z - oz * 2.6); if (k) { const a = 2 * k - 2; wi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
  const wg = new THREE.BufferGeometry(); wg.setIndex(wi); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.computeVertexNormals();
  if (wg.attributes.normal.getY(0) < 0) { wi.reverse(); wg.setIndex(wi); wg.computeVertexNormals(); }
  const water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: LOOK.water[1], roughness: .6, metalness: 0 })); water.receiveShadow = true; water.name = '御手洗川';
  return { mesh, water, cols, triangles: index.length / 3 };
}

// ---------- the wood ----------
// Where trees may not stand: the courts and the approach, the buildings, the stream, the deer park's lawn
function clear(x, z) {
  const s = siteAt(x, z); if (s.kind === 1 || s.kind === 2 || s.kind === 3 || s.kind === 5 || s.way < 7.5 || s.stream < (Math.hypot(x - PLAN.tama[0], z - PLAN.tama[1]) < 30 ? 9 : 5)) return true;
  for (const [fx, fz, a, b, t] of FOOT) { const c = Math.cos(t), sn = Math.sin(t), dx = x - fx, dz = z - fz, u = dx * c - dz * sn, v = dx * sn + dz * c; if (Math.abs(u) < a + 3 && Math.abs(v) < b + 3) return true; }
  return false;
}
// How far a tree is from where people are (the courts, the approach), for which trees are built leaf by leaf
const nearPeople = (x, z) => Math.min(lineNear(WAY, x, z).d, rectDist(FRONT, x, z), rectDist(TURN, x, z), rectDist(COMPOUND, x, z), Math.hypot(x - PLAN.rokuen[0], z - PLAN.rokuen[1]) - 20);
// The trees: one list, each { x, z, h, kind: 0 sugi · 1 keyaki · 2 maple · 3 round evergreen, near }. Sugi most (Yahiko's
// wood is cedar: the approach's avenue, the precinct's stands); broadleaves at the open places' edges and along the
// stream (maples by the Tama bridge), more of them up the mountain [est].
export function plantWood(seed = 20261209) {
  const r = rng(seed), out = [], CELL = 7.5;
  for (let z = -780; z < 165; z += CELL) for (let x = -480; x < 480; x += CELL) {
    const px = x + r.range(.1, .9) * CELL, pz = z + r.range(.1, .9) * CELL; if (edgeDistance(px, pz) > -2 || clear(px, pz)) continue;
    const people = nearPeople(px, pz), up = demAt(px, pz), near = people < 42 && pz > -230, by = (lineNear(STREAM, px, pz).d < 14) + (people < 14);
    const pick = r(), sugi = near ? (by ? .55 : .8) : (up < 40 ? .7 : up < 110 ? .55 : .4);
    const kind = pick < sugi ? 0 : (by && r() < .6) || (pz > 50 && r() < .35) ? 2 : r() < .55 ? 1 : 3;
    const h = kind === 0 ? r.range(22, 40) * (near ? 1 : .9) : kind === 2 ? r.range(7, 11) : r.range(11, 20);
    out.push({ x: px, z: pz, h, kind, near, tone: r() });
  }
  // the avenue: sugi each side of the approach, 9–12 m apart, 8–10 m off its line (where none stands yet)
  for (let i = 1; i < WAY.length; i++) { const [ax, az] = WAY[i - 1], [bx, bz] = WAY[i], L = Math.hypot(bx - ax, bz - az), ox = -(bz - az) / L, oz = (bx - ax) / L;
    for (let d = 5; d < L; d += r.range(9, 12)) for (const side of [-1, 1]) { const off = side * r.range(8, 10), x = ax + (bx - ax) * d / L + ox * off, z = az + (bz - az) * d / L + oz * off;
      if (edgeDistance(x, z) < -2 && !clear(x, z) && !out.some(t => Math.abs(t.x - x) < 4.5 && Math.abs(t.z - z) < 4.5)) out.push({ x, z, h: r.range(30, 42), kind: 0, near: true, tone: r() }); } }
  out.push({ x: PLAN.shinboku[0], z: PLAN.shinboku[1], h: 24, kind: 1, near: true, tone: .5 }); // the sacred tree (御神木), an old keyaki [est: species and height]
  return out;
}

// One asset built a few ways (seeds, sizes), each drawn at many trunks: InstancedMeshes, a mesh's own place in its asset kept
function instanced(name, sources, trees, ground, label) {
  const group = new THREE.Group(); group.name = label; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  sources.forEach(({ object, height }, v) => {
    const mine = trees.filter((t, i) => t.variant === v); if (!mine.length) return;
    object.updateMatrixWorld(true);
    object.traverse(o => { if (!o.isMesh) return;
      const m = new THREE.InstancedMesh(o.geometry, o.material, mine.length); m.customDepthMaterial = o.customDepthMaterial; m.name = name + '：' + (o.name || v);
      mine.forEach((t, i) => { const k = t.h / height, sq = 1 + (t.tone - .5) * .16; m4.compose(p.set(t.x, ground(t.x, t.z) - .15, t.z), q.setFromAxisAngle(Y, t.tone * 37.7 % 6.283), s.set(k * sq, k, k / sq)).multiply(o.matrixWorld); m.setMatrixAt(i, m4); });
      m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); group.add(m); });
  });
  return group;
}

async function buildWood(rest, trees, ctxOf, season) {
  const ground = heightAt, group = new THREE.Group(); group.name = 'wood';
  // the sugi: six of them, 12–17 m as built, drawn at 22–42 m
  const near = trees.filter(t => t.near), sugi = near.filter(t => t.kind === 0), broad = near.filter(t => t.kind !== 0);
  const sugiSrc = []; for (let v = 0; v < 6; v++) { await rest(); const height = 12 + v; sugiSrc.push({ object: buildAsset('sugi', { height, wide: [.78, .9, .84, 1, .8, .95][v] }, ctxOf(61 + v, () => 0)).object, height }); }
  sugi.forEach((t, i) => { t.variant = (hash2(t.x * 3, t.z * 3) * 6) | 0; });
  group.add(instanced('日本杉', sugiSrc, sugi, ground, '日本杉'));
  // the broadleaves near: keyaki, maple, an evergreen oak, grown again when the season turns. The library's tree-round
  // (flora/tree-grove.js plants it at these trunks): its leaf cards open in WebGPU too (b4-crown) and a far tree keeps
  // its sprays (b5-scenetrees), so it no longer stands bare from above (b4-crown: why flora/leafy-tree.js stood in)
  const KIND = [null, 'keyaki', 'momiji', 'shii'], stemsNear = broad.map(t => ({ x: t.x, z: t.z, y: ground(t.x, t.z) - .15, h: t.h, kind: KIND[t.kind], tone: t.tone }));
  let leaves = null, far = null;
  const grow = async k => {
    await rest(); const g = buildAsset('tree-grove', { stems: stemsNear, variants: 3 }, ctxOf(141, () => 0, k)).object; g.name = '阔叶（近）';
    // the rest of the wood: one crown a tree (flora/wood-crowns.js)
    const stems = trees.filter(t => !t.near).map(t => ({ x: t.x, z: t.z, h: t.h, kind: t.kind === 0 ? 0 : t.kind === 2 ? 2 : 1, tone: t.tone }));
    await rest(); const f = buildAsset('wood-crowns', { stems }, ctxOf(301, heightAt, k)).object; f.name = '远林';
    return { g, f };
  };
  ({ g: leaves, f: far } = await grow(season)); group.add(leaves, far);
  return { group, counts: { sugi: sugi.length, broad: broad.length, far: trees.length - near.length },
    async setSeason(k) { const next = await grow(k), holder = new THREE.Group(); holder.name = 'wood ' + k;
      for (const o of [leaves, far]) { o.traverse(m => { if (!m.isMesh) return; m.geometry.dispose(); m.material.dispose(); m.dispose?.(); }); o.removeFromParent(); }
      leaves = next.g; far = next.f; holder.add(leaves, far); group.add(holder); return holder; } };
}

// ---------- the shrine ----------
let ALONE = false; // (alone on a page, no renderer passed: standalone-look.js)
function buildShrine(snow, wind, gain) {
  const group = new THREE.Group(); group.name = 'shrine (asset library)'; FOOT.length = 0;
  const put = (name, params, [x, z], ry = 0, seed = 1, { unit = 1, y = null, foot = null } = {}) => {
    const o = buildAsset(name, params, makeContext({ seed, snow, wind, gain, unit })).object; o.position.set(x, y ?? heightAt(x, z), z); o.rotation.y = ry; group.add(o);
    if (foot) FOOT.push([x, z, foot[0], foot[1], ry]); return o; };
  const cH = courtHeight(), tH = cH + TERRACE.up;
  // the inner precinct: the main hall on its terrace, the worship hall, the offering hall between (幣殿 and the stone corridor), a wing
  put('shrine-honden', {}, PLAN.honden, 0, 4, { y: tH, foot: [8, 9] });
  put('shrine-haiden-great', {}, PLAN.haiden, 0, 3, { y: cH, foot: [10, 9] });
  put('shrine-kairo', { length: 18, width: 4.2 }, PLAN.heiden, Math.PI / 2, 5, { y: cH, foot: [9, 2] });
  put('shrine-hall', { length: 13, width: 11, height: 3.6, walls: 1, roof: 0, floor: .6 }, PLAN.wing, 0, 6, { y: cH, foot: [6.5, 5.5] });
  // the corridors round the court, the gate in the front line between two buildings (the amulet office west)
  const { x0, x1, z0, z1 } = COMPOUND;
  put('shrine-kairo', { length: z1 - z0 - 8, width: 3.6 }, [x0 + 1.8, (z0 + z1) / 2 - 4], Math.PI / 2, 7, { y: cH });
  put('shrine-kairo', { length: z1 - z0 - 8, width: 3.6 }, [x1 - 1.8, (z0 + z1) / 2 - 4], -Math.PI / 2, 8, { y: cH });
  put('shrine-kairo', { length: 24, width: 3.6 }, [x0 + 12, z0 + 1.8], 0, 9, { y: cH }); put('shrine-kairo', { length: 8, width: 3.6 }, [x1 - 5.6, z0 + 1.8], 0, 10, { y: cH });
  put('shrine-gate', {}, PLAN.gate, 0, 11, { y: cH, foot: [6.5, 3.6] });
  put('shrine-hall', { length: 20, width: 8, height: 3.4, walls: 3, roof: 0, floor: .3 }, PLAN.juyoWest, 0, 12, { y: cH, foot: [10, 4] });
  put('shrine-hall', { length: 21, width: 8, height: 3.4, walls: 1, roof: 0, floor: .3 }, PLAN.gateEast, 0, 13, { y: cH, foot: [10.5, 4] });
  put('shrine-hall', { length: 30, width: 26, height: 5.2, walls: 1, roof: 0, floor: .8 }, PLAN.kitoden, 0, 14, { foot: [15, 13] });   // the prayer hall (祈祷殿)
  // the precinct's other buildings, where OpenStreetMap has them (sizes from their outlines; heights [est])
  put('shrine-hall', { length: 60, width: 16, height: 4, walls: 1, roof: 0, floor: .5 }, PLAN.shamusho, Math.PI / 2, 15, { foot: [30, 8] });   // the office (社務所)
  put('shrine-hall', { length: 14, width: 10, height: 3.4, walls: 2, roof: 1, floor: .4 }, PLAN.annex, 0, 16, { foot: [7, 5] });
  put('shrine-hall', { length: 34, width: 18, height: 3.8, walls: 1, roof: 0, floor: .4 }, PLAN.kyukei, 0, 17, { foot: [17, 9] });       // the visitors' rest house (参拝者休憩所)
  put('kagura-den', {}, PLAN.kagura, .35, 18, { foot: [5, 5] });                                                                              // the dance pavilion (舞殿)
  put('shrine-hall', { length: 8, width: 5, height: 3, walls: 2, roof: 1, floor: .6 }, PLAN.gakusha, .35, 19, { foot: [4, 2.5] });        // the music hall (楽舎)
  put('shrine-hall', { length: 24, width: 14, height: 4, walls: 1, roof: 0, floor: .6 }, PLAN.sanshu, .35, 20, { foot: [12, 7] });       // the assembly hall (参集殿)
  put('shrine-hall', { length: 20, width: 12, height: 3.6, walls: 1, roof: 0, floor: .5 }, PLAN.saikan, .35, 21, { foot: [10, 6] });     // the purification hall (斎館)
  put('shrine-hall', { length: 8, width: 5, height: 2.8, walls: 2, roof: 1, floor: .2 }, PLAN.shinme, 0, 22, { foot: [4, 2.5] });       // the sacred horse's stable (神馬舎)
  put('torii', { width: 5, height: 6 }, PLAN.torii2, 0, 23, { unit: 1.35, foot: [4, .4] });                                                 // the second torii
  put('temizuya', {}, PLAN.temizuya, Math.PI / 2, 24, { foot: [2.6, 1.9] });
  put('shrine-hall', { length: 12, width: 6, height: 3, walls: 0, roof: 1, floor: .2 }, PLAN.emaden, Math.PI / 2, 25, { foot: [6, 3] });  // the votive tablets' hall (絵馬殿)
  put('shrine-hall', { length: 12, width: 6, height: 3, walls: 3, roof: 1, floor: .2 }, PLAN.juyo, Math.PI, 26, { foot: [6, 3] });        // the amulet counter (授与所), facing the approach
  put('shrine-hall', { length: 30, width: 20, height: 5, walls: 1, roof: 0, floor: .8 }, PLAN.homotsu, Math.PI / 2, 27, { foot: [15, 10] }); // the treasure hall (宝物殿)
  put('shrine-hall', { length: 8, width: 4, height: 2.4, walls: 2, roof: 1, floor: 0 }, PLAN.keisha, 0, 28, { foot: [4, 2] });           // the Japanese fowl's house (日本鶏舎)
  put('kagura-den', {}, PLAN.sumo, 0, 29, { foot: [5, 5] });                                                                                 // the sumo ring's roof (相撲場 [est: its look])
  // the sacred tree in its stone fence (御神木), the old main hall's site in another
  FOOT.push([...PLAN.shinboku, 3, 3, 0]); // (the tree itself is the wood's: plantWood, so it turns with the season)
  put('tamagaki', { radius: 5 }, PLAN.shinboku, 0, 31);
  put('tamagaki', { length: 14 }, [PLAN.kyuhonden[0], PLAN.kyuhonden[1] - 5], 0, 32); put('tamagaki', { length: 14 }, [PLAN.kyuhonden[0], PLAN.kyuhonden[1] + 5], 0, 33);
  // the bridges and the first torii, turned to the approach's leg they stand on; the Tama bridge across the stream
  const leg = (a, b) => Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  put('stone-bridge', { length: 11, width: 5, rise: .7 }, PLAN.bridge, leg(WAY[3], WAY[5]), 34, { y: demAt(...PLAN.bridge) });
  put('ryobu-torii', { width: 5.4, height: 6.4 }, PLAN.torii1, leg(WAY[4], WAY[6]), 35, { foot: [3.5, 1] });
  put('tama-bridge', { length: 7, width: 2.2 }, PLAN.tama, 0, 36, { y: demAt(...PLAN.tama) - .2 });
  // the deer park: a ring of wooden fence; the deer
  put('post-fence', { radius: 12, aspect: 1.6 }, PLAN.rokuen, 0, 37);
  let seed = 40;
  // stone lanterns in pairs along the approach, round the front court
  for (let i = 1; i < WAY.length - 1; i++) { const [ax, az] = WAY[i - 1], [bx, bz] = WAY[i], L = Math.hypot(bx - ax, bz - az), ox = -(bz - az) / L, oz = (bx - ax) / L;
    for (let d = 6; d < L - 4; d += 12) for (const side of [-1, 1]) { const x = ax + (bx - ax) * d / L + ox * side * 5.4, z = az + (bz - az) * d / L + oz * side * 5.4;
      if (lineNear(STREAM, x, z).d > 6 && Math.abs(z - PLAN.torii2[1]) > 3) put('stone-lantern', {}, [x, z], Math.atan2(-ox * side, -oz * side), seed++, { unit: 1.4 }); } }
  for (const x of [-20, 40]) for (const z of [-30, -5, 20, 45]) put('stone-lantern', {}, [x, z], x < 0 ? -Math.PI / 2 : Math.PI / 2, seed++, { unit: 1.5 });
  return group;
}

// The living: visitors along the approach and at the hall, a family at the ablution basin; deer in their park [est]
function buildLife(snow, wind, gain) {
  const group = new THREE.Group(); group.name = 'people and deer'; let seed = 700;
  const put = (name, params, x, z, tx, tz) => { const o = buildAsset(name, params, makeContext({ seed: seed++, snow, wind, gain })).object; o.position.set(x, heightAt(x, z), z); o.rotation.y = Math.atan2(-(tz - z), tx - x); group.add(o); };
  const walk = (outfit, x, z, tx, tz) => put('person', { outfit, pose: 0, size: outfit === 3 ? 1 : .95 + .1 * ((seed * 7) % 3) / 2 }, x, z, tx, tz);
  for (const [dx, dz, o] of [[-.8, 0, 2], [.6, .4, 2], [0, 1.2, 3]]) walk(o, 1.5 + dx, 30 + dz, 1.5, -40);        // a family going up to the gate
  for (const [x, z, o] of [[-1.2, 66, 0], [.8, 67, 0]]) walk(o, x, z, 0, 120);                                     // two coming back
  for (const [x, z, o] of [[-50, 111, 2], [-49, 112.5, 2], [-80, 119, 0]]) walk(o, x, z, 0, 96);                 // on the approach's leg
  for (const dx of [-1.8, 0, 2]) walk(2, dx, -75.5, 0, -100);                                                      // at the offertory
  for (const [x, z] of [[-6, 90.5], [-4.5, 90.8]]) walk(2, x, z, -6, 87);                                          // at the ablution basin
  walk(1, PLAN.juyo[0] + 1, PLAN.juyo[1] - 4, PLAN.juyo[0], PLAN.juyo[1]);
  const [dx, dz] = PLAN.rokuen;
  for (const [x, z, stag, pose, tx] of [[-6, -2, 1, 0, 1], [-1, 3, 0, 1, 4], [4, -1, 0, 1, -3], [7, 4, 0, 2, 12], [-10, 3, 0, 0, -3], [2, -6, 0, 2, 9]]) put('deer', { stag, pose }, dx + x, dz + z, dx + tx, dz + z + 2);
  for (const [x, z] of [[-2, -14], [3, -15]]) walk(3, dx + x, dz + z, dx, dz);                                     // children at the fence
  return group;
}

// ---------- the scene ----------
export default {
  id: YAHIKO_SCENE.id, anchor: YAHIKO_SCENE.lonlat, heading: HEADING,
  bounds: { radius: YAHIKO_SCENE.radius, near: 16, apron: APRON, edge: { points: EDGE } },
  async build({ signal, season, renderer, dem } = {}) {
    ALONE = !renderer; const resources = new SceneResources(signal);
    try {
      if (!dem) dem = await (await fetch(DEM_URL, { signal })).json();
      useDem(dem); return await buildScene(resources, SEASONS.includes(season) ? season : 'summer');
    } catch (error) { resources.dispose(); throw error; }
  }
};

async function buildScene(resources, initialSeason) {
  const rest = breather(() => resources.check());
  resources.check();
  const group = new THREE.Group(); group.name = 'yahiko'; if (ALONE) liftShadows(group);
  resources.own(group, { materials: [] });
  const gain = { value: ALONE ? ALONE_GAIN : MAP_GAIN }, snow = { value: 0 }, wind = { ...WIND, time: { value: 0 } };
  const ground = await buildGround(rest); group.add(ground.mesh, ground.water);
  group.add(buildShrine(snow, wind, gain)); await rest();
  group.add(buildLife(snow, wind, gain)); await rest();
  const trees = plantWood(); await rest();
  const ctxOf = (seed, at, k = initialSeason) => makeContext({ seed, season: k, heightAt: at, gain, wind, snow });
  const wood = await buildWood(rest, trees, ctxOf, initialSeason); group.add(wood.group);
  group.userData.counts = { ...wood.counts, ground: ground.triangles };
  let season = initialSeason, pending = null, ready = null;
  const paint = k => { ground.mesh.geometry.attributes.color.array.set(ground.cols[k]); ground.mesh.geometry.attributes.color.needsUpdate = true; ground.water.material.color.copy(LOOK.water[k]); };
  paint(SEASONS.indexOf(season)); ground.mesh.frustumCulled = false;
  return { group, heightAt, staticTransforms: true,
    update(t, env) {
      if (resources.closed) return;
      snow.value = env?.roofSnow ?? 0; wind.time.value = t || 0;
      if (ready) { const o = ready; ready = null; return o; } // (the new trees: scene-switch.js puts them on the scene's layer)
      if (!pending && env?.season && env.season !== season && SEASONS.includes(env.season)) { season = env.season; paint(SEASONS.indexOf(season));
        pending = wood.setSeason(season).then(o => { pending = null; if (resources.closed) return; ready = o; }, e => { pending = null; if (!resources.closed) console.warn('yahiko: season', e); }); }
    },
    dispose() { resources.dispose(); } };
}
