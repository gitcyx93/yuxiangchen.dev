// A great shrine's buildings, after Yahiko (彌彦神社, rebuilt 1916; js/scenes/yahiko.js stands them where they are), each
// built piece by piece like the village worship hall (haiden.js), in metres round the origin, the front to +z:
//   shrine-honden   the main hall: 三間社流造 (ja.wikipedia 彌彦神社) — three bays, a raised floor with a veranda and
//                   rail, and one gabled roof whose front slope runs on long over the steps (流れ), in sheet copper with
//                   standing seams; inside a low fence of boards (瑞垣)
//   shrine-gate     a roofed gate of three bays (随神門 [est: kind and size]), the guardians' bays behind lattice
//   kagura-den      an open dance pavilion (舞殿, registered with the rest in 1998), a raised floor under a copper roof
//   stone-bridge    a low arched bridge of stone slabs with stone rails (石橋, registered), over the shrine's stream
// Second round (b4-yahiko 12-09), so the precinct is whole:
//   shrine-haiden-great  the worship hall: 入母屋造向拝付 (yahiko-jinjya.or.jp 境内を巡る 御本殿・拝殿) — a hipped-and-
//                   gabled copper roof, a porch roof run on over the steps, lattice doors across the front, a veranda
//   shrine-hall     the precinct's plainer buildings in one asset: the office (社務所), the treasure hall (宝物殿), the
//                   assembly hall (参集殿), the votive-tablet hall (絵馬殿, open), the amulet counter (授与所), the sacred
//                   horse's stable (神馬舎): length, width, walls (open, white plaster, boards, a counter), roof (hipped or gabled)
//   shrine-kairo    a length of roofed corridor (回廊; the stone corridor 石廊下 is registered): a stone floor, posts, the
//                   outer side boarded with a band of slatted windows, the inner side open
//   temizuya        the ablution pavilion (手水舎, registered): four posts, a copper roof, a stone basin of water
//   tama-bridge     the Tama bridge (玉の橋, 「神様が渡る橋」 yahiko-jinjya.or.jp): a small vermilion arched bridge under its own
//                   roof (OpenStreetMap maps it as building=roof); the vermilion [est]
//   ryobu-torii     a 両部鳥居, the first torii (一の鳥居: 朱塗の両部鳥居, about 6 m — yahiko-jinjya.or.jp): the posts braced
//                   by small posts before and behind (稚児柱), each pair under a little roof
//   tamagaki        a stone fence of posts and rails (玉垣, the sacred tree's stone fence 神木石柵 is registered), straight
//                   or round
//   post-fence      a wooden fence of posts and three rails, straight or round (the deer park's [est])
// Sizes: [est] throughout, from the bays' usual width (about 2.4 m a bay) and the photos' proportions as remembered;
// nothing measured. Colours are LOOK.albedo's (copper, plain wood, stone).
import * as THREE from 'three';
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { at, tone, mixc } from '../parts/pieces.js';
import { Joinery, F, gable } from '../parts/joinery.js';
import { hipRoof } from '../parts/hip-roof.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// a quad of the roof, its face turned to `side` (+1 up, -1 down)
function quad(J, M, a, b, c, d, col, side = 1) {
  const p = [a, b, c, d].map(q => V(...q).applyMatrix4(M)), n = new THREE.Vector3().subVectors(p[1], p[0]).cross(new THREE.Vector3().subVectors(p[2], p[0]));
  if (Math.sign(n.y || 1) !== side) { J.cut.tri(p[0], p[2], p[1], col); J.cut.tri(p[0], p[3], p[2], col); } else { J.cut.tri(p[0], p[1], p[2], col); J.cut.tri(p[0], p[2], p[3], col); }
}
// a gabled roof over x ∈ [-half, half] along a profile [z, y] (ridge first, then each slope's points to its eave):
// copper on top with a seam every `seam` metres, a board soffit under it, the cut edges and the bargeboards
function gabledRoof(J, M, r, { half, front, back, thick = .22, seam = .48, base }) {
  const C = J.C, lit = tone(base, 1.12), under = tone(C.woodPale, .75), edge = tone(C.woodPale, .95);
  for (const slope of [front, back]) for (let i = 0; i < slope.length - 1; i++) {
    const [z0, y0] = slope[i], [z1, y1] = slope[i + 1], col = tone(mixc(base, C.woodGrey, r.range(0, .05)), r.range(.94, 1.06));
    quad(J, M, [-half, y0, z0], [half, y0, z0], [half, y1, z1], [-half, y1, z1], col, 1);
    quad(J, M, [-half, y0 - thick, z0], [half, y0 - thick, z0], [half, y1 - thick, z1], [-half, y1 - thick, z1], under, -1);
    for (let x = -half + seam / 2; x < half; x += seam) J.line(M, [x, y0 + .03, z0], [x, y1 + .03, z1], .05, .06, lit);
    for (const s of [-1, 1]) J.line(M, [s * (half + .04), y0 - thick / 2 + .02, z0], [s * (half + .04), y1 - thick / 2 + .02, z1], .1, thick + .12, edge); // the bargeboards
  }
  for (const slope of [front, back]) { const [z, y] = slope.at(-1); J.box(at(M, 0, y - thick / 2, z), half * 2 + .16, thick + .04, .12, edge); } // the eaves' cut edge
  const [rz, ry] = front[0]; J.box(at(M, 0, ry + .2, rz), half * 2 + .5, .42, .62, tone(base, .86)); J.box(at(M, 0, ry + .45, rz), half * 2 + .7, .12, .8, tone(base, .95)); // the ridge (箱棟)
  for (const s of [-1, 1]) J.box(at(M, s * (half + .3), ry + .25, rz), .2, .7, .9, tone(base, 1.05));
}
// a rail (高欄) along a straight run: posts, a top rail and a lower rail
function rail(J, M, a, b, h, col) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.2));
  for (let i = 0; i <= n; i++) { const t = i / n; J.box(at(M, a[0] + (b[0] - a[0]) * t, h / 2, a[1] + (b[1] - a[1]) * t), .1, h, .1, col); }
  for (const y of [h - .04, h * .45]) J.line(M, [a[0], y, a[1]], [b[0], y, b[1]], .08, .07, col);
}

