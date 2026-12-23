// A pond that mirrors a mountain (いもり池), in metres, y = 0 its water. The water itself is the map's; this is what lies and
// grows on it. Sizes [est]; js/nature-sight-models.js sets it on the map.
import * as THREE from 'three';
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, IDENTITY } from '../parts/pieces.js';
import { WaterInstances } from '../parts/water-bed.js';
import { putReeds, putLily } from '../parts/water-plants.js';

const F = IDENTITY;
// shore: the pond's outline [[x, z] …]; toward: the way the mountain's tip points, radians from +x to +z
const inside = (pts, x, z) => { let k = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [ax, az] = pts[j], [bx, bz] = pts[i]; if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) k = !k; } return k; };
const OVAL = Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2; return [Math.cos(a) * 24, Math.sin(a) * 18]; });
// Myoko's outline from the pond: the outer rim's two shoulders, then the central dome. [height, left, right]
const PEAK = [[0, -1, 1], [.18, -.8, .82], [.36, -.62, .6], [.5, -.5, .43], [.6, -.36, .34], [.74, -.24, .22], [.88, -.13, .12], [1, -.03, .03]];
defineAsset({ name: 'mirror-pond', label: '倒影池（芦苇、睡莲、木栈道、山影）', inputs: ['shore', 'toward'], budget: { triangles: 330000 },
  build({ shore = OVAL, toward = .85 }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), n = shore.length;
    const cx = shore.reduce((s, p) => s + p[0], 0) / n, cz = shore.reduce((s, p) => s + p[1], 0) / n;
    const dx = Math.cos(toward), dz = Math.sin(toward), along = p => (p[0] - cx) * dx + (p[1] - cz) * dz, reach = Math.max(...shore.map(along)), back = Math.min(...shore.map(along));
    const on = (i, t, k) => { const a = shore[i % n], b = shore[(i + 1) % n], x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; return { x: cx + (x - cx) * k, z: cz + (z - cz) * k }; };
    const group = new THREE.Group();
    // the mountain upside down on the water, broken across by the ripples: narrow strips, wider apart toward the tip
    const base = back + (reach - back) * .08, tall = (reach - back) * .74, wide = (reach - back) * .56, pos = [], col = [], nor = [], strips = 30;
    const high = { spring: [.86, .89, .93], summer: [.36, .46, .5], autumn: [.5, .38, .28], winter: [.88, .91, .95] }[ctx.season], low = { spring: [.045, .11, .05], summer: [.008, .045, .035], autumn: [.24, .1, .03], winter: [.2, .27, .33] }[ctx.season];
    const width = t => { let i = 1; while (PEAK[i][0] < t) i++; const [a, b] = [PEAK[i - 1], PEAK[i]], k = (t - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
    const put = (u, w, a, c) => { const x = cx + dx * u - dz * w, z = cz + dz * u + dx * w; pos.push(x, .3, z); nor.push(0, 1, 0); col.push(...c, inside(shore, cx + (x - cx) * 1.06, cz + (z - cz) * 1.06) ? a : 0); };
    for (let i = 0; i < strips; i++) {
      const t0 = i / strips, t1 = t0 + (1 - .5 * Math.max(0, t0 - .45)) / strips, shift = Math.sin(i * 2.3) * .035 * (.3 + t0) * wide, [l, m] = width((t0 + t1) / 2).map(e => e * (1 + r.jit(.05 + .16 * t0)));
      const snow = Math.min(1, Math.max(0, (t0 - .5) * 3.2 + r.jit(.12))), c = low.map((v, k) => (v + (high[k] - v) * snow) * r.range(.92, 1.08)), a = .94 - .16 * t0, cells = 12;
      for (let k = 0; k < cells; k++) {
        const f = q => (l + (m - l) * q) * wide + shift, q0 = k / cells, q1 = (k + 1) / cells, e = q => a * Math.min(1, Math.min(q, 1 - q) * 9);
        const A = [base + t0 * tall, f(q0), e(q0), c], B = [base + t0 * tall, f(q1), e(q1), c], D = [base + t1 * tall, f(q1), e(q1), c], E = [base + t1 * tall, f(q0), e(q0), c];
        for (const p of [A, D, E, A, B, D]) put(...p);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    const mirror = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, side: THREE.DoubleSide }));
    mirror.userData.mirror = true; mirror.receiveShadow = true; group.add(mirror);
    // plants keep to the rim and leave the mirror open
    const plants = new WaterInstances(ctx), open = p => { const u = (p.x - cx) * dx + (p.z - cz) * dz, w = -(p.x - cx) * dz + (p.z - cz) * dx, t = (u - base) / tall; if (t < 0 || t > 1) return true; const [l, m] = width(t); return w < l * wide * 1.05 || w > m * wide * 1.05; };
    const S = 2.4; // the plants are drawn this much larger, as the map's trees are
    const green = ctx.season === 'summer' ? { ...ctx, season: 'spring' } : ctx; // (short and leafy, before the plumes)
    const reedAt = q => putReeds(plants, green, r, { x: q.x / S, z: q.z / S, y: 0, h: 0 });
    for (let k = 0; k < Math.round(n * .8); k++) { const i = Math.floor(r() * n); for (let j = 0; j < 9; j++) reedAt(on(i, r(), r.range(.93, 1.05))); }
    if (ctx.season !== 'winter') for (let k = 0; k < 9; k++) {
      const i = Math.floor(r() * n), t = r(), d = r.range(.66, .86);
      for (let j = 0; j < 34; j++) { const q = on(i, t + r.jit(.5) * .5, d + r.jit(.07)); q.x += r.jit(1.4); q.z += r.jit(1.4); if (open(q)) putLily(plants, ctx, r, { x: q.x / S, z: q.z / S, y: .14, h: -1 }, r() < (ctx.season === 'summer' ? .2 : .04)); }
    }
    const bed = new THREE.Group(); plants.addTo(bed); bed.scale.setScalar(S); group.add(bed);
    // the boardwalk follows the near shore, on short posts, with a wider deck to look from
    const near = shore.map((p, i) => [Math.atan2((p[0] - cx) * dz - (p[1] - cz) * dx, along(p)), i]).filter(([a]) => Math.abs(a) < 1.15).sort((a, b) => a[0] - b[0]).map(([, i]) => on(i, 0, .95));
    for (let i = 1; i < near.length; i++) {
      const a = near[i - 1], b = near[i], l = Math.hypot(b.x - a.x, b.z - a.z), turn = -Math.atan2(b.z - a.z, b.x - a.x), planks = Math.max(1, Math.round(l / .5));
      for (let k = 0; k < planks; k++) { const t = (k + .5) / planks; P.box(at(F, a.x + (b.x - a.x) * t, .95, a.z + (b.z - a.z) * t, turn + r.jit(.02)), l / planks * .92, .16, i === Math.floor(near.length / 2) ? 4.6 : 2, tone(C.woodPale, r.range(.6, .85))); }
      for (const s of [-.9, .9]) { P.box(at(F, a.x + Math.sin(turn) * s, .2, a.z + Math.cos(turn) * s), .24, 1.5, .24, C.wood); }
    }
    const boards = new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true, roughness: .84 })); boards.castShadow = boards.receiveShadow = true; group.add(boards);
    group.scale.setScalar(ctx.unit); return group;
  } });
