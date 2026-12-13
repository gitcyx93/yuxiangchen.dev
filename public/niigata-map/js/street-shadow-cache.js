import * as THREE from 'three';

// The shared light can only reuse a picture from the same street and world
// transform, and only if there are no moving casters in the light's frustum.
export class StreetShadowCache {
  constructor() {
    this.transform = new THREE.Matrix4(); this.lightWorld = new THREE.Matrix4();
    this.targetWorld = new THREE.Matrix4(); this.projection = new THREE.Matrix4(); this.size = new THREE.Vector2();
    this.hits = 0; this.misses = 0; this.invalidate();
  }
  invalidate() { this.root = this.light = this.map = null; }
  matches(root, light, stamp, type) {
    const s = light.shadow;
    return stamp != null && s.map && s.autoUpdate && !s.needsUpdate && this.root === root && this.light === light && this.stamp === stamp && this.type === type && this.map === s.map &&
      this.transform.equals(root.matrixWorld) && this.lightWorld.equals(light.matrixWorld) && this.targetWorld.equals(light.target.matrixWorld) &&
      this.projection.equals(s.camera.projectionMatrix) && this.size.equals(s.mapSize);
  }
  record(root, light, stamp, type) {
    const s = light.shadow;
    if (stamp == null || !s.map || !s.autoUpdate) { this.invalidate(); return; }
    this.root = root; this.light = light; this.map = s.map; this.stamp = stamp; this.type = type;
    this.transform.copy(root.matrixWorld); this.lightWorld.copy(light.matrixWorld); this.targetWorld.copy(light.target.matrixWorld);
    this.projection.copy(s.camera.projectionMatrix); this.size.copy(s.mapSize);
  }
}
