// Trees drawn for the close view, of the Echigo plain's own kinds. Geometry only, no scene or placement state.
//   · hasa-gi (はさ木): the row of lopped ash on a paddy's edge that rice is hung from, a little taller than a house's
//     eave: a knobbly stem, a knuckle where it is lopped every year, a tight broom of sprays above it, bamboo poles and
//     sheaves of rice in autumn only. Replaces codekit.js's pole-and-ball row under the same name (kit.js).
//   · willow (ヤナギ): the tree of Niigata's river banks. A short leaning trunk that forks low, domes of leaves and
//     curtains of twigs hanging from them toward the water (near-water.js stands them on the banks).
// Crowns are soft: many small lumps, shaded light above and dark inside, and lit as one round body (their normals lean
// toward the crown's own outward direction), so a tree reads as a few soft masses, not as facets.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const Y = V(0, 1, 0), _q = new THREE.Quaternion();

// every piece ends as position + normal + colour + uv (uv.y: how freely it moves in the wind, 0 fixed)
function finish(g, colour, sway) {
  if (g.index) { const old = g; g = g.toNonIndexed(); old.dispose(); }
  const p = g.attributes.position, n = p.count, c = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const k = colour(p.getX(i), p.getY(i), p.getZ(i), i); c[i * 3] = k[0]; c[i * 3 + 1] = k[1]; c[i * 3 + 2] = k[2]; uv[i * 2 + 1] = sway ? sway(p.getX(i), p.getY(i), p.getZ(i)) : 0; }
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
// a tapering limb from p to q
function limb(p, q, r0, r1, sides = 6) {
  const d = q.clone().sub(p), L = d.length(), g = new THREE.CylinderGeometry(r1, r0, L, sides, 1, false);
  g.applyQuaternion(_q.setFromUnitVectors(Y, d.normalize())); const m = p.clone().add(q).multiplyScalar(.5); g.translate(m.x, m.y, m.z); return g;
}
// a round lump with an uneven surface, smooth all over
function lump(r, detail, seed, amp = .2, sx = 1, sy = 1, sz = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, s = seed * 12.9898;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + amp * (Math.sin(x / r * 2.3 + s) * Math.cos(z / r * 2.9 + s * 1.7) + .5 * Math.sin(y / r * 4.1 + s * .6));
    p.setXYZ(i, x * k * sx, y * k * sy, z * k * sz); g.attributes.normal.setXYZ(i, x / r, y / r, z / r); }
  return g;
}
// light the lumps of one crown as one body: normals lean toward the direction out of the crown's middle
function rounded(g, centre, share = .6) {
  const p = g.attributes.position, n = g.attributes.normal, o = V(0, 0, 0), v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) { o.set(p.getX(i), p.getY(i), p.getZ(i)).sub(centre).normalize(); v.set(n.getX(i), n.getY(i), n.getZ(i)).lerp(o, share).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
const grey = v => [v, v, v];
const merged = list => { const g = mergeGeometries(list); list.forEach(x => x.dispose()); return g; };

// ---------- hasa-gi: in metres, a row along x (codekit.js's size: 32 long, 2 deep) ----------
// Lopped ash / alder (トネリコ, ハンノキ), as on the Echigo plain: a knobbly stem a little taller than a house's eave, the
// knuckle where it is cut back every year, a small tight broom of leafy sprays on top and a few sprigs low on the stem.
// Bamboo poles are lashed between the stems only for the harvest, hung with sheaves of rice (the part 'rice', drawn in
// autumn only, kit.js). Leaf colours are grey shading: kit.js's soft leaf material takes the season's colour.
function hasaRow(fine) {
  const r = rng(4107), wood = [], leaf = [], rice = [], N = 7, bark = [.22, .17, .12], pale = [.62, .56, .36], straw = [.9, .74, .4];
  const stems = [];
  for (let i = 0; i < N; i++) {
    const x = -15 + i * 5 + (r() - .5) * .8, z = (r() - .5) * .25, H = 3.0 + r() * .5, lean = [(r() - .5) * .25, (r() - .5) * .2];
    const at = t => V(x + lean[0] * t + .06 * Math.sin(t * 6 + i), H * t, z + lean[1] * t), tone = .85 + .3 * r(), col = () => bark.map(v => v * tone * (.9 + .2 * r()));
    stems.push(at(1));
    // the stem: short lengths, each a little out of line, a swelling at every old cut (knobbly, not a pole)
    const cuts = fine ? [0, .1, .28, .45, .62, .8, 1] : [0, .35, .7, 1];
    for (let k = 1; k < cuts.length; k++) wood.push(finish(limb(at(cuts[k - 1]).add(V(0, k === 1 ? -.15 : 0, 0)), at(cuts[k]), (k === 1 ? .24 : .17) - .04 * cuts[k - 1], .17 - .04 * cuts[k], fine ? 6 : 5), col));
    if (fine) for (const t of [.3, .55, .8]) { const p = at(t); wood.push(finish(lump(.13 + .05 * r(), 0, i * 3 + t, .3).translate(p.x + (r() - .5) * .08, p.y, p.z + (r() - .5) * .08), col)); }
    const top = at(1); wood.push(finish(lump(.24, fine ? 1 : 0, i + 1, .3, 1, .8, 1).translate(top.x, top.y + .05, top.z), col)); // the knuckle
    // the broom: sprays from the knuckle, upright and outward, held in a small tight crown
    const crown = V(top.x, top.y + .5, top.z), n = fine ? 60 : 24, base = .36 * (.94 + .12 * r());
    // the broom's body: a soft lump the sprays stand out of, so it reads as a crown, not a fan
    leaf.push(finish(rounded(lump(.42, fine ? 1 : 0, i * 7 + 2, .25, 1, 1.25, 1).translate(crown.x, crown.y, crown.z), V(crown.x, crown.y - .3, crown.z), .6),
      (px, py) => grey(base * .9 * (.6 + .5 * THREE.MathUtils.smoothstep(py, top.y, top.y + 1.1)))));
    for (let k = 0; k < n; k++) {
      const a = r() * 6.283, up = .6 + .4 * r(), out = Math.sqrt(1 - up * up) * (.85 + .3 * r());
      const d = V(Math.cos(a) * out, up, Math.sin(a) * out).normalize(), at0 = V(crown.x, crown.y - .2, crown.z).add(V(Math.cos(a) * .3, r() * .5, Math.sin(a) * .3));
      const L = (fine ? .3 : .42) * (.8 + .4 * r()), w = (fine ? .11 : .18) * (.8 + .4 * r()), side = V(-d.z, 0, d.x).normalize().multiplyScalar(w / 2), tip = at0.clone().addScaledVector(d, L);
      const g = new THREE.BufferGeometry(), P = [at0.clone().sub(side), at0.clone().add(side), tip.clone().add(side.clone().multiplyScalar(.4)), tip.clone().sub(side.clone().multiplyScalar(.4))];
      g.setAttribute('position', new THREE.Float32BufferAttribute([...P[0].toArray(), ...P[1].toArray(), ...P[2].toArray(), ...P[0].toArray(), ...P[2].toArray(), ...P[3].toArray()], 3));
      const nrm = at0.clone().add(tip).multiplyScalar(.5).sub(V(crown.x, crown.y - .25, crown.z)).normalize(); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(6).fill(nrm.toArray()).flat(), 3));
      const own = .85 + .3 * r();
      leaf.push(finish(g, (px, py) => grey(base * own * (.62 + .5 * THREE.MathUtils.smoothstep(py, top.y, top.y + 1.1))), () => .6));
    }
    if (fine) for (let k = 0; k < 3; k++) if (r() < .7) { const t = .35 + .4 * r(), sp = at(t), a = r() * 6.28; // sprigs low on the stem
      leaf.push(finish(rounded(lump(.16 + .06 * r(), 0, r() * 9, .3, 1, .8, 1).translate(sp.x + Math.cos(a) * .2, sp.y, sp.z + Math.sin(a) * .2), sp, .5), () => grey(base * .8))); }
  }
  // the poles, lashed to the stems for the harvest, and the sheaves hung over them (autumn only)
  const rails = fine ? [.95, 1.45, 1.95, 2.45] : [1.2, 2.2], x0 = stems[0].x - .3, x1 = stems[N - 1].x + .3;
  for (const y of rails) {
    const tone = .88 + .2 * r(), a = V(x0, y + (r() - .5) * .08, .18), b = V(x1, y + (r() - .5) * .08, .18);
    rice.push(finish(limb(a, b, .045, .04, 5), () => pale.map(v => v * tone)));
    if (y > 2.3) continue;
    const step = fine ? .4 : 2.4;
    for (let x = x0 + .2; x < x1 - .2; x += step) {
      if (fine && r() < .22) continue; // (not every bay is full)
      const h = (fine ? .5 : .55) + .15 * r(), w = fine ? .24 : step * .9, yy = a.y + (b.y - a.y) * (x - x0) / (x1 - x0), t = .85 + .3 * r();
      // a sheaf: a card hung over the pole, splayed at its foot (both sides drawn: the kit's materials are double-sided)
      const g = new THREE.BufferGeometry(), x2 = x + w, top = yy + .04, foot = yy - h + .04, lean = (r() - .5) * .06;
      g.setAttribute('position', new THREE.Float32BufferAttribute([x, top, .18, x2, top, .18, x2 + .04 + lean, foot, .24, x, top, .18, x2 + .04 + lean, foot, .24, x - .04 + lean, foot, .24], 3)); g.computeVertexNormals();
      rice.push(finish(g, (px, py) => straw.map(v => v * t * (.7 + .35 * (py - foot) / h))));
    }
  }
  const bare = g => { g.deleteAttribute('uv'); return g; }; // (the kit's pieces carry no uv)
  return [{ name: 'wood', geo: bare(merged(wood)) }, { name: 'leaf', geo: bare(merged(leaf)), soft: true }, { name: 'wood', geo: bare(merged(rice)), autumn: true }];
}
export const hasaScene = () => ({ lod0: hasaRow(true), lod1: hasaRow(false), size: [32, 4.6, 2] });