defineAsset({ name: 'shrine-honden', label: '本殿（三间社流造）', params: {}, budget: { triangles: 8000 }, build(_, ctx) {
  const J = new Joinery(ctx), r = rng(ctx.seed), C = J.C, FL = 1.6, TOP = 4.9, wood = C.woodPale, post = tone(C.woodPale, 1.1);
  // the stone platform and the raised body (three bays of 2.4 m, two deep)
  for (let i = 0; i < 3; i++) J.cut.box(at(F, 0, .2 + i * .2 - .05, .6 - i * .1, r.jit(.004)), 10.4 - i * .5, .2 + i * .2, 10.2 - i * .4, tone(C.stone, r.range(.85, 1.02)));
  const X = [-3.6, -1.2, 1.2, 3.6], Z = [-2.7, 0, 2.7];
  for (const x of X) for (const z of Z) if (Math.abs(x) > 2 || Math.abs(z) > 1) J.part('round', at(F, x, (.6 + TOP) / 2, z), .34, TOP - .6, .34, post);
  for (const z of [-2.7]) J.box(at(F, 0, FL + (TOP - FL) / 2, z), 7.2, TOP - FL, .14, tone(wood, .9));
  for (const s of [-1, 1]) J.box(at(F, s * 3.6, FL + (TOP - FL) / 2, 0), .14, TOP - FL, 5.4, tone(wood, .88));
  for (let i = 0; i < 3; i++) { const x = -2.4 + i * 2.4; // the front: a pair of doors a bay, framed, a gilt fitting each
    J.box(at(F, x, FL + 1.5, 2.72), 2.0, 2.9, .1, tone(C.wood, 1.6)); for (const s of [-1, 1]) J.box(at(F, x + s * .5, FL + 1.5, 2.79), .86, 2.6, .05, tone(wood, .78));
    J.box(at(F, x, FL + 1.4, 2.83), .1, .14, .04, C.gold); }
  for (const y of [FL + .05, TOP - .25, TOP - .05]) { J.box(at(F, 0, y, 2.7), 7.6, .2, .22, post); J.box(at(F, 0, y, -2.7), 7.6, .2, .22, post); for (const s of [-1, 1]) J.box(at(F, s * 3.6, y, 0), .22, .2, 5.8, post); } // the sill and the beams (長押)
  for (const x of X) for (const z of [-2.7, 2.7]) for (let k = 0; k < 2; k++) J.box(at(F, x, TOP + .1 + k * .17, z), .45 + k * .25, .16, .45 + k * .2, tone(wood, .82 + .08 * k)); // the brackets (斗栱, two steps)
  // the veranda round three sides with its rail, and the steps up from the front under the porch roof
  for (let i = 0; i < 26; i++) J.box(at(F, -4.6 + (i + .5) * 9.2 / 26, FL - .06, .9), 9.2 / 26 - .02, .1, 6.6, tone(wood, r.range(.8, 1)));
  rail(J, at(F, 0, FL, 0), [-4.6, 4.2], [-1.3, 4.2], 1.0, post); rail(J, at(F, 0, FL, 0), [1.3, 4.2], [4.6, 4.2], 1.0, post);
  for (const s of [-1, 1]) rail(J, at(F, 0, FL, 0), [s * 4.6, 4.2], [s * 4.6, -2.4], 1.0, post);
  for (let i = 0; i < 6; i++) { const t = (i + .5) / 6; J.box(at(F, 0, .6 + (FL - .6) * t - .08, 4.2 + 2.2 * (1 - t)), 2.6, .12, .4, tone(wood, r.range(.86, 1))); } // the steps
  for (const s of [-1, 1]) { J.line(F, [s * 1.35, .6, 6.5], [s * 1.35, FL + .1, 4.2], .14, .2, post); J.part('round', at(F, s * 1.4, (.6 + 4.05) / 2, 6.9), .28, 4.05 - .6, .28, post); }
  J.box(at(F, 0, 4.0, 6.9), 3.4, .22, .26, post); J.box(at(F, 0, 4.2, 6.2), 3.2, .14, 1.6, tone(wood, .85)); // the porch's tie beam (虹梁) and its connecting beam
  // the roof: ridge across the front, the back slope short, the front run long and flattening over the porch (流れ)
  gabledRoof(J, F, r, { half: 4.9, base: C.shrineCopper, front: [[-.4, 7.9], [3.9, 5.25], [7.6, 4.2]], back: [[-.4, 7.9], [-4.3, 5.0]] });
  for (const s of [-1, 1]) { // the gable's boards, up to the roof's underside (seen from either side)
    const p = [[-2.7, TOP], [2.7, TOP], [2.7, 5.75], [-.4, 7.62], [-2.7, 5.95]].map(([z, y]) => V(s * 3.62, y, z).applyMatrix4(F)), c = tone(wood, .85);
    for (let i = 0; i < 4; i++) { const [a, b] = [p[i], p[(i + 1) % 5]]; if (i === 3) continue; J.cut.tri(p[3], a, b, c); J.cut.tri(p[3], b, a, c); }
    J.cut.tri(p[3], p[4], p[0], c); J.cut.tri(p[3], p[0], p[4], c); }
  // the fence of boards round it (瑞垣), open at the front for the steps
  const fence = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 1.8);
    for (let i = 0; i <= n; i++) { const t = i / n; J.box(at(F, a[0] + (b[0] - a[0]) * t, .8, a[1] + (b[1] - a[1]) * t), .18, 1.6, .18, post); }
    for (const y of [.35, 1.45]) J.line(F, [a[0], y, a[1]], [b[0], y, b[1]], .1, .14, post);
    for (let i = 0; i < n * 5; i++) { const t = (i + .5) / (n * 5); J.box(at(F, a[0] + (b[0] - a[0]) * t, .9, a[1] + (b[1] - a[1]) * t, Math.atan2(-(b[1] - a[1]), b[0] - a[0])), L / (n * 5) - .1, 1.1, .05, tone(wood, r.range(.8, .95))); } };
  fence([-7.5, 9.5], [-7.5, -6.5]); fence([-7.5, -6.5], [7.5, -6.5]); fence([7.5, -6.5], [7.5, 9.5]); fence([-7.5, 9.5], [-2.2, 9.5]); fence([2.2, 9.5], [7.5, 9.5]);
  const g = J.finish(); g.scale.setScalar(ctx.unit); return g;
} });

