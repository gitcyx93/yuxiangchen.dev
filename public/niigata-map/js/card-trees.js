// The close forms of the map's trees as card trees, in three tiers (after the technique study app/pilots/piecewise,
// trees.js, and Pounce Light's description of Tiny Glade's trees: billboards expanded from geometry, written to depth
// so a crown breaks up into single leaves). Geometry only: no scene, no placement, no material (near-trees.js draws).
//   near (a tree ≥ ~300 px tall)  the full skeleton (tapering tubes, root flare, surface roots) and every leaf, needle
//                                 spray or pine tuft as one card (a quad)
//   mid  (60–300 px)              the same tree as one octagon card per leaf cluster (a leafy clump, its leaves drawn
//                                 by the fragment shader), on the trunk and the first two orders of limbs
//   far  (20–60 px)               a handful of clumps (the clusters gathered into lobes) on a bare trunk
// The mid and far cards are made from the near form's clusters (place, outward normal, openness), so the three forms
// keep one silhouette and one set of light and shadow masses and can change places pixel by pixel.
// A template stands one unit tall (the Kenney model it stands in for is one unit tall; the scrub one wide, .32 tall),
// root at the origin. Per vertex: position (a card's centre), normal (the crown's rounded normal at that card),
// color = (how open to the sky, which clump / which bark, 1 leaf · .75 fruit · 0 wood), aSway (how freely it moves),
// aCard = (corner x, corner y, shape, how much the card keeps its own plane instead of facing the eye),
// aDir = (the leaf's tip direction, bulge: + a dome for clumps, − a fold along the midrib for leaves), aSize = (length, width).
// Shapes: 0 wood, 1 leaf, 2 needle spray, 3 pine tuft, 4 leafy clump, 5 hanging spray clump, 6 fruit, 7 needle clump.
import * as THREE from 'three';

export const CARD_SHAPE = { wood: 0, leaf: 1, spray: 2, tuft: 3, clump: 4, sprayClump: 5, fruit: 6, tuftClump: 7 };
export const BARK_CODE = { dark: .15, grey: .5, red: .85 };
export const TIERS = ['near', 'mid', 'far'];
// ?crown=open keeps the earlier open crowns, to compare (this file knows nothing of the art mode: near-trees.js draws)
const FILL_CROWNS = new URLSearchParams(globalThis.location?.search || '').get('crown') !== 'open';

function rng(seed) {
  let s = seed >>> 0;
  const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (a, b) => a + (b - a) * r(); r.jit = a => (r() * 2 - 1) * a; return r;
}
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// ---------- the template being built (metres; normalised at the end) ----------
class Template {
  constructor() { this.t = [0, 1, 2].map(() => ({ pos: [], nor: [], col: [], sway: [], card: [], dir: [], size: [], idx: [], cards: 0 })); }
  // a tube along pts with radii rad; tiers: [[tier, sides], ...]
  tube(pts, rad, tiers, bark, { flare = 0, lobes = 5, phase = 0, dark = 0, step = 1 } = {}) {
    for (const [tier, sides] of tiers) {
      const P = step > 1 && tier === 2 ? pts.filter((_, i) => i % step === 0 || i === pts.length - 1) : pts, R = step > 1 && tier === 2 ? rad.filter((_, i) => i % step === 0 || i === rad.length - 1) : rad;
      this.ring(tier, P, R, Math.max(3, sides), bark, { flare, lobes, phase, dark });
    }
  }
  ring(tier, pts, rad, sides, bark, { flare, lobes, phase, dark }) {
    const T = this.t[tier], n = pts.length, base = T.pos.length / 3; let prevN = null;
    for (let i = 0; i < n; i++) {
      const t = (i === 0 ? pts[1].clone().sub(pts[0]) : i === n - 1 ? pts[i].clone().sub(pts[i - 1]) : pts[i + 1].clone().sub(pts[i - 1])).normalize();
      let nn = prevN ? prevN.clone().sub(t.clone().multiplyScalar(prevN.dot(t))) : (Math.abs(t.y) < .9 ? UP.clone() : V3(1, 0, 0)).cross(t);
      if (nn.lengthSq() < 1e-8) nn = V3(1, 0, 0).cross(t);
      nn.normalize(); prevN = nn; const bn = t.clone().cross(nn).normalize();
      for (let k = 0; k < sides; k++) {
        const a = k / sides * Math.PI * 2 + phase, d = nn.clone().multiplyScalar(Math.cos(a)).addScaledVector(bn, Math.sin(a));
        let r = rad[i];
        if (flare) { const hh = pts[i].y - pts[0].y, f = Math.exp(-Math.max(hh, 0) / .32); r *= 1 + flare * f * (.45 + .55 * Math.pow(Math.max(0, Math.cos(a * lobes + .3)), 2)); }
        const p = pts[i].clone().addScaledVector(d, r), shade = 1 - dark * clamp(1 - (pts[i].y - pts[0].y) / .7);
        T.pos.push(p.x, p.y, p.z); T.nor.push(d.x, d.y, d.z); T.col.push(.55 * shade + .2, bark, 0); T.sway.push(pts[i].y);
        T.card.push(0, 0, 0, 0); T.dir.push(0, 0, 0, 0); T.size.push(0, 0);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
      const a = base + i * sides + k, b = base + i * sides + (k + 1) % sides, c = a + sides, d = b + sides;
      T.idx.push(a, c, b, b, c, d);
    }
  }
  // one card: p centre, n rounded normal, dir tip direction; open 0..1 (1 = sunlit outside), clump 0..1, flag 1 leaf / .75 fruit
  card(tier, shape, p, n, dir, len, wid, { open = 1, clump = .5, flag = 1, facing = 0, bulge = 0 } = {}) {
    const T = this.t[tier], base = T.pos.length / 3, oct = shape === CARD_SHAPE.clump || shape === CARD_SHAPE.sprayClump || shape === CARD_SHAPE.tuftClump;
    // a quad for the small cards; an octagon (8 triangles round its centre) for the clumps, which are round
    const corners = oct ? [[0, 0], ...Array.from({ length: 8 }, (_, k) => { const a = (k + .5) / 8 * Math.PI * 2, R = .5 / Math.cos(Math.PI / 8); return [Math.cos(a) * R, Math.sin(a) * R]; })]
      : [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]];
    for (const [x, y] of corners) {
      T.pos.push(p.x, p.y, p.z); T.nor.push(n.x, n.y, n.z); T.col.push(clamp(.25 + .75 * open, .2, 1), clump, flag); T.sway.push(p.y);
      T.card.push(x, y, shape, facing); T.dir.push(dir.x, dir.y, dir.z, bulge); T.size.push(len, wid);
    }
    if (oct) for (let k = 0; k < 8; k++) T.idx.push(base, base + 1 + k, base + 1 + (k + 1) % 8);
    else T.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    T.cards++;
  }
  // tier → BufferGeometry, normalised so that `height` metres become `unit` (one by default) and xz by `wide`
  geometry(tier, height, wide = 1) {
    const T = this.t[tier], k = 1 / height, g = new THREE.BufferGeometry(), sw = T.sway.map(y => Math.pow(Math.max(0, y * k), 1.6));
    // the crown darker toward its foot (as the low-poly crowns were): a card's openness times its height in the crown
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < T.card.length / 4; i++) if (T.card[i * 4 + 2] > .5) { lo = Math.min(lo, T.pos[i * 3 + 1]); hi = Math.max(hi, T.pos[i * 3 + 1]); }
    const col = T.col.slice();
    for (let i = 0; i < col.length / 3; i++) if (T.card[i * 4 + 2] > .5 && col[i * 3 + 2] > .9) { const h = clamp((T.pos[i * 3 + 1] - lo) / Math.max(1e-3, hi - lo)), o = col[i * 3];
      col[i * 3] = clamp((.12 + .88 * Math.pow(o, 1.4)) * (.62 + .38 * h * h * (3 - 2 * h)), .1, 1); }
    const pos = T.pos.map((v, i) => i % 3 === 1 ? v * k : v * k * wide), size = T.size.map(v => v * k * (wide > 1 ? Math.sqrt(wide) : 1));
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(T.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
    g.setAttribute('aCard', new THREE.Float32BufferAttribute(T.card, 4)); g.setAttribute('aDir', new THREE.Float32BufferAttribute(T.dir, 4));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 2));
    g.setIndex(T.idx); g.computeBoundingSphere();
    g.userData = { cards: T.cards, triangles: T.idx.length / 3 };
    return g;
  }
}

