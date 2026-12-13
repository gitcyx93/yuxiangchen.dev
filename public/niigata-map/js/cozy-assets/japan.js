// A snow-country farmstead of the Tokamachi hills, for the query-gated village pilot (?review=cozy&village=japan).
// Everything is procedural and in the pilot's patch units (the patch is 40 across; one unit is roughly 1.7 m):
//   · 中門造り: the Niigata farmhouse — a long main body under a deep thatched hip roof, with a wing (the 中門) that
//     carries the entrance out to the front so the doorway stays clear of the snow sliding off the main roof.
//   · the same house type after its thatch was sheathed in painted tin, as most of them now are;
//   · a 土蔵 (plastered storehouse) with black base boards and a tiled roof; a board barn with a tin gable roof;
//   · props: はさ木 rows (rice-drying trees, sheaves only in autumn), terraced paddies that change with the season,
//     杉 windbreak, a persimmon with its fruit, utility poles and wires, a roadside 地蔵, a kei truck, firewood.
// Meshes are named jp-*; js/cozy-pilot.js gives them their season (snow on what faces up, the paddy colours, which
// seasonal parts are shown) through japanSeasonShader below.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- random ----------
export function rng(seed) {
  let s = (typeof seed === 'number' ? seed : String(seed).split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)) >>> 0 || 0x6d2b79f5;
  return () => { s += 0x6d2b79f5; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}

