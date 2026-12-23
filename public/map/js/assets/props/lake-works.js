// What people have built round a mountain lake (大源太湖), in metres, y = 0 the water: a suspended footbridge and a small
// arch dam. Sizes [est]; js/nature-sight-models.js sets them on the map.
import * as THREE from 'three';
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, mixc, IDENTITY } from '../parts/pieces.js';

const F = IDENTITY, V = (x, y, z) => new THREE.Vector3(x, y, z);
function finish(ctx, P, roughness = .84) {
  const g = new THREE.Group(), m = new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true, roughness }));
  m.castShadow = m.receiveShadow = true; g.add(m); g.scale.setScalar(ctx.unit); return g;
}
// a straight bar between two points
const _q = new THREE.Quaternion(), _x = V(1, 0, 0), _one = V(1, 1, 1);
function bar(P, a, b, w, c) {
  const d = b.clone().sub(a), l = d.length(); if (l < 1e-4) return;
  P.box(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(.5), _q.setFromUnitVectors(_x, d.divideScalar(l)), _one), l, w, w, c);
}

// ---- 吊桥 ----  spans x, its deck `rise` above the water
defineAsset({ name: 'footbridge-suspended', label: '湖上吊桥', budget: { triangles: 9000 },
  params: { length: { label: '跨度（米）', min: 10, max: 40, step: 1, value: 24 }, rise: { label: '桥面高（米）', min: 1, max: 8, step: .1, value: 2.6 },
    tower: { label: '塔高出桥面（米）', min: 3, max: 9, step: .1, value: 5.6 } },
  build({ length: L, rise, tower }, ctx) {
    const P = new Pieces(), C = ctx.look.albedo, r = rng(ctx.seed), W = 1.05, half = L / 2, steel = tone(C.spot.concrete, .82), cable = tone(C.spot.concrete, .6);
    const deck = x => rise + .55 * (1 - (x / half) ** 2), sag = x => rise + 1.35 + (tower - 1.35) * (x / half) ** 2;
    const n = Math.round(L / .42);
    for (let i = 0; i < n; i++) { const x = -half + (i + .5) * L / n; P.box(at(F, x, deck(x), 0, r.jit(.01)), L / n * .93, .13, W * 2, tone(C.woodPale, r.range(.8, 1.12))); }
    const bays = Math.round(L / 1.5);
    for (const s of [-W, W]) {
      for (let i = 0; i < bays; i++) {
        const a = -half + i * L / bays, b = a + L / bays;
        bar(P, V(a, deck(a) - .16, s), V(b, deck(b) - .16, s), .2, C.wood);
        bar(P, V(a, deck(a) + 1, s), V(b, deck(b) + 1, s), .08, steel);
        bar(P, V(a, sag(a), s * 1.12), V(b, sag(b), s * 1.12), .17, cable);
        if (i) bar(P, V(a, deck(a) - .1, s), V(a, sag(a), s * 1.12), .07, cable);
      }
      for (const e of [-1, 1]) {
        P.box(at(F, e * half, (rise + tower) / 2 - .7, s * 1.12), .5, rise + tower + 1.7, .42, steel);
        bar(P, V(e * half, rise + tower, s * 1.12), V(e * (half + 5.5), rise - .2, s * 1.5), .17, cable);
        P.box(at(F, e * (half + 5.6), rise - .5, s * 1.5), 1.5, 1.5, 1.1, C.spot.concrete);
      }
    }
    for (const e of [-1, 1]) {
      for (const y of [rise + tower - .3, rise + 2.7]) P.box(at(F, e * half, y, 0), .36, .36, W * 2.3, steel);
      P.box(at(F, e * (half + 2.5), rise - .12, 0), 5, .3, W * 2, tone(C.woodPale, .9));
      P.box(at(F, e * (half + .4), rise / 2 - 1.1, 0), 1.9, rise + 1.6, W * 3.1, C.spot.concrete); // the abutment
    }
    return finish(ctx, P);
  } });

// ---- 小拱坝 ----  bows toward −z (upstream), its crest `freeboard` above the water
defineAsset({ name: 'arch-dam', label: '砌石小拱坝', budget: { triangles: 12000 },
  params: { length: { label: '坝长（米）', min: 6, max: 30, step: .5, value: 15 }, height: { label: '坝高（米）', min: 2, max: 14, step: .5, value: 7 } },
  build({ length: L, height: H }, ctx) {
    const P = new Pieces(), C = ctx.look.albedo.spot, r = rng(ctx.seed), R = L * .72, sweep = 2 * Math.asin(L / 2 / R), n = Math.round(L / .8), rows = Math.round(H / .75), top = .8;
    for (let i = 0; i < n; i++) {
      const a = (i + .5) / n * sweep - sweep / 2, spill = Math.abs(i + .5 - n / 2) < n * .16, w = R * sweep / n;
      const put = (y, out, sy, sz, c) => P.box(at(F, Math.sin(a) * (R - out), y, R * Math.cos(sweep / 2) - Math.cos(a) * (R - out), -a), w * .98, sy, sz, c);
      for (let j = 0; j < rows; j++) { if (spill && j === rows - 1) continue;
        const y = top - H + (j + .5) * H / rows, batter = (1 - j / rows) * .9; put(y, batter / 2 + r.jit(.05), H / rows * .95, 1 + batter, tone(mixc(C.concrete, C.stone, r()), r.range(.86, 1.06))); }
      if (!spill) put(top + .11, 0, .22, 1.5, C.stonePale);
      else { put(top - H / 2 - .3, .95, H - .9, .1, [.62, .7, .72]); if (i % 2) put(top + .3, 0, 1.1, .5, C.concrete); put(top + .92, 0, .2, 1.2, C.stonePale); }
      for (const z of [-.6, .6]) put(top + (spill ? 1.5 : .95), z, .08, .07, C.stoneShade);
    }
    return finish(ctx, P);
  } });

// ---- 湖色 ----  a deep mountain lake's emerald, laid thinly on the map's water and gone at the shore; shore: [[x, z] …]
defineAsset({ name: 'lake-emerald', label: '山湖的翠绿水色', inputs: ['shore'], budget: { triangles: 2000 },
  build({ shore = Array.from({ length: 20 }, (_, i) => [Math.cos(i * Math.PI / 10) * 20, Math.sin(i * Math.PI / 10) * 14]) }, ctx) {
    const n = shore.length, cx = shore.reduce((s, p) => s + p[0], 0) / n, cz = shore.reduce((s, p) => s + p[1], 0) / n, pos = [], col = [], nor = [];
    const c = { spring: [.03, .24, .16], summer: [.02, .2, .14], autumn: [.03, .17, .13], winter: [.05, .15, .15] }[ctx.season], RINGS = [[0, .72], [.55, .66], [.8, .45], [.97, 0]], r = rng(ctx.seed), deep = shore.map(() => r.range(.93, 1.03)); // (how far out the colour holds wanders a little)
    const put = (i, [k, a]) => { const p = shore[i % n]; if (k < .9) k *= deep[i % n]; pos.push(cx + (p[0] - cx) * k, .25, cz + (p[1] - cz) * k); nor.push(0, 1, 0); col.push(...c, a); };
    for (let q = 1; q < RINGS.length; q++) for (let i = 0; i < n; i++) { const [A, B] = [RINGS[q - 1], RINGS[q]]; put(i, A); put(i, B); put(i + 1, B); put(i, A); put(i + 1, B); put(i + 1, A); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: .7, side: THREE.DoubleSide })), group = new THREE.Group();
    m.receiveShadow = true; group.add(m); group.scale.setScalar(ctx.unit); return group;
  } });
