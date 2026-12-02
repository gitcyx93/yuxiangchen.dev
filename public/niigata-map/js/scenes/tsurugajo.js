// Tsuruga Castle in Aizu-Wakamatsu (鶴ヶ城, 会津若松城) as a scene the picture changes over to (scene-switch.js): the
// five-roofed keep on its stone base in the north-west of the honmaru, the turrets joined to it running south to the
// Kurogane gate and the Hoshii turret, the honmaru's high stone walls standing in the wet moat, the red-railed Rōka
// bridge across the east moat, cherries along the banks. Built in metres, y up, the keep's centre at the origin, +x
// east, +z south. The buildings, walls and bridge are the asset library's (js/assets/buildings/castle.js); the trees
// are the map's own leaf-by-leaf trees (app/pilots/piecewise/trees.js), no grass tufts.
//
// Where the numbers come from (gathered 2026-11-26; [est] is an estimate, not a published figure):
//   keep: 5 roofs, 5 floors, rebuilt 1965 in concrete; an 11 m stone base of rough fieldstone (野面積み) and a building of
//     25.15 m, 36.15 m in all; red glazed tile again since 2011; white plaster; gables on the 2nd and 3rd storeys —
//     ja.wikipedia 会津若松城; heiwa-ga-ichiban.jp/oshiro/aiduwakamatsu; 石田明夫 aidu.server-shared.com/~ishida-a/page059.html.
//     The plan (first storey about 22 × 20 m), how the storeys narrow, the windows: [est]. The model's ridge is at
//     about 37 m above the honmaru, a metre over the published 36.15 m.
//   joined turrets: keep → 続櫓 → 鉄門 → 南走長屋 (2.5 × about 18 ken, 1 storey) → 干飯櫓 (5 × 4 ken below, 4 × 3 above,
//     the honmaru's south-west corner) — Aizu-Wakamatsu city (city.aizuwakamatsu.fukushima.jp/docs/2018071100053/);
//     where they stand: OpenStreetMap. Their footings and how the chain bends: [est].
//   Rōka bridge: 19.1 × 5.5 m, hinoki, red lacquered rails, across the east moat — the builder's record
//     (aichiken-jsk.com/shaji_works/284/); its place: OpenStreetMap. The piers: [est].
//   stone walls: about 20 m by the bridge and on the east (ja.wikipedia; 石田明夫 gives 16.2 m) — here 15 m from the moat's
//     bed [est: a shallower scene keeps the honmaru and the surrounding ground near the map's]. Batter: [est].
//   honmaru: a pentagon about 200 m across, the keep in its north-west (en.wikipedia); the outline here: [est], from
//     OpenStreetMap's buildings. Moat widths: [est] (13 m where the bridge crosses, as its length says; wider elsewhere).
//   cherries: about 1,000 trees (Somei-yoshino and others) — ANA travel planner; where they stand: [est], along the banks.
import * as THREE from 'three';
import { SceneResources, breather } from './scene-resources.js';
import { buildTreeSet, TREE_U } from '../../app/pilots/piecewise/trees.js';
import { buildAsset, makeContext } from '../assets/index.js';
import { batter } from '../assets/parts/castle.js';
import { canopyMaterial } from './canopy.js';
import { ALONE_GAIN, MAP_GAIN, liftShadows } from './standalone-look.js';

export const TSURUGAJO_SCENE = Object.freeze({ id: 'tsuruga', name: '鹤之城', lonlat: [139.92977, 37.48772], radius: 170, enter: 1.8, exit: 2.2 });
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const SIZE = 600, SEG = 300;
const HON = 8, BED = -7, WATER = -5.5, OUT = 7; // the honmaru's top, the moat's bed and water, the ground round the moat
const WALL = { h: HON - BED, setback: 4 }, BANK = { h: OUT - BED, setback: 2.6 };
// the honmaru's outline, corners counter-clockwise on the page (x east, z south) [est], and the moat's width beyond each side
const HONMARU = [[-46, -42], [-46, 166], [80, 172], [150, 122], [150, -42]];
const MOAT = [30, 26, 24, 13, 28]; // beyond the side that starts at the same corner; 13 m at the east, where the bridge is
const BRIDGE = { z: 23, length: 21 };
const KEEP_AT = [0, 0];
let ALONE = false; // (alone on a page, no renderer passed: standalone-look.js)

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash2(xi, yi) * (1 - u) + hash2(xi + 1, yi) * u) * (1 - v) + (hash2(xi, yi + 1) * (1 - u) + hash2(xi + 1, yi + 1) * u) * v; }
function rng(seed) { let s = seed >>> 0; const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; r.range = (a, b) => a + (b - a) * r(); return r; }

