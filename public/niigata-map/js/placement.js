// Sample the whole footprint on the rendered height field. Elevation is not a buildability rule:
// a level valley terrace can carry a house or paddy as readily as a coastal plain.
export function sampleFootprint(heightAt, x, z, { halfWidth = .1, halfDepth = halfWidth, rotation = 0 } = {}) {
  const c = Math.cos(rotation), s = Math.sin(rotation), samples = [];
  // Match Three's positive rotation about Y: local +x turns toward world -z.
  for (const u of [-halfWidth, 0, halfWidth]) for (const v of [-halfDepth, 0, halfDepth])
    samples.push(heightAt(x + u * c + v * s, z - u * s + v * c));
  const min = Math.min(...samples), max = Math.max(...samples), rise = max - min;
  return { min, max, rise, mean: samples.reduce((a,b) => a+b,0) / samples.length,
    slope: rise / Math.max(.001, 2 * Math.min(halfWidth, halfDepth)), samples };
}
export function canPlaceFootprint(heightAt, x, z, options = {}) {
  const f = sampleFootprint(heightAt, x, z, options);
  return Number.isFinite(f.max) && f.rise <= (options.maxRise ?? .06) && f.slope <= (options.maxSlope ?? .3);
}

// A draped parcel can be warped; inspect every cell, not just its centre or a global altitude limit.
export function sampleQuadFootprint(heightAt, quad, divisions = 6) {
  const at = (u, v) => {
    const a = quad[0].map((n, k) => n + (quad[1][k] - n) * u);
    const b = quad[3].map((n, k) => n + (quad[2][k] - n) * u);
    return a.map((n, k) => n + (b[k] - n) * v);
  };
  const rows = [], heights = []; let slope = 0;
  for (let j = 0; j <= divisions; j++) {
    const row = [];
    for (let i = 0; i <= divisions; i++) {
      const p = at(i / divisions, j / divisions), h = heightAt(...p), here = { p, h };
      for (const neighbour of [row[i - 1], rows[j - 1]?.[i]]) if (neighbour)
        slope = Math.max(slope, Math.abs(h - neighbour.h) / Math.max(.001, Math.hypot(p[0] - neighbour.p[0], p[1] - neighbour.p[1])));
      row.push(here); heights.push(h);
    }
    rows.push(row);
  }
  const min = Math.min(...heights), max = Math.max(...heights);
  return { min, max, rise: max - min, slope };
}
