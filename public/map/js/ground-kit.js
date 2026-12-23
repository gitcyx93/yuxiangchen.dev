// The small things the ground is laid with close up, each a real shape of its own, in metres: a worn pebble, a moss
// cushion, four weeds (a tuft of blades, a flat rosette, a tall grass with plumes, a colony of heart leaves), a fallen
// leaf, a puddle's outline. Shared by the technique study (app/pilots/piecewise/ground.js) and the map's close-up
// ground (near-detail.js). Shapes only: no scene, no materials.
import * as THREE from 'three';

function rng(seed) {
  let s = seed >>> 0;
  const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (a, b) => a + (b - a) * r(); r.jit = a => (r() * 2 - 1) * a; return r;
}
export function pebbleGeometry(seed) {
  const r = rng(seed), g = new THREE.IcosahedronGeometry(0.5, 0), p = g.attributes.position, key = new Map();
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e3)).join(',');
    if (!key.has(k)) key.set(k, [1 + r.jit(0.22), 1 + r.jit(0.22), 1 + r.jit(0.22)]); const o = key.get(k); p.setXYZ(i, p.getX(i) * o[0], p.getY(i) * o[1] * 0.62, p.getZ(i) * o[2]); }
  g.deleteAttribute('uv'); g.computeVertexNormals();
  const n = g.attributes.normal;                                              // half facet, half round: worn river pebbles
  for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3(p.getX(i), p.getY(i) / 0.62, p.getZ(i)).normalize().multiplyScalar(0.55).add(new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i)).multiplyScalar(0.45)).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