// the moat's outer edge: each side of the honmaru moved out by its moat's width, the corners where the moved sides meet
function offsetRing(ring, widths) {
  const n = ring.length, lines = ring.map((p, i) => { const q = ring[(i + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz), ox = -dz / l, oz = dx / l; // (outward: the faces' side, parts/castle.js stoneFace)
    return { p: [p[0] + ox * widths[i], p[1] + oz * widths[i]], d: [dx / l, dz / l] }; });
  return lines.map((L, i) => { const M = lines[(i + n - 1) % n], den = M.d[0] * L.d[1] - M.d[1] * L.d[0], t = ((L.p[0] - M.p[0]) * L.d[1] - (L.p[1] - M.p[1]) * L.d[0]) / den; return [M.p[0] + M.d[0] * t, M.p[1] + M.d[1] * t]; });
}
const OUTER = offsetRing(HONMARU, MOAT);
// signed distance to a ring (negative inside)
function ringDistance(v, x, z) {
  const n = v.length; let d = Infinity, inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [ax, az] = v[j], [bx, bz] = v[i], ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez));
    d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t));
    if ((az > z) !== (bz > z) && x < ax + (z - az) * ex / ez) inside = !inside;
  }
  return inside ? -d : d;
}
const unbatter = f => 1 - Math.sqrt(clamp(1 - f)); // the height share where the batter has stepped back f of its setback
// where the plaza of packed earth lies round the keep and its turrets
const PLAZA = [[0, 0, 34], [-14, 40, 14], [-19, 60, 14], [-28, 78, 12], [-36, 98, 13]];
const plazaAt = (x, z) => Math.max(...PLAZA.map(([px, pz, r]) => 1 - sstep(r * .7, r + 4, Math.hypot(x - px, z - pz) + (vnoise(x * .15, z * .15) - .5) * 5)));
// the paths: from the bridge across the honmaru to the gate, and round the moat outside
const pathAt = (x, z) => { const a = Math.abs(z - BRIDGE.z - (x - 150) * .12) < 2.4 && x > 40 && x < 150, b = Math.abs(ringDistance(OUTER, x, z) - BANK.setback - 6) < 2; return a || b; };

// What the ground is: height and kind. kind: 0 lawn · 1 earth (plaza, paths) · 2 under the stone walls · 3 moat bed · 4 bank
export function siteAt(x, z) {
  const dh = ringDistance(HONMARU, x, z), dO = ringDistance(OUTER, x, z), r = Math.hypot(x, z);
  let h, kind;
  if (dh < -WALL.setback) { h = HON; kind = plazaAt(x, z) > .5 || pathAt(x, z) ? 1 : 0; }
  else if (dh < 0) { h = BED + WALL.h * unbatter(-dh / WALL.setback) - .9; kind = 2; } // (behind the face: the stones cover it)
  else if (dO < 0) { h = BED; kind = 3; }
  else if (dO < BANK.setback) { h = BED + BANK.h * unbatter(dO / BANK.setback) - .9; kind = 2; }
  else { h = OUT; kind = pathAt(x, z) ? 1 : dO < BANK.setback + 4 ? 4 : 0; }
  const edge = 1 - sstep(262, SIZE / 2 - 4, r); // out to the map's own ground at 0
  return { h: h * edge + (kind === 0 ? (vnoise(x * .05, z * .05) - .5) * .5 * edge : 0), kind, dh, dO, r };
}
export const heightAt = (x, z) => siteAt(x, z).h;

const C = list => list.map(h => new THREE.Color(h));
// the plaza and paths are pale gravel, not earth (photo 若松城（鶴ヶ城）20220917-P1003471: about 186/183/175); the moat a deep green
const LOOK = {
  lawn: C(['#a8c468', '#94b85a', '#b4b468', '#eef1f4']), earth: C(['#dcd6c8', '#ded8c8', '#dad4c4', '#eef0f0']), wall: C(['#5d5a52', '#5d5a52', '#5d5a52', '#d8dadc']),
  bed: C(['#5a6a5a', '#566656', '#5a6458', '#7a848c']), bank: C(['#9ab860', '#88ac52', '#a8a45c', '#e2e6ea']),
  water: C(['#6eb4c0', '#5aa8b8', '#62a4b0', '#9fb4c0']), // (the map's lake and river teal-blue, bright)
};

