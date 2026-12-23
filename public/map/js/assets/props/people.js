// Assets: the people of a place and the small things they work at, as the art reference's living things are made
// (docs/art-baseline "生动感", parts/soft.js): rounded shapes, small, each a little different, standing where they are
// and doing one small thing over and over (the material's `nod`: the upper body dips forward now and then, as a vendor
// bows to a customer, stirs a pot or turns a skewer). Nobody walks. In metres, facing +x, the feet at the origin.
//   person      a villager, a vendor, a tourist or a child: outfit, pose (standing, bent to work, sitting)
//   chaya-bench a teahouse bench under red felt with a red parasol (縁台・緋毛氈・野点傘)
//   fish-grill  char-grilled fish on skewers stood round a fire pit (イワナの塩焼き), smoke above
//   stall       a small stall with a cloth awning: a counter, baskets of goods, dried persimmons hung in autumn
//   yatai       a ramen cart (屋台): a wooden counter on two wheels under a small roof, a noren across the front, red
//               paper lanterns that glow, a steaming pot, red stools; after the way the reference library makes its ramen
//               shop read warm (japanese-miniature-scenes 'snowy-ramen': light from inside, red lanterns, steam, a menu
//               board): only the method, none of its code or models (it has no licence; Issue #86)
//   cat         a cat sitting in a yard, ginger, white or grey, now and then dipping its head
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Soft, place, V } from '../parts/soft.js';
import { Pieces, at, tone, mixc, IDENTITY } from '../parts/pieces.js';

function finish(ctx, S, P = null) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(S.geometry(), assetMaterial(ctx, { albedo: true, nod: true, roughness: .9 })); m.castShadow = m.receiveShadow = true; g.add(m);
  if (P) { const b = new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true, roughness: .9 })); b.castShadow = b.receiveShadow = true; g.add(b); }
  g.scale.setScalar(ctx.unit); return g;
}
const OUTFITS = ['村民', '摊主', '游客', '孩子'];

// One person, 1.6 m (a child 1.1), facing +x. The body is a few soft balls and tubes: legs, a robe or a jacket, arms,
// a round head with hair; a vendor has a headband, some villagers a straw hat. aSway: height above the waist, so the
// upper body bows (look.js nod).
export function person(S, C, r, { outfit = 0, pose = 0, k = 1 } = {}) {
  const child = outfit === 3, h = (child ? 1.1 : 1.6 + (r() - .5) * .12) * k, waist = h * (pose === 2 ? .28 : .42), bend = pose === 1 ? .45 : 0; // (toy proportions: short legs, a big head)
  const clothes = [[C.indigo, C.indigoPale], [C.happi, C.indigo], [r.pick([C.jacketRed, C.jacketYellow, C.jacketGreen]), C.jeans], [r.pick([C.jacketYellow, C.jacketRed]), C.indigoPale]][outfit];
  const top = tone(clothes[0], .85 + .3 * r()), low = tone(clothes[1], .85 + .3 * r()), skin = tone(C.skin, .85 + .3 * r());
  S.root = 1e3; // legs: straight when standing, folded forward when sitting
  for (const s of [-1, 1]) {
    if (pose === 2) S.tube([V(0, waist, s * .08 * k), V(.28 * k, waist, s * .09 * k), V(.3 * k, .02, s * .09 * k)], [.06 * k, .055 * k, .05 * k], () => low, 6);
    else S.tube([V(0, waist, s * .08 * k), V(.02 * k, waist * .5, s * .085 * k), V(0, .03, s * .085 * k)], [.095 * k, .085 * k, .075 * k], () => outfit === 0 ? top : low, 6);
    S.ball(place(pose === 2 ? .34 * k : .05 * k, .035, s * .09 * k), .1 * k, .045 * k, .06 * k, C.hair); // shoes
  }
  S.root = waist; // the body from the waist up, leaning forward by `bend`
  const up = V(Math.sin(bend), Math.cos(bend), 0), chestH = h * (child ? .32 : .3), chest = V(up.x * chestH * .55, waist + up.y * chestH * .55, 0);
  if (outfit === 0 && pose !== 2) S.ball(place(0, waist * .62, 0), .24 * k, waist * .62, .2 * k, top, (x, y) => .85 + .15 * y); // the robe's skirt
  S.ball(place(chest.x, chest.y, 0, 0, 0, -bend), .22 * k, chestH * .72, .2 * k, top, (x, y) => .82 + .18 * Math.max(0, y));
  const sh = V(up.x * chestH, waist + up.y * chestH, 0); // shoulders
  for (const s of [-1, 1]) { const hand = pose === 1 ? V(sh.x + .3 * k, sh.y - .25 * k, s * .14 * k) : pose === 2 ? V(.25 * k, waist + .12 * k, s * .14 * k) : V(sh.x + .04 * k, sh.y - .5 * k, s * .2 * k);
    S.tube([V(sh.x, sh.y - .05 * k, s * .2 * k), hand], [.07 * k, .055 * k], () => top, 5); S.ball(place(hand.x, hand.y, hand.z), .05 * k, .055 * k, .05 * k, skin); }
  const hr = (child ? .15 : .145) * k, head = V(sh.x + up.x * .16 * k, sh.y + hr * 1.05, 0);
  S.ball(place(head.x, head.y, 0), hr, hr * 1.12, hr * .95, skin);
  S.ball(place(head.x - hr * .25, head.y + hr * .3, 0), hr * .92, hr * .82, hr * 1.02, C.hair); // hair over the crown and the back of the head
  if (outfit === 1) S.ball(place(head.x - .01 * k, head.y + .05 * k, 0), hr * 1.08, hr * .22, hr * 1.08, C.headband); // the headband (hachimaki)
  else if (outfit === 0 && r() < .4) S.ball(place(head.x, head.y + hr * 1.05, 0), hr * 2.1, hr * .4, hr * 2.1, tone(C.straw, .9 + .2 * r()), (x, y) => .8 + .2 * y); // a straw hat
  else if (outfit === 2 && r() < .5) S.ball(place(-.13 * k, sh.y - .15 * k, 0), .1 * k, .17 * k, .14 * k, tone(C.jacketGreen, .6)); // a rucksack
}