defineAsset({ name: 'shrine-gate', label: '随神门（三间门）', params: {}, budget: { triangles: 4500 }, build(_, ctx) {
  const J = new Joinery(ctx), r = rng(ctx.seed), C = J.C, H = 4.7, post = tone(C.woodPale, 1.08);
  for (let i = 0; i < 2; i++) J.cut.box(at(F, 0, .15 + i * .15, 0, r.jit(.003)), 11.2 - i * .6, .3 + i * .3, 5.8 - i * .4, tone(C.stone, r.range(.86, 1)));
  const X = [-4.5, -1.5, 1.5, 4.5], Z = [-1.8, 1.8];
  for (const x of X) for (const z of Z) { J.part('round', at(F, x, .6 + (H - .6) / 2, z), .44, H - .6, .44, post); J.cut.box(at(F, x, .66, z), .7, .12, .7, tone(C.stone, 1.1)); }
  for (const y of [3.3, H - .15]) for (const z of Z) J.box(at(F, 0, y, z), 9.6, .26, .24, post);
  for (const x of X) J.box(at(F, x, H - .15, 0), .24, .26, 3.9, post);
  for (const x of X) for (const z of Z) for (let k = 0; k < 2; k++) J.box(at(F, x, H + .12 + k * .18, z), .55 + k * .3, .18, .55 + k * .25, tone(C.woodPale, .82 + .08 * k));
  for (const s of [-1, 1]) { // the guardians' bays: a back wall, a lattice front, a raised floor
    const x = s * 3; J.box(at(F, x, 1.0, 0), 2.9, .14, 3.5, tone(C.woodPale, .8)); J.box(at(F, x, 2.4, -1.75), 2.9, 2.8, .12, tone(C.wood, 1.4));
    for (let i = 0; i < 11; i++) J.box(at(F, x - 1.35 + i * .27, 2.2, 1.78), .07, 2.3, .07, tone(C.wood, 2.2));
    for (const y of [1.1, 3.25]) J.box(at(F, x, y, 1.78), 2.9, .1, .1, tone(C.wood, 2.2));
    J.part('taper', at(F, x, 1.9, -.6), .9, 1.6, .7, tone(C.wood, 1.2)); J.part('oval', at(F, x, 2.95, -.6), .5, .55, .5, tone(C.wood, 1.2)); // a seated figure, dim behind the lattice
  }
  J.box(at(F, 0, 3.9, 1.95), 1.3, .8, .08, tone(C.wood, 1.3)); J.box(at(F, 0, 3.9, 2.0), 1.0, .55, .04, C.gold); // the tablet over the passage
  hipRoof(J, F, r, { a: 6.4, b: 3.5, eave: H + .5, rise: 2.4, inset: 2.6, base: C.shrineCopper, shrine: true });
  const g = J.finish(); g.scale.setScalar(ctx.unit); return g;
} });

defineAsset({ name: 'kagura-den', label: '舞殿', params: {}, budget: { triangles: 4500 }, build(_, ctx) {
  const J = new Joinery(ctx), r = rng(ctx.seed), C = J.C, FL = 1.1, H = 4.2, post = tone(C.woodPale, 1.08), S = 3.3;
  J.cut.box(at(F, 0, .2, 0, r.jit(.003)), 8.4, .4, 8.4, tone(C.stone, r.range(.86, 1)));
  for (const x of [-S, -1.1, 1.1, S]) for (const z of [-S, -1.1, 1.1, S]) if (Math.abs(x) > 2 || Math.abs(z) > 2) J.part('round', at(F, x, (.4 + H) / 2, z), .3, H - .4, .3, post);
  for (let i = 0; i < 22; i++) J.box(at(F, -S - .4 + (i + .5) * (2 * S + .8) / 22, FL, 0), (2 * S + .8) / 22 - .02, .12, 2 * S + .8, tone(C.woodPale, r.range(.82, 1)));
  for (const [a, b] of [[[-S - .4, S + .4], [-1.2, S + .4]], [[1.2, S + .4], [S + .4, S + .4]], [[-S - .4, -S - .4], [S + .4, -S - .4]], [[-S - .4, S + .4], [-S - .4, -S - .4]], [[S + .4, S + .4], [S + .4, -S - .4]]]) rail(J, at(F, 0, FL, 0), a, b, .8, post);
  for (let i = 0; i < 4; i++) { const t = (i + .5) / 4; J.box(at(F, 0, .4 + (FL - .4) * t - .06, S + .5 + 1.2 * (1 - t)), 2.2, .1, .34, tone(C.woodPale, .9)); }
  for (const s of [-1, 1]) { J.box(at(F, 0, H - .1, s * S), 2 * S + .4, .24, .22, post); J.box(at(F, s * S, H - .1, 0), .22, .24, 2 * S + .4, post); }
  hipRoof(J, F, r, { a: 4.8, b: 4.8, eave: H + .3, rise: 2.5, inset: 3.6, base: C.shrineCopper, shrine: true });
  const g = J.finish(); g.scale.setScalar(ctx.unit); return g;
} });