// ---------- textures (grey, used as both map and bump) ----------
const TEX = new Map();
function dataTex(key, n, fn, repeat = 1) {
  if (TEX.has(key)) return TEX.get(key);
  const d = new Uint8Array(n * n * 4), r = rng(key);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = Math.max(0, Math.min(255, Math.round(fn(x, y, r)))), i = (y * n + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  const t = new T.DataTexture(d, n, n, T.RGBAFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.repeat.set(repeat, repeat); t.needsUpdate = true; TEX.set(key, t); return t;
}
// Thatch: reeds running down the slope — columns of different brightness that wander a little, cut in layers.
const thatchTex = () => {
  const cols = []; const r = rng('thatch-cols'); for (let i = 0; i < 256; i++) cols.push(r());
  return dataTex('thatch', 256, (x, y, rr) => {
    const w = x + Math.sin(y * 0.045) * 3 + Math.sin(y * 0.13 + x * 0.02) * 1.2, i = Math.floor(w) & 255, j = (i + 1) & 255, f = w - Math.floor(w);
    const c = cols[i] * (1 - f) + cols[j] * f, layer = (y % 64) < 5 ? -26 : 0;
    return 168 + (c - 0.5) * 120 + (rr() - 0.5) * 34 + layer;
  });
};
// Tin: standing seams every 16 px, faint rust runs from the seams.
const tinTex = () => dataTex('tin', 128, (x, y, r) => {
  const s = x % 16, seam = s < 2 ? 70 : s < 3 ? -40 : 0;
  return 196 + seam + (r() - 0.5) * 10 + (s > 12 ? -10 * Math.max(0, Math.sin(y * 0.05 + x)) : 0);
});
const plasterTex = () => dataTex('plaster', 128, (x, y, r) => 205 + (r() - 0.5) * 50 + Math.sin(x * 0.21 + y * 0.09) * 8);
const grainTex = () => dataTex('grain', 128, (x, y, r) => 175 + Math.sin(y * 0.9 + Math.sin(x * 0.05) * 3) * 24 + (r() - 0.5) * 30);

// ---------- materials ----------
// kind -> standard material settings and colours (hex palette to jitter between)
const KINDS = {
  plaster: { rough: .94, pal: [0xe9e3d3, 0xe4ddca, 0xefe9da], bump: plasterTex, bs: .012 },
  kuraPlaster: { rough: .9, pal: [0xf1eee6, 0xece8de], bump: plasterTex, bs: .01 },
  darkWood: { rough: .9, pal: [0x3a2c22, 0x43332a, 0x33271f, 0x4b392c], bump: grainTex, bs: .02 },
  wood: { rough: .88, pal: [0x6f553c, 0x7a5f43, 0x665036, 0x83664a], bump: grainTex, bs: .02 },
  greyWood: { rough: .95, pal: [0x6d655a, 0x776e61, 0x625a50, 0x80766a, 0x5d554b], bump: grainTex, bs: .03 },
  blackBoard: { rough: .86, pal: [0x24211f, 0x2a2724, 0x1f1d1b], bump: grainTex, bs: .02 },
  stone: { rough: .96, pal: [0x8c8a82, 0x7d7c75, 0x9a978d, 0x86857e, 0x737069] },
  concrete: { rough: .97, pal: [0x9d9b93, 0x93918a] },
  glass: { rough: .12, metal: .2, pal: [0x2b3a3f, 0x31454a, 0x27353a] },
  shoji: { rough: .9, pal: [0xf4efe0, 0xeee7d4] },
  tile: { rough: .5, metal: .25, pal: [0x55595e, 0x5c6066, 0x4e5257, 0x62676c] },
  ridge: { rough: .7, pal: [0x3e3f40, 0x454647] },
  thatch: { rough: 1, pal: [0x9c845e], map: thatchTex, bump: thatchTex, bs: .06, v: true },
  thatchEdge: { rough: 1, pal: [0x6d5a3e], map: thatchTex, bump: thatchTex, bs: .05, v: true },
  tinRed: { rough: .55, metal: .25, pal: [0xa3412f], map: tinTex, bump: tinTex, bs: .02, v: true },
  tinBlue: { rough: .55, metal: .25, pal: [0x3f6680], map: tinTex, bump: tinTex, bs: .02, v: true },
  tinGreen: { rough: .55, metal: .25, pal: [0x4e6e55], map: tinTex, bump: tinTex, bs: .02, v: true },
  lattice: { rough: .9, pal: [0x1d1916], v: true },
  earth: { rough: 1, pal: [0x6b5539, 0x5f4b33, 0x735c3e], v: true },
  soil: { rough: 1, pal: [0x5a4330, 0x4f3a2a, 0x62493a] },
  bark: { rough: .95, pal: [0x5a4434, 0x4d3a2c, 0x624a37] },
  sugi: { rough: .9, pal: [0x26402a, 0x2c472d, 0x223a27, 0x30502f], v: true },
  hasaTop: { rough: .9, pal: [0x40602f, 0x4a6a33, 0x3a5a2c] },
  pole: { rough: .85, pal: [0xa29e95, 0x9a968d] },
  cable: { rough: .6, pal: [0x1a1a1a], v: true },
  bamboo: { rough: .8, pal: [0xa58f5c, 0x9a8553, 0xb19a66] },
  sheaf: { rough: .95, pal: [0xc9a54e, 0xbf9a45, 0xd3b05a, 0xb68f3e] },
  kaki: { rough: .45, pal: [0xe2681a, 0xd95d14, 0xec7a24] },
  red: { rough: .8, pal: [0xb3271f, 0xa42520] },
  white: { rough: .45, metal: .1, pal: [0xeeeeea, 0xe6e6e2] },
  tyre: { rough: .9, pal: [0x1c1c1c] },
  logEnd: { rough: .95, pal: [0xb9925f, 0xa9824f, 0xc49d6b, 0x9c7748] },
  leafy: { rough: .8, pal: [0x5f8a3a, 0x6c9442, 0x547e33, 0x7aa04c] },
  levee: { rough: 1, pal: [0x6f8a43, 0x67823e, 0x758f48] },
  paddy: { rough: .9, pal: [0xffffff], v: true },
  rice: { rough: .9, pal: [0xffffff] },
};
const MATS = new Map();
function material(kind) {
  if (MATS.has(kind)) return MATS.get(kind);
  const k = KINDS[kind], m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: k.rough, metalness: k.metal || 0, vertexColors: !!k.v, side: T.DoubleSide });
  if (k.map) { m.map = k.map(); }
  if (k.bump) { m.bumpMap = k.bump(); m.bumpScale = k.bs; }
  m.name = 'jp-' + kind; MATS.set(kind, m); return m;
}

