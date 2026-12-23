// The close-up form of a place's model (spotmodels.js, sight-models.js). From afar a model is a symbol: flat colours,
// a disc of lawn, a ball on a stick for a tree. Near the camera the same model gains what the close-up houses have
// (near-models.js): roofs with tile rolls, ridges and a thick eave, walls with posts, beams and boards, stone in
// courses, paving in slabs; its lawn becomes a patch of the land's own colour that follows the ground and thins out at
// its rim, its mound gets a flared foot and a ring of stones, its trees a crown in layers.
// One mechanism for every model, in three parts:
//   1. dress(root)        after a builder has run and before the model is merged: reads the primitives the builder
//                         made (a four-sided cone or a pitched prism is a roof, a box is a wall, a stone base or
//                         paving by its colour) and adds the relief for them. What a builder marks itself
//                         (add / lawn / mound / tree / shrub) is built here too. All of it is one mesh.
//   2. far(material)      the same colour as its own material: what is drawn only from afar (the disc, the ball).
//   3. apron(...)         the lawn patch, laid on the real ground once the model stands where it stays.
// spotmodels.js fades the two forms into each other by the camera's distance (SIGHT_NEAR.swap) and lets a model down
// onto the ground as it does. No scene or DOM state here.
import * as THREE from 'three';
import { SWAP_BAND } from './fade.js';
import { sightCardTrees } from './near-trees.js';
import { ART } from './art.js';
import { spotTone, keyHex } from './spot-look.js';

export const SIGHT_NEAR = Object.freeze({
  swap: [2.6, 4.6],   // camera to model, map units: the close-up form is all there nearer than the first, gone beyond the second
  rest: .004,         // how far above the ground a model stands when seen close (.04 from afar)
  unit: .0045         // a post's thickness, map units: every relief size is a multiple of it, whatever the model's scale
});
const smooth = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// ?sightnear=off leaves every model in its far form at every distance, as the map was
export const SIGHT_NEAR_ENABLED = new URLSearchParams(globalThis.location?.search || '').get('sightnear') !== 'off';
export const sightNearWeight = distance => SIGHT_NEAR_ENABLED ? 1 - smooth(distance, SIGHT_NEAR.swap[0], SIGHT_NEAR.swap[1]) : 0;
// the two forms change places pixel by pixel within the middle of the range: the far one takes exactly the pixels the
// close-up one leaves (fade.js FADE_INVERSE, as for the houses), so there is never a hole and never both at once
export const sightFormFades = w => { const close = smooth(w, SWAP_BAND[0], SWAP_BAND[1]); return [close, 1 - close]; };

function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
// (a builder's hex is drawn in the design's colour, spot-look.js)
const colour = c => c?.isColor ? c : new THREE.Color(spotTone(c)), shade = (c, f) => colour(c).clone().multiplyScalar(f);
const BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), BLOB = new THREE.IcosahedronGeometry(1, 1), ROCK = new THREE.DodecahedronGeometry(1, 0);
const cyls = new Map(), cylinder = (rt, rb, seg) => { const k = rt.toFixed(4) + '|' + rb.toFixed(4) + '|' + seg; if (!cyls.has(k)) cyls.set(k, new THREE.CylinderGeometry(rt, rb, 1, seg, 1).toNonIndexed()); return cyls.get(k); };
const _v = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const TRS = (x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), V(sx, sy, sz));

