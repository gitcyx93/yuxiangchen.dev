// 米制潮间带。近远共用岩层断面；远看省掉薄层和碎屑，仍留出岩洞和潮沟。
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { buildAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { at, IDENTITY, Pieces, mixc, tone } from '../parts/pieces.js';

export const v = (x, y, z) => new THREE.Vector3(x, y, z);
const tau = Math.PI * 2;
export function quad(P, a, b, c, d, color) {
  P.tri(a, b, c, color); P.tri(a, c, d, color);
}
export function join(P, lower, upper, color) {
  lower.forEach((a, i) => {
    const j = (i + 1) % lower.length;
    quad(P, a, upper[i], upper[j], lower[j], color);
  });
}
export function lid(P, ring, center, color) {
  ring.forEach((a, i) => P.tri(center, ring[(i + 1) % ring.length], a, color));
}

// Repeated loose stones, grass and flowers have independent transforms, not independent meshes.
export function repeat(group, stock, matrices) {
  if (!matrices.length) return;
  const mesh = new THREE.InstancedMesh(stock.geometry, stock.material, matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  group.add(mesh);
}

function lilies(ctx) {
  const P = new Pieces(), C = ctx.look.albedo;
  P.box(at(IDENTITY, 0, .5, 0), .038, 1, .038, C.fernFrond);
  for (let i = 0; i < 6; i++) {
    const a = i * tau / 6, x = Math.cos(a), z = Math.sin(a);
    const foot = v(0, .96, 0), tip = v(x * .28, 1.16, z * .28);
    const left = v(x * .2 - z * .1, 1.18, z * .2 + x * .1), right = v(x * .2 + z * .1, 1.18, z * .2 - x * .1);
    P.tri(foot, left, right, C.dandelionGold); P.tri(left, tip, right, C.sunflowerRay);
    P.tri(v(0, 0, 0), v(.12 * z, .3, -.12 * x), v(.39 * x, .61 + i * .03, .39 * z), C.fernFrond);
  }
  return new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true, side: THREE.DoubleSide }));
}

export function coastGrass(look, season) {
  const leaf = new THREE.Color(look.colors.grass[season]).toArray();
  return mixc(leaf, look.albedo.village.shrub, .36);
}

