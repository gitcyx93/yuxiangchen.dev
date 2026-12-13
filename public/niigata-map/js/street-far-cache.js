import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const AGE = .8, PIXELS = .35, LIMIT = 3;

// Conservative *first-order* estimate, not a depth reprojection. A translation
// or turn big enough to see causes a live refresh instead of sliding the tile.
export function farShiftPixels(a, b, near, focal) {
  const translation = a.position.distanceTo(b.position);
  return focal * 2.5 * (translation / Math.max(near - translation, .001) + a.rotation.angleTo(b.rotation));
}

export class StreetFarCache {
  constructor() {
    this.tiles = []; this.stats = { hits: 0, misses: 0 }; this.targetSpec = null; this.disposed = false;
    this.pose = { position: new THREE.Vector3(), rotation: new THREE.Quaternion() };
    this.material = new THREE.ShaderMaterial({ toneMapped: false, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      uniforms: { picture: { value: null } },
      vertexShader: 'varying vec2 viewUV; void main() { viewUV = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: 'varying vec2 viewUV; uniform sampler2D picture; void main() { gl_FragColor = texture2D(picture, viewUV); }' });
    this.quad = new FullScreenQuad(this.material);
  }
  render(r, camera, key, time, draw, onHit) {
    const out = r.getRenderTarget(); if (!out || this.disposed) { draw(); return; }
    camera.updateMatrixWorld();
    const pose = this.pose; pose.position.setFromMatrixPosition(camera.matrixWorld); pose.rotation.setFromRotationMatrix(camera.matrixWorld);
    const p = camera.projectionMatrix.elements, focal = Math.max(out.width * p[0], out.height * p[5]) * .5;
    const texture = out.texture, spec = [out.width, out.height, texture.type, texture.format, texture.internalFormat, texture.colorSpace, out.samples].join('/');
    if (spec !== this.targetSpec) { this.clearTargets(); this.targetSpec = spec; }
    let tile = this.tiles.find(t => t.valid && t.key === key && t.projection.equals(camera.projectionMatrix) && time >= t.time && time - t.time <= AGE && farShiftPixels(t, pose, camera.near, focal) <= PIXELS);
    if (tile) { this.stats.hits++; onHit?.(); }
    else {
      this.stats.misses++;
      // Reuse a bounded pool: moving views miss every frame, so allocating new
      // full-size MSAA/depth attachments on each miss would undo the saving.
      // Keep the original projection and sample count for the experiment.
      const invalid = this.tiles.findIndex(t => !t.valid);
      tile = invalid >= 0 ? this.tiles.splice(invalid, 1)[0] : this.tiles.length === LIMIT ? this.tiles.shift() : {
        target: new THREE.WebGLRenderTarget(out.width, out.height, { type: texture.type, format: texture.format,
          internalFormat: texture.internalFormat, colorSpace: texture.colorSpace, samples: out.samples }),
        position: new THREE.Vector3(), rotation: new THREE.Quaternion(), projection: new THREE.Matrix4()
      };
      tile.valid = false;
      this.tiles.push(tile);
      const auto = r.autoClear;
      try { r.setRenderTarget(tile.target); r.clear(); draw(); }
      finally { r.autoClear = auto; r.setRenderTarget(out); }
      // A failed draw leaves an invalid slot available to retry, never a
      // partially drawn cache hit or an already-disposed target in the pool.
      tile.key = key; tile.time = time; tile.position.copy(pose.position); tile.rotation.copy(pose.rotation); tile.projection.copy(camera.projectionMatrix); tile.valid = true;
    }
    const auto = r.autoClear; r.autoClear = false; this.material.uniforms.picture.value = tile.target.texture;
    try { this.quad.render(r); } finally { r.autoClear = auto; }
  }
  clearTargets() {
    for (const t of this.tiles) t.target.dispose();
    this.tiles.length = 0; this.targetSpec = null; this.material.uniforms.picture.value = null;
  }
  dispose() {
    if (this.disposed) return; this.disposed = true;
    this.clearTargets(); this.material.dispose(); this.quad.dispose();
  }
}