// triangles with a colour each (and, for the soft kind, how much of each corner is there)
class Soup {
  constructor(alpha) { this.p = []; this.c = []; this.alpha = alpha; this.flat = []; }
  get count() { return this.p.length / 9; }
  vertex(v, c, a = 1) { this.p.push(v.x, v.y, v.z); this.c.push(c.r, c.g, c.b); if (this.alpha) this.c.push(a); }
  // (hint: the side the face looks to; the triangle is turned to it)
  tri(a, b, c, col, hint, alphas) {
    if (hint && _v.subVectors(b, a).cross(V().subVectors(c, a)).dot(hint) < 0) { const t = b; b = c; c = t; if (alphas) alphas = [alphas[0], alphas[2], alphas[1]]; }
    this.vertex(a, col, alphas?.[0]); this.vertex(b, col, alphas?.[1]); this.vertex(c, col, alphas?.[2]);
  }
  quad(a, b, c, d, col, hint) { this.tri(a, b, c, col, hint); this.tri(a, c, d, col, hint); }
  add(geo, matrix, col, alpha = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position;
    for (let i = 0; i < p.count; i++) this.vertex(_v.fromBufferAttribute(p, i).applyMatrix4(matrix), col, alpha);
  }
  geometry() {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, this.alpha ? 4 : 3));
    g.computeVertexNormals();
    for (const i of this.flat) g.attributes.normal.setXYZ(i, 0, 1, 0); // (a blade of grass is lit like the lawn it stands in)
    return g;
  }
}
// building blocks in one frame of the model (y = 0 is where the thing stands)
class Kit {
  constructor(soup, soft, matrix, random, u, soups) { this.soup = soup; this.soft = soft; this.m = matrix; this.rnd = random; this.u = u; this.soups = soups; }
  at(x = 0, y = 0, z = 0, ry = 0, s = 1) { return new Kit(this.soup, this.soft, this.m.clone().multiply(TRS(x, y, z, s, s, s, ry)), this.rnd, this.u / s, this.soups); }
  // the same blocks under another material (a crown in the season's own colour); colours then only shade it
  on(material) { return material ? new Kit(this.soups(material), this.soft, this.m, this.rnd, this.u, this.soups) : this; }
  geo(geo, local, col) { this.soup.add(geo, _m.multiplyMatrices(this.m, local), colour(col)); }
  box(w, h, d, x, y, z, col, ry = 0, rx = 0, rz = 0) { this.geo(BOX, TRS(x, y + h / 2, z, w, h, d, ry, rx, rz), col); }
  cyl(rt, rb, h, x, y, z, col, seg = 8, rx = 0, rz = 0) { this.geo(cylinder(rt / Math.max(rt, rb, 1e-6), rb / Math.max(rt, rb, 1e-6), seg), TRS(x, y + h / 2, z, Math.max(rt, rb), h, Math.max(rt, rb), 0, rx, rz), col); }
  blob(r, x, y, z, col, sy = 1, ry = 0, sx = 1) { this.geo(BLOB, TRS(x, y, z, r * sx, r * sy, r, ry), col); }
  rock(r, x, y, z, col, sy = .7, ry = 0) { this.geo(ROCK, TRS(x, y, z, r, r * sy, r * (.8 + this.rnd() * .4), ry, this.rnd(), this.rnd()), col); }
  // a bar from p to q, w wide and h high
  beam(p, q, w, h, col) {
    const dir = V().subVectors(q, p), L = dir.length(); if (L < 1e-6) return; dir.divideScalar(L);
    const side = V().crossVectors(Math.abs(dir.y) > .98 ? V(1, 0, 0) : UP, dir).normalize(), up = V().crossVectors(dir, side);
    const local = new THREE.Matrix4().makeBasis(side.multiplyScalar(w), up.multiplyScalar(h), dir.multiplyScalar(L)).setPosition(p.x + (q.x - p.x) / 2, p.y + (q.y - p.y) / 2, p.z + (q.z - p.z) / 2);
    this.geo(BOX, local, col);
  }
}

// ---------- what a colour is ----------
const PLASTER = new Set([0xf6f1e7, 0xefe6d2, 0xf0e6d2, 0xe9dcc4, 0xf3ead8, 0xf2ede4]);
const TIMBER = new Set([0x8a5a3b, 0x5b3e2b, 0x9a6a45]);
const STONE = new Set([0x9a9488, 0xb9b2a6]);
const PAVING = new Set([0xe3ccb0, 0xd9d2c3]);
const THATCH = new Set([0x8a7350]);
// (the village's own tones, near-models.js and houses.js: grey-brown timber and weathered boards, not black on white)
const POST = colour(0x8a7460), BOARD = colour(0x806c59), PANE = colour(0x56646a), SILL = colour(0xe3d9c6);

