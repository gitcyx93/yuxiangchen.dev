// Part: small pieces gathered into one mesh. A building here is hundreds of boxes, each a board, a tile, a post or a
// stone with its own small turn, shift and tone; this collects them flat-shaded with a colour per piece (linear albedo,
// core/look.js LOOK.albedo). Not an asset: no params, no budget.
import * as THREE from 'three';

export const tone = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const IDENTITY = new THREE.Matrix4();
export class Pieces {
  // sway: also record each corner's height above `root` (set it to a plant's foot before laying the plant), for the wind
  constructor(sway = false) { this.sway = sway ? [] : null; this.root = 0; this.pos = []; this.nor = []; this.col = []; this.m = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.n = new THREE.Vector3(); this.count = 0; }
  // a box sx, sy, sz centred at the origin of matrix M
  box(M, sx, sy, sz, c) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, F = [
      [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [0, 0, 1]], [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [0, 0, -1]],
      [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [1, 0, 0]], [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-1, 0, 0]],
      [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz], [0, 1, 0]], [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz], [0, -1, 0]]];
    for (const [a, b, c2, d, n] of F) { this.n.set(...n).transformDirection(M); for (const p of [a, b, c2, a, c2, d]) { this.v.set(...p).applyMatrix4(M); this.pos.push(this.v.x, this.v.y, this.v.z); this.nor.push(this.n.x, this.n.y, this.n.z); this.col.push(c[0], c[1], c[2]); if (this.sway) this.sway.push(Math.max(0, this.v.y - this.root)); } }
    this.count++;
  }
  tri(a, b, c, col) { this.n.subVectors(b, a).cross(this.v.subVectors(c, a)).normalize(); for (const p of [a, b, c]) { this.pos.push(p.x, p.y, p.z); this.nor.push(this.n.x, this.n.y, this.n.z); this.col.push(col[0], col[1], col[2]); } }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); if (this.sway) g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1)); return g; }
}
// a matrix: F (a building's frame) times a place and turn inside it
const E = new THREE.Euler(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
export const at = (F, x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), ONE).premultiply(F);
