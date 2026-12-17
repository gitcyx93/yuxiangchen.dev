import { foliageNodes, bankPlantNodes } from './near-nature-nodes.js';
import { nearGrassNodes } from './grass-carpet-nodes.js';
// The close-up form of the house types a village is made of (house-models.js holds the plain form the map draws from
// afar): the farmhouse, the temple, the neighbourhood shrine in its grove, the apartment block, and the ordinary
// houses: the home, the town house, the storehouse (蔵), the shed, the garden house. Same plot, same footprint, same
// colours as the plain form, so a house only gains detail as the camera comes close (near-houses.js swaps the two).
// A house's yard trees are not here: they are its plot's (house-models.js HOUSE_PLOTS), drawn by the map's trees.
// Built in "u" (1 u = .01 map units, about a metre of the drawn house) and scaled to map units at the end. No scene,
// DOM or placement state. Each model is a list of { key, geometry }: one geometry per material (NEAR_MATERIALS).
import { nearModelNodes } from './map-material-nodes.js';
import * as THREE from 'three';
import { ART } from './art.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROOF_SNOW } from './kit.js';
import { DAY_UNIFORMS } from './daytime.js';
import { landWeights } from './season-blend.js';
import { SEASON_KEYS, SEASON_GLSL, seasonUniforms, seasonPalette, WIND_GLSL, windUniforms } from './season-blend.js';

const U = .01, PI = Math.PI;
const V = (x, y, z) => new THREE.Vector3(x, y, z), col = h => new THREE.Color(h);
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), ONE = V(1, 1, 1);
const TRS = (x = 0, y = 0, z = 0, rot, s) => { _e.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0); _q.setFromEuler(_e); return new THREE.Matrix4().compose(V(x, y, z), _q, s ? (typeof s === 'number' ? V(s, s, s) : V(s[0], s[1], s[2])) : ONE); };
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// texture coordinates in u, so one texture tiles evenly over boxes of any size
function boxUV(g, w, h, d) { const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]); } return g; }
function paint(g, c) { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
function clean(g, matrix, c) {
  if (g.index) g = g.toNonIndexed(); if (matrix) g.applyMatrix4(matrix);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  if (c || !g.attributes.color) paint(g, c || WHITE); g.clearGroups(); return g;
}
const WHITE = col(0xffffff);

// The colours of house-models.js, so the close-up is the same house.
const C = { plaster: col(0xf5f1e7), white: col(0xfaf8f0), timber: col(0xcfa873), wood: col(0x8a5f3e), dark: col(0x4b3d33), frame: col(0xe2d8c4), stone: col(0xb3ad9c),
  brick: col(0xb77b60), steel: col(0x869799), asphalt: col(0x8d9296), line: col(0xf2f0e8), pine: col(0x3f6b4a), leaf: col(0x5f8f55), torii: col(0xd8452f),
  lawn: col(0xb4d68a), soil: col(0x9a7b5c), gravel: col(0xcfc8ba), // (gravel: the design's yard #CFC8BA, b2-house)
  hedge: col(0x4f8a52), shade: col(0x8f8a6e), paper: col(0xf4eedd), post: col(0x4a3a2e), gold: col(0xc69a55) };
const k = (c, f) => c.clone().multiplyScalar(f);
const G = .9; // the plot's top, where a house stands (house-models.js LIFT and ground())

// Pan tiles (桟瓦) as they lie: a roll every `pitch` running up the slope, laid in courses `course` long; each course's
// lower end stands `step` proud of the one below it. The flat sheet under the rolls carries the pans (TEX.roof, drawn
// to the same pitch and course, so the painted pans sit between the built rolls).
const TILE = { pitch: .5, course: .62, w: .25, h: .11, step: .05 };
const tileRnd = rng(7);
class Kit {
  // coarse: an ordinary house (there are many): its roof's rolls are laid in courses twice as long
  constructor(map = new Map(), base = new THREE.Matrix4(), r = rng(1), coarse = false) { this.map = map; this.base = base; this.r = r; this.coarse = coarse; }
  at(x = 0, y = 0, z = 0, ry = 0) { return new Kit(this.map, this.base.clone().multiply(TRS(x, y, z, [0, ry, 0])), this.r, this.coarse); }
  add(key, g, local, c) { if (!this.map.has(key)) this.map.set(key, []); this.map.get(key).push(clean(g, local ? this.base.clone().multiply(local) : this.base, c)); }
  // a box standing on y
  box(key, w, h, d, x, y, z, c, rot) { this.add(key, boxUV(new THREE.BoxGeometry(w, h, d), w, h, d), TRS(x, y + h / 2, z, rot), c); }
  cyl(key, r0, r1, h, x, y, z, c, seg = 8, rot) { this.add(key, new THREE.CylinderGeometry(r1, r0, h, seg), TRS(x, y + h / 2, z, rot), c); }
  // a bar from p to q
  beam(key, p, q, w, h, c) { const L = p.distanceTo(q), m = new THREE.Matrix4().lookAt(p, q, V(0, 1, 0)); m.setPosition(p.clone().add(q).multiplyScalar(.5)); this.add(key, boxUV(new THREE.BoxGeometry(w, h, L), w, h, L), m, c); }
  // one face of a roof: a, b along the eave (left to right, seen from outside), c, d above them; tiles run up the slope
  slope(key, a, b, c, d, colour) {
    const ua = b.clone().sub(a).normalize(), dv = d.clone().sub(a), va = dv.clone().addScaledVector(ua, -dv.dot(ua)).normalize();
    const pts = c.distanceTo(d) < 1e-5 ? [a, b, c] : [a, b, c, a, c, d], g = new THREE.BufferGeometry();
    const tiled = key === 'roof', Lb = a.distanceTo(b), x0 = tiled ? (Lb - Math.floor(Lb / TILE.pitch) * TILE.pitch) / 2 : 0;
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(p => [p.x, p.y, p.z]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap(p => { const r = p.clone().sub(a); return [r.dot(ua) - x0, r.dot(va)]; }), 2));
    g.computeVertexNormals(); this.add(key, g, null, colour);
    if (tiled) this.tiles(a, ua, va, Lb, x0, c, d, colour);
  }
  // the rolls of one roof face, cut to its outline (a hip face narrows upward); the eave gets a thick edge
  tiles(a, ua, va, Lb, x0, c, d, colour) {
    const n = new THREE.Vector3().crossVectors(ua, va); if (n.y < 0) n.negate();
    const rel = p => { const q = p.clone().sub(a); return [q.dot(ua), q.dot(va)]; }, [du, dv] = rel(d), [cu, cv] = rel(c), tone = colour || WHITE;
    const top = x => Math.min(Math.abs(cu - du) < 1e-5 ? dv : dv + (cv - dv) * (x - du) / (cu - du), du > 1e-5 && x < du ? dv * x / du : 1e9, cu < Lb - 1e-5 && x > cu ? cv * (Lb - x) / (Lb - cu) : 1e9);
    const P = (u, v, h) => a.clone().addScaledVector(ua, u).addScaledVector(va, v).addScaledVector(n, h), pos = [], uv = [], colr = [], down = va.clone().negate();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    const tri = (p, q, s, ref, u, v, f) => { if (e1.subVectors(q, p).cross(e2.subVectors(s, p)).dot(ref) < 0) [q, s] = [s, q]; for (const t of [p, q, s]) { pos.push(t.x, t.y, t.z); uv.push(u, v); colr.push(tone.r * f, tone.g * f, tone.b * f); } };
    const { pitch, w, h, step } = TILE, course = TILE.course * (this.coarse ? 2 : 1), across = [[-w / 2, 0], [-w / 4, 1], [w / 4, 1], [w / 2, 0]];
    for (let x = x0; x <= Lb - x0 + 1e-4; x += pitch) { const end = top(Math.min(Math.max(x, 1e-3), Lb - 1e-3)); if (end < .12) continue;
      for (let v0 = 0, j = 0; v0 < end - .05; v0 += course, j++) { const v1 = Math.min(end, v0 + course), f = .9 + .17 * tileRnd(), lo = across.map(([o, t]) => P(x + o, v0 - (j ? 0 : .07), t * (h + step))), hi = across.map(([o, t]) => P(x + o, v1, t * h));
        for (let i = 0; i < 3; i++) { tri(lo[i], lo[i + 1], hi[i + 1], n, x + pitch / 2, v0 + course * .5, f); tri(lo[i], hi[i + 1], hi[i], n, x + pitch / 2, v0 + course * .5, f); }
        tri(lo[0], lo[1], lo[2], down, x + pitch / 2, v0 + course * .5, f * .62); tri(lo[0], lo[2], lo[3], down, x + pitch / 2, v0 + course * .5, f * .62); } }
    if (!pos.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.computeVertexNormals(); this.add(this.coarse ? 'tiles' : 'roof', g); // (an ordinary house's rolls are a batch of their own, which casts no shadow: the sheet under them does)
    this.beam('roof', P(0, -.05, -.07), P(Lb, -.05, -.07), .12, .16, k(tone, .7)); // the eave's edge: the roof has a thickness
  }
  // four faces from one rectangle up to a smaller one (a hip roof, or one band of it); d1 = 0 ends in a ridge
  ring(key, w0, d0, y0, w1, d1, y1, c, ends = true) {
    const e = [V(-w0 / 2, y0, d0 / 2), V(w0 / 2, y0, d0 / 2), V(w0 / 2, y0, -d0 / 2), V(-w0 / 2, y0, -d0 / 2)], t = [V(-w1 / 2, y1, d1 / 2), V(w1 / 2, y1, d1 / 2), V(w1 / 2, y1, -d1 / 2), V(-w1 / 2, y1, -d1 / 2)];
    this.slope(key, e[0], e[1], t[1], t[0], c); this.slope(key, e[2], e[3], t[3], t[2], c);
    if (ends) { this.slope(key, e[1], e[2], t[2], t[1], c); this.slope(key, e[3], e[0], t[0], t[3], c); }
  }
  // a flat triangle (a gable end), facing +x of this kit
  gable(key, d, y, h, x, c) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([x, y, d / 2, x, y, -d / 2, x, y + h, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, d, 0, d / 2, h], 2)); g.computeVertexNormals(); this.add(key, g, null, c); }
  merged() { const out = []; for (const [key, list] of this.map) { const g = mergeGeometries(list); list.forEach(x => x.dispose()); g.scale(U, U, U); g.computeBoundingBox(); g.computeBoundingSphere(); out.push({ key, geometry: g }); } return out; }
}

// ---------- plants ----------
// Faceted, like the map's own trees: each face takes one colour, darker low and inside, lighter toward the top.
function facets(g, base, y0, y1, r, lo = .72, hi = 1.12) {
  if (g.index) g = g.toNonIndexed(); const p = g.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) { const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, t = THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1), f = THREE.MathUtils.lerp(lo, hi, t) * (.92 + .16 * r());
    for (let j = 0; j < 3; j++) { a[(i + j) * 3] = base.r * f; a[(i + j) * 3 + 1] = base.g * f; a[(i + j) * 3 + 2] = base.b * f; } }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function lump(r, detail, seed, amp = .22) { const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, s = seed * 12.9898;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * 3.1 / r + s) * Math.sin(y * 2.7 / r + s * 1.7) * Math.sin(z * 3.3 / r + s * .6); p.setXYZ(i, x * (1 + amp * n), y * (1 + amp * n), z * (1 + amp * n)); }
  return g; }
// The trees of the Echigo plain, as they stand round houses there. No two alike: each takes its height, girth, lean,
// number of boughs and shade of green from the plot's random numbers.
//   cedar 杉        the windbreak behind a farmhouse (屋敷林) and the grove of a shrine or temple; evergreen
//   zelkova ケヤキ   the big broadleaf of groves, temple yards and streets: a vase of limbs, rust in autumn, bare in winter
//   ginkgo イチョウ  temple and shrine yards: upright, yellow in autumn
//   cherry 桜       temple gates, housing estates: wide and low, pink in spring
//   persimmon 柿    one by every farmyard: fruit stays on the bare tree into winter
//   ash はさ木      a row of lopped ash (トネリコ) on the paddy's edge; at harvest poles are tied across and the rice hung
//   pine 松         a trained garden pine; in winter roped from a pole against the snow (雪吊り)
//   camellia ユキツバキ  the prefecture's tree, a low evergreen shrub; red flowers in spring
// What changes with the season is drawn with the 'leaf' material: uv = ( kind, a random number per face ), see LEAF.
const LEAF = { zelkova: 0, cherry: 1, ginkgo: 2, persimmon: 3, ash: 4, fruit: 5, harvest: 6, winter: 7, spring: 8 };
// of: a clump sheds its leaves nearly together (half-shed face by face, it would be shards)
function seasonal(g, kind, r, of) { const n = g.attributes.position.count, a = new Float32Array(n * 2), step = g.index ? n : 3; let h = r ? r() : .5;
  for (let i = 0; i < n; i++) { if (r && i % step === 0) h = of === undefined ? r() : THREE.MathUtils.clamp(of + (r() - .5) * .04, 0, .99); a[i * 2] = kind; a[i * 2 + 1] = h; } g.setAttribute('uv', new THREE.BufferAttribute(a, 2)); return g; }
const UP = V(0, 1, 0);
// a tapering limb from p to q
function limb(K, p, q, r0, r1, c, key = 'wood', kind) { const d = q.clone().sub(p), L = d.length(), g = new THREE.CylinderGeometry(r1, r0, L, 5, 1, true);
  g.applyMatrix4(new THREE.Matrix4().compose(p.clone().add(q).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), ONE)); if (kind !== undefined) seasonal(g, kind); K.add(key, g, null, c); }
const tint = (c, r, a = .12) => new THREE.Color(c.r * (1 - a + 2 * a * r()), c.g * (1 - a * .6 + 1.2 * a * r()), c.b * (1 - a + 2 * a * r()));
// a clump of leaves of a tree that sheds them: grey shading only, the season gives the colour
function clump(K, p, R, kind, r, shade, detail = 1, sy = .8) { const g = lump(R, detail, r() * 9, .24); g.scale(1, sy, 1); g.rotateY(r() * 6.3); g.translate(p.x, p.y, p.z); K.add('leaf', seasonal(facets(g, shade, p.y - R * sy, p.y + R * sy, r, .7, 1.14), kind, r, r())); }
// a cedar: tiers of ragged, drooping boughs on a straight trunk. The plain form is one cone 1.25 h tall (h × 1.7 there).
function cedar(K, x, z, h, r, lift = .26, c = C.pine) { const T = h * 1.7 * 1.25 * .9 * (.84 + .3 * r()), R = h * 1.7 * .36 * .74 * (.72 + .5 * r()), n = 5 + (r() * 4 | 0);
  const old = r() < .35; if (old) lift = Math.min(.6, lift + .12 + .1 * r()); const cc = tint(c.clone().lerp(col(0x66773a), r() * .3), r, .14), bark = k(C.wood, .7 + .2 * r());
  const top = V(x + (r() - .5) * T * .07, G + T, z + (r() - .5) * T * .07), at = t => V(x, G, z).lerp(top, t); limb(K, V(x, G, z), at(.93), T * .03, T * .01, bark);
  if (old) for (let i = 0; i < 3; i++) { const p = at(lift * (.45 + .2 * i)), a = r() * 6.3; limb(K, p, p.clone().add(V(Math.cos(a) * R * .4, R * .08, Math.sin(a) * R * .4)), T * .007, T * .003, bark); }
  for (let i = 0; i < n; i++) { const t = i / (n - 1), rr = R * (1.05 - .84 * t) * (.86 + .3 * r()), hh = T * (1 - lift) * (.5 - .16 * t) * 4.4 / n, p = at(lift + (.9 - lift) * t * (1 - hh / T * .3)), seg = 6 + (r() * 3 | 0);
    const g = new THREE.ConeGeometry(rr, hh, seg, 1, true), q = g.attributes.position, ph = r() * 6.3, droop = .1 + .2 * r();
    for (let j = 0; j < q.count; j++) if (q.getY(j) < 0) { const a = Math.atan2(q.getZ(j), q.getX(j)), f = 1 + .2 * Math.sin(a * 3 + ph) + .1 * Math.sin(a * 5 + ph * 2); q.setXYZ(j, q.getX(j) * f, q.getY(j) - hh * droop * (.5 + .5 * Math.sin(a * 2 + ph)), q.getZ(j) * f); }
    g.rotateY(r() * 6.3); g.translate(p.x + (r() - .5) * R * .14, p.y + hh / 2, p.z + (r() - .5) * R * .14); K.add('foliage', facets(g, cc, p.y - hh * .2, p.y + hh, r, .58, 1.1)); } }
