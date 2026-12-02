// Piece-built houses, part 1: the pieces. A close-up house is not one carved mesh but hundreds of small things, each
// its own instance: every roof tile, clapboard, post, stone and lattice bar, each a little different in size, tilt and
// tone (the way Tiny Glade builds; the study is app/pilots/piecewise/). This file holds only the pieces and a recorder
// that writes down where a house's pieces go; piece-build.js lays them by rule, piece-houses.js draws them.
// No scene, DOM or uniforms here: everything is plain three.js, so the rules can be checked outside the browser.
//
// Units: a house is laid out in "u" (1 u = .01 map units, about a metre of the drawn house: near-models.js uses the
// same), and each piece is recorded in the house's own frame. Kinds are the shapes (one instanced draw each):
//   box     bevelled box (44 triangles): boards, timbers, plaster panels, paper, tile courses of the ridge
//   boxLo   plain box (12): the middle distance's stand-in for a box
//   tile    pantile 桟瓦 (32) · tileEave the eave tile with its round end (60) · tileMid the middle distance's tile (8),
//           whose roll is drawn by the fragment shader
//   cap     half-round ridge cap 冠瓦 · prism the gable's wall · stone field stones · proxy what casts the shadow
// Tiers: every piece belongs to the near tier (1), the middle tier (2) or both (0). put(…, { tier: 'both' }) of a kind
// with a middle stand-in records the piece twice: as itself for near, as the stand-in for the middle distance.
import * as THREE from 'three';

export function rng(seed) {
  let s = seed >>> 0;
  const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (a, b) => a + (b - a) * r();
  r.jit = a => (r() * 2 - 1) * a;
  r.pick = a => a[Math.floor(r() * a.length)];
  return r;
}
const _c = new THREE.Color(), _hsl = {};
// one base colour, a slightly different tone for every piece
export function vary(hex, r, dv = 0.06, ds = 0.04, dh = 0.012) {
  _c.set(hex).getHSL(_hsl);
  return new THREE.Color().setHSL(_hsl.h + r.jit(dh), THREE.MathUtils.clamp(_hsl.s * (1 + r.jit(ds * 4)), 0, 1), THREE.MathUtils.clamp(_hsl.l * (1 + r.jit(dv * 2.2)), 0, 1));
}
export const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

// ---------- shapes ----------
function finish(pos, nor, uv) {
  const g = new THREE.BufferGeometry(), n = pos.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv || new Array(n * 2).fill(0), 2));
  return g;
}
function withBev(g, bev) { g.setAttribute('bev', new THREE.Float32BufferAttribute(bev || new Array(g.attributes.position.count * 3).fill(0), 3)); return g; }
// Unit box whose chamfer width is set in the vertex shader in world units (attribute bev marks which axes of a vertex
// are pulled in), so one mesh serves a 3 m beam and a 3 cm lattice bar with the same 4 mm bevel. 44 triangles.
export function bevelBoxGeometry(frontOnly = false) {
  const pos = [], nor = [], bev = [];
  const corner = (s, face) => ({ p: [s[0] * .5, s[1] * .5, s[2] * .5], b: [face === 0 ? 0 : 1, face === 1 ? 0 : 1, face === 2 ? 0 : 1] });
  const real = v => v.p.map((c, i) => c - Math.sign(c) * v.b[i] * 0.1);
  const poly = (vs, n) => {
    // Wall tile fronts retain the exact shaded bevel, including its coverage and corner facets.
    // Only the faces behind the front bevel are omitted. Edge tiles still use the complete box.
    if (frontOnly && n[2] <= 0) return;
    const a = real(vs[0]), b = real(vs[1]), c = real(vs[2]);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) vs = vs.slice().reverse();
    const l = Math.hypot(...n);
    for (let i = 1; i < vs.length - 1; i++) for (const v of [vs[0], vs[i], vs[i + 1]]) { pos.push(...v.p); bev.push(...v.b); nor.push(n[0] / l, n[1] / l, n[2] / l); }
  };
  const S = [-1, 1];
  for (let ax = 0; ax < 3; ax++) {
    const a1 = (ax + 1) % 3, a2 = (ax + 2) % 3;
    for (const s of S) {
      const vs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const c = [0, 0, 0]; c[ax] = s; c[a1] = u; c[a2] = v; return corner(c, ax); });
      const n = [0, 0, 0]; n[ax] = s; poly(vs, n);
    }
  }
  for (let ax = 0; ax < 3; ax++) {
    const a1 = (ax + 1) % 3, a2 = (ax + 2) % 3;
    for (const s1 of S) for (const s2 of S) {
      const mk = (t, face) => { const c = [0, 0, 0]; c[ax] = t; c[a1] = s1; c[a2] = s2; return corner(c, face); };
      const n = [0, 0, 0]; n[a1] = s1; n[a2] = s2;
      poly([mk(-1, a1), mk(1, a1), mk(1, a2), mk(-1, a2)], n);
    }
  }
  for (const sx of S) for (const sy of S) for (const sz of S) poly([corner([sx, sy, sz], 0), corner([sx, sy, sz], 1), corner([sx, sy, sz], 2)], [sx, sy, sz]);
  return withBev(finish(pos, nor), bev);
}
export function plainBoxGeometry() { const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return withBev(g); }