// ---------- the kit: instanced boxes + merged custom geometry, bucketed by kind ----------
const BOX = new T.BoxGeometry(1, 1, 1);
const SHAPES = { box: BOX, cyl: new T.CylinderGeometry(.5, .5, 1, 8, 1), cyl12: new T.CylinderGeometry(.5, .5, 1, 12, 1), sphere: new T.IcosahedronGeometry(.5, 1), log: new T.CylinderGeometry(.5, .5, 1, 7, 1).rotateZ(Math.PI / 2) };
const tmpO = new T.Object3D(), tmpC = new T.Color();
export class Kit {
  constructor(seed, name) { this.r = rng(seed); this.name = name; this.inst = new Map(); this.geo = new Map(); }
  color(kind, c) { if (c !== undefined) return c; const p = KINDS[kind].pal; return p[Math.floor(this.r() * p.length)]; }
  shape(shape, kind, p, s, rot = [0, 0, 0], c, tag = '') {
    const key = shape + ':' + kind + ':' + tag; if (!this.inst.has(key)) this.inst.set(key, { shape, kind, tag, items: [] });
    this.inst.get(key).items.push([p, s, rot, this.color(kind, c)]);
  }
  box(kind, p, s, rot, c, tag) { this.shape('box', kind, p, s, rot, c, tag); }
  // A custom geometry into the merged bucket of this kind. Colour may be a hex (filled) or keep the geometry's own.
  add(kind, g, c, tag = '') {
    g = g.index ? g.toNonIndexed() : g; if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.color || c !== undefined) {
      const n = g.attributes.position.count, a = new Float32Array(n * 3);
      tmpC.setHex(this.color(kind, c)); for (let i = 0; i < n; i++) { a[i * 3] = tmpC.r; a[i * 3 + 1] = tmpC.g; a[i * 3 + 2] = tmpC.b; }
      g.setAttribute('color', new T.Float32BufferAttribute(a, 3));
    }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    const key = kind + ':' + tag; if (!this.geo.has(key)) this.geo.set(key, { kind, tag, list: [] }); this.geo.get(key).list.push(g);
  }
  finish() {
    const group = new T.Group(); group.name = this.name;
    for (const { shape, kind, tag, items } of this.inst.values()) {
      const m = new T.InstancedMesh(SHAPES[shape], material(kind), items.length);
      m.name = 'jp-' + kind + (tag ? '-' + tag : '') + '-' + shape + '-instances';
      items.forEach(([p, s, r, c], i) => { tmpO.position.set(...p); tmpO.rotation.set(...r); tmpO.scale.set(...s); tmpO.updateMatrix(); m.setMatrixAt(i, tmpO.matrix); m.setColorAt(i, tmpC.setHex(c)); });
      m.castShadow = m.receiveShadow = true; m.instanceMatrix.needsUpdate = true; m.computeBoundingBox(); m.computeBoundingSphere(); group.add(m);
    }
    for (const { kind, tag, list } of this.geo.values()) {
      const g = mergeGeometries(list, false); g.computeBoundingBox(); g.computeBoundingSphere();
      const m = new T.Mesh(g, material(kind)); m.name = 'jp-' + kind + (tag ? '-' + tag : ''); m.castShadow = m.receiveShadow = true; group.add(m);
    }
    return group;
  }
}

// ---------- geometry helpers ----------
// A bilinear patch a-b-c-d (a,b along the bottom edge), subdivided and puffed out along its normal (thatch), with
// UVs in world units: u along a→b, v along a→d.
function patch(a, b, c, d, { nu = 8, nv = 6, puff = 0, noise = 0, seed = 1, uvScale = 1.6, shade } = {}) {
  const r = rng(seed), P = [], UV = [], C = [], idx = [];
  const A = new T.Vector3(...a), B = new T.Vector3(...b), Cc = new T.Vector3(...c), D = new T.Vector3(...d);
  const n = new T.Vector3().subVectors(B, A).cross(new T.Vector3().subVectors(D, A)).normalize();
  const lenU = A.distanceTo(B), lenV = A.distanceTo(D), p = new T.Vector3(), q = new T.Vector3();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv;
    p.lerpVectors(A, B, u); q.lerpVectors(D, Cc, u); p.lerp(q, v);
    const edge = Math.sin(Math.PI * u) * Math.sin(Math.PI * v), jitter = (i % nu && j % nv) ? (r() - .5) * noise : 0;
    p.addScaledVector(n, puff * edge + jitter * edge);
    P.push(p.x, p.y, p.z); UV.push(u * lenU / uvScale, v * lenV / uvScale);
    const s = shade ? shade(u, v) : 1; C.push(s, s, s);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; idx.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(UV, 2));
  g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function tri(a, b, c) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([...a, ...b, ...c], 3)); g.computeVertexNormals(); g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, .5, 1], 2)); return g; }
function tintColor(g, hex, shadeAttr = true) {
  const c = new T.Color(hex), col = g.attributes.color, n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const s = shadeAttr && col ? col.getX(i) : 1; a[i * 3] = c.r * s; a[i * 3 + 1] = c.g * s; a[i * 3 + 2] = c.b * s; }
  g.setAttribute('color', new T.Float32BufferAttribute(a, 3)); return g;
}