// a broadleaf tree: a trunk, limbs that fork, a clump of leaves at each end; bare limbs in winter
const BROAD = {
  zelkova: { kind: LEAF.zelkova, tall: 1.3, wide: .46, fork: .3, rise: .78, spread: .62, sy: .78, stack: 1 },
  ginkgo: { kind: LEAF.ginkgo, tall: 1.4, wide: .27, fork: .22, rise: .5, spread: .55, sy: 1, stack: 3, limbs: 5 },
  cherry: { kind: LEAF.cherry, tall: .95, wide: .56, fork: .3, rise: .5, spread: .8, sy: .66, stack: 1, bark: col(0x5a4a44) },
  persimmon: { kind: LEAF.persimmon, tall: .9, wide: .36, fork: .34, rise: .55, spread: .62, sy: .72, stack: 1, limbs: 4, bark: col(0x4f443c), fruit: col(0xe98a3c) },
};
function broad(K, x, z, h, r, name) { const o = BROAD[name], T = h * 1.7 * o.tall * (.88 + .24 * r()), R = T * o.wide * (.85 + .3 * r()), bark = k(o.bark ?? C.wood, .75 + .2 * r()), shade = tint(WHITE, r, .1).multiplyScalar(.92);
  const fy = T * o.fork * (.85 + .3 * r()), base = V(x, G, z), f = V(x + (r() - .5) * T * .1, G + fy, z + (r() - .5) * T * .1), n = o.limbs ?? 4 + (r() * 3 | 0), a0 = r() * 6.3, ends = [];
  limb(K, base, f, T * .05, T * .034, bark);
  const lead = f.clone().add(V((r() - .5) * R * .3, (T - fy) * .62, (r() - .5) * R * .3)); limb(K, f, lead, T * .03, T * .012, bark);
  for (let s = 0; s < o.stack; s++) { const t = o.stack > 1 ? s / (o.stack - 1) : 1, p = f.clone().lerp(lead, .5 + .5 * t).add(V(0, R * .25, 0)); clump(K, p, R * (o.stack > 1 ? .6 - .22 * t : .5), o.kind, r, shade, 1, o.sy); ends.push(p); }
  for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283 + (r() - .5) * .7, out = R * o.spread * (.7 + .5 * r()), up = (T - fy) * o.rise * (.62 + .5 * r()) * (o.stack > 1 ? .35 + .5 * i / n : 1);
    const e = f.clone().add(V(Math.cos(a) * out, up, Math.sin(a) * out)), m = f.clone().lerp(e, .5).add(V(0, -up * .08, 0)); limb(K, f, m, T * .026, T * .018, bark); limb(K, m, e, T * .018, T * .009, bark);
    clump(K, e, R * (.36 + .12 * r()), o.kind, r, shade, 1, o.sy); ends.push(e);
    for (const s of [-1, 1]) { const a2 = a + s * (.5 + .5 * r()), e2 = m.clone().add(V(Math.cos(a2) * out * .5, up * (.35 + .4 * r()), Math.sin(a2) * out * .5)); limb(K, m, e2, T * .012, T * .006, bark); clump(K, e2, R * (.26 + .1 * r()), o.kind, r, shade, 0, o.sy); ends.push(e2); } }
  if (o.fruit) for (let i = 0; i < 18; i++) { const e = ends[i % ends.length], a = r() * 6.3, d = R * .3 * (.5 + .6 * r()); K.add('leaf', seasonal(new THREE.IcosahedronGeometry(T * .026, 0), LEAF.fruit), TRS(e.x + Math.cos(a) * d, e.y - R * .12 * r(), e.z + Math.sin(a) * d), k(o.fruit, .9 + .2 * r())); } }
// a row of lopped ash along x = const (はさ木); the poles and the hanging rice are there at harvest only
function hasagi(K, x, z0, z1, n, h, r) { const T = h * 1.7, shade = tint(WHITE, r, .08).multiplyScalar(.92), bark = k(C.wood, .9), L = Math.abs(z1 - z0) + .5, zm = (z0 + z1) / 2;
  for (let i = 0; i < n; i++) { const z = z0 + (z1 - z0) * i / (n - 1) + (r() - .5) * .25, t = T * (.82 + .32 * r()), top = V(x + (r() - .5) * .35, G + t, z + (r() - .5) * .35); limb(K, V(x, G, z), top, T * .042, T * .03, bark);
    K.add('wood', lump(T * .05, 0, r() * 9, .2), TRS(top.x, top.y, top.z), bark); // the knuckle left by lopping
    for (let j = 0; j < 4; j++) { const a = r() * 6.3, e = top.clone().add(V(Math.cos(a) * T * .13, T * (.08 + .16 * r()), Math.sin(a) * T * .13)); limb(K, top, e, T * .009, T * .004, bark); clump(K, e, T * (.1 + .05 * r()), LEAF.ash, r, shade, j ? 0 : 1, 1.1); }
    if (r() < .6) { const p = V(x, G, z).lerp(top, .55 + .2 * r()), a = r() * 6.3, e = p.clone().add(V(Math.cos(a) * T * .1, T * .08, Math.sin(a) * T * .1)); limb(K, p, e, T * .006, T * .003, bark); clump(K, e, T * .07, LEAF.ash, r, shade, 0, 1); } }
  for (let j = 0; j < 4; j++) { const y = G + T * (.2 + .16 * j); K.add('leaf', seasonal(new THREE.BoxGeometry(.08, .08, L), LEAF.harvest), TRS(x + .09, y, zm), col(0xb9a66a));
    const m = Math.round(L / .5); for (let i = 0; i < m; i++) { const w = L / m; K.add('leaf', seasonal(new THREE.BoxGeometry(.3 + .08 * r(), T * .13, w * .94), LEAF.harvest), TRS(x + .09, y - T * .07, zm - L / 2 + (i + .5) * w, [0, 0, (r() - .5) * .12]), k(col(0xd8bd62), .86 + .24 * r())); } } }
// a garden pine: a leaning trunk and flat pads of needles; in winter a pole and ropes hold its boughs against the snow
function pine(K, x, z, h, r, ropes = true) { const T = h * 1.7 * (.8 + .2 * r()), cc = tint(k(C.pine, .95), r, .1); let p = V(x, G, z), far = 0; const dir = r() * 6.3, bend = .06 + .09 * r();
  for (let i = 0; i < 4; i++) { const q = p.clone().add(V(Math.cos(dir + i * .9) * T * bend, T * .24, Math.sin(dir + i * .9) * T * bend)); limb(K, p, q, T * .04 * (1 - i * .15), T * .034 * (1 - i * .15), k(C.wood, .7));
    const a = r() * 6.3, o = i ? T * (.18 + .1 * r()) : T * .3, c = q.clone().add(V(Math.cos(a) * o, 0, Math.sin(a) * o)); if (i) limb(K, q, c, T * .016, T * .01, k(C.wood, .7));
    const g = lump(T * (.26 - i * .03), 1, r() * 9, .18); g.scale(1, .42, 1); g.translate(c.x, c.y + T * .04, c.z); K.add('foliage', facets(g, cc, c.y - T * .08, c.y + T * .14, r, .66, 1.12)); far = Math.max(far, Math.hypot(c.x - x, c.z - z) + T * .2); p = q; }
  const g = lump(T * .2, 1, r() * 9, .18); g.scale(1, .5, 1); g.translate(p.x, p.y + T * .05, p.z); K.add('foliage', facets(g, cc, p.y - T * .06, p.y + T * .15, r, .7, 1.14));
  if (ropes) { const straw = col(0xcdb878), tip = V(x, G + T * 1.3, z); limb(K, V(x, G, z), tip, T * .022, T * .016, col(0x9a8a62), 'leaf', LEAF.winter); K.add('leaf', seasonal(new THREE.IcosahedronGeometry(T * .04, 0), LEAF.winter), TRS(tip.x, tip.y, tip.z), straw);
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; limb(K, tip, V(x + Math.cos(a) * far * .95, G + T * .22, z + Math.sin(a) * far * .95), .018, .018, straw, 'leaf', LEAF.winter); } } }
// snow camellia: a low, dark, glossy shrub; red flowers in spring
function camellia(K, x, z, h, r) { const cc = tint(col(0x2f5d3a), r, .1);
  for (let i = 0; i < 3; i++) { const R = h * (.42 + .16 * r()), p = V(x + (r() - .5) * h * .6, G + R * .8 + i * h * .16, z + (r() - .5) * h * .6), g = lump(R, 1, r() * 9, .2); g.scale(1, .9, 1); g.translate(p.x, p.y, p.z); K.add('foliage', facets(g, cc, G, G + h * 1.2, r, .66, 1.1));
    for (let j = 0; j < 5; j++) { const a = r() * 6.3, e = r() * 1.3; K.add('leaf', seasonal(new THREE.IcosahedronGeometry(h * .055, 0), LEAF.spring), TRS(p.x + Math.cos(a) * Math.cos(e) * R, p.y + Math.sin(e) * R * .9, p.z + Math.sin(a) * Math.cos(e) * R), col(0xd8405a)); } } }
function hedge(K, w, d, x, z, h, r, c = C.hedge) { if (!FURN) return; const along = w > d, L = Math.max(w, d), n = Math.max(2, Math.round(L / 1.1));
  for (let i = 0; i < n; i++) { const t = (i + .5) / n - .5, g = lump(.75, 1, r() * 9, .16); g.scale(along ? L / n / 1.15 : d / 1.3, h / 1.25, along ? d / 1.3 : L / n / 1.15); g.translate(x + (along ? t * L : 0), G + h * .5, z + (along ? 0 : t * L)); K.add('foliage', facets(g, c, G, G + h * 1.1, r, .7, 1.1)); } }
// Grass: tufts of blades, each a narrow curved leaf from root to tip, dark at the root and light at the tip. The
// normals point up and a little outward, so a lawn takes the light as the ground does and reads as one soft layer, not
// as spikes (after the usual way of stylised grass: shade at the roots, light on the tips, one tone per tuft).
// tufts: [{ x, z, y, s, tone }] in u; kind: how many blades, how tall, how far they lean. uv.y carries each point's
// height above its root (in u): the wind bends by it and the winter presses it down (NEAR_MATERIALS.grass).
// sod: under each tuft a flat patch of turf this wide, so tufts side by side close into one lawn and the ground's own
// colour does not show between them as dots
// MEADOW (the model art; docs/art-baseline/tiny-glade-replica "草地"): a tuft is a clump a metre or two across with
// many broad blades, most of them short and a few tall (`squared`), on a wide dark sod, so the tufts close into one
// lawn with deep green between the lit tips. ?grass=0 keeps the earlier sparse tufts, to compare.
export const MEADOW = ART.model && new URLSearchParams(globalThis.location?.search || '').get('grass') !== '0';
const BLADES = MEADOW
  ? { lawn: { n: 16, spread: .56, h: [.16, .52], w: .06, lean: .6, seg: 2, sod: .7, squared: false }, tall: { n: 10, spread: .34, h: [.6, 1.4], w: .08, lean: .46, seg: 3, sod: .46, squared: false }, verge: { n: 6, spread: .2, h: [.2, .46], w: .08, lean: .58, seg: 2, sod: .3, squared: true } }
  : { lawn: { n: 5, spread: .3, h: [.28, .5], w: .09, lean: .5, seg: 2, sod: .46 }, tall: { n: 7, spread: .26, h: [.7, 1.25], w: .06, lean: .42, seg: 3, sod: .4 }, verge: { n: 4, spread: .14, h: [.2, .38], w: .06, lean: .55, seg: 2, sod: .22 } };
export function grassBlades(tufts, kind, r) {
  const o = BLADES[kind], pos = [], nor = [], colr = [], uv = [];
  for (const t of tufts) { const R = o.sod * t.s, c = .7 * (t.tone ?? 1), turn = r() * 6.283, rim = i => [t.x + Math.cos(turn + i * 1.0472) * R, t.y + .035, t.z + Math.sin(turn + i * 1.0472) * R];
    for (let i = 0; i < 6; i++) { pos.push(t.x, t.y + .05, t.z, ...rim(i + 1), ...rim(i)); for (let k = 0; k < 3; k++) { nor.push(0, 1, 0); colr.push(c, c, c); uv.push(0, 0); } } }
  for (const t of tufts) for (let b = 0; b < o.n; b++) {
    const a = r() * 6.283, sp = o.spread * Math.sqrt(r()) * t.s, ox = t.x + Math.cos(a * 1.7 + b) * sp, oz = t.z + Math.sin(a * 2.3 + b) * sp, dx = Math.cos(a), dz = Math.sin(a);
    const hr = r(), h = (o.h[0] + (o.h[1] - o.h[0]) * (o.squared ? hr * hr : hr)) * t.s, w = o.w * (.8 + .4 * r()) * Math.sqrt(t.s), lean = o.lean * (.5 + r()), tone = (t.tone ?? 1) * (.92 + .16 * r());
    const ring = i => { const u = i / o.seg, out = lean * h * u * u; return [ox + dx * out, h * u * (1 - .12 * u), oz + dz * out, w * (1 - Math.pow(u, 1.6)), (.66 + .46 * Math.pow(u, .8)) * tone]; };
    const put = (q, side) => { pos.push(q[0] - dz * q[3] * side, t.y + q[1], q[2] + dx * q[3] * side); MEADOW ? nor.push(0, 1, 0) : nor.push(dx * .36, .93, dz * .36); /* (the meadow: lit by the ground's normal, as the lab's grass is, so a lawn is calm) */ colr.push(q[4], q[4], q[4]); uv.push(0, q[1]); };
    for (let i = 0; i < o.seg; i++) { const q0 = ring(i), q1 = ring(i + 1); put(q0, -1); put(q0, 1); put(q1, 1); if (i < o.seg - 1) { put(q0, -1); put(q1, 1); put(q1, -1); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
// a lawn on a plot: tufts over the rectangle, thicker and taller in patches, a few tall ones along its edges
function tufts(K, x0, z0, x1, z1, n, r, tone = 1, dense = 3.2) {
  const list = [], tall = [], area = Math.abs((x1 - x0) * (z1 - z0)), count = Math.max(n, Math.round(area * dense));
  for (let i = 0; i < count; i++) { const x = x0 + (x1 - x0) * r(), z = z0 + (z1 - z0) * r(), patch = .5 + .5 * Math.sin(x * 1.3 + 2 * Math.sin(z * .9)); (r() < .1 * patch ? tall : list).push({ x, z, y: G, s: .75 + .5 * r() * patch, tone: tone * (.9 + .2 * patch) }); }
  K.add('grass', grassBlades(list, 'lawn', r)); if (tall.length) K.add('grass', grassBlades(tall, 'tall', r));
}
// the plot: the plain form's two steps (a shaded skirt, then the plot itself)
function plot(K, w, d, c, top = .35, x = 0, z = 0) { K.box('ground', w + 1.6, .67 + .8, d + 1.6, x, -.8, z, C.shade); K.box('ground', w, top + .55 + .8, d, x, -.8, z, c); }

// ---------- parts of a Japanese house ----------
// a wall of one face of a timber house, drawn facing +z of F: plaster above, boards below, posts, a top plate
// a hand-plastered panel: its face is not flat, it is mottled, and darker toward the ground where the rain splashes
function daub(F, w, h, x, y, c, z = .012) { const nx = Math.max(2, Math.round(w / .6)), ny = Math.max(2, Math.round(h / .6)), g = new THREE.PlaneGeometry(w, h, nx, ny), p = g.attributes.position, uv = g.attributes.uv, r = F.r, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const ix = i % (nx + 1), iy = Math.floor(i / (nx + 1)), edge = ix === 0 || ix === nx || iy === 0 || iy === ny, t = uv.getY(i), f = (.92 + .1 * r()) * (.86 + .14 * Math.min(1, t * 2.2));
    p.setZ(i, edge ? 0 : (r() - .5) * .09 + .012); a[i * 3] = c.r * f; a[i * 3 + 1] = c.g * f; a[i * 3 + 2] = c.b * f; uv.setXY(i, uv.getX(i) * w, t * h); }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); F.add('plaster', g, TRS(x, y + h / 2, z)); }
// weatherboards (下見板張り, the snow country's wall): each board laps the one below and stands out at its foot, thin
// battens (押縁) hold them down; no two boards weathered alike
function boards(F, w, y, bh, c, batten, x = 0, key = 'wood', row = .3) { const n = Math.max(2, Math.round(bh / row)), each = bh / n, r = F.r;
  for (let j = 0; j < n; j++) { const cut = r() < .5 ? (r() - .5) * w * .5 : null;
    for (const [bx, bl] of cut === null ? [[0, w]] : [[-w / 2 + (w / 2 + cut) / 2, w / 2 + cut - .02], [cut + (w / 2 - cut) / 2, w / 2 - cut - .02]]) { const g = boxUV(new THREE.BoxGeometry(bl, each + .05, .04), bl, each + .05, .04), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) + j * .37, uv.getX(i)); // the grain runs along the board
      F.add(key, g, TRS(x + bx, y + j * each + each / 2, .045, [-.14 * .3 / row, 0, 0]), k(c, .82 + .26 * r())); } }
  const m = Math.max(1, Math.round(w / .95)); for (let i = 0; i <= m; i++) F.box('wood', .07, bh, .05, x - w / 2 + i * w / m, y, .085, batten); }
