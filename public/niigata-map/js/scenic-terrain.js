// Fixed landscape plans in map units, relative to each place's entrance.
// Relief, surface decoration and vegetation exclusions all consume this layout.
const plans = new Map();
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const scenicSmooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

export const isScenicSite = id => id === 'kiyotsu' || id === 'hoshi';
export const scenicPlan = id => plans.get(typeof id === 'string' ? id : id.id);

export function polygonDistance(points, x, z) {
  let inside = false, best = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, az] = points[j], [bx, bz] = points[i], dx = bx - ax, dz = bz - az;
    if ((az > z) !== (bz > z) && x < dx * (z - az) / (dz || 1) + ax) inside = !inside;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return inside ? -best : best;
}

export function rectangleDistance(p, x, z) {
  const a = p.rotation || 0, dx = x - p.x, dz = z - p.z;
  const u = Math.cos(a) * dx - Math.sin(a) * dz, v = Math.sin(a) * dx + Math.cos(a) * dz;
  const qx = Math.abs(u) - p.rx, qz = Math.abs(v) - p.rz;
  return Math.hypot(Math.max(0, qx), Math.max(0, qz)) + Math.min(0, Math.max(qx, qz));
}

function padHeight(pads, x, z, base) {
  let sum = 0, weight = 0, cover = 0, nearest = Infinity, level = base;
  // Keep a small sample margin around each core so a triangle straddling the
  // pad edge cannot cut into a building or parking surface. Neighbouring
  // feathers never overwrite a core that is already level.
  const guard = .025;
  for (const pad of pads) {
    const d = rectangleDistance(pad, x, z);
    if (d <= 0) return pad.level;
    if (d < nearest) { nearest = d; level = pad.level; }
    if (d >= guard + pad.feather) continue;
    const c = 1 - scenicSmooth(guard, guard + pad.feather, d);
    const w = c / Math.max(1e-8, 1 - c);
    sum += pad.level * w; weight += w; cover = Math.max(cover, c);
  }
  if (nearest <= guard) return level;
  return weight ? mix(base, sum / weight, cover) : base;
}

