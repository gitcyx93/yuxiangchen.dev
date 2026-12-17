// Small, renderer-independent placement rules for the Niigata city experiment.
// Source station identifiers stay unchanged. Only the schematic map endpoint is aligned.
const kmBetween = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos(37.6 * Math.PI / 180), a[1] - b[1]) * 111;

export function pinNiigataTerminus(map, metadata) {
  const hub = metadata?.hubs?.find(([name]) => name === '新潟');
  if (!hub || !Number.isFinite(hub[1]) || !Number.isFinite(hub[2])) return null;
  const at = hub.slice(1, 3);
  let best = null;
  (map?.routes || []).forEach((route, routeIndex) => {
    if (route.kind !== 'rail' || route.points.length < 2) return;
    for (const end of [0, route.points.length - 1]) {
      const distance = kmBetween(at, route.points[end]);
      if (!best || distance < best.distance) best = { route, routeIndex, end, distance };
    }
  });
  // Do not attach an unrelated railway if the schematic is changed or the metadata is absent.
  if (!best || best.distance > 1.2) return null;
  best.route.points[best.end] = [...at];
  return { name: hub[0], lonlat: at, routeIndex: best.routeIndex, end: best.end };
}

// Fixed hubs cannot drift along their railway to make room for a decorative model.
// Other stations retain the existing placement policy during this city-only experiment.
export function stationPlacement(curves, x, z, obstacles, { fixed = false, radius = .65 } = {}) {
  let best = null;
  for (const curve of curves) for (let i = 0; i <= 2000; i++) {
    const u = i / 2000, p = curve.getPointAt(u), distance = Math.hypot(p.x - x, p.z - z);
    if (!best || distance < best.distance) best = { curve, u, distance };
  }
  if (!best || best.distance > .8) return null;
  if (fixed) return best;
  const length = best.curve.getLength();
  if (!(length > 0)) return null;
  for (let d = 0; d <= 2.5; d += .05) for (const sign of d ? [1, -1] : [1]) {
    const u = best.u + sign * d / length;
    if (u < 0 || u > 1) continue;
    const p = best.curve.getPointAt(u);
    if (!obstacles.some(([a, b, r]) => Math.hypot(p.x - a, p.z - b) < r + radius))
      return { ...best, u };
  }
  return null;
}

// A bounded city experiment; ?city=0 is the source-layout comparison for agents.
export const CITY_ENABLED = new URLSearchParams(globalThis.location?.search || '').get('city') !== '0';
export const CITY_WATER_BOUNDS = [138.985, 139.16, 37.875, 37.985]; // west, east, south, north
export const CITY_CORE_BOUNDS = [139.013, 139.088, 37.898, 37.942];
export const CITY_RAIL_FEATHER = [.008, .006]; // longitude/latitude outside the fixed core
// Keep the original station, market and tower legible within the city. The
// shared footprint fit still keeps these fixed symbols on their own banks.
export const CITY_SYMBOL_SCALES = Object.freeze({ station: .48, market: .48, tokiMesse: .50 });
export const CITY_GRID = { at: [139.052, 37.918], angle: .42, step: .032 }; // plots about 90 m apart: the core's houses are drawn at half the size of a town's up close, so they need to stand closer (200 m, then 140 m, left the middle bare)
export const inBounds = (lon, lat, [w, e, s, n]) => lon >= w && lon <= e && lat >= s && lat <= n;
export const inCity = (lon, lat) => CITY_ENABLED && inBounds(lon, lat, CITY_WATER_BOUNDS);
export const inCityCore = (lon, lat) => CITY_ENABLED && inBounds(lon, lat, CITY_CORE_BOUNDS);
export { clamp, houseScale as houseShrink, stationScale, lineStationScale, citySpotGrow, CITY_RAIL_SCALE } from './scale-law.js';
import { clamp } from './scale-law.js';
export const fittedScale = (wanted, maximum = Infinity) => Math.min(wanted, maximum);

// Railway geometry and its placement clearance share the same fixed city width.
export function cityRailWeight(lon, lat) {
  const [w, e, s, n] = CITY_CORE_BOUNDS, [fx, fy] = CITY_RAIL_FEATHER;
  const t = clamp(Math.max((w - lon) / fx, (lon - e) / fx, (s - lat) / fy, (lat - n) / fy), 0, 1);
  return CITY_ENABLED ? 1 - t * t * (3 - 2 * t) : 0;
}

// Distance to a rotated rectangular footprint, about the fixed root of its model.
// Bounds are local to that root, not a bounding circle centred on a guessed location.
export function rectDistance(x, z, f, scale = 1) {
  const dx = x - f.x, dz = z - f.z, ca = Math.cos(f.a || 0), sa = Math.sin(f.a || 0);
  const u = dx * ca - dz * sa, v = dx * sa + dz * ca;
  return Math.hypot(Math.max(f.box[0] * scale - u, 0, u - f.box[2] * scale),
    Math.max(f.box[1] * scale - v, 0, v - f.box[3] * scale));
}
export function segmentDistance(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  const t = l ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l, 0, 1) : 0;
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

// Exact planar gap between a street segment and a rotated building envelope.
// A circumcircle discards usable frontage on both sides of narrow city blocks.
export function segmentRectDistance(a, b, rectangle) {
  const ca = Math.cos(rectangle.a || 0), sa = Math.sin(rectangle.a || 0);
  const local = p => { const x = p[0] - rectangle.x, z = p[1] - rectangle.z; return [x * ca - z * sa, x * sa + z * ca]; };
  const p = local(a), q = local(b), [x0, z0, x1, z1] = rectangle.box;
  let enter = 0, leave = 1, intersects = true;
  for (const [axis, low, high] of [[0, x0, x1], [1, z0, z1]]) {
    const d = q[axis] - p[axis];
    if (Math.abs(d) < 1e-12) { if (p[axis] < low || p[axis] > high) intersects = false; }
    else { const u = (low - p[axis]) / d, v = (high - p[axis]) / d; enter = Math.max(enter, Math.min(u, v)); leave = Math.min(leave, Math.max(u, v)); }
  }
  if (intersects && enter <= leave) return 0;
  const gap = v => Math.hypot(Math.max(x0 - v[0], 0, v[0] - x1), Math.max(z0 - v[1], 0, v[1] - z1));
  return Math.min(gap(p), gap(q), ...[[x0, z0], [x0, z1], [x1, z0], [x1, z1]].map(c => segmentDistance(...c, p, q)));
}
// Occupancy grows monotonically with map distance. A building is placed once;
// only its visibility changes, before a larger symbolic neighbour reaches it.
export function visibleUntil(blocked, near = 6, far = 85) {
  if (blocked(near)) return 0;
  if (!blocked(far)) return 1e5;
  let a = near, b = far;
  for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (blocked(m)) b = m; else a = m; }
  return a;
}

// Coordinates from facility-owned map links and MLIT airport reference point.
// Provenance is in data/README.md (新潟市的位置依据); these correct old schematic guesses.
export const CITY_ANCHORS = {
  pia: [139.061385, 37.923284], toki: [139.0604268, 37.9264345],
  airport: [139 + 6 / 60 + 42 / 3600, 37 + 57 / 60 + 21 / 3600]
};
