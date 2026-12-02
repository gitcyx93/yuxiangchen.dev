// Part: soft shapes for living things, gathered into one mesh with smooth normals. Where parts/pieces.js lays boxes
// (boards, tiles, stones), this lays what grows: rounded bodies, tapering necks and stems, blades and leaves.
// What makes a plant read as one soft mass and not as a pile of flat chips (docs/art-baseline, "草地"): a blade or a
// leaf is lit mostly by the normal of the mass it belongs to (the ground under a tuft, the dome of a bush), only a
// little by its own face; and it is dark at the root and light at the tip. `sway` is each corner's height above the
// plant's root, for the wind (core/look.js assetMaterial). Not an asset: no params, no budget.
import * as THREE from 'three';

const BALL = new THREE.IcosahedronGeometry(1, 1).attributes.position.array; // (80 faces; a corner's place is its normal)
const UP = new THREE.Vector3(0, 1, 0);
export class Soft {
  constructor({ indexed = false } = {}) { this.index = indexed ? [] : null; this.pos = []; this.nor = []; this.col = []; this.sway = []; this.root = 0; this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.c = new THREE.Vector3(); }
  put(p, n, c) { if (this.index) this.index.push(this.pos.length / 3); this.vertex(p, n, c); }
  vertex(p, n, c) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(c[0], c[1], c[2]); this.sway.push(Math.max(0, p.y - this.root)); }
  // a rounded body: a ball stretched to radii (rx, ry, rz) and turned by M (a Matrix4 placing its centre). shade(n) → a tone for a corner by its direction
  // mass: { centre (Vector3), own }: a ball that is one dab of a larger mass (a tree's crown) is lit by the direction from
  // the mass's centre, only `own` of it by its own roundness, so hundreds of dabs light as one soft ball
  ball(M, rx, ry, rz, c, shade = null, mass = null) {
    const nm = new THREE.Matrix3().getNormalMatrix(M), p = this.a, n = this.b, out = this.c;
    for (let i = 0; i < BALL.length; i += 3) { const x = BALL[i], y = BALL[i + 1], z = BALL[i + 2], k = shade ? shade(x, y, z) : 1;
      p.set(x * rx, y * ry, z * rz).applyMatrix4(M); n.set(x / rx, y / ry, z / rz).applyMatrix3(nm).normalize(); if (mass) n.multiplyScalar(mass.own).addScaledVector(out.subVectors(p, mass.centre).normalize(), 1 - mass.own).normalize(); this.put(p, n, [c[0] * k, c[1] * k, c[2] * k]); }
  }
  // a tapering tube through points (THREE.Vector3) with a radius at each; col(t) → colour along it, t 0 … 1
  tube(pts, rad, col, sides = 6) {
    const rings = [], t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < pts.length; i++) { t.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize(); u.crossVectors(t, Math.abs(t.y) > .95 ? new THREE.Vector3(1, 0, 0) : UP).normalize(); v.crossVectors(t, u);
      rings.push(Array.from({ length: sides }, (_, k) => { const a = k / sides * 6.2832, n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)); return { n, p: pts[i].clone().addScaledVector(n, rad[i]) }; })); }
    for (let i = 0; i + 1 < rings.length; i++) { const c0 = col(i / (rings.length - 1)), c1 = col((i + 1) / (rings.length - 1));
      for (let k = 0; k < sides; k++) { const a = rings[i][k], b = rings[i][(k + 1) % sides], c = rings[i + 1][k], d = rings[i + 1][(k + 1) % sides];
        this.put(a.p, a.n, c0); this.put(b.p, b.n, c0); this.put(c.p, c.n, c1); this.put(b.p, b.n, c0); this.put(d.p, d.n, c1); this.put(c.p, c.n, c1); } }
  }
  // a blade: a ribbon rising from `foot`, leaning out toward azimuth `turn` and arching over. `mass`: the normal of what
  // it belongs to (up, for grass); own: how much of its own face shows in the light (0 … 1)
  blade(foot, turn, len, wid, { lean = .3, arch = .8, segs = 4, root, tip, mass = UP, own = .25, taper = 1.4 } = {}) {
    const dx = Math.cos(turn), dz = -Math.sin(turn), side = this.c.set(-dz, 0, dx), rows = [];
    for (let i = 0; i <= segs; i++) { const s = i / segs, ang = lean + arch * s * s, p = new THREE.Vector3(foot.x, foot.y, foot.z);
      for (let j = 0; j < i; j++) { const sj = (j + .5) / segs, aj = lean + arch * sj * sj; p.x += dx * Math.sin(aj) * len / segs; p.z += dz * Math.sin(aj) * len / segs; p.y += Math.cos(aj) * len / segs; }
      const w = wid * .5 * (1 - Math.pow(s, taper)) + .0015, face = new THREE.Vector3(-dx * Math.cos(ang), Math.sin(ang), -dz * Math.cos(ang));
      const n = face.multiplyScalar(own).addScaledVector(mass, 1 - own).normalize(), c = [root[0] + (tip[0] - root[0]) * s, root[1] + (tip[1] - root[1]) * s, root[2] + (tip[2] - root[2]) * s];
      rows.push({ l: p.clone().addScaledVector(side, -w), r: p.clone().addScaledVector(side, w), n, c }); }
    if (this.index) {
      // Same two triangles in the same order. An entire row (including its normal,
      // pigment and sway) is identical on both adjacent segments of this ribbon.
      const base = this.pos.length / 3;
      for (const row of rows) { this.vertex(row.l, row.n, row.c); this.vertex(row.r, row.n, row.c); }
      for (let i = 0; i < segs; i++) { const j = base + 2*i; this.index.push(j,j+1,j+3,j,j+3,j+2); }
      return;
    }
    for (let i = 0; i < segs; i++) { const a = rows[i], b = rows[i + 1]; this.put(a.l, a.n, a.c); this.put(a.r, a.n, a.c); this.put(b.r, b.n, b.c); this.put(a.l, a.n, a.c); this.put(b.r, b.n, b.c); this.put(b.l, b.n, b.c); }
  }
  // a leaf: an oval folded a little along its midrib, lying in the plane across `face`, its tip toward `tipDir`
  leaf(at, face, tipDir, len, wid, c, { mass = face, own = .35, fold = .25, faceOut = false } = {}) {
    const t = this.a.copy(tipDir).addScaledVector(face, -tipDir.dot(face)).normalize().clone(), s = new THREE.Vector3().crossVectors(face, t).normalize(), n = face.clone().multiplyScalar(own).addScaledVector(mass, 1 - own).normalize();
    const P = (u, v, lift) => at.clone().addScaledVector(t, u * len).addScaledVector(s, v * wid * .5).addScaledVector(face, lift * wid * fold);
    const base = P(0, 0, 0), l = P(.45, -1, 1), r = P(.45, 1, 1), m = P(.5, 0, 0), tip = P(1, 0, 0), dark = [c[0] * .75, c[1] * .75, c[2] * .75];
    for (const [a, b, d] of [[base, m, l], [base, r, m], [l, m, tip], [m, r, tip]]) { this.put(a, n, a === base ? dark : c); this.put(faceOut ? d : b, n, c); this.put(faceOut ? b : d, n, c); }
  }
  get triangles() { return this.index ? this.index.length / 3 : this.pos.length / 9; }
  geometry() { const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    if (this.index) g.setIndex(this.index);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('color', f(this.col, 3)); g.setAttribute('aSway', f(this.sway, 1)); return g; }
}
export const place = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
