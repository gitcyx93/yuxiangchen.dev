import { Vector3 } from 'three';
import { defineAsset } from '../core/registry.js';
import { hipRoof } from '../parts/hip-roof.js';
import { F } from '../parts/joinery.js';
import { at, mixc, tone } from '../parts/pieces.js';
import { awning, screen, townAsset } from '../parts/sights-town.js';

// Shukunegi. The shipwrights' offcuts overlap horizontally on both diverging walls.
// A short, flat nose leaves just enough space for one shutter. The ridge runs into it.
defineAsset(townAsset('shipwright-house', '宿根木的船板三角屋', 14000, (J, r, { nose }) => {
  const C = J.C, half = z => 3.7 + (nose / 2 - 3.7) * (z + 5) / 10;
  const board = tone(C.templeWood, r.range(.9, 1.36));
  function wall(m, w, bays) {
    J.box(at(m, 0, 2.65, -.08), w, 5.4, .15, C.dark);
    J.box(at(m, 0, .04, 0), w, .5, .29, C.stoneCool);
    for (let i = 0; i < 24; i++) J.box(at(m, 0, .37 + i * .21, .04 + r.jit(.009), 0, -.12 + r.jit(.016)), w, .224, .074, tone(board, r.range(.68, 1.22)));
    for (const h of [2.57, 5.21]) J.box(at(m, 0, h, .1), w, .16, .16, C.wood);
    for (const x of [-w / 2, 0, w / 2]) J.box(at(m, x, 2.74, .1), .14, 5.07, .14, C.wood);
    for (let i = 0; i < bays; i++) {
      const x = ((i + .5) / bays - .5) * w, width = Math.min(1.56, w / bays - .45);
      screen(J, at(m, x, 3.87, .18), width, 1.18, i % 2 ? C.glass : C.paper, 6);
      awning(J, at(m, x, 4.63, .16), width + .42, .44, r);
      if (bays === 3) screen(J, at(m, x, 1.44, .19), 1.58, 1.48, C.glass, 9);
    }
  }
  for (const s of [-1, 1]) {
    wall(at(F, 0, 0, 5 * s, s > 0 ? 0 : Math.PI), 2 * half(5 * s), s > 0 ? 1 : 2);
    const inset = half(-5) - half(5);
    const m = at(F, s * half(0), 0, 0, s * Math.atan2(10, inset));
    wall(m, Math.hypot(10, inset), 3);
    if (s > 0) {
      const entry = at(m, 1.68, 0, .18);
      screen(J, at(entry, 0, 1.31, 0), 1.49, 2.3, C.shoji, 8);
      awning(J, at(entry, 0, 2.63, -.08), 2.14, .94, r);
      J.box(at(entry, 0, -.035, .33), 1.96, .37, .83, C.stonePale);
    }
    const w = half(5 * s), point = (x, y) => new Vector3(x * s, y, s * 5);
    J.cut.tri(point(-w, 5.25), point(w, 5.25), point(0, 5.25 + w * .5), board);
  }
  // Fan the tiled falls into the prow, with thick barge boards and raised seams.
  for (const s of [-1, 1]) {
    const roof = (u, z) => new Vector3(s * u * (half(z) + .39), 5.37 + half(z) * .5 - u * (half(z) + .39) * .5, z);
    const line = (a, b, w, h, c) => J.line(F, a.toArray(), b.toArray(), w, h, c);
    for (let i = 0; i < 36; i++) {
      const z = (i - 18) * .3, a = roof(0, z), b = roof(1, z), c = roof(1, z + .3), d = roof(0, z + .3);
      const tile = tone(C.tile, r.range(.9, 1.44));
      J.cut.tri(a, s > 0 ? d : b, c, tile);
      J.cut.tri(a, c, s > 0 ? b : d, tile);
      line(a, b, .074, .084, tone(tile, 1.25));
      if (i % 4 === 1) J.part('oval', at(F, ...roof(.75 + r.jit(.045), z + r.jit(.11)).toArray()), .34, .21, .29, C.stone);
    }
    line(roof(1, -5.4), roof(1, 5.4), .19, .23, C.dark);
    for (const z of [-5.4, 5.4]) line(roof(0, z), roof(1, z), .22, .25, C.woodGrey);
  }
  J.line(F, [0, 5.44 + half(-5.46) / 2, -5.46], [0, 5.44 + half(5.46) / 2, 5.46], .28, .27, C.slate);
}, { nose: { label: '临巷端面宽（米）', min: 1.5, max: 7.4, step: .1, value: 1.6 } }));