function sheet(out, fn, nu, nv, uvOut) {
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = fn(i / nu, j / nv), b = fn(i / nu, (j + 1) / nv), c = fn((i + 1) / nu, j / nv), d = fn((i + 1) / nu, (j + 1) / nv);
    out.push(...a, ...b, ...c, ...c, ...b, ...d);
    if (uvOut) uvOut.push(i / nu, j / nv, i / nu, (j + 1) / nv, (i + 1) / nu, j / nv, (i + 1) / nu, j / nv, i / nu, (j + 1) / nv, (i + 1) / nu, (j + 1) / nv);
  }
}
function smooth(g) { // weld by position, then smooth normals
  const p = g.attributes.position, n = g.attributes.normal, key = new Map(), acc = [];
  const k = i => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 2e4)).join(',');
  for (let i = 0; i < p.count; i++) { const id = k(i); if (!key.has(id)) { key.set(id, acc.length); acc.push([0, 0, 0]); } const a = acc[key.get(id)]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); }
  for (let i = 0; i < p.count; i++) { const a = acc[key.get(k(i))], l = Math.hypot(...a) || 1; n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
  return g;
}
function join(geos) {
  const pos = [], nor = [], uv = [];
  for (const g of geos) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array); }
  return withBev(finish(pos, nor, uv));
}

