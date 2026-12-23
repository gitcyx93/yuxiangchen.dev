// 岩坡、潮沟和岸上的构筑物共用一份布局。尺度为微缩景点的估值，+z 朝向观者。
import { defineAsset, buildAsset } from '../core/registry.js';
import { makeContext } from '../core/context.js';
import { IDENTITY, at } from '../parts/pieces.js';
import { quad, shoreline, v } from '../ground/coast.js';
import { coastRoad, sacredRope, bridgeAndBeacon } from '../props/coast.js';
import { rockArch, tideShelf } from '../ground/tide-shelf.js';

function sasagawa(s) {
  const { C, group, ctx, far, rock, crag, strand } = s;
  // One surviving opening of Megane-iwa and the outlying reef, not a uniform enlargement of the boat.
  rockArch(s, -5, -3, 7.1, 5, 4.6, 7.3);
  crag(-19, -3, 8.8, 9.4, 24, { lean: 2.8, cap: .34, green: .96 });
  crag(9, -3.1, 9.3, 8.7, 31, { lean: -2, tilt: .13, green: .93 });
  crag(16, -1, 6.8, 5.2, 17, { lean: -2, cap: .32 });
  crag(28, -6, 6.1, 6.2, 20, { lean: 2.2, cap: .21, tilt: .16 });
  crag(-30, 2, 6.4, 5, 10, { cap: .34 });
  crag(-40, -5, 4.4, 4, 7.5, { lean: 2, cap: .23 });
  crag(40, -2, 5.3, 4, 12, { lean: -3, cap: .35 });
  crag(23, 7, 5.8, 4.5, 6, { lean: -2.4 });
  strand(-36, 5, 21, -3, 77, 2.3); strand(6, 3, 19, 4, 64, 2.1); strand(25, -5, 14, 2, 33, 2);
  if (far) rock.box(at(IDENTITY, -6, 1, 9, -.24), 10, 1.15, 2.8, C.plasterWhite);
  else {
    const boat = buildAsset('boat', { length: 11 }, makeContext({ ...ctx, unit: 1 })).object;
    boat.position.set(-6, -.23, 9); boat.rotation.y = -.24; group.add(boat);
    rock.box(at(IDENTITY, -5, 1.45, 9.23, -.24), 4.95, 1.28, 2.25, C.curtain);
    rock.box(at(IDENTITY, -5.4, 2.2, 9.12, -.24), 6.6, .25, 2.67, C.plasterWhite);
    rock.box(at(IDENTITY, -7, 2.76, 8.8), .12, 1.15, .12, C.iron);
    rock.box(at(IDENTITY, -7.5, 3.15, 8.8), 1, .46, .09, C.red);
  }
}

function onogame({ crag, strand }) {
  crag(0, -2, 24, 15.4, 27, { lean: 3, back: -4, cap: .31, tilt: .11, green: .58, flowers: true });
  crag(-6, 7.2, 19, 10, 12, { lean: 3, back: -5, cap: .38, green: .28, flowers: true });
  crag(6, 11, 13, 7.5, 6, { back: -2, green: .26, flowers: true });
  crag(16, 1, 7, 7, 16, { lean: -4, tilt: .14, cap: .33, green: .95 });
  crag(-18, -4, 7, 9, 13, { lean: 3.6, cap: .32, green: .88 });
  strand(-26, -7, 1, 15, 52, 2.3); strand(25, -7, -6, 19, 55, 2.8);
}

function manjojiki(s) {
  tideShelf(s);
  s.strand(-24, 9, 14, 7, 54, 1.55, .58); s.strand(16, -13, 11, 16, 47, 2.1, .56);
}

function oyashirazu(s) {
  const { crag, strand } = s;
  crag(-13, -6.7, 15, 8.8, 22, { lean: 4.4, back: -3, cap: .53, green: .85 });
  crag(4, -7, 18, 10, 29, { lean: -3.6, back: -2.5, tilt: .13, green: .83 });
  crag(18, -6, 13, 6, 16, { lean: -6.4, back: -2, cap: .44, green: .86 });
  crag(-24, -4.4, 6.8, 5.9, 12.5, { lean: 2.3, cap: .31 });
  crag(22, 12, 6.1, 4, 3.6, { cap: .63 });
  coastRoad(s, false);
  strand(-29, 10.4, 58, .1, 147, 2.1); strand(-21, 12, 36, 2.1, 63, 1.68);
}

