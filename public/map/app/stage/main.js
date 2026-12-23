// The asset stage: look at one asset of js/assets/ under the shared look, tune its params, check its cost.
// Everything is in the address (?asset=stones&cam=near&time=dusk&season=autumn&snow=0&seed=1&p.count=12), so a
// view can be shared and screenshotted the same way twice (tools/stage-shot.cjs). ?clean hides the panel.
// ?gpu draws with the map's WebGPU renderer and its node materials instead of WebGL (plain shadows, no stage contact
// shade): for materials written once for each, like the art lab's windows (lab-parts.js; ?packs=<folder>: their packs).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ASSETS, buildAsset, defaultParams, makeContext, makeLights, setLightTime, assetMaterial, LOOK, SEASONS } from '../../js/assets/index.js';
import { GPU, gpuRenderer } from './gpu.js';
import { labParts, loadLabPart } from './lab-parts.js';
import { LAB_SUN, paneLight, paneNight } from '../../js/assets/core/pane.js';

const q = new URLSearchParams(location.search);
const state = {
  asset: ASSETS.has(q.get('asset')) ? q.get('asset') : ASSETS.keys().next().value,
  cam: q.get('cam') || 'view',
  time: LOOK.light[q.get('time')] ? q.get('time') : 'morning',
  season: SEASONS.includes(q.get('season')) ? q.get('season') : 'summer',
  snow: Math.min(1, Math.max(0, +(q.get('snow') ?? 0) || 0)),
  seed: +(q.get('seed') ?? 1) || 1,
  params: {},
};
for (const [k, v] of q) if (k.startsWith('p.')) state.params[k.slice(2)] = +v;
if (q.has('clean')) document.body.classList.add('clean');

// Fixed camera positions (metres): the same views every time, for before / after comparisons.
const CAMS = {
  view: { label: '全景', pos: [7, 5.5, 8], at: [0, .3, 0] },
  near: { label: '近看', pos: [2.4, 1.2, 2.8], at: [0, .25, 0] },
  low: { label: '贴地', pos: [4.5, .5, 3.5], at: [0, .4, 0] },
  top: { label: '俯视', pos: [0, 12, .01], at: [0, 0, 0] },
};
const TIME_LABEL = { morning: '清晨', noon: '正午', dusk: '黄昏', night: '夜' };
const SEASON_LABEL = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };

const renderer = gpuRenderer ?? new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = GPU ? THREE.PCFShadowMap : THREE.BasicShadowMap; // raw depth for blocker search + filtered comparisons
renderer.toneMapping = THREE.AgXToneMapping;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, .05, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const snow = { value: state.snow };
const wind = { strength: { value: .65 }, direction: { value: new THREE.Vector2(.71, .71) }, time: { value: 0 } };

// The ground the asset stands on: a plain disc for now, until the ground asset exists; its edge fades into the
// sky's colour so the stage reads as a small model on a table.
function groundDisc(ctx) {
  const g = new THREE.CircleGeometry(9, 64).rotateX(-Math.PI / 2);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
  const mesh = new THREE.Mesh(g, assetMaterial(ctx, { roughness: 1, meadowGround: true })); mesh.receiveShadow = true; mesh.name = 'stage-ground';
  tintGround(mesh, ctx.look.colors.grass[ctx.season]);
  return mesh;
}

function tintGround(mesh, color) {
  const c = new THREE.Color(color), colors = mesh.geometry.attributes.color;
  for (let i = 0; i < colors.count; i++) colors.setXYZ(i, c.r, c.g, c.b);
  colors.needsUpdate = true;
}