defineAsset({ name: 'stone-bridge', label: '石桥（拱）', params: { length: { label: '长（米）', min: 4, max: 20, step: .5, value: 9 }, width: { label: '宽（米）', min: 2, max: 8, step: .5, value: 4.5 }, rise: { label: '拱高（米）', min: .2, max: 2, step: .1, value: .8 } }, budget: { triangles: 1200 }, build({ length: L, width: W, rise }, ctx) {
  const J = new Joinery(ctx), r = rng(ctx.seed), C = J.C, n = Math.max(6, Math.round(L / .9)), y = x => rise * (1 - (2 * x / L) ** 2);
  for (let i = 0; i < n; i++) { const x0 = -L / 2 + i * L / n, x1 = x0 + L / n, xm = (x0 + x1) / 2, a = Math.atan2(y(x1) - y(x0), L / n), st = tone(mixc(C.stone, C.moss, r.range(0, .12)), r.range(.86, 1.08));
    J.cut.box(at(F, xm, y(xm) - .2 + r.jit(.012), r.jit(.03), r.jit(.008), 0, a), L / n + .02, .4, W, st); } // (each slab laid a little off true)
  for (const s of [-1, 1]) { // the rails: a post at each end and in the middle, a stone beam between
    for (const x of [-L / 2, 0, L / 2]) J.cut.box(at(F, x * .96, y(x * .96) + .45, s * (W / 2 - .15)), .3, .9, .3, tone(C.stone, 1.06));
    for (let i = 0; i < 4; i++) { const x0 = -L / 2 * .96 + i * L * .96 / 4, x1 = x0 + L * .96 / 4; J.line(F, [x0, y(x0) + .72, s * (W / 2 - .15)], [x1, y(x1) + .72, s * (W / 2 - .15)], .2, .18, tone(C.stone, .98)); } }
  for (const s of [-1, 1]) J.cut.box(at(F, s * (L / 2 + .6), .1, 0), 1.4, .5, W + .8, tone(C.stone, .9)); // the abutments
  const g = J.finish(); g.scale.setScalar(ctx.unit); return g;
} });

// a twisted straw rope (注連縄) sagging between two points at height y, the paper streamers (紙垂) hanging from it
function shimenawa(J, M, x0, x1, y, z, thick, sag, C) {
  const n = Math.max(10, Math.round((x1 - x0) / .25)), py = t => y - sag * Math.sin(t * Math.PI);
  for (let i = 0; i < n; i++) { const t = (i + .5) / n, rad = thick * (.55 + .45 * Math.sin(t * Math.PI)); J.part('oval', at(M, x0 + (x1 - x0) * t, py(t), z, 0, .3, .52), (x1 - x0) / n * 1.6, rad, rad * 1.1, tone(C.thatchCut, 1 + (i % 2) * .2)); }
  for (let i = 1; i < 5; i++) { const t = i / 5, m = at(M, x0 + (x1 - x0) * t, py(t) - thick * .8, z + .02);
    for (let k = 0; k < 3; k++) J.box(at(m, -.06 * k, -.08 - k * .14, .01 * k), .14, .2, .02, tone(C.paper, 1.12 - k * .04)); }
}