async function buildGround(rest) {
  const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, n = p.count, cols = SEASONS.map(() => new Float32Array(n * 3)), c = new THREE.Color(), forest = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (i % (SEG + 1) === 0) await rest();
    const x = p.getX(i), z = p.getZ(i), s = siteAt(x, z); p.setY(i, s.h);
    // the park round the moat is wooded (the 1976 air photo on Commons, Aizu Wakamatsu Castle air: dark crowns on every
    // bank and the outer grounds), painted as a canopy (canopy.js) beyond the outer path; the honmaru stays open
    forest[i] = s.kind === 0 && s.dO > BANK.setback + 9 ? sstep(BANK.setback + 9, BANK.setback + 22, s.dO + (vnoise(x * .03, z * .03) - .5) * 14) : 0;
    const broad = .88 + .24 * vnoise(x * .02 + 11, z * .02 + 5), fine = .94 + .12 * vnoise(x * .7, z * .7);
    const key = ['lawn', 'earth', 'wall', 'bed', 'bank'][s.kind];
    for (let k = 0; k < 4; k++) { c.copy(LOOK[key][k]); c.multiplyScalar(k === 3 ? .97 + .06 * vnoise(x * .3, z * .3) : broad * fine); c.toArray(cols[k], i * 3); }
  }
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(cols[1].slice(), 3));
  g.setAttribute('aForest', new THREE.BufferAttribute(forest, 1));
  const canopy = canopyMaterial({ cell: 6, sugi: .3 });
  const mesh = new THREE.Mesh(g, canopy); mesh.receiveShadow = true; mesh.name = 'tsurugajo ground'; mesh.userData.canopy = canopy;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(SIZE - 40, SIZE - 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: LOOK.water[1], roughness: .25, metalness: 0, transparent: true, opacity: .9, depthWrite: false }));
  water.position.y = WATER; water.receiveShadow = true; water.name = 'moat';
  return { mesh, water, cols };
}

// No grass tufts (user 11-26: simple and bright, as the Ouchi-juku scene): the lawns are mown, their colour is the ground's.

// The trees: cherries along the moat's banks inside and out [est: the castle's thousand cherries, fewer and each a whole
// tree], a few black pines in the honmaru, keyaki in the outer grounds. In spring the cherries flower (their leaves
// turn the blossom's pale pink), in autumn they turn, in winter they are bare; the pines stay green.
const CELL = 46;
async function buildTrees(r, rest, taken) {
  const cells = new Map();
  const place = (x, z, kind, h, noNear = false) => { const s = siteAt(x, z); if (s.kind === 2 || s.kind === 3 || taken(x, z)) return;
    const key = (kind === 'cherry' ? 'c' : 'o') + Math.floor(x / CELL) + ',' + Math.floor(z / CELL); if (!cells.has(key)) cells.set(key, { cherry: kind === 'cherry', i: Math.floor(x / CELL), j: Math.floor(z / CELL), list: [] });
    cells.get(key).list.push({ x, y: s.h - .1, z, h, kind, noNear }); };
  const along = (ring, from, to, step, kind, h) => { for (let i = 0; i < ring.length; i++) { const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], L = Math.hypot(bx - ax, bz - az), ox = -(bz - az) / L, oz = (bx - ax) / L;
    for (let d = r() * step; d < L; d += step * (.7 + .6 * r())) { const off = from + (to - from) * r(), x = ax + (bx - ax) * d / L + ox * off, z = az + (bz - az) * d / L + oz * off; if (Math.hypot(x, z) < 250) place(x, z, kind, h * (.8 + .4 * r()), Math.hypot(x, z) > 120); } } }; // (beyond 120 m: no leaf-by-leaf tier)
  along(HONMARU, -WALL.setback - 4, -WALL.setback - 12, 9, 'cherry', 7.5);        // inside the honmaru's walls
  along(OUTER, BANK.setback + 4, BANK.setback + 14, 8, 'cherry', 8);             // on the outer banks
  along(OUTER, BANK.setback + 18, BANK.setback + 48, 16, 'keyaki', 13);           // the outer grounds
  // inside the honmaru: black pines standing alone and cherries in groups on the lawns [est]
  for (const [x, z] of [[40, -20], [56, -28], [70, 12], [96, 60], [112, -14], [30, 120], [60, 140], [-20, 140], [118, 30], [8, 92]]) place(x + r() * 4, z + r() * 4, 'pine', 10 + r() * 4);
  for (const [cx, cz, n] of [[60, 80, 6], [100, 100, 5], [20, 150, 5], [85, 25, 4], [-25, 120, 4]]) for (let i = 0; i < n; i++) place(cx + (r() - .5) * 26, cz + (r() - .5) * 20, 'cherry', 7 + r() * 2.5);
  const blossom = { uAutumn: { value: 0 }, uSpring: { value: 0 } };
  const yearly = (src, cherry) => { const m = src.clone(); m.onBeforeCompile = (sh, rd) => { src.onBeforeCompile(sh, rd); Object.assign(sh.uniforms, blossom);
      sh.vertexShader = 'varying vec3 vLeafW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  { vec4 lw = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
    lw = instanceMatrix * lw;
  #endif
    vLeafW = (modelMatrix * lw).xyz; }`);
      sh.fragmentShader = 'uniform float uAutumn, uSpring; varying vec3 vLeafW;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', `{ float lfL = dot(diffuseColor.rgb, vec3(.3, .59, .11));
  ${cherry ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .8, .82) * (.72 + lfL * 1.15), uSpring * .9);' : 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.2, .82) + vec3(.03, .05, 0.), uSpring * .8);'}
  float hue = fract(sin(dot(floor(vLeafW.xz / 5.), vec2(12.9898, 78.233))) * 43758.5453); // (by place: the cherries' autumn is orange, red and brown, not one yellow)
  vec3 autumn = hue < .35 ? vec3(2.4, 1.05, .25) : hue < .55 ? vec3(2.3, .8, .22) : hue < .85 ? vec3(2.4, 1.4, .32) : vec3(1.7, 1.2, .4); // (ochre, orange, gold, olive-brown: the map's autumn, no pink-reds)
  diffuseColor.rgb = mix(diffuseColor.rgb, lfL * autumn * (.9 + .3 * smoothstep(.1, .4, lfL)), uAutumn * .94); }
