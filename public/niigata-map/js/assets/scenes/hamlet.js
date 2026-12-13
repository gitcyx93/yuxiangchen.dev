// Scene: a Niigata farm hamlet. It only places assets (buildings/farmhouses.js, props/village.js) and draws nothing
// itself: a thatched chumon-zukuri farmhouse (the main house and a wing meeting in an L), an annex, a tiled house
// across the yard, a kura, a shed, a torii with a wayside shrine, lanterns, firewood, hasa racks.
// The layout is the one tried in the art reference (docs/art-baseline/tiny-glade-replica/viewer, ?japan), in metres,
// the yard at the origin; each thing stands on ctx.heightAt.
import * as THREE from 'three';
import { defineAsset, buildAsset } from '../core/registry.js';
import { makeContext, grassCover } from '../core/context.js';

// [asset, x, z, turn (radians), params]
const PLAN = [
  ['minka-thatch', 0, 0, 0, { length: 14.6, width: 6.4 }],
  ['minka-thatch', 7.6, 5.4, Math.PI / 2, { length: 7.6, width: 5.6, veranda: 0, moss: .7 }],
  ['firewood', -2.2, 3.55, 0, { length: 3.4 }],
  ['shed', -11.5, 6.2, Math.PI / 2, { length: 7.2, width: 3.6 }],
  ['house-tiled', -15.5, -3.5, 1.25, { length: 12.3, width: 4.6 }],
  ['kura', 14.5, -9.5, -.5, { length: 5.6, width: 4.4 }],
  ['torii', -9, -16, .3, {}], ['hokora', -10.2, -19.6, .3 + Math.PI, {}],
  ['stone-lantern', -7.3, -15.2, 0, {}], ['stone-lantern', -10.8, -14.4, 0, {}], ['stone-lantern', -5, -6.5, 0, {}],
  ['ajisai', -4.6, -5.2, 0, { size: 1.2 }], ['ajisai', -6.2, -4.6, 0, { size: .9, pink: .7 }], ['ajisai', 4.5, -5.6, 0, { size: 1 }],
  ['susuki', 12, -4, 0, { count: 4, spread: 1.6 }], ['susuki', -12.5, -12, 0, { count: 3 }], ['higanbana', -7.5, -11.5, 0, { count: 24, spread: 2 }],
  ['egret', 3, -13, 2.2, {}], ['egret', 5.2, -12.2, .4, {}], ['toki', -2, -11.5, 1.2, {}], ['toki', -3.1, -12.6, 3.4, {}], ['duck', 1, -9.2, .7, {}], ['duck', 1.6, -9.6, 1.5, {}], ['duck', .6, -9.9, 2.9, {}],
  ['hasa', 8, -17, .2, { length: 9, sheaves: 1 }], ['hasa', 5, -21, .2, { length: 7.5, sheaves: 1 }],
];
export const HAMLET_PLAN = PLAN;
// Where grass keeps off (metres, the yard at the origin): each building's floor with a worn margin, the yard before the
// farmhouse, and the paths from it to the gate, the tiled house and the kura. 0 grass … 1 bare.
const FOOT = PLAN.flatMap(([name, x, z, turn, { length, width, veranda }]) => {
  const c = Math.cos(turn), s = Math.sin(turn);
  const rect = (hl, hw, dx = 0, dz = 0) => ({ x: x + c * dx + s * dz, z: z - s * dx + c * dz, c, s, hl, hw });
  if (name === 'hokora') return [rect(.66, .55)]; // slightly turned stone plinth
  if (!length || !width) return [];
  const faces = [rect(length / 2 + .3, width / 2 + .3)]; // foundation stones project beyond the walls
  const tiled = name === 'house-tiled';
  if ((tiled && length > 6) || (name === 'minka-thatch' && veranda !== 0 && length > 8)) {
    const left = -length / 2 + (tiled ? 1.82 : 3.64), right = length / 2 - 1.82, depth = tiled ? .95 : 1.05;
    faces.push(rect((right - left) / 2, depth / 2, (left + right) / 2, -(width + depth) / 2));
  }
  return faces;
});
const STONES = PLAN.filter(([name]) => name === 'stone-lantern');
const EDGE_WIDTH = .85, EDGE_DENSITY = 1.65;
const ramp = t => Math.max(0, Math.min(1, t));
const PATHS = [[[0, -4], [-3, -10], [-8.6, -15.4], [-9.6, -18.5]], [[-3, -6], [-11, -6.5]], [[3, -6], [11.5, -8]], [[-3, -10], [2, -16], [6, -18]]];
const seg = (x, z, ax, az, bx, bz) => { const ex = bx - ax, ez = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez))); return Math.hypot(x - ax - ex * t, z - az - ez * t); };
export function hamletCover(x, z, edgeWidth = EDGE_WIDTH, edgeDensity = EDGE_DENSITY) {
  let wall = Infinity;
  for (const f of FOOT) {
    const dx = x - f.x, dz = z - f.z, a = Math.abs(dx * f.c - dz * f.s) - f.hl, b = Math.abs(dx * f.s + dz * f.c) - f.hw;
    wall = Math.min(wall, Math.hypot(Math.max(0, a), Math.max(0, b)) + Math.min(0, Math.max(a, b)));
  }
  for (const [, sx, sz] of STONES) wall = Math.min(wall, Math.hypot(x - sx, z - sz) - Math.SQRT2 * .3);
  let d = Infinity;
  for (const p of PATHS) for (let i = 1; i < p.length; i++) d = Math.min(d, seg(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) - .9);
  d = Math.min(d, Math.hypot(x, (z + 5.5) * 1.5) - 6.5); // the yard before the veranda
  const worn = ramp(d / 1.6), contact = ramp(wall / .18);
  const fringe = edgeWidth > 0 ? 1 - ramp(wall / edgeWidth) : 0;
  return { remove: 1 - worn * contact, height: worn * contact * (1 - .66 * fringe), density: 1 + (edgeDensity - 1) * fringe };
}
// Existing scalar consumers only need the removal channel.
export function hamletKeepOff(x, z) { return hamletCover(x, z).remove; }
// Derive planting segments from the same paths and house dimensions as the yard.
// Shorten the ends near junctions; leave room beside doors and under the veranda.
function plantVerges(group, own, seed) {
  let serial = 0;
  function bed(x, z, tx, tz, length, habitat, breadth) {
    const params = { length, heading: Math.atan2(tz, tx) * 180 / Math.PI, habitat, breadth };
    const o = buildAsset('edge-plants', params, makeContext({ ...own, seed: seed * 23 + serial++,
      heightAt: (lx, lz) => own.heightAt(x + lx, z + lz) })).object;
    o.position.set(x, 0, z); group.add(o);
  }
  for (const path of PATHS) for (let i = 1; i < path.length; i++) {
    const [x,z] = path[i-1], [ex,ez] = path[i], len = Math.hypot(ex-x,ez-z), tx = (ex-x)/len, tz = (ez-z)/len;
    for (const side of [-1,1]) {
      const t = .5 + side*.07;
      bed(x+(ex-x)*t-tz*side*1.04, z+(ez-z)*t+tx*side*1.04, tx*side, tz*side, len*.64, 1, .65);
    }
  }
  for (const [name,x,z,turn,{length,width,veranda}] of PLAN) {
    if (!length || !width) continue;
    const tx = Math.cos(turn), tz = -Math.sin(turn), nx = -tz, nz = tx;
    const apron = ((name === 'minka-thatch' && veranda !== 0 && length > 8) || name === 'house-tiled') ? 1.2 : .26;
    // Front and gable have different tangents; an offset along the front keeps the entrance free.
    const shift = name === 'kura' ? .34 : .18, span = name === 'kura' ? .31 : .52;
    bed(x-nx*(width/2+apron)+tx*length*shift, z-nz*(width/2+apron)+tz*length*shift, -tx,-tz,length*span,2,.50);
    bed(x+tx*(length/2+.26), z+tz*(length/2+.26), -nx,-nz,width*.83,2,.50);
  }
}
// [x, z, height, species, upright]: 1 柿, 2 槭, 3 樱, 4 榉. A Niigata farmstead is an island of trees in its rice: the
// yashiki-rin (屋敷林) holds the north and west against the winter monsoon, big keyaki stand inside it; the yard keeps
// its persimmons and the shrine its cherry and maple; south and east lie open to the fields.
const TREES = [
  [-17, -17.8, 8, 3], [-7.5, -24.4, 5.6, 2], [16.5, 6.8, 6.5, 1], [21, -18, 6.2, 1], [-3.5, -27, 5.5, 1],
  [-26, 12, 13.5, 4], [-8, 21.5, 14.5, 4], [9.5, 22.5, 12.5, 4], [-31, -14, 11, 4], [26, 3, 11.5, 4],
];
// A staggered cedar windbreak, moso behind the farmhouse, and a single pruned pine beside the yard path.
// Rice paddies round the hamlet, as a Niigata farmstead stands among its fields: [x, z, turn, params]
// A grid of blocks (3 × 2 plots of 22 × 11 m) with farm tracks between, leaving the hamlet's island; each row shifted so
// the levees don't line up across the plain. Blocks near the yard are planted hill by hill, the rest drawn simply.
const BLOCK_W = 3 * 22.6 + .6, BLOCK_D = 2 * 11.6 + .6, ISLAND = 35, NEAR_RICE = 48;
const PADDIES = [];
for (let j = -7; j <= 7; j++) for (let i = -4; i <= 4; i++) {
  const x = i * (BLOCK_W + 4) + ((j * 23) % 37), z = j * (BLOCK_D + 4) + 1.5;
  const d = Math.hypot(Math.max(0, Math.abs(x) - BLOCK_W / 2), Math.max(0, Math.abs(z) - BLOCK_D / 2));
  if (d < ISLAND) continue;
  PADDIES.push([x, z, 0, { plotsX: 3, plotsZ: 2, cut: .2 + .4 * ((i * 7 + j * 3 + 20) % 5) / 4, detail: d < NEAR_RICE ? 1 : 0, channel: (j & 1) ? 1 : 0 }]);
}
// The windbreak: two staggered rows of cedar on an arc from north-north-east round to west-south-west.
const WINDBREAK = [24.5, 27.6].flatMap((R, row) => Array.from({ length: 21 }, (_, i) => {
  const a = (55 + (i + row * .5) * 7.4) * Math.PI / 180, j = Math.sin(i * 12.9898 + row * 78.233) * 43758.5453 % 1;
  return ['sugi', R * Math.cos(a) * (Math.cos(a) < 0 ? 1.2 : 1) + j * .8, R * Math.sin(a) - j * .6, { height: 13 + 6 * Math.abs(j) - row * .5 }];
}));
const EVERGREENS = [
  ...WINDBREAK,
  ['bamboo-grove',-3.8,11.4,{ height:8.4,count:14,spread:2.2 }], ['bamboo-grove',.4,14.8,{ height:7.3,count:10,spread:1.8 }],
  ['matsu',7.1,-11.8,{ height:3.8,wide:1.12,red:1 }],
];

