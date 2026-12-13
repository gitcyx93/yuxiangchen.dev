import * as THREE from 'three';
import { intersectsTownBounds } from './town-geometry.js';

// A draw per compatible card shape, tier and (when requested) blend program,
// not per tree or district. Keep a packed active prefix in each attribute and
// touch its GPU buffer only when membership changes.
export class TownTreePool {
  constructor() {
    this.group = new THREE.Group(); this.group.name = 'trees'; this.bins = new Map();
  }
  update(active) {
    const groups = new Map();
    for (const { mesh, solid } of active) {
      const key = `${mesh.name}/${mesh.userData.townTreeTier.tier}/${Number(solid)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(mesh);
    }
    for (const [key, bin] of this.bins) if (!groups.has(key) && bin.mesh.visible) {
      bin.parts.length = 0; bin.mesh.visible = false; bin.mesh.geometry.instanceCount = 0;
    }
    for (const [key, parts] of groups) this.fill(key, parts);
  }
  fill(key, parts) {
    let bin = this.bins.get(key);
    if (bin && bin.parts.length === parts.length && parts.every((p, i) => bin.parts[i] === p)) return;
    const first = parts[0], source = first.geometry;
    if (!bin) {
      const duplicate = m => {
        const out = m.clone(); out.onBeforeCompile = m.onBeforeCompile; out.customProgramCacheKey = m.customProgramCacheKey;
        return out;
      };
      const mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), duplicate(first.material));
      mesh.customDepthMaterial = duplicate(first.customDepthMaterial); mesh.name = first.name;
      mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.layers.mask = this.group.layers.mask;
      mesh.boundingBox = new THREE.Box3(); mesh.intersectsFrustum = intersectsTownBounds;
      this.group.add(mesh); mesh.updateWorldMatrix(true, false);
      this.bins.set(key, bin = { mesh, parts: [], capacity: 0 });
    }
    const { mesh } = bin, count = parts.reduce((n, m) => n + m.geometry.instanceCount, 0);
    if (bin.capacity < count) {
      bin.capacity = 2 ** Math.ceil(Math.log2(count));
      const g = new THREE.InstancedBufferGeometry(); g.setIndex(source.index?.clone() || null);
      for (const [name, attr] of Object.entries(source.attributes)) {
        g.setAttribute(name, attr.isInstancedBufferAttribute ? new THREE.InstancedBufferAttribute(
          new attr.array.constructor(bin.capacity * attr.itemSize), attr.itemSize, attr.normalized).setUsage(THREE.DynamicDrawUsage) : attr.clone());
      }
      mesh.geometry.dispose(); mesh.geometry = g;
    }
    for (const [name, attr] of Object.entries(mesh.geometry.attributes)) {
      if (!attr.isInstancedBufferAttribute) continue;
      let offset = 0;
      for (const part of parts) { const a = part.geometry.getAttribute(name).array; attr.array.set(a, offset); offset += a.length; }
      attr.clearUpdateRanges(); attr.addUpdateRange(0, offset); attr.needsUpdate = true;
    }
    mesh.geometry.instanceCount = count; mesh.visible = true; bin.parts = parts;
    mesh.boundingBox.makeEmpty(); for (const m of parts) mesh.boundingBox.union(m.boundingBox);
  }
  dispose() {
    for (const { mesh } of this.bins.values()) { mesh.geometry.dispose(); mesh.material.dispose(); mesh.customDepthMaterial.dispose(); }
    this.group.clear(); this.bins.clear(); this.group.removeFromParent();
  }
}