defineAsset({ name: 'shrine-haiden-great', label: '大拜殿（入母屋造向拜付）', params: {}, budget: { triangles: 30000 }, build(_, ctx) {
  const J = new Joinery(ctx), r = rng(ctx.seed), C = J.C, W = 7.5, D = 5.4, FL = 1.5, TOP = FL + 5.0, post = tone(C.woodPale, 1.1), wood = C.woodPale;
  // the stone podium in three steps, and the stone stair up the front
  for (let i = 0; i < 3; i++) J.cut.box(at(F, 0, .25 + i * .25 - .1, .9 - i * .1, r.jit(.003)), 2 * W + 4.4 - i * .8, .3 + i * .25, 2 * D + 6 - i * .6, tone(C.stone, r.range(.86, 1.02)));
  for (let i = 0; i < 7; i++) { const t = (i + .5) / 7; J.cut.box(at(F, 0, .8 + (FL - .8) * t - .1, D + 3.6 - 2.6 * t), 6.4, .2, .45, tone(C.stone, r.range(.9, 1.05))); }
  const X = [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5], Z = [-5.4, -1.8, 1.8, 5.4];
  for (const x of X) for (const z of Z) if (Math.abs(x) > 7 || Math.abs(z) > 5) J.part('round', at(F, x, (.9 + TOP) / 2, z), .42, TOP - .9, .42, post);
  // the walls: boards on the back and the sides, the front five bays of lattice doors (蔀戸), the middle three open
  J.box(at(F, 0, FL + (TOP - FL) / 2, -5.4), 15, TOP - FL, .14, tone(wood, .82));
  for (const s of [-1, 1]) J.box(at(F, s * 7.5, FL + (TOP - FL) / 2, 0), .14, TOP - FL, 10.8, tone(wood, .85));
  for (let b = 0; b < 5; b++) { const x = -6 + b * 3, open = b > 0 && b < 4;
    J.box(at(F, x, FL + (TOP - FL) / 2, 5.0), 2.9, TOP - FL, .08, tone(C.wood, open ? 1.1 : 1.6)); // (inside the open bays: the hall's dim interior)
    if (!open) for (let i = 0; i < 7; i++) { J.box(at(F, x - 1.2 + i * .4, FL + 2.2, 5.45), .06, 3.6, .06, post); J.box(at(F, x, FL + .6 + i * .5, 5.45), 2.8, .06, .06, post); }
    else J.box(at(F, x, TOP - .7, 5.45), 2.9, 1.0, .06, tone(wood, .95)); } // (the doors raised: their bottom edge under the beam)
  for (const y of [FL + .05, TOP - .35, TOP - .05]) { J.box(at(F, 0, y, 5.4), 15.4, .24, .26, post); J.box(at(F, 0, y, -5.4), 15.4, .24, .26, post); for (const s of [-1, 1]) J.box(at(F, s * 7.5, y, 0), .26, .24, 11.2, post); }
  for (const x of X) for (const z of [-5.4, 5.4]) for (let k = 0; k < 2; k++) J.box(at(F, x, TOP + .1 + k * .2, z), .55 + k * .3, .2, .55 + k * .25, tone(wood, .8 + .08 * k));
  // the veranda round the front and sides, its rail; the offertory box at the top of the steps
  for (let i = 0; i < 40; i++) J.box(at(F, -8.7 + (i + .5) * 17.4 / 40, FL - .07, 1.1), 17.4 / 40 - .02, .12, 13.4, tone(wood, r.range(.78, 1)));
  rail(J, at(F, 0, FL, 0), [-8.7, 7.8], [-3.3, 7.8], 1.0, post); rail(J, at(F, 0, FL, 0), [3.3, 7.8], [8.7, 7.8], 1.0, post);
  for (const s of [-1, 1]) rail(J, at(F, 0, FL, 0), [s * 8.7, 7.8], [s * 8.7, -5.6], 1.0, post);
  J.box(at(F, 0, FL + .45, 7.2), 3.4, .9, 1.0, C.wood); for (let j = 0; j < 12; j++) J.box(at(F, -1.55 + j * .28, FL + .93, 7.2), .1, .08, 1.06, tone(wood, .78));
  // the porch (向拝): two posts at the steps' foot, a tie beam, and the front slope of the roof run on over them
  for (const s of [-1, 1]) { J.part('round', at(F, s * 3.2, (.9 + TOP - .4) / 2, 10.6), .38, TOP - .4 - .9, .38, post); J.cut.box(at(F, s * 3.2, .95, 10.6), .8, .2, .8, tone(C.stone, 1.1)); }
  J.box(at(F, 0, TOP - .5, 10.6), 7.2, .42, .32, post); J.box(at(F, 0, TOP - .2, 8.2), .3, .3, 4.8, tone(wood, .85));
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) J.box(at(F, s * 3.2, TOP - .2 + k * .18, 10.6), .55 + k * .25, .18, .55 + k * .2, tone(wood, .82 + .08 * k));
  gabledRoof(J, F, r, { half: 4.4, base: C.shrineCopper, front: [[6.6, TOP + 1.65], [9.4, TOP + .75], [11.8, TOP + .2]], back: [[6.6, TOP + 1.65]] });
  // the big rope across the porch, between the tie beam's ends
  shimenawa(J, F, -2.9, 2.9, TOP - 1.0, 10.75, .32, .55, C);
  // the roof: 入母屋 — a hipped lower roof, and over its ends a gable (妻) of boards with bargeboards and a gilt pendant
  const a = 10.4, b = 8.0, eave = TOP + .55, rise = 4.6, inset = 5.2;
  hipRoof(J, F, r, { a, b, eave, rise, inset, base: C.shrineCopper, shrine: true });
  for (const s of [-1, 1]) {
    const gx = s * (a - inset * .78), foot = eave + rise * .38, top = eave + rise + .05, half = b * .42;
    gable(J, at(F, gx, 0, 0, s * Math.PI / 2), half, foot, top - foot, r); gable(J, at(F, gx, 0, 0, -s * Math.PI / 2), half, foot, top - foot, r);
    for (const z of [-1, 1]) J.line(F, [gx + s * .08, foot - .1, z * (half + .25)], [gx + s * .08, top + .15, 0], .32, .14, tone(wood, 1.05)); // the bargeboards (破風)
    J.box(at(F, gx + s * .15, top - .7, 0), .1, .6, .5, C.gold); // the pendant (懸魚)
  }
  const g = J.finish(); g.scale.setScalar(ctx.unit); return g;
} });

