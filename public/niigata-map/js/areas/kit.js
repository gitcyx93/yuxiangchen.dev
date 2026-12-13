// Shared building kit for area packs: positions from lon/lat, a land test, rings around the place (each merged on
// its own and faded in as a whole), and forests drawn per ring. A pack calls kit(), adds things to R(x, z), and
// returns finish(places).
// finish() also clears the ground: nothing a pack built may stand on the place's own model (where it comes down to
// real size), and no tree may stand on the model or on anything built (houses, lanes, streams, paddies, ponds).
// And since the model is still drawn bigger than
// life while you zoom in, it cuts a hole in the neighbourhood that closes as it comes down (fade.js FADE_HOLE).
import * as THREE from 'three';
import { scene, P, KX, K, SURF, SEA, rnd } from '../scene.js';
import { bake } from '../spotmodels.js';
import { SPOTS } from '../data.js';
import { heightAtXZ } from '../relief.js';
import { onLand } from '../world.js';
import { TREE, cedarMat, pineMat, broadMats } from '../trees.js';

export function kit(a, centre, reach, n = 5) {
  const g = new THREE.Group(), [ox, oz] = P(...a.lonlat); g.position.set(ox, SURF, oz);
  const at = (lon, lat) => { const [x, z] = P(lon, lat); return [x - ox, z - oz]; };
  const land = (x, z) => onLand((x + ox) / KX + 138.75, 37.62 - (z + oz) / K);
  const [hx, hz] = at(...centre);
  const rings = Array.from({ length: n }, () => { const r = new THREE.Group(); r.userData.part = 'ring'; g.add(r); return r; });
  const R = (x, z) => rings[Math.min(n - 1, Math.floor(Math.hypot(x - hx, z - hz) / (reach / n)))];
  const trees = [];   // [kind, x, y, z, size]
  function finish(places) {
    g.updateMatrixWorld(true);
    const bb = new THREE.Box3(), flat = o => { bb.setFromObject(o); return [bb.min.x - ox, bb.max.x - ox, bb.min.z - oz, bb.max.z - oz]; };
    const overlap = (p, q) => p[0] < q[1] && p[1] > q[0] && p[2] < q[3] && p[3] > q[2];
    const own = footprint(a).map(([x0, x1, z0, z1]) => [x0 - ox, x1 - ox, z0 - oz, z1 - oz]), built = [];
    rings.forEach(r => [...r.children].forEach(o => {
      let b = flat(o);
      o.position.y += heightAtXZ((b[0] + b[1]) / 2 + ox, (b[2] + b[3]) / 2 + oz); // on the slope, where there is one (relief.js)
      if (!land((b[0] + b[1]) / 2, (b[2] + b[3]) / 2)) { o.position.y += SEA - SURF; o.updateMatrixWorld(true); b = flat(o); } // out in the sea: down at the water
      const w = (b[1] - b[0]) / 4, d = (b[3] - b[2]) / 4, mid = [b[0] + w, b[1] - w, b[2] + d, b[3] - d]; // touching its edge is fine
      if (own.some(q => overlap(mid, q))) return r.remove(o);
      built.push(b); const home = [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2, Math.max(b[1] - b[0], b[3] - b[2]) / 4];
      o.traverse(m => { if (!m.isMesh) return; m.geometry = m.geometry.clone(); const n = m.geometry.attributes.position.count, h = new Float32Array(n * 3);
        for (let i = 0; i < n * 3; i++) h[i] = home[i % 3]; m.geometry.setAttribute('aHome', new THREE.BufferAttribute(h, 3)); });
    }));
    // a tree stands on firm ground: a little back from the cliff edge, not on the model or anything built
    const firm = (x, z, t) => land(x - t, z) && land(x + t, z) && land(x, z - t) && land(x, z + t);
    const clear = own.concat(built), planted = trees.filter(([, x, , z, s]) => { const t = s * .09; return firm(x, z, .025) && !clear.some(b => overlap(b, [x - t, x + t, z - t, z + t])); });
    scene.add(g); bake(g);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sv = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    // trees come down toward true size up close exactly like the map's own (fade.js SHRINK), so the two always match
    ['cedar', 'broad', 'pine'].forEach(k => rings.forEach(ring => {
      const mine = planted.filter(t => t[0] === k && R(t[1], t[3]) === ring); if (!mine.length) return;
      const im = new THREE.InstancedMesh(TREE[k], k === 'cedar' ? cedarMat : k === 'pine' ? pineMat : broadMats[rnd() * 2 | 0], mine.length);
      mine.forEach(([, x, y, z, s], i) => { m4.compose(v.set(x, y + heightAtXZ(x + ox, z + oz), z), q.setFromAxisAngle(up, rnd() * 6), sv.set(s, s, s)); im.setMatrixAt(i, m4); });
      im.castShadow = true; im.userData.shrink = true; im.computeBoundingSphere(); ring.add(im);
    }));
    a.landmark = landmark(a); a.hole = a.landmark ? a.landmark.hole : null;
    if (a.hole) g.traverse(o => { if (o.isMesh) o.userData.hole = a.hole; });
    a.rings = rings.map((r, i) => ({ g: r, i, k: 0, to: 0 }));
    places.forEach(p => { const [x, z] = at(...p.lonlat); p.ring = a.rings[rings.indexOf(R(x, z))]; });
    g.visible = false;
    return g;
  }
  return { g, at, land, R, rings, trees, finish };
}

