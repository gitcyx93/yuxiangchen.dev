// Three r186's stock shadow override is shared by all casters. Swapping its
// alphaTest on/off increments Material.version even when a caster's key stays
// the same. Memoize just the numeric key, never RenderObject refresh/disposal.
import { Material, Object3D, PCFShadowMap, REVISION } from 'three';

const alpha = Object.getOwnPropertyDescriptor(Material.prototype, 'alphaTest');
const epochs=new WeakMap();
// The stock shared override temporarily toggles alphaTest across casters.
// Only this watched override can ignore the resulting transient version bumps.
export const sunMaterialEpoch=material=>epochs.get(material)?.()??material.version;
function watchShadowVersion(material) {
  if (!alpha?.get || !alpha.set || Object.hasOwn(material, 'alphaTest')) return null;
  let observed = material.version, epoch = 0;
  const revision = () => {
    if (material.version !== observed) { observed = material.version; epoch++; }
    return epoch;
  };
  Object.defineProperty(material, 'alphaTest', {
    configurable: true,
    get: alpha.get,
    set(value) {
      revision();
      alpha.set.call(this, value);
      observed = this.version; // the stock setter's temporary shadow-variant change
    },
  });
  epochs.set(material,revision);
  return revision;
}

function layout(geometry) {
  const byName = Object.create(null);
  let count = 0;
  for (const name in geometry.attributes) {
    const a = geometry.attributes[name];
    byName[name] = [a, a.itemSize, a.normalized, a.offset, a.data?.stride];
    count++;
  }
  return { byName, count, indexed: !!geometry.index };
}

function sameLayout(geometry, previous) {
  if (!!geometry.index !== previous.indexed) return false;
  let count = 0;
  for (const name in geometry.attributes) {
    const a = geometry.attributes[name], p = previous.byName[name];
    if (!p || a !== p[0] || a.itemSize !== p[1] || a.normalized !== p[2] || a.offset !== p[3] || a.data?.stride !== p[4]) return false;
    count++;
  }
  return count === previous.count;
}

export function installSunRenderKeys(renderer, scene, sun) {
  const objects = renderer._objects;
  if (REVISION !== '186' || !renderer.backend?.isWebGPUBackend || typeof objects?.createRenderObject !== 'function') return;
  const create = objects.createRenderObject, cameraOfSun = sun.shadow.camera, revisions = new WeakMap();
  objects.createRenderObject = function (nodes, geometries, owner, object, material, world, camera) {
    const ro = create.apply(this, arguments);
    if (world !== scene || camera !== cameraOfSun || material !== world.overrideMaterial || !material.isShadowPassMaterial) return ro;
    let revision = revisions.get(material);
    if (revision === undefined) {
      if (material !== sun.shadow.shadowNode?.getShadowMaterial()) return ro;
      revision = watchShadowVersion(material);
      revisions.set(material, revision);
    }
    if (!revision) return ro;
    const get = ro.getMaterialCacheKey;
    let prior;
    ro.getMaterialCacheKey = function () {
      const source = renderer._currentSourceMaterial, g = this.geometry;
      if (this.camera !== cameraOfSun || !source || material !== world.overrideMaterial || renderer.shadowMap.type !== PCFShadowMap ||
          renderer.getMRT() || renderer._isPreCompiling || renderer._currentRenderBundle ||
          object.onBeforeShadow !== Object3D.prototype.onBeforeShadow || object.onBeforeRender !== Object3D.prototype.onBeforeRender ||
          source.onBeforeRender !== Material.prototype.onBeforeRender || object.isBatchedMesh || object.skeleton || object.morphTargetInfluences ||
          material.alphaMap || material.displacementMap) {
        prior = null;
        return get.call(this);
      }
      for (const name in g.morphAttributes) {
        prior = null;
        return get.call(this);
      }
      const epoch = revision(), position = material.positionNode, colour = material.colorNode, depth = material.depthNode;
      const flags = (object.receiveShadow ? 1 : 0) | (object.isInstancedMesh || object.count > 1 ? 2 : 0);
      if (prior && prior.epoch === epoch && prior.source === source && prior.sourceVersion === source.version &&
          prior.geometry === g && prior.flags === flags && prior.clipping === this.clippingContextCacheKey &&
          prior.key === material.customProgramCacheKey && prior.side === material.side && prior.alphaTest === material.alphaTest &&
          prior.transparent === material.transparent && prior.displacementScale === material.displacementScale &&
          prior.displacementBias === material.displacementBias && prior.position === position && prior.positionVersion === position?.version &&
          prior.colour === colour && prior.colourVersion === colour?.version && prior.depth === depth && prior.depthVersion === depth?.version &&
          sameLayout(g, prior.layout)) return prior.value;
      const value = get.call(this);
      prior = { value, epoch, source, sourceVersion: source.version, geometry: g, flags, clipping: this.clippingContextCacheKey,
        key: material.customProgramCacheKey, side: material.side, alphaTest: material.alphaTest, transparent: material.transparent,
        displacementScale: material.displacementScale, displacementBias: material.displacementBias,
        position, positionVersion: position?.version, colour, colourVersion: colour?.version, depth, depthVersion: depth?.version,
        layout: layout(g) };
      return value;
    };
    return ro;
  };
}