const WALLS = ['open', 'white', 'boards', 'counter'];
defineAsset({ name: 'shrine-hall', label: '社务所・宝物殿等（社殿风的普通殿舍）', params: {
    length: { label: '长（米）', min: 4, max: 70, step: .5, value: 18 }, width: { label: '进深（米）', min: 3, max: 30, step: .5, value: 10 },
    height: { label: '檐高（米）', min: 2.4, max: 8, step: .1, value: 3.6 }, walls: { label: '墙（0 敞开 1 白墙 2 板壁 3 窗口）', min: 0, max: 3, step: 1, value: 1 },
    roof: { label: '屋顶（0 庑殿 1 悬山）', min: 0, max: 1, step: 1, value: 0 }, floor: { label: '高床（米）', min: 0, max: 1.5, step: .1, value: .6 } },
  budget: { triangles: 40000 }, build({ length: L, width: W, height: H, walls, roof, floor: FL }, ctx) {
    const J = new Joinery(ctx), r = rng(ctx.seed), C = J.C, hx = L / 2, hz = W / 2, post = tone(C.woodPale, 1.05), kind = WALLS[walls], top = FL + H;
    J.cut.box(at(F, 0, Math.max(.15, FL / 2), 0, r.jit(.002)), L + .8, Math.max(.3, FL), W + .8, tone(C.stone, r.range(.85, 1)));
    const nx = Math.max(1, Math.round(L / 2.4)), nz = Math.max(1, Math.round(W / 2.4)), xs = Array.from({ length: nx + 1 }, (_, i) => -hx + i * L / nx), zs = Array.from({ length: nz + 1 }, (_, i) => -hz + i * W / nz);
    const ring = []; for (const x of xs) ring.push([x, -hz], [x, hz]); for (const z of zs.slice(1, -1)) ring.push([-hx, z], [hx, z]);
    for (const [x, z] of ring) J.box(at(F, x, FL + H / 2, z), .26, H, .26, post);
    for (const y of [FL + .1, top - .15]) { for (const z of [-hz, hz]) J.box(at(F, 0, y, z), L + .3, .2, .22, post); for (const x of [-hx, hx]) J.box(at(F, x, y, 0), .22, .2, W + .3, post); }
    // the walls, bay by bay: white plaster with a dark window band, boards, or open; a counter's front has a wide window and a sill
    const bay = (x0, z0, x1, z1, front) => { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0), m = at(F, cx, FL, cz, ry);
      if (kind === 'open') return;
      if (kind === 'boards') { J.box(at(m, 0, H / 2, 0), len - .2, H - .3, .1, tone(C.wood, r.range(1.3, 1.6))); return; }
      J.box(at(m, 0, H / 2, 0), len - .2, H - .3, .12, tone(C.plasterWhite, r.range(.95, 1.02)));
      if (kind === 'counter' && front) { J.box(at(m, 0, H * .55, .05), len - .6, H * .4, .06, C.glass); J.box(at(m, 0, H * .33, .25), len - .3, .08, .5, post); return; }
      if (len > 1.6) { J.box(at(m, 0, H * .62, .07), len * .55, H * .28, .04, C.glass); for (let i = 1; i < 4; i++) J.box(at(m, -len * .275 + i * len * .55 / 4, H * .62, .1), .05, H * .28, .03, tone(C.woodPale, .7)); } };
    for (let i = 0; i < nx; i++) { bay(xs[i], hz, xs[i + 1], hz, true); bay(xs[i + 1], -hz, xs[i], -hz, false); }
    for (let i = 0; i < nz; i++) { bay(hx, zs[i + 1], hx, zs[i], false); bay(-hx, zs[i], -hx, zs[i + 1], false); }
    if (kind === 'open') { for (const z of [-hz, hz]) J.box(at(F, 0, FL + 1.1, z), L, .08, .08, post); // (an open hall: a rail at the sides, a raised plank floor)
      for (let i = 0; i < Math.round(L / .5); i++) J.box(at(F, -hx + (i + .5) * L / Math.round(L / .5), FL + .02, 0), L / Math.round(L / .5) - .02, .08, W, tone(C.woodPale, r.range(.8, 1))); }
    if (FL > .3) for (let i = 0; i < 3; i++) { const t = (i + .5) / 3; J.box(at(F, 0, FL * t, hz + .9 - .8 * t), 2.2, .12, .4, tone(C.woodPale, .9)); }
    // the roof: copper, a hipped roof over a long hall, gabled over a small one, about 1.1 m of eaves
    if (roof === 0) hipRoof(J, F, r, { a: hx + 1.1, b: hz + 1.1, eave: top + .25, rise: Math.min(5.5, (hz + 1.1) * .62), inset: (hz + 1.1) * .95, base: C.shrineCopper, shrine: true });
    else { const rise = Math.min(4.5, (hz + 1.1) * .55); gabledRoof(J, F, r, { half: hx + .9, base: C.shrineCopper, front: [[0, top + rise], [hz + 1.1, top + .15]], back: [[0, top + rise], [-hz - 1.1, top + .15]] });
      for (const s of [-1, 1]) { gable(J, at(F, s * hx, 0, 0, s * Math.PI / 2), hz, top, rise - .1, r); gable(J, at(F, s * hx, 0, 0, -s * Math.PI / 2), hz, top, rise - .1, r); } }
    const g = J.finish(); g.scale.setScalar(ctx.unit); return g;
  } });

