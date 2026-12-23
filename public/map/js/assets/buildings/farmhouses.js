// Assets: the buildings of a Niigata farm hamlet, each put together piece by piece (parts/minka.js):
//   minka-thatch  a thatched farmhouse: veranda, shoji, a doorway with a noren, a bark-and-bamboo ridge
//   house-tiled   a tiled house with a veranda: every roof tile its own piece
//   kura          a storehouse: thick white plaster, a namako-kabe dado, heavy doors standing open
//   shed          a board-walled shed or annex under a board roof held down by stones
// Built in metres round the origin, the front to −z, standing on flat ground at y = 0 (the footing goes `footing`
// metres below, for a yard that is not quite level). First made in the art reference
// (docs/art-baseline/tiny-glade-replica/viewer, ?japan), where they were judged under the reference's own light.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, mixc, IDENTITY } from '../parts/pieces.js';
import { minkaParts } from '../parts/minka.js';
import { Soft } from '../parts/soft.js';
import { irimoyaRoof } from '../parts/castle.js';

const SIZE = { length: { label: '长（米）', min: 4, max: 18, step: .2 }, width: { label: '宽（米）', min: 3, max: 8, step: .2 }, footing: { label: '基础加深（米）', min: 0, max: 2, step: .1, value: 0 } };
const size = (length, width) => ({ ...SIZE, length: { ...SIZE.length, value: length }, width: { ...SIZE.width, value: width } });
function finish(ctx, P, thatch) {
  const group = new THREE.Group(), add = (g, o) => { const m = new THREE.Mesh(g, assetMaterial(ctx, { albedo: true, ...o })); m.castShadow = m.receiveShadow = true; group.add(m); };
  add(P.geometry(), { roughness: .8 }); for (const g of thatch) add(g, { roughness: .95, snowHold: 1 });
  group.scale.setScalar(ctx.unit); return group;
}

defineAsset({
  name: 'minka-thatch', label: '茅草农家',
  params: { ...size(14.6, 6.4), length: { ...SIZE.length, max: 26, value: 14.6 }, width: { ...SIZE.width, max: 12, value: 6.4 }, moss: { label: '苔', min: 0, max: 1, step: .05, value: .55 }, veranda: { label: '缘侧', min: 0, max: 1, step: 1, value: 1 }, detail: { label: '茅草细度（远处的房子用低的）', min: .4, max: 1, step: .05, value: 1 },
    pitch: { label: '屋顶陡度（高 ÷ 半宽）', min: .9, max: 1.7, step: .05, value: 1.12 }, eave: { label: '檐口厚度（米）', min: .3, max: 1.1, step: .05, value: .48 }, ridgeCap: { label: '屋脊小盖（会津式）', min: 0, max: 1, step: 1, value: 0 }, toy: { label: '茅草简洁（只留层次，不画草丝）', min: 0, max: 1, step: 1, value: 0 } },
  budget: { triangles: 90000 },
  build({ length, width, moss, veranda, footing, detail, pitch, eave, ridgeCap, toy }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, K = minkaParts(C), P = new Pieces(), F = IDENTITY, hl = length / 2, hw = width / 2, h = 2.6;
    K.foundation(P, F, hl, hw, r, footing);
    K.walls(P, F, hl, hw, h, r, (side, i, n) => side === 0 ? (i === 1 ? 'door' : i < n - 1 && i > 0 ? 'shoji' : { kind: 'wall', window: true }) : side < 2 ? (i % 3 === 1 ? { kind: 'wall', window: true } : 'wall') : (i === 1 ? { kind: 'wall', window: true } : 'wall'), { low: 1.05 });
    if (veranda && length > 8) K.engawa(P, F, -hl + 3.64, hl - 1.82, hw, h, r, -1);
    const thatch = K.thatchRoof(P, F, hl + 1, hw + 1, h + .1, (hw + 1) * pitch, r, ctx.seed, { moss, detail, thick: eave, ridge: ridgeCap ? 'cap' : '', toy: !!toy });
    return finish(ctx, P, [thatch]);
  },
});

