// Asset: a field of sunflowers (ひまわり畑), as Niigata's sightseeing fields are (津南ひまわり広場, 上堰潟公園): a dry field
// planted in straight rows, every head turned the same way.
//   spring   seedlings: a short stem and two pairs of leaves on the tilled rows
//   summer   in flower: a stem as tall as a person, broad leaves down it, one head a plant, all facing `facing`
//   autumn   reaped: the cut stalks' stubs stand in their rows
//   winter   the same stubs, under whatever snow the material lays on them (a map hides the field under deep snow)
// Our own shapes, soft ones (parts/soft.js): lit by the field's mass more than by each leaf, dark low and light high.
// A head is drawn two thirds larger than life (`head`, .25 m radius with its rays, where a field sunflower's is some .15)
// and turned `lift` up from level, so a row seen from above still shows its yellow: a model's emphasis, 编. A map that
// has to show a field's heads a few pixels across typifies them (fewer, larger: `head`, `row`, `along`, `height`; the
// leaves and the stem grow with `height`).
// A scene hands over `beds` (each four corners [x, z] in metres about the asset's origin, e.g. a map's own field
// plots); the stage builds one bed `width` by `depth`. rowsOf() is the rows' own lines, for whoever draws the same
// field from afar (js/season-things-layer.js: the mid form stands on the same rows).
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Soft, V } from '../parts/soft.js';

// the most plants one field builds (a bed too large for it is thinned evenly): the budget below is this many in flower
const MOST = 4200, PER_PLANT = 80;
const tone = (c, k) => [c[0] * k, c[1] * k, c[2] * k], mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
// A bed's rows: lines along its longer side, `row` metres apart, kept `inset` metres off its sides. → [{ a, b }]
export function rowsOf(quad, row, inset = 0) {
  const len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]), U = (len(quad[0], quad[1]) + len(quad[3], quad[2])) / 2, W = (len(quad[0], quad[3]) + len(quad[1], quad[2])) / 2;
  const longU = U >= W, L = longU ? U : W, across = longU ? W : U, out = [];
  if (L <= 2 * inset || across <= 2 * inset) return out;
  const at = (s, t) => longU ? lerp2(lerp2(quad[0], quad[1], s), lerp2(quad[3], quad[2], s), t) : lerp2(lerp2(quad[0], quad[3], s), lerp2(quad[1], quad[2], s), t);
  const n = Math.max(1, Math.floor((across - 2 * inset) / row)), first = (across - (n - 1) * row) / 2;
  for (let i = 0; i < n; i++) { const t = (first + i * row) / across; out.push({ a: at(inset / L, t), b: at(1 - inset / L, t) }); }
  return out;
}
// where the plants stand: along every row, one each `along` metres. → [[x, z], …] (before each plant's own jitter)
export function plantsOf(beds, row, along, inset = 0) {
  const out = [];
  for (const quad of beds) for (const { a, b } of rowsOf(quad, row, inset)) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.floor(l / along));
    for (let i = 0; i < n; i++) out.push(lerp2(a, b, (i + .5) / n)); }
  return out;
}