// Catmull-Rom curves are sampled once. Height queries only walk short segments.
export function scenicCurve(points, steps = 64, closed = false) {
  const out = [], count = closed ? points.length : points.length - 1;
  const get = i => points[closed ? (i + points.length) % points.length : clamp(i, 0, points.length - 1)];
  for (let n = 0; n <= steps; n++) {
    const s = n / steps * count, i = Math.min(count - 1, Math.floor(s)), t = s - i;
    const a = get(i - 1), b = get(i), c = get(i + 1), d = get(i + 2);
    out.push([0, 1].map(k => .5 * (2 * b[k] + (-a[k] + c[k]) * t +
      (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
      (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * t * t * t)));
  }
  if (closed) out.pop();
  return out;
}

function path(points, width, samples = 64) {
  const line = scenicCurve(points, samples), lengths = [0];
  for (let i = 1; i < line.length; i++) lengths.push(lengths[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  return { points, line, lengths, length: lengths[lengths.length - 1], width };
}

export function pathNearest(p, x, z) {
  let best = Infinity, result;
  for (let i = 1; i < p.line.length; i++) {
    const a = p.line[i - 1], b = p.line[i], dx = b[0] - a[0], dz = b[1] - a[1], length = p.lengths[i] - p.lengths[i - 1];
    const q = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (length * length || 1));
    const px = a[0] + dx * q, pz = a[1] + dz * q, dd = (x - px) ** 2 + (z - pz) ** 2;
    if (dd < best) {
      best = dd; const nx = -dz / (length || 1), nz = dx / (length || 1);
      result = { x: px, z: pz, t: (p.lengths[i - 1] + length * q) / p.length, nx, nz,
        distance: Math.sqrt(dd), side: Math.sign((x - px) * nx + (z - pz) * nz) || 1 };
    }
  }
  return result;
}

export function pathPoint(p, t, offset = 0) {
  const along = clamp(t) * p.length;
  let i = 1; while (i < p.lengths.length - 1 && p.lengths[i] < along) i++;
  const a = p.line[i - 1], b = p.line[i], length = p.lengths[i] - p.lengths[i - 1], q = (along - p.lengths[i - 1]) / (length || 1);
  const nx = -(b[1] - a[1]) / (length || 1), nz = (b[0] - a[0]) / (length || 1);
  return { x: mix(a[0], b[0], q) + nx * offset, z: mix(a[1], b[1], q) + nz * offset, nx, nz, t };
}

function makeKiyotsu(sample) {
  // Upstream south/southeast -> downstream north/northwest. The tunnel is on
  // the west bank; the entrance settlement is below the gorge to the north.
  const river = path([[.99, 1.40], [.77, 1.12], [.51, .83], [.34, .49], [.23, .17],
    [.19, -.12], [.02, -.47], [-.16, -.85], [-.19, -1.18]], .118, 100);
  const upstream = sample(...river.line[0]) - .43;
  const downstream = Math.min(sample(...river.line.at(-1)) - .34, upstream - .13);
  const bed = t => mix(upstream, downstream, t);
  const carve = (x, z, base) => {
    const q = pathNearest(river, x, z), d = q.distance;
    if (d > .64) return base;
    const alive = scenicSmooth(0, .08, q.t) * (1 - scenicSmooth(.89, 1, q.t));
    const inner = .072 + .008 * Math.sin(q.t * 18);
    const bank = d < .115 ? .09 * scenicSmooth(inner, .115, d) :
      d < .255 ? .09 + .76 * scenicSmooth(.115, .255, d) : .85 + .15 * scenicSmooth(.255, .64, d);
    return mix(base, Math.min(base, mix(bed(q.t), base, bank)), alive);
  };
  const opening = pathPoint(river, .36, -.185);
  opening.rotation = Math.atan2(opening.nx, opening.nz);
  opening.floor = bed(.36) + .105;
  const pads = [
    { id: 'opening', x: opening.x, z: opening.z, rx: .10, rz: .068, rotation: opening.rotation, feather: .045, level: opening.floor },
    { id: 'entrance', x: -.065, z: -.12, rx: .095, rz: .10, rotation: -.10, feather: .07 },
    { id: 'cafe', x: -.32, z: -.32, rx: .105, rz: .09, rotation: -.2, feather: .08 },
    { id: 'parking', x: -.54, z: -1.08, rx: .18, rz: .105, rotation: -.30, feather: .11 },
    { id: 'inn-a', x: -.36, z: -.55, rx: .09, rz: .075, rotation: -.20, feather: .07 },
    { id: 'inn-b', x: -.42, z: -.76, rx: .087, rz: .067, rotation: -.27, feather: .07 }
  ];
  const roads = [
    path([[-.55, -1.38], [-.51, -1.10], [-.42, -.85], [-.25, -.64], [-.17, -.42], [-.08, -.17]], .075, 78),
    path([[-.54, -1.08], [-.46, -1.05], [-.45, -.99]], .060, 18),
    path([[-.08, -.17], [-.065, -.10], [-.055, -.035]], .043, 20),
    path([[-.32, -.23], [-.22, -.23], [-.10, -.20]], .028, 24)
  ];
  return { id: 'kiyotsu', bounds: [-1.05, 1.76, -1.67, 1.97], sub: 12,
    river, bed, carve, opening, pads, roads, fields: [], focus: [opening.x, opening.z] };
}

function fieldOutline(left, right, top, bottom) {
  const e = (right - left) * .075, m = (left + right) / 2;
  // Long direction is along the contour (north/south); row progression is east.
  return scenicCurve([[top(left + e), left + e], [top(m), m], [top(right - e), right - e],
    [(top(right) + bottom(right)) / 2, right], [bottom(right - e), right - e], [bottom(m), m],
    [bottom(left + e), left + e], [(top(left) + bottom(left)) / 2, left]], 32, true);
}

function makeHoshi(sample) {
  const cuts = [[-.84, -.40, .02], [-.98, -.65, -.22, .13], [-1.04, -.53, -.12, .21],
    [-1.02, -.72, -.29, .25], [-.94, -.48, -.02, .24], [-.80, -.47, -.13, .20]];
  const contour = (row, z) => .09 + row * .178 + .045 * Math.sin(z * 5.8 + .6) + .055 * Math.cos(z * 2.8) + row * .008 * z;
  const level = sample(0, 0) - .035;
  const slope = (x, z) => level - x * .245 + .024 * Math.cos(z * 4.5) - .019 * Math.sin(z * 2.8 + x * 3);
  const fields = [];
  cuts.forEach((row, k) => {
    for (let i = 0; i < row.length - 1; i++) {
      const left = row[i] + .018, right = row[i + 1] - .018, z = (left + right) / 2;
      const points = fieldOutline(left, right, zz => contour(k, zz) + .012, zz => contour(k + 1, zz) - .013);
      const x = (contour(k, z) + contour(k + 1, z)) / 2;
      fields.push({ x, z, y: slope(x, z), points, row: k, tone: (k * 3 + i) % 5 });
    }
  });
  const carve = (x, z, base) => {
    let nearest = Infinity, closest;
    for (const f of fields) {
      const d = polygonDistance(f.points, x, z);
      if (d < nearest) { nearest = d; closest = f; }
    }
    if (nearest > .30) return base;
    const hillside = mix(base, slope(x, z), 1 - scenicSmooth(.035, .30, Math.max(0, nearest)));
    // Flat water surfaces and their earth steps belong to the shared terrain.
    return mix(hillside, closest.y, 1 - scenicSmooth(.012, .052, nearest));
  };
  const pads = [
    { id: 'viewpoint', x: 0, z: 0, rx: .11, rz: .065, rotation: -.18, feather: .035 },
    { id: 'parking', x: .14, z: .25, rx: .14, rz: .075, rotation: -.35, feather: .065 },
    { id: 'farm-a', x: .50, z: .48, rx: .075, rz: .065, rotation: -.2, feather: .065 },
    { id: 'farm-b', x: .72, z: .54, rx: .078, rz: .067, rotation: -.25, feather: .065 },
    { id: 'farm-c', x: .92, z: .44, rx: .070, rz: .063, rotation: -.1, feather: .065 }
  ];
  const roads = [
    path([[-.34, -.47], [-.20, -.25], [-.08, -.025], [.15, .11], [.40, .33], [.67, .38], [.96, .50], [1.17, .53]], .065, 92),
    path([[.14, .25], [.22, .23], [.29, .25]], .055, 22),
    path([[.42, .33], ...[.12, -.12, -.36, -.60, -.84, -1.0].map(z => [contour(2, z), z])], .022, 70),
    path([[1.17, .53], [1.27, .36], ...[.22, 0, -.25, -.50, -.75, -.88].map(z => [contour(6, z) + .06, z])], .025, 70)
  ];
  return { id: 'hoshi', bounds: [-.65, 1.70, -1.52, .93], sub: 16,
    fields, carve, pads, roads, focus: [.60, -.39] };
}

export function prepareScenicTerrain(spots, project, sampleRaw) {
  plans.clear();
  for (const s of spots) {
    if (!isScenicSite(s.id)) continue;
    const origin = project(...s.lonlat), sample = (x, z) => sampleRaw(origin[0] + x, origin[1] + z);
    const p = s.id === 'kiyotsu' ? makeKiyotsu(sample) : makeHoshi(sample);
    p.origin = origin;
    p.worldBounds = [p.bounds[0] + origin[0], p.bounds[1] + origin[0], p.bounds[2] + origin[1], p.bounds[3] + origin[1]];
    for (const pad of p.pads) {
      if (pad.level !== undefined) continue;
      const a = pad.rotation || 0, ca = Math.cos(a), sa = Math.sin(a), heights = [];
      for (const [u, v] of [[0, 0], [-pad.rx, -pad.rz], [pad.rx, -pad.rz], [pad.rx, pad.rz], [-pad.rx, pad.rz]]) {
        const x = pad.x + ca * u + sa * v, z = pad.z - sa * u + ca * v;
        heights.push(p.carve(x, z, sample(x, z)));
      }
      pad.level = heights.reduce((a, b) => a + b, 0) / heights.length;
    }
    plans.set(s.id, p);
  }
  return [...plans.values()];
}

export function scenicHeightAt(x, z, base) {
  for (const p of plans.values()) {
    const [w, e, n, s] = p.worldBounds;
    if (x < w || x > e || z < n || z > s) continue;
    const lx = x - p.origin[0], lz = z - p.origin[1];
    const carved = p.carve(lx, lz, base), h = padHeight(p.pads, lx, lz, carved);
    // Riverbed always wins over the feather of a nearby bank-side facility.
    return p.river ? mix(carved, h, scenicSmooth(.075, .105, pathNearest(p.river, lx, lz).distance)) : h;
  }
  return base;
}

// The broad patch boundary is never a vegetation clearing. Only land actually
// occupied by a channel, cliff, paddy, road or facility is reserved.
export function scenicContains(id, x, z, margin = 0) {
  const p = scenicPlan(id); if (!p) return false;
  const [w, e, n, s] = p.worldBounds;
  if (x < w - margin || x > e + margin || z < n - margin || z > s + margin) return false;
  x -= p.origin[0]; z -= p.origin[1];
  if (p.pads.some(pad => rectangleDistance(pad, x, z) < margin + .015)) return true;
  if (p.fields.some(f => polygonDistance(f.points, x, z) < margin + .014)) return true;
  if (p.river && pathNearest(p.river, x, z).distance < .27 + margin) return true;
  return p.roads.some(r => pathNearest(r, x, z).distance < r.width / 2 + margin + .012);
}
