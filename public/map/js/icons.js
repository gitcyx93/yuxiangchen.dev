// Model pictures use the target season's settled appearance, even while the map is changing.
// Visible pins are prepared first; hidden pins fill in after the first frame. Four appearance sets are reused.
import { ART } from './art.js';
import { glyph, placeGlyph } from './glyphs.js';
import { LITE } from './quality.js';
import * as THREE from 'three';
import { CanvasTarget } from 'three/webgpu';
import { renderer } from './scene.js';
import { SPOTS } from './data.js';
import { S, emit } from './state.js';
import { palette, withSeasonAppearance } from './seasons.js';
import { SHRINK } from './fade.js';
import { waterUniforms } from './water.js';
import { waterPortrait } from './sights/water.js';

const SHOT = 256, OUT = 112, CACHE_LIMIT = 4; // render big, then scale down for smooth edges
const stage = new THREE.Scene();
stage.add(new THREE.HemisphereLight(0xffffff, 0xa8c4d4, 1.05 * Math.PI));
const key = new THREE.DirectionalLight(0xfff3e0, .9 * Math.PI); key.position.set(3, 6, 4); stage.add(key);
const cam = new THREE.PerspectiveCamera(26, 1, .05, 200); cam.layers.enableAll(); // a place's picture shows it even while the far view leaves it out (far-layers.js)
const target = new THREE.WebGLRenderTarget(SHOT, SHOT); target.texture.colorSpace = THREE.SRGBColorSpace;
let photoCanvas;
const VIEW = new THREE.Vector3(.62, .58, 1).normalize();
const cache = new Map();
let active = null, workStarted = false, work = null;
const appearance = () => palette + ':' + S.season;

// Keep poses and material references, not geometry copies. Animation and fade may change both before an idle shot.
function poseOf(model) {
  const nodes = [], materials = new Map();
  model.traverse(o => {
    nodes.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone(), o.visible, o.material]);
    if (o.material) for (const m of [o.material].flat()) materials.set(m, [m.opacity, m.userData.fade?.value]);
  });
  return { nodes, materials };
}
function putPose({ nodes, materials }) {
  for (const [o, p, q, s, visible, material] of nodes) {
    o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); o.visible = visible;
    if (material) o.material = material;
  }
  putMaterials(materials);
}
function putMaterials(materials) {
  for (const [m, [opacity, fade]] of materials) { m.opacity = opacity; if (m.userData.fade) m.userData.fade.value = fade; }
}
const uniformState = () => [...Object.values(waterUniforms()), SHRINK].map(u =>
  [u, u.value?.clone ? u.value.clone() : ArrayBuffer.isView(u.value) ? u.value.slice() : u.value]);
function putUniforms(values) {
  for (const [u, value] of values) {
    if (u.value?.copy) u.value.copy(value); else if (ArrayBuffer.isView(u.value)) u.value.set(value); else u.value = value;
  }
}

function batch() {
  const id = appearance();
  if (active?.id === id) return active;
  if (work !== null) { if (globalThis.cancelIdleCallback) cancelIdleCallback(work); else clearTimeout(work); work = null; }
  let b = cache.get(id);
  if (!b) {
    const order = { S: 0, A: 1, B: 2 }; // the most important places' pictures first
    const ordered = SPOTS.filter(s => s.model).slice().sort((a, b) => (order[a.tier] ?? 2) - (order[b.tier] ?? 2));
    b = { id, images: new Map(), pending: new Map(ordered.map(s => [s, poseOf(s.model)])), uniforms: uniformState() };
  }
  cache.delete(id); cache.set(id, b);
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
  active = b;
  SPOTS.forEach(s => s.icon = b.images.get(s) || null);
  return b;
}