// Deep insulated portal, double boarded doors, and covered intake above the snow store.
defineAsset(townAsset('snow-cellar', '雪室与双层仓门', 9600, (J, r) => {
  const C = J.C;
  J.box(at(F, 0, 2.63, -.35), 11, 5.48, 8.3, C.plasterWhite);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const x = s * (2.02 + i * .366);
      J.box(at(F, x, 2.64, 4.03 + r.jit(.012)), .36, 5.3, .94, tone(C.plasterWhite, r.range(.85, 1)));
      J.box(at(F, x, .44, 4.08), .362, 1, .94, C.concreteOld);
    }
    for (let i = 0; i < 13; i++) J.box(at(F, s * 5.49, .42, (i - 6) * .68), .14, 1.05, .65, tone(C.stone, r.range(.9, 1.1)));
    J.box(at(F, s * 2, 1.85, 4.61), .42, 3.7, 1.51, C.stoneCool);
    for (let j = 0; j < 8; j++) J.box(at(F, s * (.14 + j * .22), 1.92, 3.96), .207, 3.52, .18, tone(C.innWood, r.range(.74, 1.45)));
    for (const y of [.64, 2.94]) J.box(at(F, s * .91, y, 4.08), 1.66, .15, .07, C.iron);
    J.box(at(F, s * .21, 1.64, 4.15), .07, .56, .12, C.steel);
  }
  J.box(at(F, 0, 4.58, 4.04), 4, 1.96, .96, C.plaster);
  J.box(at(F, 0, 3.77, 4.54), 4.7, .29, 1.85, C.concreteOld);
  J.box(at(F, 0, .01, 4.71), 4.68, .3, 1.95, C.stonePale);
  J.box(at(F, 0, 5.38, 0), 11.82, .31, 9.63, C.woodGrey);
  for (let i = 0; i < 24; i++) J.box(at(F, (i - 11.5) * .49, 5.56, 0), .477, .11, 9.69, tone(C.steel, r.range(.71, .93)));
  for (const s of [-1, 1]) {
    J.part('round', at(F, s * 3.52, 5.91, -2.8), .55, .72, .55, C.steel);
    J.part('round', at(F, s * 3.52, 6.25, -2.8), .69, .24, .69, C.dark);
    J.part('taper', at(F, s * 3.52, 6.47, -2.8), .99, .24, .99, C.mullion);
  }
}));

// Copper-clad sawtooth bays. Daylight enters through the upright face of each tooth.
export const forgeBays = [-5.5, 0, 5.5];
export const sheetCopper = C => mixc(C.brick, C.persimmon, .19);

defineAsset(townAsset('copper-workshop', '金属工坊的铜皮锯齿顶与高侧窗', 9800, (J, r) => {
  const C = J.C, copper = sheetCopper(C);
  J.box(at(F, 0, .52, 0), 32.56, 1.24, 16.58, C.ironRed);
  J.box(at(F, 0, .21, 0), 33.21, .29, 16.94, C.wood);
  for (const z of forgeBays) {
    const pitch = Math.atan2(2.18, 5.5), roof = at(F, 0, 2.22, z, 0, -pitch);
    for (let i = 0; i < 36; i++) {
      const x = (i - 17.5) * .924;
      J.box(at(roof, x, 0, 0), .93, .18, 6.11, tone(copper, r.range(.79, 1.21)));
      J.box(at(roof, x - .45, .099 + r.jit(.008), 0), .075, .115, 6.16, tone(copper, 1.58));
    }
    J.box(at(F, 0, 3.34, z + 2.78), 33.29, .19, .26, tone(C.gold, .76));
    J.box(at(F, 0, 2.15, z + 2.65), 32.52, 2.27, .17, C.curtain);
    for (let i = -9; i <= 9; i++) J.box(at(F, i * 1.8, 2.14, z + 2.76), .115, 2.2, .21, C.iron);
    for (const s of [-1, 1]) {
      const edge = (h, d) => new Vector3(s * 16.24, h, z + d);
      const low = edge(1.1, -2.75), tip = edge(3.3, 2.75), foot = edge(1.1, 2.75);
      J.cut.tri(low, s > 0 ? tip : foot, s > 0 ? foot : tip, tone(copper, .84));
    }
  }
}));

