// Asset: a modern public building in reinforced concrete (art3 sights 12-13: the aquariums, the museums, Pia Bandai's
// halls and Niigata Station's towers were white boards and grey-red boxes in toy colours; the library had a small
// station only):
//   modern-hall  a hall of one to eight floors: pale panels with a dark window band at each floor, a front of glass
//                curtain wall in mullioned panes over a share of its width, a flat roof behind a parapet with the plant on
//                it, a thin canopy on slender columns over the entrance; with a low dome (an aquarium's or a planetarium's)
//                or an observation tower with its glass cabin at one end. Built plain: it stands among the tiled houses,
//                and what has to read is that it is a modern block, its glass and its one feature.
// In metres, on flat ground at y = 0, the long side along x, the front toward −z. Sizes [est], a floor 4 m. Colours
// LOOK.albedo's (panel, panelWarm, concreteOld, curtain, mullion).
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, IDENTITY } from '../parts/pieces.js';

const F = IDENTITY;
export const HALL_FLOOR = 4;
// the lit windows of a hall at night, [x, y, z, width, height] on its front (−z): each floor's band, and the curtain wall
export function hallWindows({ length: L, width: W, height: H, glass }) {
  const floors = Math.max(1, Math.round(H / HALL_FLOOR)), fh = H / floors, gw = L * glass, out = [];
  for (let f = 0; f < floors; f++) { const y = f * fh + fh * .55;
    if (gw < L - 1) for (const s of [-1, 1]) { const w = (L - gw) / 2 - .8; if (w > 1) out.push([s * (gw / 2 + .4 + w / 2), y, -W / 2 - .1, w, fh * .32]); }
    if (gw > 1) out.push([0, y, -W / 2 - .12, gw - .4, fh * .7]); }
  return out;
}
const TONES = ['panel', 'panelWarm', 'concreteOld'];
defineAsset({ name: 'modern-hall', label: '现代馆舍（混凝土、玻璃幕、雨棚，可加圆顶或塔）', budget: { triangles: 12000 },
  params: { length: { label: '面宽（米）', min: 8, max: 140, step: 1, value: 44 }, width: { label: '进深（米）', min: 8, max: 80, step: 1, value: 26 },
    height: { label: '高（米）', min: 4, max: 40, step: .5, value: 12 }, glass: { label: '正面玻璃幕（占面宽）', min: 0, max: 1, step: .05, value: .4 },
    canopy: { label: '入口雨棚（0 无 / 1 有）', min: 0, max: 1, step: 1, value: 1 }, dome: { label: '圆顶半径（米，0 无）', min: 0, max: 30, step: .5, value: 0 },
    tower: { label: '展望塔高（米，0 无）', min: 0, max: 90, step: 1, value: 0 }, skin: { label: '外墙（0 白板 1 暖色板 2 清水混凝土）', min: 0, max: 2, step: 1, value: 0 } },
  build({ length: L, width: W, height: H, glass, canopy, dome, tower, skin }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), a = L / 2, b = W / 2, wall = C[TONES[skin]], floors = Math.max(1, Math.round(H / HALL_FLOOR)), fh = H / floors, gw = L * glass;
    P.box(at(F, 0, H / 2, 0, r.jit(.002)), L, H, W, wall);
    // each floor's window band round the three plain sides and the front beside the glass; the panels' joints
    for (let f = 0; f < floors; f++) { const y = f * fh + fh * .55;
      for (const s of [-1, 1]) { const w = (L - gw) / 2 - .8; if (w > 1) P.box(at(F, s * (gw / 2 + .4 + w / 2), y, -b - .04), w, fh * .32, .08, C.curtain); }
      P.box(at(F, 0, y, b + .04), L - 1.6, fh * .32, .08, C.curtain);
      for (const s of [-1, 1]) P.box(at(F, s * (a + .04), y, 0), .08, fh * .32, W - 1.6, C.curtain);
      P.box(at(F, 0, f * fh + .05, 0), L + .12, .1, W + .12, tone(wall, .85)); }
    // the curtain wall: panes in a grid of mullions, standing a little proud of the front
    if (gw > 1) { P.box(at(F, 0, H / 2, -b - .15), gw, H - .4, .1, C.curtain);
      const cols = Math.max(2, Math.round(gw / 1.8)); for (let i = 0; i <= cols; i++) P.box(at(F, -gw / 2 + gw * i / cols, H / 2, -b - .22), .12, H - .4, .1, C.mullion);
      for (let f = 0; f <= floors * 2; f++) P.box(at(F, 0, .2 + (H - .4) * f / (floors * 2), -b - .22), gw, .1, .1, C.mullion); }
    // the parapet, the roof's deck and the plant on it
    P.box(at(F, 0, H + .45, -b + .15), L + .2, .9, .3, tone(wall, .9)); P.box(at(F, 0, H + .45, b - .15), L + .2, .9, .3, tone(wall, .9));
    for (const s of [-1, 1]) P.box(at(F, s * (a - .15), H + .45, 0), .3, .9, W, tone(wall, .9));
    P.box(at(F, 0, H + .05, 0), L - .6, .1, W - .6, tone(C.concrete, .9));
    for (let i = 0; i < Math.max(1, Math.round(L / 25)); i++) P.box(at(F, -a * .5 + r() * a, H + 1, (r() - .5) * W * .5), 3 + 3 * r(), 2, 2.5 + 2 * r(), tone(C.steel, .8 + .2 * r()));
    if (canopy) { const cw = Math.min(L * .5, Math.max(8, gw * .8)), cd = 4.5;
      P.box(at(F, 0, 4.3, -b - cd / 2), cw, .35, cd, tone(C.panel, 1.05));
      for (const s of [-1, 1]) for (const t of [.2, .8]) P.box(at(F, s * cw / 2 * t * 1.1, 2.15, -b - cd + .5), .3, 4.3, .3, C.mullion); }
    if (dome > 0) { const R = Math.min(dome, Math.min(a, b) - .5), rings = 5, segs = 16, cy = H + .4; // a low dome on a short drum, in facets
      P.box(at(F, 0, cy + .4, 0), R * 1.9, .8, R * 1.9, tone(wall, .95));
      for (let j = 0; j < rings; j++) for (let i = 0; i < segs; i++) { const p0 = j / rings * Math.PI / 2, p1 = (j + 1) / rings * Math.PI / 2, t0 = i / segs * Math.PI * 2, t1 = (i + 1) / segs * Math.PI * 2;
        const v = (p, t) => new THREE.Vector3(Math.cos(p) * Math.cos(t) * R, cy + .8 + Math.sin(p) * R * .6, Math.cos(p) * Math.sin(t) * R), c = tone(j % 2 ? C.panel : C.curtain, .95 + .1 * r());
        P.tri(v(p0, t0), v(p1, t0), v(p0, t1), c); if (j < rings - 1) P.tri(v(p0, t1), v(p1, t0), v(p1, t1), c); } }
    if (tower > 0) { const tx = a - 4, tz = b * .2, s = 4.5; // a shaft and its glass cabin
      P.box(at(F, tx, tower / 2, tz), s, tower, s, tone(wall, 1)); for (let k = 0; k < tower / 6; k++) P.box(at(F, tx, k * 6 + 3, tz - s / 2 - .05), 1, 2.5, .08, C.curtain);
      P.box(at(F, tx, tower + 2.2, tz), s + 3, 4.4, s + 3, C.curtain); P.box(at(F, tx, tower + 4.6, tz), s + 3.6, .5, s + 3.6, tone(wall, .95));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(at(F, tx + sx * (s / 2 + 1.5), tower + 2.2, tz + sz * (s / 2 + 1.5)), .15, 4.4, .15, C.mullion); }
    const g = new THREE.Group(), m = new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true, roughness: .6 })); m.castShadow = m.receiveShadow = true; g.add(m);
    g.scale.setScalar(ctx.unit); return g;
  } });
