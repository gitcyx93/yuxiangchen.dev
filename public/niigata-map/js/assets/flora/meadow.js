// Assets: the plants of a Niigata village's edges, as soft shapes (parts/soft.js): blades and leaves lit mostly by the
// mass they belong to, dark at the root and light at the tip, bending in ctx.wind by their height squared.
//   susuki      pampas grass: a fountain of long arching blades the year round, feathery pale plumes in autumn and winter
//   higanbana   red spider lilies along a bank: bare stalks and red flowers in autumn, a tuft of strap leaves otherwise
//   ajisai      a hydrangea bush: a dome of broad leaves, round flower heads from blue to pink in spring and summer
// Our own shapes. From the reference only the method (docs/art-baseline "草地"): one kind of plant varied by tone,
// not by changing species; many small things, each its own; the root holds and the tip gives.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Soft, place, V } from '../parts/soft.js';

const tone = (c, k) => [c[0] * k, c[1] * k, c[2] * k], mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function finish(ctx, S) { const m = new THREE.Mesh(S.geometry(), assetMaterial(ctx, { albedo: true, sway: true, side: THREE.DoubleSide, roughness: .95 })); m.castShadow = m.receiveShadow = true; m.scale.setScalar(ctx.unit); return m; }
const spot = (r, spread) => { const a = r() * 6.283, d = Math.sqrt(r()) * spread; return [Math.cos(a) * d, Math.sin(a) * d]; };
const SPREAD = (value, max = 8) => ({ label: '散开（米）', min: 0, max, step: .1, value });

defineAsset({ name: 'susuki', label: '芒草', params: { count: { label: '丛数', min: 1, max: 12, step: 1, value: 3 }, spread: SPREAD(1.4), height: { label: '高（米）', min: .8, max: 2.4, step: .1, value: 1.6 } }, budget: { triangles: 60000 },
  build({ count, spread, height }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft(), u = ctx.unit, plumes = ctx.season === 'autumn' || ctx.season === 'winter', dry = ctx.season === 'winter' ? .75 : ctx.season === 'autumn' ? .4 : 0;
    for (let i = 0; i < count; i++) { const [x, z] = count > 1 ? spot(r, spread) : [0, 0], y = ctx.heightAt(x * u, z * u) / u, h = height * (.75 + .5 * r()), k = .8 + .4 * r(); S.root = y;
      for (let b = 0; b < 90; b++) { const a = r() * 6.283, q = r(), len = h * (.45 + .75 * q * q + .2 * r()), d = .08 * Math.sqrt(r()), leaf = tone(mixc(mixc(C.leaf, C.leafPale, r()), C.plume, dry * (.6 + .4 * r())), k * (.8 + .4 * r()));
        S.blade(V(x + Math.cos(a) * d, y, z - Math.sin(a) * d), a, len, .028 + .014 * r(), { lean: .08 + .28 * r(), arch: .7 + 1.3 * r(), segs: 5, root: tone(leaf, .45), tip: tone(leaf, 1.25), own: .3 }); }
      if (plumes) for (let p = 0; p < 9; p++) { const a = r() * 6.283, sh = h * (1.05 + .3 * r()), lean = .1 + .18 * r(), top = V(x + Math.cos(a) * Math.sin(lean) * sh, y + Math.cos(lean) * sh, z - Math.sin(a) * Math.sin(lean) * sh), pc = tone(C.plume, .85 + .35 * r());
        S.tube([V(x, y, z), V(x + Math.cos(a) * Math.sin(lean) * sh * .45, y + sh * .5, z - Math.sin(a) * Math.sin(lean) * sh * .45), top], [.008, .006, .004], () => tone(C.plume, .6), 4);
        for (let f = 0; f < 9; f++) S.blade(V(top.x, top.y - .02 * f, top.z), a + (r() - .5) * .9, .26 + .14 * r(), .03, { lean: .5 + .3 * r(), arch: 1.1, segs: 3, root: tone(pc, .8), tip: tone(pc, 1.25), own: .5, taper: .8 }); } } // the plume: a one-sided feather of soft strands
    return finish(ctx, S); } });

