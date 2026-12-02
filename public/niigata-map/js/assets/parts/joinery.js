// minkaParts writes to a box(matrix, dimensions, albedo) sink. Keep one prototype per
// repeated shape, including the thousands of separate slats and tiles of a gangi street.
import * as THREE from 'three';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, IDENTITY } from './pieces.js';

const forms = {
  box: () => new THREE.BoxGeometry(),
  round: () => new THREE.CylinderGeometry(.5, .5, 1, 16),
  taper: () => new THREE.CylinderGeometry(.26, .5, 1, 12),
  oval: () => new THREE.IcosahedronGeometry(.5, 1),
};
const up = new THREE.Vector3(0, 1, 0);
export const F = IDENTITY;
export class Joinery {
  constructor(ctx, snowHold=1) { this.ctx = ctx; this.snowHold=snowHold; this.C = ctx.look.albedo; this.batches = new Map(); this.cut = new Pieces(); }
  part(kind, M, w, h, d, c) {
    if (!this.batches.has(kind)) this.batches.set(kind, []);
    this.batches.get(kind).push([M.clone().scale(new THREE.Vector3(w,h,d)), c]);
  }
  box(M, w,h,d,c) { this.part('box', M,w,h,d,c); }
  line(frame, a, b, width, depth, c, kind = 'box') {
    const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), len = d.length();
    const m = at(frame, ...a.map((v,i) => (v+b[i])/2)).multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up,d.normalize())));
    this.part(kind, m, width,len,depth,c);
  }
  finish() {
    const group = new THREE.Group(), color = new THREE.Color();
    const add = m => { m.castShadow = m.receiveShadow = true; group.add(m); };
    if (this.cut.pos.length) add(new THREE.Mesh(this.cut.geometry(), assetMaterial(this.ctx, { albedo:true, roughness:.85, snowHold:this.snowHold })));
    const mat = assetMaterial(this.ctx, { albedo:true, roughness:.8, snowHold:this.snowHold });
    // Non-repeating footings use cut (true ground contours); this material is for raised joinery.
    mat.userData.contactCaster = false;
    mat.vertexColors = false; // per-instance linear albedo, no prototype vertex colour
    mat.defines.JOINERY_INSTANCE_SNOW = 1; // boards and tile caps can turn independently of their parent
    for (const [kind, rows] of this.batches) {
      const mesh = new THREE.InstancedMesh(forms[kind](), mat, rows.length);
      rows.forEach(([M,c],i) => { mesh.setMatrixAt(i,M); mesh.setColorAt(i,color.fromArray(c)); });
      add(mesh);
    }
    return group; // metres; only the asset root applies ctx.unit
  }
}

// Closed, board-by-board gable. Its last two boards meet the ridge instead of ending in steps.
export function gable(J, M, half, foot, rise, r) {
  const n = 2*Math.ceil(half/.21), p = (x,y) => new THREE.Vector3(x,y,0).applyMatrix4(M);
  for (let i=0; i<n; i++) {
    const x = -half + 2*half*i/n, x1 = x+2*half/n, height = u => foot + rise*(1-Math.abs(u)/half);
    const col = tone(J.C.woodGrey, r.range(.65,1.05));
    J.cut.tri(p(x,foot-.02),p(x1,foot-.02),p(x1,height(x1)),col);
    J.cut.tri(p(x,foot-.02),p(x1,height(x1)),p(x,height(x)),col);
  }
}