defineAsset({
  // irimoya: the great hip-and-gable roof (入母屋) of a landlord's or a headman's house, in place of the plain gable: a
  // hipped skirt of grey tile round the eaves, a gable roof over the middle (the castle's tiled roof, parts/castle.js,
  // with almost no lift at the corners). [est: the skirt's and the gable's shares]
  name: 'house-tiled', label: '瓦顶房（可做入母屋大屋顶）',
  params: { ...size(12.3, 4.6), irimoya: { label: '入母屋大屋顶', min: 0, max: 1, step: 1, value: 0 } },
  budget: { triangles: 110000 },
  build({ length, width, footing, irimoya = 0 }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, K = minkaParts(C), P = new Pieces(), F = IDENTITY, hl = length / 2, hw = width / 2, h = 2.5, rise = (hw + .8) * .62;
    K.foundation(P, F, hl, hw, r, footing);
    K.walls(P, F, hl, hw, h, r, (side, i, n) => side === 0 ? (i === 0 ? 'door' : i < n - 1 ? (i % 2 ? 'shoji' : 'glass') : { kind: 'wall', window: true }) : (i % 2 ? { kind: 'wall', window: true } : 'wall'), { low: .9, plaster: C.plasterWhite });
    if (length > 6) K.engawa(P, F, -hl + 1.82, hl - 1.82, hw, h, r, -1, .95);
    if (irimoya) { const S = new Soft(); irimoyaRoof(S, P, r, C, { a: hl, b: hw, y: h + .16 });
      const g = finish(ctx, P, []), m = new THREE.Mesh(S.geometry(), assetMaterial(ctx, { albedo: true, roughness: .9, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; g.add(m); return g; }
    for (const e of [-1, 1]) { // the gable: plaster above the beam, boards at the top, a small vent
      const steps = 7; for (let k = 0; k < steps; k++) { const t0 = k / steps, y = h + .16 + rise * (t0 + .5 / steps) * .92, half = (hw + .1) * (1 - t0 - .5 / steps); P.box(at(F, e * hl, y, 0), .05, rise * .92 / steps + .01, half * 2, tone(k > 4 ? C.wood : C.plasterWhite, .9 + .12 * r())); }
      P.box(at(F, e * (hl + .03), h + .5, 0), .04, .4, .5, C.dark); for (let i = 0; i < 4; i++) P.box(at(F, e * (hl + .05), h + .5, -.2 + .13 * i), .03, .42, .03, tone(C.wood, 1.2)); }
    K.rafters(P, F, hl + .7, hw + .8, h + .16, rise, hw, r);
    K.tiledRoof(P, F, hl + .7, hw + .8, h + .16, rise, r);
    return finish(ctx, P, []);
  },
});

defineAsset({
  name: 'kura', label: '土藏',
  params: size(5.6, 4.4),
  budget: { triangles: 90000 },
  build({ length: L, width: W, footing: drop }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, K = minkaParts(C), P = new Pieces(), F = IDENTITY, hl = L / 2, hw = W / 2, h = 4.1, rise = (hw + .55) * .7, front = -1;
    const sides = [[0, -1, L, 0], [0, 1, L, 0], [-1, 0, W, Math.PI / 2], [1, 0, W, Math.PI / 2]];
    for (let x = -hl - .1; x <= hl + .1; x += .5) for (const z of [-hw - .1, hw + .1]) P.box(at(F, x, .1 - drop / 2, z, 0, 0, (r() - .5) * .04), .5, .4 + drop, .34, tone(C.stone, .8 + .4 * r()));
    for (let z = -hw; z <= hw; z += .5) for (const x of [-hl - .1, hl + .1]) P.box(at(F, x, .1 - drop / 2, z), .34, .4 + drop, .5, tone(C.stone, .8 + .4 * r()));
    P.box(at(F, 0, h / 2 + .2, 0), L, h, W, C.plasterWhite);
    for (let k = 0; k < 5; k++) for (const [sx, sz, len, ry] of sides) P.box(at(F, sx * (hl + .012), .5 + h * (k + .5) / 5 - .3 * (k / 5), sz * (hw + .012), ry), len + .02, h / 5 - .02, .03, tone(C.plasterWhite, .93 + .12 * r())); // plaster laid on in bands, none quite flat
    const dado = 1.25, n = 4; // namako-kabe: dark tiles, raised white joints
    for (const [sx, sz, len, ry] of sides) { const cols = Math.round(len / .32), w = len / cols;
      for (let j = 0; j < n; j++) for (let i = 0; i < cols; i++) P.box(at(F, sx * (hl + .03) + (sx ? 0 : -len / 2 + w * (i + .5)), .34 + dado * (j + .5) / n, sz * (hw + .03) + (sx ? -len / 2 + w * (i + .5) : 0), ry), w - .05, dado / n - .05, .03, tone(C.slate, .8 + .6 * r()));
      for (let j = 0; j <= n; j++) P.box(at(F, sx * (hl + .04), .34 + dado * j / n, sz * (hw + .04), ry), len + .06, .05, .04, tone(C.plasterWhite, 1.05));
      for (let i = 0; i <= cols; i++) P.box(at(F, sx * (hl + .04) + (sx ? 0 : -len / 2 + w * i), .34 + dado / 2, sz * (hw + .04) + (sx ? -len / 2 + w * i : 0), ry), .05, dado, .04, tone(C.plasterWhite, 1.05)); }
    const fz = front * (hw + .05); // the doorway: a dark opening, thick stepped plaster doors standing open
    P.box(at(F, 0, 1.45, fz), 1.3, 2.3, .06, C.dark); P.box(at(F, 0, 2.7, fz + front * .1), 1.9, .22, .3, tone(C.plasterWhite, 1.05)); P.box(at(F, 0, .26, fz + front * .3), 1.9, .2, .7, tone(C.stone, 1.1));
    for (const e of [-1, 1]) for (let k = 0; k < 3; k++) P.box(at(F, e * (1.02 + k * .02), 1.45, fz + front * (.42 - k * .02), e * front * 1.15), .8 - k * .12, 2.2 - k * .14, .09, tone(k === 2 ? C.slate : C.plasterWhite, 1 + .1 * k));
    for (const e of [-1, 1]) { P.box(at(F, e * (hl + .05), 3.2, 0), .06, .7, .6, C.dark); for (const s of [-1, 1]) P.box(at(F, e * (hl + .22), 3.2, s * .52, s * e * .9), .09, .76, .42, tone(C.plasterWhite, 1.02)); } // shuttered windows high in the ends
    const y = h + .2; P.box(at(F, 0, y + .06, 0), L + .5, .16, W + .5, tone(C.plasterWhite, .95)); // the eave moulding
    for (const e of [-1, 1]) { const steps = 6; for (let k = 0; k < steps; k++) { const t0 = (k + .5) / steps; P.box(at(F, e * hl, y + .14 + rise * t0 * .95, 0), .3, rise * .95 / steps + .01, (hw + .1) * 2 * (1 - t0), tone(C.plasterWhite, .95 + .08 * r())); } }
    K.rafters(P, F, hl + .5, hw + .55, y + .14, rise, hw, r);
    K.tiledRoof(P, F, hl + .5, hw + .55, y + .14, rise, r, { color: C.tileWarm });
    return finish(ctx, P, []);
  },
});

defineAsset({
  name: 'shed', label: '板屋小屋',
  params: { ...size(7.2, 3.6), height: { label: '墙高（米）', min: 1.8, max: 3, step: .1, value: 2.3 } },
  budget: { triangles: 40000 },
  build({ length, width, height: h, footing }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, K = minkaParts(C), P = new Pieces(), F = IDENTITY, hl = length / 2, hw = width / 2, rise = (hw + .5) * .42;
    K.foundation(P, F, hl, hw, r, footing);
    K.walls(P, F, hl, hw, h, r, (side, i) => side === 0 && i === 0 ? { kind: 'door', noren: false } : 'boards', { ken: 1.5, post: .13 });
    for (const e of [-1, 1]) { const steps = 5; for (let k = 0; k < steps; k++) { const t0 = (k + .5) / steps; P.box(at(F, e * hl, h + .16 + rise * t0 * .9, 0), .04, rise * .9 / steps + .01, (hw + .05) * 2 * (1 - t0), tone(mixc(C.wood, C.woodGrey, r()), .8 + .5 * r())); } }
    K.rafters(P, F, hl + .5, hw + .5, h + .16, rise, hw, r);
    K.boardRoof(P, F, hl + .5, hw + .5, h + .16, rise, r);
    return finish(ctx, P, []);
  },
});