#include <roughnessmap_fragment>`); };
    m.customProgramCacheKey = () => 'tsuruga-leaves-' + cherry; return m; };
  const group = new THREE.Group(), leaves = [], materials = []; group.name = 'trees'; let count = 0;
  for (const { i, j, list, cherry } of cells.values()) {
    await rest();
    const cx = (i + .5) * CELL, cz = (j + .5) * CELL, sphere = new THREE.Sphere(new THREE.Vector3(cx, heightAt(cx, cz) + 8, cz), CELL * .72 + 22);
    const set = buildTreeSet(list, 7100 + i * 71 + j * 13 + (cherry ? 5 : 0), { sphere }), dm = yearly(set.material, cherry); materials.push(set.material, set.depth, dm); count += list.length;
    for (const m of set.group.children) if (m.userData.deciduous) { m.material = dm; leaves.push(m); }
    group.add(set.group);
  }
  group.userData.trees = count;
  return { group, materials, setSeason(k) { blossom.uSpring.value = k === 0 ? 1 : 0; blossom.uAutumn.value = k === 2 ? 1 : 0; for (const m of leaves) m.visible = k !== 3; } };
}

// The castle: the asset library's keep, turrets, walls and bridge, each put where it stands.
function buildCastle(snow, wind) {
  const group = new THREE.Group(); group.name = 'castle (asset library)'; const gain = { value: ALONE ? ALONE_GAIN : MAP_GAIN };
  const put = (name, params, x, y, z, ry, seed) => { const o = buildAsset(name, params, makeContext({ seed, snow, wind, gain })).object; o.position.set(x, y, z); o.rotation.y = ry; group.add(o); return o; };
  const keep = put('tenshu', {}, KEEP_AT[0], HON, KEEP_AT[1], Math.PI, 3); // (its main face to the south)
  // the joined turrets, from the keep south to the gate, on to the Hoshii turret in the south-west corner [where: OSM; est]
  const along = (name, params, [ax, az], [bx, bz], seed) => put(name, { ...params, length: Math.hypot(bx - ax, bz - az) }, (ax + bx) / 2, HON, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), seed);
  along('yagura', { width: 6, footing: 2.2 }, [-9, 15], [-16, 50], 21);                    // 続櫓 (走長屋)
  put('yagura', { length: 14, width: 10, footing: 4.6, gate: 1 }, -18.5, HON, 59, 0, 22);  // 鉄門, the gate passing north–south
  along('yagura', { width: 5.6, footing: 2.2 }, [-23, 66], [-33, 91], 23);                // 南走長屋, 2.5 ken wide
  put('yagura', { length: 9.8, width: 7.9, storeys: 2, footing: 2.4 }, -35, HON, 99, Math.PI / 2, 24); // 干飯櫓, 5 × 4 ken
  // the honmaru's walls, one face a side, and the moat's outer banks; the stones larger on the far sides
  HONMARU.forEach(([ax, az], i) => { const [bx, bz] = HONMARU[(i + 1) % HONMARU.length], L = Math.hypot(bx - ax, bz - az), far = Math.hypot((ax + bx) / 2, (az + bz) / 2);
    put('ishigaki', { length: L, height: WALL.h, setback: WALL.setback, size: far > 120 ? 1.45 : 1.15, index: i, corners: 3 }, ax, BED, az, Math.atan2(-(bz - az), bx - ax), 40 + i); });
  OUTER.forEach(([bx, bz], i) => { const [ax, az] = OUTER[(i + 1) % OUTER.length], L = Math.hypot(bx - ax, bz - az); // (walked the other way round: they face the moat)
    put('ishigaki', { length: L, height: BANK.h, setback: BANK.setback, size: 1.6, index: i, corners: 3 }, ax, BED, az, Math.atan2(-(bz - az), bx - ax), 50 + i); });
  // the Rōka bridge across the east moat, from the honmaru's wall top to the outer bank's
  const bx = HONMARU[3][0] - WALL.setback + BRIDGE.length / 2;
  put('rokabashi', { length: BRIDGE.length, width: 5.5, height: HON - WATER + .1 }, bx, WATER, BRIDGE.z, 0, 25);
  buildLife(put);
  // what the trees keep off: the keep's base, the turrets' footprints
  const base = keep.userData.base, taken = (x, z) => (Math.abs(x - KEEP_AT[0]) < base[0] + 6 && Math.abs(z - KEEP_AT[1]) < base[1] + 6) || plazaAt(x, z) > .3 || pathAt(x, z);
  return { group, taken };
}