// ---------- roofs: tile rolls down every slope, a roll on every ridge and hip, a thick eave ----------
function roof(K, triangles, col, thatched) {
  const u = K.u, pitch = (thatched ? 3.2 : 2.1) * u, eave = (thatched ? 1.5 : .62) * u, edges = new Map(), dark = shade(col, .86), q = v => Math.round(v * 2e4);
  const key = (a, b) => { const ka = q(a.x) + ',' + q(a.y) + ',' + q(a.z), kb = q(b.x) + ',' + q(b.y) + ',' + q(b.z); return ka < kb ? ka + '|' + kb : kb + '|' + ka; };
  for (const [a, b, c] of triangles) {
    const n = V().subVectors(b, a).cross(V().subVectors(c, a)); if (n.lengthSq() < 1e-12) continue; n.normalize();
    if (n.y < .15 || n.y > .985) continue; // a gable end, the underside, a flat top
    const ua = V(n.z, 0, -n.x).normalize(), pts = [a, b, c], us = pts.map(p => p.dot(ua));
    for (let i = 0; i < 3; i++) {
      const p = pts[i], r = pts[(i + 1) % 3], o = pts[(i + 2) % 3], k = key(p, r);
      if (!edges.has(k)) edges.set(k, { p, r, normals: [] }); edges.get(k).normals.push(n);
      // the eave: a level edge with the rest of the face above it
      if (Math.abs(p.y - r.y) < u * .05 && o.y > p.y + u * .2) K.beam(V(p.x, p.y - eave * .35, p.z), V(r.x, r.y - eave * .35, r.z), eave, eave, thatched ? shade(col, .86) : dark);
    }
    const lo = Math.min(...us), hi = Math.max(...us), half = pitch * (thatched ? .42 : .3), rise = pitch * (thatched ? .2 : .3);
    for (let U = (Math.floor(lo / pitch) + .5) * pitch; U < hi; U += pitch) {
      const cut = [];
      for (let i = 0; i < 3; i++) { const j = (i + 1) % 3, d = us[j] - us[i]; if (Math.abs(d) > 1e-9 && (us[i] - U) * (us[j] - U) <= 0) cut.push(V().lerpVectors(pts[i], pts[j], (U - us[i]) / d)); }
      if (cut.length < 2) continue;
      let A = cut[0], B = cut[1].distanceTo(A) > 1e-6 ? cut[1] : cut[2]; if (!B || A.distanceTo(B) < pitch * .5) continue;
      if (A.y > B.y) { const t = A; A = B; B = t; }
      const tone = shade(col, thatched ? .95 + K.rnd() * .2 : 1.04 + K.rnd() * .18), side = V().copy(ua).multiplyScalar(half), top = V().copy(n).multiplyScalar(rise);
      const al = V().subVectors(A, side), ar = V().addVectors(A, side), at = V().addVectors(A, top), bl = V().subVectors(B, side), br = V().addVectors(B, side), bt = V().addVectors(B, top);
      K.soup.quad(al, at, bt, bl, tone, V().subVectors(top, side)); K.soup.quad(ar, br, bt, at, tone, V().addVectors(top, side));
      K.soup.tri(al, ar, at, dark, V().subVectors(A, B));
    }
  }
  for (const { p, r, normals } of edges.values()) {
    const level = Math.abs(p.y - r.y) < u * .05;
    if (normals.length === 1) { // a verge: the board along a gable's edge
      if (!level) K.beam(V(p.x, p.y - eave * .2, p.z), V(r.x, r.y - eave * .2, r.z), eave * .7, eave * 1.5, dark);
      continue;
    }
    const [n0, n1] = normals, h0 = V(n0.x, 0, n0.z).normalize(), h1 = V(n1.x, 0, n1.z).normalize(); if (h0.dot(h1) > .6) continue; // one slope folded, not a ridge
    const lift = V().addVectors(n0, n1).normalize().multiplyScalar(pitch * .3), a = V().addVectors(p, lift), b = V().addVectors(r, lift), w = pitch * (thatched ? 1.5 : .95);
    K.beam(a, b, w, w * .8, dark);
    // the end tiles: at both ends of a level ridge, at the lower end of a hip
    for (const end of level ? [a, b] : [a.y < b.y ? a : b]) K.geo(BOX, TRS(end.x, end.y + w * .25, end.z, w * 1.35, w * 1.5, w * 1.35, Math.atan2(b.x - a.x, b.z - a.z)), shade(col, .68));
  }
}
const trianglesOf = (mesh, toRoot) => {
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry, p = g.attributes.position, out = [];
  for (let i = 0; i < p.count; i += 3) out.push([0, 1, 2].map(k => V().fromBufferAttribute(p, i + k).applyMatrix4(toRoot)));
  return out;
};
const roofProfile = pts => pts && pts.every(p => p[1] >= -1e-9) && pts.filter(p => Math.abs(p[1]) < 1e-9).length >= 2 && pts.some(p => p[1] > .02);
const isRoof = mesh => (mesh.geometry.type === 'ConeGeometry' && mesh.geometry.parameters.radialSegments === 4) || (mesh.geometry.type === 'ExtrudeGeometry' && roofProfile(mesh.geometry.userData.profile));

