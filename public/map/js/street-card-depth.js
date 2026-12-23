import * as THREE from 'three';

// Only the main street camera uses this pair of materials. The ordinary
// shadow maps still use each source mesh's original customDepthMaterial.
export class StreetCardDepth {
  constructor(mode) {
    this.mode = mode;
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false;
    this.materials = new WeakMap(); this.proxies = new WeakMap(); this.swap = [];
    this.last = 0;
  }
  variants(base) {
    let pair = this.materials.get(base);
    if (pair) return pair;
    const create = (define, opts) => {
      const m = base.clone();
      m.defines = { ...base.defines, [define]: 1 };
      m.onBeforeCompile = base.onBeforeCompile;
      m.customProgramCacheKey = () => `${base.customProgramCacheKey()}|${define}`;
      Object.assign(m, opts);
      return m;
    };
    pair = [create('STREET_COVERAGE_DEPTH', { colorWrite: false }),
      create('STREET_COVERAGE_EQUAL', { depthWrite: false, depthFunc: THREE.EqualDepth })];
    base.addEventListener('dispose', () => { for (const m of pair) m.dispose(); this.materials.delete(base); });
    this.materials.set(base, pair);
    return pair;
  }
  render(r, root, cam, draw) {
    const { scene, swap, mode } = this;
    const auto = r.autoClear, shadow = r.shadowMap, update = shadow.autoUpdate, need = shadow.needsUpdate;
    try {
      root.traverseVisible(o => {
        if (!o.isMesh || o.isInstancedMesh || !o.geometry.isInstancedBufferGeometry || !o.layers.test(cam.layers)) return;
        const base = o.material, kind = base?.userData?.streetDepthKind;
        if (!kind || (mode !== 'both' && mode !== kind) || base.defines?.GRASS_THIN || base.transparent || base.clippingPlanes?.length) return;
        const [depth, equal] = this.variants(base);
        let proxy = this.proxies.get(o);
        if (!proxy) {
          proxy = new THREE.Mesh(o.geometry, depth); proxy.matrixWorldAutoUpdate = false; proxy.matrixAutoUpdate = false;
          if (typeof o.intersectsFrustum === 'function') proxy.intersectsFrustum = f => o.intersectsFrustum(f);
          this.proxies.set(o, proxy);
        }
        proxy.geometry = o.geometry; proxy.material = depth; proxy.frustumCulled = o.frustumCulled;
        proxy.matrixWorld.copy(o.matrixWorld); proxy.layers.mask = o.layers.mask; proxy.renderOrder = o.renderOrder;
        scene.children.push(proxy); swap.push([o, base, equal]);
      });
      this.last = swap.length;
      if (swap.length) {
        r.autoClear = false; shadow.autoUpdate = false; shadow.needsUpdate = false;
        try { r.render(scene, cam); }
        finally { r.autoClear = auto; shadow.autoUpdate = update; shadow.needsUpdate = need; }
        for (const [mesh, , equal] of swap) mesh.material = equal;
      }
      return draw();
    } finally {
      for (const [mesh, original] of swap) mesh.material = original;
      scene.children.length = swap.length = 0;
    }
  }
}
