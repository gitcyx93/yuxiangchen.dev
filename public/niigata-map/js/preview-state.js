// A remembered review view is opt-in. Normal visitors and fixed-frame checks keep
// the normal opening; a preview can keep its camera without keeping a WebGL scene.
import { normalizeCameraPose } from './camera-pose.js';
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const scalar = value => typeof value === 'boolean' ||
  (typeof value === 'number' && Number.isFinite(value)) ||
  (typeof value === 'string' && value.length <= 100);

export function previewStorageKey(pathname = '/') {
  const path = pathname.replace(/\/(?:index|niigata-play)\.html$/, '/') || '/';
  return `nm-preview:v1:${path}`;
}

export function normalizePreviewState(value) {
  const camera = normalizeCameraPose(value);
  if (!camera ||
      !SEASONS.includes(value.season) || typeof value.palette !== 'string' ||
      !value.palette.length || value.palette.length > 80 || !Number.isFinite(value.paint)) return null;
  const effects = Object.fromEntries(Object.entries(value.effects || {}).slice(0, 64)
    .filter(([key, v]) => /^[a-zA-Z][\w-]{0,63}$/.test(key) && scalar(v)));
  const state = { position: camera.position, target: camera.target, season: value.season,
    palette: value.palette, paint: Math.max(0, Math.min(1, value.paint)), effects };
  if (value.fov != null) state.fov = camera.fov;
  if (['free', 'map'].includes(value.mode)) state.mode = value.mode;
  if (Number.isFinite(value.hour) && value.hour >= 0 && value.hour < 24) state.hour = value.hour;
  if (Number.isFinite(value.lightingMix) && value.lightingMix >= 0 && value.lightingMix <= 1) state.lightingMix = value.lightingMix;
  if (value.freezeT === null || (Number.isFinite(value.freezeT) && value.freezeT >= 0 && value.freezeT <= 1e9)) state.freezeT = value.freezeT;
  return state;
}

export function createPreviewState({ capture, apply,
  search = globalThis.location?.search || '', pathname = globalThis.location?.pathname || '/',
  storage, events = globalThis, timers = globalThis,
  artificial = typeof globalThis.__step === 'function'
}) {
  const params = new URLSearchParams(search), key = previewStorageKey(pathname), preferenceKey = key + ':remember';
  const blocked = artificial || params.has('clean') || params.has('fresh');
  const requested = params.has('preview') || params.has('review') || params.has('dev') || params.has('perf');
  let enabled = requested && !blocked, preference = null, suspended = 0, interval = null, disposed = false, lastSaved = null;
  const store = () => storage === undefined ? globalThis.localStorage : storage;
  // Reading localStorage itself can throw in a restricted embedded preview.
  try {
    const saved = store()?.getItem(preferenceKey);
    if (saved === 'true' || saved === 'false') preference = saved === 'true';
    if (preference === false) enabled = false;
  } catch { /* Still allow an in-memory preview. */ }

  function save() {
    if (!enabled || suspended || disposed) return false;
    try {
      const state = normalizePreviewState(capture());
      if (!state) return false;
      const text = JSON.stringify({ version: 1, state });
      if (text === lastSaved) return true;
      const target = store();
      if (!target) return false;
      target.setItem(key, text); lastSaved = text; return true;
    } catch { return false; }
  }
  function schedule() {
    if (interval !== null) timers.clearInterval(interval);
    interval = enabled && !disposed ? timers.setInterval(save, 1000) : null;
    interval?.unref?.();
  }
  function restore() {
    if (!enabled || suspended || disposed) return false;
    try {
      const raw = store()?.getItem(key);
      if (!raw || raw.length > 20000) return false;
      const saved = JSON.parse(raw), state = saved.version === 1 && normalizePreviewState(saved.state);
      if (!state) return false;
      apply(state); lastSaved = JSON.stringify({ version: 1, state }); return true;
    } catch { return false; }
  }
  function setEnabled(value) {
    if (disposed || blocked) return false;
    enabled = !!value; preference = enabled;
    try { store()?.setItem(preferenceKey, String(enabled)); } catch { /* The preview remains usable. */ }
    schedule();
    if (enabled) save();
    return enabled;
  }
  function suspend() {
    suspended++;
    let resumed = false;
    return () => {
      if (resumed) return;
      resumed = true; suspended--;
      if (!suspended) save();
    };
  }
  function clear() {
    try {
      // Keep the current camera still. An unchanged auto-save must not recreate
      // the entry immediately; moving or changing a setting starts saving again.
      const state = normalizePreviewState(capture());
      lastSaved = state ? JSON.stringify({ version: 1, state }) : null;
      store()?.removeItem(key); return true;
    } catch { return false; }
  }
  function dispose() {
    if (disposed) return;
    save(); disposed = true;
    if (interval !== null) timers.clearInterval(interval);
    events.removeEventListener?.('pagehide', save);
  }
  events.addEventListener?.('pagehide', save);
  schedule();
  return { restore, save, setEnabled, suspend, clear, dispose,
    get enabled() { return enabled; }, get blocked() { return blocked; }, get preference() { return preference; } };
}
