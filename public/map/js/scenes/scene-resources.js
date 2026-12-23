// Blocks are mounted beside the town root by the switcher. Keep ownership here, including blocks
// still being built, so closing the scene releases them even before the switcher has received them.
export class SceneResources {
  constructor(signal) {
    this.signal = signal; this.closed = false; this.scopes = new Set(); this.materials = new Set();
    this.abort = () => this.dispose(); signal?.addEventListener('abort', this.abort, { once: true });
    if (signal?.aborted) this.dispose();
  }
  check() { if (this.closed || this.signal?.aborted) throw new DOMException('Scene closed', 'AbortError'); }
  shared(material) { this.check(); if (material) this.materials.add(material); return material; }
  own(group, { materials = [], textures = [], geometries = [], onDispose = () => {} } = {}) {
    this.check(); let released = false;
    const dispose = () => {
      if (released) return; released = true; this.scopes.delete(dispose); onDispose(group);
      const geometry = new Set(geometries), local = new Set(materials), maps = new Set(textures);
      group.traverse(o => {
        // geometry.dispose alone does not release an InstancedMesh's matrix, colour or binding state.
        if (o.isInstancedMesh) o.dispose();
        if (o.geometry) geometry.add(o.geometry);
        for (const m of [o.material].flat()) if (m) local.add(m);
        if (o.customDepthMaterial) local.add(o.customDepthMaterial);
        if (o.customDistanceMaterial) local.add(o.customDistanceMaterial);
      });
      for (const g of geometry) g.dispose();
      for (const m of local) if (!this.materials.has(m)) {
        if (m.map) maps.add(m.map); if (m.emissiveMap) maps.add(m.emissiveMap); m.dispose();
      }
      for (const t of maps) t.dispose();
      group.removeFromParent(); group.clear();
    };
    this.scopes.add(dispose); return dispose;
  }
  dispose() {
    if (this.closed) return; this.closed = true; this.signal?.removeEventListener('abort', this.abort);
    // Child blocks may already be parented under the root: detach them before visiting the root.
    for (const dispose of [...this.scopes].reverse()) dispose();
    for (const m of this.materials) m.dispose(); this.materials.clear();
  }
}
export function breather(check) {
  let start = performance.now();
  return async (budget = 8) => {
    check();
    if (performance.now() - start <= budget) return;
    await new Promise(resolve => setTimeout(resolve, 0));
    check();
    start = performance.now();
  };
}