// Hip roof along x with a small vertical gable (the smoke vent, 煙出し) at the top of each end; south-north depth z.
// W, D: half extents at the eave (overhang included); y0 eave height; H rise; gable: fraction of the rise where the
// hip ends and the vent triangle begins; t: visible eave thickness. kind: thatch | tinRed | tinBlue | tinGreen.
function hipRoof(k, { W, D, y0, H, ridge = .35, gable = .68, t = .55, kind = 'thatch', seed = 1, mat = new T.Matrix4() }) {
  const thatch = kind === 'thatch', Lr = W * ridge, h1 = H * gable, xg = W - (W - Lr) * gable, D1 = D * (1 - gable);
  const col = new T.Color(KINDS[kind].pal[0]), puff = thatch ? .22 : 0, noise = thatch ? .05 : 0;
  // aged thatch: darker and mossier toward the eave, sun-bleached toward the ridge
  const shade = thatch ? (u, v) => .62 + .5 * v + (Math.sin(u * 17 + seed) * .04) : (u, v) => .9 + .1 * v;
  const parts = [];
  for (const sgn of [1, -1]) {
    // long faces: lower trapezoid (eave → gable line) and upper band (gable line → ridge)
    const e0 = [-W * sgn, y0, D * sgn], e1 = [W * sgn, y0, D * sgn], g1 = [xg * sgn, y0 + h1, D1 * sgn], g0 = [-xg * sgn, y0 + h1, D1 * sgn];
    parts.push(patch(e0, e1, g1, g0, { nu: 14, nv: 7, puff, noise, seed: seed + sgn, shade: (u, v) => shade(u, v * gable) }));
    parts.push(patch(g0, g1, [xg * sgn, y0 + H, 0], [-xg * sgn, y0 + H, 0], { nu: 8, nv: 3, puff: puff * .4, noise: noise * .5, seed: seed + 3 * sgn, shade: (u, v) => shade(u, gable + v * (1 - gable)) }));
    // hip end
    const h0 = [W * sgn, y0, -D * sgn], h1v = [W * sgn, y0, D * sgn];
    parts.push(patch([W * sgn, y0, D * sgn], [W * sgn, y0, -D * sgn], [xg * sgn, y0 + h1, -D1 * sgn], [xg * sgn, y0 + h1, D1 * sgn], { nu: 8, nv: 6, puff, noise, seed: seed + 5 * sgn, shade }));
  }
  for (const g of parts) { tintColor(g, col); g.applyMatrix4(mat); k.add(kind, g); }
  // vent triangles, set a touch inside the hips, dark lattice
  for (const sgn of [1, -1]) { const x = (xg - .06) * sgn, g = tri([x, y0 + h1, -D1 * .96], [x, y0 + h1, D1 * .96], [x, y0 + H - .05, 0]); g.applyMatrix4(mat); k.add('lattice', g, 0x1d1916); }
  // eave thickness: the cut edge of the thatch (or the turned-down tin) all round, and its underside
  const edgeKind = thatch ? 'thatchEdge' : kind, tt = thatch ? t : .12;
  const ring = [[-W, D], [W, D], [W, -D], [-W, -D]];
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % 4], ox = Math.sign(x0 + x1) * .04, oz = Math.sign(z0 + z1) * .04;
    const g = patch([x0 + ox, y0 - tt, z0 + oz], [x1 + ox, y0 - tt, z1 + oz], [x1, y0 + .02, z1], [x0, y0 + .02, z0], { nu: 6, nv: 1, uvScale: .8, shade: (u, v) => .75 + .25 * v });
    tintColor(g, thatch ? KINDS.thatchEdge.pal[0] : col.getHex()); g.applyMatrix4(mat); k.add(edgeKind, g);
  }
  const under = new T.PlaneGeometry(2 * W, 2 * D).rotateX(Math.PI / 2).translate(0, y0 - tt, 0); tintColor(under, thatch ? 0x3b3022 : 0x30302e); under.applyMatrix4(mat); k.add(edgeKind, under);
  // ridge: a cap along the top, and on thatch the cross pieces that hold it down (雪割り / 棟押さえ)
  const top = new T.Vector3(0, y0 + H + .08, 0).applyMatrix4(mat), q = new T.Quaternion().setFromRotationMatrix(mat), e = new T.Euler().setFromQuaternion(q);
  const ax = new T.Vector3(1, 0, 0).applyQuaternion(q);
  k.box(thatch ? 'darkWood' : 'ridge', top.toArray(), [2 * xg + .25, thatch ? .32 : .16, thatch ? .7 : .34], [e.x, e.y, e.z], thatch ? 0x3b3229 : undefined);
  if (thatch) for (let i = -3; i <= 3; i++) {
    const c = top.clone().addScaledVector(ax, i * xg / 3.3);
    for (const s of [1, -1]) k.box('darkWood', [c.x, c.y - .05, c.z], [.09, .09, 1.15], [s * .55, e.y, 0], 0x2e2620);
  }
}