// ---------- bamboo (竹藪) by a farmyard: in metres, about a house's height ----------
// A clump of slender culms leaning a little outward, nodes darker, and at their tops sprays of narrow leaves that hang;
// evergreen (kit.js's leaf material, the yard's colour). Replaces the kit's bamboo under the same names (kit.js).
function bamboo(seed, fine) {
  const r = rng(seed), wood = [], leaf = [], n = fine ? 13 : 8, H = 3.1;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, d = .15 + .55 * Math.sqrt(r()), h = H * (.7 + .35 * r()), lean = .12 + .25 * d;
    const base = V(Math.cos(a) * d, -.1, Math.sin(a) * d), top = V(Math.cos(a) * (d + lean * h * .35), h, Math.sin(a) * (d + lean * h * .35)), tone = .9 + .2 * r();
    const segs = fine ? 4 : 2;
    for (let k = 0; k < segs; k++) { const p = base.clone().lerp(top, k / segs), q = base.clone().lerp(top, (k + 1) / segs);
      const culm = limb(p, q, .045, .038, fine ? 5 : 4);
      // A joint has two caps in the same plane. The next segment's wider
      // base covers this one completely. Leave the tip and butt closed.
      if (k + 1 < segs) {
        const top = culm.groups.find(g => g.materialIndex === 1), indices = Array.from(culm.index.array);
        indices.splice(top.start, top.count);
        culm.clearGroups(); culm.setIndex(indices);
      }
      wood.push(finish(culm, (x, y) => { const node = Math.abs(((y / .45) % 1) - .5) > .46 ? .7 : 1; return [.42 * tone * node, .47 * tone * node, .26 * tone * node]; })); }
    // the leaf sprays: narrow leaves hanging from the top third, the culm's tip bowed over
    const sprays = fine ? 10 : 4;
    for (let k = 0; k < sprays; k++) {
      const t = .6 + .4 * r(), at = base.clone().lerp(top, t), b = r() * 6.283, out = V(Math.cos(b), -.35 - .4 * r(), Math.sin(b)).normalize(), L = fine ? .55 : .9, w = fine ? .07 : .2;
      const side = V(-out.z, 0, out.x).normalize().multiplyScalar(w), tip = at.clone().addScaledVector(out, L), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...at.toArray(), ...at.clone().add(side).toArray(), ...tip.toArray(), ...at.toArray(), ...tip.toArray(), ...at.clone().sub(side).toArray()], 3));
      const nrm = at.clone().sub(V(0, H * .7, 0)).normalize(); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(6).fill(nrm.toArray()).flat(), 3));
      const own = .3 + .1 * r(); leaf.push(finish(g, (x, y) => grey(own * (.7 + .4 * y / H))));
    }
  }
  const bare = g => { g.deleteAttribute('uv'); return g; };
  return [{ name: 'wood', geo: bare(merged(wood)) }, { name: 'leaf', geo: bare(merged(leaf)) }];
}
export const bambooScene = seed => ({ lod0: bamboo(seed, true), lod1: bamboo(seed, false), size: [2.6, 3.3, 2.6] });