// the stones a house stands on: a course of cut stones, each its own length, height and grey
function footing(K, W, D, y, h, c = C.stone, x = 0, z = 0) { const r = K.r; K.box('stone', W - .5, h - .06, D - .5, x, y, z, k(c, .78));
  for (const [len, ry, ox, oz] of [[W, 0, 0, D / 2], [W, PI, 0, -D / 2], [D, PI / 2, W / 2, 0], [D, -PI / 2, -W / 2, 0]]) { const E = K.at(x + ox, 0, z + oz, ry); let s = -len / 2;
    while (s < len / 2 - .05) { let l = .55 + .65 * r(); if (len / 2 - s - l < .4) l = len / 2 - s; E.box('ground', l - .05, h * (.84 + .2 * r()), .42 + .08 * r(), s + l / 2, y, -.13 + (r() - .5) * .05, k(c, .84 + .24 * r()), [0, (r() - .5) * .06, 0]); s += l; } } }
// a board fence (板塀) from (x0,z0) to (x1,z1): field stones at its foot, planks each cut a little differently, a cap rail
function fence(K, x0, z0, x1, z1, h, o = {}) { if (!FURN) return; const L = Math.hypot(x1 - x0, z1 - z0), E = K.at((x0 + x1) / 2, 0, (z0 + z1) / 2, Math.atan2(-(z1 - z0), x1 - x0)), r = K.r, wood = o.wood ?? C.wood, post = o.post ?? C.post, base = G + .3;
  for (let s = -L / 2; s < L / 2;) { const l = Math.min(.36 + .34 * r(), L / 2 - s + .1), g = lump(.5, 0, r() * 9, .18); g.scale(l * 1.05, .4 + .12 * r(), .44 + .1 * r()); g.rotateY((r() - .5) * .5); E.add('ground', g, TRS(s + l / 2, G + .14, 0), k(C.stone, .8 + .28 * r())); s += l; }
  if (o.planks !== false) { const n = Math.round(L / .24), pw = L / n; for (let i = 0; i < n; i++) E.box('wood', pw - .025, h - .3 - .05 * r(), .045, -L / 2 + (i + .5) * pw, base, .03, k(wood, .8 + .3 * r()), [0, 0, (r() - .5) * .016]);
    for (const y of [base + .14, base + h - .52]) E.box('wood', L, .09, .07, 0, y, -.03, post); E.box('wood', L + .16, .07, .26, 0, base + h - .32, .01, k(post, 1.1)); E.box('wood', L + .1, .05, .16, 0, base + h - .25, .01, k(post, .9)); }
  const m = Math.max(1, Math.round(L / 1.9)); for (let i = 0; i <= m; i++) E.box('wood', .17, (o.planks === false ? .5 : h) - .12, .17, -L / 2 + i * L / m, G + .12, -.06, post); }
// a roofed gate (棟門) in the fence, its two leaves standing open into the yard
function gate(K, x, z, w = 2.1, o = {}) { if (!FURN) return; const E = K.at(x, 0, z), post = o.post ?? C.post, wood = o.wood ?? C.wood, top = G + 2.45, r = K.r;
  for (const s of [-1, 1]) { E.box('ground', .5, .16, .5, s * w / 2, G, 0, k(C.stone, .95)); E.box('wood', .28, top - G - .1, .26, s * w / 2, G + .12, 0, post); E.box('wood', .14, 1.5, .14, s * w / 2, G + .12, -.75, post); E.beam('wood', V(s * w / 2, G + 1.5, -.75), V(s * w / 2, G + 1.95, 0), .1, .12, post);
    const leaf = E.at(s * (w / 2 - .15), 0, -.04, s * -1.2), lw = w / 2 - .2, n = 4; for (let i = 0; i < n; i++) leaf.box('wood', lw / n - .02, 1.85, .05, -s * (i + .5) * lw / n, G + .2, 0, k(wood, .8 + .3 * r())); for (const y of [.5, 1.6]) leaf.box('wood', lw, .1, .09, -s * lw / 2, G + y, 0, post); }
  E.box('ground', w - .3, .1, .5, 0, G, 0, k(C.stone, 1.05)); E.box('wood', w + 1.1, .2, .22, 0, G + 2.05, 0, post); E.box('wood', w + .5, .14, .16, 0, top - .14, 0, post);
  if (o.roof === false) { E.box('wood', w + 1.5, .22, .3, 0, top, 0, post); return; } // a plain lintel (冠木門)
  const l = w + 1.4, yr = top + .62, e = 1.0; for (const s of [-1, 1]) E.box('wood', .12, .12, e * 2 - .2, s * (w / 2 + .35), top - .06, 0, post);
  for (let i = 0; i <= 8; i++) for (const s of [-1, 1]) E.beam('wood', V(-l / 2 + .1 + i * (l - .2) / 8, top + .02, s * (e - .04)), V(-l / 2 + .1 + i * (l - .2) / 8, yr - .08, 0), .07, .09, k(C.timber, .9));
  E.slope('roof', V(-l / 2, top + .08, e), V(l / 2, top + .08, e), V(l / 2, yr, 0), V(-l / 2, yr, 0)); E.slope('roof', V(l / 2, top + .08, -e), V(-l / 2, top + .08, -e), V(-l / 2, yr, 0), V(l / 2, yr, 0)); ridge(E, l, yr + .02, 0, k(WHITE, .8), 0, .62);
  for (const s of [-1, 1]) { const Gd = E.at(0, 0, 0, s > 0 ? 0 : PI); Gd.gable('wood', e * 1.7, top + .08, .5, l / 2 - .12, k(wood, .9)); } }
function shinkabe(F, w, y, h, o = {}) { const n = Math.max(1, Math.round(w / (o.bay ?? 1.95))), bw = w / n, post = o.post ?? C.post, bh = o.board === 0 ? 0 : o.board ?? h * .42;
  F.box('plaster', w, h, .12, 0, y, -.07, k(o.wall ?? C.plaster, .9)); for (let i = 0; i < n; i++) daub(F, bw - .16, h - bh - .2, -w / 2 + (i + .5) * bw, y + bh, o.wall ?? C.plaster);
  if (bh) boards(F, w, y, bh, o.boards ?? C.timber, k(post, 1.25));
  for (let i = 0; i <= n; i++) F.box('wood', .2, h, .24, -w / 2 + i * bw, y, .01, post); F.box('wood', w + .2, .2, .26, 0, y + h - .2, .02, post); F.box('wood', w, .1, .22, 0, y + bh, .03, post);
  return { n, bw, x: i => -w / 2 + (i + .5) * bw }; }
// a paper screen in its frame, facing +z
function shoji(F, x, y, w, h, lit, z = .05) { F.box(lit ? 'shoji' : 'plain', w, h, .04, x, y, z, lit ? null : C.paper); F.box('wood', w + .14, .09, .1, x, y + h, z, C.post); F.box('wood', w + .14, .09, .1, x, y - .09, z, C.post);
  for (const s of [-1, 0, 1]) F.box('wood', .05, h, .07, x + s * w / 2, y, z + .02, s ? C.post : k(C.post, 1.2));
  const nx = Math.max(2, Math.round(w / .42)), ny = Math.max(2, Math.round(h / .42)); for (let i = 1; i < nx; i++) if (i !== nx / 2) F.box('wood', .025, h, .05, x - w / 2 + i * w / nx, y, z + .02, k(C.post, 1.3)); for (let j = 1; j < ny; j++) F.box('wood', w, .025, .05, x, y + j * h / ny, z + .02, k(C.post, 1.3)); }
// a glazed window with its frame and bars, facing +z
function win(F, x, y, w, h, o = {}) { F.box('wood', w + .2, h + .2, .1, x, y - .1, .03, o.frame ?? C.post); F.box(o.lit ? 'glassLit' : 'glass', w, h, .06, x, y, .07);
  const nx = o.nx ?? 2, ny = o.ny ?? 2; for (let i = 1; i < nx; i++) F.box('wood', .05, h, .05, x - w / 2 + i * w / nx, y, .1, o.bar ?? o.frame ?? C.post); for (let j = 1; j < ny; j++) F.box('wood', w, .05, .05, x, y + j * h / ny, .1, o.bar ?? o.frame ?? C.post);
  if (o.sill) F.box('wood', w + .4, .08, .22, x, y - .18, .1, o.frame ?? C.post); }
// a sliding lattice door with a short curtain over it
function genkan(F, x, y, w, h, noren) { F.box('wood', w + .24, h + .16, .12, x, y, .03, C.post); for (const s of [-1, 1]) { F.box('glassLit', w / 2 - .06, h - .1, .05, x + s * w / 4, y + .04, .08); for (let i = 0; i < 5; i++) F.box('wood', .035, h - .1, .04, x + s * w / 4 - w / 4 + .1 + i * (w / 2 - .2) / 4, y + .04, .11, k(C.post, 1.15)); F.box('wood', w / 2 - .04, .5, .05, x + s * w / 4, y + .04, .1, k(C.post, 1.1)); }
  if (noren) for (let i = 0; i < 3; i++) F.box('plain', w / 3 - .04, .62, .03, x - w / 3 + i * w / 3, y + h - .66, .2, noren); }
// tiles: a ridge with its end tiles, and the hips running down to the corners
function ridge(K, len, y, z = 0, c, x = 0, s = 1) { const r = K.r, n = Math.max(2, Math.round(len / (K.coarse ? 1.4 : .7))), l = len / n;
  [[.66, .13], [.54, .12], [.42, .12]].forEach(([w, h], j) => K.box('roof', len + .08 - j * .04, h * s, w * s, x, y - .08 + j * .125 * s, z, k(c, j === 1 ? .88 : 1)));
  for (let i = 0; i < n; i++) K.add('roof', new THREE.CylinderGeometry(.15 * s, .15 * s, l - .03, K.coarse ? 4 : 6, 1, false, 0, PI).rotateZ(PI / 2), TRS(x - len / 2 + (i + .5) * l, y + .27 * s, z), k(c, .86 + .22 * r()));
  for (const e of [-1, 1]) { const X = x + e * (len / 2 + .07); K.box('roof', .16 * s, .62 * s, .7 * s, X, y - .1, z, c); K.box('roof', .2 * s, .36 * s, .34 * s, X, y + .5 * s, z, k(c, .9)); K.add('roof', new THREE.ConeGeometry(.2 * s, .16 * s, 4).rotateY(PI / 4), TRS(X, y + .94 * s, z), k(c, .9)); } }
function hips(K, pts, c, w = .34) { for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < pts.length - 1; i++) { const p = V(sx * pts[i][0] / 2, pts[i][2] + .1, sz * pts[i][1] / 2), q = V(sx * pts[i + 1][0] / 2, pts[i + 1][2] + .1, sz * pts[i + 1][1] / 2);
  K.beam('roof', p, q, w * 1.15, w * .5, c); const n = Math.max(1, Math.round(p.distanceTo(q) / .7)); for (let j = 0; j < n; j++) K.beam('roof', p.clone().lerp(q, j / n).add(V(0, w * .34, 0)), p.clone().lerp(q, (j + .94) / n).add(V(0, w * .3, 0)), w * .6, w * .5, k(c, .86 + .22 * K.r())); } }
// the ends of the rafters under an eave along x, at z
function rafters(K, w, y, z0, z1, c = C.timber, gap = .62) { const n = Math.round(w / gap); for (let i = 0; i <= n; i++) K.box('wood', .14, .16, Math.abs(z1 - z0), -w / 2 + i * w / n, y, (z0 + z1) / 2, c); }
function lantern(K, x, z, s = 1) { const c = k(C.stone, .92); K.box('stone', .7 * s, .22 * s, .7 * s, x, G, z, c); K.cyl('stone', .16 * s, .13 * s, 1.0 * s, x, G + .22 * s, z, c, 6); K.box('stone', .6 * s, .14 * s, .6 * s, x, G + 1.22 * s, z, c); K.box('lamp', .4 * s, .4 * s, .4 * s, x, G + 1.36 * s, z); for (const a of [-1, 1]) for (const b of [-1, 1]) K.box('stone', .08 * s, .4 * s, .08 * s, x + a * .2 * s, G + 1.36 * s, z + b * .2 * s, c);
  K.add('stone', new THREE.ConeGeometry(.56 * s, .34 * s, 4, 1).rotateY(PI / 4), TRS(x, G + 1.93 * s, z), c); K.add('stone', new THREE.IcosahedronGeometry(.1 * s, 0), TRS(x, G + 2.16 * s, z), c); }
function car(K, x, z, c, ry = 0, truck = false) { if (!FURN) return; const B = K.at(x, G, z, ry), W = 1.15, L = 2.5, dark = col(0x23272b);
  for (const a of [-1, 1]) for (const b of [-1, 1]) B.cyl('plain', .22, .22, .16, a * (W / 2 - .04), .14, b * L * .31, dark, 10, [0, 0, PI / 2]);
  if (truck) { B.box('plain', W, .5, L * .36, 0, .2, L * .3, c); B.box('glass', W - .1, .34, L * .28, 0, .7, L * .28); B.box('plain', W - .02, .1, L * .3, 0, 1.03, L * .28, c); B.box('plain', W, .12, L * .6, 0, .3, -L * .19, k(c, .9)); for (const a of [-1, 1]) B.box('plain', .06, .3, L * .6, a * (W / 2 - .03), .42, -L * .19, c); B.box('plain', W, .3, .06, 0, .42, -L * .49, c); }
  else { B.box('plain', W, .46, L, 0, .2, 0, c); B.box('glass', W - .12, .34, L * .52, 0, .66, -L * .04); B.box('plain', W - .1, .08, L * .5, 0, 1.0, -L * .04, c); }
  for (const a of [-1, 1]) { B.box('lamp', .2, .1, .04, a * .36, .42, L / 2); B.box('plain', .2, .1, .04, a * .36, .42, -L / 2, col(0xb5322a)); } }