// Gable roof along x: two slabs from the ridge to the eaves, with seams (tin) or rows of tiles (kawara).
function gableRoof(k, { L, D, y0, H, kind = 'tinBlue', t = .1, mat = new T.Matrix4() }) {
  const th = Math.atan2(H, D), len = Math.hypot(H, D) + .05, q = new T.Quaternion().setFromRotationMatrix(mat);
  const put = (kd, p, s, rx, c) => { const pos = new T.Vector3(...p).applyMatrix4(mat), qq = q.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(rx, 0, 0))), e = new T.Euler().setFromQuaternion(qq); k.box(kd, pos.toArray(), s, [e.x, e.y, e.z], c); };
  const tile = kind === 'tile';
  for (const sgn of [1, -1]) {
    const cz = sgn * D / 2, cy = y0 + H / 2, rx = sgn * th;
    put(tile ? 'tile' : 'ridge', [0, cy - .02, cz], [2 * L, t, len], rx, tile ? 0x4a4e52 : 0x2a2b2c);
    const outer = new T.Vector3(0, Math.cos(th), sgn * Math.sin(th));
    if (tile) { for (let x = -L + .12; x <= L - .1; x += .24) put('tile', [x, cy + outer.y * .07, cz + outer.z * .07], [.17, .1, len], rx); }
    else {
      const gd = new T.BoxGeometry(2 * L, .03, len); const pos = gd.attributes.position, uv = gd.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + L) / .9, (pos.getZ(i) + len / 2) / .9);
      const m4 = new T.Matrix4().compose(new T.Vector3(0, cy + outer.y * .065, cz + outer.z * .065), new T.Quaternion().setFromEuler(new T.Euler(rx, 0, 0)), new T.Vector3(1, 1, 1));
      gd.applyMatrix4(m4); gd.applyMatrix4(mat); k.add(kind, gd);
    }
  }
  put('ridge', [0, y0 + H + .08, 0], [2 * L + .1, .18, .3], 0, tile ? 0x3f4245 : undefined);
  if (tile) for (const s of [1, -1]) put('ridge', [s * (L + .02), y0 + H + .12, 0], [.12, .42, .42], 0, 0x3a3d40); // 鬼瓦
}

// ---------- walls ----------
// A rectangular storey from (x0,z0) to (x1,z1), sill at yb, h tall. sides: {s,n,e,w} → openings [{a,b,type}] in
// along-the-side coordinates (x for s/n, z for e/w). Timber frame on plaster, dark lower boards (腰板).
function walls(k, { x0, x1, z0, z1, yb, h, sides = {}, plaster = 'plaster', boards = .62, post = 1.55, allBoards = false }) {
  k.box(plaster, [(x0 + x1) / 2, yb + h / 2, (z0 + z1) / 2], [x1 - x0, h, z1 - z0]);
  const S = {
    s: { a0: x0, a1: x1, at: (a, y, o) => [a, y, z1 + o], sz: (al, hh, d) => [al, hh, d] },
    n: { a0: x0, a1: x1, at: (a, y, o) => [a, y, z0 - o], sz: (al, hh, d) => [al, hh, d] },
    e: { a0: z0, a1: z1, at: (a, y, o) => [x1 + o, y, a], sz: (al, hh, d) => [d, hh, al] },
    w: { a0: z0, a1: z1, at: (a, y, o) => [x0 - o, y, a], sz: (al, hh, d) => [d, hh, al] },
  };
  for (const [name, f] of Object.entries(S)) {
    const ops = sides[name] || [], len = f.a1 - f.a0, B = (kind, a, y, o, al, hh, d, c) => k.box(kind, f.at(a, y, o), f.sz(al, hh, d), undefined, c);
    const inOpening = (a, y) => ops.some(o => a > o.a - .02 && a < o.b + .02 && y > (o.type === 'window' ? yb + .6 : yb) && y < yb + (o.type === 'window' ? 1.15 : 1.2));
    // boards: overlapping horizontal planks (下見板), lower band or whole wall
    const top = allBoards ? h - .02 : boards;
    for (let y = yb + .08; y < yb + top; y += .13) {
      let a = f.a0; const segs = [];
      for (const o of [...ops].sort((p, q) => p.a - q.a)) if (y < yb + (o.type === 'window' ? .6 : 1.2)) { if (o.a > a) segs.push([a, o.a]); a = Math.max(a, o.b); }
      if (a < f.a1) segs.push([a, f.a1]);
      for (const [s0, s1] of segs) if (s1 - s0 > .05) B(allBoards ? 'greyWood' : 'blackBoard', (s0 + s1) / 2, y + .065, .025, s1 - s0, .145, .03);
    }
    if (!allBoards) B('darkWood', (f.a0 + f.a1) / 2, yb + top + .03, .04, len + .02, .07, .06); // rail over the boards
    // posts: corners and every ~post units, skipping openings
    const n = Math.max(1, Math.round(len / post));
    for (let i = 0; i <= n; i++) { const a = f.a0 + len * i / n; if (ops.some(o => a > o.a + .05 && a < o.b - .05)) continue; B('darkWood', a, yb + h / 2, .04, .15, h, .1); }
    B('darkWood', (f.a0 + f.a1) / 2, yb + .04, .05, len + .1, .1, .12); // sill (土台)
    B('darkWood', (f.a0 + f.a1) / 2, yb + h - .06, .05, len + .1, .14, .12); // top beam (桁)
    B('darkWood', (f.a0 + f.a1) / 2, yb + 1.22, .045, len, .08, .08); // lintel (鴨居 / 長押)
    for (const o of ops) opening(k, B, o, yb);
  }
}
function opening(k, B, { a, b, type }, yb) {
  const w = b - a, mid = (a + b) / 2;
  if (type === 'glass' || type === 'door') {
    // sliding panels from floor to lintel: glass with a lattice (or wooden lattice doors)
    const n = Math.max(2, Math.round(w / .72)), pw = w / n, y0 = yb + .06, hh = 1.12;
    for (let i = 0; i < n; i++) {
      const c = a + pw * (i + .5), off = .05 + (i % 2) * .025;
      B(type === 'glass' ? 'glass' : 'wood', c, y0 + hh / 2, off, pw - .01, hh, .025);
      B('darkWood', c, y0 + hh / 2, off + .015, pw, hh, .02, 0x2a211b); // frame (drawn as a thin border via lattice below)
      B(type === 'glass' ? 'glass' : 'wood', c, y0 + hh / 2, off + .03, pw - .07, hh - .07, .01);
      for (let j = 1; j < 3; j++) B('darkWood', c - pw / 2 + pw * j / 3, y0 + hh / 2, off + .04, .025, hh - .06, .015);
      for (let j = 1; j < (type === 'glass' ? 3 : 7); j++) B('darkWood', c, y0 + hh * j / (type === 'glass' ? 3 : 7), off + .04, pw - .06, .025, .015);
    }
  } else if (type === 'window') {
    const y = yb + .88, hh = .5;
    B('darkWood', mid, y, .05, w + .08, hh + .08, .03);
    B('glass', mid, y, .065, w - .04, hh - .04, .02);
    for (let j = 1; j < Math.round(w / .1); j++) B('darkWood', a + j * w / Math.round(w / .1), y, .085, .03, hh, .025); // 格子 bars
    B('darkWood', mid, y - hh / 2 - .05, .08, w + .16, .05, .1); // sill
  } else if (type === 'shutter') { // kura window: heavy plastered shutters
    const y = yb + .5;
    B('blackBoard', mid, y, .06, w, .55, .06); B('kuraPlaster', mid - w * .55, y, .1, w * .45, .6, .12); B('kuraPlaster', mid + w * .55, y, .1, w * .45, .6, .12);
    for (let j = 1; j < 4; j++) B('darkWood', a + j * w / 4, y, .1, .03, .5, .03);
  }
}