// 桟瓦 pantile. x across, +z toward the eave, y out of the roof. The left roll rides higher than the right edge, so
// neighbours overlap without sharing a surface. (the study's tile with fewer facets: on the map it is a few pixels)
export const TILE = { w: 0.315, l: 0.35, ew: 0.272, el: 0.262 };
export function tileProfile(u) { const t = Math.min(1, Math.max(0, (u - 0.78) / 0.22)); return 0.024 * Math.cos(2 * Math.PI * Math.pow(u, 0.8)) + 0.010 * (1 - u) - 0.012 * t * t * (3 - 2 * t); }
export function tileGeometry({ frontDrop = 0.024, boss = false, nu = 7 } = {}) {
  const { w, l } = TILE, top = [], skirt = [];
  const P = (u, v) => [(u - .5) * w, tileProfile(u), (v - .5) * l];
  sheet(top, P, nu, 1);
  sheet(skirt, (u, v) => { const p = P(u, 1); return [p[0], p[1] - v * frontDrop, p[2]]; }, nu, 1);
  sheet(skirt, (u, v) => { const p = P(1, 1 - u); return [p[0], p[1] - v * 0.02, p[2]]; }, 1, 1);
  sheet(skirt, (u, v) => { const p = P(0, u); return [p[0], p[1] - v * 0.02, p[2]]; }, 1, 1);
  const parts = [smooth(finish(top)), finish(skirt)];
  if (boss) { // 万十: the round face of an eave tile under the roll
    const b = [], b2 = [], cx = -w * .5 + 0.04, cy = tileProfile(0.05) - 0.022, z = l * .5, R = 0.04;
    sheet(b, (u, v) => { const a = -u * Math.PI * 2; return [cx + Math.cos(a) * R * (1 - v), cy + Math.sin(a) * R * (1 - v), z + 0.012 + v * 0.006]; }, 8, 1);
    sheet(b2, (u, v) => { const a = -u * Math.PI * 2; return [cx + Math.cos(a) * R, cy + Math.sin(a) * R, z - 0.03 + v * 0.042]; }, 8, 1);
    parts.push(finish(b), smooth(finish(b2)));
  }
  return join(parts);
}
// At a subpixel relief depth the inner tile keeps its original glazed lip, but its broad top is one quad.
// uv.x maps across the five original facets; the fragment shader restores their original smooth normals.
export function roofTileFace() {
  const original = tileGeometry({ nu: 5 }), top = [], uv = [];
  const average = Array.from({length:6}, (_,i)=>tileProfile(i/5)).reduce((a,b)=>a+b,0)/6;
  sheet(top, (u,v)=>[(u-.5)*TILE.w, average, (v-.5)*TILE.l], 1, 1, uv);
  const g = finish(top, null, uv), p = original.attributes.position, n = original.attributes.normal;
  const side = finish(Array.from(p.array.slice(90,180)), Array.from(n.array.slice(90,180)));
  const merged=join([g,side]); g.dispose(); side.dispose(); original.dispose();
  // A zero v below marks the top; one on the unchanged lip disables the normal reconstruction there.
  const metric=merged.attributes.uv;
  for(let i=0;i<metric.count;i++) metric.setY(i,i<6?0:1);
  return merged;
}
export function roofTileNormalSamples() {
  const g=tileGeometry({nu:5}), n=g.attributes.normal;
  const points=[...Array.from({length:5},(_,i)=>i*6),29];
  const values=points.map(i=>[n.getX(i),n.getY(i)]);
  g.dispose(); return values;
}
// The middle distance's tile: a gently bent plate (6 triangles) and its front edge (2). uv.x runs across it: the
// shader draws the roll from it (piece-material.js MIDTILE), so from a little way off it reads as the full tile.
export function tileMidGeometry() {
  const { w, l } = TILE, top = [], lip = [], uvTop = [], uvLip = [];
  const y = u => 0.006 * Math.cos(2 * Math.PI * u);
  sheet(top, (u, v) => [(u - .5) * w, y(u), (v - .5) * l], 3, 1, uvTop);
  sheet(lip, (u, v) => [(u - .5) * w, y(u) - v * 0.03, l * .5], 1, 1, uvLip);
  const g = join([finish(top, null, uvTop), finish(lip, null, uvLip)]);
  return g;
}
// half-round ridge cap (冠瓦), axis along x, sitting on y = 0
export function capGeometry(n = 6) {
  const t = [], ends = [];
  sheet(t, (u, v) => { const a = (1 - v) * Math.PI; return [(u - .5), Math.sin(a) * .5, Math.cos(a) * .5]; }, 1, n);
  for (const s of [-1, 1]) sheet(ends, (u, v) => { const a = (s > 0 ? u : 1 - u) * Math.PI; return [s * .5, Math.sin(a) * .5 * (1 - v), Math.cos(a) * .5 * (1 - v)]; }, n, 1);
  return join([smooth(finish(t)), finish(ends)]);
}
// field stones: a box pushed part-way to a sphere, with a lumpy offset; radius about .5
export function stoneGeometry(seed, round = 0.5, lump = 0.085) {
  const r = rng(seed), g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2).toNonIndexed(), p = g.attributes.position, off = new Map();
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i), k = v.toArray().map(c => Math.round(c * 100)).join(',');
    if (!off.has(k)) off.set(k, new THREE.Vector3(r.jit(lump), r.jit(lump), r.jit(lump)));
    v.lerp(v.clone().normalize().multiplyScalar(0.56), round).add(off.get(k)); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute('uv'); g.computeVertexNormals();
  return withBev(smooth(finish([...p.array], [...g.attributes.normal.array])));
}
// triangular prism for gables: base x in [-.5,.5] at y=0, apex at y=1, z in [-.5,.5]
export function prismGeometry() {
  const A = [-.5, 0], B = [.5, 0], C = [0, 1], t = [];
  const tri = (a, b, c) => t.push(...a, ...b, ...c);
  tri([...A, .5], [...B, .5], [...C, .5]); tri([...B, -.5], [...A, -.5], [...C, -.5]);
  const side = (p, q) => { tri([...p, .5], [...p, -.5], [...q, -.5]); tri([...p, .5], [...q, -.5], [...q, .5]); };
  side(B, C); side(C, A); side(A, B);
  return withBev(finish(t));
}