// A two-storey garden room. Both galleries are walkable strips outside the sliding screens.
defineAsset(townAsset('pond-villa', '临池别邸、二层栏杆与缘侧', 19500, (J, r) => {
  const C = J.C;
  for (const upper of [false, true]) {
    const y = upper ? 3.72 : .52, a = upper ? 7.1 : 8.7, b = upper ? 3.6 : 4.5;
    const deck = b + 1.46;
    J.box(at(F, 0, y + 1.48, 0), 2 * a, 3.08, 2 * b, C.wood);
    for (const s of [-1, 1]) {
      for (let j = 0; j < 14; j++) J.box(at(F, s * (a + r.jit(.009)), y + j * .22 + .1, 0, 0, 0, s * .12), .14, .22, b * 2, tone(C.innWood, r.range(.8, 1.34)));
      for (let i = -1; i <= 1; i++) screen(J, at(F, s * (a + .09), y + 1.61, 2.24 * i, s * Math.PI / 2), 1.42, 1.34, C.glass, 6);
    }
    for (let i = 0; i < 6; i++) {
      const x = a * ((i + .5) / 3 - 1);
      screen(J, at(F, x, y + 1.17, b + .025), a / 3 - .19, 2.18, i === 2 || i === 3 ? C.curtain : C.shoji, 5);
      screen(J, at(F, x, y + 1.56, -b - .025, Math.PI), a / 3 - .4, 1.39, C.paper, 6);
      for (let j = 0; j < 9; j++) {
        const u = x + (j - 4) * a / 27;
        J.box(at(F, u, y - .09, b + .71), a / 27 - .013, .17, 1.56, tone(C.woodPale, r.range(.62, 1.15)));
        if (upper) J.box(at(F, u, y + .58, deck - .13), .057, .87, .07, C.wood);
      }
    }
    for (let i = -3; i <= 3; i++) {
      J.box(at(F, i * a / 3, y + 1.41, deck - .12), .16, 3.28, .16, C.templeWood);
      if (!upper) J.box(at(F, i * a / 3, .12, deck - .12), .39, .52, .4, C.stone);
    }
    if (upper) for (const h of [.15, 1.04]) J.box(at(F, 0, y + h, deck - .13), 2 * a + .22, .113, .21, C.woodPale);
    J.box(at(F, 0, y + 2.78, deck - .12), 2 * a + .4, .23, .24, C.wood);
    J.box(at(F, 0, y - .18, 0), 2 * a + .07, .42, 2 * b, C.woodGrey);
    if (!upper) {
      J.box(at(F, 0, .02, 0), 17, .38, 8.69, C.stone);
      awning(J, at(F, 0, 3.55, b + .32), 19.1, 1.76, r);
      for (const s of [-1, 1]) awning(J, at(F, s * 7.08, 3.85, -.15, s * Math.PI / 2), 10.52, 2.56, r);
      awning(J, at(F, 0, 3.84, -3.5, Math.PI), 19.12, 2.2, r);
    }
  }
  hipRoof(J, at(F, 0, 0, .62), r, { a: 8.49, b: 5.13, eave: 6.78, rise: 2.83, inset: 3.96, base: C.tile, shrine: true });
  for (let i = -7; i <= 7; i++) J.part('round', at(F, i * .61, 9.83, .62, Math.PI / 2, Math.PI / 2), .35, .612, .35, tone(C.tile, r.range(.83, 1.29)));
}));
