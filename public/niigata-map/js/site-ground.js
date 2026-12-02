// A place's ground belongs to the land, not to its model (user 11-26: a model's lake, lawn or paved court was a flat
// sheet a little above the ground, and grew with the model from afar, so it read as paper laid on the map).
// The model keeps what stands up — halls, keeps, boats, swans, trees — and these may grow from afar (scale-law.js).
// What lies flat on the ground is taken out of the model when it is built and handed to the land, at the size the
// model has seen closest (k0 · SPOT_GROW_MIN), where it then stays at every distance, the way the arrival courts of the
// terrain sites do (terrain-sites.js: "approach roads and land never do" grow):
//   water   is written into the map's own water (water-map.js W100): the ground shades it as a lake — the same colour,
//           ripples, swans' wakes and banks as every lake — and houses, trees and fields keep off it like any water.
//           Water that lies mostly over the map's own river, lake or sea stands for that water and is dropped: the
//           real one is already drawn there (as Nagaoka's launch site uses the Shinano, not a second river). A straight
//           strip of water is a river (see `river`): the model is set on its real river, which stands for the strip.
//   lawn    is the land's own colour, laid on the ground with a thinning rim (as sight-near.js lays its apron).
//   paving  courts, plazas, paths, sand: their own colour, laid on the ground the same way.
// What counts as lying flat (model units, y = 0 the ground): a part at most `flat` thick whose top is no higher than
// `low`, and at least `area` across; or a slab up to `slab` thick when it is at least a model unit wide both ways.
// A part resting on a rim or a step that stands (an onsen's stone ring, a trough) belongs to that and stays.
// ?siteground=off leaves every model as it was.
import * as THREE from 'three';
import { W100, CELL } from './water-map.js';
import { WATER_WIDEN } from './water-distance.js';
import { P, lonOf, latOf } from './scene.js';

export const SITE_GROUND = Object.freeze({
  flat: .03, slab: .08, slabWide: 1, roundWide: 1.8, low: .1, area: .1,
  river: 2,       // water this many times longer than wide is a river
  rest: .03,      // a flat part this far above a standing part's top is resting on it
  realShare: .25, // water at least this much over the map's own water stands for that water
  wobble: .045,   // how far a pond's shore wanders, of its smaller half-width
  lift: .003      // a laid patch above the ground (the apron's lift)
});
export const SITE_GROUND_ENABLED = new URLSearchParams(globalThis.location?.search || '').get('siteground') !== 'off';

const LAWN_HEX = new Set([0x9cc97a, 0x8bb45c, 0x9cc46c]);
const SHAPED = { CircleGeometry: 'ellipse', CylinderGeometry: 'ellipse', SphereGeometry: 'ellipse', RingGeometry: 'ring',
  PlaneGeometry: 'rect', BoxGeometry: 'rect', ShapeGeometry: 'polygon' };
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _c = new THREE.Vector3();