// ---------- walls, stone, paving: by the box a builder made ----------
function timberWall(K, w, h, d, col, plaster) {
  const u = K.u, t = Math.min((plaster ? .8 : 1.1) * u, w * .14, d * .14), e = t * .32, y0 = -h / 2, post = plaster ? POST : shade(col, .62), X = w / 2 - t / 2 + e, Z = d / 2 - t / 2 + e;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box(t, h, t, sx * X, y0, sz * Z, post);
  for (const [y, s] of [[y0 + h - t, 1], [y0, .8]]) {
    for (const sz of [-1, 1]) K.box(w + 2 * e, t * s, t, 0, y, sz * Z, post);
    for (const sx of [-1, 1]) K.box(t, t * s, d + 2 * e, sx * X, y, 0, post);
  }
  const band = plaster ? h * .28 : 0;
  if (plaster) { K.box(w + e, band, d + e, 0, y0, 0, BOARD); K.box(w + 1.5 * e, t * .5, d + 1.5 * e, 0, y0 + band, 0, post); }
  // the bays of each face: a post between them, and in each a window (plaster) or battens (boards)
  for (const [L, turn, out] of [[w, 0, d / 2], [d, Math.PI / 2, w / 2]]) for (const side of [-1, 1]) {
    const F = K.at(0, 0, 0, turn + (side < 0 ? Math.PI : 0)), bays = Math.max(1, Math.round(L / (7 * u))), bw = L / bays;
    for (let i = 0; i < bays; i++) {
      const cx = -L / 2 + bw * (i + .5);
      if (i) F.box(t * .8, h, t * .5, cx - bw / 2, y0, out + e - t * .25, post);
      if (plaster) {
        const wh = (h - band - t) * .46, ww = Math.min(bw * .5, 3.2 * u);
        if (wh > 1.2 * u && bw > 3.4 * u) { F.box(ww, wh, e * .5, cx, y0 + band + (h - band - t) * .3, out + e * .1, PANE); F.box(ww + t * .5, t * .35, e * .9, cx, y0 + band + (h - band - t) * .3 - t * .35, out + e * .1, SILL); for (const dx of [-.25, .25]) F.box(t * .16, wh, e * .7, cx + dx * ww, y0 + band + (h - band - t) * .3, out + e * .1, SILL); }
      } else for (const dx of [-.25, .25]) F.box(t * .28, h - t * 1.8, e * .5, cx + dx * bw, y0 + t * .8, out + e * .05, shade(col, .84));
    }
  }
}
function stoneWall(K, w, h, d, col, size = 1, bare = false) {
  const u = K.u * size, rows = Math.max(1, Math.min(6, Math.round(h / (2.3 * u)))), rh = h / rows, gap = .1 * u;
  for (const [L, turn, out] of [[w, 0, d / 2], [d, Math.PI / 2, w / 2]]) for (const side of [-1, 1]) {
    const F = K.at(0, 0, 0, turn + (side < 0 ? Math.PI : 0));
    for (let r = 0; r < rows; r++) {
      const batter = (rows - 1 - r) * .22 * u; // the lower courses stand further out: the wall leans back
      for (let x = -L / 2 - batter - (r % 2 ? 1.4 * u : 0); x < L / 2 + batter;) {
        const bw = (2.4 + K.rnd() * 2.6) * u, x0 = Math.max(x, -L / 2 - batter), x1 = Math.min(x + bw, L / 2 + batter), proud = (.14 + K.rnd() * .26) * u + batter; x += bw;
        if (x1 - x0 < .5 * u) continue;
        const f = .8 + K.rnd() * .3, tone = colour(col).clone().multiplyScalar(f); tone.b *= .96 + K.rnd() * .08;
        F.box(x1 - x0 - gap, rh - gap, proud, (x0 + x1) / 2, -h / 2 + r * rh + gap / 2, out + proud / 2, tone);
      }
    }
  }
  if (!bare) K.box(w + .5 * u, .3 * u, d + .5 * u, 0, h / 2 - .1 * u, 0, shade(col, 1.08)); // the coping
}
function paving(K, w, h, d, col) {
  const u = K.u, long = w >= d, A = long ? w : d, B = long ? d : w, sb = Math.max(3.2 * u, Math.sqrt(A * B / 300)), sa = sb * 1.55, gap = .22 * u, F = long ? K : K.at(0, 0, 0, Math.PI / 2);
  const nb = Math.max(1, Math.round(B / sb)), wb = B / nb;
  for (let j = 0; j < nb; j++) for (let x = -A / 2 - (j % 2 ? sa / 2 : 0); x < A / 2;) {
    const len = sa * (.8 + K.rnd() * .4), x0 = Math.max(x, -A / 2), x1 = Math.min(x + len, A / 2); x += len;
    if (x1 - x0 < u) continue;
    const tone = colour(col).clone().multiplyScalar(.88 + K.rnd() * .2); tone.b *= .95 + K.rnd() * .08;
    F.box(x1 - x0 - gap, .22 * u + K.rnd() * .1 * u, wb - gap, (x0 + x1) / 2, h / 2, -B / 2 + wb * (j + .5), tone);
  }
}

