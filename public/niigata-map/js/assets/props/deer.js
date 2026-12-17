// A sika deer (ニホンジカ) as kept in the deer park of Yahiko shrine (彌彦神社 鹿苑: kept for the deer of the Man'yōshū's
// Yahiko poem — yahiko-jinjya.or.jp, 境内を巡る 鹿苑), soft-bodied like the other living things (parts/soft.js), facing +x,
// about 1.5 m long and 0.9 m at the shoulder (a sika doe; a stag a little larger, with antlers) [est: the species'
// usual size]. In summer the coat is red-brown with white dapples, in winter grey-brown and plain; the rump white.
// pose: 0 standing, head up · 1 grazing, head down · 2 lying, legs folded. The head nods now and then (look.js nod).
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Soft, place, V } from '../parts/soft.js';
import { tone, mixc } from '../parts/pieces.js';

defineAsset({
  name: 'deer', label: '鹿（鹿苑的梅花鹿）',
  params: { stag: { label: '公鹿（0 母，1 公）', min: 0, max: 1, step: 1, value: 0 }, pose: { label: '姿势（0 站 1 低头吃草 2 卧）', min: 0, max: 2, step: 1, value: 0 } },
  budget: { triangles: 3200 },
  build({ stag, pose }, ctx) {
    const r = rng(ctx.seed), D = ctx.look.albedo.deer, S = new Soft(), k = (stag ? 1.12 : 1) * r.range(.94, 1.04), winter = ctx.season === 'winter';
    const coat = tone(winter ? D.winter : mixc(D.summer, D.winter, ctx.season === 'autumn' ? .45 : 0), r.range(.9, 1.1)), belly = mixc(coat, D.belly, .6);
    const lie = pose === 2, down = pose === 1, leg = lie ? 0 : .52 * k, y0 = lie ? .3 * k : leg + .2 * k;
    const shade = (x, y) => .82 + .18 * y;
    S.root = 1e3; // (the body does not sway)
    // the body: a long barrel, a deeper chest, the haunch; the belly paler
    S.ball(place(0, y0 + .05 * k, 0), .5 * k, .2 * k, .19 * k, coat, shade);
    S.ball(place(.26 * k, y0 + .07 * k, 0), .26 * k, .23 * k, .2 * k, coat, shade);
    S.ball(place(-.3 * k, y0 + .08 * k, 0), .24 * k, .22 * k, .2 * k, coat, shade);
    S.ball(place(0, y0 - .08 * k, 0), .4 * k, .1 * k, .15 * k, belly);
    S.ball(place(-.5 * k, y0 + .06 * k, 0), .06 * k, .14 * k, .15 * k, D.rump); // the white rump and the short tail
    S.ball(place(-.54 * k, y0 + .16 * k, 0, 0, 0, .5), .07 * k, .04 * k, .04 * k, D.rump);
    if (!winter && ctx.season !== 'autumn') for (let i = 0; i < 12; i++) { const a = r.range(-.35, .3) * k, s = r() < .5 ? -1 : 1; // the dapples along the back and flanks
      S.ball(place(a, y0 + r.range(.05, .17) * k, s * .175 * k * Math.sqrt(1 - (a / (.52 * k)) ** 2)), .03 * k, .022 * k, .012 * k, D.dapple); }
    // the legs: four thin tubes, the hocks bent back; folded under the body when lying
    for (const [x, s] of [[.3, -1], [.3, 1], [-.3, -1], [-.3, 1]]) {
      const hx = x * k, z = s * .1 * k, back = x < 0;
      if (lie) S.tube([V(hx, y0 - .1 * k, z), V(hx + (back ? .12 : .18) * k, .08 * k, z * 1.3), V(hx + (back ? .3 : .38) * k, .05 * k, z * 1.1)], [.05 * k, .04 * k, .03 * k], () => coat, 5);
      else S.tube([V(hx, y0 - .05 * k, z), V(hx + (back ? -.06 : .02) * k, leg * .55, z), V(hx + (back ? .02 : 0) * k, .03, z)], [.055 * k, .035 * k, .025 * k], t => mixc(coat, D.nose, t > .9 ? .8 : 0), 5);
    }
    // the neck and head: up and forward, or down to the grass; the head nods (aSway above the shoulders)
    const sh = V(.36 * k, y0 + .12 * k, 0), head = down ? V(.62 * k, .2 * k, r.range(-.08, .08)) : V(.58 * k, y0 + .48 * k, 0);
    S.tube([sh, V((sh.x + head.x) / 2 + .03 * k, (sh.y + head.y) / 2 + (down ? .06 : .02) * k, head.z / 2), head], [.12 * k, .085 * k, .065 * k], () => coat, 6);
    S.root = sh.y;
    const dir = down ? -.9 : -.25, hm = place(head.x, head.y, head.z, 0, 0, dir);
    S.ball(hm.clone().multiply(place(.06 * k, 0, 0)), .13 * k, .075 * k, .07 * k, coat);
    S.ball(hm.clone().multiply(place(.18 * k, -.015 * k, 0)), .06 * k, .045 * k, .045 * k, tone(coat, .85));
    S.ball(hm.clone().multiply(place(.235 * k, -.02 * k, 0)), .025 * k, .022 * k, .028 * k, D.nose);
    for (const s of [-1, 1]) {
      S.ball(hm.clone().multiply(place(-.02 * k, .07 * k, s * .07 * k, s * .5, 0, .4)), .07 * k, .035 * k, .02 * k, coat); // the ears
      S.ball(hm.clone().multiply(place(.07 * k, .025 * k, s * .055 * k)), .015 * k, .015 * k, .012 * k, D.nose);           // the eyes
      if (stag && !(ctx.season === 'spring')) { const p = new THREE.Vector3(.0, .06 * k, s * .04 * k).applyMatrix4(hm), up = V(-.12 * k, .32 * k, s * .12 * k); // antlers: a beam back and up, three tines (cast in spring)
        const a = [p, p.clone().add(up.clone().multiplyScalar(.5)), p.clone().add(up)]; S.tube(a, [.022 * k, .016 * k, .008 * k], () => D.antler, 4);
        for (const [f, dx, dy] of [[.25, .1, .05], [.6, .09, .08]]) { const b = p.clone().add(up.clone().multiplyScalar(f)); S.tube([b, b.clone().add(V(dx * k, dy * k, 0))], [.012 * k, .005 * k], () => D.antler, 4); } }
    }
    const g = new THREE.Group(), m = new THREE.Mesh(S.geometry(), assetMaterial(ctx, { albedo: true, nod: true, roughness: .9 }));
    m.castShadow = m.receiveShadow = true; g.add(m); g.scale.setScalar(ctx.unit); return g;
  },
});
