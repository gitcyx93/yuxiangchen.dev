import * as THREE from 'three';

const origin = new THREE.Vector3();
export function mapHouseOriginBox(mesh) {
  mesh.updateWorldMatrix(true, false);
  const box = new THREE.Box2(), data = mesh.instanceMatrix.array;
  for (let i = 0; i < mesh.count; i++) {
    origin.fromArray(data, i * 16 + 12).applyMatrix4(mesh.matrixWorld);
    box.min.x = Math.min(box.min.x, origin.x); box.max.x = Math.max(box.max.x, origin.x);
    box.min.y = Math.min(box.min.y, origin.z); box.max.y = Math.max(box.max.y, origin.z);
  }
  return box;
}

// fade.js already hides all instances whose origin is within radius - .03.
// Skip a whole draw only if this one circle contains the rectangle of origins,
// with a strict margin for the shader's single-precision world coordinates.
export function mapHouseBatchHidden(box, holes) {
  if (box.isEmpty()) return false;
  for (let i = 0; i < holes.length; i += 3) {
    const r = holes[i + 2] - .035;
    if (r <= 0) continue;
    const dx = Math.max(Math.abs(box.min.x - holes[i]), Math.abs(box.max.x - holes[i]));
    const dz = Math.max(Math.abs(box.min.y - holes[i + 1]), Math.abs(box.max.y - holes[i + 1]));
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

export class StreetMapHouseMask {
  constructor(scene) {
    this.scene = scene; this.boxes = new WeakMap(); this.hidden = []; this.oldHoles = null;
    this.invalidate = () => { this.oldHoles = null; };
    scene.addEventListener('childadded', this.invalidate); scene.addEventListener('childremoved', this.invalidate);
  }
  withHoles(holes, draw) {
    if (!this.oldHoles || !holes.every((v, i) => v === this.oldHoles[i])) {
      this.oldHoles = holes.slice(); this.hidden.length = 0;
      for (const o of this.scene.children) {
        if (!o.isInstancedMesh || o.userData.tier !== 'always' || o.instanceMatrix.usage !== THREE.StaticDrawUsage || !Object.hasOwn(o.material?.defines || {}, 'CITY_VIEW_HOUSE')) continue;
        let box = this.boxes.get(o);
        if (!box) { box = mapHouseOriginBox(o); this.boxes.set(o, box); }
        if (mapHouseBatchHidden(box, holes)) this.hidden.push(o);
      }
    }
    const toggled = this.hidden.filter(o => o.visible);
    for (const o of toggled) o.visible = false;
    try { return draw(); } finally { for (const o of toggled) o.visible = true; }
  }
  dispose() {
    this.scene.removeEventListener('childadded', this.invalidate); this.scene.removeEventListener('childremoved', this.invalidate);
    this.hidden.length = 0;
  }
}