// A small native-backend review surface for the exact migrated map materials.
// It deliberately does not import scene/world: doing so would create the map's
// still-required legacy renderer and could disguise what this page is testing.
import * as THREE from 'three';
import { createRenderer } from './renderer-backend.js';
import { createSkyDome, createSkyBackdrop, skyBackdropUniforms } from './sky-dome.js';
import { createDotParticles, createSeaLightParticles, createStarParticles } from './particle-nodes.js';

const params = new URLSearchParams(location.search), requested = params.get('backend') || 'webgpu';
const status = document.getElementById('status'), reportElement = document.getElementById('report');
const backendSelect = document.getElementById('backend'), presetSelect = document.getElementById('preset');
backendSelect.value = requested;
backendSelect.addEventListener('change', () => {
  const url = new URL(location.href); url.searchParams.set('backend', backendSelect.value); location.assign(url);
});
if (globalThis.NIIGATA_BUILD?.preview) document.getElementById('map-link').href = './index.html';

let renderer, disposed = false;
const owned = new Set();
function dispose() {
  if (disposed) return; disposed = true;
  renderer?.setAnimationLoop(null);
  for (const item of owned) item.dispose();
  renderer?.dispose(); renderer?.domElement.remove();
}
addEventListener('pagehide', dispose, { once: true });
try {
  const created = await createRenderer({ backend: requested, antialias: true, alpha: false });
  renderer = created.renderer;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.08;
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, .1, 150);
  camera.position.set(0, 2, 10); camera.lookAt(0, 3, 0); camera.updateMatrixWorld();
  const sky = createSkyDome(), backdrop = createSkyBackdrop(skyBackdropUniforms());
  for (const entry of [sky, backdrop]) {
    entry.mesh.position.copy(camera.position); entry.mesh.scale.setScalar(80); entry.mesh.visible = true;
    scene.add(entry.mesh); owned.add(entry.mesh.material); owned.add(entry.mesh.geometry);
  }
  backdrop.uniforms.uAmount.value = 1;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshBasicMaterial({ color: 0x214353 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -2; scene.add(ground);
  owned.add(ground.geometry); owned.add(ground.material);

  let seed = 731;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  const positions = (n, make) => Float32Array.from(Array.from({ length: n }, (_, i) => make(i)).flat());
  const dotPixels = new Uint8Array(32 * 32 * 4);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const r = Math.hypot(x - 15.5, y - 15.5) / 15.5, i = (y * 32 + x) * 4;
    dotPixels.set([255, 255, 255, Math.round(255 * (1 - THREE.MathUtils.smoothstep(r, .3, 1)))], i);
  }
  const dot = new THREE.DataTexture(dotPixels, 32, 32); dot.magFilter = dot.minFilter = THREE.LinearFilter;
  dot.needsUpdate = true; owned.add(dot);
  const snowPositions = positions(500, () => [(random() - .5) * 24, random() * 16 - 2, random() * -22 + 7]);
  const snow = createDotParticles({ positions: snowPositions, map: dot, size: .1 });
  const sea = createSeaLightParticles({
    positions: positions(80, () => [(random() - .5) * 50, -1.85, -random() * 45 - 6]),
    looks: positions(80, () => [.7 + .6 * random(), random() * Math.PI * 2, .5 + random()])
  });
  const stars = createStarParticles({
    positions: positions(260, () => [(random() - .5) * 90, random() * 55 + 3, -random() * 40 - 18]),
    looks: positions(260, () => [random() > .92 ? 11 : 3 + random() * 3, random() * Math.PI * 2, .5 + random()]),
    colors: positions(260, () => [.8 + random() * .2, .85 + random() * .15, 1])
  });
  const sparks = createDotParticles({ positions: new Float32Array(160 * 3), map: dot, size: .12, color: 0xffca79,
    blending: THREE.AdditiveBlending });
  const directions = positions(160, () => new THREE.Vector3(random() - .5, random() - .5, random() - .5).normalize().multiplyScalar(1 + random() * .5).toArray());
  for (const item of [snow, sea, stars, sparks]) {
    item.name = 'migration:' + (item === snow ? 'snow' : item === sea ? 'sea-lights' : item === stars ? 'stars' : 'fireworks');
    scene.add(item); owned.add(item.material); owned.add(item.geometry);
  }
  function preset(value) {
    if (!['dusk', 'night', 'winter', 'fireworks'].includes(value)) value = 'dusk';
    presetSelect.value = value;
    const night = value === 'night' || value === 'fireworks';
    scene.background = new THREE.Color(night ? 0x142d52 : value === 'winter' ? 0xc2d6e1 : 0xd6a58b);
    backdrop.uniforms.uTop.value.set(night ? 0x142d52 : value === 'winter' ? 0x7191ad : 0x6686b2);
    backdrop.uniforms.uHorizon.value.set(night ? 0x405477 : value === 'winter' ? 0xcadce2 : 0xf6bea4);
    backdrop.uniforms.uSunDir.value.set(.45, .14, -1).normalize();
    backdrop.uniforms.uSunGlow.value.setRGB(1, .7, .4);
    backdrop.uniforms.uClouds.value = night ? .25 : .8;
    const u = sky.uniforms;
    u.uSunDir.value.copy(backdrop.uniforms.uSunDir.value);
    u.uSunColour.value.setRGB(1, .8, .56); u.uSunGlow.value.setRGB(1, .5, .2);
    u.uSun.value = value === 'dusk' ? 1 : 0; u.uSunSize.value = .045;
    u.uHorizon.value.setRGB(...(value === 'dusk' ? [.17, .055, .015] : [0, 0, 0]));
    u.uHorizonDir.value.set(1, -1).normalize();
    u.uMoonDir.value.set(.35, .35, -1).normalize(); u.uMoonLight.value.set(-.2, .4, 1).normalize();
    u.uMoon.value = night ? 1 : 0; u.uMoonSize.value = .035;
    u.uEarthshine.value = .18; u.uMoonHalo.value = night ? .4 : 0;
    ground.material.color.set(night ? 0x102b40 : value === 'winter' ? 0xc0d1d9 : 0x385665);
    snow.visible = value === 'winter'; sea.visible = night; stars.visible = night; sparks.visible = value === 'fireworks';
    return value;
  }
  preset(params.get('preset'));
  presetSelect.addEventListener('change', () => preset(presetSelect.value));
  const amount = document.getElementById('amount');
  function renderOnce(time = 0) {
    const strength = Number(amount.value), t = time / 1000;
    snow.material.opacity = strength;
    for (let i = 0; i < snowPositions.length; i += 3) {
      const n = i / 3;
      snowPositions[i + 1] = 14 - ((t * 2 + n * 1.731) % 16);
      snowPositions[i] = ((n * 17.13) % 24) - 12 + Math.sin(t + n) * .3;
    }
    snow.geometry.attributes.particlePosition.needsUpdate = true;
    sea.material.uniforms.uT.value = stars.material.uniforms.uT.value = t;
    sea.material.uniforms.uOn.value = stars.material.uniforms.uOpacity.value = strength;
    sea.material.uniforms.uScale.value = stars.material.uniforms.uScale.value = renderer.getPixelRatio();
    const age = (t % 2.8) / 2.8, p = sparks.geometry.attributes.particlePosition;
    sparks.material.opacity = (1 - age) * strength;
    for (let i = 0; i < p.array.length; i += 3) {
      p.array[i] = 3 + directions[i] * age * 5;
      p.array[i + 1] = 4 + directions[i + 1] * age * 5 - age * age * 2;
      p.array[i + 2] = -2 + directions[i + 2] * age * 5;
    }
    p.needsUpdate = true;
    renderer.render(scene, camera);
  }
  const onResize = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); };
  addEventListener('resize', onResize);
  renderer.setAnimationLoop(renderOnce);
  const details = { ...created.report, three: THREE.REVISION, scope: 'shared sky and particle materials; not the full map' };
  status.textContent = details.nativeWebGPU ? 'WebGPU · 已实际启用' : 'WebGL + TSL · 对照模式';
  reportElement.textContent = JSON.stringify(details, null, 2);
  if (renderer.backend?.device) {
    renderer.backend.device.addEventListener('uncapturederror', event => {
      status.classList.add('error'); status.textContent = 'WebGPU 绘制出错'; reportElement.textContent += '\n' + event.error.message;
    });
    renderer.backend.device.lost.then(info => {
      if (disposed || info.reason === 'destroyed') return;
      renderer.setAnimationLoop(null); status.classList.add('error'); status.textContent = '图形连接中断，请重新载入';
      reportElement.textContent += '\n' + info.message;
    });
  }
  window.niigataWebGPUCheck = { renderer, scene, camera, report: details, preset, renderOnce, dispose };
} catch (error) {
  dispose(); status.classList.add('error'); status.textContent = '未能启用所选后端';
  reportElement.textContent = [error.message, error.cause?.message].filter(Boolean).join('\n');
  reportElement.parentElement.open = true;
  window.niigataWebGPUCheck = { error: error.message, backend: requested };
}