defineAsset({
  name: 'person', label: '人（村民、摊主、游客、孩子）',
  params: { outfit: { label: '身份（0 村民 1 摊主 2 游客 3 孩子）', min: 0, max: 3, step: 1, value: 1 }, pose: { label: '姿势（0 站 1 弯腰干活 2 坐）', min: 0, max: 2, step: 1, value: 0 }, size: { label: '大小', min: .8, max: 1.2, step: .05, value: 1 } },
  budget: { triangles: 2400 },
  build({ outfit, pose, size }, ctx) { const r = rng(ctx.seed), S = new Soft(); person(S, ctx.look.albedo, r, { outfit, pose, k: size }); return finish(ctx, S); },
});
export { OUTFITS };

defineAsset({
  name: 'chaya-bench', label: '茶屋长凳（红毡、红伞）',
  params: { length: { label: '长（米）', min: 1.2, max: 3, step: .1, value: 1.8 }, parasol: { label: '红伞', min: 0, max: 1, step: 1, value: 1 } },
  budget: { triangles: 3000 },
  build({ length: L, parasol }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), F = IDENTITY;
    for (const x of [-L / 2 + .1, L / 2 - .1]) for (const z of [-.25, .25]) P.box(at(F, x + r.jit(.02), .2, z, r.jit(.1)), .07, .4, .07, tone(C.wood, 1 + .3 * r()));
    P.box(at(F, 0, .42, 0), L, .05, .62, tone(C.woodPale, .7)); P.box(at(F, 0, .455, 0, 0, (r() - .5) * .02), L - .02, .02, .64, C.felt); // the red felt
    for (const s of [-1, 1]) P.box(at(F, 0, .38, s * .33, 0, s * .9), L - .04, .02, .1, tone(C.felt, .85)); // its edges hanging down
    if (parasol) { S.root = 1e3; S.tube([V(.1, 0, .5), V(.1, 2.1, .5)], [.025, .02], () => tone(C.woodPale, .8), 5);
      S.ball(place(.1, 2.15, .5), 1.1, .22, 1.1, C.felt, (x, y) => y > 0 ? .9 + .1 * y : .55); }
    return finish(ctx, S, P);
  },
});