// These belong to the stage, not to an asset. Keep the shadow map and ground geometry when tuning an asset.
const lights = makeLights(state.time);
if (GPU) { // (the stage's own shadows are WebGL shader text)
  const sun = new THREE.DirectionalLight(); sun.color.copy(lights.sun.color); sun.intensity = lights.sun.intensity; sun.position.copy(lights.sun.position);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.normalBias = .03; lights.sun = sun;
  lights.shadows = { slope: { value: 0 }, gi: { value: 0 }, prepare() {}, update() {}, rebuild(_, box) {
    const r = box.getBoundingSphere(new THREE.Sphere()).radius + 1; Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: .1, far: 80 }); sun.shadow.camera.updateProjectionMatrix(); } };
}
// the light in the art lab's windows, by the stage's own four times
const PANE_HOUR = { morning: [9, 0], noon: [12, 0], dusk: [18.5, .6], night: [20.5, 1] };
const panes = paneLight({ unit: { value: new THREE.Vector2(3.4 / LAB_SUN, 1.1) } });
function lightPanes() {
  const { sun, sky, background } = lights;
  panes.sunDir.value.copy(sun.position).normalize(); panes.sunColor.value.setFromColor(sun.color).multiplyScalar(sun.intensity);
  panes.skyLow.value.setFromColor(background); panes.skyTop.value.setFromColor(background).multiply(new THREE.Vector3(.45, .72, 1)); // (the stage's sky is one colour; the top of it bluer [est])
  panes.ground.value.setFromColor(sky.groundColor).multiplyScalar(sky.intensity * .3); paneNight(...PANE_HOUR[state.time], panes.night.value);
}
lightPanes();
scene.add(lights.sun, lights.sky);
scene.background = lights.background;
scene.fog = new THREE.Fog(lights.background, 14, 30);
renderer.toneMappingExposure = lights.exposure;
const ground = groundDisc(makeContext({ season: state.season, snow, wind }));
lights.shadows.prepare(ground.material);
scene.add(ground);

let built = null, assetDirty = false;
function queueRebuild() { assetDirty = true; }
function rebuild() {
  assetDirty = false;
  const newAsset = built?.object.name !== state.asset;
  const ctx = makeContext({ seed: state.seed, season: state.season, snow, wind, panes });
  if (built) {
    scene.remove(built.object);
    const owned = new Set();
    built.object.traverse(o => {
      if (o.isInstancedMesh) o.dispose(); // releases instanceMatrix / instanceColor on the GPU
      if (o.geometry) owned.add(o.geometry);
      for (const m of [o.material, o.customDepthMaterial].flat()) if (m) owned.add(m);
    });
    for (const resource of owned) resource.dispose(); // several silhouettes can share the same finish
  }
  built = buildAsset(state.asset, state.params, ctx);
  scene.add(built.object);
  const meadow = built.object.getObjectByName('grass')?.userData;
  ground.material.userData.fieldPaint.value.set(...(meadow?.fieldPaint ?? [0,0,0,0]));
  ground.material.userData.maxTuft = meadow?.maxTuft ?? 1;
  fitStage();
  if (newAsset) {
    ground.visible = !ASSETS.get(state.asset).ownGround;
    setCam(state.cam); cameraButtons();
  }
  showStats();
  writeAddress();
}

// The stage was laid out for things a few metres across. A house or a whole yard is larger: the ground, the cameras,
// and the fog grow together. The sun instead fits its shadow cameras to visible distances.
let fit = 1;
function fitStage() {
  const box = new THREE.Box3().setFromObject(built.object);
  lights.shadows.rebuild(built.object, box);
  const size = box.getSize(new THREE.Vector3()), k = Math.max(1, Math.hypot(size.x, size.z) / 7, size.y / 3.5);
  if (k === fit) return; fit = k;
  ground.scale.setScalar(k); scene.fog.near = 14 * k; scene.fog.far = 30 * k; camera.far = Math.max(camera.far, 120 * k); camera.updateProjectionMatrix();
}
function setCam(name) {
  const survey = ASSETS.get(state.asset).cameras, table = survey ?? CAMS, scale = survey ? 1 : fit;
  state.cam = Object.hasOwn(table, name) ? name : 'view'; const c = table[state.cam];
  camera.position.set(...c.pos).multiplyScalar(scale); controls.target.set(...c.at).multiplyScalar(scale); controls.update();
}