const models = {}, builders = {};
// A house's yard can be built without its house (body() leaves the house out): the piece-built houses
// (piece-houses.js) stand in the yard instead (nearYard).
let BODY = true, FURN = true;
const body = fn => { if (BODY) fn(); };
// … and without its yard furniture (cars, pots, hedges, fences, woodpiles, vegetable rows): piece-yard.js lays those
const furn = fn => { if (FURN) fn(); };
function type(name, seed, build, coarse = false) { builders[name] = [seed, build, coarse]; const r = rng(seed), K = new Kit(new Map(), new THREE.Matrix4(), rng(seed + 500), coarse); build(K, r); return models[name] = K.merged(); }
const yards = new Map();
export function nearYard(name) {
  if (yards.has(name)) return yards.get(name);
  const [seed, build, coarse] = builders[name], r = rng(seed), K = new Kit(new Map(), new THREE.Matrix4(), rng(seed + 500), coarse);
  BODY = FURN = false; try { build(K, r); } finally { BODY = FURN = true; }
  const parts = K.merged(); yards.set(name, parts); return parts;
}

// ---------- the farmhouse (農家): a big hip-and-gable roof over a timber house with a veranda, a wing, cedars at its back ----------
// Three farmsteads, so neighbours differ (houses.js gives each house one by where it stands): the walls' plaster or earth,
// how high the weatherboards go (to the eaves where the snow drifts), the pitch of the great roof, the smoke louvre, the
// wing (a kitchen, or a plastered storehouse 土蔵), and what closes the yard (a board fence, or stones and a hedge).
// (the walls and boards are houses.js FARM_LOOKS too: the plain form of each farmstead has the same colours)
const FARMS = [
  { seed: 11, rise: 3.5, wall: col(0xede6d6), boards: col(0x4b3a2f), post: C.post, board: .42, louvre: 1.2, fence: 'board', yard: C.gravel }, // (12-09 b2-house: houses.js FARM_LOOKS, the design's colours; every yard the gravel one)
  { seed: 12, rise: 4.15, wall: col(0xd8c7a6), boards: col(0x58473b), post: col(0x3a2f28), board: .72, louvre: null, kura: true, fence: 'hedge', yard: C.gravel },
  { seed: 13, rise: 3.05, wall: col(0xe8dfcc), boards: col(0x5a524a), post: col(0x5a4636), board: .55, louvre: -1.8, fence: 'tall', yard: C.gravel },
];
const farm = o => (K, r) => {
  plot(K, 17.6, 13.6, o.yard, .35, 0, .4);
  hedge(K, 17.6, .9, 0, -6.2, 1.25, r);
  // (the windbreak 屋敷林 and the persimmon are the plot's trees, drawn by the map: house-models.js HOUSE_PLOTS)
  // (the camellias and the row of lopped ash はさ木 are low-poly: with the piece-built houses the map's own trees and
  // hasa-gi stand in the yard instead, near-flora.js, house-models.js HOUSE_PLOTS)
  furn(() => { camellia(K, 5.2, -4.6, 1.3, r); camellia(K, -5.6, 6.2, 1, r); hasagi(K, 8.3, -3.6, 2.6, 5, 3.3, r); });
  // the vegetable patch: ridges of soil, a row of greens on each
  furn(() => { for (let i = 0; i < 5; i++) { K.box('ground', 1.9, .16, .5, -7.5, G, 1 + i * .95, k(C.soil, .9 + .08 * (i % 2))); for (let j = 0; j < 6; j++) { const g = lump(.2, 0, r() * 9, .3); g.scale(1, .8, 1); g.translate(-8.25 + j * .3, G + .26, 1 + i * .95); K.add('foliage', facets(g, [col(0x6fa35a), col(0x8cc063), col(0x5f8f55), col(0xcfd86a)][i % 4], G, G + .5, r)); } } });
  for (let i = 0; i < 5; i++) K.cyl('stone', .34, .32, .07, 2.9 + (i % 2 ? .12 : -.1), G, 5.6 + i * .42, k(C.stone, .95 + .1 * r()), 7);
  body(() => { // the house
  const W = 11.6, D = 7.7, y0 = G + .32, top = 3.95, h = top - y0, rise = o.rise, wall = { wall: o.wall, boards: o.boards, post: o.post }, side = { ...wall, board: h * o.board };
  footing(K, W + .3, D + .3, G, .32);
  const front = K.at(0, 0, D / 2), back = K.at(0, 0, -D / 2, PI), left = K.at(-W / 2, 0, 0, -PI / 2), right = K.at(W / 2, 0, 0, PI / 2);
  const f = shinkabe(front, W, y0, h, { bay: 1.93, ...wall });
  for (let i = 0; i < f.n; i++) i === 4 ? genkan(front, f.x(i), y0 + .02, 1.5, h - .5, col(0x2f4a7a)) : shoji(front, f.x(i), y0 + .3, f.bw - .34, h - .78, i % 2 === 0, .07);
  shinkabe(back, W, y0, h, { bay: 1.93, ...wall, board: h * Math.min(.42, o.board) }); for (const x of [-3.9, -1.3, 1.3, 3.9]) win(back, x, y0 + 1.02, 1.5, .9, { nx: 4, ny: 1, lit: x > 0, sill: true });
  shinkabe(left, D, y0, h, side); { const hi = o.board > .5, wy = hi ? y0 + h * o.board + .12 : y0 + 1.02, wh = hi ? Math.min(.9, h * (1 - o.board) - .45) : .9; win(left, -1.3, wy, 1.4, wh, { nx: 3, ny: 1, sill: !hi }); win(left, 1.9, wy, 1.0, wh, { nx: 2, ny: 1 }); } // (boards to the eaves: the windows sit high, above the drift)
  shinkabe(right, D, y0, h, side);
  // the veranda (縁側) under its own low roof
  K.box('wood', 10.5, .22, 1.5, 0, y0 - .04, D / 2 + .78, k(C.timber, .92)); for (let i = 0; i < 9; i++) K.box('wood', .03, .23, 1.5, -5.2 + i * 1.3, y0 - .04, D / 2 + .78, k(C.timber, .7));
  for (const x of [-5.1, -1.95, 1.95, 5.1]) { K.box('stone', .34, .14, .34, x, G, D / 2 + 1.42); K.box('wood', .18, top - G - .3, .18, x, G + .14, D / 2 + 1.42, C.post); }
  K.box('wood', 10.6, .16, .16, 0, top - .34, D / 2 + 1.42, C.post);
  // dried persimmons under the eave, firewood, a rain barrel
  for (let s = 0; s < 6; s++) for (let i = 0; i < 6; i++) K.add('plain', new THREE.IcosahedronGeometry(.085, 0), TRS(-4.7 + s * .24, top - .5 - i * .17, D / 2 + 1.42), col(0xe98a3c));
  K.box('wood', 2.6, 1.15, .7, -3, G, -D / 2 - .5, k(C.wood, 1.1)); for (let i = 0; i < 11; i++) for (let j = 0; j < 4; j++) K.cyl('plain', .12, .12, .04, -4.15 + i * .23, G + .1 + j * .27, -D / 2 - .87, k(C.timber, .8 + .3 * r()), 6, [PI / 2, 0, 0]); K.slope('roof', V(-1.5, 1.95, -D / 2 - 1.05), V(-4.5, 1.95, -D / 2 - 1.05), V(-4.5, 2.35, -D / 2), V(-1.5, 2.35, -D / 2));
  K.cyl('wood', .38, .42, .8, -6.25, G, D / 2 + .5, k(C.wood, .9), 9); K.cyl('plain', .36, .36, .03, -6.25, G + .76, D / 2 + .5, col(0x6fb6d6), 9);
  // the wing: a lower kitchen and store, or a storehouse (土蔵): thick white walls on a tiled skirt (海鼠壁), a heavy door, one barred window
  if (o.kura) { const wy = 3.7, wk = K.at(5.5, 0, .2), kw = 3.5, kd = 4.6; footing(wk, kw + .3, kd + .3, G, .34);
    wk.box('plaster', kw, wy - y0, kd, 0, y0, 0, k(C.white, .9)); for (const [F, w] of [[wk.at(0, 0, kd / 2), kw], [wk.at(0, 0, -kd / 2, PI), kw], [wk.at(kw / 2, 0, 0, PI / 2), kd], [wk.at(-kw / 2, 0, 0, -PI / 2), kd]]) { daub(F, w - .04, wy - y0 - 1.1, 0, y0 + 1.1, C.white, .02);
      F.box('plain', w + .06, 1.1, .08, 0, y0, 0, col(0x4a4f57)); const n = Math.round(w / .5); for (let i = 0; i <= n; i++) F.box('plaster', .07, 1.1, .05, -w / 2 + i * w / n, y0, .06, C.white); for (let j = 0; j <= 2; j++) F.box('plaster', w + .08, .07, .05, 0, y0 + j * .515, .065, C.white); }
    const Fk = wk.at(0, 0, kd / 2); Fk.box('plaster', 1.7, 2.3, .16, 0, y0, .06, k(C.white, .96)); Fk.box('plaster', 1.4, 2.1, .14, 0, y0, .14, C.white); Fk.box('wood', 1.05, 1.9, .1, 0, y0, .2, k(C.dark, .9)); for (const y of [.5, 1.0, 1.5]) Fk.box('plain', 1.05, .05, .03, 0, y0 + y, .26, col(0x2a2a2a)); Fk.box('ground', 1.8, .16, .7, 0, G + .1, .5, k(C.stone, 1.02));
    const Sk = wk.at(kw / 2, 0, 0, PI / 2); Sk.box('plaster', 1.0, .9, .12, 0, wy - 1.5, .05, C.white); Sk.box('plain', .66, .56, .08, 0, wy - 1.33, .1, col(0x2c2a28)); for (let i = 0; i < 4; i++) Sk.box('plain', .04, .56, .04, -.24 + i * .16, wy - 1.33, .16, col(0x55595c));
    wk.box('plaster', kw + .5, .18, kd + .5, 0, wy - .1, 0, C.white); const yr = wy + 1.5, ew = kw / 2 + .75, el = kd + 1.3;
    wk.slope('roof', V(ew, wy + .1, el / 2), V(ew, wy + .1, -el / 2), V(0, yr, -el / 2), V(0, yr, el / 2)); wk.slope('roof', V(-ew, wy + .1, -el / 2), V(-ew, wy + .1, el / 2), V(0, yr, el / 2), V(0, yr, -el / 2));
    for (const sgn of [-1, 1]) wk.at(0, 0, 0, sgn * PI / 2).gable('plaster', kw, wy + .08, yr - wy - .3, kd / 2, C.white); ridge(wk.at(0, 0, 0, PI / 2), el, yr + .02, 0, k(WHITE, .8), 0, .7);
  } else { const wy = 2.6, wk = K.at(5.3, 0, .3); footing(wk, 4.1, 5.2, G, .3);
    shinkabe(wk.at(0, 0, 2.5), 3.9, y0, wy - y0, { bay: 1.95, ...wall }); genkan(wk.at(0, 0, 2.5), -.95, y0 + .02, 1.3, wy - y0 - .4); win(wk.at(0, 0, 2.5), .98, y0 + .9, 1.1, .7, { nx: 2, ny: 1, lit: true });
    shinkabe(wk.at(1.95, 0, 0, PI / 2), 5, y0, wy - y0, { bay: 1.67, ...wall, board: (wy - y0) * o.board }); win(wk.at(1.95, 0, 0, PI / 2), 0, y0 + (o.board > .6 ? 1.25 : .9), 1.1, o.board > .6 ? .4 : .7, { nx: 3, ny: 1 }); shinkabe(wk.at(0, 0, -2.5, PI), 3.9, y0, wy - y0, { ...wall, board: (wy - y0) * o.board });
    wk.box('wood', 5.4, .14, 6.5, 0, wy - .14, 0, k(o.post, 1.1)); wk.ring('roof', 5.5, 6.6, wy, 3.6, 4.2, wy + .9, null); wk.ring('roof', 3.6, 4.2, wy + .9, 0, 1.6, wy + 1.9, null); hips(wk, [[5.5, 6.6, wy], [3.6, 4.2, wy + .9], [0, 1.6, wy + 1.9]], k(WHITE, .82), .28);
    ridge(wk.at(0, 0, 0, PI / 2), 1.7, wy + 1.84, 0, k(WHITE, .8), 0, .6); }
  // the great roof (入母屋): a shallow skirt all round, a steeper gable above, tiles on ridge and hips
  K.box('wood', W + 3.1, .16, D + 3.1, 0, top - .16, 0, k(C.post, 1.1)); rafters(K, W + 3, top - .3, D / 2 + .95, D / 2 + 1.55); rafters(K, W + 3, top - .3, -D / 2 - 1.55, -D / 2 - .95);
  K.ring('roof', W + 3.2, D + 3.2, top, W + 1.2, D + 1.1, top + .6, null); K.ring('roof', W + 1.2, D + 1.1, top + .6, 9.2, 5, top + 1.75, null);
  K.ring('roof', 9.9, 5, top + 1.75, 9.9, 0, top + rise, null, false);
  for (const s of [-1, 1]) { const E = K.at(0, 0, 0, s > 0 ? 0 : PI); E.gable('plaster', 4.4, top + 1.75, (rise - 1.75) * .88, 4.62, o.wall); E.at(4.66, 0, 0, PI / 2).box('wood', 1.3, .8, .06, 0, top + 1.88, 0, C.post); for (let i = -3; i <= 3; i++) E.at(4.7, 0, 0, PI / 2).box('wood', .06, .8, .05, i * .18, top + 1.88, 0, k(C.post, 1.4));
    E.beam('wood', V(4.9, top + 1.71, 2.5), V(4.9, top + rise - .06, 0), .14, .24, C.post); E.beam('wood', V(4.9, top + 1.71, -2.5), V(4.9, top + rise - .06, 0), .14, .24, C.post); }
  ridge(K, 9.9, top + rise - .04, 0, k(WHITE, .8)); hips(K, [[W + 3.2, D + 3.2, top], [W + 1.2, D + 1.1, top + .6], [9.2, 5, top + 1.75]], k(WHITE, .82));
  // the smoke louvre on the ridge
  if (o.louvre !== null) { const L = K.at(o.louvre, 0, 0); L.box('wood', 1.7, .5, 1, 0, top + rise, 0, C.post); L.ring('roof', 2.2, 1.6, top + rise + .5, 2.2, 0, top + rise + 1.05, null, false); L.box('roof', 2.3, .16, .3, 0, top + rise + 1, 0, k(WHITE, .8)); }
  });
  car(K, 5.6, 5.9, [col(0xf0eee6), col(0xdfe6e8), col(0xe9e2cf)][o.seed % 3], PI / 2 + .12, true);
  // what closes the yard: the fence along the lane with its gate where the stepping stones come in, open at the car's end
  if (o.fence === 'hedge') { fence(K, -8.5, 6.95, 1.75, 6.95, 0, { planks: false, post: o.post }); hedge(K, 10.2, .7, -3.4, 6.95, 1.05, r, k(C.hedge, .95)); gate(K, 2.9, 6.95, 2.0, { roof: false, post: o.post, wood: o.boards }); }
  else { const fh = o.fence === 'tall' ? 1.85 : 1.45; fence(K, -8.5, 6.95, 1.75, 6.95, fh, { wood: k(o.boards, .82), post: o.post }); fence(K, 4.05, 6.95, 4.5, 6.95, fh, { wood: k(o.boards, .82), post: o.post }); gate(K, 2.9, 6.95, 2.0, { post: o.post, wood: k(o.boards, .8) });
    if (o.fence === 'board') fence(K, -8.6, 2.2, -8.6, 6.9, fh, { wood: k(o.boards, .82), post: o.post }); }
  tufts(K, -8.6, 5.8, 1.5, 7, 46, r); tufts(K, -8.6, -5, -6.6, .4, 18, r);
};
const farms = FARMS.map((o, i) => type(i ? 'farm' + i : 'farm', o.seed, farm(o))); for (let i = 1; i < FARMS.length; i++) delete models['farm' + i];

