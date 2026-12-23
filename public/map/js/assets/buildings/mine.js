// Assets: a mine's works (art3 sights 12-13: Sado Kinzan and the Kitazawa flotation plant were a cone and a few toy
// boxes; the library had nothing of a mine):
//   mine-portal   a mine's mouth (坑口) driven into a bank: a dressed-stone face round an arched mouth, the timber sets
//                 inside it going dark, a track of rails and sleepers coming out (宗太夫坑, 道遊坑)
//   headframe     a shaft's steel headframe (竪坑櫓, 大立竪坑): a lattice tower of four legs braced in panels, the two
//                 sheave wheels at its head, the back legs raking down toward the winding house, which stands behind
//   ore-terraces  a mill stepping down a hillside (選鉱場): level on level of concrete retaining walls with their dark
//                 open bays, the stubs of the columns that held the roofs, ivy over the ruins (北沢浮遊選鉱場)
//   thickener     a round concrete thickener (シックナー): a low ring wall, standing water inside, the central column and
//                 the bridge out to it (Kitazawa's is some 50 m across)
//   mine-cart     a length of track and a train of ore carts on it (トロッコ)
// In metres, on flat ground at y = 0, the front toward −z. Sizes and colours [est], after photographs as remembered;
// nothing measured. Colours are LOOK.albedo's (mineRock…, ironRed, concreteOld, ivy).
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, mixc, IDENTITY } from '../parts/pieces.js';
import { beam } from '../parts/castle.js';

const F = IDENTITY;
function finish(ctx, P, roughness = .85) {
  const g = new THREE.Group(), m = new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true, roughness }));
  m.castShadow = m.receiveShadow = true; g.add(m); g.scale.setScalar(ctx.unit); return g;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// ivy hanging from a kerb at height y: tufts of leaf, thick at the top and thinning to a few long trails
function drape(P, C, r, x, y, z, half, len, n) {
  const strand = Array.from({ length: 5 }, () => .35 + .65 * r());
  for (let i = 0; i < n; i++) { const u = r() * 2 - 1, reach = strand[Math.min(4, Math.floor((u + 1) * 2.5))] * (1 - .35 * u * u), t = r() ** 1.3 * reach, s = (.85 - .35 * t) * (.8 + .5 * r());
    leaf(P, x + u * half, y - t * len, z - .1 - .22 * r(), s, r, tone(mixc(C.ivy, C.leaf, .5 * r()), (.75 + .6 * r()) * (1 - .3 * t)), .25); }
}
// low scrub over a level's top
function scrub(P, C, r, x, y, z, hw, hd, n) { for (let i = 0; i < n; i++) { const t = r() * 6.283, q = Math.sqrt(r()); leaf(P, x + Math.cos(t) * q * hw, y + .25 + .35 * (1 - q) * r(), z + Math.sin(t) * q * hd, .7 + .5 * r(), r, tone(mixc(C.ivy, C.leaf, r() * .6), .8 + .5 * r()), 1.25); } }
// one ragged tuft, a bent diamond s across; up: 0 it faces out of the wall (−z), π/2 the sky
function leaf(P, x, y, z, s, r, c, up) {
  const m = at(F, x, y, z, r.jit(.5), up + r.jit(.25), r.jit(.8)), p = (a, b, d) => V(a * s, b * s, d * s).applyMatrix4(m), l = p(-.55, .1, .12), h = p(.05, .6, .1), q = p(.55, 0, .12), b = p(-.05, -.65, .05), o = p(0, 0, -.12);
  for (const [i, j] of [[l, h], [h, q], [q, b], [b, l]]) P.tri(o, i, j, c);
}
// a track along z from z0 to z1 at x: sleepers and two rails
function track(P, C, r, x, z0, z1, y = 0) {
  for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z += .7) P.box(at(F, x, y + .06, z, r.jit(.03)), 1.4, .12, .22, tone(C.woodPale, .7 + .3 * r()));
  for (const s of [-1, 1]) P.box(at(F, x + s * .38, y + .17, (z0 + z1) / 2), .08, .1, Math.abs(z1 - z0), C.iron);
}
// a bank (an earth slope) behind x ∈ ±w, from z0 at its foot up to `h` at z1, sides falling away: grass over rock
function bank(P, C, r, w, z0, z1, h) {
  const rows = 6, cols = 10, lump = Array.from({ length: (rows + 1) * (cols + 1) }, () => .9 + .2 * r()), p = (i, j) => { const u = i / cols * 2 - 1, t = j / rows, side = Math.max(0, Math.abs(u) - .55) / .45;
    return V(u * w * (1 + .25 * t), h * Math.sin(t * Math.PI / 2) * (1 - side * side) * lump[j * (cols + 1) + i], z0 + (z1 - z0) * t); };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = p(i, j), b = p(i + 1, j), c = p(i + 1, j + 1), d = p(i, j + 1), steep = j < 2;
    const col = tone(steep ? mixc(C.mineRock, C.stone, .5) : mixc(C.village.shrub, C.moss, .4), .85 + .3 * r());
    P.tri(a, d, b, col); P.tri(b, d, c, col); }
}

