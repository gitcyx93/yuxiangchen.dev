import { devError } from './dev-text.js';
// Thin map adapter: the storage and scenario modules also work without Three.js.
import * as THREE from 'three';
import { camera, controls, lonOf, latOf, renderer } from './scene.js';
import { S, emit } from './state.js';
import { PALETTES } from './palettes.js';
import { setSeason, setPalette, palette } from './seasons.js';
import { PAINT } from './ground.js';
import { ART } from './art.js';
import { cloudControls } from './cloud-cards.js';
import { CAMERA_NAV, applyCameraPose, setCameraMode, stopCameraMotion } from './camera.js';
import { DAY, setPresentationHour, getLightingMix, setLightingMix } from './daytime.js';
import { placeView } from './view-pose.js';
import { makeSceneRecipe } from './scene-recipe.js';
import { resourceReport } from './resource-loader.js';
import { createPreviewState } from './preview-state.js';
import { createDevScenarios } from './dev-scenarios.js';
import { recordPerformance, cancelPerformance, isPerformanceRecording, startupReport } from './perf.js';

export function initPreviewTools() {
  let api;
  const capture = () => ({ position: camera.position.toArray(), target: controls.target.toArray(),
    fov: camera.fov, mode: CAMERA_NAV.mode, hour: DAY.hour, lightingMix: getLightingMix(),
    season: S.season, palette, paint: PAINT.value, freezeT: S.freezeT ?? null, effects: api?.effectValues() || {} });
  function apply(state) {
    emit('view-restore');
    stopCameraMotion();
    if (PALETTES[state.palette] && state.palette !== palette) setPalette(state.palette);
    setSeason(state.season, { immediate: true }); PAINT.value = ART.mini ? 0 : state.paint;
    S.freezeT = state.freezeT ?? null;
    setCameraMode(state.mode || 'free');
    applyCameraPose({ position: state.position, target: state.target, fov: state.fov ?? camera.fov });
    if (Number.isFinite(state.hour)) setPresentationHour(state.hour);
    if (Number.isFinite(state.lightingMix)) setLightingMix(state.lightingMix);
    api?.applyEffects(state.effects);
  }
  function applyRecipe(input) {
    emit('view-restore');
    const recipe = makeSceneRecipe(input);
    if (!PALETTES[recipe.palette]) throw new RangeError(`Unknown palette: ${recipe.palette}`);
    if (recipe.palette !== palette) setPalette(recipe.palette);
    renderer.setPixelRatio(recipe.pixelRatio);
    setSeason(recipe.season, { immediate: true }); PAINT.value = ART.mini ? 0 : recipe.paint; S.freezeT = recipe.time;
    placeView(...recipe.pose); api?.applyEffects(recipe.effects);
    return recipe;
  }
  function recipe() {
    const offset = camera.position.clone().sub(controls.target), spherical = new THREE.Spherical().setFromVector3(offset);
    return { ...makeSceneRecipe({ view: null, pose: [lonOf(controls.target.x), latOf(controls.target.z), spherical.radius,
      spherical.phi, spherical.theta * 180 / Math.PI], season: S.season, palette, paint: PAINT.value,
      time: S.freezeT ?? S.lastT ?? 0, seed: globalThis.NIIGATA_SCENE_RECIPE?.seed ?? null,
      viewport: [innerWidth, innerHeight], pixelRatio: renderer.getPixelRatio(), effects: api?.effectValues() || {} }),
      build: globalThis.NIIGATA_BUILD || null };
  }
  const preview = createPreviewState({ capture, apply });
  api = createDevScenarios({ capture, restore: apply, suspendSave: preview.suspend,
    look: (...args) => placeView(...args), travel: (lon, lat, d, tilt = .9, turn = 0) => placeView(lon, lat, d, tilt, turn, true),
    setSeason, record: recordPerformance, cancelRecord: cancelPerformance });
  api.registerEffect('clouds', { label: 'effect.clouds', type: 'boolean', get: () => cloudControls.enabled,
    set: value => { cloudControls.enabled = value; } });
  api.registerEffect('cloud-speed', { label: 'effect.cloud-speed', type: 'number', min: 0, max: 3, step: .1,
    get: () => cloudControls.speed, set: value => { cloudControls.speed = value; } });
  const restored = globalThis.NIIGATA_SCENE_RECIPE ? (applyRecipe(globalThis.NIIGATA_SCENE_RECIPE), true) : preview.restore();
  function enableRemember(enabled, explicit = true) {
    const url = new URL(location.href), alreadyPreview = url.searchParams.has('dev') || url.searchParams.has('perf');
    if (!preview.blocked) {
      url.searchParams.set('preview', '1');
      try { history.replaceState(null, '', url); } catch { /* Embedded previews can still use the controls. */ }
      if (explicit || (!alreadyPreview && preview.preference !== false)) preview.setEnabled(enabled);
    }
    return preview.enabled;
  }
  const run = api.run;
  api.run = (...args) => {
    if (isPerformanceRecording() && !api.running) return Promise.reject(devError('error.recordingBeforeReplay'));
    return run(...args);
  };
  return Object.assign(api, { preview, restored, enableRemember, look: api.view,
    record: recordPerformance, startup: startupReport, snapshot: capture, recipe, applyRecipe, resources: resourceReport });
}