// ---------- buildings (each faces +z: south) ----------
// 中門造り farmhouse: main body x ±4.75, z ±3; the entrance wing (中門) at the east end comes forward to z 7.2.
export function chumonHouse({ seed = 1, roof = 'thatch' } = {}) {
  const k = new Kit(seed, 'jp-chumon-house'), yb = .42, h = 1.72, y0 = yb + h + .12;
  // stone plinth (snow country houses sit high)
  for (const [x0, x1, z0, z1] of [[-4.85, 4.85, -3.1, 3.1], [1.3, 4.7, 3, 7.3]]) {
    k.box('stone', [(x0 + x1) / 2, yb / 2, (z0 + z1) / 2], [x1 - x0, yb, z1 - z0], undefined, 0x8a877f);
    for (let x = x0 + .25; x < x1; x += .5) for (const z of [z0, z1]) k.box('stone', [x + (k.r() - .5) * .05, yb * .5, z], [.46, yb * .9, .12], [0, (k.r() - .5) * .1, 0]);
    for (let z = z0 + .25; z < z1; z += .5) for (const x of [x0, x1]) k.box('stone', [x, yb * .5, z + (k.r() - .5) * .05], [.12, yb * .9, .46], [0, (k.r() - .5) * .1, 0]);
  }
  walls(k, { x0: -4.75, x1: 4.75, z0: -3, z1: 3, yb, h, sides: {
    s: [{ a: -4.4, b: -.4, type: 'glass' }, { a: .2, b: 1.1, type: 'window' }],
    n: [{ a: -3.6, b: -2.6, type: 'window' }, { a: -.8, b: .2, type: 'window' }, { a: 2.2, b: 3.4, type: 'window' }],
    w: [{ a: -1.8, b: -.6, type: 'window' }, { a: .6, b: 1.8, type: 'window' }],
    e: [{ a: -2, b: -.8, type: 'window' }] } });
  walls(k, { x0: 1.4, x1: 4.6, z0: 3, z1: 7.2, yb, h, boards: .9, sides: {
    s: [{ a: 2.0, b: 4.0, type: 'door' }], w: [{ a: 4.6, b: 5.6, type: 'window' }], e: [{ a: 4.4, b: 5.2, type: 'window' }, { a: 6.0, b: 6.6, type: 'window' }] } });
  // engawa: a board deck along the glass doors, with the rain-shutter box (戸袋) at its end
  k.box('wood', [-2.4, yb + .02, 3.42], [4.3, .07, .8], undefined, 0x8a6a48);
  for (let x = -4.45; x <= -.3; x += 1.03) k.box('darkWood', [x, yb / 2, 3.75], [.1, yb, .1]);
  k.box('darkWood', [-4.62, yb + .65, 3.25], [.26, 1.25, .5]);
  // stepping stone and stone at the door
  k.box('stone', [-2.4, .17, 4.1], [.7, .17, .45], [0, .1, 0]); k.box('stone', [3, .1, 7.75], [1.1, .2, .7], [0, -.05, 0]);
  // roofs
  hipRoof(k, { W: 5.85, D: 4.15, y0, H: 4.9, ridge: .42, gable: .7, t: .55, kind: roof, seed });
  hipRoof(k, { W: 4.2, D: 2.55, y0: y0 + .02, H: 3.15, ridge: .5, gable: .72, t: .5, kind: roof, seed: seed + 9,
    mat: new T.Matrix4().makeRotationY(-Math.PI / 2).setPosition(3, 0, 4.1) });
  // firewood stacked under the north eave, snow boards leaning by the wing
  for (let x = -4.2; x < 3.4; x += .19) for (let y = 0; y < 5; y++) k.shape('log', 'logEnd', [x + (y % 2) * .09, yb + .09 + y * .17, -3.42], [.18, .17, .17], [0, Math.PI / 2, 0]);
  k.box('greyWood', [-.4, yb + .5, -3.62], [7.8, 1.1, .06], undefined, 0x5f574d);
  const g = k.finish(); g.userData.plinths = [[-4.85, 4.85, -3.1, 3.1], [1.3, 4.7, 3, 7.3]]; return g;
}