// The kinds a house is drawn with (one instanced draw each per patch of the map), and what stands in for each in the
// middle distance. cast: only the shadow stand-ins cast (a board's own shadow is finer than the map's shadow texel).
export const PIECE_KINDS = Object.freeze({
  box: { make: () => bevelBoxGeometry(), bevel: true, mid: 'boxLo' },
  boxLo: { make: plainBoxGeometry, stripes: true }, // (aPw.x > 0: a run of clapboards in one, rows aPw.x metres)
  facadeTile: { make: () => bevelBoxGeometry(), bevel: true }, // same geometry/material as box until its side relief is subpixel
  facadeFace: { make: () => bevelBoxGeometry(true), bevel: true },
  tile: { make: () => tileGeometry({ nu: 5 }) },
  roofTile: { make: () => tileGeometry({ nu: 5 }) },
  wallBoard: { make: () => bevelBoxGeometry(), bevel: true },
  roofFace: { make: roofTileFace, roofFace: true },
  tileEave: { make: () => tileGeometry({ frontDrop: 0.05, boss: true, nu: 5 }) },
  tileMid: { make: tileMidGeometry, midTile: true }, // (a strip of aPw.x tiles: a whole course in one)
  cap: { make: () => capGeometry() },
  prism: { make: prismGeometry },
  stone: { make: () => stoneGeometry(11) },
  proxy: { make: plainBoxGeometry, proxy: true },
});
export const KIND_NAMES = Object.freeze(Object.keys(PIECE_KINDS));

// What a piece is made of: its shape, bevel (metres of the drawn house), roughness, wood grain, mottling and the
// scale of that mottling (per metre), whether it glows at night (1 paper, 2 glass) or is snow. (the study's materials)
const wood = o => ({ kind: 'box', bevel: .006, rough: .82, grain: .22, mottle: .08, scale: 3, ...o });
export const STUFF = Object.freeze({
  board: wood(), timber: wood({ bevel: .012, grain: .16 }), lath: wood({ bevel: .003, grain: .08 }),
  plaster: { kind: 'box', bevel: .01, rough: .95, mottle: .07, scale: 2.2 }, earth: { kind: 'box', bevel: .01, rough: 1, mottle: .14, scale: 3.5 },
  paper: { kind: 'box', bevel: .002, rough: 1, mottle: .05, scale: 5, glow: 1 }, glass: { kind: 'box', bevel: .004, rough: .25, mottle: .02, scale: 3, glow: 2 },
  dark: { kind: 'box', rough: 1, mottle: 0, scale: 1 },
  // the yard's things (piece-yard.js): painted steel, bare steel and rubber, a car's windows (dark glass that does not
  // light up at night), clipped leaves, concrete block
  paint: { kind: 'box', bevel: .05, rough: .38, mottle: .03, scale: 2 }, steel: { kind: 'box', bevel: .01, rough: .45, mottle: .05, scale: 4 },
  rubber: { kind: 'cap', rough: .9, mottle: .05, scale: 6 }, pane: { kind: 'box', bevel: .02, rough: .12, mottle: 0, scale: 1 },
  leaf: { kind: 'stone', rough: .9, mottle: .32, scale: 6 }, block: { kind: 'box', bevel: .012, rough: .95, mottle: .16, scale: 5 },
  log: { kind: 'cap', rough: .9, mottle: .2, scale: 6 },
  tile: { kind: 'tile', rough: .64, mottle: .16, scale: 9 }, tileEave: { kind: 'tileEave', rough: .64, mottle: .16, scale: 9 },
  tileBox: { kind: 'box', bevel: .008, rough: .62, mottle: .16, scale: 9 }, cap: { kind: 'cap', rough: .62, mottle: .16, scale: 9 },
  tileStrip: { kind: 'tileMid', rough: .66, mottle: .1, scale: 9 },
  // painted steel roofing (トタン / 瓦棒葺き): long sheets down the slope, a seam between each; flashing and ridge caps
  seam: { kind: 'box', bevel: .004, rough: .5, mottle: .07, scale: 1.6 }, flashing: { kind: 'box', bevel: .006, rough: .5, mottle: .05, scale: 2 },
  prism: { kind: 'prism', rough: .95, mottle: .07, scale: 2.2 },
  stone: { kind: 'stone', rough: .92, mottle: .2, scale: 7 },
  water: { kind: 'stone', rough: .1, mottle: 0, scale: 1 }, // a puddle: a flattened stone, wet (piece-ground.js)
  cut: { kind: 'box', bevel: .02, rough: .92, mottle: .2, scale: 7 },
  snow: { kind: 'box', bevel: .035, rough: .95, mottle: .04, scale: 2, snow: 1 },
  proxy: { kind: 'proxy', rough: 1, mottle: 0, scale: 1 },
});
// a piece's colour may belong to its house (houses.js houseLook / roofTone): it is stored relative to these
// references, and each house multiplies in its own wall, boards or roof colour
export const ROLE = Object.freeze({ fixed: 0, wall: 1, boards: 2, roof: 3, timber: 4 });
const TIER = { both: 0, near: 1, mid: 2 };

