// Close-up houses (near-site.js): the types with a close-up form (near-models.js) are drawn twice, as the map's plain
// form (house-models.js) and as the close-up form (near-models.js). Both go through the map's own batches
// (houses.js → details.js instanceByTile), so both follow the same scale law, city rules, shadows and loading order;
// each house then shows one form or the other by its own distance from the camera (fade.js NEAR_SWAP).
import { ART } from './art.js';
import * as THREE from 'three';
import { camera, controls, SURF } from './scene.js';
import { NEAR_SWAP } from './fade.js';
import { HOUSE_MODELS } from './house-models.js';
import { NEAR_MODELS, NEAR_MATERIALS, NEAR_ROOF_KEYS, NEAR_VARIANTS, NEAR_TINT_KEYS, NEAR_PLAIN } from './near-models.js';
import { NEAR_ENABLED, NEAR_REVIEW, NEAR, NEAR_SITE, nearWeight, nearTemple, addNearSpot } from './near-site.js';
import { HOUSE_HOOKS } from './houses.js';
import { smooth } from './scale-law.js';
import { applyCameraPose } from './camera.js';
import { LENS } from './cozy-lens.js';
import { sceneWeight } from './near-scenes.js';
import { PIECE_HOOK, updatePieceHouses, pieceReport } from './piece-houses.js';

const fine = [], placed = new Map(), centre = new THREE.Vector3();
// A town street's narrow plot (village-layout.js: plot.yard 'back') has no room for the close-up form's yard (its lawn,
// its parking pad): with the piece-built houses that close-up form is the yard alone, so on such a plot it is not drawn
// (piece-yard.js lays what a town house's street front has instead).
const narrow = new Set(), spotKey = (x, z) => Math.round(x * 2000) + ',' + Math.round(z * 2000);
let shown = 0;
if (NEAR_ENABLED) {
  LENS.bloomThreshold = NEAR.bloomThreshold;
  HOUSE_HOOKS.fine = { models: NEAR_MODELS, variants: NEAR_VARIANTS, tintKeys: NEAR_TINT_KEYS, materials: NEAR_MATERIALS, roofKeys: NEAR_ROOF_KEYS,
    // (of an ordinary house only its walls, roof and hedge cast a shadow: there are many of them, and the rest is small)
    shadows: (key, type) => NEAR_PLAIN.has(type) ? key === 'roof' || key === 'plaster' || key === 'foliage' : key !== 'glass' && key !== 'glassLit' && key !== 'grass',
    placed(type, list) { placed.set(type, [...(placed.get(type) || []), ...list]); list.forEach(it => { addNearSpot(it.x, it.z); if (PIECE_HOOK && it.plot?.yard === 'back') narrow.add(spotKey(it.x, it.z)); }); },
    made(mesh) { mesh.visible = false; fine.push(mesh); keepSource(mesh); } };
  HOUSE_HOOKS.pieces = PIECE_HOOK; // the ordinary houses' close-up form is built piece by piece (piece-houses.js)
  if (NEAR_REVIEW) HOUSE_HOOKS.extra = items => { const temple = nearTemple(items); return temple ? [...items, temple] : items; };
}
// A batch of close-up houses holds every house of its kind in a wide tile of the map, and most of them are far from the
// camera. Only the ones near enough to show are handed to the graphics card: they are moved to the front of the batch
// (their places, colours and the map's own per-house numbers with them) and the batch is cut off after them. Done again
// when the camera has moved by SLACK, which the range allows for.
const SLACK = .25, last = new THREE.Vector3(1e9, 0, 0);
function keepSource(mesh) {
  const lists = [mesh.instanceMatrix, mesh.instanceColor, ...Object.values(mesh.geometry.attributes).filter(a => a.isInstancedBufferAttribute)].filter(Boolean);
  mesh.userData.nearSource = lists.map(attr => ({ attr, all: attr.array.slice(), size: attr.itemSize })); mesh.userData.nearAll = mesh.count; mesh.userData.nearEye = null;
}
function nearOnly(mesh, eye, reach) {
  const source = mesh.userData.nearSource, places = source[0].all, ox = mesh.position.x, oy = mesh.position.y, oz = mesh.position.z; let n = 0;
  for (let i = 0; i < mesh.userData.nearAll; i++) {
    if (Math.hypot(places[i * 16 + 12] + ox - eye.x, places[i * 16 + 13] + oy - eye.y, places[i * 16 + 14] + oz - eye.z) > reach) continue;
    if (narrow.size && narrow.has(spotKey(places[i * 16 + 12] + ox, places[i * 16 + 14] + oz))) continue;
    if (!sceneWeight(places[i * 16 + 12] + ox, places[i * 16 + 14] + oz)) continue; // (outside the close-up scenes: near-scenes.js)
    for (const { attr, all, size } of source) for (let j = 0; j < size; j++) attr.array[n * size + j] = all[i * size + j];
    n++;
  }
  for (const { attr } of source) attr.needsUpdate = true;
  mesh.count = n; return n;
}
// lens: false while something else holds the lens (the cozy pilot's town)
export function updateNearHouses(dist, lens = true) {
  NEAR_SWAP.uNearEye.value.copy(camera.position); NEAR_SWAP.uNearRange.value.set(NEAR.swap[0], NEAR.swap[1]);
  // a batch none of whose houses is near enough is not handed to the graphics card at all
  const moved = camera.position.distanceTo(last) > SLACK; if (moved) last.copy(camera.position);
  for (const m of fine) { const s = m.boundingSphere, near = !!s && camera.position.distanceTo(centre.copy(s.center).add(m.position)) - s.radius < NEAR.swap[1];
    if (near && (moved || !m.userData.nearEye)) { m.userData.nearEye = true; m.userData.nearCount = nearOnly(m, last, NEAR.swap[1] + SLACK + .05); }
    if (!near) m.userData.nearEye = null;
    m.visible = near && m.userData.nearCount > 0; }
  updatePieceHouses();
  shown = 1 - smooth(dist, NEAR.swap[0], NEAR.swap[1]);
  // (the model, art.js: one lens at every distance — the same tone curve, grade and focus band far and near)
  if (lens) { LENS.amount = ART.model ? 1 : (1 - smooth(dist, NEAR.lens[0], NEAR.lens[1])) * nearWeight(controls.target.x, controls.target.z); LENS.focus = Math.max(.05, dist); }
}

