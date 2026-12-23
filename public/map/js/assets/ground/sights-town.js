import { Color, Vector3 } from 'three';
import { F } from '../parts/joinery.js';
import { at, mixc, tone } from '../parts/pieces.js';
import { ascent, slopes } from '../parts/sights-town.js';
import { defineAsset } from '../core/registry.js';
import { paving, townAsset } from '../parts/sights-town.js';

defineAsset(townAsset('town-lane', '旧街巷石铺路', 3000, (J, r, { path = [[0, -5], [1, 2], [4, 5]], breadth }) => {
  paving(J, r, path, breadth);
}, { breadth: { label: '巷宽（米）', min: 1, max: 4, step: .1, value: 2 } }, ['path']));

function hillside(J, r, sections) {
  const C = J.C, grass = new Color(J.ctx.look.colors.grass[J.ctx.season]).multiplyScalar(.58).toArray();
  let prev;
  for (const [z, h, w, toe, shift] of sections) {
    const row = [];
    for (const side of [-1, 1]) {
      const edge = [new Vector3(shift + side * w, h, z),
        new Vector3(shift + side * (w + (toe - w) * .38), h * r.range(.51, .86), z + r.jit(.38)),
        new Vector3(shift + side * toe, -.55, z + r.jit(.71))];
      row.push(...(side < 0 ? edge.reverse() : edge));
    }
    if (prev) for (let i = 0; i < 5; i++) {
      const base = mixc(grass, C.moss, i === 2 ? .16 : r.range(.15, .65));
      J.cut.tri(prev[i], prev[i + 1], row[i], tone(base, r.range(.87, 1.07)));
      J.cut.tri(row[i], prev[i + 1], row[i + 1], base);
    }
    prev = row;
  }
  // Broken rock and tufts just below the lip leave the walking surface clear.
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1], b = sections[i];
    for (const s of [-1, 1]) for (let j = 0; j < 5; j++) {
      const t = (j + r()) / 5, [z, h, w, , x] = a.map((v, k) => v + (b[k] - v) * t);
      J.part('oval', at(F, x + s * (w + .37), h - .47, z, r.jit(.4)), r.range(1.2, 2.2), r.range(.84, 1.54), r.range(1.1, 2.5), tone(r() < .37 ? C.stoneCool : grass, r.range(.7, 1.13)));
    }
  }
}

function climb(J, r, name) {
  const C = J.C, flights = ascent[name], shrine = name === 'koryu', width = shrine ? 3.7 : 2.18;
  for (let i = 1; i < flights.length; i++) {
    const [z, y] = slopes[name][i - 1], [end, top] = slopes[name][i];
    const x = flights[i - 1], dx = flights[i] - x, dz = end - z, rise = top - y;
    const len = Math.hypot(dx, dz), n = shrine ? 12 : Math.ceil(len / .63);
    const m = at(F, x, y, z, Math.atan2(-dx, -dz));
    for (let j = 0; j < n; j++) {
      const d = -(j + .5) * len / n, h = rise * (j + 1) / n;
      const stone = tone(shrine ? C.stonePale : C.gRoad, r.range(.82, 1.06));
      J.box(at(m, 0, h - .145, d), width, .48, len / n + .045, stone);
      if (shrine) {
        J.box(at(m, 0, h + .065, d + len / (2 * n)), width + .04, .059, .069, tone(stone, 1.16));
        for (const s of [-1, 1]) {
          J.part('oval', at(m, s * 2.14, h - .07, d, r.jit(.18)), .96, .79, .78, tone(C.stoneCool, r.range(.71, 1.15)));
          if (j % 3 === 0) J.part('oval', at(m, s * 2.53, h - .59, d), 1.46, 1.24, 1.62, tone(C.stone, r.range(.68, 1.2)));
        }
      }
    }
    if (shrine) for (const s of [-1, 1]) {
      const a = s * 1.57;
      for (let j = 0; j < 4; j++) J.part('round', at(m, a, rise * j / 4 + .63, -len * j / 4), .107, 1.17, .107, C.iron);
      for (const h of [.65, 1.2]) J.line(m, [a, h, 0], [a, rise + h, -len], .12, .12, C.woodPale, 'round');
    }
  }
}

defineAsset(townAsset('shrine-ascent', '高龙神社的石垣、长阶与双扶手', 29000, (J, r) => {
  hillside(J, r, slopes.koryu);
  climb(J, r, 'koryu');
  for (const s of [-1, 1]) J.part('round', at(F, s * 1.57, 9.24, -2), .12, 1.24, .12, J.C.iron);
  J.box(at(F, 0, 8.57, -2.4), 3.7, .25, .86, J.C.stonePale);
}));

