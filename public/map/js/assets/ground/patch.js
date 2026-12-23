// NOTE for whoever works on the trip (user 11-26): the round ground under each fine model and the tray it stands on
// when spread are a stopgap; the user means to remake this ground. Ask before building on them. The rule they follow
// is docs/map-rules.md 3 (the trip's exception) and 2 ("a place's ground belongs to the land"); js/trip-models.js
// groundOrTray does the stopgap.
// Asset: the ground of a place shown as a model on the trip's map (user 11-26: "the ground too must be the fine kind,
// not buildings standing alone"). A disc of ground with what the place stands on: an old road with its channels and
// gravel yards and fields beyond (a post town), a paved street (a town), a lawn with a path (a garden, a temple), a bank
// and water (by a river or the sea), the castle's moat round a stone-walled island, a lagoon's water and reed beds.
// Tufts of grass stand where it grows, a ring of trees closes it round. Its rim sinks in a soft slope, so it goes down
// into the map's own ground rather than ending in an edge. In metres, y = 0 the ground's level, the road along z.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Soft, place, V } from '../parts/soft.js';
import { stoneFace } from '../parts/castle.js';

export const PATCH_KINDS = ['村（土路、水渠、田）', '町（石板街）', '庭园（草地、小路）', '水边（岸和水）', '城（护城河、石垣）', '湖（水面、芦苇）'];
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], tone = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// The trip's ground and its ring of trees share one mesh and one triangle budget.
function addRimTree(S, r, C, x, y, z, h, wide, season) {
  const R = h * .34 * wide, cy = y + h - R * .95;
  const leanX = r.jit(.06) * h, leanZ = r.jit(.06) * h, centre = V(x + leanX, cy, z + leanZ);
  const bark = t => tone(C.barkBrown, .8 + .5 * t);
  S.root = y;
  S.tube([V(x, y - .1, z), V(x + leanX * .3, y + (cy - y) * .45, z + leanZ * .3),
    V(centre.x, cy - R * .2, centre.z)], [h * .05, h * .032, h * .022], bark, 7);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + r() * .8;
    S.tube([V(x + leanX * .5, y + (cy - y) * .62, z + leanZ * .5),
      V(centre.x + Math.cos(a) * R * .45, cy + R * .05, centre.z + Math.sin(a) * R * .45)],
    [h * .022, h * .01], bark, 5);
  }
  const base = mixc(C.crown, C.crownSun, .15 + .3 * r());
  if (season === 'winter') {
    for (let i = 0; i < 16; i++) {
      const a = r() * 6.283, t = Math.acos(1 - 1.4 * r());
      const d = V(Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t));
      S.tube([centre.clone().addScaledVector(d, R * .2), centre.clone().addScaledVector(d, R * .95)],
        [h * .008, h * .003], bark, 4);
    }
    return;
  }
  const col = season === 'autumn' ? mixc(base, C.crownAutumn, .5 + .5 * r())
    : season === 'spring' ? mixc(base, C.crownSun, .45) : base;
  const count = Math.round(54 + 26 * r());
  for (let i = 0; i < count; i++) {
    const a = r() * 6.283, t = Math.acos(1 - 1.75 * r());
    const lump = .82 + .18 * Math.sin(a * 3 + t * 4 + h), deep = i % 5 === 0 ? .55 : 1;
    const d = V(Math.cos(a) * Math.sin(t), Math.cos(t) * (Math.cos(t) < 0 ? .6 : .92), Math.sin(a) * Math.sin(t));
    const p = centre.clone().addScaledVector(d, R * lump * deep), size = R * r.range(.26, .4);
    const lit = .72 + .34 * Math.max(0, d.y) - .22 * Math.max(0, -d.y);
    S.ball(place(p.x, p.y, p.z, r() * 3, r.jit(.4)), size, size * r.range(.6, .8), size,
      tone(col, lit * r.range(.88, 1.14)), (bx, by) => .9 + .16 * by, { centre, own: .32 });
  }
}

