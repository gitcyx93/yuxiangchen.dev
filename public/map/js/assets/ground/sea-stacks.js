// Sea stacks (尖阁湾), in metres, y = 0 the sea. Sizes and arrangement [est]; js/nature-sight-models.js sets them on the map.
import { defineAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { shoreline } from './coast.js';

// Each stack is one tall crag and what the sea has left round its foot: a lower shoulder leaning on it, a broken stump,
// a skirt of fallen stones. [x, z, half width, height, lean]
const STACKS = [
  [-20, -83, 8.5, 31, 2.2], [-34, -72, 5.2, 21, -1.8], [-27, -52, 7.2, 36, -2.4], [-45, -57, 4.4, 15, 1.4],
  [-22, -29, 6.4, 24, 1.8], [-39, -33, 7.4, 33, 2.8], [-57, -39, 3.6, 11, -1], [-30, -8, 5.2, 28, -1.6],
  [-24, 14, 7.6, 34, 2], [-20, 41, 5, 22, 1.7], [-54, 84, 4, 13, 1.2], [-33, 74, 7, 30, -2.6],
];
defineAsset({ name: 'sea-stacks', label: '海蚀柱群（尖阁湾）', inputs: ['stacks'], budget: { triangles: 90000 },
  build({ stacks = STACKS }, ctx) {
    const s = shoreline(ctx, false), r = rng(ctx.seed + 17);
    for (const [x, z, w, h, lean] of stacks) {
      const slim = h / w > 4, a = r() * Math.PI * 2, c = Math.cos(a), n = Math.sin(a);
      s.crag(x, z, w * r.range(.86, 1.1), w * r.range(.74, 1.02), h, { lean, back: r.jit(1.8), cap: slim ? .36 : .52, tilt: r.range(.09, .16), green: .84, warm: r.range(.1, .34) });
      s.crag(x + c * w * .82, z + n * w * .82, w * .66, w * .56, h * r.range(.42, .66), { lean: -c * w * .2, back: -n * w * .2, cap: .3, tilt: .15, green: .94, warm: r.range(.1, .34) });
      if (h > 18) s.crag(x - n * w * 1.05, z + c * w * 1.05, w * .42, w * .5, h * r.range(.16, .3), { cap: .42, tilt: .18, green: 2 });
      s.strand(x - w * 1.25, z - w * .5, w * 2.5, w, Math.round(9 + w * 2.4), 1.5, .1);
      s.strand(x - w * .6, z + w * .9, w * 1.3, w * .4, Math.round(5 + w * 1.3), 1.9, .05);
    }
    return s.finish();
  } });
