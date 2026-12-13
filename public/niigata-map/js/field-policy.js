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
// ground allows, and the ridges (aze) stand round it. floor: the paddy above the ground; bank: the ridge above the
// paddy; level: how much fall of the ground a plot evens out into one flat floor before it starts to follow the slope.
export const PADDY_BASIN = Object.freeze({ floor: .004, bank: .0028, level: .012 });
// The floor's height at a point of a plot whose ground runs from `min` up: flat where the ground is under the level,
// following it where it rises above.
export function paddyFloor(ground, min, rise) {
  return Math.max(min + Math.min(rise, PADDY_BASIN.level), ground) + PADDY_BASIN.floor;
}
