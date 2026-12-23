// Asset: a rock massif split down the middle (art3 sights 12-13: Sado Kinzan's 道遊の割戸, the mountain cut in two by
// four centuries of open working, was a faceted cone in the toy model). A broad ridge with rounded shoulders, a deep
// V cut down from its crest, near-vertical walls in the cut, bare rock in bands of ochre, pale and dark where the land
// is steep, green scrub where it is not, a skirt of scree at its foot.
//   split-crag  width (along x, the cut across it), depth, height, the cut's width at the crest as a share of the width
// In metres, standing on flat ground at y = 0, the cut facing −z and +z. The sizes are [est]: the real cut is about
// 74 m deep and 30 m wide at the top across a ridge some 200 m long; drawn smaller, like everything on the model.
// Faceted on purpose, as the relief around it is (the land's own faces), each face its own colour by its slope and
// height: one mesh, one material.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, tone, mixc } from '../parts/pieces.js';

const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
defineAsset({ name: 'split-crag', label: '劈开的山（道游割户）', budget: { triangles: 3000 },
  params: { width: { label: '宽（米，横跨劈口）', min: 40, max: 220, step: 1, value: 120 }, depth: { label: '进深（米）', min: 30, max: 140, step: 1, value: 64 },
    height: { label: '高（米）', min: 20, max: 120, step: 1, value: 68 }, cleft: { label: '劈口宽（占宽度）', min: .08, max: .4, step: .01, value: .2 } },
  build({ width: W, depth: D, height: H, cleft }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, P = new Pieces(), NX = 44, NZ = 18, hw = W / 2, hd = D / 2, cut = cleft * hw;
    const bumps = Array.from({ length: 6 }, () => [r.range(-1, 1) * hw, r.range(-.5, .5) * hd, r.range(.04, .1) * H, r.range(.12, .25) * W]);
    // the ridge: a broad crest (its sides fall off as a rounded cushion), the cut: a V from the crest down to a quarter of the height
    const height = (x, z) => { const u = Math.abs(x) / hw, v = Math.abs(z) / hd, edge = Math.max(u, v * .9);
      if (edge >= 1) return 0;
      let h = H * Math.pow(1 - Math.pow(edge, 2.6), .7) * (1 - .25 * u);
      for (const [bx, bz, bh, br] of bumps) h += bh * Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) / (br * br)) * (1 - edge);
      const across = Math.abs(x) / cut, floor = H * .22 + Math.abs(z) / hd * H * .3; // (the cut's floor rises toward its two mouths)
      if (across < 1) h = Math.min(h, floor + (h - floor) * smooth(.15, 1, across) ** .6);
      return Math.max(0, h); };
    const ys = []; for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const x = -hw + W * i / NX, z = -hd + D * j / NZ, h = height(x, z);
      ys.push(new THREE.Vector3(x + r.jit(.012) * W / NX * 20, h > .01 ? h * (.94 + .12 * r()) : 0, z + r.jit(.012) * D / NZ * 10)); }
    { const top = Math.max(...ys.map(p => p.y)); for (const p of ys) p.y *= H / top; } // (the crest at exactly the height asked: the far form is drawn to it)
    const V = (i, j) => ys[j * (NX + 1) + i], n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    // a face's colour: rock in strata by its height where it is steep (or in the cut), scrub where it is gentle, scree at the foot
    const colour = (a, b, c) => { e1.subVectors(b, a); e2.subVectors(c, a); n.crossVectors(e1, e2).normalize(); if (n.y < 0) n.negate();
      const y = (a.y + b.y + c.y) / 3, x = Math.abs(a.x + b.x + c.x) / 3, inCut = x < cut * 1.15 && y > H * .18;
      if (y < H * .06) return tone(mixc(C.mineRockPale, C.stone, .5), .9 + .2 * r());
      if (n.y > .72 && !inCut) return tone(mixc(C.village.shrub, C.moss, .4), .85 + .3 * r());
      const band = Math.sin(y / H * 19 + x * .02) * .5 + .5, rock = band > .7 ? C.mineRockPale : band < .25 ? C.mineRockDark : C.mineRock;
      return tone(n.y > .55 && !inCut ? mixc(rock, C.village.shrub, .45) : rock, .88 + .24 * r()); };
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) for (const t of [[V(i, j), V(i, j + 1), V(i + 1, j)], [V(i + 1, j), V(i, j + 1), V(i + 1, j + 1)]]) {
      if (t.every(p => p.y === 0)) continue; const c = colour(...t); P.tri(t[0], t[1], t[2], c); }
    const g = new THREE.Group(), m = new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true, roughness: .95, flat: true }));
    m.castShadow = m.receiveShadow = true; g.add(m); g.scale.setScalar(ctx.unit); return g;
  } });