// Two-storey plastered storehouse (土蔵): black base boards, shutters, a tiled roof floating on its own frame (置き屋根).
export function kura({ seed = 2 } = {}) {
  const k = new Kit(seed, 'jp-kura'), yb = .45, h = 2.7, x0 = -1.5, x1 = 1.5, z0 = -2, z1 = 2;
  k.box('stone', [0, yb / 2, 0], [3.25, yb, 4.25], undefined, 0x8f8c84);
  k.box('kuraPlaster', [0, yb + h / 2, 0], [3, h, 4]);
  for (const [a, f] of [[0, 's'], [0, 'n']]) {
    const z = f === 's' ? z1 : z0, sg = f === 's' ? 1 : -1;
    for (let y = yb + .06; y < yb + 1.05; y += .13) k.box('blackBoard', [0, y + .06, z + sg * .03], [3.04, .14, .03]);
    for (let x = x0 + .3; x < x1; x += .6) k.box('darkWood', [x, yb + .55, z + sg * .05], [.05, 1, .03]);
  }
  for (const x of [x0, x1]) { const sg = Math.sign(x); for (let y = yb + .06; y < yb + 1.05; y += .13) k.box('blackBoard', [x + sg * .03, y + .06, 0], [.03, .14, 4.04]); }
  // door: thick plaster doors standing open, a dark inner door
  k.box('blackBoard', [0, yb + .62, z1 + .03], [1.0, 1.25, .04]);
  k.box('kuraPlaster', [-.82, yb + .66, z1 + .3], [.62, 1.35, .16], [0, .9, 0]); k.box('kuraPlaster', [.82, yb + .66, z1 + .3], [.62, 1.35, .16], [0, -.9, 0]);
  k.box('kuraPlaster', [0, yb + 1.45, z1 + .12], [1.5, .2, .24]); k.box('stone', [0, .16, z1 + .45], [1.3, .18, .5]);
  // upper shutters on the gable ends and the long side
  const B = (kind, a, y, o, al, hh, d, c) => k.box(kind, [a, y, z1 + o], [al, hh, d], undefined, c);
  opening(k, B, { a: -.35, b: .35, type: 'shutter' }, yb + 1.55);
  const Bw = (kind, a, y, o, al, hh, d, c) => k.box(kind, [x1 + o, y, a], [d, hh, al], undefined, c);
  opening(k, Bw, { a: -.3, b: .3, type: 'shutter' }, yb + 1.6);
  // stepped plaster cornice under the eaves
  for (let i = 0; i < 3; i++) k.box('kuraPlaster', [0, yb + h + .06 + i * .1, 0], [3.1 + i * .14, .1, 4.1 + i * .14]);
  // gable fill and the separate roof (along z here, so rotate the x-built roof)
  const gy = yb + h + .3, gm = new T.Matrix4().makeRotationY(Math.PI / 2);
  for (const z of [z0 - .02, z1 + .02]) { const g = tri([-1.65, gy, z], [1.65, gy, z], [0, gy + 1.15, z]); k.add('kuraPlaster', g, 0xeeeae0); }
  gableRoof(k, { L: 2.55, D: 2.1, y0: gy - .1, H: 1.35, kind: 'tile', t: .12, mat: gm.clone().setPosition(0, 0, 0) });
  for (const z of [-1.6, 0, 1.6]) for (const x of [-1, 1]) k.box('darkWood', [x * .9, gy + .1, z], [.1, .35, .1]); // 置き屋根 struts
  const g = k.finish(); g.userData.plinths = [[-1.62, 1.62, -2.12, 2.12]]; return g;
}