// ---------- the temple (寺): a wide hall on a stone base under a deep hip-and-gable roof, a porch, a gate, pines ----------
type('temple', 23, (K, r) => {
  plot(K, 25, 23, col(0xd9d2bd), .3, 0, 2); const g0 = G - .05;
  // the approach: paving, a roofed gate, lanterns, an incense burner
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) K.box('stone', .96, .1, .96, s * .5, g0, 12.6 - i * 1.0 - .2, k(C.stone, .96 + .1 * r()));
  { const Gt = K.at(0, 0, 12.8); for (const s of [-1, 1]) { Gt.box('stone', .7, .2, .7, s * 1.5, g0, 0); Gt.cyl('wood', .22, .2, 3.3, s * 1.5, g0 + .2, 0, C.wood, 8); Gt.box('wood', .16, 2.2, .16, s * 1.5, g0 + .2, -1, C.wood); Gt.beam('wood', V(s * 1.5, g0 + 2.3, 0), V(s * 1.5, g0 + 2.3, -1), .12, .14, C.wood); }
    Gt.box('wood', 4.4, .3, .3, 0, g0 + 3.0, 0, C.dark); Gt.box('wood', 3.6, .2, .2, 0, g0 + 2.5, 0, C.dark); Gt.box('wood', 4.9, .12, 2.9, 0, g0 + 3.44, -.3, k(C.post, 1.1));
    Gt.ring('roof', 5, 3, g0 + 3.56, 5, 0, g0 + 4.6, null, false); ridge(Gt, 5, g0 + 4.56, 0, k(WHITE, .8), 0, .8); for (const s of [-1, 1]) Gt.at(0, 0, 0, s > 0 ? 0 : PI).gable('wood', 2.6, g0 + 3.56, .9, 2.3, C.wood);
    for (const s of [-1, 1]) { Gt.box('plaster', 3.4, 1.6, .24, s * 3.4, g0, 0, C.white); Gt.box('stone', 3.5, .3, .34, s * 3.4, g0, 0); Gt.at(s * 3.4, 0, 0).ring('roof', 3.6, .9, g0 + 1.6, 3.6, 0, g0 + 1.95, k(WHITE, .9), false); } }
  lantern(K, -2.2, 9.6, 1.25); lantern(K, 2.2, 9.6, 1.25);
  K.cyl('stone', .5, .6, .5, 0, g0, 9.2, k(C.stone, .8), 8); K.cyl('plain', .62, .5, .34, 0, g0 + .5, 9.2, col(0x4d4a44), 10); K.at(0, 0, 9.2).ring('roof', 1.9, 1.9, g0 + 2.1, 0, 0, g0 + 2.6, k(WHITE, .85)); for (const a of [-1, 1]) for (const b of [-1, 1]) K.box('wood', .1, 2.0, .1, a * .7, g0 + .1, 9.2 + b * .7, C.wood);
  camellia(K, 10.6, 6.4, 1.4, r); camellia(K, -3.6, 11.9, 1.1, r);
  pine(K, 9.6, 9, 5.6, r); pine(K, -6.6, 11, 4.6, r);
  // a small bell tower (鐘楼)
  { const B = K.at(-8.4, 0, 6.2); B.box('stone', 3.2, .5, 3.2, 0, g0, 0); for (const a of [-1, 1]) for (const b of [-1, 1]) B.beam('wood', V(a * 1.25, g0 + .5, b * 1.25), V(a * 1.05, g0 + 3.2, b * 1.05), .22, .22, C.wood); B.box('wood', 2.5, .2, 2.5, 0, g0 + 3.1, 0, C.dark);
    B.cyl('plain', .5, .42, .9, 0, g0 + 1.9, 0, col(0x5d6f5c), 10); B.cyl('plain', .12, .12, .3, 0, g0 + 2.8, 0, col(0x5d6f5c), 6); B.box('wood', 3.6, .12, 3.6, 0, g0 + 3.3, 0, k(C.post, 1.1)); B.ring('roof', 3.8, 3.8, g0 + 3.42, 0, 0, g0 + 4.7, null); hips(B, [[3.8, 3.8, g0 + 3.42], [0, 0, g0 + 4.7]], k(WHITE, .82), .24); B.add('plain', new THREE.IcosahedronGeometry(.2, 0), TRS(0, g0 + 4.85, 0), C.gold); }
  // the hall
  const W = 15, D = 11, b = .6, y0 = G + b, top = 4.6, h = top - y0;
  K.box('stone', 17, b, 13, 0, G, 0, C.stone); K.box('stone', 17.3, .14, 13.3, 0, G + b - .14, 0, k(C.stone, 1.08));
  for (let i = 0; i < 3; i++) K.box('stone', 5.8 - i * .1, .2, .5, 0, G + i * .2, 7.5 + .5 - i * .5, k(C.stone, 1.02));
  K.box('wood', W - .3, h, D - .3, 0, y0, 0, C.wood);
  const front = K.at(0, 0, D / 2), back = K.at(0, 0, -D / 2, PI), left = K.at(-W / 2, 0, 0, -PI / 2), right = K.at(W / 2, 0, 0, PI / 2);
  for (const [F, w] of [[front, W], [back, W], [left, D], [right, D]]) { const s = shinkabe(F, w, y0, h, { bay: 2.5, board: 1.3, boards: k(C.wood, 1.05), post: C.dark, wall: C.white });
    for (let i = 0; i < s.n; i++) { if (F === front && Math.abs(s.x(i)) < 2) continue; const lattice = F === front || i % 2 === 0; F.box(lattice ? 'wood' : 'plaster', s.bw - .5, h - 1.9, .06, s.x(i), y0 + 1.5, .03, lattice ? k(C.dark, .9) : C.white); if (lattice) for (let j = 0; j < 7; j++) F.box('wood', .05, h - 1.9, .05, s.x(i) - s.bw / 2 + .4 + j * (s.bw - .8) / 6, y0 + 1.5, .08, k(C.wood, 1.25)); } }
  // the doors: lattice panels with gilt fittings, standing open on the dark hall
  front.box('plain', 4.4, h - .5, .05, 0, y0, .02, col(0x241d18)); for (const s of [-1, 1]) { front.box('wood', 1.2, h - .6, .1, s * 1.7, y0 + .04, .12, k(C.dark, 1.1)); for (let i = 0; i < 4; i++) front.box('wood', .05, h - .8, .05, s * 1.7 - .42 + i * .28, y0 + .1, .19, k(C.wood, 1.3)); front.box('plain', .16, .16, .04, s * 1.2, y0 + 1.7, .19, C.gold); }
  front.box('lamp', .4, .6, .4, 0, y0 + 2.2, .7); front.box('plain', 1.5, .5, .04, 0, top - .65, .2, k(C.dark, .7)); front.box('plain', 1.1, .3, .03, 0, top - .55, .23, C.gold);
  // the veranda all round, its rail, the pillars that carry the eaves
  K.box('wood', W + 2.8, .2, D + 2.8, 0, y0 - .2, 0, k(C.timber, .85)); for (const [w, d, x, z] of [[W + 2.8, .1, 0, D / 2 + 1.35], [W + 2.8, .1, 0, -D / 2 - 1.35], [.1, D + 2.8, W / 2 + 1.35, 0], [.1, D + 2.8, -W / 2 - 1.35, 0]]) { if (z > 0) { for (const s of [-1, 1]) { K.box('wood', 5, .1, .1, s * 6.4, y0 + .75, z, C.wood); K.box('wood', 5, .08, .08, s * 6.4, y0 + .4, z, C.wood); } } else { K.box('wood', w, .1, d, x, y0 + .75, z, C.wood); K.box('wood', w, .08, d, x, y0 + .4, z, C.wood); } }
  for (let i = 0; i <= 12; i++) { const x = -W / 2 - 1.35 + i * (W + 2.7) / 12; for (const z of [D / 2 + 1.35, -D / 2 - 1.35]) if (z < 0 || Math.abs(x) > 3.6) K.box('wood', .12, .9, .12, x, y0, z, C.wood); } for (let i = 1; i < 9; i++) for (const x of [W / 2 + 1.35, -W / 2 - 1.35]) K.box('wood', .12, .9, .12, x, y0, -D / 2 - 1.35 + i * (D + 2.7) / 9, C.wood);
  for (const x of [-7.3, -4.4, -1.9, 1.9, 4.4, 7.3]) for (const z of [D / 2 + .9, -D / 2 - .9]) K.cyl('wood', .22, .2, h, x, y0, z, C.dark, 8); for (const z of [-3, 0, 3]) for (const x of [W / 2 + .9, -W / 2 - .9]) K.cyl('wood', .22, .2, h, x, y0, z, C.dark, 8);
  // the brackets under the eaves (組物), then the roof: three bands, each steeper, so the eaves sweep out
  K.box('wood', W + 2.2, .34, D + 2.2, 0, top - .34, 0, C.dark); for (let i = 0; i <= 16; i++) for (const z of [D / 2 + 1.2, -D / 2 - 1.2]) { const x = -W / 2 - 1 + i * (W + 2) / 16; K.box('wood', .36, .22, .5, x, top - .02, z, k(C.timber, .95)); K.box('wood', .22, .2, .9, x, top + .2, z + Math.sign(z) * .2, k(C.timber, .95)); }
  for (let i = 0; i <= 12; i++) for (const x of [W / 2 + 1.2, -W / 2 - 1.2]) { const z = -D / 2 - 1 + i * (D + 2) / 12; K.box('wood', .5, .22, .36, x, top - .02, z, k(C.timber, .95)); K.box('wood', .9, .2, .22, x + Math.sign(x) * .2, top + .2, z, k(C.timber, .95)); }
  const ey = top + .4; K.box('wood', W + 5.2, .16, D + 5.2, 0, ey - .16, 0, k(C.post, 1.15)); rafters(K, W + 5.2, ey - .3, D / 2 + 1.95, D / 2 + 2.65, C.timber, .55); rafters(K, W + 5.2, ey - .3, -D / 2 - 2.65, -D / 2 - 1.95, C.timber, .55);
  const bands = [[W + 5.4, D + 5.4, ey], [W + 3.2, D + 3, ey + .9], [W - .4, D - 1.4, ey + 2.8], [10.4, 5.6, ey + 4.6]];
  for (let i = 0; i < 3; i++) K.ring('roof', ...bands[i], ...bands[i + 1], null); hips(K, bands, k(WHITE, .82), .42);
  K.ring('roof', 11.4, 5.6, ey + 4.6, 11.4, 0, ey + 6.9, null, false);
  for (const s of [-1, 1]) { const E = K.at(0, 0, 0, s > 0 ? 0 : PI); E.gable('plaster', 5, ey + 4.6, 2.05, 5.3, C.white); E.at(5.36, 0, 0, PI / 2).box('wood', .3, 1.9, .08, 0, ey + 4.6, 0, C.dark); E.at(5.36, 0, 0, PI / 2).box('wood', 3.2, .22, .08, 0, ey + 5.0, 0, C.dark); E.at(5.4, 0, 0, PI / 2).box('plain', .4, .4, .05, 0, ey + 5.6, 0, C.gold);
    E.beam('wood', V(5.6, ey + 4.56, 2.8), V(5.6, ey + 6.84, 0), .16, .3, C.dark); E.beam('wood', V(5.6, ey + 4.56, -2.8), V(5.6, ey + 6.84, 0), .16, .3, C.dark); }
  ridge(K, 11.4, ey + 6.9, 0, k(WHITE, .78), 0, 1.5);
  // the porch (向拝): its own roof run out over the steps, the offering box under it
  for (const s of [-1, 1]) { K.box('stone', .6, .2, .6, s * 3.1, G, 8.3); K.box('wood', .32, 4.2 - G, .32, s * 3.1, G + .2, 8.3, C.dark); K.beam('wood', V(s * 3.1, 3.9, 8.3), V(s * 3.1, 4.3, D / 2 + .9), .2, .3, C.dark); }
  K.box('wood', 7, .32, .32, 0, 4.0, 8.3, C.dark); K.box('plain', 2.4, .22, .05, 0, 3.72, 8.34, C.gold); K.slope('roof', V(-3.7, 4.3, 8.9), V(3.7, 4.3, 8.9), V(3.7, ey + .5, D / 2 + 2.1), V(-3.7, ey + .5, D / 2 + 2.1)); K.box('wood', 7.2, .14, .2, 0, 4.14, 8.86, k(C.post, 1.15));
  K.box('wood', 2.2, .9, 1.1, 0, y0, D / 2 + 1.7, k(C.wood, .9)); for (let i = 0; i < 6; i++) K.box('wood', 2.1, .06, .1, 0, y0 + .9, D / 2 + 1.25 + i * .18, k(C.wood, 1.2)); K.cyl('plain', .05, .05, 2.3, 0, y0 + 1.1, D / 2 + 1.1, col(0xd8c9a3), 5); K.cyl('plain', .22, .2, .3, 0, y0 + 3.3, D / 2 + 1.1, C.gold, 8);
  tufts(K, -12, -9, 12, -7.6, 40, r); tufts(K, -12, 11.5, -3.5, 13.2, 22, r); tufts(K, 3.5, 11.5, 12, 13.2, 22, r);
});

