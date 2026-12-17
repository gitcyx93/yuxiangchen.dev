import {Object3D,REVISION} from 'three';

const enabled = new URLSearchParams(globalThis.location?.search).get('staticworld') !== '0';
const sealed = new WeakSet();
const stock = Object3D.prototype.updateMatrixWorld;

// Call after final placement, on objects whose parent and transform are fixed.
// Visibility, material uniforms and per-instance GPU matrices may still change.
// Do not mark a whole group if it contains animated/reparented children.
export function freezeStaticMatrices(root,subtree=false){
  root.updateWorldMatrix(true,subtree);
  const freeze=object=>{
    object.matrixAutoUpdate=false;
    object.matrixWorldAutoUpdate=false;
    object.matrixWorldNeedsUpdate=false;
  };
  if(subtree)root.traverse(freeze);else freeze(root);
  if (enabled && subtree && root.children.length) {
    sealed.add(root);
    // A structural edit makes traversal necessary again, even if the parent
    // stays frozen. Any newly attached dynamic object then follows stock.
    const invalidate = () => sealed.delete(root);
    root.traverse(object => {
      object.addEventListener('childadded', invalidate);
      object.addEventListener('childremoved', invalidate);
    });
  }
  return root;
}

// For additional audited publishers, the rollback leaves their old flags/pose
// lifecycle unchanged rather than merely turning off the traversal shortcut.
export function freezeMapStaticMatrices(root, subtree = false) {
  return enabled ? freezeStaticMatrices(root, subtree) : root;
}

export function installStaticWorldPruning(scene) {
  if (!enabled || REVISION !== '186' || scene.updateMatrixWorld !== stock) return;
  scene.updateMatrixWorld = function (force) {
    // Three r186 Object3D.updateMatrixWorld's scene/root portion, unchanged.
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.matrixWorldNeedsUpdate || force) {
      if (this.matrixWorldAutoUpdate === true) {
        if (this.parent === null) this.matrixWorld.copy(this.matrix);
        else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      }
      this.matrixWorldNeedsUpdate = false;
      force = true;
    }
    const children = this.children;
    for (let i = 0, l = children.length; i < l; i++) {
      const child = children[i], update = child.updateMatrixWorld;
      if (update === stock && !child.matrixAutoUpdate && !child.matrixWorldAutoUpdate && !child.matrixWorldNeedsUpdate &&
          (!child.children.length || sealed.has(child))) continue;
      update.call(child, force);
    }
  };
}
