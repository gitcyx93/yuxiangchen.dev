import { Mesh } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, fwidth } from 'three/tsl';

// The main prefix owns its geometry, including the live instance count. Never
// borrow from the shadow prefix: its rows can change during this very draw.
const depths = new WeakMap();
function depthFor(source) {
  let depth = depths.get(source);
  if (!depth) {
    depth = new MeshBasicNodeMaterial({ colorWrite: false, fog: false, toneMapped: false, side: source.side });
    depth.positionNode = source.positionNode;
    // r186 smooths the source alpha over [alphaTest, alphaTest + fwidth].
    // Only the solid end of that ramp may occlude earlier colour draws.
    // Leave partial samples to the normal pass, even on a dithered handoff.
    depth.maskNode = Fn(() => {
      const a = source.opacityNode.toVar();
      return a.greaterThanEqual(fwidth(a).add(source.alphaTest));
    })();
    depths.set(source, depth);
    function dispose() {
      source.removeEventListener('dispose', dispose);
      depths.delete(source);
      depth.dispose();
    }
    source.addEventListener('dispose', dispose);
  }
  return depth;
}

// A child shares visibility with the colour mesh, but sorts ahead of the
// opaque forest in the same render pass. The usual <= colour test stays valid
// even if another opaque object has since written a nearer sample.
export function syncForestPrepass(pool, enabled) {
  const { mesh } = pool, { geometry, material } = mesh;
  let child = pool.prepass;
  if (!enabled || !geometry.instanceCount || !material.visible || !material.alphaToCoverage || !material.opacityNode ||
      !material.positionNode || mesh.castShadow || !mesh.userData.pilotNear || mesh.userData.pilotClose) {
    if (child) child.visible = false;
    return;
  }
  const depth = depthFor(material);
  if (!child) {
    child = pool.prepass = new Mesh(geometry, depth);
    child.name = '低模树深度预写';
    child.userData.forestDepth = true;
    child.frustumCulled = child.matrixAutoUpdate = false;
    child.raycast = () => {};
    child.layers = mesh.layers;
    mesh.add(child);
  }
  // Growing a prefix replaces its geometry; preparing wood can replace its
  // material even without a resize. Neither change requires a second upload.
  child.material = depth;
  child.geometry = geometry;
  child.renderOrder = mesh.renderOrder - .01;
  child.visible = true;
}