defineAsset(townAsset('castle-earthworks', '春日山城的曲轮与折返山道', 26000, (J, r) => {
  const C = J.C;
  hillside(J, r, slopes.kasuga);
  climb(J, r, 'kasuga');
  for (const [z, y, a, b] of [[11, 2, -6.8, 5], [6, 4.2, -5.7, 8], [1, 6.4, -7, 3.4], [-10.9, 8, -6, 4]]) {
    for (let x = a; x < b; x += .86) {
      J.part('oval', at(F, x, y + .06, z, r.jit(.24)), 2.2, r.range(1.14, 1.88), 1.86, tone(C.moss, r.range(1.08, 1.44)));
      J.part('oval', at(F, x, y - .2, z + .82), 1.56, 1.25, 1.15, tone(C.soilWorn, r.range(.77, 1.07)));
    }
  }
}));

// The envelopes of two overlapping spurs, [x, z, half-span, run, summit]. The
// rock is one continuous skin. The last slope dips underneath the upper field.
export const spurs = [[-6.1, -13.1, 11.9, 7.5, 9.7], [3.2, -13.65, 13.1, 7.54, 13.5]];
function valleyWall(J, r) {
  const C = J.C, grass = new Color(J.ctx.look.colors.grass[J.ctx.season]).multiplyScalar(.6).toArray();
  function height(x, z) {
    const fold = .58 * Math.sin(.57 * x - .33 * z) + .31 * Math.cos(1.03 * x + .5 * z);
    let y = -.55;
    for (const [cx, cz, a, b, top] of spurs) {
      const u = (x - cx) / a, v = (z - cz + fold) / b;
      const d = Math.hypot(u, v + .13 * u);
      const rise = top * (1 - Math.pow(d, 1.66));
      // Round off the crease where the two shoulders merge.
      y = Math.max(y, rise) + .5 * Math.max(0, 1 - Math.abs(y - rise) / 2) ** 2;
    }
    const bed = .19 * Math.sin(x * .29 + y * 1.83) + .16 * Math.sin(x * .66 - z * .93);
    return y + bed;
  }
  const row = j => Array.from({ length: 56 }, (_, i) => {
    const x = -19.5 + i * .68 + r.jit(.13), z = -4.5 - j * .58 + r.jit(.11);
    return new Vector3(x, height(x, z) + r.jit(.095), z);
  });
  const cross = new Vector3(), edge = new Vector3();
  function rock(a, b, c) {
    if (Math.max(a.y, b.y, c.y) < 0) return;
    const up = cross.subVectors(b, a).cross(edge.subVectors(c, a)).normalize().y;
    const band = Math.sin(a.y * 1.61 + a.x * .27 - a.z * .42);
    const stone = mixc(C.woodGrey, C.stoneCool, .56 + .32 * band);
    const cover = a.y < 3.28 ? .92 : Math.min(1, Math.max(0, (up - .46) * 3.7 + .14 * band));
    J.cut.tri(a, b, c, tone(mixc(stone, mixc(C.moss, grass, .64), cover), r.range(.83, 1.08)));
  }
  let prev = row(0);
  for (let j = 1; j <= 32; j++) {
    const next = row(j);
    for (let i = 1; i < next.length; i++) {
      rock(prev[i - 1], prev[i], next[i]);
      rock(prev[i - 1], next[i], next[i - 1]);
      const p = next[i];
      if (p.y > 2.54 && p.y < 4.35 && p.z > -12 && r() < .25) {
        J.part('oval', at(F, p.x, p.y - .12, p.z, r.jit(.34)), r.range(.78, 1.82), .88, 1.35, tone(C.moss, r.range(.84, 1.51)));
      }
    }
    prev = next;
  }
}

defineAsset(townAsset('valley-benches', '秋山乡的岩壁与山田台地', 17000, (J, r) => {
  hillside(J, r, slopes.village);
  valleyWall(J, r);
  const C = J.C;
  for (let i = 0; i < 8; i++) J.box(at(F, 1.26, 1.18 + .163 * i, -3 - i * .28), 2.36, .42, .31, tone(C.stone, r.range(.78, 1.26)));
  for (let i = 0; i < 10; i++) J.box(at(F, -1.1, -.07 + .116 * i, 11 - i * .31), 2.5, .44, .35, tone(C.stonePale, r.range(.8, 1.09)));
}));
