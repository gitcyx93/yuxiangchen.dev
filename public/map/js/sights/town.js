import { ascent, slopes } from '../assets/parts/sights-town.js';
import { spurs } from '../assets/ground/sights-town.js';
import { forgeBays, sheetCopper } from '../assets/buildings/sights-town.js';
import { LOOK } from '../assets/core/look.js';
export { townPlaces } from '../assets/scenes/sights-town.js';

const C = LOOK.albedo;
function hill(B, name) {
  const rows = slopes[name], turns = ascent[name];
  for (let i = 1; i < rows.length; i++) {
    const [z, h, w, toe, x] = rows[i - 1], [end, y, width, spread, shift] = rows[i];
    if (Math.max(h, y) > 0) {
      const m = B.round((w + width) / 2, (toe + spread) / 2, (h + y) / 2, (x + shift) / 2, 0, (z + end) / 2, C.moss, 1.33);
      m.scale.z = (z - end + 1.8) / (toe + spread);
    }
    if (turns && i < turns.length) {
      const dx = turns[i] - turns[i - 1], run = Math.hypot(dx, z - end);
      const a = B.box(name === 'koryu' ? 3.7 : 2.18, .28, Math.hypot(run, y - h), turns[i - 1] + dx / 2, (y + h) / 2, (z + end) / 2, C.stonePale);
      a.rotation.set(Math.atan2(y - h, run), Math.atan2(-dx, z - end), 0, 'YXZ');
    }
  }
  return Math.max(...rows.map(row => row[1]));
}

export const townBlocks = {
  'shrine-ascent': B => hill(B, 'koryu'),
  'castle-earthworks': B => hill(B, 'kasuga'),
  'valley-benches'(B) {
    hill(B, 'village');
    for (const [x, z, a, b, h] of spurs) {
      B.round(.55 * b, b, h * .68, x, 0, z, C.stone).scale.x = a / b;
      B.round(.22 * b, .57 * b, h * .34, x, .66 * h, z, C.moss, 1.25).scale.x = a / b;
    }
    return Math.max(...spurs.map(s => s[4]));
  },
  'minka-thatch'(B, { length, width, pitch }) {
    const rise = (width / 2 + 1) * pitch;
    B.box(length, 2.6, width, 0, 0, 0, C.templeWood);
    B.frustum(length / 2 + 1, width / 2 + 1, length * .33, .15, rise, 2.6, C.thatch);
    return 2.6 + rise;
  },
  'snow-cellar'(B) {
    B.box(11, 5.32, 9, 0, 0, 0, C.plasterWhite);
    B.box(11.8, .34, 9.6, 0, 5.32, 0, C.steel);
    B.box(3.8, 3.72, .14, 0, 0, 4.52, C.innWood);
    B.box(4.7, .3, 1.8, 0, 3.62, 4.47, C.concreteOld);
    for (const s of [-1, 1]) B.box(.74, .95, .74, s * 3.52, 5.6, -2.8, C.mullion);
    return 6.55;
  },
  'copper-workshop'(B) {
    B.box(32.56, 1.14, 16.58, 0, 0, 0, C.ironRed);
    for (const z of forgeBays) {
      B.box(32.5, 2.24, .22, 0, 1.04, z + 2.65, C.curtain);
      B.box(33.3, .24, 6.13, 0, 2.1, z, sheetCopper(C)).rotation.x = -Math.atan2(2.18, 5.5);
    }
    return 3.43;
  },
  'copper-portal'(B) {
    B.box(5, 3.73, .7, 0, 0, .12, C.glass);
    for (const s of [-1, 1]) B.round(3.9, 4.12, .74, s * 9.21, 0, 5.64, C.stonePale);
    B.round(4.1, 2.04, 4.22, -9.21, .74, 5.64, C.persimmon, .68);
    B.round(3.7, 3.7, .08, -9.21, 4.94, 5.64, C.ironRed);
    B.round(1.55, 1.44, 1.86, 6.48, .74, 4.98, C.woodPale);
    B.box(5.63, 1.94, 1.95, 7.93, 3.73, 5.22, C.iron).rotation.set(-.24, -.31, .68, 'YXZ');
    B.box(.8, 5.6, .8, 9.5, .09, 6.09, C.thatchCut).rotation.set(-.24, -.31, .68, 'YXZ');
    return 7.42;
  },
  'pond-villa'(B) {
    B.box(17.4, 3.38, 10.45, 0, 0, .73, C.templeWood);
    B.box(17.4, 1.8, .16, 0, .88, 5, C.paper, .68);
    B.box(19.1, .26, 12, 0, 3.38, .37, C.tile);
    B.box(14.2, 3.1, 8.6, 0, 3.61, .7, C.wood);
    B.box(14.2, 1.9, .13, 0, 4, 5.04, C.paper, .65);
    B.box(14.3, .2, .18, 0, 4.65, 5.19, C.wood);
    B.frustum(8.49, 5.13, 4.53, .2, 2.98, 6.7, C.tile, 0, .62);
    return 9.68;
  },
  'salmon-eaves'(B) {
    B.box(10.4, .24, 1.6, 0, 2.95, .8, C.tile);
    for (const s of [-1, 1]) {
      B.box(.16, 2.98, .16, s * 4.8, 0, 1.16, C.wood);
      for (let i = 0; i < 6; i++) B.box(.32, 1.29, .17, s * (1.7 + i * .55), .99, 1.25, C.fauna.salmon);
    }
    B.box(2.42, .89, .09, 0, 1.55, .4, C.indigo);
    return 3.2;
  },
  shed(B, { width, height, length }) {
    const rise = (width / 2 + .5) * .42;
    B.box(length, height, width, 0, 0, 0, C.wood);
    B.gable(length + 1, width / 2 + .5, rise, height + .16, C.woodGrey);
    return height + .16 + rise;
  },
  'shipwright-house'(B, { nose }) {
    const n = nose < 4 ? 6 : 1;
    for (let i = 0; i < n; i++) {
      const t = (i + .5) / n, w = 7.4 + (nose - 7.4) * t, z = 10 * t - 5;
      B.box(w, 5.22, 10 / n, 0, 0, z, C.templeWood);
      B.frustum(w / 2 + .4, 5 / n + .35, .1, 5 / n + .35, .25 * w + .2, 5.2, C.tile, 0, z);
    }
    return 7.25;
  },
  'edge-plants'(B, { length, breadth }) {
    B.box(length, .22, breadth, 0, 0, breadth / 2, C.leaf);
    return .22;
  },
  'town-lane'(B, { path, breadth }) {
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1], dx = path[i][0] - x, dz = path[i][1] - z;
      B.box(breadth, .05, Math.hypot(dx, dz), x + dx / 2, 0, z + dz / 2, C.stonePale).rotation.y = Math.atan2(dx, dz);
    }
    return .05;
  },
};