// ---------- willow: in u (1 u = .01 map units), leaning toward +x; scaled to map units here ----------
export const FLORA_U = .01;
function willow(seed) {
  const r = rng(seed), bark = [], leaf = [], T = 6.2 + 2.2 * r(), tone = .8 + .25 * r(), wood = () => [.36 * tone, .31 * tone, .25 * tone];
  const fork = V(.5 + .5 * r(), T * (.3 + .08 * r()), (r() - .5) * .5), crown = V(fork.x + .5, T * .68, fork.z);
  bark.push(finish(limb(V(0, -.15, 0), V(fork.x * .2, .55, fork.z * .2), .62, .36, 7), wood), finish(limb(V(fork.x * .2, .55, fork.z * .2), fork, .36, .27, 7), wood));
  const n = 3 + (r() * 2 | 0), spin = r() * 6.28;
  for (let i = 0; i < n; i++) {
    const a = spin + i * 6.28 / n + (r() - .5) * .6, reach = 1.2 + 1.1 * r(), end = V(fork.x + Math.cos(a) * reach + .5, T * (.74 + .2 * r()), fork.z + Math.sin(a) * reach);
    const mid = fork.clone().lerp(end, .55).add(V(0, .45, 0));
    bark.push(finish(limb(fork, mid, .22, .14, 5), wood), finish(limb(mid, end, .14, .06, 5), wood));
    // a dome of leaves over the limb's end
    const R = 1.25 + .5 * r(), light = .9 + .2 * r();
    leaf.push(finish(rounded(lump(R, 2, r() * 9, .16, 1, .62, 1).translate(end.x, end.y, end.z), crown),
      (x, y) => grey(light * (.8 + .3 * THREE.MathUtils.smoothstep(y, end.y - R * .5, end.y + R * .5))), (x, y) => .12 * THREE.MathUtils.smoothstep(end.y, end.y - R, y)));
    // curtains of twigs hanging from the dome's rim: long drops, thin at the tip, reaching lower on the water's side
    const drops = 5 + (r() * 3 | 0);
    for (let k = 0; k < drops; k++) {
      const b = r() * 6.28, out = R * (.55 + .4 * r()), x = end.x + Math.cos(b) * out, z = end.z + Math.sin(b) * out, top = end.y - .1, long = (T * .42 + 1.2 * r()) * (.8 + .25 * Math.max(0, Math.cos(b))), w = .36 + .22 * r();
      const g = lump(1, 1, r() * 9, .14), p = g.attributes.position;
      for (let v = 0; v < p.count; v++) { const t = (1 - p.getY(v)) / 2, thin = w * (1 - .55 * t * t); p.setXYZ(v, x + p.getX(v) * thin + (x - crown.x) * .1 * t, top - t * long, z + p.getZ(v) * thin + (z - crown.z) * .1 * t); }
      const shade = light * (.86 + .2 * r());
      leaf.push(finish(rounded(g, V(crown.x, top - long * .4, crown.z), .45), (px, py) => grey(shade * (.62 + .4 * THREE.MathUtils.smoothstep(py, top - long, top))), (px, py) => Math.pow((top - py) / long, 1.5)));
    }
  }
  const s = FLORA_U; return { bark: merged(bark).scale(s, s, s), leaf: merged(leaf).scale(s, s, s), height: T * s };
}
let willows; export const willowForms = () => willows ||= [11, 23, 37].map(willow);