// ---------- the neighbourhood shrine (鎮守): a torii, a small hall with the roof run forward, tall cedars round it ----------
type('grove', 37, (K, r) => {
  K.box('ground', 8.8, .15 + .8, 8.8, 0, -.8, 0, col(0xcfc8b4)); const g0 = .15, lift = g0 - G; const P = K.at(0, lift, 0); // everything below is drawn on the plain form's low plot
  for (let i = 0; i < 6; i++) P.box('stone', 1.1, .08, .78, (i % 2 ? .04 : -.04), G, 3.9 - i * .8, k(C.stone, .96 + .1 * r()));
  // the torii (明神鳥居): leaning pillars on black feet, a tie beam, a lintel that lifts at its ends, the sacred rope
  { const T = P.at(0, 0, 3.6), red = C.torii, hh = 2.9; for (const s of [-1, 1]) { T.cyl('plain', .2, .2, .22, s * 1.14, G, 0, col(0x2a2a2a), 10); T.add('plain', new THREE.CylinderGeometry(.115, .14, hh, 10), TRS(s * 1.1, G + hh / 2 + .1, 0, [0, 0, s * .035]), red); T.box('plain', .1, .16, .34, s * 1.02, G + 2.02, 0, k(red, .8)); }
    T.box('plain', 2.9, .2, .14, 0, G + 2.1, 0, red); T.box('plain', .16, .5, .1, 0, G + 2.3, 0, red); T.box('plain', 2.5, .2, .2, 0, G + 2.84, 0, red);
    for (const s of [-1, 1]) { T.beam('plain', V(s * 1.2, G + 2.96, 0), V(s * 1.9, G + 3.1, 0), .2, .2, red); T.beam('plain', V(s * 1.2, G + 3.16, 0), V(s * 2.0, G + 3.32, 0), .3, .12, col(0x2a2a2a)); } T.box('plain', 2.5, .12, .3, 0, G + 3.06, 0, col(0x2a2a2a));
    for (let i = 0; i < 9; i++) { const t = i / 8 - .5; T.add('plain', new THREE.IcosahedronGeometry(.085, 0), TRS(t * 2, G + 1.82 - .22 * (1 - 4 * t * t), .12), col(0xd9c48e)); } for (const x of [-.6, 0, .6]) { T.box('plain', .12, .2, .02, x, G + 1.42 - .2 * (1 - x * x), .13, C.white); T.box('plain', .12, .2, .02, x + .06, G + 1.24 - .2 * (1 - x * x), .13, C.white); } }
  // banners, guardian dogs, lanterns, the stone fence
  for (const s of [-1, 1]) { P.cyl('plain', .035, .035, 4.4, s * 2.3, G, 3.9, col(0x9a8f7c), 5); P.box('plain', .5, 3.3, .02, s * 2.3 + .27, G + 1.0, 3.9, C.white); P.box('plain', .5, .3, .025, s * 2.3 + .27, G + 3.6, 3.9, col(0x7a2f3a)); P.box('plain', .54, .04, .04, s * 2.3 + .27, G + 4.3, 3.9, col(0x9a8f7c)); }
  for (const s of [-1, 1]) { const Q = P.at(s * 1.35, 0, 1.5, s > 0 ? -.5 : .5); Q.box('stone', .6, .5, .9, 0, G, 0, k(C.stone, .9)); const g = lump(.3, 1, 3 + s, .2); g.scale(.8, 1, 1.2); g.translate(0, G + .8, -.05); Q.add('stone', g, null, k(C.stone, .95)); const hd = lump(.2, 1, 5 + s, .15); hd.translate(0, G + 1.12, .26); Q.add('stone', hd, null, k(C.stone, 1)); }
  lantern(P, -2.5, .2, .85); lantern(P, 2.5, .2, .85);
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { if (i > 9) continue; P.box('stone', .16, .7, .16, s * 4.1, G, 4.1 - i * .86, k(C.stone, .98)); } for (let i = 0; i <= 9; i++) P.box('stone', .16, .7, .16, -4.1 + i * .91, G, -4.1, k(C.stone, .98)); for (const s of [-1, 1]) { for (const x of [1.9, 2.7, 3.5]) P.box('stone', .16, .7, .16, s * x, G, 4.1, k(C.stone, .98)); P.box('stone', .1, .1, 7.9, s * 4.1, G + .5, .2, k(C.stone, 1.04)); P.box('stone', 2, .1, .1, s * 3, G + .5, 4.1, k(C.stone, 1.04)); } P.box('stone', 8.3, .1, .1, 0, G + .5, -4.1, k(C.stone, 1.04));
  // the hall (流造): on a stone base, steps, a railed veranda, the front of the roof run long over the steps
  { const H = P.at(0, 0, -2), W = 3, D = 2.4, y0 = G + .7, h = 1.5, top = y0 + h;
    H.box('stone', 4.2, .4, 3.6, 0, G, 0, C.stone); for (let i = 0; i < 3; i++) H.box('wood', 1.5, .12, .3, 0, G + .34 + i * .12 - .12, 1.95 - i * .22 + .5, k(C.timber, .9));
    for (const a of [-1, 1]) for (const b2 of [-1, 1]) H.box('wood', .16, .4, .16, a * 1.5, G + .4, b2 * 1.2, C.wood); H.box('wood', 3.9, .12, 3.3, 0, y0 - .12, 0, k(C.timber, .88));
    for (const [w, d, x, z] of [[.06, 3.3, 1.92, 0], [.06, 3.3, -1.92, 0], [3.9, .06, 0, -1.62]]) { H.box('plain', w, .06, d, x, y0 + .5, z, C.torii); H.box('plain', w, .05, d, x, y0 + .26, z, C.torii); } for (const s of [-1, 1]) { H.box('plain', 1.1, .06, .06, s * 1.38, y0 + .5, 1.62, C.torii); for (const z of [-1.6, -.5, .5, 1.6]) H.box('plain', .08, .56, .08, s * 1.92, y0, z, C.torii); }
    H.box('plaster', W - .1, h, D - .1, 0, y0, 0, C.white); for (const [F, w] of [[H.at(0, 0, D / 2), W], [H.at(0, 0, -D / 2, PI), W], [H.at(W / 2, 0, 0, PI / 2), D], [H.at(-W / 2, 0, 0, -PI / 2), D]]) shinkabe(F, w, y0, h, { bay: 1.5, board: .5, boards: k(C.wood, 1.1), post: C.wood, wall: C.white });
    const F = H.at(0, 0, D / 2); F.box('wood', 1.3, h - .3, .08, 0, y0 + .04, .04, k(C.wood, .8)); for (let i = 0; i < 6; i++) F.box('wood', .04, h - .4, .04, -.55 + i * .22, y0 + .08, .1, k(C.timber, 1)); F.box('plain', .1, .1, .04, 0, y0 + .7, .12, C.gold); F.box('lamp', .3, .3, .2, 0, top - .5, .5);
    F.box('wood', .7, .34, .5, 0, y0, 1.0, k(C.wood, .9)); // the offering box
    for (const s of [-1, 1]) H.box('wood', .14, top - G - .5, .14, s * 1.35, G + .28, 2.5, C.wood); H.box('wood', 3, .14, .14, 0, top - .34, 2.5, C.wood);
    H.box('wood', 4, .1, 2.9, 0, top - .1, 0, k(C.post, 1.15)); H.slope('roof', V(-2.1, top - .32, 3.1), V(2.1, top - .32, 3.1), V(2.1, top + 1.5, 0), V(-2.1, top + 1.5, 0)); H.slope('roof', V(2.1, top + .1, -1.9), V(-2.1, top + .1, -1.9), V(-2.1, top + 1.5, 0), V(2.1, top + 1.5, 0));
    for (const s of [-1, 1]) { const E = H.at(0, 0, 0, s > 0 ? 0 : PI); E.gable('plaster', 2.3, top, 1.2, 1.5, C.white); E.at(1.54, 0, 0, PI / 2).box('wood', .12, 1.1, .05, 0, top, 0, C.wood); E.beam('wood', V(1.9, top + .06, -s * 1.9), V(1.9, top + 1.46, 0), .1, .16, C.wood); E.beam('wood', V(1.9, top - .36, s * 3.1), V(1.9, top + 1.46, 0), .1, .16, C.wood); }
    ridge(H, 4.2, top + 1.5, 0, k(WHITE, .8), 0, .7); for (const x of [-1.2, -.4, .4, 1.2]) H.cyl('plain', .1, .1, .8, x, top + 1.86, 0, C.gold, 7, [PI / 2, 0, 0]);
    for (const s of [-1, 1]) { H.beam('plain', V(s * 2, top + 1.3, .34), V(s * 2, top + 2.5, -.4), .08, .14, C.gold); H.beam('plain', V(s * 2, top + 1.3, -.34), V(s * 2, top + 2.5, .4), .08, .14, C.gold); } }
  camellia(P, 3.3, 3.2, .9, r);
  // the oldest cedar wears a rope
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; P.add('plain', new THREE.IcosahedronGeometry(.1, 0), TRS(3.2 + Math.cos(a) * .42, G + 1.5, -2.8 + Math.sin(a) * .42), col(0xd9c48e)); } for (const a of [0, 1.6, 3.2, 4.8]) P.box('plain', .12, .26, .02, 3.2 + Math.cos(a) * .46, G + 1.16, -2.8 + Math.sin(a) * .46, C.white, [0, -a, 0]);
  tufts(P, -4.2, -4.2, 4.2, -3, 24, r); tufts(P, -4.2, -3, -2.9, 3.8, 14, r); tufts(P, 2.9, -3, 4.2, 3.8, 14, r);
});

// ---------- the apartment block (4 storeys): balconies with washing to the front, an open corridor behind, a stair tower, the roof's tank ----------
type('block', 51, (K, r) => {
  plot(K, 15, 13, C.asphalt, .3, 0, 1.2); K.box('ground', 15, .42 + .55 + .8, 2, 0, -.8, -5, C.lawn); const g0 = G - .05;
  hedge(K, 15, .7, 0, -5.8, .9, r); tufts(K, -7.4, -5.6, 7.4, -4.3, 50, r);
  // the car park: bays, stops, four cars
  for (const x of [-6, -4, -2, 2, 4, 6]) K.box('ground', .08, .02, 2.3, x, g0, 6.3, C.line); for (const x of [-5, -3, 3, 5]) K.box('stone', .9, .12, .16, x, g0, 5.3, k(C.stone, 1.05));
  [[-5, 0xe9e6dc], [-3, 0x5f7f9c], [3, 0xc65a48], [5, 0x3e4a52]].forEach(([x, c], i) => car(K, x, 6.35, col(c), i % 2 ? PI : 0));
  const W = 9.8, D = 7.4, n = 4, fh = (10.3 - G) / n, wall = C.white, trim = col(0xd8d4c8), top = 10.3;
  K.box('plaster', W, top - G, D, 0, G, 0, wall); K.box('plaster', W + .04, 1.0, D + .04, 0, G, 0, col(0xb9aa98)); for (let i = 1; i < n; i++) K.box('plaster', W + .06, .12, D + .06, 0, G + i * fh - .06, 0, trim);
  const front = K.at(0, 0, D / 2), back = K.at(0, 0, -D / 2, PI), bw = W / 3;
  for (let f = 0; f < n; f++) { const y = G + f * fh;
    for (let u = 0; u < 3; u++) { const x = -W / 2 + (u + .5) * bw, lit = (f * 3 + u) % 3 !== 1;
      if (f === 0 && u === 1) continue;
      // the front: a sliding glass door on a balcony, its rail, an air conditioner, washing on a pole
      front.box('plaster', 2.3, 1.9, .08, x, y + .16, .02, col(0xeeeae0)); for (const s of [-1, 1]) front.box(lit ? 'glassLit' : 'glass', 1.02, 1.74, .05, x + s * .54, y + .22, .06); front.box('plaster', .06, 1.8, .07, x, y + .2, .08, col(0x9aa3a6));
      front.box('plain', .5, 1.7, .03, x + (u - 1) * .2 - .5, y + .24, .1, [col(0xe8d9b5), col(0xc9d8e2), col(0xe6c3c0), col(0xd7e0c4)][(f + u * 2) % 4]); // a curtain half drawn
      if (f > 0) { front.box('plain', .7, .5, .32, x + 1.1, y + .08, .55, col(0xdfe2e0)); front.cyl('plain', .17, .17, .02, x + 1.1, y + .16, .72, col(0x8f9698), 10, [PI / 2, 0, 0]);
        if ((f + u) % 2 === 0) { front.cyl('plain', .025, .025, 2.4, x, y + 1.72, .62, col(0xc9ced0), 5, [0, 0, PI / 2]); for (let i = 0; i < 4; i++) front.box('plain', .36, .5 + .2 * r(), .03, x - .8 + i * .5 + .1 * r(), y + 1.15 - .1 * r(), .62, [col(0xf2f2ee), col(0x6f8fb5), col(0xd96a5a), col(0xe9cf6a), col(0x8fb58f)][Math.floor(r() * 5)]); }
        else if (u !== 1) front.box('plain', 1.3, .7, .2, x - .3, y + .5, 1.02, [col(0xf4efe6), col(0xe7c9cf), col(0xc9d6e8)][(f + u) % 3]); } // a futon over the rail
    }
    if (f > 0) { front.box('plaster', W + .1, .16, 1.05, 0, y - .1, .52, trim); front.box('plain', W + .1, .7, .05, 0, y + .12, 1.02, col(0xc5d3cf)); front.box('plain', W + .14, .06, .1, 0, y + .86, 1.02, col(0x9aa3a6)); for (let u = 0; u <= 3; u++) front.box('plaster', .06, fh - .5, 1.0, -W / 2 + u * bw, y + .06, .52, col(0xe6e2d8)); }
    // the back: the open corridor, a door and a kitchen window to each flat
    for (let u = 0; u < 3; u++) { const x = -W / 2 + (u + .5) * bw - .5; back.box('plain', .9, 1.9, .06, x - .5, y + .14, .03, [col(0x4f6f6a), col(0x6a5446), col(0x4a5f7a)][f % 3]); back.box('plain', .06, .12, .05, x - .2, y + 1.05, .08, C.gold); back.box('plaster', 1.0, .9, .06, x + .8, y + 1.0, .03, col(0x9aa3a6)); back.box((f + u) % 2 ? 'glassLit' : 'glass', .86, .76, .05, x + .8, y + 1.07, .05); for (let i = 0; i < 5; i++) back.box('plain', .03, .8, .03, x + .44 + i * .18, y + 1.05, .12, col(0x9aa3a6)); back.box('plain', .3, .4, .2, x + 1.5, y + .1, .14, col(0xdfe2e0)); }
    if (f > 0) { back.box('plaster', W + .1, .16, 1.15, -.0, y - .1, .57, trim); back.box('plain', W + .1, .06, .06, 0, y + 1.0, 1.1, col(0x9aa3a6)); for (let i = 0; i <= 26; i++) back.box('plain', .04, 1.0, .04, -W / 2 + i * (W / 26), y + .02, 1.1, col(0x9aa3a6)); }
  }
  // the entrance: glass doors under a canopy, the name over it, letterboxes, a drinks machine
  front.box('plaster', 2.6, 2.3, .1, 0, G, .03, col(0x9aa3a6)); for (const s of [-1, 1]) front.box('glassLit', 1.1, 2.0, .06, s * .58, G + .1, .08); front.box('plaster', 3.6, .16, 2, 0, G + 2.4, 1, trim); for (const s of [-1, 1]) front.cyl('plain', .07, .07, 2.4, s * 1.6, G, 1.85, col(0x9aa3a6), 6); front.box('plain', 2, .34, .06, 0, G + 2.56, 2, col(0x3d6a58));
  front.box('plain', 1.1, .8, .2, -1.9, G + .7, .12, col(0xb9bdbc)); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) front.box('plain', .22, .2, .03, -2.3 + i * .27, G + .78 + j * .25, .23, col(0x8f9698));
  front.box('plain', .8, 1.7, .6, 2.1, G, .4, col(0xd8402f)); front.box('lamp', .62, .8, .04, 2.1, G + .78, .72); front.box('plain', .62, .3, .04, 2.1, G + .3, .72, col(0x2a2a2a));
  // bicycles
  for (let i = 0; i < 5; i++) { const B = K.at(-6.6 + i * .5, g0, 4.5, .15 * (r() - .5)); for (const z of [-.42, .42]) B.add('plain', new THREE.TorusGeometry(.26, .03, 4, 12).rotateY(PI / 2), TRS(0, .3, z), col(0x2a2a2a)); B.beam('plain', V(0, .3, -.42), V(0, .62, .1), .04, .04, [col(0xc65a48), col(0x5f7f9c), col(0xe9e6dc), col(0x3d6a58), col(0xe9cf6a)][i]); B.beam('plain', V(0, .3, .42), V(0, .78, .3), .04, .04, col(0x8f9698)); B.box('plain', .1, .05, .22, 0, .68, -.12, col(0x2a2a2a)); B.box('plain', .4, .03, .03, 0, .8, .3, col(0x8f9698)); }
  // the stair tower on the side, drain pipes
  const S = K.at(W / 2 + .9, 0, -1.9); S.box('plaster', 1.8, top + .9 - G, 2.6, 0, G, 0, col(0xeeeae0)); for (let f = 0; f < n; f++) S.at(.9, 0, 0, PI / 2).box(f % 2 ? 'glassLit' : 'glass', .7, 1.5, .06, 0, G + f * fh + .5, .03); S.box('plaster', 1.9, .16, 2.7, 0, top + .9, 0, trim);
  for (const [x, z] of [[-W / 2 - .06, D / 2 - .2], [W / 2 + .06, D / 2 - .2], [-W / 2 - .06, -D / 2 + .2]]) K.cyl('plain', .06, .06, top - G, x, G, z, col(0xb9bdbc), 6);
  // the roof: parapet, the lift's machine room, a water tank on its frame, an aerial, air handlers
  K.box('flatroof', W + 1, .3, D + 1, 0, top, 0, null); for (const [w, d, x, z] of [[W + 1, .2, 0, D / 2 + .4], [W + 1, .2, 0, -D / 2 - .4], [.2, D + .6, W / 2 + .4, 0], [.2, D + .6, -W / 2 - .4, 0]]) { K.box('flatroof', w, .7, d, x, top + .3, z, null); K.box('plain', w + .06, .06, d + .06, x, top + 1.0, z, col(0xb9bdbc)); }
  K.box('plaster', 3.5, 1.5, 2.3, -2.2, top + .3, -1.9, col(0xeeeae0)); K.box('flatroof', 3.8, .18, 2.6, -2.2, top + 1.8, -1.9, null); K.box('plain', .8, 1.3, .05, -2.2, top + .34, -.74, col(0x6c7a7d));
  for (const a of [-1, 1]) for (const b of [-1, 1]) K.box('plain', .1, 1.1, .1, 2.6 + a * .6, top + .3, .6 + b * .6, col(0x8f9698)); K.box('plain', 1.5, .08, 1.5, 2.6, top + 1.4, .6, col(0x8f9698)); K.cyl('plain', .8, .8, 1.3, 2.6, top + 1.48, .6, col(0xdfe6e4), 12); K.add('plain', new THREE.SphereGeometry(.8, 12, 4, 0, PI * 2, 0, PI / 2).scale(1, .35, 1), TRS(2.6, top + 2.78, .6), col(0xdfe6e4));
  K.cyl('plain', .03, .03, 2.2, -4.2, top + .3, 2.4, col(0x8f9698), 5); for (let i = 0; i < 4; i++) K.box('plain', .9 - i * .15, .03, .03, -4.2, top + 1.7 + i * .18, 2.4, col(0x8f9698)); for (const x of [-.4, .9]) K.box('plain', .9, .6, .6, x, top + .3, 2.3, col(0xcfd4d2));
  // a street lamp at the corner of the car park
  K.cyl('plain', .06, .05, 3.6, 7, g0, 4.6, col(0x8f9698), 6); K.box('plain', .1, .08, .7, 7, g0 + 3.56, 4.9, col(0x8f9698)); K.box('lamp', .2, .08, .3, 7, g0 + 3.48, 5.15);
});