// ---------- growth (metres) ----------
function growLimb(r, p0, d0, len, r0, r1, segs, { trop = .1, wander = .12, droop = 0 } = {}) {
  const pts = [p0.clone()], rad = [r0], d = d0.clone().normalize(), p = p0.clone();
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    d.addScaledVector(UP, trop - droop * t * t).add(V3(r.jit(wander), r.jit(wander) * .5, r.jit(wander))).normalize();
    p.addScaledVector(d, len / segs); pts.push(p.clone()); rad.push(r0 + (r1 - r0) * Math.pow(t, .8));
  }
  return { pts, rad, dir: d.clone() };
}
const pointAt = (L, t) => { const f = clamp(t) * (L.pts.length - 1), i = Math.min(Math.floor(f), L.pts.length - 2), u = f - i;
  return { p: L.pts[i].clone().lerp(L.pts[i + 1], u), r: L.rad[i] + (L.rad[i + 1] - L.rad[i]) * u, d: L.pts[i + 1].clone().sub(L.pts[i]).normalize() }; };
function perp(d, a) { const x = (Math.abs(d.y) < .95 ? UP : V3(1, 0, 0)).clone().cross(d).normalize(), y = d.clone().cross(x); return x.multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)); }
const randDir = (r, ymin = -1, ymax = 1) => { for (;;) { const u = V3(r.jit(1), r.range(ymin, ymax), r.jit(1)), l = u.lengthSq(); if (l <= 1 && l > 1e-3) return u.normalize(); } };
// Trunks (round 2, against the reference picture, where every broadleaf stands on a stout trunk that spreads into
// its roots, lit on one side and dark on the other): girth: the trunk's radius against the first round's; flare: how
// much wider its foot; roots: how many surface roots, how far they reach (trunk radii) and how high they leave it.
// The numbers are set by eye against the reference picture (not measured from the game).
export const TRUNK_LOOK = Object.freeze({ girth: 1.4, flare: 1.45, roots: 5, reach: [1.7, 2.7], rise: 1.1 });
function roots(T, r, base, r0, n, bark, tiers = [[0, 5]]) {
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.283 + r.jit(.4), d = V3(Math.cos(a), 0, Math.sin(a)), L = r0 * r.range(...TRUNK_LOOK.reach);
    const pts = [base.clone().addScaledVector(d, r0 * .35).add(V3(0, r0 * TRUNK_LOOK.rise, 0)), base.clone().addScaledVector(d, r0 * .55 + L * .45).add(V3(0, r0 * .08, 0)), base.clone().addScaledVector(d, r0 * .5 + L).add(V3(0, -.2, 0))];
    T.tube(pts, [r0 * .62, r0 * .4, r0 * .2], tiers, bark, { phase: r() * 6 });
  }
}