// The castle's people, by the same rules as Ouchi-juku's (ouchijuku.js buildLife: things in use, small groups, one
// action each; the sources are there): groups walking the way in over the Rōka bridge to the keep, a group taking a
// photograph in front of it, children by the moat, and a ramen cart on the outer grounds by the bridge with its seller
// and two at the counter. Where they stand is made up [est]; carts of this kind stand at the castle's festivals.
// The way in, for a page that walks people along it (app/trip-stops/crowd.js): from the outer grounds, over the bridge,
// across the honmaru to the plaza before the keep. s metres along it, u metres to its left.
const WAY = [[205, 24], [146, 23], [60, 14], [14, 32]];
const WAY_LEN = WAY.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - WAY[i][0], p[1] - WAY[i][1]), 0);
function wayAt(s, u) { let d = Math.max(0, Math.min(WAY_LEN, s));
  for (let i = 1; i < WAY.length; i++) { const [ax, az] = WAY[i - 1], [bx, bz] = WAY[i], L = Math.hypot(bx - ax, bz - az);
    if (d <= L || i === WAY.length - 1) { const t = Math.min(1, d / L), dx = (bx - ax) / L, dz = (bz - az) / L; return [ax + dx * L * t - dz * u, az + dz * L * t + dx * u]; } d -= L; } }