// ---------- the ordinary houses ----------
// Most of a village: plain walls (大壁) in the house's own colour, weatherboards low on the wall where the plain form
// has its band of boards, a stone base, framed windows and a sliding door set into the wall, a tiled gable roof with
// its ridge and barge boards. Their walls and boards are white here: each house gives them its own colours
// (houses.js houseLook, the same as its plain form: 'plaster' the wall's, 'boards' the weatherboards').
// (LIT: seen from a little way off the rolls' own shade darkens a roof against its plain form; this makes up for it)
const LIT = col(0xffffff).multiplyScalar(1.12), PALE = col(0xf6f6f6), TRIM = col(0x6b5a4c), SASH = col(0x8a8378), FRAME = col(0x5d4c3f);
// a low clipped hedge: a few long rounded lumps
function lowHedge(K, w, d, x, z, h, r, c = col(0x5f8f58)) { if (!FURN) return; const along = w > d, L = Math.max(w, d), n = Math.max(2, Math.round(L / 2.1));
  for (let i = 0; i < n; i++) { const t = (i + .5) / n - .5, g = new THREE.SphereGeometry(.75, 7, 4), p = g.attributes.position, sd = r() * 9;
    for (let j = 0; j < p.count; j++) { const f = 1 + .12 * Math.sin(p.getX(j) * 5 + sd) * Math.sin(p.getZ(j) * 4 + sd * 2); p.setXYZ(j, p.getX(j) * f, p.getY(j) * f, p.getZ(j) * f); }
    g.scale(along ? L / n / 1.3 : d / 1.25, h / 1.2, along ? d / 1.25 : L / n / 1.3); g.translate(x + (along ? t * L : 0), G + h * .46, z + (along ? 0 : t * L)); K.add('foliage', facets(g, c, G, G + h * 1.05, r, .68, 1.1)); } }
// a board wall along x at z (板塀): planks as one face with its grain upright, posts, a cap
function boardWall(K, w, x, z, h, c = col(0x94806a)) { if (!FURN) return; const g = boxUV(new THREE.BoxGeometry(w, h, .12), w, h, .12), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i));
  K.add('wood', g, TRS(x, G + h / 2, z), c); K.box('wood', w + .2, .1, .3, x, G + h, z, k(c, .8)); const n = Math.max(1, Math.round(w / 2.4)); for (let i = 0; i <= n; i++) K.box('wood', .2, h + .06, .2, x - w / 2 + i * w / n, G, z, k(c, .72)); }
// a plastered wall with a tiled coping (土塀), along x or z
function plasterWall(K, w, d, x, z, h) { K.box('plaster', w, h, d, x, G, z, PALE); K.box('stone', w + .06, .22, d + .06, x, G, z, k(C.stone, .9)); const along = w > d;
  K.box('roof', along ? w + .2 : d + .7, .1, along ? d + .7 : w + .2, x, G + h, z, k(WHITE, .9)); K.box('roof', along ? w + .2 : .3, .16, along ? .3 : w + .2, x, G + h + .1, z, k(WHITE, .72)); }
// a window set into a plain wall: a pale sash in a dark frame, a sill
const sash = (F, x, y, w, h, lit, nx = 2) => win(F, x, y, w, h, { nx, ny: 1, lit, sill: true, frame: FRAME, bar: SASH });
// the body of a gabled house, its ridge along x: base, walls, gable ends, roof. band: boards up to this height all
// round; o.side: boards on the right-hand gable wall up to that height. Returns the four faces to set openings into.
function gabled(K, W, D, top, rise, eave, o = {}) {
  const y0 = G + .26, e = eave, yr = top + rise, wy = top + rise * e / (D / 2 + e), L = W + 2 * e;
  K.box('stone', W + .24, .3, D + .24, 0, G - .04, 0, k(C.stone, .92));
  K.box('plaster', W, wy - y0, D, 0, y0, 0, PALE);
  const front = K.at(0, 0, D / 2), back = K.at(0, 0, -D / 2, PI), left = K.at(-W / 2, 0, 0, -PI / 2), right = K.at(W / 2, 0, 0, PI / 2);
  if (o.band) for (const [F, w] of [[front, W], [back, W], [left, D], [right, D]]) { boards(F, w, y0, o.band, WHITE, TRIM, 0, 'boards', .44); F.box('wood', w + .1, .1, .16, 0, y0 + o.band, .03, TRIM); }
  if (o.side) { boards(right, D, y0, o.side, WHITE, TRIM, 0, 'boards', .44); right.box('wood', D + .1, .1, .16, 0, y0 + o.side, .03, TRIM); }
  for (const x of [-1, 1]) for (const z of [-1, 1]) K.box('wood', .16, wy - y0, .16, x * (W / 2 - .02), y0, z * (D / 2 - .02), TRIM); // corner boards
  K.box('wood', W + e * 1.6, .1, D + e * 1.6, 0, top - .02, 0, k(TRIM, 1.2)); // the eaves' boarding
  K.slope('roof', V(-L / 2, top, D / 2 + e), V(L / 2, top, D / 2 + e), V(L / 2, yr, 0), V(-L / 2, yr, 0), LIT); K.slope('roof', V(L / 2, top, -D / 2 - e), V(-L / 2, top, -D / 2 - e), V(-L / 2, yr, 0), V(L / 2, yr, 0), LIT);
  ridge(K, L - .1, yr + .02, 0, k(WHITE, .8), 0, .62);
  for (const s of [-1, 1]) { const E = K.at(0, 0, 0, s > 0 ? 0 : PI); E.gable(o.gable ?? 'plaster', D, wy, yr - wy - .12, W / 2, PALE);
    for (const t of [-1, 1]) E.beam('wood', V(W / 2 + e - .08, top + .02, t * (D / 2 + e)), V(W / 2 + e - .08, yr - .02, 0), .09, .22, TRIM);
    E.at(W / 2, 0, 0, PI / 2).box('wood', .5, .5, .06, 0, yr - 1.25, .02, FRAME); } // the gable's vent
  return { front, back, left, right, y0, wy };
}
// a small tiled roof over a door or along a front (庇), lower at its outer edge
function pent(K, w, x, z0, z1, yOut, yIn, posts = true) { K.slope('roof', V(x - w / 2, yOut, z1), V(x + w / 2, yOut, z1), V(x + w / 2, yIn, z0), V(x - w / 2, yIn, z0), LIT); K.box('wood', w, .08, z1 - z0, x, yOut - .14, (z0 + z1) / 2, k(TRIM, 1.15), [-.2, 0, 0]);
  if (posts) for (const s of [-1, 1]) { K.box('stone', .3, .1, .3, x + s * (w / 2 - .25), G, z1 - .25, C.stone); K.box('wood', .14, yOut - G - .2, .14, x + s * (w / 2 - .25), G + .1, z1 - .25, TRIM); } }
const pad = (K, w, d, x, z, c, lift = .06) => K.box('ground', w, lift + .2, d, x, G - .2, z, c);
const steps = (K, x, z, n = 4) => { for (let i = 0; i < n; i++) K.cyl('stone', .3, .28, .06, x + (i % 2 ? .1 : -.1), G, z + i * .48, k(C.stone, .95 + .1 * K.r()), 7); };

// the home (住宅): one storey and a loft under a gable, a porch over the door, a hedge on two sides, the car on gravel
type('home', 61, (K, r) => {
  plot(K, 14.6, 13, C.gravel, .4, 0, .8); lowHedge(K, 14.6, .8, 0, -5.3, 1.0, r); lowHedge(K, .8, 9, -6.9, -1.2, 1.0, r);
  pad(K, 3, 4, 5.2, 4.8, C.gravel); car(K, 5.2, 4.8, col(0xe9e6dc));
  body(() => { const H = gabled(K, 7.5, 6, 3.2, 2.5, .9, { side: 1.5 });
  sash(H.front, 2, 1.55, 2.2, 1.15, true, 3); genkan(H.front, -1.7, H.y0 + .02, 1.5, 1.95); pent(K, 3.6, -1.7, 3.0, 5.0, 2.45, 2.95); K.box('stone', 2.4, .16, 1.5, -1.7, G, 3.75, k(C.stone, 1.02));
  for (const x of [-2, 2]) sash(H.back, x, 1.5, 1.8, 1.1, x > 0); sash(H.left, .4, 1.5, 1.6, 1.1, false); sash(H.right, -.6, H.y0 + 1.75, 1.3, .8, true);
  steps(K, -1.7, 4.9, 3); }); furn(() => { K.cyl('plain', .3, .34, .5, -4.6, G, 3.4, col(0xb07a52), 8); const g = lump(.42, 1, 3, .2); g.translate(-4.6, G + .78, 3.4); K.add('foliage', facets(g, col(0x4f8a52), G + .4, G + 1.2, r)); }); // a potted shrub by the door
  tufts(K, -6.4, -4.6, 6.6, -3.4, 10, r, 1, 0); tufts(K, -6.2, 3.6, 3.2, 6.8, 14, r, 1, 0);
}, true);
// the town house (町家): two storeys close to the street, a lattice front under a tiled pent roof, boards below
type('town', 62, (K, r) => {
  plot(K, 12.4, 12.4, C.gravel, .32, 0, .6); pad(K, 2.4, 3.6, -4.8, 4.4, C.asphalt); car(K, -4.8, 4.4, col(0x5f7f9c)); boardWall(K, 12.4, 0, -5.4, 1.4);
  body(() => { const H = gabled(K, 6.4, 6.4, 5.8, 2.3, .7, { band: 2 });
  for (const x of [-1.4, 1.4]) { sash(H.front, x, 4.0, 1.8, 1.2, x < 0, 3); sash(H.back, x, 4.0, 1.6, 1.2, x > 0); }
  // the ground floor's front: a lattice window (格子) and the door, under the pent roof that runs the width of the house
  H.front.box('wood', 2.7, 2.2, .1, -1.5, H.y0 + .1, .04, FRAME); H.front.box('glassLit', 2.5, 2.0, .06, -1.5, H.y0 + .2, .07); for (let i = 0; i < 9; i++) H.front.box('wood', .07, 2.0, .07, -2.65 + i * .2875, H.y0 + .2, .12, k(TRIM, .9));
  genkan(H.front, 1.7, H.y0 + .02, 1.6, 2.2, col(0x3d5a78)); pent(K, 7.6, 0, 3.2, 4.9, 2.8, 3.35, false); K.box('stone', 2.2, .14, 1.2, 1.7, G, 3.8, k(C.stone, 1.02));
  sash(H.left, 0, 4.0, 1.5, 1.1, false); sash(H.right, .5, 4.0, 1.5, 1.1, true); sash(H.back, -1.4, 1.5, 1.6, 1.0, false); });
  furn(() => { for (let i = 0; i < 3; i++) K.cyl('plain', .22, .26, .4, 3.4 + i * .62, G, 3.7, [col(0xb07a52), col(0x7d8a8f), col(0xb07a52)][i], 7); for (let i = 0; i < 3; i++) { const g = lump(.3, 0, i + 2, .25); g.translate(3.4 + i * .62, G + .62, 3.7); K.add('foliage', facets(g, [col(0x5f8f55), col(0x86b866), col(0x4f8a52)][i], G + .3, G + .9, r)); } }); // pot plants by the door
  tufts(K, -6, -5, 6, -4, 10, r, .92, 0);
}, true);
// the storehouse (蔵): thick white walls on a tiled skirt (海鼠壁), a heavy door under its own little roof, one barred window
type('kura', 63, (K, r) => {
  plot(K, 11, 10, C.gravel, .28, 0, .4); furn(() => plasterWall(K, 11, .5, 0, -4.5, 1.3));
  body(() => { const R = K.at(0, 0, 0, PI / 2), H = gabled(R, 4.2, 5, 4.6, 2.6, .7, {}), sk = 1.2; // (its gable faces the lane)
  for (const [F, w] of [[H.front, 4.2], [H.back, 4.2], [H.left, 5], [H.right, 5]]) { F.box('plain', w + .08, sk, .08, 0, H.y0, 0, col(0x4a4f57)); const n = Math.round(w / .6); for (let i = 0; i <= n; i++) F.box('plaster', .08, sk, .05, -w / 2 + i * w / n, H.y0, .06, PALE); for (let j = 0; j <= 2; j++) F.box('plaster', w + .1, .08, .05, 0, H.y0 + j * (sk - .08) / 2, .065, PALE); }
  const F = H.right; F.box('plaster', 2.0, 2.7, .2, 0, H.y0, .06, PALE); F.box('plaster', 1.6, 2.45, .16, 0, H.y0, .16, PALE); F.box('wood', 1.2, 2.2, .1, 0, H.y0, .24, k(C.dark, .95)); for (const y of [.6, 1.2, 1.8]) F.box('plain', 1.2, .06, .03, 0, H.y0 + y, .3, col(0x2a2a2a));
  F.box('plaster', 1.0, .8, .12, 0, 3.55, .05, PALE); F.box('plain', .64, .5, .08, 0, 3.7, .1, col(0x2c2a28)); for (let i = 0; i < 4; i++) F.box('plain', .04, .5, .04, -.24 + i * .16, 3.7, .16, col(0x55595c));
  pent(K, 2.8, 0, 2.5, 3.5, 2.95, 3.3, false); K.box('ground', 2.2, .16, 1.0, 0, G + .02, 3.0, k(C.stone, 1.02)); steps(K, 0, 3.9, 2); });
  tufts(K, -5.2, -3.9, 5.2, -2.8, 8, r, 1, 0); tufts(K, -5.2, 2.8, -1.6, 5, 6, r, 1, 0); tufts(K, 1.6, 2.8, 5.2, 5, 6, r, 1, 0);
}, true);
// the shed (納屋): boards to the eaves, a wide sliding door, tools and firewood against it, a few rows of vegetables
type('shed', 64, (K, r) => {
  plot(K, 8, 6.4, C.soil, .24);
  body(() => { const H = gabled(K, 5, 3.5, 2.3, 1.4, .6, { band: 1.75, gable: 'boards' });
  H.front.box('wood', 2.6, 1.85, .1, 0, H.y0, .1, FRAME); for (const s of [-1, 1]) { H.front.box('boards', 1.2, 1.7, .06, s * .62 + .2, H.y0 + .06, .16, k(WHITE, .86)); H.front.box('wood', 1.2, .08, .08, s * .62 + .2, H.y0 + .9, .2, TRIM); } H.front.box('wood', 3.2, .1, .14, 0, H.y0 + 1.86, .14, TRIM);
  sash(H.left, 0, 1.5, 1.0, .6, false); });
  furn(() => { K.box('wood', 1.5, .8, .5, -1.6, G, 2.2, k(C.wood, 1.05)); for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) K.cyl('plain', .12, .12, .04, -2.2 + i * .24, G + .12 + j * .26, 2.47, k(C.timber, .8 + .3 * r()), 6, [PI / 2, 0, 0]); });
  furn(() => { K.beam('wood', V(2.05, G, 2.3), V(2.2, G + 1.7, 1.85), .05, .05, C.wood); K.beam('wood', V(2.3, G, 2.3), V(2.4, G + 1.5, 1.85), .05, .05, C.wood); });
  furn(() => { for (let i = 0; i < 3; i++) { K.box('ground', .7, .16, 3.6, 4.6 + i * .8, G, 0, k(C.soil, .82 + .08 * (i % 2))); for (let j = 0; j < 6; j++) { const g = lump(.22, 0, r() * 9, .3); g.scale(1, .8, 1); g.translate(4.6 + i * .8, G + .26, -1.5 + j * .6); K.add('foliage', facets(g, [col(0x6fa35a), col(0x8cc063), col(0x5f8f55)][i], G, G + .5, r)); } } });
}, true);
// the garden house (庭のある家): a small hipped house behind its plastered wall, a pond, a lantern, a trained pine
type('garden', 65, (K, r) => { const P = K.at(0, .55 - G, 0), Hs = P.at(-1.4, 0, -2), W = 5, D = 4, top = 2.6 + G - .55, y0 = G + .26;
  P.box('ground', 9, .1, 9, 0, G - .1, 0, col(0xcfc8b4));
  body(() => { Hs.box('stone', W + .24, .3, D + .24, 0, G - .04, 0, k(C.stone, .92)); Hs.box('plaster', W, top - y0, D, 0, y0, 0, PALE);
  const front = Hs.at(0, 0, D / 2), back = Hs.at(0, 0, -D / 2, PI), left = Hs.at(-W / 2, 0, 0, -PI / 2);
  boards(front, W, y0, .9, WHITE, TRIM, 0, 'boards', .44); for (const x of [-1, 1]) for (const z of [-1, 1]) Hs.box('wood', .16, top - y0, .16, x * (W / 2 - .02), y0, z * (D / 2 - .02), TRIM);
  genkan(front, 0, y0 + .02, 1.4, 1.75); for (const x of [-1.7, 1.7]) shoji(front, x, y0 + .95, 1.1, .8, x > 0, .07); sash(back, 0, y0 + .9, 1.8, .8, true); sash(left, 0, y0 + .9, 1.4, .8, false);
  Hs.box('wood', W + 1.5, .1, D + 1.5, 0, top - .02, 0, k(TRIM, 1.2)); Hs.ring('roof', W + 1.6, D + 1.6, top, W - 3.4, 0, top + 2, LIT); hips(Hs, [[W + 1.6, D + 1.6, top], [W - 3.4, 0, top + 2]], k(WHITE, .82), .26); ridge(Hs, W - 3.3, top + 1.98, 0, k(WHITE, .8), 0, .6); });
  plasterWall(P, 3.4, .3, -2.8, 4.3, .95); plasterWall(P, 3.4, .3, 2.8, 4.3, .95); plasterWall(P, .3, 9, 4.35, 0, .95); plasterWall(P, .3, 5, -4.35, 2, .95);
  for (const s of [-1, 1]) { P.box('wood', .2, 1.7, .2, s * .95, G, 4.3, C.post); } P.box('wood', 2.6, .16, .24, 0, G + 1.6, 4.3, C.post); P.box('roof', 2.9, .1, .9, 0, G + 1.78, 4.3, k(WHITE, .9)); // the gate
  { const g = new THREE.CylinderGeometry(1.15, 1.25, .1, 9); g.scale(1, 1, .7); P.add('plain', g, TRS(2, G + .02, 2), col(0x6fa6c0)); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, st = lump(.26, 0, i * 1.7, .25); st.scale(1, .6, 1); st.translate(2 + Math.cos(a) * 1.25, G + .1, 2 + Math.sin(a) * .88); P.add('stone', st, null, k(C.stone, .82 + .25 * r())); } }
  lantern(P, 3.4, 3, .6); furn(() => { pine(P, 2.9, -.4, 2.2, r); camellia(P, -3.2, 3.2, .8, r); }); steps(P, -1.2, .3, 6); // (the garden's pines are its plot's trees, house-models.js)
  tufts(P, .4, .2, 4, 3.9, 16, r, 1, 0); tufts(P, -4, 1, -2.4, 4, 8, r, 1, 0);
}, true);