// photograph one place's model into a w×h picture, rendered at k× and scaled down for smooth edges;
// `fit` is how far the camera stands back (smaller = the model fills more); `m` is what stands for the place
function photo(s, w, h, k, fit, m = s.model) {
  const W = Math.round(w * k), H = Math.round(h * k);
  const canvasBefore = renderer.isWebGPURenderer ? renderer.getCanvasTarget() : null;
  const before = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  const face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
  const home = m.parent, index = home?.children.indexOf(m);
  const pos = m.position.clone(), scale = m.scale.clone(), visible = m.visible, fades = new Map();
  const moved = m.children.filter(c => c.userData.home).map(c => [c, c.position.clone(), c.scale.clone(), c.rotation.y]);
  // A place that has given way has both its forms switched off piece by piece: its picture is of the far one. (Without
  // this, a card opened on a hidden place kept an empty picture.)
  const { meshes = [], far = [] } = m === s.model && s.near || {}, off = [...meshes, ...far].some(o => o.visible) ? [] : far;
  m.traverse(o => { for (const mat of [o.material].flat()) if (mat?.userData.fade) fades.set(mat.userData.fade, mat.userData.fade.value); });
  try {
    renderer.setClearColor(0x000000, 0);
    if (target.width !== W || target.height !== H) target.setSize(W, H);
    cam.aspect = w / h; cam.updateProjectionMatrix();
    // Photograph hidden/fading landmarks whole, without cloning their materials.
    m.visible = true; off.forEach(o => { o.visible = true; }); for (const u of fades.keys()) u.value = 1;
    for (const [c] of moved) { const hm = c.userData.home; c.position.copy(hm.p); c.scale.setScalar(hm.s); c.rotation.y = hm.r; }
    stage.add(m); m.position.set(0, 0, 0); m.scale.setScalar(1); m.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    cam.position.copy(c).addScaledVector(VIEW, r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * fit); cam.lookAt(c);
    let big;
    if (canvasBefore) {
      photoCanvas ||= new CanvasTarget(document.createElement('canvas'));
      photoCanvas.setSize(W, H, false);
      renderer.setRenderTarget(null); renderer.setCanvasTarget(photoCanvas);
      renderer.clear(); renderer.render(stage, cam);
      big = photoCanvas.domElement;
    } else {
      renderer.setRenderTarget(target); renderer.clear(); renderer.render(stage, cam);
      const px = new Uint8Array(W * H * 4); renderer.readRenderTargetPixels(target, 0, 0, W, H, px);
      big = document.createElement('canvas'); big.width = W; big.height = H;
      const bg = big.getContext('2d'), img = bg.createImageData(W, H);
      for (let y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
      bg.putImageData(img, 0, 0);
    }
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const og = out.getContext('2d'); og.imageSmoothingQuality = 'high'; og.drawImage(big, 0, 0, w, h);
    return out.toDataURL('image/png');
  } finally {
    if (home) { home.add(m); home.children.splice(home.children.indexOf(m), 1); home.children.splice(index, 0, m); }
    else stage.remove(m);
    m.position.copy(pos); m.scale.copy(scale); m.visible = visible; off.forEach(o => { o.visible = false; });
    for (const [c, p, sc, ry] of moved) { c.position.copy(p); c.scale.copy(sc); c.rotation.y = ry; }
    for (const [u, value] of fades) u.value = value;
    m.updateMatrixWorld(true);
    // Restoring the render target also restores its viewport and scissor state.
    if (canvasBefore) renderer.setCanvasTarget(canvasBefore);
    renderer.setRenderTarget(before, face, level); renderer.setClearColor(clear, alpha);
  }
}

// the card's big picture: the same model, wider and larger (ui-v2, user 11-06); kept until the season look changes
let heroFor = null;
export function heroOf(s) {
  if (LITE || !s.model) return null;
  const id = appearance();
  if (heroFor !== id) { SPOTS.forEach(x => x.hero = null); heroFor = id; }
  // (a portrait is long and flat: the camera comes nearer, or its pebbles are lost)
  if (!s.hero) { const own = waterPortrait(s.id); s.hero = withSeasonAppearance(() => photo(s, 680, 340, 2, own ? .54 : .8, own || s.model)); }
  return s.hero;
}

function fill(s, b) {
  if (b !== active || b.id !== appearance() || b.images.has(s)) return;
  const current = poseOf(s.model), pose = b.pending.get(s) || current, water = uniformState();
  const materials = new Map([...pose.materials.keys(), ...current.materials.keys()].map(mat => [mat, [mat.opacity, mat.userData.fade?.value]]));
  let url;
  try {
    putPose(pose); putUniforms(b.uniforms);
    url = withSeasonAppearance(() => photo(s, OUT, OUT, SHOT / OUT, .68));
  } finally {
    putPose(current); putMaterials(materials); putUniforms(water); s.model.updateMatrixWorld(true);
  }
  // Cache only a successful capture; a failed pin stays retryable and does not damage the scene.
  b.pending.delete(s); b.images.set(s, url); s.icon = url;
  emit('icon', s);
}
function schedule() {
  if (!workStarted || work !== null || !active?.pending.size) return;
  const b = active;
  const next = deadline => {
    if (b !== active || b.id !== appearance()) return;
    work = null;
    if (!deadline || deadline.didTimeout || deadline.timeRemaining() > 4) {
      const s = b.pending.keys().next().value;
      if (s) try { fill(s, b); } catch (e) { b.pending.delete(s); console.warn('place icon', s.id, e); }
    }
    schedule();
  };
  work = globalThis.requestIdleCallback ? requestIdleCallback(next, { timeout: 100 }) : setTimeout(() => next(null), 32);
}

// a picture of any model in the pins' own way (trip-mode.js: the trip's places that are not places of the map)
export function pictureOf(model) { return LITE ? null : withSeasonAppearance(() => photo({ model }, OUT, OUT, SHOT / OUT, .68)); }
export function startIconWork() { workStarted = true; schedule(); }
// On a plain visit the pins' pictures are not taken while the map is still loading (they are hidden during the
// opening flight anyway): pins start with their emoji and get their picture once the work above has begun.
let waitForWork = false;
export function iconsAfterStart(on) { waitForWork = on; }

// Cards and visible pins require their picture now; other pins can use the existing emoji fallback.
export function icon(s, cls, required = true) {
  if (LITE) return `<span class="${cls}">${s.emoji}</span>`;
  // (the model art: a flat picture of the kind of place, glyphs.js placeGlyph — no photograph of the model is taken for a pin)
  if (ART.model && cls === 'em') return `<span class="${cls} flat">${glyph(placeGlyph(s))}</span>`;
  const b = batch();
  if (required && !(waitForWork && !workStarted) && !b.images.has(s) && s.model) fill(s, b);
  schedule();
  const url = b.images.get(s);
  return url ? `<span class="${cls} ic"><img src="${url}" alt=""></span>` : `<span class="${cls}">${s.emoji}</span>`;
}