// ---------- the recorder ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
// Writes down a house's pieces in its own frame. A finished template is, per kind, typed arrays of: matrix (16),
// colour (3), stuff (4: bevel m, grain, mottle, scale), more (4: roughness, glow, snow, tier), role (1).
export class PieceRecorder {
  constructor() { this.kinds = {}; for (const k of KIND_NAMES) this.kinds[k] = { m: [], c: [], pw: [], pm: [], role: [] }; this.count = 0; }
  // frame: Matrix4 (rotation + translation). pos/size/rot are in that frame (rot: Euler YXZ).
  // aux: the middle stand-in's own number (aPw.x): a board panel's row height (stripes), a tile strip's tile count
  put(stuff, frame, pos, size, color, rot, { tier = 'both', role = 0, aux = 0, exposedEdge = false, wallSkin = false } = {}) {
    const s = STUFF[stuff]; if (!s) throw new Error('unknown stuff ' + stuff);
    const kind = stuff === 'tile' && this.separateRoofTiles && !exposedEdge ? 'roofTile' : wallSkin && this.boardBands ? 'wallBoard' : s.kind;
    _e.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0, 'YXZ');
    _m.compose(_p.set(pos[0], pos[1], pos[2]), _q.setFromEuler(_e), _s.set(size[0], size[1], size[2]));
    if (frame) _m.premultiply(frame);
    const c = color.isColor ? color : _c.set(color), mid = PIECE_KINDS[kind].mid;
    const add = (kind, t, lo) => {
      const k = this.kinds[kind]; for (let i = 0; i < 16; i++) k.m.push(_m.elements[i]);
      k.c.push(c.r, c.g, c.b); k.pw.push(lo ? aux : s.bevel || 0, s.grain || 0, s.mottle ?? .1, s.scale || 3);
      k.pm.push(s.rough ?? .85, s.glow || 0, s.snow || 0, t); k.role.push(role); this.count++;
    };
    if (tier === 'both' && mid) { add(kind, TIER.near); add(mid, TIER.mid, true); }
    else if (tier === 'mid' && mid) add(mid, TIER.mid, true);
    else add(kind, TIER[tier], !PIECE_KINDS[kind].bevel);
  }
  // scale the whole house (u → map units) and split each kind by tier: a template
  finish(scale = .01) {
    const S = new THREE.Matrix4().makeScale(scale, scale, scale), out = { kinds: {}, pieces: 0 };
    for (const [kind, k] of Object.entries(this.kinds)) {
      const n = k.role.length; if (!n) continue;
      for (let i = 0; i < n; i++) { _m.fromArray(k.m, i * 16).premultiply(S); _m.toArray(k.m, i * 16); }
      const groups = [[], [], []]; for (let i = 0; i < n; i++) groups[k.pm[i * 4 + 3]].push(i);
      out.kinds[kind] = groups.map(list => ({
        n: list.length,
        m: Float32Array.from(list.flatMap(i => k.m.slice(i * 16, i * 16 + 16))), c: Float32Array.from(list.flatMap(i => k.c.slice(i * 3, i * 3 + 3))),
        pw: Float32Array.from(list.flatMap(i => k.pw.slice(i * 4, i * 4 + 4))), pm: Float32Array.from(list.flatMap(i => k.pm.slice(i * 4, i * 4 + 4))),
        role: Uint8Array.from(list.map(i => k.role[i]))
      }));
      out.pieces += n;
    }
    return out;
  }
}
// how many triangles one house's template draws in each tier (near: groups 0+1, middle: 0+2)
const TRIS = {};
export function templateTriangles(template) {
  const t = { near: 0, mid: 0 };
  for (const [kind, groups] of Object.entries(template.kinds)) {
    if (PIECE_KINDS[kind].proxy) continue;
    const tris = TRIS[kind] ??= PIECE_KINDS[kind].make().attributes.position.count / 3;
    t.near += (groups[0].n + groups[1].n) * tris; t.mid += (groups[0].n + groups[2].n) * tris;
  }
  return t;
}
// frame helpers. Wall: x along the wall (to the right seen from outside), y up, z outward.
// Roof slope: x along the eave, y out of the roof, z DOWN the slope; origin on the ridge.
const UP = new THREE.Vector3(0, 1, 0);
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export function wallFrame(origin, outward) {
  const z = outward.clone().normalize(), x = new THREE.Vector3().crossVectors(UP, z);
  return new THREE.Matrix4().makeBasis(x, UP, z).setPosition(origin);
}
export function slopeFrame(origin, downhill, pitch) {
  const d = downhill.clone().normalize(), x = new THREE.Vector3().crossVectors(UP, d);
  const z = d.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(UP, -Math.sin(pitch)), y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(origin);
}
export const STONES = ['stone']; // (one shape: each stone turned and sized its own way)

