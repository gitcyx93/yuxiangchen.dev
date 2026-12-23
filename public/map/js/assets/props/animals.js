// Assets: the birds of Niigata's paddies, as small rounded models (parts/soft.js), in metres, the bird facing +x.
//   egret  a white egret (shirasagi) wading: an S of a neck, long dark legs, a yellow dagger of a bill
//   toki   a crested ibis, Sado's bird: white with a pink flush under the wings, a red face and legs, a long
//          down-curved dark bill, a shaggy crest; some stand, some feed with the bill down
//   duck   an aigamo duck, as kept in the paddies: brown and mottled, some with a dark green head
// Neck and head carry aSway (their height above the shoulders), so the material can let them nod a little (`nod`).
// Our own shapes: the art reference's animals are the game's meshes and stay there. From the reference only this is
// taken: small living things are many and small, and each a little different (docs/art-baseline "生动感").
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Soft, place, V } from '../parts/soft.js';

const tone = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
function finish(ctx, S) { const m = new THREE.Mesh(S.geometry(), assetMaterial(ctx, { albedo: true, nod: true, roughness: .9 })); m.castShadow = m.receiveShadow = true; m.scale.setScalar(ctx.unit); return m; }
const SIZE = { size: { label: '大小', min: .6, max: 1.6, step: .05, value: 1 } };
const flat = c => () => c, legs = (S, k, x, top, c, r, spread = .035) => { for (const s of [-1, 1]) { const fwd = (r() - .5) * .08 * k, knee = V(x + fwd * .5 - .015 * k, top * .5, s * spread * k), foot = V(x + fwd, 0, s * spread * k);
  S.tube([V(x, top, s * spread * k), knee, foot], [.011 * k, .008 * k, .007 * k], flat(c), 5); S.tube([foot, V(foot.x + .07 * k, .004, foot.z)], [.006 * k, .003 * k], flat(c), 4); } };

defineAsset({ name: 'egret', label: '白鹭', params: SIZE, budget: { triangles: 700 },
  build({ size: k }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft(), w = tone(C.feather, .94 + .1 * r()), reach = r(); // (reach: the neck drawn in, or stretched forward)
    S.root = 1e3; legs(S, k, 0, .4 * k, C.leg, r);
    S.ball(place(-.02 * k, .5 * k, 0, 0, 0, .28), .2 * k, .095 * k, .075 * k, w, (x, y) => .82 + .18 * Math.max(0, y)); // the body, shaded under
    S.ball(place(-.2 * k, .46 * k, 0, 0, 0, -.2), .1 * k, .035 * k, .045 * k, tone(w, .95)); // the tail
    S.root = .56 * k; // the neck: an S from the shoulders to the head
    const hx = (.2 + .14 * reach) * k, hy = (1.0 - .1 * reach) * k, neck = [V(.13 * k, .56 * k, 0), V(.2 * k, .68 * k, 0), V((.13 + .1 * reach) * k, .82 * k, 0), V((.12 + .13 * reach) * k, .93 * k, 0), V(hx, hy, 0)];
    S.tube(neck, [.04 * k, .028 * k, .022 * k, .02 * k, .022 * k], flat(w), 6);
    S.ball(place(hx + .02 * k, hy, 0), .045 * k, .028 * k, .026 * k, w);
    S.tube([V(hx + .05 * k, hy - .002 * k, 0), V(hx + .12 * k, hy - .012 * k, 0), V(hx + .2 * k, hy - .03 * k, 0)], [.014 * k, .009 * k, .002 * k], flat(C.beak), 5);
    S.ball(place(hx + .035 * k, hy + .008 * k, .02 * k), .006 * k, .006 * k, .006 * k, C.beakDark); S.ball(place(hx + .035 * k, hy + .008 * k, -.02 * k), .006 * k, .006 * k, .006 * k, C.beakDark);
    return finish(ctx, S); } });