defineAsset({ name: 'mine-portal', label: '矿坑口（石砌拱口、木支架、轨道）', budget: { triangles: 5000 },
  params: { width: { label: '口宽（米）', min: 2.5, max: 8, step: .1, value: 4 }, bank: { label: '后面的土坡（0 无 / 1 有）', min: 0, max: 1, step: 1, value: 1 } },
  build({ width: w, bank: hasBank }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), hw = w / 2, h = w * .75 + hw, face = w * 2.6, fh = h + 1.6;
    if (hasBank) bank(P, C, r, face * .8, .3, 14, fh + 2.5);
    // the face: dressed stone in courses round the mouth, a coping on top, wing walls raking back
    for (let y = 0; y < fh; y += .55) for (let x = -face / 2; x < face / 2 - .01; x += 1.1) { const cx = x + .55 + (Math.round(y / .55) % 2 ? .3 : 0);
      if (Math.abs(cx) < hw + .4 && y < h + .25) continue; if (cx > face / 2) continue;
      P.box(at(F, cx, y + .27, 0, r.jit(.01)), 1.05, .5, .9, tone(mixc(C.stone, C.mineRockPale, .35), .8 + .35 * r())); }
    P.box(at(F, 0, fh + .15, .1), face + .3, .3, 1.2, tone(C.stonePale, .9));
    for (const s of [-1, 1]) P.box(at(F, s * (face / 2 + 1.4), fh * .3, 1.6, s * .5), 3.4, fh * .6, .8, tone(C.stone, .9));
    // the arch: voussoirs round the mouth, the mouth dark inside, its jambs
    const n = 11; for (let i = 0; i <= n; i++) { const a = Math.PI * i / n, x = Math.cos(a) * (hw + .3), y = h - hw + Math.sin(a) * (hw + .3);
      P.box(at(F, x, y, -.05, 0, 0, a - Math.PI / 2), .55, .7, 1, tone(C.stonePale, .85 + .25 * r())); }
    for (const s of [-1, 1]) P.box(at(F, s * (hw + .3), (h - hw) / 2, -.05), .6, h - hw, 1, tone(C.stonePale, .85));
    P.box(at(F, 0, (h - hw) / 2, .4), w, h - hw, .2, C.dark); for (let i = 0; i < 8; i++) { const a = Math.PI * (i + .5) / 8; P.box(at(F, Math.cos(a) * hw * .6, h - hw + Math.sin(a) * hw * .5, .45), hw * .5, hw * .6, .2, C.dark); }
    // the timber sets going in, each darker than the last
    for (let k = 0; k < 4; k++) { const z = 1 + k * 1.6, d = tone(C.woodPale, .9 - k * .2);
      for (const s of [-1, 1]) P.box(at(F, s * (hw - .2), (h - .5) / 2, z), .25, h - .5, .25, d); P.box(at(F, 0, h - .4, z), w - .2, .3, .3, d); }
    track(P, C, r, 0, 4, -8);
    return finish(ctx, P);
  } });