// ---------- materials ----------
function canvasTex(size, draw, repeat) { if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); draw(g, size, rng(size * 7 + Math.round(repeat * 100)));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(repeat, repeat); t.anisotropy = 8; return t; }
const gray = v => `rgb(${v | 0},${v | 0},${v | 0})`;
const TEX = {
  // pan tiles: a round roll and a flat pan, course over course (drawn light: each house tints it with its roof colour)
  // the pans between the built rolls (4 × 4 to a tile of the texture: TILE.pitch by TILE.course each): each tile its own
  // grey, shaded where it runs under the roll beside it and under the course above (drawn light: the house tints it)
  roof: canvasTex(256, (g, s, r) => { const n = 4, tw = s / n, rh = s / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = i * tw, y = j * rh, b = 206 + r() * 46; g.fillStyle = gray(b); g.fillRect(x, y, tw, rh);
      const gr = g.createLinearGradient(x, 0, x + tw, 0); gr.addColorStop(0, 'rgba(0,0,0,.24)'); gr.addColorStop(.3, 'rgba(0,0,0,0)'); gr.addColorStop(.7, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.24)'); g.fillStyle = gr; g.fillRect(x, y, tw, rh);
      const gv = g.createLinearGradient(0, y, 0, y + rh); gv.addColorStop(0, 'rgba(0,0,0,.3)'); gv.addColorStop(.22, 'rgba(0,0,0,0)'); gv.addColorStop(.9, 'rgba(255,255,255,.1)'); gv.addColorStop(1, 'rgba(255,255,255,.16)'); g.fillStyle = gv; g.fillRect(x, y, tw, rh); } }, 1),
  stone: canvasTex(256, (g, s, r) => { g.fillStyle = gray(150); g.fillRect(0, 0, s, s); const rows = 6, rh = s / rows;
    for (let j = 0; j < rows; j++) { let x = -r() * 40; while (x < s) { const w = 34 + r() * 38, b = 200 + r() * 55; g.fillStyle = `rgb(${b | 0},${(b * .985) | 0},${(b * .95) | 0})`; g.beginPath(); g.roundRect(x + 2, j * rh + 2, w - 4, rh - 4, 5); g.fill(); x += w; } }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${r() * .06})`; g.fillRect(r() * s, r() * s, 2, 2); } }, .42),
  wood: canvasTex(256, (g, s, r) => { g.fillStyle = gray(236); g.fillRect(0, 0, s, s); for (let i = 0; i < 150; i++) { g.fillStyle = `rgba(0,0,0,${.02 + r() * .08})`; g.fillRect(r() * s, 0, 1 + r() * 3, s); } for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(0,0,0,.24)'; g.fillRect(i * 64, 0, 2, s); } }, .5),
  plaster: canvasTex(256, (g, s, r) => { g.fillStyle = gray(248); g.fillRect(0, 0, s, s); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(90,70,40,${r() * .01})`; g.beginPath(); g.arc(r() * s, r() * s, 6 + r() * 26, 0, 7); g.fill(); } for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(0,0,0,${r() * .05})`; g.fillRect(r() * s, r() * s, 1.5, 1.5); } }, .3),
  ground: canvasTex(256, (g, s, r) => { g.fillStyle = gray(244); g.fillRect(0, 0, s, s); for (let i = 0; i < 2600; i++) { const v = r(); g.fillStyle = v < .5 ? `rgba(0,0,0,${r() * .09})` : `rgba(255,255,255,${r() * .12})`; g.fillRect(r() * s, r() * s, 1 + r() * 2.5, 1 + r() * 2.5); } }, .22),
};
TEX.roof?.repeat.set(1 / (4 * TILE.pitch), 1 / (4 * TILE.course));
// The 'leaf' material: what a season brings and takes. Kinds 0-4 are leaves (grey shading in the vertex colour, the
// colour from the season; they fall as winter comes, a few already in autumn); the rest keep their own colour and are
// only there in their season: fruit (autumn, winter), the rice harvest (autumn), snow ropes (winter), flowers (spring).
const glsl = list => list.map(h => { const c = col(h); return `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`; }).join(', ');
const LEAF_GLSL = ` { float id = floor( vLeaf.x + .5 ); vec4 w = uSeason / max( 1e-4, uSeason.x + uSeason.y + uSeason.z + uSeason.w );
    if ( id < 4.5 ) { int i = int( id ); float fall[5] = float[5]( .1, .15, .05, .55, .2 ); if ( vLeaf.y < w.w * 1.02 + w.z * fall[i] ) discard;
      vec3 sp[5] = vec3[5]( ${glsl([0x9cc76a, 0xf7b6ca, 0xa9cf6e, 0xa5c86a, 0xa3c873])} ), su[5] = vec3[5]( ${glsl([0x4f8f4e, 0x4f9a50, 0x5c9a48, 0x5f9a4c, 0x5a9450])} ), au[5] = vec3[5]( ${glsl([0xc48a3c, 0xc8603a, 0xe9c33c, 0xc9553a, 0xc2ad4c])} );
      diffuseColor.rgb *= sp[i] * w.x + su[i] * w.y + au[i] * ( w.z + w.w ); }
    else { vec4 m = id < 5.5 ? vec4( 0., 0., 1., 1. ) : id < 6.5 ? vec4( 0., 0., 1., 0. ) : id < 7.5 ? vec4( 0., 0., 0., 1. ) : vec4( 1., 0., 0., 0. ); if ( dot( w, m ) < .5 ) discard; } }`;
// Snow lies on what faces the sky (the map's ROOF_SNOW, like the plain houses); lit things glow by the map's night.
function patch(mat, { snow = 1, glow, leaf } = {}) {
  mat.onBeforeCompile = sh => {
    if(leaf)foliageNodes(sh);
    nearModelNodes(sh,snow,glow);
    sh.uniforms.uRoofSnow = ROOF_SNOW; sh.uniforms.uLights = DAY_UNIFORMS.uLights;
    if (leaf) { sh.uniforms.uSeason = { value: landWeights }; sh.vertexShader = 'varying vec2 vLeaf;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLeaf = uv;'); sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + LEAF_GLSL); }
    sh.fragmentShader = 'uniform float uRoofSnow, uLights; uniform vec4 uSeason; varying vec2 vLeaf;\n' + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .93, .95, .97 ), ${snow.toFixed(2)} * min( 1., uRoofSnow * 1.35 ) * smoothstep( .45, .8, inverseTransformDirection( normal, viewMatrix ).y ) );`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (glow ? ` totalEmissiveRadiance += vec3(${glow.slice(0,3).join(',')}) * ${glow[3].toFixed(2)} * uLights;` : ''));
  };
  mat.customProgramCacheKey = () => 'near-house:' + snow + ':' + (glow || '') + (leaf ? ':leaf' : '');
  mat.userData.cityViewRole = 'house';
  return mat;
}
// Grass takes the season's colour where it stands (season-blend.js), sways with the map's wind, and in winter lies
// pressed down and white under the snow.
export const GRASS_COLOURS = { spring: 0x8ccc58, summer: 0x79bb4e, autumn: 0x9ab552, winter: 0xeef2f4 };
function grassMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), palette = { value: seasonPalette(m, SEASON_KEYS.map(k => GRASS_COLOURS[k])) };
  m.onBeforeCompile = sh => {
    if (MEADOW) nearGrassNodes(sh, U); else bankPlantNodes(sh,'uGrass',U*.34,U); // (the meadow on WebGPU: grass-carpet-nodes.js)
    Object.assign(sh.uniforms, seasonUniforms, windUniforms, { uGrass: palette });
    sh.vertexShader = `varying vec4 vGrassSeason;\n${SEASON_GLSL}\n${WIND_GLSL}\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec4 grassAt = vec4( position, 1. );
    #ifdef USE_INSTANCING
      grassAt = instanceMatrix * grassAt;
    #endif
    vec3 grassPlace = ( modelMatrix * grassAt ).xyz; vGrassSeason = seasonAt( grassPlace );
    float grassUp = uv.y * ${U.toFixed(3)}, grassStand = 1. - vGrassSeason.w;
    transformed.y -= grassUp * .62 * vGrassSeason.w;
    transformed.xz += uWindDir * ( windSway( grassPlace.xz ) * .34 + uWind * .1 * sin( uWindT * 3.1 + grassPlace.x * 610. + grassPlace.z * 470. ) ) * grassUp * grassStand${MEADOW ? ' * min( 1., grassUp / .004 )' : ''}; }`);
    sh.fragmentShader = `varying vec4 vGrassSeason; uniform vec3 uGrass[4];\n${SEASON_GLSL}\n` + sh.fragmentShader
      .replace('#include <color_fragment>', 'diffuseColor.rgb = seasonMix( uGrass, vGrassSeason );\n#include <color_fragment>')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( vNormal );\n#include <normal_fragment_maps>'); // (both sides of a blade take the light alike)
  };
  m.customProgramCacheKey = () => 'near-grass';
  return m;
}
const std = (o, p) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, ...o }), p);
export const NEAR_MATERIALS = {
  roof: std({ map: TEX.roof, roughness: .74, side: THREE.DoubleSide, color: new THREE.Color(1.25, 1.25, 1.25) }),
  tiles: std({ map: TEX.roof, roughness: .74, side: THREE.DoubleSide, color: new THREE.Color(1.25, 1.25, 1.25) }),
  flatroof: std({ map: TEX.ground, roughness: .95, color: new THREE.Color(1.06, 1.06, 1.04) }),
  wood: std({ map: TEX.wood, roughness: .85 }, { snow: .9 }), boards: std({ map: TEX.wood, roughness: .9 }, { snow: .9 }), plaster: std({ map: TEX.plaster, roughness: .95 }, { snow: .9 }), stone: std({ map: TEX.stone, bumpMap: TEX.stone, bumpScale: 1.1 }),
  ground: std({ map: TEX.ground, roughness: 1 }), plain: std({ roughness: .8 }, { snow: .9 }), foliage: std({ roughness: 1, flatShading: true, side: THREE.DoubleSide }), leaf: std({ roughness: 1, flatShading: true, side: THREE.DoubleSide }, { leaf: true }),
  grass: grassMaterial(),
  glass: patch(new THREE.MeshStandardMaterial({ color: 0x4d6468, roughness: .2, metalness: .3 }), { snow: 0 }),
  glassLit: patch(new THREE.MeshStandardMaterial({ color: 0x4d6468, roughness: .2, metalness: .3 }), { snow: 0, glow: [1,.62,.26,2.2] }),
  shoji: patch(new THREE.MeshStandardMaterial({ color: 0xf4eedd, roughness: .9 }), { snow: 0, glow: [1,.70,.40,1.3] }),
  lamp: patch(new THREE.MeshStandardMaterial({ color: 0xe9e2cf, roughness: .7 }), { snow: 0, glow: [1,.72,.40,3] }),
};
// which materials take the house's own roof colour (the instance colour of houses.js)
export const NEAR_ROOF_KEYS = new Set(['roof', 'tiles', 'flatroof']);
// the bump maps are in u: bring them to map units once
for (const m of Object.values(NEAR_MATERIALS)) if (m.bumpMap) m.bumpScale *= U;
export const NEAR_MODELS = Object.freeze(models);
// the ordinary houses: many to a village, so they are built and shadowed more plainly (near-houses.js)
export const NEAR_PLAIN = new Set(['home', 'town', 'kura', 'shed', 'garden']);
// the forms a type has more than one of: houses.js gives each house one by where it stands
export const NEAR_VARIANTS = Object.freeze({ farm: farms });
// the same, of a yard alone (nearYard)
export const nearYardVariants = type => type === 'farm' ? FARMS.map((o, i) => nearYard(i ? 'farm' + i : 'farm')) : [nearYard(type)];
// what takes a house's own shade (each house a little lighter or darker than its neighbour)
// ('boards': the house's own board colour; 'plaster': its wall colour, houses.js)
export const NEAR_TINT_KEYS = new Set(['wood', 'plaster', 'boards', 'stone', 'ground', 'plain']);
// loose tufts for the open ground round the houses (near-ground.js): one of each kind, in map units
export const NEAR_TUFTS = Object.freeze(Object.fromEntries(Object.keys(BLADES).map((kind, i) => { const g = grassBlades([{ x: 0, z: 0, y: 0, s: 1 }], kind, rng(77 + i)); g.scale(U, U, U); return [kind, g]; })));