// Take the flat parts out of a built model (before it is merged). `root` is the model; skip(o) leaves a part alone
// (moving parts, the site context); isWater(material) says which materials are water. Returns the parts in the model's
// own units: { kind, shape, cx, cz, a, b, rot, inner?, points?, colour }.
export function takeGround(root, { skip = () => false, isWater }) {
  if (!SITE_GROUND_ENABLED) return [];
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), parts = [];
  root.traverse(o => {
    if (!o.isMesh || !o.geometry || Array.isArray(o.material) || skip(o)) return;
    const shape = SHAPED[o.geometry.type]; if (!shape) return;
    o.geometry.computeBoundingBox();
    const local = _m.multiplyMatrices(inv, o.matrixWorld).clone(), box = o.geometry.boundingBox.clone().applyMatrix4(local), size = box.getSize(new THREE.Vector3());
    parts.push({ o, local, box, size, shape });
  });
  const lies = p => {
    const { box, size, shape } = p, thick = size.y;
    if (box.max.y > SITE_GROUND.low || size.x * size.z < SITE_GROUND.area) return false;
    if (thick <= SITE_GROUND.flat) return true;
    if (thick <= SITE_GROUND.slab && isWater(p.o.material)) return true; // (water is never a thing that stands: a moat drawn as a block)
    // (a round slab is a step or a rim that stands, an onsen's stone ring, unless it is as wide as a plaza)
    return thick <= SITE_GROUND.slab && Math.min(size.x, size.z) >= (shape === 'ellipse' ? SITE_GROUND.roundWide : SITE_GROUND.slabWide);
  };
  const flat = parts.filter(lies), standing = parts.filter(p => !flat.includes(p));
  const rests = p => p.box.min.y > SITE_GROUND.rest && standing.some(s => {
    const c = p.box.getCenter(_c);
    return c.x > s.box.min.x && c.x < s.box.max.x && c.z > s.box.min.z && c.z < s.box.max.z && s.box.max.y <= p.box.min.y + .01 && s.box.max.y >= p.box.min.y - SITE_GROUND.rest;
  });
  const out = [];
  for (const p of flat) {
    if (rests(p)) continue;
    const g = p.o.geometry, m = p.o.material, e = p.local.elements;
    // the part's own axes in the model: the one that points most up is its thickness, the other two lie on the ground
    const axes = [0, 1, 2].map(i => new THREE.Vector3(e[i * 4], e[i * 4 + 1], e[i * 4 + 2]));
    const up = axes.reduce((best, a, i) => Math.abs(a.y) / a.length() > Math.abs(axes[best].y) / axes[best].length() ? i : best, 0);
    const [i, j] = [0, 1, 2].filter(k => k !== up), gb = g.boundingBox;
    const half = k => (gb.max.getComponent(k) - gb.min.getComponent(k)) / 2 * axes[k].length();
    const centre = gb.getCenter(new THREE.Vector3()).applyMatrix4(p.local);
    const hex = m.color ? m.color.getHex() : 0x999999;
    const kind = isWater(m) ? 'water' : LAWN_HEX.has(hex) ? 'lawn' : 'paving';
    // a straight strip of water is a river the model frames (a gorge, a weir): the map's rivers come from the real
    // network, so the model is set on its real river and the strip is dropped (spotmodels.js onRiver)
    const river = kind === 'water' && p.shape === 'rect' && Math.max(half(i), half(j)) >= SITE_GROUND.river * Math.min(half(i), half(j));
    const part = { kind: river ? 'river' : kind, shape: p.shape, cx: centre.x, cz: centre.z, a: half(i), b: half(j), rot: Math.atan2(-axes[i].z, axes[i].x), colour: hex };
    if (p.shape === 'ring') part.inner = g.parameters.innerRadius / g.parameters.outerRadius;
    if (p.shape === 'polygon') {
      // a ShapeGeometry's first vertices are its outline, in order (whatever it was turned by afterwards)
      const n = [].concat(g.parameters.shapes)[0].extractPoints(g.parameters.curveSegments ?? 12).shape.length, at = g.attributes.position;
      part.points = []; for (let k = 0; k < Math.min(n, at.count); k++) { _v.fromBufferAttribute(at, k).applyMatrix4(p.local); part.points.push([_v.x, _v.z]); }
    }
    Object.defineProperty(part, 'mesh', { value: { o: p.o, parent: p.o.parent } }); // (not copied with the part)
    p.o.parent.remove(p.o);
    out.push(part);
  }
  return out;
}
// Give parts back to the model they were taken from (one the land does not take after all).
export const restoreGround = parts => parts.forEach(p => p.mesh.parent.add(p.mesh.o));

// The parts on the map: the model's frame at its closest size (position x, z, turned ry, scale k).
export function groundOnMap(parts, x, z, ry, k) {
  const c = Math.cos(ry), s = Math.sin(ry), at = (u, v) => [x + (c * u + s * v) * k, z + (-s * u + c * v) * k];
  return parts.map(p => { const [cx, cz] = at(p.cx, p.cz); return { ...p, cx, cz, a: p.a * k, b: p.b * k, rot: p.rot + ry,
    points: p.points?.map(([u, v]) => at(u, v)) }; });
}

// Signed distance to a part's edge, map units (+ outside).
function ellipseSD(u, v, a, b) { const k0 = Math.hypot(u / a, v / b), k1 = Math.hypot(u / (a * a), v / (b * b)); return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(a, b); }
function polygonSD(x, z, pts) {
  let d = Infinity, inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, az] = pts[j], [bx, bz] = pts[i], ex = bx - ax, ez = bz - az, l = ex * ex + ez * ez, t = l ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l)) : 0;
    d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t));
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
  }
  return inside ? -d : d;
}
export function partSD(p, x, z) {
  if (p.shape === 'polygon') return polygonSD(x, z, p.points);
  const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = x - p.cx, dz = z - p.cz, u = c * dx - s * dz, v = s * dx + c * dz;
  if (p.shape === 'rect') { const qx = Math.abs(u) - p.a, qz = Math.abs(v) - p.b; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0); }
  const outer = ellipseSD(u, v, p.a, p.b);
  return p.shape === 'ring' ? Math.max(outer, -ellipseSD(u, v, p.a * p.inner, p.b * p.inner)) : outer;
}
export function partBounds(p) {
  if (p.points) return p.points.reduce((b, [x, z]) =>
    [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], z), Math.max(b[3], z)], [Infinity, -Infinity, Infinity, -Infinity]);
  const c = Math.abs(Math.cos(p.rot)), s = Math.abs(Math.sin(p.rot));
  const dx = p.shape === 'rect' ? c * p.a + s * p.b : Math.hypot(c * p.a, s * p.b);
  const dz = p.shape === 'rect' ? s * p.a + c * p.b : Math.hypot(s * p.a, c * p.b);
  return [p.cx - dx, p.cx + dx, p.cz - dz, p.cz + dz];
}
const smallHalf = p => p.points ? Math.min(...(b => [b[1] - b[0], b[3] - b[2]])(partBounds(p))) / 2 : Math.min(p.a, p.b) * (p.shape === 'ring' ? 1 - p.inner : 1);
// a shore that wanders a little, the same every time
const wander = (x, z, seed) => Math.sin(x * 23.1 + seed) * Math.sin(z * 19.7 - seed * .7) * .6 + Math.sin(x * 51.3 - z * 47.9 + seed * 1.9) * .4;

