// Opt-in near-view experiment. The existing county map remains the only world and renderer.
// Activate with ?review=walk. This does not modify the published map interaction.
import * as THREE from 'three';
import { scene, camera, controls, renderer, SURF } from './scene.js';
import { SPOTS } from './data.js';
import { heightAtXZ } from './relief.js';
import { stopCameraMotion } from './camera.js';
import { setFade } from './fade.js';
import { S } from './state.js';
import { seasonPalette, seasonWeights, mixSeasonColour } from './season-blend.js';

const SMOOTH = u => { u = THREE.MathUtils.clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const PI = Math.PI;
const C = (hex, extra = {}) => new THREE.MeshStandardMaterial({ color: hex, roughness: .88, ...extra });

export function createWalkPilot() {
  const spot = SPOTS.find(s => s.id === 'yahiko');
  if (!spot?.model) throw new Error('Yahiko landmark is not ready');
  const origin = spot.model.position.clone();
  origin.y = spot.ground;
  const detail = new THREE.Group(); detail.name = 'pilot:walk:real-map-near-detail';
  detail.position.copy(origin); scene.add(detail);
  detail.visible = false;
  const ownedMaterials = [];
  function mat(hex, options) { const m = C(hex, options); m.transparent = true; ownedMaterials.push(m); return m; }
  function seasonal(hex, swatches) {
    const m = mat(hex); const p = seasonPalette(m, swatches);
    mixSeasonColour(m.color, p, seasonWeights);
    return m;
  }
  const stone = mat(0xc8bfae), gravel = mat(0xd9d0bf), wood = mat(0x79533a), woodDark = mat(0x493b34);
  const red = mat(0xc9473b), ink = mat(0x344349), cream = mat(0xe9dfc9);
  const roof = seasonal(0x5d9f8c, [0x5e9f86, 0x579a7d, 0x648b7d, 0x77979e]);
  const evergreen = seasonal(0x315e46, [0x3c7153, 0x2d6348, 0x315f44, 0x426457]);
  const leaves = seasonal(0xbe7345, [0x8dbb75, 0x538b50, 0xce7b43, 0xb7aea0]);

  function mesh(g, m, x = 0, y = 0, z = 0, parent = detail) {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true;
    o.receiveShadow = true; parent.add(o); return o;
  }
  function box(w, h, d, m, x, y, z, parent) { return mesh(new THREE.BoxGeometry(w, h, d), m, x, y + h * .5, z, parent); }
  function cyl(rt, rb, h, m, x, y, z, sides = 10, parent) { return mesh(new THREE.CylinderGeometry(rt, rb, h, sides), m, x, y + h * .5, z, parent); }
  function ball(r, m, x, y, z, parent) { return mesh(new THREE.IcosahedronGeometry(r, 1), m, x, y, z, parent); }
  function ground(x, z) { return SURF + heightAtXZ(origin.x + x, origin.z + z) - origin.y; }
  function rootAt(x, z) { const g = new THREE.Group(); g.position.set(x, ground(x, z), z); detail.add(g); return g; }

  // The existing map's landmark anchors the replacement. The approach points and forest are
  // local details on its actual map coordinate; the map beyond the patch remains unchanged.
  function hall(w, d, z, ridge, rear = false) {
    const g = rootAt(0, z);
    box(w + .22, .055, d + .25, stone, 0, .01, 0, g);
    box(w, .36, d, wood, 0, .07, 0, g);
    for (let x = -w * .43; x <= w * .45; x += w / 5) {
      cyl(.021, .025, .34, woodDark, x, .09, d * .47, 8, g);
      if (!rear) box(.03, .23, .008, cream, x + .012, .13, d * .52, g);
    }
    const slope = Math.hypot(w * .5 + .14, ridge);
    const angle = Math.atan2(ridge, w * .5 + .14);
    for (const side of [-1, 1]) {
      const m = box(slope, .065, d + .23, roof, side * (w * .5 + .14) * .5, .47 + ridge * .5, 0, g);
      m.rotation.z = side === -1 ? -angle : angle;
      // Fine copper tile seams follow the roof surface in the same material.
      for (let i = -4; i <= 4; i++) {
        const u = i / 5, tx = side * (w * .5 + .14) * .5, tz = u * (d + .15) / 2;
        const seam = box(slope, .006, .009, ink, tx, .513 + ridge * .5, tz, g);
        seam.rotation.z = m.rotation.z;
        seam.material = roof;
      }
    }
    box(.058, .05, d + .3, ink, 0, .48 + ridge, 0, g);
    box(w + .08, .045, .12, woodDark, 0, .42, d * .58, g);
    return g;
  }
  hall(1.32, .76, -.34, .37);
  hall(.84, .55, -1.05, .27, true);
  // Main torii; the prototype uses the existing landmark's architectural direction.
  const torii = rootAt(0, .84);
  for (const x of [-.51, .51]) {
    cyl(.067, .082, 1.0, red, x, 0, 0, 12, torii);
    cyl(.1, .105, .055, ink, x, 0, 0, 12, torii);
  }
  box(1.4, .12, .14, red, 0, .91, 0, torii);
  box(1.53, .052, .18, ink, 0, 1.04, 0, torii);
  box(1.2, .063, .10, red, 0, .74, 0, torii);
  box(.14, .22, .03, ink, 0, .75, .088, torii);

  // Individual path stones follow the actual terrain height, rather than replacing it with an island.
  for (let i = 0; i < 23; i++) {
    const z = .2 + i * .14;
    for (let j = -1; j <= 1; j++) {
      const x = j * .125 + Math.sin(i * 1.83 + j) * .008;
      box(.116, .012 + .005 * (i % 3), .135, i % 5 ? stone : gravel, x, ground(x, z) + .004, z);
    }
  }
  for (const x of [-.65, .65]) for (const z of [.42, 1.18, 1.92]) {
    const g = rootAt(x, z);
    box(.14, .065, .14, stone, 0, .008, 0, g);
    cyl(.031, .042, .32, stone, 0, .06, 0, 8, g);
    box(.17, .12, .17, stone, 0, .36, 0, g);
    mesh(new THREE.ConeGeometry(.16, .14, 4), ink, 0, .57, 0, g).rotation.y = PI / 4;
  }
  // Cedar and broad-leaf canopy: depth, silhouettes and roots, rather than flat cards.
  for (let i = 0; i < 28; i++) {
    const left = i % 2 ? 1 : -1;
    const z = -2.55 + i * .20 + .17 * Math.sin(i * 3.11);
    const x = left * (.83 + .27 * (i % 4)) + .13 * Math.cos(i * 1.71);
    const g = rootAt(x, z);
    const ht = 1.1 + .8 * ((Math.sin(i * 2.17) + 1) * .5);
    const broad = i % 5 === 0;
    cyl(.045, .075, ht * .78, wood, 0, 0, 0, 7, g);
    if (broad) {
      for (let t = 0; t < 5; t++) {
        const a = t * 2.4, r = .17 + .12 * (t % 2);
        const b = ball(.26 + .05 * ((i + t) % 3), leaves, Math.cos(a) * r, ht * (.7 + t * .035), Math.sin(a) * r, g);
        b.scale.set(1.1, .8, 1.0);
      }
    } else for (let t = 0; t < 5; t++) {
      const r = (.42 - t * .06) * (ht / 1.6);
      mesh(new THREE.ConeGeometry(r, .4, 7), evergreen, 0, ht * (.38 + .13 * t), 0, g);
    }
  }
  // A small avatar appears only when the follow camera is selected.
  const avatar = new THREE.Group(); detail.add(avatar);
  const coat = mat(0x3d6572), skin = mat(0xe5b58b), trousers = mat(0x3e4855);
  box(.18, .22, .105, coat, 0, .18, 0, avatar);
  ball(.089, skin, 0, .46, -.01, avatar);
  for (const side of [-1, 1]) {
    box(.075, .18, .085, trousers, side * .048, .02, 0, avatar);
    box(.07, .19, .075, coat, side * .12, .18, 0, avatar);
  }
  avatar.visible = false;
  // Detail group shares the map renderer, fog, season lighting and moving sun.
  const animMaterials = [...new Set(ownedMaterials)];
  function setOpacity(alpha) {
    detail.visible = alpha > .001;
    for (const m of animMaterials) { m.opacity = alpha; m.depthWrite = alpha > .98; }
  }
  setOpacity(0);

  // Dev-only controls, never part of the normal map UI.
  const root = document.createElement('div'); root.id = 'yahiko-walk-control';
  root.innerHTML = '<button data-action="enter">弥彦 · 从大地图走进去</button><button data-action="perspective" hidden>第三人称</button><button data-action="leave" hidden>返回大地图</button><small>WASD / 方向键移动 · 拖动转向 · Esc 返回</small>';
  const style = document.createElement('style'); style.textContent = `
    #yahiko-walk-control{position:fixed;z-index:75;left:50%;top:10px;transform:translateX(-50%);display:flex;align-items:center;gap:6px;background:#fffdf0e8;padding:6px;border-radius:14px;box-shadow:0 4px 20px #2333;font:13px system-ui;color:#34443e}
    #yahiko-walk-control button{background:#345a4c;color:white;border:0;border-radius:8px;padding:8px 12px;font:inherit;cursor:pointer}
    #yahiko-walk-control small{font:10px system-ui;color:#5c6a63;white-space:nowrap}
    body.yahiko-walk #labels,body.yahiko-walk .nav,body.yahiko-walk .tools,body.yahiko-walk #card{visibility:hidden !important}
    @media(max-width:650px){#yahiko-walk-control{top:60px;max-width:95%;flex-wrap:wrap;justify-content:center}#yahiko-walk-control small{display:none}}
  `;
  document.head.append(style); document.body.append(root);
  const enterButton = root.querySelector('[data-action="enter"]');
  const leaveButton = root.querySelector('[data-action="leave"]');
  const modeButton = root.querySelector('[data-action="perspective"]');
  const setUI = inside => {
    enterButton.hidden = inside; leaveButton.hidden = !inside; modeButton.hidden = !inside;
    document.body.classList.toggle('yahiko-walk', inside);
  };
  let stage = 'off', progress = 0, saved = null, eye = new THREE.Vector3(), yaw = 0, pitch = -.06;
  let perspective = 'first', alpha = 0, dragging = false, pointer = [0, 0];
  const pressed = new Set();
  const frameFrom = () => ({ pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov });
  const startEye = new THREE.Vector3(origin.x + .12, origin.y + ground(.12, 2.5) + .27, origin.z + 2.5);
  function lookFrom(e) {
    return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  }
  function pose(e = eye) {
    const dir = lookFrom();
    const back = perspective === 'third' ? -.5 : 0;
    const cam = e.clone().addScaledVector(dir, back);
    if (back) cam.y += .22;
    return { pos: cam, target: cam.clone().add(dir), fov: perspective === 'third' ? 50 : 54 };
  }
  function apply(p) {
    camera.position.copy(p.pos); controls.target.copy(p.target); controls.update();
    if (Math.abs(camera.fov - p.fov) > .05) { camera.fov = p.fov; camera.updateProjectionMatrix(); }
  }
  function blend(a, b, u) {
    const k = SMOOTH(u);
    apply({ pos: a.pos.clone().lerp(b.pos, k), target: a.target.clone().lerp(b.target, k), fov: THREE.MathUtils.lerp(a.fov, b.fov, k) });
  }
  function enter() {
    if (stage !== 'off') return;
    stopCameraMotion(); saved = frameFrom();
    eye.copy(startEye);
    // The main map's low torii faces south; this starts south of it, facing the worship hall.
    yaw = 0; pitch = -.035; perspective = 'first'; modeButton.textContent = '第三人称';
    stage = 'entering'; progress = 0; setUI(true); setOpacity(0);
  }
  function leave() {
    if (stage === 'off' || stage === 'leaving') return;
    saved ??= frameFrom();
    stage = 'leaving'; progress = 0;
    leaveFrom = frameFrom();
    pressed.clear();
  }
  let leaveFrom = null;
  function update(dt) {
    if (stage === 'off') return 9;
    if (stage === 'entering') {
      progress += dt / 2.6;
      blend(saved, pose(startEye), progress);
      alpha = SMOOTH((progress - .25) / .6);
      if (progress >= 1) { stage = 'walking'; eye.copy(startEye); }
    } else if (stage === 'leaving') {
      progress += dt / 2.1;
      blend(leaveFrom, saved, progress);
      alpha = 1 - SMOOTH(progress);
      if (progress >= 1) {
        stage = 'off'; alpha = 0; setFade(spot.model, spot._fv ?? 1); setUI(false); camera.near = .5;
      }
    } else {
      const x = (pressed.has('d') || pressed.has('arrowright') ? 1 : 0) - (pressed.has('a') || pressed.has('arrowleft') ? 1 : 0);
      const z = (pressed.has('w') || pressed.has('arrowup') ? 1 : 0) - (pressed.has('s') || pressed.has('arrowdown') ? 1 : 0);
      if (x || z) {
        const inv = 1 / Math.hypot(x, z), step = Math.min(.045, dt * .65);
        eye.x += (x * Math.cos(yaw) + z * Math.sin(yaw)) * inv * step;
        eye.z += (x * Math.sin(yaw) - z * Math.cos(yaw)) * inv * step;
        const dx = eye.x - origin.x, dz = eye.z - origin.z;
        if (Math.hypot(dx, dz) > 3.2) { const theta = Math.atan2(dz, dx); eye.x = origin.x + Math.cos(theta) * 3.2; eye.z = origin.z + Math.sin(theta) * 3.2; }
        if (eye.z - origin.z < .04 && Math.abs(eye.x - origin.x) < .76) eye.z = origin.z + .04; // temple facade
      }
      eye.y += (origin.y + ground(eye.x - origin.x, eye.z - origin.z) + .27 - eye.y) * Math.min(1, dt * 10);
      apply(pose()); alpha = 1;
    }
    avatar.visible = stage === 'walking' && perspective === 'third';
    avatar.position.set(eye.x - origin.x, eye.y - origin.y - .27, eye.z - origin.z);
    avatar.rotation.y = -yaw;
    setOpacity(alpha);
    // Keep distant map LOD and haze in a usable range as the foreground camera gets close.
    return Math.max(9, camera.position.distanceTo(controls.target));
  }
  function afterMapUpdate() {
    if (stage === 'off') return;
    setFade(spot.model, (spot._fv ?? 1) * (1 - alpha));
    if (camera.near !== .012) { camera.near = .012; camera.updateProjectionMatrix(); }
    scene.fog.near = 8; scene.fog.far = Math.max(scene.fog.far, 85);
  }
  enterButton.onclick = enter;
  leaveButton.onclick = leave;
  modeButton.onclick = () => { perspective = perspective === 'first' ? 'third' : 'first'; modeButton.textContent = perspective === 'first' ? '第三人称' : '第一人称'; };
  const isActive = () => stage !== 'off';
  window.addEventListener('keydown', e => {
    if (!isActive()) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') leave();
    if ('wasd'.includes(k) || k.startsWith('arrow')) { pressed.add(k); e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('keyup', e => { pressed.delete(e.key.toLowerCase()); }, true);
  window.addEventListener('blur', () => pressed.clear());
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', e => {
    if (!isActive()) return;
    e.preventDefault(); e.stopImmediatePropagation(); dragging = true; pointer = [e.clientX, e.clientY]; canvas.setPointerCapture?.(e.pointerId);
  }, true);
  window.addEventListener('pointermove', e => {
    if (!dragging || !isActive()) return;
    e.stopImmediatePropagation(); e.preventDefault();
    yaw += (e.clientX - pointer[0]) * .004;
    pitch = THREE.MathUtils.clamp(pitch - (e.clientY - pointer[1]) * .003, -.75, .65);
    pointer = [e.clientX, e.clientY];
  }, true);
  window.addEventListener('pointerup', e => { if (!dragging) return; dragging = false; e.stopImmediatePropagation(); }, true);
  canvas.addEventListener('wheel', e => { if (isActive()) { e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false });
  // Keep this review inspectable by agents without affecting the normal map API.
  return { isActive, enter, leave, update, afterMapUpdate, get landmark() { return spot.model; }, get detail() { return detail; }, get stage() { return stage; } };
}