defineAsset({
  name: 'fish-grill', label: '烤鱼（围火插串）',
  params: { fish: { label: '串数', min: 4, max: 16, step: 1, value: 10 } },
  budget: { triangles: 4000 },
  build({ fish }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), F = IDENTITY;
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + r.jit(.08); P.box(at(F, Math.cos(a) * .55, .1, Math.sin(a) * .55, -a), .22, .2, .2, tone(C.stone, .8 + .4 * r())); } // a ring of stones
    P.box(at(F, 0, .05, 0), .8, .08, .8, C.ash); for (let i = 0; i < 6; i++) P.box(at(F, (r() - .5) * .4, .12, (r() - .5) * .4, r() * 3), .08, .06, .3, C.ember); // embers
    S.root = 1e3; for (let i = 0; i < fish; i++) { const a = i / fish * 6.283, x = Math.cos(a) * .42, z = Math.sin(a) * .42, lean = -.35;
      const foot = V(x * 1.15, 0, z * 1.15), tip = V(x * .75, .55, z * .75); S.tube([foot, tip], [.008, .006], () => tone(C.woodPale, .8), 3);
      S.ball(place(x * .82, .45, z * .82, -a, 0, Math.PI / 2 + lean), .1, .028, .02, tone(C.fish, .8 + .3 * r()), (bx, by) => .7 + .3 * Math.max(0, by)); }
    return finish(ctx, S, P);
  },
});

defineAsset({
  name: 'stall', label: '小摊（布棚、货篮、柿串）',
  params: { length: { label: '长（米）', min: 1.5, max: 4, step: .1, value: 2.4 } },
  budget: { triangles: 8000 },
  build({ length: L }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), F = IDENTITY, autumn = ctx.season === 'autumn' || ctx.season === 'winter';
    P.box(at(F, r.jit(.02), .4, 0, r.jit(.02)), L, .8, .7, tone(C.wood, 1.2)); P.box(at(F, 0, .82, 0), L + .08, .05, .78, tone(C.woodPale, .6));
    for (const x of [-L / 2, L / 2]) for (const z of [-.4, .4]) P.box(at(F, x, 1.1, z), .06, 2.2, .06, tone(C.wood, 1));
    for (let i = 0; i < 6; i++) P.box(at(F, 0, 2.18 - .02 * i, -.42 + .17 * i, 0, -.12), L + .3, .03, .18, tone(C.awning, i % 2 ? .82 : 1)); // the cloth awning in two tones
    S.root = 1e3; const n = Math.round(L / .5);
    for (let i = 0; i < n; i++) { const x = -L / 2 + .25 + i * (L - .5) / Math.max(1, n - 1); S.ball(place(x, .9, -.15), .18, .07, .14, tone(C.straw, .8 + .2 * r()));
      const goods = r.pick([C.persimmon, C.jacketGreen, C.woodPale, C.fish]); for (let j = 0; j < 4; j++) S.ball(place(x + (r() - .5) * .18, .97, -.15 + (r() - .5) * .14), .045, .04, .045, tone(goods, .8 + .4 * r())); }
    if (autumn) for (let i = 0; i < Math.round(L / .25); i++) { const x = -L / 2 + .15 + i * .25; S.tube([V(x, 2.05, .35), V(x, 1.45, .35)], [.006, .006], () => C.straw, 3);
      for (let j = 0; j < 5; j++) S.ball(place(x, 1.95 - j * .11, .35), .035, .045, .035, tone(C.persimmon, .7 + .3 * r())); }
    return finish(ctx, S, P);
  },
});

defineAsset({
  name: 'cat', label: '猫（坐着）',
  params: { coat: { label: '毛色（0 橘 1 白 2 灰）', min: 0, max: 2, step: 1, value: 0 } },
  budget: { triangles: 1200 },
  build({ coat }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft(), fur = tone([C.catGinger, C.catWhite, C.catGrey][coat], .9 + .2 * r()), k = .9 + .2 * r();
    S.root = 1e3;
    S.ball(place(0, .13 * k, 0, 0, 0, .35), .13 * k, .16 * k, .11 * k, fur, (x, y) => .85 + .15 * y);            // the sitting body
    for (const s of [-1, 1]) S.ball(place(.1 * k, .03 * k, s * .05 * k), .05 * k, .03 * k, .035 * k, fur);    // front paws
    S.tube([V(-.1 * k, .04 * k, 0), V(-.17 * k, .03 * k, .08 * k), V(-.12 * k, .02 * k, .16 * k), V(-.02 * k, .02 * k, .17 * k)], [.03 * k, .028 * k, .025 * k, .02 * k], () => tone(fur, .9), 5); // the tail curled round
    S.root = .26 * k; // the head, which dips (look.js nod)
    S.ball(place(.06 * k, .33 * k, 0), .085 * k, .075 * k, .09 * k, fur);
    for (const s of [-1, 1]) { S.ball(place(.04 * k, .41 * k, s * .05 * k, 0, s * .3, 0), .025 * k, .04 * k, .02 * k, fur); // ears
      S.ball(place(.14 * k, .345 * k, s * .03 * k), .01 * k, .012 * k, .01 * k, C.dark); } // eyes
    return finish(ctx, S);
  },
});

