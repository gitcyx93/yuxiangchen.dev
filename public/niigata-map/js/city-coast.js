// Reduce the decorative extrusion bevel at dense harbour inlets only. The normal
// 0.35-unit bevel self-intersects on their narrow peninsulas; source coastline stays fixed.
import { CITY_ENABLED, CITY_WATER_BOUNDS, clamp, segmentDistance } from './city-layout.js';
export function cityCoastWeight(lon, lat) {
  if (!CITY_ENABLED) return 0;
  const [w,e,s,n]=CITY_WATER_BOUNDS;
  const edge=Math.min((lon-w)*32,(e-lon)*32,(lat-s)*40,(n-lat)*40);
  const t=clamp(edge/.25,0,1); return t*t*(3-2*t);
}
// A narrow pier cannot carry a beach-wide bevel. Bound it by the source
// outline's other bank; hairpin tips keep their original position altogether.
export function cityBevelLimits(outline, lonOf, latOf) {
  const points = outline.slice();
  if (points.length > 1 && Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) < 1e-8) points.pop();
  const count = points.length, limits = [];
  for (let i = 0; i < count; i++) {
    if (!cityCoastWeight(lonOf(points[i][0]), latOf(points[i][1]))) continue;
    const p = points[i], a = points[(i + count - 1) % count], b = points[(i + 1) % count];
    const ax = a[0] - p[0], az = a[1] - p[1], bx = b[0] - p[0], bz = b[1] - p[1];
    const cosine = (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1);
    let limit = cosine > .985 ? 0 : .5;
    for (let j = 0; j < count && limit > 0; j++) {
      // Leave the incident edges alone, but include the other side of a thin quay.
      if (j === i || (j + 1) % count === i) continue;
      limit = Math.min(limit, segmentDistance(...p, points[j], points[(j + 1) % count]) * .45);
    }
    limits.push({ x: p[0], z: p[1], limit });
  }
  return (x, z) => {
    let nearest = 1e-6, value = Infinity;
    for (const p of limits) {
      const distance = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (distance < nearest) { nearest = distance; value = p.limit; }
    }
    return value;
  };
}
export function refineCityCoast(geometry, smallBevel, lonOf, latOf, shoreAt = () => null) {
  const a = geometry.attributes.position, b = smallBevel.attributes.position;
  if (a.count !== b.count) throw new Error('City coast bevel topology differs');
  const outline = geometry.parameters?.shapes?.getPoints();
  const bevelLimit = outline ? cityBevelLimits(outline.map(p => [p.x, -p.y]), lonOf, latOf) : () => Infinity;
  for (let i = 0; i < a.count; i++) {
    const ax = a.getX(i), az = a.getZ(i), bx = b.getX(i), bz = b.getZ(i);
    // Recover the same source vertex for every bevel layer. Sampling the displaced
    // positions gave different sand/harbour decisions within a single side face.
    const ox = (.35 * bx - .025 * ax) / .325, oz = (.35 * bz - .025 * az) / .325;
    const k = cityCoastWeight(lonOf(ox), latOf(oz));
    if (k <= 0) continue;
    const apron = shoreAt(ox, oz)?.apron || 0, t = clamp((apron - .005) / .015, 0, 1);
    const sand = t * t * (3 - 2 * t), dx = bx - ox + (ax - bx) * sand, dz = bz - oz + (az - bz) * sand;
    const cap = Math.min(sand > 0 ? Infinity : .035, bevelLimit(ox, oz));
    const factor = Math.min(1, cap / (Math.hypot(dx, dz) || 1));
    a.setXYZ(i, ax + (ox + dx * factor - ax) * k, a.getY(i), az + (oz + dz * factor - az) * k);
  }
  a.needsUpdate = true; geometry.computeVertexNormals(); smallBevel.dispose(); return geometry;
}

// The sea must use the same reduced decorative edge; otherwise the old wide
// foam band is exposed as a white sheet after the harbour geometry is corrected.
export function cityCoastGLSL(project) {
  const [w,e,s,n]=CITY_WATER_BOUNDS,[x0,z0]=project(w,n),[x1,z1]=project(e,s);
  return `float cityCoastAt(vec2 p){float edge=min(min(p.x-${x0.toFixed(6)},${x1.toFixed(6)}-p.x),min(p.y-(${z0.toFixed(6)}),${z1.toFixed(6)}-p.y));return ${CITY_ENABLED?'1.':'0.'}*smoothstep(0.,.25,edge);}`;
}
