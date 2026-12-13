import * as THREE from 'three';

const UNIT = .42; // inner .21 cube: even the .28 maximum bevel of a unit box leaves this solid
const ORDER = { blocker: 1, query: 2 };

export function townOccluderOffsets(matrices, surface, count = matrices.length / 16) {
  const offsets = [];
  for (let i = 0; i < count * 16; i += 16) {
    if (surface[i / 16 * 4 + 2] > .5) continue; // not a snow cap
    const size = j => Math.hypot(matrices[i + j], matrices[i + j + 1], matrices[i + j + 2]);
    if (size(0) >= 4 && size(4) >= 3 && size(8) >= 4) offsets.push(i);
  }
  return offsets;
}

// piece-material.js insets each chamfered vertex by the lesser of the actual
// bevel in metres and .28 of that local axis. The box left by insetting all
// six planes lies inside the original convex shape (even its corner cuts).
// Add a 4 cm margin per side for numerical and raster-boundary robustness.
export function townOccluderMatrix(matrices, offset, bevel, result = new THREE.Matrix4()) {
  result.fromArray(matrices,offset);
  const m=result.elements, inset=(x,y,z)=>{
    const d=Math.hypot(x,y,z);
    return d>0 ? 1-2*(Math.min(.28,Math.max(0,bevel)/d)+.04/d) : 0;
  };
  const x=inset(m[0],m[1],m[2]), y=inset(m[4],m[5],m[6]), z=inset(m[8],m[9],m[10]);
  if (!(x>0 && y>0 && z>0)) return null;
  for(let i=0;i<3;i++) { m[i]*=x; m[i+4]*=y; m[i+8]*=z; }
  return result;
}

// Only stable solid building interiors supply depth, never foliage, signs or
// the apron. This is a conservative subset of real opaque depth; undersizing
// blockers and padding queries favor drawing over holes. Results belong to
// one exact camera and set of loaded blocks, and affect colour, not shadows.
export class TownDepthQueries {
  constructor(renderer) {
    this.renderer = renderer; this.gl = renderer.getContext(); this.hidden = new Set(); this.pending = [];
    this.eye = new THREE.Matrix4(); this.projection = new THREE.Matrix4(); this.world = new THREE.Matrix4();
    this.target = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
    this.scene = new THREE.Scene(); this.geometry = new THREE.BoxGeometry();
    this.blockerMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: THREE.FrontSide });
    this.queryMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  }
  reset() {
    for (const { query } of this.pending) this.gl.deleteQuery(query);
    this.pending.length = 0; this.hidden.clear(); this.started = false;
  }
  begin(camera, world, stamp, width, height) {
    if (this.stamp !== stamp || this.width !== width || this.height !== height || !this.eye.equals(camera.matrixWorld) ||
        !this.projection.equals(camera.projectionMatrix) || !this.world.equals(world)) {
      this.reset(); this.eye.copy(camera.matrixWorld); this.projection.copy(camera.projectionMatrix); this.world.copy(world);
      this.stamp = stamp; this.width = width; this.height = height;
      return false; // draw everything on the first frame of any new pose
    }
    const gl = this.gl, remaining = [];
    for (const { target, query } of this.pending) {
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) { remaining.push({ target, query }); continue; }
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT)) this.hidden.add(target);
      gl.deleteQuery(query);
    }
    this.pending = remaining;
    return !this.started;
  }
  run(camera, blockers, candidates, insetBlockers = false) {
    this.started = true;
    const { renderer: r, gl } = this;
    if (gl.isContextLost() || !blockers.length || !candidates.length) return;
    const target = r.getRenderTarget(), auto = r.autoClear, sm = r.shadowMap, shadows = sm.autoUpdate, need = sm.needsUpdate;
    this.target.setSize(this.width, this.height);
    const add = (matrix, mat, order) => {
      const mesh = new THREE.Mesh(this.geometry, mat);
      mesh.matrixAutoUpdate = false; mesh.matrix.copy(matrix); mesh.frustumCulled = false;
      mesh.renderOrder = order; mesh.layers.mask = camera.layers.mask;
      this.scene.add(mesh); return mesh;
    };
    const inner = new THREE.Matrix4().makeScale(UNIT, UNIT, UNIT), pos = new THREE.Vector3(), size = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), view = new THREE.Matrix4();
    for (const matrix of blockers) add(insetBlockers ? matrix : m.multiplyMatrices(matrix, inner), this.blockerMat, ORDER.blocker);
    for (const mesh of candidates) {
      mesh.boundingBox.getCenter(pos); mesh.boundingBox.getSize(size).addScalar(.6);
      m.compose(pos, q, size).premultiply(mesh.matrixWorld);
      const v = view.multiplyMatrices(camera.matrixWorldInverse, m).elements;
      // If any part crosses the near plane, a rasterized back face need not
      // cover the near-plane section. Then the conservative answer is visible.
      if (-v[14] - .5 * (Math.abs(v[2]) + Math.abs(v[6]) + Math.abs(v[10])) <= camera.near) continue;
      const query = gl.createQuery(); if (!query) continue;
      const box = add(m, this.queryMat, ORDER.query);
      box.onBeforeRender = () => gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, query);
      box.onAfterRender = () => gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
      this.pending.push({ query, target: mesh });
    }
    try {
      r.autoClear = false; sm.autoUpdate = sm.needsUpdate = false;
      r.setRenderTarget(this.target); r.clear(false, true, false); r.render(this.scene, camera);
    } finally {
      r.setRenderTarget(target); r.autoClear = auto; sm.autoUpdate = shadows; sm.needsUpdate = need; this.scene.clear();
    }
  }
  dispose() { this.reset(); this.target.dispose(); this.geometry.dispose(); this.blockerMat.dispose(); this.queryMat.dispose(); }
}