// mid: every cluster as 1–2 leafy clumps; far: the clusters gathered into a few lobes (k-means)
function midFrom(T, clusters, r, shape) {
  for (const k of clusters) {
    const K = k.kind === 'pad' ? Math.max(2, Math.round(k.r / .45)) : 1;
    for (let i = 0; i < K; i++) {
      const off = i === 0 ? V3() : perp(k.n, r() * 6.283).multiplyScalar(k.r * (k.kind === 'pad' ? .55 : .4)); if (k.kind === 'pad') off.y *= .3;
      const p = k.c.clone().addScaledVector(k.n, k.r * (k.kind === 'pad' ? .12 : .08)).add(off), sz = K > 1 ? .78 : k.kind === 'leaf' ? 1.12 : 1;
      if (shape === CARD_SHAPE.sprayClump) T.card(1, shape, p, k.n, k.n.clone().multiplyScalar(.35).add(V3(0, -.95, 0)).normalize(), k.r * 2.1, k.r * 1.8, { open: k.open, clump: k.clump, facing: .15, bulge: .45 });
      else if (k.kind === 'pad') T.card(1, shape, p, k.n, V3(r.jit(.3), 1, r.jit(.3)).normalize(), k.ry * 2.6, k.r * 1.5 * sz, { open: k.open, clump: k.clump, facing: .1, bulge: .55 });
      else T.card(1, shape, p, k.n, k.n.clone().add(V3(r.jit(.4), -.25, r.jit(.4))).normalize(), k.r * 1.55 * sz, k.r * 1.55 * sz, { open: k.open * .95, clump: k.clump, facing: .12, bulge: .28 });
    }
  }
}
function farFrom(T, clusters, r, G, shape) {
  if (!clusters.length) return;
  for (const { c, R: ext, n, open } of gather(clusters, G)) {
    const p = c.clone().addScaledVector(n, ext * .12), spray = shape === CARD_SHAPE.sprayClump;
    T.card(2, shape, p, n, spray ? V3(0, -1, 0).addScaledVector(n, .25).normalize() : n.clone().add(V3(0, -.2, 0)).normalize(), ext * 1.6, ext * (spray ? .95 : 1.6), { open: open * .9, clump: r(), bulge: .35 });
  }
}

// the clusters gathered into G lobes (k-means): [{ c centre, R reach, clump, open, n mean outward normal }]
function gather(clusters, G) {
  let cent = clusters.filter((_, i) => i % Math.max(1, Math.floor(clusters.length / G)) === 0).slice(0, G).map(k => k.c.clone()), groups = [];
  for (let it = 0; it < 6; it++) {
    groups = cent.map(() => []);
    for (const k of clusters) { let b = 0, bd = Infinity; cent.forEach((c, j) => { const d = c.distanceToSquared(k.c); if (d < bd) { bd = d; b = j; } }); groups[b].push(k); }
    cent = groups.map((g, j) => g.length ? g.reduce((a, k) => a.add(k.c), V3()).multiplyScalar(1 / g.length) : cent[j]);
  }
  return groups.map((g, j) => {
    if (!g.length) return null;
    const c = cent[j], n = V3(); let open = 0, R = 0;
    for (const k of g) { open += k.open; n.add(k.n); R = Math.max(R, c.distanceTo(k.c) + k.r); }
    return { c, R, n: n.normalize(), open: open / g.length, clump: g[0].clump };
  }).filter(Boolean);
}