// the outline of the place's own model in its own space, for the hole it cuts (fade.js): a flat box per part (at most
// four; the rest of the model is one more) and the circle around it all. areas.js keeps the map → model matrix current.
function landmark(a) {
  const m = SPOTS.find(s => s.id === a.spot)?.model; if (!m) return null;
  const v = new THREE.Vector3(), inv = new THREE.Matrix4(), groups = new Map(), all = [];
  m.updateMatrixWorld(true); inv.copy(m.matrixWorld).invert();
  m.traverse(o => {
    if (!o.isMesh) return; let p = o; while (p.parent !== m && p.parent) p = p.parent;
    const key = p.userData.part || 'rest', pos = o.geometry.attributes.position, to = inv.clone().multiply(o.matrixWorld);
    if (!groups.has(key)) groups.set(key, new THREE.Box2());
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(to); groups.get(key).expandByPoint(new THREE.Vector2(v.x, v.z)); all.push([v.x, v.z]); }
  });
  const boxes = [...groups.values()].sort((p, q) => q.getSize(new THREE.Vector2()).lengthSq() - p.getSize(new THREE.Vector2()).lengthSq());
  while (boxes.length > 4) boxes[3].union(boxes.pop());
  const out = boxes.map(b => new THREE.Vector4(b.min.x, b.min.y, b.max.x, b.max.y));
  while (out.length < 4) out.push(new THREE.Vector4(1e4, 1e4, -1e4, -1e4)); // empty
  const c = new THREE.Box2(); boxes.forEach(b => c.union(b)); const mid = c.getCenter(new THREE.Vector2());
  const r = Math.max(...all.map(([x, z]) => Math.hypot(x - mid.x, z - mid.y)));
  return { m, hole: { uHoleInv: { value: new THREE.Matrix4() }, uHoleK: { value: 1 }, uHoleBox: { value: out }, uHoleC: { value: new THREE.Vector3(mid.x, mid.y, r) }, uHoleTree: { value: .04 } } };
}
// where the place's own model stands once it has come down to real size: one flat box (map x0, x1, z0, z1) per piece
function footprint(a) {
  const m = SPOTS.find(s => s.id === a.spot)?.model, unit = a.levels?.realUnit || a.unit; if (!m || !unit) return [];
  const k = m.scale.x, bb = new THREE.Box3(), out = [];
  m.scale.setScalar(unit); m.updateMatrixWorld(true);
  m.traverse(o => { if (o.isMesh) { bb.setFromObject(o); out.push([bb.min.x, bb.max.x, bb.min.z, bb.max.z]); } });
  m.scale.setScalar(k); m.updateMatrixWorld(true);
  return out;
}