defineAsset({ name: 'headframe', label: '竖井井架（钢架、天轮、卷扬房）', budget: { triangles: 4000 },
  params: { height: { label: '高（米）', min: 10, max: 32, step: .5, value: 18 } },
  build({ height: H }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), steel = C.ironRed, a = 2.2 + r.jit(.06), top = 1.3, legs = []; // (no two towers splayed quite alike)
    // the tower: four legs drawn in toward the head, a girt and a pair of diagonals in each panel of each face
    const leg = (sx, sz, t) => V(sx * (a + (top - a) * t), H * t, sz * (a + (top - a) * t));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) legs.push([sx, sz]);
    for (const [sx, sz] of legs) beam(P, leg(sx, sz, 0), leg(sx, sz, 1), V(1, 0, 0), .35, .35, steel);
    const panels = Math.max(3, Math.round(H / 3.2));
    for (let k = 0; k <= panels; k++) { const t = k / panels; for (const [p, q] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) {
      beam(P, leg(...p, t), leg(...q, t), UPV, .2, .2, steel);
      if (k < panels) { const t2 = (k + 1) / panels; beam(P, leg(...p, t), leg(...q, t2), UPV, .12, .12, tone(steel, .85)); beam(P, leg(...q, t), leg(...p, t2), UPV, .12, .12, tone(steel, .85)); } } }
    // the head: a platform, two sheave wheels side by side, the ropes down the shaft
    P.box(at(F, 0, H + .15, 0), 2 * top + 1, .3, 2 * top + 1, tone(steel, .8));
    for (const s of [-1, 1]) { const cx = s * .8, cy = H + 1.9, R = 1.6;
      for (let i = 0; i < 16; i++) { const a0 = i / 16 * Math.PI * 2; P.box(at(F, cx, cy + Math.sin(a0) * R, Math.cos(a0) * R, 0, -a0), .22, .2, R * .42, tone(C.iron, 1.2)); }
      for (let i = 0; i < 4; i++) P.box(at(F, cx, cy, 0, 0, i / 4 * Math.PI), .12, .12, 2 * R, C.iron);
      P.box(at(F, cx, H + .8, 0), .2, 1.4, .3, tone(steel, .9)); beam(P, V(cx, cy, -R), V(cx, .5, -R), V(1, 0, 0), .05, .05, C.iron); }
    // the back legs, raking down to the ground behind (+z), and the winding house there
    for (const s of [-1, 1]) beam(P, V(s * top, H * .9, top), V(s * 1.6, 0, H * .55), V(1, 0, 0), .4, .4, steel);
    for (let k = 1; k < 4; k++) { const t = k / 4; beam(P, V(-1.6 + .3 * t, H * .9 * (1 - t), top + (H * .55 - top) * t), V(1.6 - .3 * t, H * .9 * (1 - t), top + (H * .55 - top) * t), V(0, 1, 0), .15, .15, tone(steel, .85)); }
    const wz = H * .55 + 5, ww = 7, wd = 6, wh = 5;
    P.box(at(F, 0, wh / 2, wz), ww, wh, wd, tone(C.concreteOld, 1)); P.box(at(F, 0, wh + .2, wz), ww + .5, .4, wd + .5, tone(C.concreteStain, 1.2));
    for (const s of [-1, 1]) P.box(at(F, s * ww / 4, wh * .62, wz - wd / 2 - .03), 1.2, 1.4, .06, C.dark);
    P.box(at(F, 0, wh * .3, wz - wd / 2 - .03), 1.8, wh * .6, .06, tone(C.dark, 2));
    // the collar at the shaft's mouth
    P.box(at(F, 0, .25, 0), 2 * a + 1.5, .5, 2 * a + 1.5, tone(C.concreteOld, .9));
    return finish(ctx, P, .7);
  } });
const UPV = V(0, 1, 0);

// the bays lit at night (Kitazawa's ruins are floodlit after dark), [x, y, z, width, height] on the front (−z), every
// other bay of each level, from the same sizes as the builder (its small sideways jitter left out)
export function terraceBays({ width: W, steps: N, rise: R, run: D }) {
  const out = [], z0 = -N * D / 2;
  for (let i = 0; i < N; i++) { const w = W * (1 - .05 * i), bays = Math.max(2, Math.round(w / 5.5)), bw = w / bays;
    for (let k = i % 2; k < bays; k += 2) out.push([-w / 2 + bw * (k + .5), i * R + R * .45, z0 + i * D - .5, bw * .55, R * .55]); }
  return out;
}
defineAsset({ name: 'ore-terraces', label: '选矿场阶梯（混凝土废墟、常春藤）', budget: { triangles: 8000 },
  params: { width: { label: '宽（米）', min: 16, max: 140, step: 1, value: 72 }, steps: { label: '层数', min: 2, max: 10, step: 1, value: 7 },
    rise: { label: '每层高（米）', min: 2.5, max: 9, step: .1, value: 5 }, run: { label: '每层进深（米）', min: 4, max: 16, step: .5, value: 8 },
    ivy: { label: '常春藤', min: 0, max: 1, step: .05, value: .55 } },
  build({ width: W, steps: N, rise: R, run: D, ivy }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), z0 = -N * D / 2, leaves = Math.min(26, Math.floor(1000 / (N * Math.max(2, W / 5.5) * Math.max(.2, ivy)))); // (leaves to a hanging: fewer on a longer mill)
    for (let i = 0; i < N; i++) { const w = W * (1 - .05 * i), y = i * R, z = z0 + i * D, x0 = (r() - .5) * W * .03;
      // the level's fill (seen as its top), its retaining wall's face with the dark bays, the wall's top kerb
      P.box(at(F, x0, (y + R) / 2, z + D / 2), w, y + R, D, tone(C.concreteOld, .75));
      P.box(at(F, x0, y + R / 2, z), w, R, .8, tone(C.concreteOld, .95 + .1 * r()));
      const bays = Math.max(2, Math.round(w / 5.5)), bw = w / bays;
      for (let k = 0; k < bays; k++) { const bx = x0 - w / 2 + bw * (k + .5); if (r() < .12) continue;
        P.box(at(F, bx, y + R * .45, z - .42), bw * .62, R * .62, .06, tone(C.dark, 1.5 + r()));
        P.box(at(F, bx + bw / 2, y + R / 2, z - .45), .5, R, .2, tone(C.concreteStain, 1.6)); // the pier between two bays, rain-stained
        if (r() < ivy) drape(P, C, r, bx + (r() - .5) * bw * .7, y + R + .2, z - .5, bw * (.3 + .4 * r()), R * (.35 + .55 * r()), leaves); }
      P.box(at(F, x0, y + R + .15, z + .2), w + .3, .3, 1.2, tone(C.concreteStain, 2.2));
      // stubs of the columns that once held each level's roof (none on the top level, none over the next level's wall),
      // and the scrub that has taken the level's top
      if (i < N - 1) for (let k = 0; k < bays; k += 2) { const cx = x0 - w / 2 + bw * (k + .5), ch = R * (.3 + .55 * r()); P.box(at(F, cx, y + R + ch / 2, z + D * .55), .7, ch, .7, tone(C.concreteOld, .9 + .15 * r())); }
      if (r() < .4 + ivy * .5) scrub(P, C, r, x0 + (r() - .5) * w * .5, y + R, z + D * .5, w * (.12 + .15 * r()), D * .3, leaves); }
    return finish(ctx, P, .9);
  } });