// What the places have handed to the land so far, for whatever is planted after them (the woods: mountain.js).
// One map unit per cell keeps the forest's per-tree check local. The map spans fewer than 256 cells per axis.
const cells = new Map(), cellKey = (x, z) => x * 256 + z;
function register(p) {
  p.box = partBounds(p);
  const [x0, x1, z0, z1] = p.box;
  for (let x = Math.floor(x0); x <= Math.floor(x1); x++) for (let z = Math.floor(z0); z <= Math.floor(z1); z++) {
    const key = cellKey(x, z);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(p);
  }
}
function findPart(x0, x1, z0, z1, accept) {
  for (let x = Math.floor(x0); x <= Math.floor(x1); x++) for (let z = Math.floor(z0); z <= Math.floor(z1); z++) {
    const parts = cells.get(cellKey(x, z));
    if (!parts) continue;
    for (const p of parts) {
      const b = p.box;
      if (x0 <= b[1] && x1 >= b[0] && z0 <= b[3] && z1 >= b[2] && accept(p)) return p;
    }
  }
  return null;
}
// The kind of place ground at (x, z), within pad map units of it; null if none.
export function siteGroundAt(x, z, pad = 0) {
  return findPart(x - pad, x + pad, z - pad, z + pad, p => partSD(p, x, z) < pad)?.kind ?? null;
}
// Cached field plots predate new ponds. Only plots near a written pond need a fresh clearance check.
const isWaterPart = p => p.kind === 'water';
export function nearSiteWaterBox(x0, x1, z0, z1) {
  return !!findPart(x0, x1, z0, z1, isWaterPart);
}

// How much of a part lies over the map's own water (before any part is written).
export function realWaterShare(p, wetAt) {
  const [x0, x1, z0, z1] = partBounds(p); let n = 0, wet = 0;
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    const x = x0 + (x1 - x0) * i / 10, z = z0 + (z1 - z0) * j / 10;
    if (partSD(p, x, z) > 0) continue; n++; if (wetAt(x, z)) wet++;
  }
  return n ? wet / n : 0;
}

// Write water parts into the map's water raster. Returns the parts that were written.
export function writeSiteWater(parts, seed = 1) {
  if (!W100.px || !parts.length) return [];
  const px = W100.px, cols = W100.cols, written = [];
  let touched = false;
  for (const p of parts) {
    const [x0, x1, z0, z1] = partBounds(p), pad = 12 * CELL, wob = smallHalf(p) * SITE_GROUND.wobble;
    const i0 = Math.max(0, Math.floor((lonOf(x0 - pad) - W100.west) / W100.cellLon)), i1 = Math.min(cols - 1, Math.ceil((lonOf(x1 + pad) - W100.west) / W100.cellLon));
    const j0 = Math.max(0, Math.floor((W100.north - latOf(z0 - pad)) / W100.cellLat)), j1 = Math.min(W100.rows - 1, Math.ceil((W100.north - latOf(z1 + pad)) / W100.cellLat));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const [x, z] = P(W100.west + (i + .5) * W100.cellLon, W100.north - (j + .5) * W100.cellLat);
      const d = (partSD(p, x, z) + wob * wander(x, z, seed)) / CELL, r = Math.round(128 + 12 * (d + WATER_WIDEN)), k = (j * cols + i) * 4;
      if (r >= px[k]) continue;
      px[k] = Math.max(0, r); px[k + 1] = 255; px[k + 2] = 0; touched = true;
    }
    written.push(p); register(p);
  }
  if (touched) W100.tex.needsUpdate = true;
  return written;
}