defineAsset({ name: 'shrine-kairo', label: '回廊（一段）', params: { length: { label: '长（米）', min: 4, max: 80, step: .5, value: 24 }, width: { label: '宽（米）', min: 2.4, max: 5, step: .1, value: 3.6 } },
  budget: { triangles: 26000 }, build({ length: L, width: W }, ctx) {
    const J = new Joinery(ctx), r = rng(ctx.seed), C = J.C, H = 3.2, post = tone(C.woodPale, 1.05), n = Math.max(1, Math.round(L / 2.4)), hz = W / 2;
    for (let i = 0; i < n * 3; i++) J.cut.box(at(F, -L / 2 + (i + .5) * L / (n * 3), .12, 0, r.jit(.004)), L / (n * 3) - .03, .24, W + .3, tone(C.stone, r.range(.82, 1.02))); // the stone floor
    for (let i = 0; i <= n; i++) { const x = -L / 2 + i * L / n; for (const z of [-hz, hz]) { J.part('round', at(F, x, .24 + H / 2, z), .26, H, .26, post); J.box(at(F, x, H + .3, z), .45, .16, .45, tone(C.woodPale, .85)); } }
    for (const z of [-hz, hz]) { J.box(at(F, 0, H + .15, z), L + .2, .22, .22, post); J.box(at(F, 0, 2.1, z), L, .14, .16, post); }
    for (let i = 0; i < n; i++) { const x = -L / 2 + (i + .5) * L / n; // the outer side (-z): boards below, a band of slats above
      J.box(at(F, x, 1.2, -hz), L / n - .26, 1.8, .1, tone(C.wood, r.range(1.3, 1.55)));
      for (let k = 0; k < 9; k++) J.box(at(F, x - L / n * .4 + k * L / n * .1, 2.65, -hz), .05, .85, .05, post);
      J.box(at(F, x, 2.65, -hz - .02), L / n - .26, .85, .03, tone(C.wood, .9)); }
    gabledRoof(J, F, r, { half: L / 2 + .3, base: C.shrineCopper, thick: .18, front: [[0, H + 1.9], [hz + .9, H + .45]], back: [[0, H + 1.9], [-hz - .9, H + .45]] });
    const g = J.finish(); g.scale.setScalar(ctx.unit); return g;
  } });

defineAsset({ name: 'temizuya', label: '手水舍', params: {}, budget: { triangles: 6000 }, build(_, ctx) {
  const J = new Joinery(ctx), r = rng(ctx.seed), C = J.C, post = tone(C.woodPale, 1.08), H = 3.0;
  J.cut.box(at(F, 0, .08, 0, r.jit(.004)), 5.2, .16, 3.8, tone(C.stone, r.range(.85, 1)));
  for (const x of [-1.9, 1.9]) for (const z of [-1.2, 1.2]) { J.part('round', at(F, x, .16 + H / 2, z), .3, H, .3, post); J.cut.box(at(F, x, .22, z), .5, .12, .5, tone(C.stone, 1.1)); }
  for (const z of [-1.2, 1.2]) J.box(at(F, 0, H + .05, z), 4.2, .22, .2, post); for (const x of [-1.9, 1.9]) J.box(at(F, x, H + .05, 0), .2, .22, 2.8, post);
  // the basin: one stone, hollowed, brim-full; ladles laid across its far edge
  J.cut.box(at(F, 0, .55, 0, .02), 2.6, .8, 1.2, tone(C.stone, 1.05)); J.box(at(F, 0, .93, 0), 2.3, .04, .9, ctx.look.albedo.water.body);
  for (let i = 0; i < 5; i++) { J.box(at(F, -.9 + i * .45 + r.jit(.04), 1.0, -.42, .3 + r.jit(.15)), .06, .06, .7, tone(C.woodPale, 1.25)); J.part('round', at(F, -.9 + i * .45 + .1, 1.02, -.08), .14, .1, .14, tone(C.woodPale, 1.25)); }
  hipRoof(J, F, r, { a: 3.2, b: 2.4, eave: H + .3, rise: 1.6, inset: 2.0, base: C.shrineCopper, shrine: true });
  const g = J.finish(); g.scale.setScalar(ctx.unit); return g;
} });

defineAsset({ name: 'tama-bridge', label: '玉之桥（朱漆廊桥）', params: { length: { label: '长（米）', min: 4, max: 10, step: .5, value: 6 }, width: { label: '宽（米）', min: 1.6, max: 3.5, step: .1, value: 2.2 } },
  budget: { triangles: 12000 }, build({ length: L, width: W }, ctx) {
    const J = new Joinery(ctx), r = rng(ctx.seed), C = J.C, red = C.red, rise = L * .14, n = 14, y = x => rise * (1 - (2 * x / L) ** 2), hz = W / 2;
    // the deck: boards across, on two vermilion arched beams
    for (let i = 0; i < n * 2; i++) { const x0 = -L / 2 + i * L / (n * 2), x1 = x0 + L / (n * 2), xm = (x0 + x1) / 2, a = Math.atan2(y(x1) - y(x0), x1 - x0);
      J.box(at(F, xm, y(xm) + .05 + r.jit(.008), 0, r.jit(.01), 0, a), L / (n * 2) - .015, .08, W, tone(C.woodPale, r.range(.78, .95))); }
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const x0 = -L / 2 + i * L / n, x1 = x0 + L / n; J.line(F, [x0, y(x0) - .15, s * (hz - .1)], [x1, y(x1) - .15, s * (hz - .1)], .3, .18, red);
      J.line(F, [x0, y(x0) + .82, s * hz], [x1, y(x1) + .82, s * hz], .1, .12, red); J.line(F, [x0, y(x0) + .4, s * hz], [x1, y(x1) + .4, s * hz], .07, .08, red); } // (the rails: a top and a middle rail)
    // posts: rail posts with bronze knobs (擬宝珠) at the ends; the roof's posts at the ends and the middle
    for (const s of [-1, 1]) for (const x of [-L / 2, 0, L / 2]) {
      J.part('round', at(F, x * .96, y(x * .96) + 1.4, s * hz), .18, 2.9 + (x ? 0 : -rise), .18, red);
      if (x) J.part('oval', at(F, x * .96, y(x * .96) + 1.02, s * hz), .2, .26, .2, tone(C.gold, .7)); }
    for (const s of [-1, 1]) J.cut.box(at(F, s * (L / 2 + .5), .15, 0), 1.2, .5, W + .6, tone(C.stone, .95)); // the abutments
    const top = 2.85;
    for (const s of [-1, 1]) J.box(at(F, 0, top, s * hz), L * 1.02, .18, .16, red);
    gabledRoof(J, F, r, { half: L / 2 + .6, base: C.shrineCopper, thick: .16, front: [[0, top + 1.1], [hz + .7, top + .1]], back: [[0, top + 1.1], [-hz - .7, top + .1]] });
    const g = J.finish(); g.scale.setScalar(ctx.unit); return g;
  } });