defineAsset({ name: 'sunflower-field', label: '向日葵田', inputs: ['beds'], budget: { triangles: MOST * PER_PLANT },
  params: { width: { label: '宽（米）', min: 3, max: 40, step: 1, value: 12 }, depth: { label: '深（米）', min: 3, max: 40, step: 1, value: 9 },
    row: { label: '行距（米）', min: .5, max: 1.4, step: .05, value: .7 }, along: { label: '株距（米）', min: .3, max: 1, step: .05, value: .4 },
    height: { label: '高（米）', min: 1.2, max: 2.4, step: .1, value: 1.7 }, facing: { label: '花朝向（度，北起顺时针）', min: 0, max: 360, step: 5, value: 115 },
    lift: { label: '花盘仰角（度）', min: 0, max: 80, step: 5, value: 50 },
    head: { label: '花盘半径（米，含花瓣）', min: .15, max: 1.4, step: .05, value: .25 } },
  build({ width, depth, row, along, height, facing, lift, head = .25, beds }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft(), u = ctx.unit, UP = V(0, 1, 0);
    const all = plantsOf(beds?.length ? beds : [[[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]]], row, along), keep = Math.min(1, MOST / Math.max(1, all.length));
    const az = facing * Math.PI / 180, up = lift * Math.PI / 180, big = height / 1.7; // (leaves and stems grow with the plant)
    for (const [px, pz] of all) { const lot = r(), gone = r(), jx = r.jit(.07), jz = r.jit(.07), own = r(), turn = r.jit(.22), nod = r.jit(.14), spin = r() * 6.283;
      if (lot >= keep || gone < .04) continue; // (thinned to the budget; and one in twenty-five did not come up)
      const x = px + jx, z = pz + jz, y = ctx.heightAt(x * u, z * u) / u, k = .82 + .36 * own; S.root = y;
      if (ctx.season === 'autumn' || ctx.season === 'winter') { // a stub, cut a hand or two above the ground, dry
        const h = .16 + .2 * own, c = tone(mixc(C.stubble, C.straw, own * .6), .8 + .4 * own);
        S.tube([V(x, y, z), V(x + jx * .3, y + h, z + jz * .3)], [.02, .017], t => tone(c, .7 + .5 * t), 4); continue; }
      const f = V(Math.sin(az + turn), 0, -Math.cos(az + turn)), leafC = () => tone(mixc(C.leaf, C.leafPale, .25 + .5 * r()), 1.35 * k);
      if (ctx.season === 'spring') { // a seedling: two pairs of leaves on a short stem
        const h = .2 + .14 * own; S.tube([V(x, y, z), V(x, y + h, z)], [.012, .008], () => tone(C.stem, 1.1), 4);
        for (let i = 0; i < 4; i++) { const a = spin + i * 1.571 + (i > 1 ? .785 : 0), out = V(Math.cos(a), 0, Math.sin(a)), at = V(x, y + h * (i > 1 ? 1 : .6), z);
          S.leaf(at, V(out.x * .3, 1, out.z * .3).normalize(), V(out.x, .25, out.z), .16 + .05 * r(), .1, leafC(), { mass: UP, own: .4, faceOut: true }); }
        continue; }
      // in flower
      const h = height * k, top = V(x + f.x * .09, y + h, z + f.z * .09);
      S.tube([V(x, y, z), V(x + f.x * .02, y + h * .55, z + f.z * .02), top], [.024 * big, .02 * big, .014 * big], t => tone(C.stem, .8 + .5 * t), 4);
      for (let i = 0; i < 6; i++) { const a = spin + i * 2.399, out = V(Math.cos(a), 0, Math.sin(a)), at = V(x + out.x * .02, y + h * (.2 + .11 * i + .04 * r()), z + out.z * .02), s = 1.1 - .07 * i;
        S.leaf(at, V(out.x * .45, 1, out.z * .45).normalize(), V(out.x, -.35, out.z), (.3 + .08 * r()) * s * big, (.24 + .05 * r()) * s * big, tone(leafC(), .7 + .07 * i), { mass: UP, own: .35, faceOut: true }); }
      // the head: the rays a jagged disc, the seed disc before it, the green cup behind
      const n = V(f.x * Math.cos(up + nod), Math.sin(up + nod), f.z * Math.cos(up + nod)).normalize(), e1 = V(-f.z, 0, f.x), e2 = new THREE.Vector3().crossVectors(n, e1).normalize(), lit = n.clone().multiplyScalar(.55).addScaledVector(UP, .45).normalize();
      const R = head * (.85 + .3 * r()), d = R / .25, c0 = top.clone().addScaledVector(n, .03 * d), ray = tone(mixc(C.sunflowerRay, C.sunflowerRayDeep, r() * .5), .92 + .16 * r());
      const rim = (radius, a, off) => c0.clone().addScaledVector(e1, Math.cos(a) * radius).addScaledVector(e2, Math.sin(a) * radius).addScaledVector(n, off);
      // (the rays: a full disc with a scalloped rim, so a head is a yellow round from any distance and not a spiked star)
      const RAYS = 12, mid = c0.clone().addScaledVector(n, .004 * d); for (let i = 0; i < RAYS * 2; i++) { const a0 = spin + i / (RAYS * 2) * 6.283, a1 = spin + (i + 1) / (RAYS * 2) * 6.283, r0 = i % 2 ? R : R * .78, r1 = i % 2 ? R * .78 : R;
        S.put(mid, lit, tone(ray, .82)); S.put(rim(r0, a0, -.012 * d), lit, ray); S.put(rim(r1, a1, -.012 * d), lit, ray); }
      for (let i = 0; i < 7; i++) { const a0 = i / 7 * 6.283, a1 = (i + 1) / 7 * 6.283; S.put(c0.clone().addScaledVector(n, .014 * d), lit, tone(C.sunflowerDisc, 1.25)); S.put(rim(R * .44, a0, .006 * d), lit, C.sunflowerDisc); S.put(rim(R * .44, a1, .006 * d), lit, C.sunflowerDisc);
        S.put(rim(R * .62, a1, -.02 * d), UP, tone(C.stem, .8)); S.put(rim(R * .62, a0, -.02 * d), UP, tone(C.stem, .8)); S.put(top.clone().addScaledVector(n, -.05 * d), UP, tone(C.stem, .6)); } }
    const m = new THREE.Mesh(S.geometry(), assetMaterial(ctx, { albedo: true, sway: true, side: THREE.DoubleSide, roughness: .9 })); m.castShadow = m.receiveShadow = true; m.scale.setScalar(ctx.unit); return m; } });
