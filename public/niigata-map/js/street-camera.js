// Collision and sight are deliberately separate: a tree must never move the street eye.
const TREE = /^(?:town:trees|trees|wood|四季杂木林|日本杉|鸡爪槭|远林|sugi|tree-grove|tree-round|leafy-tree|oak-copse|satoyama-trees|pine)(?:$|[ ：:-])/;
export function streetTree(object, root) {
  for (let o = object; o && o !== root; o = o.parent) if (TREE.test(o.name)) return true;
  return false;
}

// The registered scenes already identify their ground, buildings and bridge decks. Do not put
// rice, people, furniture, water, painted forest or the presentation apron in the collision sample.
const TERRAIN = / ground$|^valley \(elevation model\)$/;
const BUILDING = /^(?:houses(?::|$)|town:middle:|(?:minka-|kura$|shed$|shrine-(?:haiden|honden|gate|hall|kairo)|kagura-den$|temizuya$|castle(?: \(|-)|(?:stone|tama|roka)-bridge$|plank bridges$))/;
export function streetSolid(object, root) {
  if (streetTree(object, root)) return false;
  for (let o = object; o && o !== root; o = o.parent) {
    if (o.userData.kind === 'house' || o.userData.kind === 'ground' || TERRAIN.test(o.name) || BUILDING.test(o.name)) return true;
  }
  return false;
}

export const STREET_EYE_CLEARANCE = .18; // metres: leave room for the near plane at the point of contact
export function streetEyeLift(eye, heights) {
  const top = heights?.at(eye.x, eye.z);
  return Number.isFinite(top) ? Math.max(0, top + STREET_EYE_CLEARANCE - eye.y) : 0;
}

// Cut only the views of the trees that intersect the eye–subject segment. Cache stationary bounds in
// scene metres; instance matrices that we replace are saved verbatim and restored when no longer in the way.
export class StreetTreeSight {
  constructor(THREE) {
    this.T = THREE;
    this.bounds = new WeakMap();
    this.hidden = new Map();
    this.last = [];
    this.empty = new THREE.Matrix4().makeScale(0, 0, 0);
  }
  clear() {
    for (const [object, entries] of this.hidden) {
      if (!entries) object.visible = true;
      else if (typeof entries === 'function') entries();
      else {
        for (const [i, matrix] of entries) object.setMatrixAt(i, matrix);
        object.instanceMatrix.needsUpdate = true;
      }
    }
    this.hidden.clear(); this.last = [];
  }
  update(root, toScene, eye, aim, refresh) {
    const T = this.T, dir = aim.clone().sub(eye), length = dir.length();
    const previous = this.last;
    if (!refresh && previous.length && previous[0].distanceToSquared(eye) < .01 && previous[1].distanceToSquared(aim) < .01) return;
    this.clear();
    this.last = [eye.clone(), aim.clone()];
    if (!length) return;
    const ray = new T.Ray(eye, dir.divideScalar(length)), hit = new T.Vector3(), transform = new T.Matrix4(), instance = new T.Matrix4();
    const crosses = b => !!ray.intersectBox(b, hit) && (b.containsPoint(eye) || hit.distanceToSquared(eye) < (length * .9) ** 2);
    const groups = new Map(), meshes = [];
    root.traverseVisible(o => {
      if (!o.isMesh || !streetTree(o, root)) return;
      if (o.isInstancedMesh || o.geometry.getAttribute('iTree')) { meshes.push(o); return; }
      // Named asset roots carry both trunk and crown. Legacy trees already live in single meshes.
      let tree = o;
      for (let p = o.parent; p && p !== root; p = p.parent) {
        if (/^(sugi|tree-round|leafy-tree|pine)$/.test(p.name)) { tree = p; break; }
      }
      if (!groups.has(tree)) groups.set(tree, []);
      groups.get(tree).push(o);
    });
    const localBox = (o, m) => {
      o.geometry.boundingBox || o.geometry.computeBoundingBox();
      transform.multiplyMatrices(toScene, o.matrixWorld);
      if (m) transform.multiply(m);
      return (o.boundingBox && !o.isInstancedMesh ? o.boundingBox : o.geometry.boundingBox).clone().applyMatrix4(transform);
    };
    for (const [tree, parts] of groups) {
      let box = this.bounds.get(tree);
      if (!box) {
        box = new T.Box3();
        for (const part of parts) box.union(localBox(part));
        this.bounds.set(tree, box);
      }
      if (!box.isEmpty() && crosses(box)) { this.hidden.set(tree, null); tree.visible = false; }
    }
    for (const o of meshes) {
      const tree = o.geometry.getAttribute('iTree'), cards = o.geometry.getAttribute('iPos'), dims = o.geometry.getAttribute('iTw');
      if (tree && cards && dims) {
        // The town pools cards from several trees in one draw. Cut by their shared root, not by draw call.
        const cut = new Map(), saved = [], box = new T.Box3();
        transform.multiplyMatrices(toScene, o.matrixWorld);
        for (let i = 0; i < Math.min(tree.count, o.geometry.instanceCount); i++) {
          const x = tree.getX(i), z = tree.getY(i), y = dims.getX(i), h = dims.getY(i), key = `${x},${y},${z}`;
          if (!cut.has(key)) {
            const r = h * .24; // trunk/crown footprint proxy for the town's shader-expanded card meshes
            box.min.set(x-r,y,z-r); box.max.set(x+r,y+h,z+r);
            cut.set(key, crosses(box.applyMatrix4(transform)));
          }
          if (cut.get(key)) { saved.push([i, cards.getY(i)]); cards.setY(i, -10000); }
        }
        if (saved.length) {
          cards.clearUpdateRanges(); cards.needsUpdate = true;
          const version = cards.version;
          this.hidden.set(o, () => {
            if (o.geometry.getAttribute('iPos') !== cards || cards.version !== version) return; // pool already refilled it
            for (const [i, y] of saved) cards.setY(i, y);
            cards.clearUpdateRanges(); cards.needsUpdate = true;
          });
        }
        continue;
      }
      if (!o.isInstancedMesh) continue;
      const moving = o.instanceMatrix.usage === T.DynamicDrawUsage;
      let boxes = !moving && this.bounds.get(o);
      if (!boxes || boxes.length !== o.count) {
        boxes = [];
        for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, instance); boxes.push(localBox(o, instance)); }
        if (!moving) this.bounds.set(o, boxes);
      }
      const entries = new Map();
      for (let i = 0; i < o.count; i++) if (crosses(boxes[i])) {
        o.getMatrixAt(i, instance); entries.set(i, instance.clone()); o.setMatrixAt(i, this.empty);
      }
      if (entries.size) { this.hidden.set(o, entries); o.instanceMatrix.needsUpdate = true; }
    }
  }
}