defineAsset({ name: 'ryobu-torii', label: '两部鸟居（一之鸟居）', params: { width: { label: '柱距（米）', min: 3, max: 8, step: .1, value: 5 }, height: { label: '高（米）', min: 4, max: 10, step: .1, value: 6 } },
  budget: { triangles: 4000 }, build({ width, height: h }, ctx) {
    const J = new Joinery(ctx), r = rng(ctx.seed), C = J.C, w = width / 2, red = C.red, d = h * .055;
    for (const s of [-1, 1]) {
      J.part('round', at(F, s * w, h / 2, 0, r.jit(.03), 0, -s * .02 + r.jit(.004)), d * 1.0, h, d * 1.0, tone(red, r.range(.95, 1.05)));
      J.part('round', at(F, s * w, .25, 0), d * 1.35, .5, d * 1.35, tone(C.dark, 3));   // the black foot (根巻)
      for (const z of [-1, 1]) { const cz = z * h * .14; // the little posts (稚児柱), their tie beams and their roofs
        J.part('round', at(F, s * w, h * .19, cz), d * .6, h * .38, d * .6, red); J.box(at(F, s * w, h * .3, cz / 2), d * .4, d * .4, Math.abs(cz), red);
        J.box(at(F, s * w, h * .39, cz), d * 1.4, .08, d * 1.6, tone(C.shrineCopper, 1.1)); J.part('round', at(F, s * w, .1, cz), d * .9, .2, d * .9, tone(C.dark, 3)); }
      J.box(at(F, s * w, h * .3, 0), d * .45, d * .45, h * .28, red);
    }
    J.box(at(F, 0, h * .76, 0), 2 * w + d * 4, h * .045, d * .6, red); // the tie beam (貫), through the posts
    J.box(at(F, 0, h * .88, 0), d * 1.2, h * .14, d * .5, red); J.box(at(F, 0, h * .88, d * .3), d * 2.2, h * .1, .06, tone(C.dark, 3)); // the strut and its tablet
    for (const [x0, rz, y] of [[0, 0, 0], [-1, .06, .05], [1, -.06, .05]]) { // the lintels: shimaki red, kasagi black, ends lifting
      J.box(at(F, x0 * (w + d * 1.5), h * .965 + y, 0, 0, 0, rz), x0 ? w * .9 : w * 1.3, h * .05, d * .9, red);
      J.box(at(F, x0 * (w + d * 1.6), h * 1.015 + y * 1.4, 0, 0, 0, rz), x0 ? w * .95 : w * 1.35, h * .04, d * 1.25, tone(C.dark, 2.5)); }
    const g = J.finish(); g.scale.setScalar(ctx.unit); return g;
  } });

// a fence along a straight run (length) or round a ring (radius > 0; stretched by aspect along x): posts, rails
function fence(J, r, { length: L, radius: R, aspect, post, rails, height: H, stone }) {
  const C = J.C, ring = R > 0, n = ring ? Math.max(8, Math.round(2 * Math.PI * R * Math.max(1, aspect) / post)) : Math.max(1, Math.round(L / post));
  const pt = i => ring ? [Math.cos(i / n * 2 * Math.PI) * R * aspect, Math.sin(i / n * 2 * Math.PI) * R] : [-L / 2 + i * L / n, 0];
  const col = () => stone ? tone(mixc(C.stone, C.moss, r.range(0, .15)), r.range(.95, 1.15)) : tone(C.woodPale, r.range(.75, .95));
  for (let i = 0; i < (ring ? n : n + 1); i++) { const [x, z] = pt(i); (stone ? J.cut : J).box(at(F, x, H / 2 + r.jit(.02), z, (ring ? -i / n * 2 * Math.PI : 0) + r.jit(.04)), stone ? .22 : .12, H, stone ? .22 : .12, col()); }
  for (let i = 0; i < n; i++) { const [ax, az] = pt(i), [bx, bz] = pt(i + 1); for (const y of rails) J.line(F, [ax, y * H, az], [bx, y * H, bz], stone ? .14 : .07, stone ? .12 : .1, col()); }
}
defineAsset({ name: 'tamagaki', label: '石玉垣（石柱石栏）', params: { length: { label: '长（米）', min: 2, max: 40, step: .5, value: 10 }, radius: { label: '围成圈的半径（米，0 直的）', min: 0, max: 12, step: .5, value: 0 } },
  budget: { triangles: 9000 }, build({ length, radius }, ctx) {
    const J = new Joinery(ctx), r = rng(ctx.seed); fence(J, r, { length, radius, aspect: 1, post: 1.1, rails: [.35, .85], height: .9, stone: true });
    const g = J.finish(); g.scale.setScalar(ctx.unit); return g; } });
defineAsset({ name: 'post-fence', label: '木栅栏（三道横杆）', params: { length: { label: '长（米）', min: 2, max: 60, step: .5, value: 12 }, radius: { label: '围成圈的半径（米，0 直的）', min: 0, max: 30, step: .5, value: 0 },
    aspect: { label: '圈的长短比', min: 1, max: 2.5, step: .05, value: 1 } },
  budget: { triangles: 22000 }, build({ length, radius, aspect }, ctx) {
    const J = new Joinery(ctx), r = rng(ctx.seed); fence(J, r, { length, radius, aspect, post: 1.8, rails: [.3, .62, .94], height: 1.3, stone: false });
    const g = J.finish(); g.scale.setScalar(ctx.unit); return g; } });