// A broadleaf's crown as one mass (model art, after the reference's trees: a crown is a dense ball of leaf-cluster
// cards, its limbs hidden, not fans of leaves at the ends of bare branches). The clusters at the twig ends are gathered
// into a few lobes; every tier lays its cards over the same lobes, so the three tiers keep one silhouette and one set
// of light and shade masses, and only the number of cards differs:
//   near 312, mid 215, far 38 (the counts measured on the reference's branching tree and its distant form).
// fill: the share of a tier's cards that lie inside the crown, large and dark, so nothing shows through it.
// ?crown=open keeps the earlier open crowns (a clump at every twig end), to compare.
export const CROWN_MASS = { cards: [312, 215, 38], fill: .13, cover: 2.1, most: 1.75 };
function crownMass(T, r, clusters, cc, rr, G) {
  const least = Math.min(rr.x, rr.z) * .4, lobes = gather(clusters, G).map(l => ({ ...l, R: Math.max(l.R, least) }));
  const area = lobes.reduce((a, l) => a + l.R * l.R, 0), mean = Math.sqrt(area / lobes.length);
  const pick = () => { let a = r() * area; for (const l of lobes) { a -= l.R * l.R; if (a < 0) return l; } return lobes[lobes.length - 1]; };
  const buried = (p, own) => lobes.some(l => l !== own && p.distanceTo(l.c) < l.R * .78);
  CROWN_MASS.cards.forEach((N, tier) => {
    const fill = Math.round(N * CROWN_MASS.fill), shell = N - fill;
    // a card's width: the lobes' outward half, covered about `cover` times over; never much wider than a lobe
    const s = Math.min(CROWN_MASS.cover * Math.sqrt(4 * Math.PI * area * .55 / shell), mean * CROWN_MASS.most);
    for (let i = 0; i < shell; i++) {
      let l, u, p, tries = 0;
      do { l = pick(); u = randDir(r, -.6, 1); p = l.c.clone().addScaledVector(u, Math.max(0, l.R - s * .42)); } while (buried(p, l) && ++tries < 12);
      const q = p.clone().sub(cc).divide(rr), e = q.length(), nT = q.clone().divide(rr).normalize();
      const n = u.clone().multiplyScalar(.75).addScaledVector(nT, .4).addScaledVector(UP, .08).normalize(), w = s * r.range(.86, 1.14);
      // open to the sky: outward and upward in the crown; darker in the folds where two lobes meet
      const fold = lobes.reduce((m, o) => o === l ? m : Math.max(m, clamp(1.25 - p.distanceTo(o.c) / o.R)), 0);
      const open = clamp(.3 + .42 * clamp(e) + .3 * u.y - .45 * fold - (tries >= 12 ? .2 : 0)) * r.range(.9, 1.05);
      T.card(tier, CARD_SHAPE.clump, p, n, n.clone().add(V3(r.jit(.5), -.3, r.jit(.5))).normalize(), w, w, { open, clump: clamp(l.clump + r.jit(.1)), facing: .12, bulge: .3 });
    }
    for (let i = 0; i < fill; i++) {
      const u = randDir(r, -.5, 1), p = cc.clone().add(u.clone().multiply(rr).multiplyScalar(r.range(.3, .6)));
      const n = u.clone().divide(rr).normalize().multiplyScalar(.85).addScaledVector(UP, .15).normalize(), w = s * 1.4 * r.range(.9, 1.1);
      T.card(tier, CARD_SHAPE.clump, p, n, n.clone().add(V3(r.jit(.4), -.25, r.jit(.4))).normalize(), w, w, { open: .1 + .2 * Math.max(0, u.y), clump: r(), facing: .12, bulge: .4 });
    }
  });
}
// A near leaf's size against the species' leaf: from size[0] to size[1], most of them small (the random number to the
// power skew); turn: how far its heading strays; facing: how much it keeps its own plane. (Set by eye, round 2.)
export const LEAF_SPREAD = Object.freeze({ size: [.75, 1.9], skew: 1.6, turn: 1.05, facing: [.12, .85] });
// ---------- broadleaf: trunk → limbs → branches → twigs; at every twig end a cluster of 3–4 overlapping sub-clumps ----------
function broadleaf(r, P) {
  const T = new Template(), base = V3(), bark = BARK_CODE[P.bark], tips = [];
  const r0 = P.r0 * TRUNK_LOOK.girth;
  const trunk = growLimb(r, base.clone().add(V3(0, -.25, 0)), V3(r.jit(.1) + P.lean[0], 1, r.jit(.1) + P.lean[1]), P.trunk + .1, r0, r0 * .72, 6, { trop: .02, wander: .06 });
  T.tube(trunk.pts, trunk.rad, [[0, 12], [1, 7], [2, 5]], bark, { flare: P.flare * TRUNK_LOOK.flare, dark: .3, step: 2 });
  roots(T, r, base, r0, P.roots || TRUNK_LOOK.roots, bark, [[0, 5], [1, 4]]);
  const rec = (L, depth) => {
    const kids = P.kids[depth];
    if (!kids) { tips.push({ p: L.pts[L.pts.length - 1], d: L.dir }); return; }
    for (let i = 0; i < kids; i++) {
      const t = depth === 0 ? 1 : P.from[depth] + (1 - P.from[depth]) * (kids === 1 ? 1 : i / (kids - 1)) * r.range(.85, 1);
      const at = pointAt(L, t), az = i / kids * 6.283 + r() * (depth === 0 ? .8 : 3), sp = P.spread[depth] * r.range(.8, 1.2);
      const d = at.d.clone().multiplyScalar(Math.cos(sp)).addScaledVector(perp(at.d, az), Math.sin(sp));
      const len = P.len[depth] * r.range(.75, 1.15), r0 = Math.min(at.r * (depth === 0 ? .62 : .68), at.r);
      const C2 = growLimb(r, at.p.clone().addScaledVector(at.d, -at.r * .5), d, len, r0, r0 * .5, depth < 1 ? 4 : 3, { trop: P.trop[depth], wander: P.wander, droop: P.droop[depth] });
      if (C2.pts[C2.pts.length - 1].y < .6 + P.trunk * .5) continue;
      T.tube(C2.pts, C2.rad, depth === 0 ? [[0, 6], [1, 3], [2, 3]] : depth === 1 ? [[0, 4]] : [[0, 3]], bark, { phase: r() * 6, step: 2 });
      rec(C2, depth + 1);
    }
  };
  rec(trunk, 0);
  const bb = new THREE.Box3(); for (const t of tips) bb.expandByPoint(t.p);
  const cc = bb.getCenter(V3()), rr = bb.getSize(V3()).multiplyScalar(.5).addScalar(P.cr * .8); cc.y += P.cr * .25;
  if (P.flat) rr.y *= P.flat;
  const clusters = [];
  for (const t of tips) {
    const cr = P.cr * r.range(.8, 1.2), c = t.p.clone().addScaledVector(t.d, cr * .35).add(V3(0, cr * .15, 0)), scale = r.range(.85, 1.2), clump = r();
    const qC = c.clone().sub(cc).divide(rr), nC = qC.clone().divide(rr).normalize();
    const subs = Array.from({ length: 3 + (r() < .5 ? 1 : 0) }, (_, i) => { const u = i === 0 ? nC.clone() : randDir(r, -.5, 1); return { c: c.clone().addScaledVector(u, cr * .42), r: cr * r.range(.5, .68) }; });
    const per = Math.round(P.dens * cr * cr / subs.length); let open = 0, wsum = 0;
    for (const sb of subs) for (let i = 0; i < per; i++) {
      const u = randDir(r), p = sb.c.clone().addScaledVector(u, sb.r * (.72 + .28 * Math.sqrt(r())));
      p.y -= Math.max(0, -u.y) * cr * .15;
      const q = p.clone().sub(cc).divide(rr), e = q.length(), nT = q.clone().divide(rr).normalize();
      if (e < .7 && u.dot(nT) < -.1 && r() < .75) continue;                                   // the inner side of inner clumps is never seen
      const nCl = p.clone().sub(c).normalize();
      const nrm = nT.clone().multiplyScalar(.75).addScaledVector(nCl, .45).addScaledVector(u, .25).addScaledVector(UP, .1).normalize();
      const occ = clamp((1 - e) * 1.25 + clamp(-q.y) * .45 + clamp(-u.y) * .12 - .1), o = 1 - occ, w = o * o + .05;
      open += o * w; wsum += w;
      // (round 2: leaves of uneven size and heading, not a regular coat: LEAF_SPREAD)
      const L = LEAF_SPREAD, dir = nT.clone().addScaledVector(u, .6).add(V3(0, -.4, 0)).add(V3(r.jit(L.turn), r.jit(L.turn), r.jit(L.turn))).normalize(), s = scale * (L.size[0] + (L.size[1] - L.size[0]) * Math.pow(r(), L.skew));
      T.card(0, CARD_SHAPE.leaf, p, nrm, dir, P.leaf[0] * s, P.leaf[1] * s * r.range(.8, 1.2), { open: o * r.range(.9, 1.05), clump: clamp(clump + r.jit(.08)), facing: r.range(...L.facing), bulge: -r.range(.15, .5) });
    }
    clusters.push({ c: c.clone(), r: cr * 1.05, n: nC.clone().multiplyScalar(.8).addScaledVector(UP, .15).normalize(), open: wsum ? open / wsum : .5, clump, kind: 'leaf' });
  }
  if (P.fruit) for (let i = 0; i < P.fruit; i++) { // persimmons hang below the clusters' rims
    const k = clusters[i % clusters.length], u = randDir(r, -.9, -.1), p = k.c.clone().addScaledVector(u, k.r * .95);
    T.card(0, CARD_SHAPE.fruit, p, u, V3(0, 1, 0), .09, .09, { open: .8, flag: .75 });
    T.card(1, CARD_SHAPE.fruit, p, u, V3(0, 1, 0), .16, .16, { open: .8, flag: .75 });
  }
  if (FILL_CROWNS) crownMass(T, r, clusters, cc, rr, P.far || 7);
  else { midFrom(T, clusters, r, CARD_SHAPE.clump); farFrom(T, clusters, r, P.far || 7, CARD_SHAPE.clump); }
  return { T, H: P.h };
}

