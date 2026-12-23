// One owner for authored views and showcase tracks. update() is called only by
// main.js's existing render loop; input always hands the camera back immediately.
import { camera, HOME_POS, HOME_TGT, P, SURF, renderer } from './scene.js';
import { LITE } from './quality.js';
import { ART } from './art.js';
import { S, L, on, emit } from './state.js';
import { CAMERA_NAV, setCameraMode, captureCameraPose, applyCameraPose, stopCameraMotion, onCameraInteraction } from './camera.js';
import { DAY, captureDayState, restoreDayState, setPeriod, setPresentationHour, getLightingMix, setLightingMix, onDayInteraction } from './daytime.js';
import { setSeason } from './seasons.js';
import { heightAtXZ } from './relief.js';
import { poseVectors } from './scene-recipe.js';
import { encodeMapState } from './share-state.js';
import { CAMERA_PRESETS, CAMERA_SHOWS } from './camera-shots.js';
import { reducedMotion } from './motion-law.js';
import { CAMERA_LIBRARY_KEY, MAX_CAMERA_VIEWS, normalizeCameraView, normalizeCameraLibrary, createCameraTrack } from './camera-state.js';

const MODE_KEY = 'niigata-camera-mode:v1';
const copy = value => JSON.parse(JSON.stringify(value));
const TEXT = {
  opening: { zh: '开场飞行', ja: 'オープニング', en: 'Opening flight' },
  night: { zh: '夜景飞行', ja: '夜景フライト', en: 'Night flight' },
  lighting: { zh: '弱补光 → 原有光照', ja: '弱い補助光 → 元の光', en: 'Low fill → original lighting' },
  paused: { zh: '已暂停', ja: '一時停止', en: 'Paused' },
  saved: { zh: '收藏镜头', ja: '保存した視点', en: 'Saved view' }
};

// Where that flight starts: main.js shows the first picture of the land from here while the rest is still being built.
export function openingStartPose() {
  const show = CAMERA_SHOWS[DAY.period === 'night' ? 'night' : 'opening'];
  const arrival = show.automatic || show;
  return { ...poseVectors(arrival.frames[0].pose, { project: P, heightAt: heightAtXZ, surface: SURF }), fov: innerWidth < 700 ? 48 : 32 };
}

