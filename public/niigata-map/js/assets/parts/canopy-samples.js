import { Soft, V } from './soft.js';
import { growTrunk } from './trunk.js';
import { LeafCrowns, sprayMask } from './crown.js';
import { treeForms } from '../flora/trees.kinds.js';
import { rng } from '../core/context.js';
import { LOOK } from '../core/look.js';
import { growSugi } from '../flora/conifers.js';
const maskN = 256,
  ta = Math.PI * 2,
  sat = (x) => Math.max(0, Math.min(1, x)),
  cl = (x) => Math.round(255 * sat(x));
// A new 256-square perforated cluster. Stamps come from the Japanese library's mathematical short twig.
// R=cover, G=optical thickness; only the coverage target is taken from the plant study, not its leaf texture.
function masks() {
  const r = rng(27),
    N = maskN,
    a = new Uint8Array(N * N * 4);
  let filled = 0;
  for (let i = 0; i < 32; i++) {
    const phi = i * 2.399 + r.jit(0.3),
      d = Math.sqrt(i / 32) * 0.86,
      s = 0.33 + r() * 0.15,
      dx = Math.cos(phi) * d,
      dy = Math.sin(phi) * d,
      ang = -phi + 1.57 + r.jit(0.62),
      c = Math.cos(ang),
      t = Math.sin(ang);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const px = ((x + 0.5) * 2) / N - 1,
          py = ((y + 0.5) * 2) / N - 1,
          xx = px - dx,
          yy = py - dy,
          rad = px * px + py * py;
        if (
          rad > 0.995 ||
          Math.abs(xx) > s * 1.2 ||
          Math.abs(yy) > s * 1.2 ||
          !sprayMask((xx * c - yy * t) / s, (xx * t + yy * c) / s, i % 3 === 1 ? 3 : 0)
        )
          continue;
        const at = (y * N + x) * 4;
        if (!a[at]) filled++;
        a[at] = 255;
        a[at + 1] = Math.min(248, a[at + 1] + cl(0.18 + 0.27 * (1 - rad)));
        a[at + 2] = cl((1 - rad) * 0.65 + 0.21);
        a[at + 3] = 255;
      }
    if (filled > N * N * 0.5) break;
  }
  return a;
}
function model(type, seed) {
  const r = rng(seed),
    H = 10,
    points = [],
    segments = [];
  function stem(list, radii) {
    for (let i = 1; i < list.length; i++)
      if (radii[i - 1] > 0.048)
        segments.push([
          ...list[i - 1].toArray().map((v) => v / H),
          ...list[i].toArray().map((v) => v / H),
          radii[i - 1] / H,
          radii[i] / H,
        ]);
  }
  if (type === 'sugi') {
    growSugi(
      { height: H, wide: 1.24 },
      { seed, unit: 1, heightAt: () => 0, look: LOOK },
      { tube: stem, spray: (p) => points.push(p.clone().multiplyScalar(1 / H)) },
    );
  } else {
    const form = treeForms[type],
      W = new Soft(),
      base = V(0, 0, 0);
    W.tube = stem;
    const tips = growTrunk(W, r, base, H, 1, form, () => [0.15, 0.08, 0.04]);
    const leaves = new LeafCrowns();
    leaves.addBoughs(r, tips, base, H, 1, form, [1, 1, 1], 1600, form.tile, null);
    const F = leaves.fields;
    for (let i = 0; i < F.position.length; i += 12) points.push(V().fromArray(F.position, i).multiplyScalar(0.1));
  }
  // Group the actual branch-tip samples. A progressive set of outer shell centres from the same original tree.
  const centre = points.reduce((p, v) => p.add(v), V(0, 0, 0)).divideScalar(points.length),
    cedar = type === 'sugi';
  const bottom = Math.min(...points.map((p) => p.y)),
    top = Math.max(...points.map((p) => p.y)),
    maxRad = Math.max(...points.map((p) => Math.hypot(p.x - centre.x, p.z - centre.z)));
  const wanted = cedar ? 0.232 : type === 'sakura' ? 0.515 : type === 'keyaki' ? 0.405 : 0.44;
  for (const p of points) {
    p.x = ((p.x - centre.x) * wanted) / maxRad;
    p.z = ((p.z - centre.z) * wanted) / maxRad;
    p.y =
      ((p.y - bottom) / (top - bottom)) * (cedar ? 0.74 : type === 'sakura' ? 0.44 : 0.58) +
      (cedar ? 0.25 : type === 'sakura' ? 0.42 : 0.36);
  }
  const shell = cedar ? 0.64 : type === 'sakura' ? 0.63 : 0.65;
  const scores = points.map((p) => {
    const nn = V(p.x, (p.y - shell) * (cedar ? 0.12 : type === 'sakura' ? 1.85 : 1.22), p.z);
    const length = nn.length();
    nn.normalize();
    if (cedar) nn.y = 0.32 + p.y * 0.25;
    return { p, n: nn.normalize(), keep: 0.42 + sat(length / (cedar ? 0.2 : 0.43)) * 0.58, dist: 99 };
  });
  const cards = [];
  let selected = scores.reduce((a, b) => (a.p.y > b.p.y ? a : b));
  for (let j = 0; j < 215; j++) {
    const p = selected.p,
      crown = selected.keep;
    cards.push([
      ...p.toArray(),
      ...selected.n.toArray(),
      r.range(0.81, 1.2) * (cedar ? 0.95 - 0.5 * Math.pow(p.y, 4) : 1),
      r() * ta,
      crown,
    ]);
    let best = -1;
    for (const t of scores) {
      t.dist = Math.min(t.dist, t.p.distanceToSquared(p));
      const w = t.dist * (0.19 + 0.81 * t.keep ** 4);
      if (w > best) {
        best = w;
        selected = t;
      }
    }
  }
  // Only the major trunk and crotches are needed under a closed canopy.
  const stems = segments.filter((s) => s[1] < (cedar ? 0.44 : 0.54) && s[6] > 0.007).slice(0, 20);
  return { type, cards, stems };
}
let samples;
export function branchForms() {
  const names = ['shii', 'keyaki', 'shii', 'sakura', 'sugi', 'sugi', 'sugi', 'keyaki'];
  return samples ??= names.map((k, i) => model(k, i * 3721 + 977));
}
export function canopySamples() {
  const mask = masks(), forms = branchForms();
  // Reproject our clusters into compact crown tiles. The map's own far-distance choice; no captured material.
  const S = 256,
    W = S * 4,
    H = S * 4,
    atlas = new Uint8Array(W * H * 4);
  for (let id = 0; id < 16; id++) {
    const f = forms[id % 8],
      cedar = f.type === 'sugi',
      a = id < 8 ? 0.66 : 1.18,
      ca = Math.cos(a),
      sa = Math.sin(a),
      dx = (id % 4) * S,
      dy = (id >> 2) * S,
      depth = new Float32Array(S * S).fill(-90),
      sq = cedar ? 0.82 : 1.32;
    const N = cedar ? 92 : 38;
    for (const [x, y, z, nx, ny, nz, r, rot, open] of f.cards.slice(0, N)) {
      const ux = x / sq + 0.5,
        uy = ((y - 0.57) * ca - z * sa) / 1.24 + 0.5,
        uz = (y - 0.57) * sa + z * ca;
      const R = r * (cedar ? 0.115 : 0.212),
        c = Math.cos(rot),
        t = Math.sin(rot);
      for (let j = Math.max(0, Math.floor((uy - R / 1.24) * S)); j < Math.min(S, (uy + R / 1.24) * S); j++)
        for (let i = Math.max(0, Math.floor((ux - R / sq) * S)); i < Math.min(S, (ux + R / sq) * S); i++) {
          const vx = (((i + 0.5) / S - ux) * sq) / R,
            vy = (((j + 0.5) / S - uy) * 1.24) / R,
            b = vx * vx + vy * vy;
          if (b >= 1) continue;
          const index = (Math.floor((vy * c - vx * t + 1) * 128) * 256 + Math.floor((vx * c + vy * t + 1) * 128)) * 4;
          if (!mask[index]) continue;
          const q = j * S + i,
            th = mask[index + 1] / 255,
            surface = uz + R * (1 - b) * 0.37 + th * 0.013;
          if (depth[q] > surface) continue;
          depth[q] = surface;
          const p = ((j + dy) * W + i + dx) * 4,
            normal = V(
              nx * 0.84 + vx * 0.36,
              (ny * ca - nz * sa) * 0.81 + vy * 0.35,
              Math.max(0.18, ny * sa + nz * ca) + 0.23,
            ).normalize();
          atlas[p] = cl(normal.x * 0.5 + 0.5);
          atlas[p + 1] = cl(normal.y * 0.5 + 0.5);
          atlas[p + 2] = cl(0.11 + 0.47 * open + 0.25 * th + 0.17 * sat(y));
          atlas[p + 3] = 255;
        }
    }
  }
  return { mask, atlas, forms };
}