const onBridge = x => x > HONMARU[3][0] - WALL.setback && x < HONMARU[3][0] + 18;
export const STREET = Object.freeze({ length: WAY_LEN, at: wayAt, ground: (x, z) => onBridge(x) && Math.abs(z - BRIDGE.z) < 3 ? HON + .3 : heightAt(x, z) }); // (on the bridge: its deck)
export const LIFE = [];
function buildLife(put) {
  const r = rng(1126), face = (x, z, tx, tz) => Math.atan2(-(tz - z), tx - x); let seed = 600;
  const yAt = (x, z) => onBridge(x) ? HON + .3 : heightAt(x, z);
  const person = (outfit, pose, x, z, tx, tz, role) => { const o = put('person', { outfit, pose }, x, yAt(x, z), z, face(x, z, tx, tz), seed++); o.userData.role = { outfit, ...role }; LIFE.push({ what: 'person', x, z }); return o; };
  // the ramen cart on the outer grounds, its front to the bridge (west)
  const cx = 186, cz = 36, cart = put('yatai', { length: 2.2, stools: 3 }, cx, heightAt(cx, cz), cz, Math.PI, seed++); LIFE.push({ what: 'yatai', x: cx, z: cz }); void cart;
  person(1, 0, cx + .75, cz, cx - 2, cz, { kind: 'vendor', front: [cx - 2, cz] });
  for (const dz of [-.6, .6]) person(2, 2, cx - 1.2, cz + dz, cx, cz + dz, { kind: 'sitter' });
  // groups on the way in (Hitman: groups, not single dots), some with a child
  for (const [g, s] of [20, 55, 95, 140, 190].entries()) { const n = 2 + Math.floor(r() * 3), [tx, tz] = wayAt(s + 20, 0);
    for (let i = 0; i < n; i++) { const ds = (r() - .5) * 2, u = (r() - .5) * 3, [x, z] = wayAt(s + ds, u), kid = i > 0 && r() < .3;
      person(i === 0 && r() < .3 ? 0 : kid ? 3 : 2, 0, x, z, tx, tz, { kind: kid ? 'kid' : 'walker', group: g, s: s + ds, u, leader: i === 0 }); } }
  // a group photographing the keep from the plaza
  for (let i = 0; i < 4; i++) { const x = 6 + i * 1.1, z = 42 + r() * 1.5; person(2, 0, x, z, 0, 0, { kind: 'watcher', at: [0, 0] }); }
  // children by the moat on the outer bank, watching the ducks
  for (let i = 0; i < 2; i++) { const x = 172 + i * 1.5, z = 52; person(3, 0, x, z, 160, 52, { kind: 'kid', at: [x, z] }); }
}

export default {
  id: TSURUGAJO_SCENE.id, anchor: TSURUGAJO_SCENE.lonlat, heading: 0,
  bounds: { radius: TSURUGAJO_SCENE.radius, near: 16, apron: 60 },
  async build({ signal, season, renderer } = {}) {
    ALONE = !renderer; const resources = new SceneResources(signal);
    try { return await buildScene(resources, SEASONS.includes(season) ? season : 'spring'); }
    catch (error) { resources.dispose(); throw error; }
  }
};

async function buildScene(resources, initialSeason) {
  const rest = breather(() => resources.check());
  resources.check();
  const r = rng(20261126), group = new THREE.Group(); group.name = 'tsurugajo'; if (ALONE) liftShadows(group);
  const materials = []; resources.own(group, { materials });
  const ground = await buildGround(rest); group.add(ground.mesh, ground.water);
  const snow = { value: 0 }, wind = { strength: { value: .65 }, direction: { value: new THREE.Vector2(.8, .6) }, time: { value: 0 } };
  const castle = buildCastle(snow, wind); group.add(castle.group); await rest();
  const trees = await buildTrees(r, rest, castle.taken); group.add(trees.group); materials.push(...trees.materials);
  const eye = new THREE.Vector3(); let focal = 1000, season = initialSeason; ground.mesh.frustumCulled = false;
  ground.mesh.onBeforeRender = (renderer, scene, camera) => { if (camera.isOrthographicCamera) return;
    group.worldToLocal(eye.copy(camera.position)); focal = renderer.domElement.clientHeight / 2 * camera.projectionMatrix.elements[5]; };
  function setSeason(k) {
    ground.mesh.geometry.attributes.color.array.set(ground.cols[k]); ground.mesh.geometry.attributes.color.needsUpdate = true; ground.mesh.userData.canopy.userData.setSeason(k);
    ground.water.material.color.copy(LOOK.water[k]);
    trees.setSeason(k);
  }
  setSeason(SEASONS.indexOf(season));
  return { group, heightAt, staticTransforms: true,
    update(t, env) {
      if (resources.closed) return;
      if (env?.season && env.season !== season && SEASONS.includes(env.season)) { season = env.season; setSeason(SEASONS.indexOf(season)); }
      snow.value = env?.roofSnow ?? 0; wind.time.value = t || 0;
      TREE_U.uTime.value = t || 0; TREE_U.uEye.value.copy(eye); TREE_U.uFocalPx.value = focal; if (env?.sunDir) TREE_U.uSunW.value.copy(env.sunDir);
    },
    dispose() { resources.dispose(); } };
}