export function shoreline(ctx, far) {
  const C = ctx.look.albedo, group = new THREE.Group(), rock = new Pieces(), wet = new Pieces(), turf = new Pieces();
  const shingle = [], grass = [], blooms = [], plant = rng(ctx.seed + 75);
  const stone = mixc(C.stoneCool, C.concreteOld, .6), dark = mixc(C.iron, C.concreteStain, .55);
  const meadow = coastGrass(ctx.look, ctx.season);
  const bed = far ? 0 : -3.5;
  function face(a, b, c, color, green, flowers) {
    const n = b.clone().sub(a).cross(c.clone().sub(a)), area = n.length() / 2;
    if (!green || n.normalize().y < .52) { rock.tri(a, b, c, color); return; }
    turf.tri(a, b, c, tone(meadow, .78 + .27 * n.y + plant.jit(.12)));
    if (far || ctx.season === 'winter') return;
    for (let i = 0; i < Math.floor(area * (flowers ? .65 : .28) + plant()); i++) {
      const t = Math.sqrt(plant()), p = b.clone().lerp(c, plant()).lerp(a, 1 - t);
      const patch = Math.sin(p.x * .42 + p.z * .18) + Math.cos(p.z * .85 - p.y * .36);
      const h = plant.range(.57, 1.27);
      grass.push(at(IDENTITY, p.x, p.y - .04, p.z, plant() * tau).scale(v(1.5, h, 1.5)));
      if (flowers && ctx.season === 'summer' && patch > plant.jit(.85)) {
        const k = plant.range(.7, 1.48);
        blooms.push(at(IDENTITY, p.x, p.y, p.z, plant() * tau, plant.jit(.16), plant.jit(.18)).scale(v(k, k, k)));
      }
    }
  }
  // A tilted stack of weathered beds. Erosion follows the same joints from foot to crest.
  function crag(x, z, rx, rz, h, { lean = 0, back = 0, cap = .5, green = 2, flowers = false, base = bed, tilt = .07, warm = .18 } = {}) {
    const phase = x * 1.6 + z * .36, n = far ? (h > 18 ? 12 : 8) : 24;
    const layers = far ? [[0, 1], [.58, .8], [.88, cap + .13], [1, cap * .72]]
      : [[0, 1], [.09, .96], [.17, .89], [.19, .92], [.34, .89], [.41, .81], [.44, .82], [.58, .8], [.63, .72], [.65, .77], [.79, cap + .2], [.88, cap + .13], [.96, cap], [1, cap * .72]];
    let prev;
    for (const [t, radius] of layers) {
      const ring = Array.from({ length: n }, (_, i) => {
        const a = tau * i / n, u = Math.cos(a), w = Math.sin(a);
        const joint = Math.sin(6 * a + phase + .8 * t);
        const r = radius * (1 + .112 * Math.cos(3 * a + phase) + .09 * Math.sin(a * 5 - phase) + .066 * joint + .045 * Math.sin(a * 9 + phase + t * 7));
        const rise = tilt * (u + .54 * Math.sin(3 * a + phase) + .22 * joint) * Math.min(t * 3, (1.1 - t) * 3, 1);
        const y = t === 0 ? base : Math.max(0, base) + (h - Math.max(0, base)) * (t + rise);
        return v(x + lean * t + rx * u * r, y, z + back * t + rz * w * r);
      });
      if (prev) for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, a = prev[i], b = ring[i], c = ring[j], d = prev[j];
        const vein = .88 + .1 * Math.sin(i * tau / n * 5 + phase) + .09 * Math.cos(19 * t + phase);
        const col = tone(t <= .17 ? dark : t === .41 || t === .63 ? C.stonePale : mixc(stone, C.mineRockPale, warm), vein);
        const covered = t >= green + .13 * Math.sin(3 * tau * i / n + phase);
        face(a, b, c, col, covered, flowers); face(a, c, d, tone(col, .97), covered, flowers);
      }
      prev = ring;
    }
    const top = v(x + lean, h, z + back);
    prev.forEach((a, i) => face(top, prev[(i + 1) % n], a, C.stonePale, green <= 1, flowers));
  }
  function strand(x, z, dx, dz, count, size, y = 0) {
    const r = rng(ctx.seed + x * 51 + z * 83), start = shingle.length;
    for (let i = 0; i < count; i++) {
      const t = r(), s = size * (.14 + .86 * r() ** 2);
      shingle.push(at(IDENTITY, x + dx * t + r.jit(size), y, z + dz * t + r.jit(size), r.jit(1.6), r.jit(.2), r.jit(.21)).scale(v(s, s * r.range(.5, 1.45), s * r.range(.48, 1))));
    }
    if (!far) return;
    // Keep the outer and tallest stones of each strand as simple low outcrops.
    const stones = shingle.splice(start).map(m => new THREE.Box3(v(-.95, -.52, -.82), v(1, .99, .8)).applyMatrix4(m));
    const rim = new Set();
    for (const axis of ['x', 'z', 'y']) {
      rim.add(stones.reduce((a, b) => a.max[axis] > b.max[axis] ? a : b));
      if (axis !== 'y') rim.add(stones.reduce((a, b) => a.min[axis] < b.min[axis] ? a : b));
    }
    for (const box of rim) {
      const { x, z } = box.getCenter(v(0, 0, 0));
      lid(rock, [v(box.min.x, 0, z), v(x, 0, box.min.z), v(box.max.x, 0, z), v(x, 0, box.max.z)], v(x, box.max.y, z), stone);
    }
  }
  function finish() {
    for (const [P, roughness, snowHold] of [[rock, .93, .78], [turf, .89, 1], [wet, .24, 0]]) {
      if (!P.pos.length) continue;
      // Map placement uses the far mesh's lowest vertex as ground, not the buried footings.
      if (far) for (let i = 1; i < P.pos.length; i += 3) P.pos[i] = Math.max(0, P.pos[i]);
      const m = new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true, roughness, snowHold }));
      m.userData.meadow = P === turf;
      group.add(m);
    }
    if (shingle.length) {
      const P = new Pieces(), ring = [[-.95,-.2],[-.36,-.82],[.61,-.7],[1,.03],[.42,.8],[-.71,.66]].map(([x,z]) => v(x, .37, z));
      const crown = ring.map(p => v(p.x * .68, .85 + .14 * p.x, p.z * .72));
      join(P, ring.map(p => v(p.x * .93, -.52, p.z * .96)), ring, dark);
      join(P, ring, crown, stone); lid(P, crown, v(0, .94, 0), C.stonePale);
      repeat(group, new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true })), shingle);
    }
    if (grass.length) repeat(group, buildAsset('grass', { plantingStock: true, clump: 8 }, ctx).object, grass);
    if (blooms.length) repeat(group, lilies(ctx), blooms);
    group.scale.setScalar(ctx.unit);
    group.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    return group;
  }
  return { C, group, rock, wet, bed, crag, strand, finish, far, ctx };
}