defineAsset({ name: 'toki', label: '朱鹮', params: SIZE, budget: { triangles: 800 },
  build({ size: k }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft(), w = tone(C.feather, .96 + .08 * r()), dip = r() < .5 ? 1 : 0; // (some feed, bill to the ground)
    S.root = 1e3; legs(S, k, 0, .27 * k, C.tokiFace, r, .04);
    S.ball(place(0, .37 * k, 0, 0, 0, .12 - .25 * dip), .22 * k, .115 * k, .1 * k, w, (x, y) => y < -.2 ? 1 : .86 + .14 * Math.max(0, y));
    S.ball(place(-.02 * k, .34 * k, 0, 0, 0, .12 - .25 * dip), .19 * k, .08 * k, .104 * k, tone(C.tokiPink, .9 + .2 * r())); // the pink that shows under the folded wings
    S.ball(place(-.22 * k, .37 * k - .03 * k * dip + .06 * k * dip, 0, 0, 0, -.15 + .3 * dip), .1 * k, .035 * k, .06 * k, tone(w, .96));
    S.root = .4 * k;
    const hx = (.3 + .06 * dip) * k, hy = (.62 - .42 * dip) * k, mid = V((.22 + .08 * dip) * k, (.5 - .14 * dip) * k, 0);
    S.tube([V(.14 * k, .42 * k - .05 * k * dip, 0), mid, V(hx - .02 * k, hy, 0)], [.05 * k, .034 * k, .03 * k], flat(w), 6);
    S.ball(place(hx, hy, 0), .048 * k, .04 * k, .036 * k, w); S.ball(place(hx + .022 * k, hy - .004 * k, 0), .032 * k, .03 * k, .037 * k, C.tokiFace); // the bare red face
    for (let i = 0; i < 5; i++) S.blade(V(hx - .03 * k, hy + .02 * k, (i - 2) * .008 * k), Math.PI + (i - 2) * .22, (.09 + .04 * r()) * k, .018 * k, { lean: 1.25, arch: .5, segs: 2, root: w, tip: w, own: .8 }); // the crest
    const bd = dip ? -1.25 : -.45, bill = [V(hx + .045 * k, hy - .005 * k, 0)]; for (let i = 1; i <= 4; i++) { const a = bd - .16 * i * (dip ? .4 : 1), p = bill[i - 1]; bill.push(V(p.x + Math.cos(a) * .05 * k, p.y + Math.sin(a) * .05 * k, 0)); }
    S.tube(bill, [.014 * k, .012 * k, .009 * k, .007 * k, .004 * k], t => t > .85 ? C.tokiFace : C.beakDark, 5); // long, down-curved, red at the very tip
    S.ball(place(hx + .02 * k, hy + .012 * k, .033 * k), .006 * k, .006 * k, .005 * k, C.beakDark); S.ball(place(hx + .02 * k, hy + .012 * k, -.033 * k), .006 * k, .006 * k, .005 * k, C.beakDark);
    return finish(ctx, S); } });

defineAsset({ name: 'duck', label: '合鸭', params: SIZE, budget: { triangles: 500 },
  build({ size: k }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft(), b = tone(C.duck, .8 + .5 * r()), drake = r() < .5, turn = (r() - .5) * .8;
    S.root = 1e3; S.ball(place(0, .085 * k, 0, 0, 0, .02 + .08 * r()), .16 * k, .08 * k, .095 * k, b, (x, y, z) => .8 + .2 * Math.max(0, y) + .1 * Math.sin(x * 9 + z * 7)); // mottled, darker under
    S.ball(place(-.15 * k, .11 * k, 0, 0, 0, .5), .06 * k, .028 * k, .05 * k, tone(b, .8)); S.ball(place(.02 * k, .1 * k, 0), .13 * k, .05 * k, .1 * k, tone(b, .9));
    S.root = .12 * k; const hx = .15 * k, hy = .23 * k, hz = Math.sin(turn) * .03 * k;
    S.tube([V(.1 * k, .12 * k, 0), V(.13 * k, .18 * k, hz * .5), V(hx, hy, hz)], [.04 * k, .03 * k, .03 * k], t => drake ? (t > .45 ? C.duckHead : C.feather) : tone(b, .9), 6);
    S.ball(place(hx + .01 * k, hy + .005 * k, hz, turn), .042 * k, .036 * k, .034 * k, drake ? C.duckHead : tone(b, .75));
    S.ball(place(hx + .055 * k * Math.cos(turn), hy - .006 * k, hz - .055 * k * Math.sin(turn), turn), .034 * k, .011 * k, .02 * k, C.beak);
    return finish(ctx, S); } });