// the cedar's core, per tier: [tier, a ring of cards every this many metres up the crown, cards in a ring]
const SUGI_CORE = [[0, .55, 3], [1, .55, 3], [2, 1.3, 2]];
// ---------- 杉: whorls of branches that rise and droop; from each hang sprays of needles, yellow-green at their tips.
// Individuals differ in where the crown starts (windbreak trees are pruned high), width, gaps, a broken top, a thinned side.
function sugi(r, I) {
  const T = new Template(), H = I.h, base = V3(), bark = BARK_CODE.red, lean = V3(I.lean[0], 1, I.lean[1]).normalize();
  const trunk = growLimb(r, base.clone().add(V3(0, -.25, 0)), lean, H, I.girth, .035, 10, { trop: 0, wander: .01 });
  T.tube(trunk.pts, trunk.rad, [[0, 8], [1, 5], [2, 4]], bark, { flare: .95, dark: .3, step: 3 });
  roots(T, r, base, I.girth, 4, bark);
  const h0 = H * I.crown, Rm = H * I.width, clusters = []; let az = r() * 6.28;
  for (let y = h0; y < H - .4;) {
    const t = (y - h0) / (H - h0), gap = t < .3 ? r.range(.62, .9) : r.range(.4, .55), skip = r() < I.missing * (t < .6 ? 1.4 : .6);
    if (!skip) {
      const R = Rm * Math.pow(1 - t, .8) * (t < .08 ? .7 + 3.7 * t : 1) * (1 + I.ragged * r.jit(1)) + .3, nb = t > .85 ? 2 : r() < .5 ? 3 : 4, clump = r();
      for (let b = 0; b < nb; b++) {
        az += 2.39996 + r.jit(.5);
        if (I.side && Math.cos(az - I.side) < -.4 && r() < .7) continue;                         // one side thinned (wind, a neighbour)
        const at = pointAt(trunk, (y + .25) / H), out = V3(Math.cos(az), 0, Math.sin(az)), len = R * r.range(.75, 1.1);
        const L = growLimb(r, at.p, out.clone().add(V3(0, .45 - t * .25, 0)), len, .045 * (1 - t * .7) + .012, .012, 3, { trop: 0, wander: .05, droop: .65 });
        T.tube(L.pts, L.rad, [[0, 3]], bark, { phase: r() * 6 });
        for (let s = .35; s <= 1.0; s += r.range(.28, .38)) {
          const a = pointAt(L, s), c = a.p.clone().add(V3(0, -.06, 0)), m = Math.round((7 + 6 * (1 - t)) * r.range(.8, 1.2));
          const radial = V3(c.x, 0, c.z), rad = radial.length(); radial.normalize();
          const nC = radial.clone().add(V3(0, .55 + .3 * t, 0)).normalize(); let open = 0;
          for (let i = 0; i < m; i++) {
            const side = perp(a.d, r() * 6.283).multiplyScalar(r.range(.08, .22)), p = c.clone().add(side).add(V3(0, r.range(-.05, .1), 0));
            const occ = clamp((1 - rad / (R + .2)) * .8 + (i < m * .3 ? .18 : 0) - .05 + r.jit(.08)), up = r() < .3;
            const dir = up ? a.d.clone().add(V3(0, .15, 0)).add(V3(r.jit(.5), 0, r.jit(.5))).normalize()
              : radial.clone().multiplyScalar(r.range(.25, .6)).add(V3(0, -1, 0)).addScaledVector(a.d, .3).add(V3(r.jit(.3), 0, r.jit(.3))).normalize();
            const nrm = nC.clone().multiplyScalar(.8).addScaledVector(side.normalize(), .25).addScaledVector(UP, .2).normalize(), len = r.range(.6, .9) * (1 - t * .25);
            open += 1 - occ;
            T.card(0, CARD_SHAPE.spray, p.addScaledVector(dir, len * .42), nrm, dir, len, r.range(.34, .44), { open: (1 - occ) * r.range(.8, .95), clump: clamp(clump + r.jit(.1)), facing: r.range(.15, .45), bulge: -.3 });
          }
          clusters.push({ c: c.clone().add(V3(0, -.22, 0)), r: .4 + .12 * (1 - t), n: nC, open: open / m, clump, kind: 'spray' });
        }
      }
    }
    y += gap;
  }
  const top = trunk.pts[trunk.pts.length - 1];
  if (!I.broken) {
    for (let i = 0; i < 12; i++) { const p = top.clone().add(V3(r.jit(.14), -r() * .9, r.jit(.14))), radial = V3(p.x + 1e-3, 0, p.z).normalize();
      T.card(0, CARD_SHAPE.spray, p, radial.add(V3(0, 1, 0)).normalize(), V3(r.jit(.35), 1, r.jit(.35)).normalize(), r.range(.4, .6), .2, { open: .95, clump: .5, facing: .3, bulge: -.3 }); }
    clusters.push({ c: top.clone().add(V3(0, -.35, 0)), r: .35, n: UP.clone(), open: .95, clump: .5, kind: 'spray' });
  }
  if (FILL_CROWNS) {
    // one mass: a cluster card for every cluster of sprays, over a dark core of hanging clusters round the trunk
    midFrom(T, clusters.map(k => ({ ...k, r: k.r * 1.2 })), r, CARD_SHAPE.sprayClump);
    for (const [tier, step, each] of SUGI_CORE) for (let y = h0 + .3; y < H - .5; y += step) for (let i = 0; i < each; i++) {
      const t = (y - h0) / (H - h0), R = Rm * Math.pow(1 - t, .8) * (t < .08 ? .7 + 3.7 * t : 1) + .3, a = r() * 6.283, out = V3(Math.cos(a), 0, Math.sin(a));
      const at = pointAt(trunk, (y + r.jit(step * .4)) / H), p = at.p.clone().addScaledVector(out, R * r.range(.2, .5)), w = Math.max(.7, R * 1.1) * (tier === 2 ? 1.5 : 1);
      T.card(tier, CARD_SHAPE.sprayClump, p, out.clone().add(V3(0, .5, 0)).normalize(), V3(0, -1, 0).addScaledVector(out, .3).normalize(), w * 1.15, w, { open: .16 + .22 * t, clump: r(), facing: .15, bulge: .4 });
    }
  } else midFrom(T, clusters.filter((k, i) => i % 2 === 0 || i === clusters.length - 1).map(k => ({ ...k, r: k.r * 1.3 })), r, CARD_SHAPE.sprayClump);
  farFrom(T, clusters, r, Math.max(4, Math.round((H - h0) / (FILL_CROWNS ? .9 : 1.6))), CARD_SHAPE.sprayClump);
  return { T, H };
}