// what the ground is at (x, z): its colour, height, whether grass grows and whether it is water
function groundAt(kind, x, z, R, C, n) {
  const ax = Math.abs(x), wob = (n(x * .15, z * .15) - .5);
  const grass = mixc(C.gGrass, C.gGrassSun, .25 + .5 * n(x * .05 + 3, z * .05)), gravel = tone(C.gGravel, 1 + .15 * wob);
  if (kind === 0) { // a post town: the road along z, a channel either side, gravel yards, fields of stubble beyond
    if (ax < 3.5) return { c: tone(C.gRoad, 1 + .1 * wob) };
    if (ax < 5.2) return { c: C.gStoneEdge }; // (the channel's stone edges; its water is laid as a strip of its own, below)
    if (ax < 20) return { c: gravel };
    const row = .9 + .12 * Math.sin(z * 1.6); return { c: tone(ax < 24 ? C.gEarth : C.gField, row), grass: n(x * .3, z * .3) > .8 };
  }
  if (kind === 1) { // a town: a paved street across the front (+z), gravel by the houses, a little green
    if (z > 7 && z < 13) return { c: tone(C.gRoad, .92 + .1 * ((Math.floor(x / 1.2) + Math.floor(z / 1.2)) % 2)) };
    return { c: z > 13 ? grass : gravel, grass: z > 13 };
  }
  if (kind === 2) { // a garden: lawn, a gravel path winding to the front
    const path = Math.abs(x - 3 * Math.sin(z * .12)) < 1.6 && z > 0; return path ? { c: gravel } : { c: grass, grass: true };
  }
  if (kind === 3) { // by water: a bank, the water in front
    const shore = 8 + 3 * Math.sin(x * .15); if (z > shore) return { c: C.gWater, water: true, h: -.6 };
    return z > shore - 2 ? { c: C.gStoneEdge } : { c: grass, grass: true };
  }
  if (kind === 4) { // a castle: an island of lawn on a stone wall, the moat round it, the outer bank
    const r = Math.hypot(x, z), isle = R * .58; if (r < isle) return { c: r < isle * .62 ? gravel : grass, grass: r > isle * .62, h: 3 };
    if (r < isle + 9) return { c: C.gWater, water: true, h: -1.2 };
    return { c: grass, grass: true };
  }
  // a lagoon: water, reed beds at its edge
  const r = Math.hypot(x, z * 1.3); if (r < R * .55) return { c: C.gWater, water: true, h: -.3 };
  return { c: mixc(grass, C.straw, .4), grass: true };
}