export function mossGeometry() {
  const g0 = new THREE.IcosahedronGeometry(0.5, 1), q = g0.attributes.position, keep = [];
  for (let i = 0; i < q.count; i += 3) if (q.getY(i) + q.getY(i + 1) + q.getY(i + 2) > -0.45) for (let k = 0; k < 3; k++) keep.push(q.getX(i + k), q.getY(i + k), q.getZ(i + k));   // the underside is never seen
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(keep.slice(), 3)); const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).normalize(); n.setXYZ(i, v.x * 0.6, 0.55 + v.y * 0.6, v.z * 0.6); }
  return g;
}
// plants: vertex colour carries the plant's own colours; the instance colour only tints it
export function plantGeometry(parts) {
  const pos = [], nor = [], col = [], sway = [];
  const tri = (a, b, c, ca, cb, cc, na) => { for (const [v, k] of [[a, ca], [b, cb], [c, cc]]) { pos.push(v.x, v.y, v.z); col.push(k.r, k.g, k.b); nor.push(na.x, na.y, na.z); sway.push(v.y); } };
  for (const b of parts) {
    const d = new THREE.Vector3(Math.cos(b.a), 0, Math.sin(b.a)), side = new THREE.Vector3(-d.z, 0, d.x), N = b.segs || 3, root = new THREE.Color(b.root), tip = new THREE.Color(b.tip);
    const at = t => d.clone().multiplyScalar((b.r0 || 0) + b.reach * Math.pow(t, b.curve || 1.4)).add(new THREE.Vector3(b.ox || 0, (b.y0 || 0) + b.h * (t - (b.sag || 0) * t * t * t), b.oz || 0));
    const wd = t => b.w * (b.leaf ? Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) + 0.06 : 1 - Math.pow(t, 1.6) * 0.92);
    const na = new THREE.Vector3(d.x * 0.35, 1, d.z * 0.35).normalize();
    for (let i = 0; i < N; i++) { const t0 = i / N, t1 = (i + 1) / N, p0 = at(t0), p1 = at(t1), w0 = wd(t0), w1 = i === N - 1 ? 0 : wd(t1), c0 = root.clone().lerp(tip, Math.pow(t0, 0.7)), c1 = root.clone().lerp(tip, Math.pow(t1, 0.7));
      const a = p0.clone().addScaledVector(side, -w0), bq = p0.clone().addScaledVector(side, w0), c = p1.clone().addScaledVector(side, -w1), e = p1.clone().addScaledVector(side, w1);
      tri(a, bq, c, c0, c0, c1, na); if (w1 > 0) tri(c, bq, e, c1, c0, c1, na); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
export function plantKinds(seed) {
  const r = rng(seed), out = {};
  // 草丛: a tuft of narrow arching blades
  out.tuft = plantGeometry(Array.from({ length: 13 }, (_, i) => ({ a: i * 2.4 + r.jit(0.5), reach: r.range(0.18, 0.5), h: r.range(0.6, 1), w: r.range(0.02, 0.032), sag: r.range(0.1, 0.35), curve: 1.7, root: '#4f6a38', tip: r() < 0.25 ? '#a8ad6a' : '#86a560' })));
  // 车前草／蒲公英: a flat rosette of broad leaves — the plant of trodden ground — with two thin stalks
  out.rosette = plantGeometry([...Array.from({ length: 9 }, (_, i) => ({ a: i * 0.7 + r.jit(0.2), r0: 0.03, reach: r.range(0.34, 0.5), h: r.range(0.05, 0.16), w: r.range(0.085, 0.12), leaf: true, sag: 0.5, curve: 1, root: '#557040', tip: '#8aa862' })),
    ...[0.8, 3.6].map(a => ({ a, reach: 0.06, h: r.range(0.45, 0.65), w: 0.008, root: '#6a8a48', tip: '#b9b06a', segs: 2 })), ...[0.8, 3.6].map(a => ({ a, r0: 0.05, reach: 0.02, y0: 0.42, h: 0.2, w: 0.022, leaf: true, root: '#a89a58', tip: '#d8c86a', segs: 2 }))]);
  // 狗尾草／芒: long arching blades and nodding plumes
  out.tall = plantGeometry([...Array.from({ length: 9 }, (_, i) => ({ a: i * 2.4 + r.jit(0.4), reach: r.range(0.25, 0.6), h: r.range(0.55, 0.85), w: r.range(0.016, 0.026), sag: r.range(0.3, 0.55), curve: 1.9, segs: 4, root: '#536c3a', tip: '#9aae68' })),
    ...Array.from({ length: 4 }, (_, i) => ({ a: i * 1.7 + 0.4, reach: r.range(0.1, 0.3), h: r.range(0.8, 1), w: 0.006, sag: 0.12, curve: 2.2, segs: 3, root: '#6a8448', tip: '#bfb47c' })),
    ...Array.from({ length: 4 }, (_, i) => { const a = i * 1.7 + 0.4; return { a, r0: 0.08 + i * 0.03, reach: 0.12, y0: 0.72 + (i % 2) * 0.1, h: 0.2, w: 0.026, leaf: true, sag: 0.9, root: '#b9aa72', tip: '#e2d6a4', segs: 3 }; })]);
  // 鱼腥草／款冬: heart leaves held flat on short stems, in a low colony
  const broad = []; for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = r.range(0.05, 0.42), y = r.range(0.25, 0.85), ox = Math.cos(a) * d, oz = Math.sin(a) * d, b = r() * 6.28;
    broad.push({ a: b, ox, oz, reach: 0.02, h: y, w: 0.008, root: '#55703f', tip: '#6f8c50', segs: 1 }, { a: b, ox, oz, y0: y, r0: -0.09, reach: 0.3, h: r.range(-0.03, 0.06), w: r.range(0.12, 0.17), leaf: true, curve: 1, root: r() < 0.3 ? '#6a8a50' : '#587a48', tip: '#82a45e', segs: 3 }); }
  out.broad = plantGeometry(broad);
  return out;
}
export function leafGeometry() {   // one fallen leaf, creased along its midrib
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0.02, 0, 0.5, 0.05, 0, 0.05, 0.16, 0.3, -0.5, 0.02, 0, 0.05, 0.14, -0.3, 0.5, 0.05, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0.25, 0, 1, 0.25, 0, 1, 0.25, 0, 1, -0.25, 0, 1, -0.25, 0, 1, -0.25], 3)); return g;
}
// a puddle: a flat, uneven round, radius about 1
export function puddleGeometry(seed, n = 14) {
  const r = rng(seed), pos = [0, 0, 0], idx = [];
  for (let i = 0; i < n; i++) { const a = i / n * 6.283, k = .72 + .34 * r(); pos.push(Math.cos(a) * k, 0, Math.sin(a) * k); idx.push(0, 1 + (i + 1) % n, 1 + i); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(n + 1).fill([0, 1, 0]).flat(), 3)); g.setIndex(idx); return g;
}