function echigo(s) {
  const { crag, strand } = s;
  rockArch(s, 0, -2, 4.65, 6.2, 6, 6.5, true);
  crag(-14.6, -2, 11, 12, 23, { lean: 3, back: -1, cap: .38, green: .84 });
  crag(13.5, -2, 10.2, 10, 18.5, { lean: -1.5, cap: .49, green: .77 });
  crag(-1, -3, 9, 6, 20, { base: 12, lean: -3, green: .81 });
  crag(21, 2, 6, 5.1, 10, { lean: -2, cap: .28 });
  crag(-18, 10, 6.8, 4.6, 7, { lean: 1.3 });
  coastRoad(s, true);
  strand(-20, 11, 12, 2, 39, 2.2); strand(10, 8.5, 14, -1, 34, 2.35);
  strand(-5.6, 9, 0, 11, 44, 1.35); strand(5.6, 10, 0, 10, 44, 1.4);
}

function futatsugame({ crag, strand, rock, C, bed }) {
  // An hourglass beach curves from the saddle to the shore. The dark line is wet sand.
  let prev;
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, x = 6 * Math.sin(t * 4.1) - 3, z = t * 28 - 4, w = 3 + 27 * (t - .5) ** 2;
    const line = [[-1.2, bed], [-1, .56], [-.81, .73], [0, 1.14], [.75, .8], [1, .55], [1.2, bed]].map(([d, y]) => v(x + w * d, i === 14 ? bed : y, z + 1.6 * d));
    if (prev) for (let j = 0; j < 6; j++) quad(rock, prev[j], line[j], line[j + 1], prev[j + 1], [C.stoneCool, C.gRoad, C.house.mortar, C.stonePale, C.gRoad, C.stoneCool][j]);
    prev = line;
  }
  crag(-10, -4.8, 15, 12.3, 20.5, { lean: -1.4, cap: .35, green: .66, tilt: .12 });
  crag(12, -3, 12.4, 10.8, 14.7, { lean: -1.7, cap: .49, green: .65 });
  crag(-1, -4, 9.7, 7.1, 7, { green: .77 });
  crag(-20, 1, 7.6, 5.5, 9, { lean: 3.5, green: .93 });
  crag(21, -2, 6.3, 6.6, 8, { lean: -3, cap: .36 });
  strand(-25, 5, 19, 3, 78, 2.2); strand(6, 6, 20, -3, 60, 1.95);
}

function sado(s) {
  const { crag, strand } = s;
  crag(-12, -1, 9.4, 8.1, 22, { cap: .42, lean: 2.5, tilt: .15, warm: .54 });
  crag(-17, 1, 6, 6, 12.2, { lean: 1.9, cap: .29, warm: .54 });
  crag(11.4, .6, 7.8, 6.4, 15, { cap: .33, lean: 1.3, warm: .62 });
  crag(17, 1, 5, 4, 7.7, { lean: -2.4 });
  crag(-3, 5, 4, 3.2, 3.4); crag(1.3, -4, 5.4, 3.6, 2.8);
  strand(-24, 4, 24, 4, 86, 2.1); strand(2, 6, 22, -2, 60, 2.35); strand(-2, -3, 6, 3, 32, 1.2);
  sacredRope(s);
}

function benten(s) {
  const { crag, strand } = s;
  crag(-29, 2, 6.6, 6.8, 3.1, { cap: .75 });
  crag(10, -.5, 12.4, 10.2, 6.4, { lean: 1.4, cap: .68 });
  crag(14, -.6, 7.7, 6.2, 8.4, { cap: .61 });
  crag(5, -3, 7, 6.1, 7.8, { lean: 1.5, cap: .57, green: .95 });
  crag(20, 3.9, 6, 4.7, 4.9); crag(2.8, 6, 5.3, 4, 3.1);
  strand(-34, 5, 9, 3, 42, 1.56); strand(0, 7, 19, 2, 80, 2); strand(21, 7, 4, -10, 56, 2.5);
  bridgeAndBeacon(s);
}

export const COAST = [
  ['sasagawa', '笹川流', sasagawa, 48, 17],
  ['onogame', '大野龟', onogame, 38, 27],
  ['manjojiki', '万叠敷', manjojiki, 41, 27],
  ['oyashirazu', '亲不知·子不知', oyashirazu, 41, 27],
  ['echigo_nanaura', '越后七浦海岸', echigo, 40, 28],
  ['futatsugame', '二龟', futatsugame, 42, 29],
  ['sado_nanaura', '七浦海岸', sado, 38, 23],
  ['benten_iwa', '弁天岩', benten, 42, 23],
];
for (const [id, label, layout] of COAST) {
  defineAsset({ name: 'coast-' + id, label, inputs: ['distant'], budget: { triangles: 120000 },
    build({ distant = false }, ctx) {
      const shore = shoreline(ctx, distant);
      layout(shore);
      return shore.finish();
    } });
}