// Board barn (作業小屋) with a tin gable roof; the front bay open, firewood and a kei truck beside it.
export function barn({ seed = 3, roof = 'tinBlue' } = {}) {
  const k = new Kit(seed, 'jp-barn'), yb = .2, h = 2.6, x0 = -3, x1 = 3, z0 = -2, z1 = 2;
  k.box('concrete', [0, yb / 2, 0], [6.2, yb, 4.2]);
  k.box('greyWood', [0, yb + h / 2, -.05], [5.9, h, 3.9], undefined, 0x2e2a25);
  for (const [z, sg] of [[z0, -1], [z1, 1]]) for (let x = x0 + .07; x < x1; x += .15) {
    if (sg > 0 && x > -1.2 && x < 1.6) continue; // open bay
    k.box('greyWood', [x, yb + h / 2, z + sg * .02], [.14, h, .03]);
  }
  for (const x of [x0, x1]) for (let z = z0 + .07; z < z1; z += .15) k.box('greyWood', [x + Math.sign(x) * .02, yb + h / 2, z], [.03, h, .14]);
  for (const x of [x0, -1.2, 1.6, x1]) k.box('darkWood', [x, yb + h / 2, z1 + .06], [.16, h, .14]);
  k.box('darkWood', [0, yb + h - .1, z1 + .07], [6.1, .18, .14]);
  // gable ends boarded
  const gy = yb + h;
  for (const x of [x0 - .02, x1 + .02]) { const g = tri([x, gy, -2.05], [x, gy, 2.05], [x, gy + 1.5, 0]); k.add('greyWood', g, 0x6a6257); }
  gableRoof(k, { L: 3.35, D: 2.6, y0: gy - .12, H: 1.65, kind: roof, t: .08 });
  // firewood stack inside the bay and along the east wall
  for (let x = -1.0; x < 1.4; x += .19) for (let y = 0; y < 7; y++) k.shape('log', 'logEnd', [x + (y % 2) * .09, yb + .09 + y * .17, .8], [.18, .17, .17], [0, Math.PI / 2, 0]);
  for (let z = -1.6; z < 1.6; z += .19) for (let y = 0; y < 6; y++) k.shape('log', 'logEnd', [x1 + .25, yb + .09 + y * .17, z + (y % 2) * .09], [.18, .17, .17]);
  const g = k.finish(); g.userData.plinths = [[-3.1, 3.1, -2.1, 2.1]]; return g;
}

// The white kei truck every farm has (軽トラ), facing +x.
export function keiTruck({ seed = 4 } = {}) {
  const k = new Kit(seed, 'jp-kei-truck'), white = 0xecebe6;
  k.box('white', [.95, .62, 0], [.75, .62, 1.0], undefined, white);           // cab
  k.box('white', [1.25, .55, 0], [.3, .45, 1.0], [0, 0, -.25], white);        // sloped nose
  k.box('glass', [1.33, .78, 0], [.04, .28, .86], [0, 0, -.25]);              // windscreen
  for (const s of [1, -1]) k.box('glass', [.98, .8, s * .505], [.5, .24, .01]); // side windows
  k.box('white', [-.35, .45, 0], [1.75, .08, 1.0], undefined, 0xd9d8d2);      // bed floor
  for (const s of [1, -1]) k.box('white', [-.35, .58, s * .48], [1.75, .2, .04], undefined, white);
  k.box('white', [-1.21, .58, 0], [.04, .2, 1.0], undefined, white); k.box('white', [.53, .7, 0], [.04, .45, 1.0], undefined, 0x9a9a96);
  k.box('tyre', [.25, .32, 0], [2.3, .12, .92]);                              // chassis
  for (const x of [.95, -.75]) for (const s of [1, -1]) k.shape('cyl12', 'tyre', [x, .2, s * .45], [.4, .14, .4], [Math.PI / 2, 0, 0]);
  k.box('logEnd', [-.6, .62, .1], [.7, .25, .5], [0, .2, 0], 0xb79a62);       // a crate in the back
  return k.finish();
}