// the pine's pads, per tier: [tier, needle-cluster cards to a pad]
// (round 2: the near tier too, so a close pine is as full as the others; before it had its tufts only)
const PINE_PAD = [[0, 12], [1, 9], [2, 3]];
// ---------- 松: a leaning, kinked trunk; near-level branches, each ending in a flat cloud pad of needle tufts ----------
function pine(r, P) {
  const T = new Template(), H = P.h, base = V3(), bark = BARK_CODE.red, lean = V3(Math.cos(P.turn), 0, Math.sin(P.turn)).multiplyScalar(P.lean);
  const pts = [], rad = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8, s = Math.sin(t * Math.PI * 1.15) * .55 + t * .9;
    pts.push(base.clone().add(V3(0, -.2 + t * H * .9, 0)).addScaledVector(lean, s * P.bend).add(V3(Math.sin(t * 7.1) * .08, 0, Math.cos(t * 5.3) * .08))); rad.push(P.r0 * 1.25 * (1 - t * .72)); }
  const trunk = { pts, rad };
  T.tube(pts, rad, [[0, 8], [1, 5], [2, 4]], bark, { flare: .8, dark: .2, step: 2 });
  roots(T, r, base, P.r0 * 1.25, 3, bark);
  const clusters = [];
  const pad = (c, rx, ry, rz, yaw) => {
    const cnt = Math.round(P.dens * rx * rz * 3.2), q = new THREE.Quaternion().setFromAxisAngle(UP, yaw), qi = q.clone().invert(), clump = r(); let open = 0;
    for (let i = 0; i < cnt; i++) {
      const u = randDir(r, -.45, 1), l = V3(u.x * rx, u.y * ry, u.z * rz).multiplyScalar(.55 + .45 * Math.sqrt(r())).applyQuaternion(q), p = c.clone().add(l);
      const loc = l.clone().applyQuaternion(qi), nT = V3(loc.x / (rx * rx), loc.y / (ry * ry), loc.z / (rz * rz)).applyQuaternion(q).normalize(), nrm = nT.addScaledVector(UP, .35).normalize();
      const occ = clamp(clamp(-u.y) * .85 + (1 - l.length() / Math.max(rx, rz)) * .25); open += 1 - occ;
      T.card(0, CARD_SHAPE.tuft, p, nrm, UP.clone().multiplyScalar(.8).addScaledVector(nrm, .6).add(V3(r.jit(.4), 0, r.jit(.4))).normalize(), r.range(.3, .4) * P.tuft, r.range(.34, .44) * P.tuft, { open: 1 - occ, clump, facing: .2 });
    }
    clusters.push({ c: c.clone().add(V3(0, ry * .2, 0)), r: Math.max(rx, rz), ry, n: UP.clone().multiplyScalar(.9).addScaledVector(c.clone().setY(0).normalize(), .3).normalize(), open: open / Math.max(1, cnt) * .9, clump, kind: 'pad' });
  };
  for (const b of P.branches) { // [height share up the trunk, azimuth, length, rise, pad size]
    const at = pointAt(trunk, b[0]), out = V3(Math.cos(b[1]), 0, Math.sin(b[1]));
    const L = growLimb(r, at.p, out.clone().add(V3(0, -.15, 0)), b[2], at.r * .55, .04, 4, { trop: b[3], wander: .18 });
    T.tube(L.pts, L.rad, [[0, 5], [1, 3], [2, 3]], bark, { phase: r() * 6, step: 2 });
    const e = L.pts[L.pts.length - 1];
    pad(e.clone().add(V3(0, .2, 0)), b[4] * r.range(.9, 1.1), .3 * b[4] + .1, b[4] * r.range(.7, .9), b[1] + r.jit(.4));
  }
  const top = pts[pts.length - 1];
  pad(top.clone().add(V3(0, .2, 0)), P.top, P.top * .5, P.top * .85, r() * 6);
  if (FILL_CROWNS) {
    // every cloud pad one mass: needle clusters laid over the pad's own flat dome (PINE_PAD per tier), over the one
    // wide card the far tier always had
    for (const k of clusters) for (const [tier, n] of PINE_PAD) for (let i = 0; i < n; i++) {
      const u = randDir(r, -.25, 1), p = k.c.clone().add(V3(u.x * k.r * .7, u.y * k.ry * .8, u.z * k.r * .7)), w = k.r * (tier === 2 ? 1.25 : .95) * r.range(.85, 1.15);
      T.card(tier, CARD_SHAPE.tuftClump, p, u.clone().addScaledVector(UP, .6).normalize(), UP.clone().addScaledVector(u, .5).normalize(), w, w, { open: clamp(.45 + .5 * u.y) * k.open / .9, clump: k.clump, facing: .1, bulge: .4 });
    }
  } else midFrom(T, clusters, r, CARD_SHAPE.tuftClump);
  for (const k of clusters) T.card(2, CARD_SHAPE.tuftClump, k.c.clone().add(V3(0, k.ry * .3, 0)), k.n, UP, k.ry * 2.8 + .25, k.r * 2.1, { open: k.open, clump: k.clump, bulge: .5 });
  return { T, H: H + P.top * .5 };
}

