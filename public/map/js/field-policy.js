// Flat quarters can remain readable paddies. Narrow valley slivers and slopes
// stay in the ground paint; nearby woodland is checked on the actual inset plot.
export function raisedFieldEligible({ width, depth, rise, slope, farmShare }) {
  if (!Number.isFinite(width + depth + rise + slope + farmShare) || farmShare < .8) return false;
  const short = Math.min(width, depth), long = Math.max(width, depth), area = width * depth;
  // (sloping ground carries paddies too, as terraces: each paddy levels its own floor, fields.js; user 11-12)
  if (short >= .16 && area >= .035) return rise <= .14 && slope <= .3;
  if (short >= .05 && area >= .003 && short / long >= .4) return rise <= .08 && slope <= .3;
  return short >= .035 && area >= .0018 && short / long >= .4 && rise <= .03 && slope <= .16;
}

// Keep the existing verge, then test the whole plot, including forest pockets
// in its interior. Sampling stays finer than the 100m land-use cells in map space.
export function fitFieldToForest(quad, isForest, verge = .018) {
  const x = quad.reduce((n, p) => n + p[0], 0) / 4, z = quad.reduce((n, p) => n + p[1], 0) / 4;
  const q = quad.map(([px, pz]) => {
    const d = Math.hypot(px - x, pz - z), k = Math.max(0, 1 - verge / Math.max(d, .001));
    return [x + (px - x) * k, z + (pz - z) * k];
  });
  const edge = (a, b) => Math.hypot(q[b][0] - q[a][0], q[b][1] - q[a][1]);
  const nx = Math.max(1, Math.ceil(Math.max(edge(0, 1), edge(3, 2)) / .025));
  const nz = Math.max(1, Math.ceil(Math.max(edge(0, 3), edge(1, 2)) / .025));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / nz;
    const ax = q[0][0] + (q[1][0] - q[0][0]) * u, az = q[0][1] + (q[1][1] - q[0][1]) * u;
    const bx = q[3][0] + (q[2][0] - q[3][0]) * u, bz = q[3][1] + (q[2][1] - q[3][1]) * u;
    if (isForest(ax + (bx - ax) * v, az + (bz - az) * v)) return null;
  }
  return q;
}

const smooth = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Broad lowland fields recover their original relief. Higher valley floors and
// sloping plots keep the lower profile; this never depends on camera distance.
export function fieldReliefProfile({ max, slope }) {
  const amount = (1 - smooth(max, .08, .25)) * (1 - smooth(slope, .08, .18));
  const ridge = .008 + .010 * amount, field = .018 + .022 * amount;
  return { ridge, field, wall: field - ridge };
}

// A paddy is a basin, not a block (user 11-12: rice does not grow on a table): its floor lies low and as level as the
// ground allows, and the ridges (aze) stand round it. Fifth round (b5, 12-09, user: flat ground a little sunk, not trays
// standing on the grass): the floor lies on the ground, the ridges and tracks stand by the floors beside them (not by
// the whole block's rise) and every side runs down to the ground itself (fields.js lay).
// floor: the paddy above the ground (was .004, some 27 cm at TOWN.metre .015; now .0006, 4 cm: only enough that the
//   ground's depth does not show through it); bank: the ridge above the paddy (.19 m, as before); level: how much fall of
//   the ground a paddy evens out into one flat floor before it starts to follow the slope (was .012, some 80 cm; now
//   .006, 40 cm, a lowland paddy's step, ours: the steps of the valley paddies stood as walls. The terraces keep their
//   steps; a paddy on steeper ground follows it past that. Of the county's paddies some 10 % lie on more than .006 of
//   fall and 3 % on more than .012: measured 12-09 on the baked plots, a paddy taken as an eighth of its block);
// track: a farm track above the floors beside it (8 cm: the water stands a little under it, ours); dry: a dry field's
//   ridge above its beds (8 cm, ours: the beds lie level with the ground, a low line of grass between them);
// foot: how far a side reaches under the ground at its foot, so no gap opens on a slope.
export const PADDY_BASIN = Object.freeze({ floor: .0006, bank: .0028, level: .006, track: .0012, dry: .0012, foot: .0004 });
// (地面线 12-10, ?snowlook) paddies under snow as one sheet, the ridges buried in it: a paddy's snow lies nearly flat,
// `flat` of its full thickness, keeping `swell` of its pillow's rise; a ridge's top takes the same sheet less `hump` of
// the ridge's own height, so over a ridge the snow rises a little where before it sank into a groove between two
// pillows. By eye, 编. Used by fields.js and by the native map's paddies (native-map/model-fields.js).
// `soft`: how far the light on a buried ridge (and a track) leans its face toward straight up, the snow rounding its
// edges (field-detail-nodes.js ridgeSnowNormal): its own steep side, turned from the sun, drew a dark line beside it.
export const FIELD_BURY = Object.freeze({ flat: .6, hump: .5, swell: .12, soft: .75 });
// The floor's height at a point of a plot whose ground runs from `min` up: flat where the ground is under the level,
// following it where it rises above.
export function paddyFloor(ground, min, rise) {
  return Math.max(min + Math.min(rise, PADDY_BASIN.level), ground) + PADDY_BASIN.floor;
}

// The plain's paddies sunk into the ground (b6, 12-09, user: the water lies under the meadow; ?fieldsink=0 turns it off).
// The terrain's cells (some 150 m) are far coarser than a paddy, so the ground is not dug: its shader leaves a hole
// under each sunk block (FIELD_SINK, map-surface-nodes.js) and the block draws its own floor under the meadow. The
// block's edge lies level with the meadow (no tray), the grass running down a short bank of wet clay to the water;
// the ridges between its paddies stand about level with the meadow (fields.js lay). WebGPU only.
// depth: the water under the meadow at the block's lowest ground, .003 = 20 cm at TOWN.metre .015 (the user asked
//   15–25 cm; ours, by eye); plain: a block whose ground falls no more than this is a plain's paddy block (.006, the
//   paddy's own levelling, PADDY_BASIN.level: steeper blocks are terraces and stay as they are; a sunk block's floors
//   lie level with its lowest ground, so up to .006 deeper on its high side); inset: the hole is the block's outline
//   drawn in by this, so its edge lies under the block's edge strip (.008 wide); slope: a sunk block's bank runs out
//   so many times its depth (1.4: some 28 cm from the meadow's edge to the water, the user asked about 30); cell: the
//   shader's lookup grid, so many units a cell (each lists the blocks over it). (.125, was .25: the ground's pixel reads
//   about half as many list entries — near a village 12.9 → 6.2 texels a pixel, on the plain 3.0 → 1.8 — for a table
//   of 3.8 MiB instead of 1.4; finer cells halve the table's step again for a fifth fewer reads.)
const SINK_ON = new URLSearchParams(globalThis.location?.search || '').get('fieldsink') !== '0';
export const PADDY_SINK = Object.freeze({ depth: .003, plain: .006, inset: .003, slope: 1.4, cell: .125 });
// set by fields.js once the blocks are laid (sinkLookup): table (one float texture: cells, corners, list), grid (x0, z0,
// 1 / cell, columns), offsets (rows, where the corners and the list begin in the table)
export const FIELD_SINK = { on: SINK_ON, table: null, grid: [0, 0, 1, 0], offsets: [0, 0, 0, 0], blocks: 0 };
