import { REVISION } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { materialRoughness, uniform } from 'three/tsl';

function prepareFloodedOverview(material, source, pairs, first) {
  if (material.type !== 'MeshStandardMaterial' || material.setupVariants ||
      material.customProgramCacheKey().split('|')[0] !== 'field-season-snow-wind-paint-flooded') return;
  // r186 copies the source before fieldNodes writes its spatial mix back to it.
  // Only that first overview needs both choices. Later builds already have the mix.
  material.setupVariants = function(builder) {
    const spatial = material.roughnessNode;
    if (builder.object === source && !this.roughnessNode && spatial?.isNode) {
      const tile = uniform(0).setName('fieldTile').onObjectUpdate(({ object }) => pairs.get(object) === source ? 1 : 0);
      this.roughnessNode = tile.greaterThan(.5).select(spatial, materialRoughness);
      first.set(material, { spatial, tile, version: material.version, compile: material.onBeforeCompile });
    }
    MeshStandardNodeMaterial.prototype.setupVariants.call(this, builder);
  };
}

// The tile index selects triangles, not shader inputs. Ask r186 for the
// overview key without changing the geometry used by the draw or pipeline.
export function shareFieldNodes(renderer, overview, tiles) {
  const nodes = renderer._nodes;
  if (REVISION !== '186' || !renderer.backend?.isWebGPUBackend || !nodes?.getForRenderCacheKey) return;
  const sources = new Map(overview.map(mesh => [mesh.material, mesh]));
  const pairs = new WeakMap(tiles.map(mesh => [mesh, sources.get(mesh.material)]));
  const first = new WeakMap();
  for (const [material, source] of sources) prepareFloodedOverview(material, source, pairs, first);
  const keys = new WeakMap(), stock = nodes.getForRenderCacheKey;
  nodes.getForRenderCacheKey = function(ro) {
    const source = pairs.get(ro.object);
    if (!source) return stock.call(this, ro);
    if (keys.has(ro)) return keys.get(ro);
    const { geometry, material, object } = ro;
    let key = stock.call(this, ro);
    if (material === source.material && material === object.material && geometry.index && !source.geometry.index &&
        Object.keys(geometry.attributes).length === Object.keys(source.geometry.attributes).length &&
        Object.entries(geometry.attributes).every(([name, a]) => a === source.geometry.attributes[name])) {
      const view = Object.assign(Object.create(ro), { geometry: source.geometry });
      const candidate = view.getMaterialCacheKey() + ro.initialNodesCacheKey;
      const record = first.get(material);
      if (this.nodeBuilderCache.has(candidate) && (!record || material.roughnessNode)) key = candidate;
      else if (record && record.spatial === material.roughnessNode && record.version === material.version &&
               record.compile === material.onBeforeCompile) {
        // Reconstruct only the pre-write key. Require the exact selector in the
        // live state, including for async builds and after cache eviction.
        view.material = Object.assign(Object.create(Object.getPrototypeOf(material)), material);
        delete view.material.roughnessNode;
        const initial = view.getMaterialCacheKey() + ro.initialNodesCacheKey;
        if (this.nodeBuilderCache.get(initial)?.updateNodes.includes(record.tile)) key = initial;
      }
    }
    keys.set(ro, key);
    return key;
  };
}