defineAsset({
  name: 'hamlet', label: '农家聚落（场景）',
  params: { paddies: { label: '稻田', min: 0, max: 1, step: 1, value: 1 }, grassLod: { label: '草按像素换档', min: 0, max: 1, step: 1, value: 1 }, edgeWidth: { label: '墙石脚草带宽（米）', min: 0, max: 2, step: .05, value: EDGE_WIDTH }, edgeDensity: { label: '墙石脚草密度倍率', min: 1, max: 2, step: .05, value: EDGE_DENSITY }, racks: { label: '稻架挂稻', min: 0, max: 1, step: 1, value: 1 }, meadow: { label: '草地和树', min: 0, max: 1, step: 1, value: 1 } },
  budget: { triangles: 20000000 }, // look first (user, 2026-11-27): dense near grass and rice; performance pass after
  inputs: ['keepTree','turf'], // local metres: keep the windbreak except where a surveyed approach goes through it
  build({ racks, meadow, edgeWidth, edgeDensity, grassLod, paddies, keepTree, turf }, ctx) {
    const group = new THREE.Group(), u = ctx.unit;
    if (meadow) { // the land the hamlet stands in: grass that keeps off the floors, the yard and the paths; trees sample the ground at their own roots
      const own = makeContext({ ...ctx, unit: 1, seed: ctx.seed * 17 + 3, heightAt: (x, z) => ctx.heightAt(x * u, z * u) / u, keepOff: (x, z) => {
        const local = hamletCover(x, z, edgeWidth, edgeDensity), outer = grassCover(ctx.keepOff(x * u, z * u));
        return { remove: Math.max(local.remove, outer.remove), height: Math.min(local.height, outer.height), density: Math.max(local.density, outer.density) };
      } });
      group.add(buildAsset('yard-soil', { radius: 31 }, own).object);
      group.add(buildAsset('grass', { radius: 30, step: .62, lod: grassLod, turf }, own).object);
      plantVerges(group, own, ctx.seed);
      TREES.forEach(([x, z, height, species = 0, upright = 0], i) => {
        const o = buildAsset('tree-round', { height, species, upright }, makeContext({ ...own,
          heightAt: (lx,lz) => own.heightAt(x+lx,z+lz), seed: ctx.seed * 13 + i })).object;
        o.userData.species = species; o.position.set(x, 0, z); group.add(o);
      });
      EVERGREENS.forEach(([name,x,z,params],i) => {
        if (keepTree && !keepTree(x,z)) return;
        const local = makeContext({ ...own, seed:ctx.seed*37+i, heightAt:(dx,dz)=>own.heightAt(x+dx,z+dz) });
        const o = buildAsset(name,params,local).object; o.position.set(x,0,z); group.add(o);
      });
    }
    if (paddies) PADDIES.forEach(([x, z, turn, params], i) => {
      const c = Math.cos(turn), s = Math.sin(turn);
      const local = makeContext({ ...ctx, unit: 1, seed: ctx.seed * 41 + i, heightAt: (lx, lz) => ctx.heightAt((x + lx * c + lz * s) * u, (z - lx * s + lz * c) * u) / u });
      const o = buildAsset('paddies', params, local).object; o.position.set(x, 0, z); o.rotation.y = turn; group.add(o);
    });
    PLAN.forEach(([name, x, z, turn, params], i) => {
      const { object } = buildAsset(name, name === 'hasa' ? { ...params, sheaves: racks } : params, makeContext({ ...ctx, unit: 1, seed: ctx.seed * 31 + i }));
      const o = new THREE.Group(); o.add(object); o.position.set(x, ctx.heightAt(x * u, z * u) / u, z); o.rotation.y = turn; group.add(o);
    });
    group.scale.setScalar(u);
    return group;
  },
});