// ---------- one house, ready to draw ----------
// A template placed by the house's own matrix (map units: position, turn and scale k): each kind's pieces as the
// instanced arrays piece-material.js reads. tint[role]: [r, g, b] the house's own colour over the role's reference
// (null: the piece keeps its tone). foot: [x, y, z] of the house in the map; metre: world units per u (.01 × k).
// groups: which tiers to place (bit 1 both, 2 near, 4 middle); the others come back null.
export function bakeHouse(template, matrix, tint, foot, metre, groups = 7) {
  const e = matrix.elements, out = {};
  for (const kind of Object.keys(template.kinds)) { const bevel = PIECE_KINDS[kind].bevel; out[kind] = template.kinds[kind].map((g, gi) => {
    if (!(groups & (1 << gi))) return null;
    const n = g.n, m = new Float32Array(n * 16), c = new Float32Array(n * 3), pw = new Float32Array(n * 4), pm = g.pm, house = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const a = g.m, o = i * 16;
      for (let col = 0; col < 4; col++) { const b0 = a[o + col * 4], b1 = a[o + col * 4 + 1], b2 = a[o + col * 4 + 2], b3 = a[o + col * 4 + 3];
        for (let row = 0; row < 4; row++) m[o + col * 4 + row] = e[row] * b0 + e[4 + row] * b1 + e[8 + row] * b2 + e[12 + row] * b3; }
      const t = tint[g.role[i]];
      for (let k = 0; k < 3; k++) c[i * 3 + k] = g.c[i * 3 + k] * (t ? t[k] : 1);
      pw[i * 4] = g.pw[i * 4] * (bevel ? metre : 1); pw[i * 4 + 1] = g.pw[i * 4 + 1]; pw[i * 4 + 2] = g.pw[i * 4 + 2]; pw[i * 4 + 3] = g.pw[i * 4 + 3];
      house[i * 4] = foot[0]; house[i * 4 + 1] = foot[1]; house[i * 4 + 2] = foot[2]; house[i * 4 + 3] = metre;
    }
    return { n, m, c, pw, pm, house };
  }); }
  return out;
}