// ---------- the dwarf-pine scrub: a low mound of needle tufts, one wide, about a third as tall ----------
function scrub(r) {
  const T = new Template(), W = 3, clusters = [];
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * 6.283 + r.jit(.4), d = k ? r.range(.6, 1.0) : 0, c = V3(Math.cos(a) * d, .35 + r() * .25, Math.sin(a) * d * .9), R = r.range(.45, .65), clump = r(); let open = 0, n = 0;
    for (let i = 0; i < 70; i++) {
      const u = randDir(r, -.3, 1), p = c.clone().add(V3(u.x * R, u.y * R * .55, u.z * R)), nrm = u.clone().addScaledVector(UP, .4).normalize(), occ = clamp(clamp(-u.y) * .8 + .1);
      open += 1 - occ; n++;
      T.card(0, CARD_SHAPE.tuft, p, nrm, UP.clone().addScaledVector(nrm, .5).normalize(), .26, .3, { open: 1 - occ, clump, facing: .2 });
    }
    clusters.push({ c, r: R, ry: R * .55, n: c.clone().setY(.6).normalize(), open: open / n, clump, kind: 'pad' });
  }
  midFrom(T, clusters, r, CARD_SHAPE.tuftClump);
  for (const k of clusters) T.card(2, CARD_SHAPE.tuftClump, k.c, k.n, UP, k.r * 1.6, k.r * 2.2, { open: k.open, clump: k.clump, bulge: .5 });
  return { T, H: 1, wide: 1 / W, scrub: true };
}

// ---------- species ----------
const BROAD = {
  // 欅 zelkova: a short trunk that forks into a fan, widest near its top
  keyaki: r => ({ h: 9.5, trunk: 2.1 + r.jit(.3), r0: .3, flare: .9, lean: [r.jit(.04), r.jit(.04)], bark: 'grey', kids: [5, 3, 3], from: [0, .35, .3], spread: [.55, .6, .7], len: [4.2, 2.2, 1.3], trop: [.06, .04, .03], droop: [0, .1, .2], wander: .12, cr: 1.2, dens: 70, leaf: [.46, .27], far: 8 }),
  // 山桜 cherry: wide and low on a dark trunk that forks early
  cherry: r => ({ h: 6.5, trunk: 1.5 + r.jit(.2), r0: .25, flare: .6, lean: [.08 + r.jit(.05), -.05 + r.jit(.05)], bark: 'dark', kids: [4, 3, 3], from: [0, .35, .3], spread: [1.05, .6, .7], len: [3.8, 2.0, 1.1], trop: [0, 0, .02], droop: [.25, .3, .3], wander: .14, cr: 1.05, dens: 105, leaf: [.4, .24], far: 7 }),
  // 柿 persimmon: small, crooked, its fruit hanging on into the snow
  kaki: r => ({ h: 5.4, trunk: 1.0 + r.jit(.2), r0: .2, flare: .5, lean: [-.1 + r.jit(.06), .06 + r.jit(.06)], bark: 'dark', kids: [3, 3, 2], from: [0, .3, .35], spread: [.75, .75, .7], len: [2.4, 1.6, 1.0], trop: [.05, .02, 0], droop: [.1, .25, .3], wander: .24, cr: 1.0, dens: 110, leaf: [.48, .3], far: 6, fruit: 26 }),
  // 橅 beech: a stout pale trunk, a tall dome
  beech: r => ({ h: 11, trunk: 3.2 + r.jit(.4), r0: .34, flare: .7, lean: [r.jit(.03), r.jit(.03)], bark: 'grey', kids: [4, 3, 3], from: [0, .3, .3], spread: [.42, .55, .7], len: [4.0, 2.4, 1.3], trop: [.1, .06, .03], droop: [0, .08, .15], wander: .1, cr: 1.25, dens: 72, leaf: [.44, .26], far: 8 }),
  // 紅葉 maple: flat layers, one over the other
  maple: r => ({ h: 6.5, trunk: 1.4 + r.jit(.2), r0: .2, flare: .5, lean: [r.jit(.08), r.jit(.08)], bark: 'dark', kids: [4, 4, 2], from: [0, .25, .3], spread: [.95, .85, .9], len: [2.8, 1.8, 1.0], trop: [.02, -.02, 0], droop: [.15, .2, .25], wander: .16, cr: .95, dens: 110, leaf: [.34, .24], far: 7, flat: .62 }),
  // 榛の木 alder: tall and slim, the tree of the paddy's edge
  alder: r => ({ h: 11, trunk: 3.6 + r.jit(.4), r0: .22, flare: .4, lean: [r.jit(.04), r.jit(.04)], bark: 'grey', kids: [5, 2, 2], from: [0, .2, .3], spread: [.32, .5, .6], len: [5.0, 1.6, 1.0], trop: [.14, .05, .02], droop: [0, .1, .2], wander: .1, cr: 1.0, dens: 100, leaf: [.36, .21], far: 7 }),
};
const SUGI_KINDS = [
  { crown: .3, width: .16, missing: .06, ragged: .12 },    // full, older
  { crown: .36, width: .15, missing: .1, ragged: .2, side: true },     // middling, one side thinned
  { crown: .5, width: .12, missing: .2, ragged: .25, broken: .6 },     // thin, gappy, wind-worn
  { crown: .44, width: .13, missing: .12, ragged: .18 },   // windbreak: pruned high, narrow
];
function sugiIndividual(r, k) {
  const K = SUGI_KINDS[k], h = r.range(12, 15);
  return { h, girth: .27 * h / 13 * r.range(.9, 1.1), crown: K.crown * r.range(.92, 1.08), width: K.width * r.range(.92, 1.08), lean: [r.jit(.04) + (k === 2 ? .04 : 0), r.jit(.04)],
    missing: K.missing, ragged: K.ragged, broken: K.broken ? r() < K.broken : false, side: K.side ? r() * 6.283 : 0 };
}
const PINE = r => ({ h: 7, r0: .2, lean: r.range(.5, .9), turn: r() * 6.283, bend: r.range(1.0, 1.6), dens: 70, top: .95, tuft: 1.3,
  branches: Array.from({ length: 6 }, (_, i) => [.38 + i * .1 + r.jit(.03), i * 2.4 + r.jit(.5), (2.2 - i * .22) * r.range(.85, 1.1), .1 + r.jit(.05), (1.1 - i * .08) * r.range(.85, 1.1)]) });

