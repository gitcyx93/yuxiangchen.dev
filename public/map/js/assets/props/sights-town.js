import { Vector3 } from 'three';
import { defineAsset } from '../core/registry.js';
import { F } from '../parts/joinery.js';
import { at, mixc, tone } from '../parts/pieces.js';
import { awning, townAsset } from '../parts/sights-town.js';

// A salt-cured fish is tied behind the tail, head down. The split tail projects above the knot.
function salmon(J, M, r) {
  const C = J.C, skin = mixc(C.fauna.salmon, C.fish, r.range(.08, .5));
  const length = r.range(1.06, 1.34);
  J.part('oval', at(M, 0, -length * .53, 0), .31, length, .19, skin);
  J.part('oval', at(M, -.088, -length * .51, 0), .17, length * .87, .17, C.woodGrey);
  J.part('taper', at(M, 0, -.13, 0), .19, .31, .13, skin);
  for (const s of [-1, 1]) {
    J.part('taper', at(M, s * .067, .095, 0, 0, 0, -s * .63), .115, .24, .086, C.ironRed);
    J.part('oval', at(M, .06, -length * .89, s * .068), .044, .049, .025, C.ink);
    J.part('taper', at(M, .09, -length * .67, s * .089, 0, 0, -.6), .094, .2, .042, C.ironRed);
  }
  for (const y of [0, -.043]) J.part('round', at(M, 0, y, 0), .16, .038, .15, C.thatchCut);
}

defineAsset(townAsset('salmon-eaves', '町屋檐下的盐引鲑与暖帘', 12500, (J, r) => {
  const C = J.C;
  awning(J, at(F, 0, 3.29, 0), 10.4, 1.6, r);
  for (const x of [-4.8, -1.36, 1.36, 4.8]) {
    J.box(at(F, x, 1.49, 1.16), .14, 2.97, .14, C.templeWood);
    J.box(at(F, x, .04, 1.16), .29, .34, .29, C.stone);
    J.line(F, [x, 2.42, 1.16], [x, 3.03, .5], .12, .12, C.wood);
  }
  J.box(at(F, 0, 2.75, 1.16), 10.08, .13, .14, C.woodPale);
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
    const x = side * (1.7 + i * .55), knot = r.range(2.12, 2.35);
    J.line(F, [x, knot, 1.25], [x, 2.8, 1.22], .032, .032, C.thatchCut);
    salmon(J, at(F, x, knot, 1.25, r.jit(.51), 0, r.jit(.08)), r);
  }
  J.box(at(F, 0, 2.44, .4), 2.8, .085, .085, C.woodPale);
  for (let i = -2; i <= 2; i++) {
    const m = at(F, i * .49, 1.98, .42, r.jit(.08), -.1);
    J.box(m, .47, .92, .055, C.indigo);
    J.box(at(m, 0, -.32, .029), .47, .044, .012, C.banner);
  }
  J.box(at(F, 0, -.04, .78), 2.8, .32, 1.52, C.stoneCool);
}));

// Cold-hammered copper. Staggering each course makes the individual blows catch different light.
function beaker(J, r, x, z) {
  const C = J.C, copper = mixc(C.persimmon, C.ironRed, .42);
  const count = 44;
  // Spun foot, flared lip, rolled rim and the hollow interior, all one continuous sheet.
  const profile = [[1.94, .73], [2.21, .99], [2.25, 1.38], [2.76, 1.68], [3.16, 2.1], [3.41, 2.58],
    [3.57, 3.13], [3.7, 3.67], [3.82, 4.24], [3.99, 4.74], [4.12, 4.86], [4.08, 5.01], [3.89, 5.02],
    [3.72, 4.85], [3.57, 4.25], [3.44, 3.71], [3.3, 3.19], [3.13, 2.66], [2.8, 2.19], [2.34, 1.85], [1.94, 1.62]];
  let last;
  for (const [j, [size, y]] of profile.entries()) {
    const ring = Array.from({ length: count }, (_, i) => {
      const a = (i + .5 * (j % 2)) * 2 * Math.PI / count;
      const radius = size + r.jit(j >= 10 && j <= 13 ? .009 : .052);
      return new Vector3(x + Math.sin(a) * radius, y, z + Math.cos(a) * radius);
    });
    if (last) for (let i = 0; i < count; i++) {
      const k = (i + 1) % count;
      const edge = j < 3 || j >= 10 && j <= 13;
      const col = tone(edge ? C.gold : copper, r.range(.71, 1.42) * (j > 13 ? .52 : 1));
      J.cut.tri(last[i], last[k], ring[i], col);
      J.cut.tri(ring[i], last[k], ring[k], tone(col, r.range(.81, 1.35)));
    }
    last = ring;
  }
  J.part('round', at(F, x, 1.46, z), 4.23, .36, 4.23, C.ironRed);
}

defineAsset(townAsset('copper-portal', '燕市展馆前庭的锤起铜钵与锻锤', 5600, (J, r) => {
  const C = J.C;
  for (const s of [-1, 1]) {
    J.box(at(F, s * 1.22, 1.71, .43), 2.4, 3.3, .24, C.glass);
    for (let i = 0; i < 4; i++) J.box(at(F, s * (i * .78 + .06), 1.71, .59), .085, 3.4, .15, C.steel);
    J.box(at(F, s * .24, 1.4, .78), .085, .86, .12, C.gold);
    for (let i = 0; i < 10; i++) J.box(at(F, s * (2.66 + i * .28), 1.97, .54), .155, 3.94, .45, tone(C.ironRed, r.range(.91, 1.56)));
    J.part('round', at(F, s * 9.21, .09, 5.64), 8.24, .66, 8.24, C.stoneCool);
    J.part('round', at(F, s * 9.21, .56, 5.64), 7.78, .36, 7.78, C.stonePale);
  }
  for (let i = 0; i < 3; i++) J.box(at(F, 0, -.06 - i * .045, 2.99 + .22 * i), 6 + .7 * i, .63 - i * .06, 4.68 + .7 * i, tone(C.stonePale, 1 - i * .1));
  J.box(at(F, 0, 3.74, .71), 5.22, .62, 1.16, C.ironRed);
  beaker(J, r, -9.21, 5.64);
  // The low face of the hammer meets a copper blank on the raising stake.
  const hammer = at(F, 7.93, 4.7, 5.22, -.31, -.24, .68);
  J.part('round', at(F, 6.48, 1.49, 4.98), 2.76, 1.51, 2.76, C.woodPale);
  J.part('round', at(F, 6.48, 2.22, 4.98), 3.01, .39, 3.01, C.iron);
  J.part('round', at(F, 6.48, 2.53, 4.98), 3.26, .26, 3.26, C.persimmon);
  J.part('round', at(hammer, 0, -2.13, 0), .8, 6.49, .8, C.thatchCut);
  J.box(hammer, 4.52, 1.74, 1.92, C.slate);
  for (const s of [-1, 1]) {
    J.part('round', at(hammer, 2.46 * s, 0, 0, 0, 0, Math.PI / 2), 2.17, .69, 2.17, C.steel);
    J.box(at(hammer, .78 * s, 0, 0), .17, 1.82, 1.98, C.gold);
  }
  for (let i = 0; i < 4; i++) J.part('round', at(hammer, 0, -5 + i * .22, 0), .87, .16, .87, C.ironRed);
}));