// ---------- what a builder marks ----------
// a tree in flower or in leaf: a leaning trunk, two boughs, and a crown of overlapping flat clumps in three layers,
// darker below and lighter on top, inside the outline of the ball it stands for (r = .2 s at .34 s)
// (W: the kit its wood is built with: a crown under the season's own material still stands on a trunk of bark)
function tree(K, s, hex, tinted, W = K) {
  s *= .86; // (a little under the ball's size: the crown's clumps reach as far as the ball did)
  const c = colour(hex), bark = tinted && W === K ? shade(c, .42) : new THREE.Color(0x7a5a44), r = K.rnd, lean = (r() - .5) * .06 * s, turn = r() * 6.28, fork = V(lean, .19 * s, lean * .6);
  W.cyl(.02 * s, .034 * s, .2 * s, lean / 2, 0, lean * .3, bark, 7, lean * .6 / (.2 * s), -lean / (.2 * s)); W.cyl(.034 * s, .05 * s, .025 * s, 0, 0, 0, shade(bark, .85), 7);
  for (let i = 0; i < 4; i++) { const a = turn + i * 1.6; W.beam(fork, V(Math.cos(a) * .12 * s, (.27 + (i % 2) * .05) * s, Math.sin(a) * .12 * s), .016 * s, .016 * s, shade(bark, .9)); }
  const layers = [[7, .15, .255, .078, .76], [5, .1, .33, .082, .9], [3, .05, .4, .078, 1.02], [1, 0, .455, .07, 1.12]];
  for (const [n, ring, y, size, light] of layers) for (let i = 0; i < n; i++) {
    const a = turn + i / n * 6.283 + y * 9 + (r() - .5) * .5, tone = c.clone().multiplyScalar(light * (.94 + r() * .12)); tone.g *= .97 + r() * .06;
    K.blob(size * s * (.8 + r() * .5), Math.cos(a) * ring * s * (.85 + r() * .3), y * s + (r() - .5) * .035 * s, Math.sin(a) * ring * s * (.85 + r() * .3), tone, .62 + r() * .14, r() * 3, 1.08);
  }
  // what has fallen lies under it
  for (let i = 0; i < 12; i++) { const a = r() * 6.28, d = (.05 + r() * .2) * s; if (!tinted) K.box(.011 * s, .002 * s, .008 * s, Math.cos(a) * d, .0005, Math.sin(a) * d, c.clone().multiplyScalar(1.05), r() * 3); }
}
function conifer(K, radius, h, hex, tinted) {
  const c = colour(hex), r = K.rnd; K.cyl(radius * .13, radius * .2, h * .3, 0, 0, 0, tinted ? shade(c, .42) : 0x5b4030, 6);
  for (let i = 0; i < 5; i++) { const f = i / 4, rr = radius * (1.02 - f * .62), y = h * (.16 + f * .58), hh = h * (.3 - f * .04) * (i === 4 ? 1.25 : 1);
    K.geo(cylinder(.04, 1, 7), TRS((r() - .5) * radius * .08, y + hh / 2, (r() - .5) * radius * .08, rr, hh, rr, r() * 3), c.clone().multiplyScalar(.78 + f * .34 + r() * .06)); }
}
function shrub(K, radius, hex) {
  const c = colour(hex), r = K.rnd;
  for (let i = 0; i < 4; i++) { const a = i * 1.7 + r(); K.blob(radius * (.55 + r() * .2), Math.cos(a) * radius * (i ? .42 : 0), (i ? -.12 : .3) * radius + r() * .1 * radius, Math.sin(a) * radius * (i ? .42 : 0), c.clone().multiplyScalar(i ? .8 + r() * .14 : 1.08), .78, r() * 3); }
}
// a mound: a rounded top, a foot that flares into the ground and thins out there, a ring of stones round it
function mound(K, rt, rb, h, lowest) {
  const N = 22, rings = [[0, h * .995, 1], [rt * .6, h * .995, 1], [rt, h * .95, 1], [(rt + rb) / 2, h * .52, 1], [rb * .97, h * .1, 1], [rb * 1.07, -.004, lowest ? .75 : 1], [rb * 1.2, -.02, lowest ? 0 : 1]];
  const wob = Array.from({ length: N }, () => .95 + K.rnd() * .1), pt = (i, j) => { const a = j / N * 6.283, [r, y] = rings[i], k = wob[j % N]; return V(Math.cos(a) * r * k, y, Math.sin(a) * r * k).applyMatrix4(K.m); };
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < N; j++) {
    const a = pt(i, j), b = pt(i, j + 1), c = pt(i + 1, j + 1), d = pt(i + 1, j), a0 = rings[i][2], a1 = rings[i + 1][2], f = .9 + K.rnd() * .14 - i * .012, tone = new THREE.Color(f, f * (1 + (K.rnd() - .5) * .04), f * .96), hint = V().subVectors(a, V(0, -rb, 0).applyMatrix4(K.m));
    if (i) K.soft.tri(a, b, c, tone, hint, [a0, a0, a1]); K.soft.tri(a, c, d, tone, hint, [a0, a1, a1]);
  }
  const u = K.u, grey = colour(0x9a9488);
  for (let j = 0, n = Math.round(6.283 * rb / (3.1 * u)); j < n; j++) {
    const a = j / n * 6.283 + K.rnd() * .05, R = rb * (lowest ? 1.01 : .98);
    K.rock((1.3 + K.rnd() * .7) * u, Math.cos(a) * R, (.5 + K.rnd() * .5) * u, Math.sin(a) * R, shade(grey, .82 + K.rnd() * .3), .75, a);
  }
}