// NATURE file → the species that stands in its place, and its variants (variant seeds; for sugi, the individual builds)
export const CARD_SPECIES = {
  tree_pineRoundA: { name: '杉', build: v => sugi(rng(101 + v * 17), sugiIndividual(rng(201 + v * 31), [0, 1, 2][v])) },
  tree_pineTallA_detailed: { name: '杉 (屋敷林, 枝打ち)', build: v => sugi(rng(301 + v * 17), sugiIndividual(rng(401 + v * 31), [3, 3, 2][v])) },
  tree_pineRoundD: { name: '松', build: v => pine(rng(501 + v * 13), PINE(rng(601 + v * 7))) },
  tree_default: { name: '桜', build: v => broadleaf(rng(701 + v * 13), BROAD.cherry(rng(801 + v))) },
  tree_detailed: { name: '欅', build: v => broadleaf(rng(901 + v * 13), BROAD.keyaki(rng(1001 + v))) },
  tree_oak: { name: '橅', build: v => broadleaf(rng(1101 + v * 13), BROAD.beech(rng(1201 + v))) },
  tree_small: { name: '柿', build: v => broadleaf(rng(1301 + v * 13), BROAD.kaki(rng(1401 + v))) },
  tree_plateau: { name: '紅葉', build: v => broadleaf(rng(1501 + v * 13), BROAD.maple(rng(1601 + v))) },
  tree_thin: { name: '榛の木', build: v => broadleaf(rng(1701 + v * 13), BROAD.alder(rng(1801 + v))) },
  tree_pineSmallA: { name: '這松', build: v => scrub(rng(1901 + v * 13)) },
};
export const CARD_VARIANTS = 3;
// a tree's variant, from the number it already carries (aInfo.z), the same on the CPU and in any shader
export const cardVariant = tone => Math.floor(((tone * 23.17) % 1 + 1) % 1 * CARD_VARIANTS);

const built = new Map();
// [tier] → BufferGeometry for one species and variant (one unit tall)
export function cardTemplate(file, variant) {
  const key = file + ':' + variant; if (built.has(key)) return built.get(key);
  const s = CARD_SPECIES[file]; if (!s) return null;
  const { T, H, wide = 1 } = s.build(variant), out = [0, 1, 2].map(t => T.geometry(t, H, wide));
  built.set(key, out); return out;
}
// The model's two farthest forms (round 2): the low-poly tree and the picture baked from it (mountain.js atlas) are made
// from the far tier of the same card tree, so a tree keeps one outline from the nearest view to the farthest. Every
// clump card of the far tier becomes a rounded lump of the card's own size (an icosahedron, its normal mostly the
// crown's rounded normal the card is lit by, so the lumps light as the cards do); the far tier's trunk and limbs are
// kept as they are. Per vertex, as the downloaded models carried it: position, normal, color = (how open to the sky,
// which clump, 1 leaf · 0 wood). One unit tall, root at the origin (the scrub one wide).
const lump = geometry => {
  const p=geometry.attributes.position, points=Array.from({length:p.count},(_,i)=>V3(p.getX(i),p.getY(i),p.getZ(i)));
  geometry.dispose();return points;
};
const LUMPS = {20:lump(new THREE.IcosahedronGeometry(1,0)),8:lump(new THREE.OctahedronGeometry(1,0))};
export const LOW_POLY = Object.freeze({ lump: 1, round: .6, under: .6 });
const lows = new Map();
export function cardLowPoly(file, faces=20) {
  const key=`${file}:${faces}`, shell=LUMPS[faces]??LUMPS[20];
  if (lows.has(key)) return lows.get(key);
  const tiers = cardTemplate(file, 0); if (!tiers) return null;
  const g = tiers[2], P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, A = g.attributes.aCard, S = g.attributes.aSize, I = g.index.array;
  const pos = [], nor = [], col = [], mid = [], r = rng(file.length * 131 + 7);
  const v = V3(), n = V3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let t = 0; t < I.length; t += 3) { // the wood, as it is
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]]; if (A.getZ(a) > .5) continue;
    for (const i of [a, b, c]) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); col.push(C.getX(i), C.getY(i), 0); mid.push(P.getX(i), P.getY(i), P.getZ(i)); }
  }
  for (let i = 0; i < P.count; i++) { // a lump for every clump card (its centre vertex)
    const shape = A.getZ(i); if (!(shape > 3.5 && shape !== CARD_SHAPE.fruit) || A.getX(i) !== 0 || A.getY(i) !== 0) continue;
    const c = V3(P.getX(i), P.getY(i), P.getZ(i)), crown = V3(N.getX(i), N.getY(i), N.getZ(i)).normalize(), rx = S.getY(i) * .5 * LOW_POLY.lump, ry = S.getX(i) * .5 * LOW_POLY.lump;
    const open = C.getX(i), clump = C.getY(i); q.setFromEuler(e.set(r() * 6.3, r() * 6.3, r() * 6.3));
    for (let k = 0; k < shell.length; k++) {
      const u = shell[k].clone().applyQuaternion(q); v.set(c.x + u.x * rx, c.y + u.y * ry, c.z + u.z * rx);
      n.copy(crown).multiplyScalar(1 - LOW_POLY.round).addScaledVector(u, LOW_POLY.round).normalize();
      pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(clamp(open * (u.y < 0 ? 1 + (1 - LOW_POLY.under) * u.y : 1), .1, 1), clump, 1); mid.push(c.x, c.y, c.z);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('aLump', new THREE.Float32BufferAttribute(mid, 3)); // each lump's middle, the wood its own place (snow-cover.js bareSpindle)
  out.computeBoundingBox(); out.computeBoundingSphere(); out.userData.lowPoly = file;
  lows.set(key, out); return out;
}
export const cardTemplateStats = () => Object.fromEntries(Object.keys(CARD_SPECIES).map(file => [file, cardTemplate(file, 0).map(g => ({ cards: g.userData.cards, triangles: g.userData.triangles }))]));
