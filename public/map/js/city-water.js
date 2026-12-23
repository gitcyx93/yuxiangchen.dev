// Source classes and bilinear water coverage for the city only. GPU alpha and CPU
// clearance read these same bytes; row zero is the north edge in both paths.
import { CITY_WATER_BOUNDS, clamp } from './city-layout.js';
export function createCityRaster(grid, raw, project) {
  if (raw.length !== grid.cols * grid.rows) throw new RangeError('City source raster dimensions differ');
  const [w, e, s, n] = CITY_WATER_BOUNDS;
  const c0 = clamp(Math.floor((w - grid.west) / grid.cellLon), 0, grid.cols - 1);
  const c1 = clamp(Math.ceil((e - grid.west) / grid.cellLon), c0 + 1, grid.cols);
  const r0 = clamp(Math.floor((grid.north - n) / grid.cellLat), 0, grid.rows - 1);
  const r1 = clamp(Math.ceil((grid.north - s) / grid.cellLat), r0 + 1, grid.rows);
  const cols = c1 - c0, rows = r1 - r0, cls = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) cls.set(raw.subarray((r + r0) * grid.cols + c0, (r + r0) * grid.cols + c1), r * cols);
  // Generalize only tiny detached water flecks, not the source land classification.
  // They remain non-buildable raw cells. Connected river/harbour bodies stay intact.
  const waterCells = Uint8Array.from(cls, c => c === 9 ? 1 : 0), seen = new Uint8Array(cls.length);
  for (let start = 0; start < cls.length; start++) {
    if (!waterCells[start] || seen[start]) continue;
    const queue = [start]; seen[start] = 1;
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i], c = at % cols, r = Math.floor(at / cols);
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const nc = c + dc, nr = r + dr, next = nr * cols + nc;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || seen[next] || !waterCells[next]) continue;
        seen[next] = 1; queue.push(next);
      }
    }
    if (queue.length < 12) for (const at of queue) waterCells[at] = 0;
  }
  // Round raster stair-steps without moving a wet/dry cell centre across the bank.
  // Keep the raw classifications and connected narrow waterways; this is display coverage,
  // not a new land-use source. Quantize once so CPU and GPU interpolate identical bytes.
  const coverage = new Uint8Array(waterCells.length), kernel = [1, 2, 1];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let sum = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++)
      sum += waterCells[clamp(r + j, 0, rows - 1) * cols + clamp(c + i, 0, cols - 1)] * kernel[i + 1] * kernel[j + 1];
    const at = r * cols + c, value = sum / 16;
    coverage[at] = Math.round(255 * (waterCells[at] ? Math.max(.6, value) : Math.min(.35, value)));
  }
  const [x0, z0] = project(grid.west + c0 * grid.cellLon, grid.north - r0 * grid.cellLat);
  const [x1, z1] = project(grid.west + c1 * grid.cellLon, grid.north - r1 * grid.cellLat);
  const dx = (x1 - x0) / cols, dz = (z1 - z0) / rows;
  const inside = (x, z, inset = 0) => x >= x0 + inset && x <= x1 - inset && z >= z0 + inset && z <= z1 - inset;
  const cell = (c, r) => c < 0 || c >= cols || r < 0 || r >= rows ? 0 : cls[r * cols + c];
  const classAt = (x, z) => cell(Math.floor((x - x0) / dx), Math.floor((z - z0) / dz));
  function bilinear(x, z) {
    const u = (x - x0) / dx - .5, v = (z - z0) / dz - .5, c = Math.floor(u), r = Math.floor(v), a = u - c, b = v - r;
    const w = (i, j) => c + i < 0 || r + j < 0 || c + i >= cols || r + j >= rows ? 0 : coverage[(r + j) * cols + c + i] / 255;
    return (w(0, 0) * (1 - a) + w(1, 0) * a) * (1 - b) + (w(0, 1) * (1 - a) + w(1, 1) * a) * b;
  }
  // Identical to ground.js sourceWater(): centre .5 plus four .125 taps, .32 texel away.
  const water = (x, z) => bilinear(x, z) * .5 + .125 * (bilinear(x + dx * .32, z) + bilinear(x - dx * .32, z)
    + bilinear(x, z + dz * .32) + bilinear(x, z - dz * .32));
  function clearance(x, z, padding = 0) {
    if (!inside(x, z, -padding)) return null;
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]])
      if (water(x + a * padding, z + b * padding) > .47) return true;
    // A narrow feather joins back to the old map. Keep its existing clearance conservatively.
    return inside(x, z, .14 + padding) ? false : null;
  }
  return { c0, r0, cols, rows, cls, waterCells, coverage, bounds: [x0, z0, x1, z1], dx, dz, inside, classAt, water, clearance };
}

// Find both dry banks without scaling the deck away from them. The bridge centre
// can correct a sub-cell source offset, but never chases a distant schematic river.
export function bridgeAcross(raster, x, z, tx, tz) {
  if (!raster?.inside(x, z, .2)) return null;
  let centre = null, best = Infinity;
  for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) {
    const px = x + i * .012, pz = z + j * .012, d = Math.hypot(i, j);
    if (d < best && raster.water(px, pz) > .6) { best = d; centre = [px, pz]; }
  }
  if (!centre) return null;
  const length = Math.hypot(tx, tz) || 1, nx = tz / length, nz = -tx / length;
  function bank(sign) {
    for (let d = .006; d <= .7; d += .006)
      if (raster.water(centre[0] + sign * nx * d, centre[1] + sign * nz * d) < .35) return d + .018;
    return null;
  }
  const a = bank(-1), b = bank(1); if (a === null || b === null) return null;
  return { x: centre[0] + nx * (b - a) / 2, z: centre[1] + nz * (b - a) / 2,
    angle: Math.atan2(tx, tz), length: a + b };
}