defineAsset({ name: 'higanbana', label: '彼岸花', params: { count: { label: '株数', min: 1, max: 60, step: 1, value: 14 }, spread: SPREAD(1.2) }, budget: { triangles: 70000 },
  build({ count, spread }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft(), u = ctx.unit, bloom = ctx.season === 'autumn';
    for (let i = 0; i < count; i++) { const [x, z] = spot(r, spread), y = ctx.heightAt(x * u, z * u) / u, h = .34 + .2 * r(); S.root = y;
      if (!bloom) { for (let b = 0; b < 12; b++) { const c = tone(C.leaf, .8 + .5 * r()); S.blade(V(x, y, z), r() * 6.283, .24 + .18 * r(), .02, { lean: .3 + .4 * r(), arch: 1.2, segs: 3, root: tone(c, .5), tip: tone(c, 1.2) }); } continue; }
      const lx = (r() - .5) * .06, lz = (r() - .5) * .06, top = V(x + lx, y + h, z + lz), c = tone(C.spiderLily, .8 + .5 * r());
      S.tube([V(x, y, z), V(x + lx * .4, y + h * .5, z + lz * .4), top], [.007, .006, .005], () => tone(C.stem, .9), 4);
      for (let f = 0; f < 6; f++) { const a = f * 1.047 + r() * .4; // six florets round the stalk's head: narrow petals curling back, long stamens arcing up beyond them
        for (let p = 0; p < 4; p++) S.blade(top, a + (p - 1.5) * .22, .1 + .03 * r(), .014, { lean: .9, arch: -2.2, segs: 3, root: tone(c, .8), tip: tone(c, 1.2), own: .7, mass: V(0, 1, 0) });
        for (let s = 0; s < 2; s++) S.blade(top, a + (s - .5) * .3, .16 + .04 * r(), .004, { lean: 1.25, arch: -1.4, segs: 3, root: c, tip: tone(c, 1.5), own: .7, taper: 4 }); } }
    return finish(ctx, S); } });

defineAsset({ name: 'ajisai', label: '紫阳花', params: { size: { label: '大小（米）', min: .5, max: 2, step: .1, value: 1.1 }, pink: { label: '偏粉', min: 0, max: 1, step: .05, value: .3 } }, budget: { triangles: 30000 },
  build({ size, pink }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft(), u = ctx.unit, bloom = ctx.season === 'spring' || ctx.season === 'summer', y0 = ctx.heightAt(0, 0) / u, R = size * .5; S.root = y0;
    // a point on the bush's dome (wider than tall, a little lumpy), and the dome's outward direction there
    const dome = () => { const a = r() * 6.283, t = Math.acos(.05 + r() * .95), lump = .82 + .18 * Math.sin(a * 3 + t * 5), n = V(Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)); return { n, p: V(n.x * R * lump, y0 + R * .25 + n.y * R * .75 * lump, n.z * R * lump) }; };
    for (let i = 0; i < 4; i++) S.tube([V((r() - .5) * .1, y0, (r() - .5) * .1), V((r() - .5) * R, y0 + R * .6, (r() - .5) * R)], [.014, .006], () => tone(C.bark, 1.2), 4);
    for (let k = 0; k < 260 * size; k++) { const { n, p } = dome(), tip = V(n.x + (r() - .5) * .9, -.35 + (r() - .5) * .5, n.z + (r() - .5) * .9), c = tone(mixc(C.leaf, C.leafPale, r() * .6), (.6 + .5 * Math.max(0, n.y)) * (.8 + .4 * r())); // broad leaves, darker low in the bush
      S.leaf(p.addScaledVector(n, -.03 * r()), n.clone().add(V((r() - .5) * .5, .2, (r() - .5) * .5)).normalize(), tip, .14 + .05 * r(), .1 + .03 * r(), c, { mass: n, own: .3 }); }
    if (bloom) for (let k = 0; k < 7 + size * 9; k++) { const { n, p } = dome(), c = mixc(C.hydrangea, C.hydrangeaPink, Math.min(1, Math.max(0, pink + (r() - .5) * .6))), hr = .07 + .035 * r(); p.addScaledVector(n, hr * .6);
      S.ball(place(p.x, p.y, p.z, r() * 3), hr, hr * .8, hr, c, (x, y, z) => (.72 + .28 * Math.max(0, y)) * (.85 + .3 * Math.abs(Math.sin(x * 23 + y * 17 + z * 29)))); } // a head of many small florets: mottled, lit from above
    return finish(ctx, S); } });
