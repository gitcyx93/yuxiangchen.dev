// Roads register the same outer polygons used to draw their solid beds; railways
// register their ribbon widths. Buckets keep offline planting and fields local.
const buckets = new Map(), STEP = .5, PAD = .04;
function index(shape, minX, maxX, minZ, maxZ) {
  shape.bounds = [minX, maxX, minZ, maxZ];
  for (let z = Math.floor((minZ - PAD) / STEP); z <= Math.floor((maxZ + PAD) / STEP); z++)
    for (let x = Math.floor((minX - PAD) / STEP); x <= Math.floor((maxX + PAD) / STEP); x++) {
      const key = x + ',' + z; if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(shape);
    }
}
export function indexForestRoad(runs, halfWidth) {
  for (const run of runs) for (let i = 1; i < run.length; i++) {
    const a = run[i - 1], b = run[i], segment = [a.x, a.z, b.x, b.z, halfWidth];
    index(segment, Math.min(a.x, b.x) - halfWidth, Math.max(a.x, b.x) + halfWidth,
      Math.min(a.z, b.z) - halfWidth, Math.max(a.z, b.z) + halfWidth);
  }
}
export function indexForestRoadFootprint(points) {
  if (points.length < 3) return;
  const polygon = []; let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of points) {
    polygon.push(p.x, p.z);
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  index(polygon, minX, maxX, minZ, maxZ);
}
function segmentDistance(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}
function shapeDistance(shape, x, z) {
  if (shape.length === 5) return segmentDistance(x, z, shape[0], shape[1], shape[2], shape[3]) - shape[4];
  let inside = false, gap = Infinity;
  for (let i = 0, j = shape.length - 2; i < shape.length; j = i, i += 2) {
    const ax = shape[j], az = shape[j + 1], bx = shape[i], bz = shape[i + 1];
    gap = Math.min(gap, segmentDistance(x, z, ax, az, bx, bz));
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside ? -gap : gap;
}
// widest: lines registered wider than this are left out (the Shinkansen's bed is registered at its width from afar)
export function forestRoadGap(x, z, crown = .012, widest = Infinity) {
  let gap = Infinity;
  const reach = Math.max(0, crown - PAD);
  for (let j = Math.floor((z - reach) / STEP); j <= Math.floor((z + reach) / STEP); j++)
    for (let i = Math.floor((x - reach) / STEP); i <= Math.floor((x + reach) / STEP); i++)
      for (const shape of buckets.get(i + ',' + j) || []) if (shape.length !== 5 || shape[4] <= widest) gap = Math.min(gap, shapeDistance(shape, x, z) - crown);
  return gap;
}

// Placement only needs to know whether a footprint is clear. Reject distant boxes before tracing polygon edges,
// then use the same exact distance and boundary rule as forestRoadGap > 0 for every possible contact.
export function forestRoadClear(x, z, crown = .012) {
  const reach = Math.max(0, crown - PAD), padding = Math.max(0, crown) + 1e-9;
  for (let j = Math.floor((z - reach) / STEP); j <= Math.floor((z + reach) / STEP); j++)
    for (let i = Math.floor((x - reach) / STEP); i <= Math.floor((x + reach) / STEP); i++)
      for (const shape of buckets.get(i + ',' + j) || []) {
        const [minX, maxX, minZ, maxZ] = shape.bounds;
        if (x < minX - padding || x > maxX + padding || z < minZ - padding || z > maxZ + padding) continue;
        if (shapeDistance(shape, x, z) - crown <= 0) return false;
      }
  return true;
}
