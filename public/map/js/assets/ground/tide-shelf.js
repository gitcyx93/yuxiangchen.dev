import { rng } from '../core/context.js';
import { tone, mixc } from '../parts/pieces.js';
import { v, join, lid, quad } from './coast.js';

// A joint belongs to both neighbouring plates. Cut every cell on the perpendicular
// bisectors, then bevel the lips back from that same line. Low cells flood together.
export function tideShelf({ ctx, C, bed, far, rock, wet }) {
  const r = rng(ctx.seed), sites = [];
  for (let j = -3; j <= 3; j++) for (let i = -4; i <= 4; i++) {
    const x = 5.7 * i + r.jit(2.25), z = 5.1 * j + r.jit(1.9);
    sites.push(v(x, 0, z));
  }
  const edge = Array.from({ length: 14 }, (_, i) => {
    const a = 2 * Math.PI * i / 14; return v(28 * Math.cos(a), 0, 17 * Math.sin(a));
  });
  for (const site of sites) {
    let ring = edge;
    for (const other of sites) {
      if (other === site) continue;
      const d = other.clone().sub(site), middle = site.clone().lerp(other, .5).dot(d), clipped = [];
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length], da = a.dot(d) - middle, db = b.dot(d) - middle;
        if (da <= 0) clipped.push(a);
        if ((da <= 0) !== (db <= 0)) clipped.push(a.clone().lerp(b, da / (da - db)));
      });
      ring = clipped;
    }
    if (!ring.length) continue;
    const center = ring.reduce((p, a) => p.add(a), v(0, 0, 0)).divideScalar(ring.length), { x, z } = center;
    const pool = Math.min(Math.hypot((x + 10) / 9, (z - 2) / 5), Math.hypot((x - 7) / 6, (z + 6) / 6), Math.hypot((x - 13) / 10, (z - 6) / 4));
    const exposed = Math.hypot(x / 26, z / 16);
    if (exposed > .8 && Math.sin(x + 3 * z) > .38) continue;
    const h = .85 + Math.min(1, pool - .8) * 1.35 + r.jit(.24), c = tone(mixc(C.stoneCool, C.concreteOld, r()), r.range(.72, 1.24));
    const rim = (k, y) => ring.map(a => a.clone().lerp(center, k).setY(y));
    // Open joints and low cells show the map's sea, including its reflection and waves.
    if (h < .75) continue;
    const cap = rim(far ? .04 : .135, h);
    if (!far) for (const p of cap) {
      const wear = exposed > .8 ? .18 : .06;
      p.x += wear * Math.sin(p.z * 2); p.z += wear * Math.cos(p.x);
      p.y += .07 * Math.cos(p.z + p.x);
    }
    if (far) join(rock, rim(0, 0), cap, C.concreteStain);
    else {
      const damp = rim(.026, .74), lip = rim(.05, Math.max(.75, h - .14));
      join(rock, rim(.02, bed), damp, C.iron); join(wet, damp, lip, tone(c, .48)); join(rock, lip, cap, tone(c, 1.24));
    }
    lid(h < 1.18 ? wet : rock, cap, center.clone().setY(h), h < 1.18 ? tone(c, .63) : c);
  }
}

// Through opening, facing ±z. The arch is hollow from the seaward lip to the back.
export function rockArch({ rock, C, far }, x, z, width, spring, depth, rise, road = false) {
  const n = far ? 8 : 24, cuts = far ? [-1, 1] : [-1, -.93, -.7, .1, .67, .93, 1];
  let last;
  for (const cut of cuts) {
    const inner = [], outer = [];
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * i / n, u = Math.cos(a), w = Math.sin(a);
      const chip = .12 * Math.sin(a * 7 + cut) + .064 * Math.cos(13 * a + cut * 6);
      const dz = z + depth * cut, k = road ? 1 : 1 + .72 * chip;
      inner.push(v(x + width * k * u, spring + width * k * w, dz));
      outer.push(v(x + (width + rise) * u * (1 + chip), spring + (width + rise) * w * (1 + chip), dz + chip * depth));
      if (!i) continue;
      const j = i - 1;
      if (last) {
        quad(rock, last.inner[j], inner[j], inner[i], last.inner[i], road ? C.iron : C.concreteStain);
        quad(rock, last.outer[j], last.outer[i], outer[i], outer[j], w > .82 && road ? C.moss : C.stoneCool);
      }
      if (cut === 1) quad(rock, inner[j], outer[j], outer[i], inner[i], tone(C.stoneCool, .93 + chip));
      if (cut === -1) quad(rock, inner[i], outer[i], outer[j], inner[j], C.stoneCool);
    }
    last = { inner, outer };
  }
}