export function createSightNear({ lawnColour }) {
  const relief = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .86 });
  // the lawn and the mounds: the land's own colour (it follows the season), thinned out toward the rim, no blending
  const soft = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, alphaHash: true });
  soft.color = lawnColour; relief.userData.sightForm = soft.userData.sightForm = 'near'; soft.userData.sightSoft = true;
  const fars = new WeakMap();
  // the same look under a material of its own, so what is only for afar is merged apart and can be faded apart
  function far(material) {
    let copy = fars.get(material);
    if (!copy) { copy = material.clone(); copy.color = material.color; copy.onBeforeCompile = material.onBeforeCompile; copy.customProgramCacheKey = material.customProgramCacheKey; copy.userData = { ...material.userData, sightForm: 'far' }; fars.set(material, copy); }
    return copy;
  }
  const tints = new WeakMap();
  function tinted(material) {
    let copy = tints.get(material);
    if (!copy) { copy = material.clone(); copy.color = material.color; copy.onBeforeCompile = material.onBeforeCompile; copy.customProgramCacheKey = material.customProgramCacheKey; copy.vertexColors = true; copy.userData = { ...material.userData, sightForm: 'near' }; tints.set(material, copy); }
    return copy;
  }
  const mark = (parent, x, y, z, build) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.userData.sightNear = build; parent.add(o); return o; };
  const marks = {
    far,
    // anything of the close-up form, built with a Kit standing at (x, y, z) of `parent`
    add: (parent, build, x = 0, y = 0, z = 0) => mark(parent, x, y, z, build),
    // A place's trees are the map's own card trees (near-trees.js, card-trees.js), standing where the mark is, as tall as
    // the ball they stand for: a cherry (pink in spring), a maple (red in autumn) or a zelkova by the colour the place's
    // builder gave it, a cedar for a conifer. They take the season, the light and the snow as every other tree does.
    tree: (parent, x, z, s, hex, material, proxies) => { const o = mark(parent, x, 0, z, null); o.proxies=proxies; o.userData.cardTree = { h: s * .46,
      file: hex === 0xf4b6c8 || (material && !material.vertexColors) ? 'tree_default' : hex === 0xd9602b ? 'tree_plateau' : 'tree_oak' }; return o; }, // (the map's sakura material is the one without vertex colours)
    conifer: (parent, radius, h, hex, x, y, z, material, proxies) => { const o = mark(parent, x, y, z, null); o.proxies=proxies; o.userData.cardTree = { h: h * 1.05, file: 'tree_pineRoundA' }; return o; },
    shrub: (parent, radius, hex, x, y, z) => mark(parent, x, y, z, K => shrub(K, radius, hex)),
    mound: (parent, rt, rb, h, x, y, z) => mark(parent, x, y, z, K => mound(K, rt, rb, h, y < .01)),
    // a lawn: its place and half-widths, laid on the ground later (apron)
    lawn: (parent, rx, rz, x, z) => { const o = mark(parent, x, 0, z, null); o.userData.sightLawn = { rx, rz }; return o; }
  };

  // root: a model as its builder left it (not yet merged); scale: map units per model unit when seen close
  function dress(root, { scale, seed = 1 }) {
    root.updateMatrixWorld(true);
    const inverse = root.matrixWorld.clone().invert(), toRoot = o => inverse.clone().multiply(o.matrixWorld), random = rng(seed);
    const soup = new Soup(false), softSoup = new Soup(true), u = SIGHT_NEAR.unit / scale, others = new Map();
    const soups = material => { if (!others.has(material)) others.set(material, new Soup(false)); return others.get(material); }, kit = m => new Kit(soup, softSoup, m, random, u, soups);
    const lawns = [], marksFound = [], meshes = [], skipped = o => { for (let p = o; p && p !== root; p = p.parent) if (p.userData.anim || p.userData.part) return true; return false; };
    root.traverse(o => {
      if (o === root || skipped(o)) return;
      if (o.userData.sightLawn || o.userData.sightNear || o.userData.cardTree) marksFound.push(o);
      else if (o.isMesh && o.material.isMeshStandardMaterial && !o.material.transparent && !o.material.userData.sightForm && !o.material.userData.to) meshes.push(o);
    });
    const roofs = meshes.filter(isRoof), box3 = new THREE.Box3(), roofBoxes = roofs.map(o => box3.setFromObject(o).clone().applyMatrix4(inverse));
    for (const o of roofs) roof(kit(new THREE.Matrix4()), trianglesOf(o, toRoot(o)), o.material.color, THATCH.has(keyHex(o.material)));
    for (const o of meshes) {
      if (o.geometry.type !== 'BoxGeometry') continue;
      const { width: w, height: h, depth: d } = o.geometry.parameters, hex = keyHex(o.material), m = toRoot(o), K = kit(m), b = box3.setFromObject(o).clone().applyMatrix4(inverse);
      const wall = (PLASTER.has(hex) || TIMBER.has(hex)) && h >= .09 && Math.min(w, d) >= .1, stone = STONE.has(hex) && h >= .035 && Math.min(w, d) >= .12, slab = (PAVING.has(hex) ? h <= .06 : STONE.has(hex) && h < .035) && Math.min(w, d) >= .14;
      if (wall) {
        // under a pitched roof it is a timber building; anything else keeps its plain wall
        const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
        if (roofBoxes.some(r => r.min.y > b.max.y - .03 && r.min.y < b.max.y + .3 && cx > r.min.x && cx < r.max.x && cz > r.min.z && cz < r.max.z)) timberWall(K, w, h, d, o.material.color, PLASTER.has(hex));
      } else if (stone) stoneWall(K, w, h, d, o.material.color);
      else if (slab) paving(K, w, h, d, o.material.color);
      // where the ground falls away under it, it stands on a footing instead of on air
      if ((wall || stone || slab) && b.min.y < .03) {
        const deep = .3, tone = shade(STONE.has(hex) || slab ? o.material.color : 0x9a9488, .8);
        K.box(w, deep, d, 0, -h / 2 - deep, 0, shade(tone, .9));
        if (Math.min(w, d) >= .3) stoneWall(K.at(0, -h / 2 - deep / 2, 0), w, deep, d, tone, 2.2, true);
      }
    }
    const cards = [];
    for (const o of marksFound) {
      if (o.userData.sightLawn) lawns.push({ matrix: toRoot(o), ...o.userData.sightLawn });
      else if (o.userData.cardTree) { const m = toRoot(o), p = V().setFromMatrixPosition(m), k = V().setFromMatrixColumn(m, 1).length();
        // Only a successfully registered tree replaces its local stand-in.
        // Undressed or special animated sights retain their original ownership.
        const mapped=ART.model && !!o.proxies?.length;
        if(mapped)for(const proxy of o.proxies)proxy.removeFromParent();
        cards.push({ p, h: o.userData.cardTree.h * k, file: o.userData.cardTree.file, tone: random(), mapped }); }
      else o.userData.sightNear(kit(toRoot(o)));
      o.parent.remove(o);
    }
    if (cards.length) sightCardTrees(root, cards);
    const made = [];
    for (const [s, material] of [[soup, relief], [softSoup, soft], ...[...others].map(([material, s]) => [s, material])]) { const geometry = s.geometry(); if (geometry) { const mesh = new THREE.Mesh(geometry, material); root.add(mesh); made.push(mesh); } }
    return { lawns, triangles: made.reduce((n, m) => n + m.geometry.attributes.position.count / 3, 0), meshes: made };
  }

  // The lawn of a model, on the ground it stands on: `place` takes the model's own frame to the map as the model is
  // drawn close up, height(x, z) is the ground's height there. In the model's frame, so it moves with the model.
  function apron(lawns, place, height, seed = 1) {
    const s = new Soup(true), random = rng(seed), back = place.clone().invert(), RINGS = [0, .3, .55, .78, .92, 1.04, 1.14], N = 44, lift = .003;
    const drape = local => { const world = local.clone().applyMatrix4(place); world.y = height(world.x, world.z) + lift; return world.applyMatrix4(back); };
    for (const { matrix, rx, rz } of lawns) {
      const phase = random() * 6.28, wob = a => 1 + .05 * Math.sin(3 * a + phase) + .035 * Math.sin(7 * a + phase * 2.3), alpha = f => 1 - smooth(f, .8, 1.14);
      const pt = (i, j) => { const a = j / N * 6.283, f = RINGS[i] * (i ? wob(a) : 1); return drape(V(Math.cos(a) * rx * f, 0, Math.sin(a) * rz * f).applyMatrix4(matrix)); };
      const tone = () => { const f = .93 + random() * .1, warm = random() * .05; return new THREE.Color(f * (1 + warm), f, f * (1 - warm * 1.6)); };
      for (let i = 0; i < RINGS.length - 1; i++) for (let j = 0; j < N; j++) {
        const a = pt(i, j), b = pt(i, j + 1), c = pt(i + 1, j + 1), d = pt(i + 1, j), a0 = alpha(RINGS[i]), a1 = alpha(RINGS[i + 1]);
        if (i) s.tri(a, b, c, tone(), UP, [a0, a0, a1]); s.tri(a, c, d, tone(), UP, [a0, a1, a1]);
      }
      // tufts of grass stand in the thinning rim, so the patch has no line round it
      const blade = SIGHT_NEAR.unit * 1.25 / Math.hypot(place.elements[0], place.elements[1], place.elements[2]);
      for (let k = 0; k < 150; k++) {
        const a = random() * 6.283, f = .7 + random() * .44, base = drape(V(Math.cos(a) * rx * f, 0, Math.sin(a) * rz * f).applyMatrix4(matrix)), g = .86 + random() * .2, tint = new THREE.Color(g * .96, g * 1.03, g * .88);
        for (let b = 0; b < 4; b++) { const t = random() * 6.28, w = blade * (.25 + random() * .2), h = blade * (.8 + random() * .9), lean = blade * (random() - .5) * .8;
          const at = s.p.length / 3, p0 = V(base.x - Math.cos(t) * w, base.y, base.z - Math.sin(t) * w), p1 = V(base.x + Math.cos(t) * w, base.y, base.z + Math.sin(t) * w), tip = V(base.x + lean, base.y + h, base.z + lean * .6);
          for (let i = 0; i < 6; i++) s.flat.push(at + i);
          s.tri(p0, p1, tip, tint, null, [1, 1, 1]); s.tri(p1, p0, tip, tint, null, [1, 1, 1]); } // (seen from both sides)
      }
    }
    const geometry = s.geometry(); if (!geometry) return null;
    const mesh = new THREE.Mesh(geometry, soft); mesh.receiveShadow = true; mesh.userData.sightApron = true; return mesh;
  }
  return { ...marks, dress, apron, relief, soft };
}