function writeAddress() {
  const p = new URLSearchParams({ asset: state.asset, cam: state.cam, time: state.time, season: state.season, snow: state.snow, seed: state.seed });
  for (const [k, v] of Object.entries(state.params)) p.set('p.' + k, v);
  if (document.body.classList.contains('clean')) p.set('clean', '');
  for (const k of ['gpu', 'packs']) if (q.has(k)) p.set(k, q.get(k));
  history.replaceState(null, '', '?' + p);
}

// ---- panel ----
const $ = id => document.getElementById(id);
function buttons(el, table, current, pick) {
  el.replaceChildren(...Object.entries(table).map(([k, label]) => {
    const b = document.createElement('button'); b.textContent = typeof label === 'string' ? label : label.label;
    b.classList.toggle('on', k === current());
    b.onclick = () => { pick(k); [...el.children].forEach(c => c.classList.toggle('on', c === b)); };
    return b;
  }));
}
function paramPanel() {
  const def = ASSETS.get(state.asset), values = { ...defaultParams(def), ...state.params };
  $('params').replaceChildren(...Object.entries(def.params).map(([k, p]) => {
    const l = document.createElement('label'), out = document.createElement('output'), input = document.createElement('input');
    Object.assign(input, { type: 'range', min: p.min, max: p.max, step: p.step, value: values[k] });
    out.value = values[k];
    input.oninput = () => { out.value = input.value; state.params[k] = +input.value; queueRebuild(); };
    l.append(p.label, out, input);
    return l;
  }));
}
function showStats() {
  const s = built.stats, el = $('stats');
  el.innerHTML = `三角形 <span class="${s.over ? 'over' : ''}">${s.triangles.toLocaleString()}</span> / 预算 ${s.budget.toLocaleString()}<br>绘制调用 ${s.drawCalls}<br>帧时间 <span id="ms">—</span>`;
}

$('asset').replaceChildren(...[...ASSETS.values()].map(d => new Option(d.label, d.name, false, d.name === state.asset)),
  ...labParts.filter(d => !ASSETS.has(d.name)).map(d => new Option(d.label, d.name)));
const pick = name => { state.asset = name; state.params = {}; paramPanel(); queueRebuild(); };
$('asset').onchange = e => { const name = e.target.value; if (ASSETS.has(name)) pick(name);
  else loadLabPart(name, q.get('packs')).then(() => { if ($('asset').value === name) pick(name); }); };
function cameraButtons() {
  buttons($('cams'), ASSETS.get(state.asset).cameras ?? CAMS, () => state.cam, k => { setCam(k); writeAddress(); });
}
buttons($('times'), TIME_LABEL, () => state.time, k => {
  state.time = k; setLightTime(lights, k); lightPanes();
  scene.fog.color.copy(lights.background); renderer.toneMappingExposure = lights.exposure;
  writeAddress();
});
buttons($('seasons'), SEASON_LABEL, () => state.season, k => {
  if (state.season === k) return;
  state.season = k; tintGround(ground, LOOK.colors.grass[k]); queueRebuild();
});
$('snow').value = state.snow; $('snowOut').value = state.snow;
$('snow').oninput = e => { state.snow = snow.value = +e.target.value; $('snowOut').value = e.target.value; writeAddress(); };
$('seed').value = state.seed; $('seedOut').value = state.seed;
$('seed').oninput = e => { state.seed = +e.target.value; $('seedOut').value = e.target.value; queueRebuild(); };

paramPanel(); rebuild();

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const clock = new THREE.Clock(); let avg = 16, last = performance.now();
let readyResolve; const ready = new Promise(r => { readyResolve = r; });
renderer.setAnimationLoop(() => {
  if (assetDirty) rebuild(); // Many input events can arrive before a frame; build only their final state.
  wind.time.value = clock.getElapsedTime();
  controls.update();
  lights.shadows.update(camera);
  renderer.render(scene, camera);
  const now = performance.now(); avg = avg * .95 + (now - last) * .05; last = now;
  const ms = document.getElementById('ms'); if (ms) ms.textContent = avg.toFixed(1) + ' ms';
  if (readyResolve) { readyResolve(); readyResolve = null; }
});
// For tools/stage-shot.cjs: resolves once the first frame is drawn.
globalThis.stage = { ready, state, setCam };