defineAsset({ name: 'thickener', label: '圆形浓缩池（混凝土）', budget: { triangles: 3000 },
  params: { radius: { label: '半径（米）', min: 5, max: 30, step: .5, value: 24 } },
  build({ radius: Rd }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), n = Math.max(24, Math.round(Rd * 2.4)), h = 2.2;
    for (let i = 0; i < n; i++) { const a = (i + .5) / n * Math.PI * 2, len = 2 * Math.PI * Rd / n + .05;
      P.box(at(F, Math.cos(a) * Rd, h / 2 + r.jit(.03), Math.sin(a) * Rd, -a + Math.PI / 2), len, h, .7, tone(C.concreteOld, .9 + .2 * r()));
      P.box(at(F, Math.cos(a) * Rd, h + .08, Math.sin(a) * Rd, -a + Math.PI / 2), len, .16, .9, tone(C.concreteStain, 2.2)); }
    // the water inside, a fan of faces just below the rim; grass at its edge
    const c0 = V(0, h * .6, 0); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2;
      P.tri(c0, V(Math.cos(b) * (Rd - .3), h * .6, Math.sin(b) * (Rd - .3)), V(Math.cos(a) * (Rd - .3), h * .6, Math.sin(a) * (Rd - .3)), tone(C.thickWater, .9 + .2 * r())); }
    P.box(at(F, 0, h * .6 + 1.5, 0), 2.4, 3, 2.4, tone(C.concreteOld, .95)); // the central column
    const bz = Rd / 2; P.box(at(F, 0, h + .6, -bz), 1.6, .5, Rd, tone(C.iron, 1.4)); // the bridge out to it
    for (const s of [-1, 1]) P.box(at(F, s * .8, h + 1.2, -bz), .1, .8, Rd, tone(C.ironRed, .9));
    return finish(ctx, P, .9);
  } });

defineAsset({ name: 'mine-cart', label: '矿车（轨道和一列车斗）', budget: { triangles: 1500 },
  params: { length: { label: '轨道长（米）', min: 4, max: 40, step: .5, value: 12 }, carts: { label: '车斗', min: 0, max: 6, step: 1, value: 3 } },
  build({ length: L, carts }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces();
    track(P, C, r, 0, -L / 2, L / 2);
    for (let i = 0; i < carts; i++) { const z = -L / 2 + 2 + i * 1.9; if (z > L / 2 - 1) break;
      P.box(at(F, 0, .75, z), 1.1, .8, 1.5, tone(C.iron, 1.4)); P.box(at(F, 0, 1.12, z), 1.15, .08, 1.55, tone(C.ironRed, .9));
      P.box(at(F, 0, 1.2, z), .9, .25, 1.3, tone(C.mineRockPale, .9 + .2 * r())); // ore heaped in it
      for (const s of [-1, 1]) for (const e of [-1, 1]) P.box(at(F, s * .45, .3, z + e * .5, 0, 0, Math.PI / 2), .4, .12, .4, C.iron); }
    return finish(ctx, P, .75);
  } });