// ---------- review: a panel that carries the camera to each kind, near or far ----------
const NAMES = { farm: '农家', home: '住宅', town: '町家', kura: '土蔵', garden: '庭院', temple: '寺庙', grove: '神社', block: '公寓楼' };
const REACH = { farm: .5, home: .4, town: .4, kura: .35, garden: .35, shed: .3, temple: .75, grove: .42, block: .6 };
export function createNearReview() {
  const view = { type: 'farm', index: 0, close: true };
  function focus(type = view.type, close = view.close, index = 0, animate = true, turn = .5, tilt = 1.2, reach = REACH[type]) {
    const list = placed.get(type); if (!list?.length) return null; const it = list[index % list.length]; Object.assign(view, { type, close, index });
    const d = close ? reach : 4.5, target = new THREE.Vector3(it.x, SURF + (it.y ?? 0) + (close ? HOUSE_MODELS[type].body.boundingBox.max.y * .3 : 0), it.z);
    const position = target.clone().add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(d, close ? tilt : .9, (it.a ?? 0) + turn)));
    applyCameraPose({ position: position.toArray(), target: target.toArray(), fov: camera.fov }, { animate, duration: 1.4, swoop: false }); return it;
  }
  const panel = document.createElement('div'); panel.id = 'near-house-review';
  panel.innerHTML = `<span>长冈 · 近景房屋试点</span>${Object.entries(NAMES).map(([t, n]) => `<button data-type="${t}">${n}</button>`).join('')}<button data-close="1">贴近</button><button data-close="0">拉远</button><small></small>`;
  const style = document.createElement('style');
  style.textContent = '#near-house-review{position:fixed;z-index:110;top:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:6px;padding:7px 10px;border:1px solid #fff9;border-radius:12px;background:#fffdf0ed;box-shadow:0 4px 18px #2b3a4a2e;font:13px var(--body,sans-serif);color:#2b3a4a}#near-house-review button{border:0;border-radius:8px;padding:5px 9px;background:#e9efe2;color:inherit;font:inherit;cursor:pointer}#near-house-review button:hover{background:#d9e6cc}#near-house-review small{opacity:.7;min-width:9em}';
  document.head.append(style); document.body.append(panel);
  const status = panel.querySelector('small');
  panel.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.type) focus(b.dataset.type, view.close, b.dataset.type === view.type ? view.index + 1 : 0); else focus(view.type, b.dataset.close === '1', view.index); });
  return {
    focus, site: NEAR_SITE, placed, meshes: { fine },
    update() { const d = camera.position.distanceTo(controls.target); status.textContent = shown > .99 ? '精细模型' : shown < .01 ? '地图原样' : '过渡中'; return d; },
    report: () => ({ pieces: pieceReport(), counts: Object.fromEntries([...placed].map(([t, l]) => [t, l.length])), triangles: Object.fromEntries([...Object.entries(NEAR_MODELS), ...NEAR_VARIANTS.farm.slice(1).map((parts, i) => ['farm' + (i + 1), parts])].map(([t, parts]) => [t, parts.reduce((n, p) => n + p.geometry.attributes.position.count / 3, 0)])), shown, lens: LENS.amount })
  };
}