// Lay paving and lawn parts on the ground: one mesh, its rim thinning out so it has no edge line (as the apron).
// height(x, z) is the ground there; lawnColour the land's own colour (it follows the season).
export function layPatches(parts, height, { lawnColour, seed = 1 }) {
  if (!parts.length) return null;
  const pos = [], col = [], random = (a => () => { a = (a * 16807) % 2147483647; return a / 2147483647; })(Math.abs(seed) % 2147483646 + 1);
  const RINGS = [0, .25, .5, .7, .85, .94, 1, 1.04], fade = f => 1 - THREE.MathUtils.smoothstep(f, .96, 1.04), N = 64;
  for (const p of parts) {
    const base = p.kind === 'lawn' ? new THREE.Color(1, 1, 1) : new THREE.Color(p.colour);
    const outline = [], centre = [p.cx, p.cz];
    if (p.points) { const [x0, x1, z0, z1] = partBounds(p); centre[0] = (x0 + x1) / 2; centre[1] = (z0 + z1) / 2; }
    for (let n = 0; n < N; n++) {
      const t = n / N * Math.PI * 2, dx = Math.cos(t), dz = Math.sin(t);
      // walk out from the centre to the edge along this direction (works for every shape the parts have)
      let lo = 0, hi = Math.max(p.a || 0, p.b || 0, 1e-3) * 3;
      if (p.points) { const [x0, x1, z0, z1] = partBounds(p); hi = Math.hypot(x1 - x0, z1 - z0); }
      const outer = q => p.shape === 'ring' ? partSD({ ...p, shape: 'ellipse' }, centre[0] + dx * q, centre[1] + dz * q) : partSD(p, centre[0] + dx * q, centre[1] + dz * q);
      for (let s = 0; s < 24; s++) { const m = (lo + hi) / 2; if (outer(m) < 0) lo = m; else hi = m; }
      const w = 1 + .035 * Math.sin(3 * t + seed) + .025 * Math.sin(7 * t + seed * 2.3);
      outline.push([dx * lo * w, dz * lo * w]);
    }
    const inner = p.shape === 'ring' ? p.inner : 0;
    const rings = inner ? [inner * .85, inner * .9, inner, (inner + 1) / 2, 1 - .03, 1, 1.03] : RINGS; // (a ring runs on under the water it rims: the water hides it)
    const alpha = inner ? f => (1 - THREE.MathUtils.smoothstep(f, 1, 1.03)) * THREE.MathUtils.smoothstep(f, inner * .85, inner * .9) : fade;
    const pt = (r, n) => { const [ox, oz] = outline[n % N], x = centre[0] + ox * r, z = centre[1] + oz * r; return [x, height(x, z) + SITE_GROUND.lift, z]; };
    const tone = () => { const f = .94 + random() * .09; return [base.r * f, base.g * f, base.b * f * (p.kind === 'lawn' ? .97 : 1)]; };
    for (let r = 0; r < rings.length - 1; r++) for (let n = 0; n < N; n++) {
      const a = pt(rings[r], n), b = pt(rings[r], n + 1), c = pt(rings[r + 1], n + 1), d = pt(rings[r + 1], n);
      const aa = alpha(rings[r]), ab = alpha(rings[r + 1]), t1 = tone(), t2 = tone();
      // (wound so the face looks up)
      if (rings[r] > 0) { pos.push(...a, ...c, ...b); col.push(...t1, aa, ...t1, ab, ...t1, aa); }
      pos.push(...a, ...d, ...c); col.push(...t2, aa, ...t2, ab, ...t2, ab);
    }
    register(p);
  }
  // every triangle faces up (whatever way its ring ran round)
  for (let t = 0; t < pos.length; t += 9) {
    const ux = pos[t + 3] - pos[t], uz = pos[t + 5] - pos[t + 2], vx = pos[t + 6] - pos[t], vz = pos[t + 8] - pos[t + 2];
    if (uz * vx - ux * vz < 0) for (let k = 0; k < 3; k++) { const a = t + 3 + k, b = t + 6 + k; [pos[a], pos[b]] = [pos[b], pos[a]]; const ca = (t / 9 * 3 + 1) * 4 + k, cb = (t / 9 * 3 + 2) * 4 + k; [col[ca], col[cb]] = [col[cb], col[ca]]; }
    if (uz * vx - ux * vz < 0) { const ca = (t / 9 * 3 + 1) * 4 + 3, cb = (t / 9 * 3 + 2) * 4 + 3; [col[ca], col[cb]] = [col[cb], col[ca]]; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.computeVertexNormals();
  return geo;
}