export function initCameraSystem({ restored = false, preview, openingFromHere = false } = {}) {
  const listeners = new Set();
  const query = new URLSearchParams(location.search);
  let saved = [], active = null, activeId = null, progress = 0, lastSequence = null, applying = false, announceIn = 0;
  let visibilityPaused = null;
  let memoryOnly = false;
  // A recalled view freezes the map's clock so its picture repeats; the hold ends with the next move.
  let held = null;
  const release = () => { if (held) { S.freezeT = held.prior; held = null; } };
  try {
    const raw = localStorage.getItem(CAMERA_LIBRARY_KEY);
    if (raw && raw.length <= 262144) saved = normalizeCameraLibrary(JSON.parse(raw))?.views || [];
    if (!restored && localStorage.getItem(MODE_KEY) === 'map') setCameraMode('map');
  } catch { memoryOnly = true; }

  function snapshot() {
    const state = active;
    return { mode: CAMERA_NAV.mode, activeId, presets: CAMERA_PRESETS, saved: saved.map(({ id, name }) => ({ id, name })),
      playing: !!state, automatic: state?.automatic || false, paused: state?.paused || false, sequenceId: state?.id || lastSequence,
      progress, lightingMix: getLightingMix(), memoryOnly,
      status: state ? `${L(TEXT[state.id])}${state.paused ? ' · ' + L(TEXT.paused) : ''}` : '' };
  }
  function notify() { const value = snapshot(); listeners.forEach(fn => fn(value)); }
  function persist() {
    try { localStorage.setItem(CAMERA_LIBRARY_KEY, JSON.stringify(exportData())); memoryOnly = false; }
    catch { memoryOnly = true; }
  }
  function capture(id = 'current', name = L(TEXT.saved)) {
    captureDayState(); // initialize the local-time clock before the first frame
    return normalizeCameraView({ id, name, camera: captureCameraPose(), mode: CAMERA_NAV.mode,
      season: S.season, hour: DAY.hour, lightingMix: getLightingMix(), frameTime: S.freezeT ?? S.lastT ?? 0 });
  }
  function geographic(pose, fov = 32) {
    return { ...poseVectors(pose, { project: P, heightAt: heightAtXZ, surface: SURF }), fov };
  }
  function resolve(id) {
    const preset = CAMERA_PRESETS.find(v => v.id === id);
    if (preset) return { id, name: L(preset.label), camera: geographic(preset.pose), mode: 'free',
      season: 'autumn', hour: 14, lightingMix: 1, frameTime: 0 };
    return saved.find(v => v.id === id) || null;
  }
  // Flights only own the camera. The explicit lighting demonstration borrows
  // the clock and restores the user's complete time/transition choice on exit.
  function stop(reason = 'stop') {
    visibilityPaused = null;
    if (!active) return false;
    const previous = active; active = null;
    stopCameraMotion();
    S.freezeT = previous.freezeT;
    if (previous.lighting) restoreDayState(previous.day);
    previous.resumeSave?.();
    document.body.classList.remove('camera-show');
    if (reason === 'finish') progress = 1;
    notify(); return true;
  }
  function go(id, { animate = false } = {}) {
    const view = resolve(id); if (!view) return false;
    stop(); applying = true; held ||= { prior: S.freezeT ?? null };
    try {
      setCameraMode(view.mode);
      setSeason(view.season, { immediate: true, refresh: true });
      setPresentationHour(view.hour); setLightingMix(view.lightingMix); S.freezeT = view.frameTime;
      emit('select-place', null, { quiet: true });
      applyCameraPose(view.camera, { animate });
      progress = 0; lastSequence = null; activeId = id;
    } finally { applying = false; }
    notify(); return true;
  }
  function save(name) {
    if (saved.length >= MAX_CAMERA_VIEWS) throw new RangeError(`At most ${MAX_CAMERA_VIEWS} views`);
    const clean = typeof name === 'string' && name.trim() ? name.trim() : `${L(TEXT.saved)} ${saved.length + 1}`;
    const id = 'saved_' + (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`);
    const view = capture(id, clean); if (!view) throw new TypeError('Invalid camera view');
    saved.push(view); persist(); notify(); return id;
  }
  function remove(id) {
    const index = saved.findIndex(v => v.id === id); if (index < 0) return false;
    saved.splice(index, 1); persist(); notify(); return true;
  }
  function exportData() { return { format: 'niigata-camera', version: 1, views: copy(saved) }; }
  function importData(data) {
    const collection = normalizeCameraLibrary(data); if (!collection) throw new TypeError('Invalid camera collection');
    if (collection.views.some(view => CAMERA_PRESETS.some(preset => preset.id === view.id))) throw new TypeError('Reserved camera id');
    const merged = new Map(saved.map(view => [view.id, view]));
    collection.views.forEach(view => merged.set(view.id, view));
    if (merged.size > MAX_CAMERA_VIEWS) throw new RangeError(`At most ${MAX_CAMERA_VIEWS} views`);
    saved = [...merged.values()]; persist(); notify(); return collection.views.length;
  }
  function linkURL(id) {
    const view = id ? resolve(id) : capture(); if (!view) return '';
    const url = new URL(globalThis.NIIGATA_SHARE_BASE_URL || location.href);
    url.search = '';
    if (ART.model) url.searchParams.set('art', 'model');
    url.hash = encodeMapState({ v: 1, lang: S.lang, season: view.season, time: DAY.period,
      camera: { ...view.camera, mode: view.mode }, lighting: { hour: view.hour, mix: view.lightingMix },
      frameTime: view.frameTime, place: null, route: null });
    return url.href;
  }
  async function copyLink(id) {
    try { const url = linkURL(id); if (!url) return false; await navigator.clipboard.writeText(url); return true; }
    catch { return false; }
  }
  function sampleShow() {
    if (!active) return;
    const frame = active.track.sample(active.elapsed);
    applyCameraPose(frame.camera, { continuous: true });
    if (active.lighting) setLightingMix(frame.light);
    progress = frame.progress;
  }
  // The explicit entry button lands at the authored end. A gesture still stops where the viewer grabbed the map.
  function finish() {
    if (!active) return false;
    active.elapsed = active.track.duration;
    sampleShow();
    return stop('finish');
  }
  // fromHere: the first frame is the camera as it stands (the early picture's, already pushed in; main.js)
  function play(id = 'opening', { automatic = false, fromHere = false } = {}) {
    const show = CAMERA_SHOWS[id]; if (!show) return false;
    const definition = automatic && show.automatic ? show.automatic : show;
    stop(); release();
    if (!automatic && definition.period) setPeriod(definition.period, undefined, { immediate: true });
    const lighting = definition.lighting === true;
    const day = lighting ? captureDayState() : null, current = captureCameraPose();
    const frameFov = innerWidth < 700 ? 48 : 32;
    const frames = definition.frames.map(frame => ({ at: frame.at, light: frame.light ?? getLightingMix(),
      camera: frame.home ? { position: HOME_POS.toArray(), target: HOME_TGT.toArray(), fov: frameFov }
        : frame.current || (fromHere && frame.at === 0) ? current : geographic(frame.pose, frameFov) }));
    stopCameraMotion();
    active = { id, automatic, lighting, day, freezeT: S.freezeT ?? null, elapsed: 0, paused: false,
      frames, track: createCameraTrack(frames), resumeSave: preview?.suspend?.() };
    lastSequence = id; progress = 0; activeId = null;
    if (!lighting) S.freezeT = null;
    else setPresentationHour(day.hour);
    applying = true; emit('select-place', null, { quiet: true }); applying = false;
    document.body.classList.add('camera-show');
    if (reducedMotion()) finish();
    else { sampleShow(); notify(); }
    return true;
  }
  // The opening's handoff (main.js): the picture on screen has been pushed in by `scale` and is still closing in at
  // `rate` (per second). The automatic flight restarts from exactly that view at that speed.
  function carryOn(scale, rate) {
    if (!active || !active.automatic || !(scale >= 1) || !Number.isFinite(rate)) return false;
    const { position, target, fov } = active.frames[0].camera;
    active.frames[0] = { ...active.frames[0], camera: { target, fov, position: position.map((v, i) => target[i] + (v - target[i]) / scale) } };
    active.track = createCameraTrack(active.frames, { radiusRate: -rate }); active.elapsed = 0;
    sampleShow(); return true;
  }
  function update(dt) {
    if (!active || active.paused) return;
    active.elapsed = Math.min(active.track.duration, active.elapsed + Math.max(0, dt));
    sampleShow();
    if (active.elapsed >= active.track.duration) stop('finish');
    else { announceIn -= dt; if (announceIn <= 0) { announceIn = .15; notify(); } }
  }
  function pause() {
    visibilityPaused = null;
    if (!active) return false;
    active.paused = !active.paused; notify(); return active.paused;
  }
  function seek(fraction) {
    if (!active || !Number.isFinite(fraction)) return false;
    active.elapsed = Math.max(0, Math.min(1, fraction)) * active.track.duration;
    stopCameraMotion(); sampleShow(); notify(); return true;
  }
  function setMode(mode) {
    if (!['free', 'map'].includes(mode)) return false;
    stop(); setCameraMode(mode);
    try { localStorage.setItem(MODE_KEY, mode); } catch { /* The active mode still works. */ }
    notify(); return true;
  }
  function setMix(value) {
    if (!Number.isFinite(value)) return false;
    stop(); setLightingMix(value); notify(); return true;
  }

  onCameraInteraction(() => { stop('interaction'); release(); activeId = null; notify(); });
  onDayInteraction(() => { if (!applying) { stop('interaction'); release(); } });
  on('season', () => { if (!applying) { stop('interaction'); release(); } });
  on('select-place', () => { if (!applying) { stop('interaction'); release(); } });
  on('lang', notify);
  on('view-restore', () => { stop('interaction'); activeId = null; held = null; notify(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && active) { stop(); e.preventDefault(); } });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (active && !active.paused) { visibilityPaused = active.automatic ? active : null; active.paused = true; notify(); }
    } else {
      const resume = active && active === visibilityPaused && active.paused;
      visibilityPaused = null;
      if (resume) { active.paused = false; notify(); }
    }
  });
  renderer.domElement.addEventListener('webglcontextlost', () => {
    visibilityPaused = null;
    if (active && !active.paused) pause();
  });
  addEventListener('niigata:app-active', e => {
    if (e.detail?.isActive === false) { visibilityPaused = null; if (active && !active.paused) pause(); }
  });

  const api = { snapshot, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    go, save, remove, capture, exportData, importData, linkURL, copyLink, play, carryOn, pause, stop, finish, seek, update, setMode, setLightingMix: setMix };
  const view = query.get('view'), show = query.get('show');
  if (view && resolve(view)) go(view);
  else if (show && CAMERA_SHOWS[show]) play(show);
  else if (!restored && !LITE && !['clean', 'dev', 'perf', 'review', 'camera'].some(key => query.has(key)) &&
    (!query.has('preview') || query.has('fresh'))) {
    captureDayState(); play(DAY.period === 'night' ? 'night' : 'opening', { automatic: true, fromHere: openingFromHere });
  }
  else if (!restored) applyCameraPose({ position: HOME_POS.toArray(), target: HOME_TGT.toArray(), fov: camera.fov });
  return api;
}