defineAsset({
  name: 'ground-patch', label: '地点的地面',
  params: { radius: { label: '半径（米）', min: 15, max: 60, step: 1, value: 32 }, kind: { label: '地面（0 村 1 町 2 庭园 3 水边 4 城 5 湖）', min: 0, max: 5, step: 1, value: 0 }, trees: { label: '外圈树', min: 0, max: 12, step: 1, value: 6 } },
  budget: { triangles: 90000 },
  build({ radius: R, kind, trees }, ctx) {
    const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft(), W = new Soft(), season = ctx.season;
    const hash = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233 + ctx.seed) * 43758.5453; return s - Math.floor(s); };
    const n = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v; };
    const autumn = season === 'autumn', winter = season === 'winter';
    // the disc: rings out from the middle, the last ones sinking away (the rim goes into the map's ground)
    const rings = 22, seg = 64, rim = 1.25, pts = [];
    for (let i = 0; i <= rings; i++) { const t = i / rings, rr = R * rim * t, row = [];
      for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2, x = Math.cos(a) * rr, z = Math.sin(a) * rr, g = groundAt(kind, x, z, R, C, n);
        const sink = rr > R ? -(((rr - R) / (R * (rim - 1))) ** 1.5) * R * .18 : 0, h = (g.water ? Math.min(0, g.h ?? 0) - .4 : (g.h ?? 0) + (n(x * .3 + 7, z * .3) - .5) * .12) + sink; // (the ground is never quite flat)
        let c = g.water ? tone(C.gEarth, .5) : g.c; if (autumn && g.grass) c = mixc(c, C.gField, .3); if (winter) c = mixc(c, C.feather, .7);
        row.push({ p: V(x, h, z), c: tone(c, rr > R ? 1 - .25 * (rr - R) / (R * (rim - 1)) : 1) }); }
      pts.push(row); }
    const up = V(0, 1, 0);
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = pts[i][j], b = pts[i][(j + 1) % seg], c = pts[i + 1][(j + 1) % seg], d = pts[i + 1][j];
      const flip = new THREE.Vector3().subVectors(c.p, a.p).cross(new THREE.Vector3().subVectors(d.p, a.p)).y > 0; // (each face turned up; c, d never meet, as a, b do in the middle)
      for (const q of flip ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) S.put(q.p, up, q.c); }
    // the water's surface, a little under the ground's level, where the ground is water
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const q = [pts[i][j], pts[i][(j + 1) % seg], pts[i + 1][(j + 1) % seg], pts[i + 1][j]];
      if (!q.every(v => groundAt(kind, v.p.x, v.p.z, R, C, n).water)) continue;
      const lvl = (groundAt(kind, q[0].p.x, q[0].p.z, R, C, n).h ?? 0) - .05, col = winter ? tone(C.feather, .8) : C.gWater;
      const flip = new THREE.Vector3().subVectors(q[2].p, q[0].p).cross(new THREE.Vector3().subVectors(q[3].p, q[0].p)).y > 0;
      for (const v of flip ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]]) W.put(V(v.p.x, lvl, v.p.z), up, col); }
    // a post town's channels: a strip of water down each side of the road, finer than the disc's rings could draw it
    if (kind === 0) for (const e of [-1, 1]) { const x0 = e * 3.95, x1 = e * 4.75, L = Math.sqrt(R * R - 25) * .98, col = winter ? tone(C.feather, .8) : C.gWater;
      const q = [V(x0, .1, -L), V(x1, .1, -L), V(x1, .1, L), V(x0, .1, L)], flip = new THREE.Vector3().subVectors(q[2], q[0]).cross(new THREE.Vector3().subVectors(q[3], q[0])).y > 0;
      for (const v of flip ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]]) W.put(v, up, col); }
    // a castle's island stands on its stone wall
    if (kind === 4) { const isle = R * .58, sides = 10, ring = Array.from({ length: sides }, (_, i) => { const a = -i / sides * Math.PI * 2; return V(Math.cos(a) * isle, -1.6, Math.sin(a) * isle); });
      for (let i = 0; i < sides; i++) stoneFace(S, r, C, ring[i], ring[(i + 1) % sides], 4.6, .8, { index: i, size: .9, cornerA: false, cornerB: false }); }
    // tufts where grass grows; reeds by a lagoon's water
    for (let i = 0; i < 520; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R * .98, x = Math.cos(a) * d, z = Math.sin(a) * d, g = groundAt(kind, x, z, R, C, n); if (!g.grass) continue;
      const reed = kind === 5 && d > R * .5 && d < R * .7, h = reed ? 1.6 + r() : .35 + .3 * r(), root = tone(C.grassRoot, 1), tip = reed || autumn ? C.straw : C.grassSun; S.root = g.h ?? 0;
      for (let b = 0; b < (reed ? 4 : 3); b++) S.blade(V(x, g.h ?? 0, z), r() * 6.28, h, reed ? .06 : .09, { lean: .15 + .3 * r(), arch: .6, segs: 2, root, tip: winter ? C.feather : tip }); }
    // a ring of trees round it
    for (let i = 0; i < trees; i++) { const a = (i + r() * .6) / trees * Math.PI * 2, d = R * (.84 + .1 * r()), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (z > R * .55 && Math.abs(x) < R * .5) continue; // (the front, toward the camera, stays open)
      const g = groundAt(kind, x, z, R, C, n); if (g.water) continue; addRimTree(S, r, C, x, g.h ?? 0, z, 6 + 4 * r(), .9 + .3 * r(), season); }
    const group = new THREE.Group();
    const ground = new THREE.Mesh(S.geometry(), assetMaterial(ctx, { albedo: true, roughness: 1, side: THREE.DoubleSide })); ground.receiveShadow = true; ground.name = 'ground'; group.add(ground); // (it takes shadows, casts none: a flat ground casting onto itself only stripes)
    if (W.triangles) { const water = new THREE.Mesh(W.geometry(), assetMaterial(ctx, { albedo: true, roughness: .15 })); water.receiveShadow = true; group.add(water); }
    group.scale.setScalar(ctx.unit); return group;
  },
});