defineAsset({
  name: 'yatai', label: '拉面屋台',
  params: { length: { label: '长（米）', min: 1.6, max: 3, step: .1, value: 2.2 }, stools: { label: '圆凳', min: 0, max: 5, step: 1, value: 3 } },
  budget: { triangles: 9000 },
  build({ length: L, stools }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), S = new Soft(), F = IDENTITY, hl = L / 2, front = .55;
    // the cart: a box of boards on two big wheels, a counter overhanging the front (+x), a shelf of bowls behind it
    P.box(at(F, 0, .65, r.jit(.01)), .9, .9, L, tone(C.wood, 1.25)); for (let i = 0; i < 6; i++) P.box(at(F, .46, .3 + i * .14, 0), .02, .02, L, tone(C.wood, .8));
    P.box(at(F, .25, 1.12, 0), front + .45, .06, L + .1, tone(C.woodPale, .75)); // the counter
    for (const s of [-1, 1]) { S.root = 1e3; S.ball(place(-.1, .42, s * (hl + .06), 0, Math.PI / 2), .42, .42, .05, tone(C.wood, .7)); S.ball(place(-.1, .42, s * (hl + .1)), .07, .07, .07, tone(C.dark, 3)); } // wheels
    for (const x of [-.4, .5]) for (const z of [-hl + .05, hl - .05]) P.box(at(F, x, 1.6, z), .07, 1.0, .07, tone(C.wood, 1.1)); // posts
    for (const s of [-1, 1]) P.box(at(F, .05 + s * .38, 2.18, 0, 0, 0, s * .32), .85, .05, L + .35, tone(C.tileWarm, 1.2 + .2 * r())); // the roof's two boards
    P.box(at(F, .05, 2.3, 0), .12, .1, L + .4, tone(C.wood, 1)); // its ridge
    // the noren across the front: indigo strips, a pale band
    const n = Math.round(L / .38); for (let i = 0; i < n; i++) { const z = -hl + (i + .5) * L / n; P.box(at(F, .62, 1.78, z, 0, 0, r.jit(.05)), .015, .5, L / n - .03, tone(C.noren, .9 + .2 * r())); P.box(at(F, .63, 1.72, z), .016, .07, L / n - .03, tone(C.headband, .9)); }
    // the pot and its lid, a stack of bowls, a menu board leaning on the wheel
    S.root = 1e3; S.ball(place(-.15, 1.28, -hl * .45), .2, .14, .2, C.steel); S.ball(place(-.15, 1.4, -hl * .45), .17, .03, .17, tone(C.steel, 1.2));
    for (let i = 0; i < 4; i++) S.ball(place(-.2, 1.17 + i * .05, hl * .45), .09, .035, .09, tone(C.bowl, .9 + .1 * r()));
    P.box(at(F, .2, .45, hl + .35, 0, 0, -.18), .03, .7, .45, tone(C.dark, 4)); for (let i = 0; i < 4; i++) P.box(at(F, .22, .3 + i * .12, hl + .35, 0, 0, -.18), .02, .03, .3, tone(C.headband, .8));
    for (let i = 0; i < stools; i++) { const z = -hl + .35 + i * (L - .7) / Math.max(1, stools - 1); P.box(at(F, .95, .25, z), .07, .5, .07, tone(C.steel, .7)); S.ball(place(.95, .52, z), .17, .05, .17, tone(C.felt, .95 + .1 * r())); }
    const g = finish(ctx, S, P);
    // the lanterns: red paper that glows, as the reference's warm light from inside (an emissive, no light of its own)
    const L2 = new Soft(); L2.root = 1e3; for (const z of [-hl + .1, hl - .1]) { L2.ball(place(.62, 1.55, z), .14, .2, .14, C.lantern); L2.tube([V(.62, 1.75, z), V(.62, 2.1, z)], [.008, .008], () => C.dark, 3); }
    L2.ball(place(.1, 1.95, 0), .07, .09, .07, C.glow); // a bare bulb under the roof over the counter
    const lm = assetMaterial(ctx, { albedo: true, roughness: .8 }); lm.emissive = new THREE.Color(...C.glow).multiplyScalar(.45); // (warm light from within: the paper and the bulb)
    const lanterns = new THREE.Mesh(L2.geometry(), lm); lanterns.name = 'lanterns'; g.add(lanterns);
    g.userData.steam = [-.15, 1.5, -hl * .45]; // where the pot's steam rises (the page that shows it lets it rise)
    return g;
  },
});
