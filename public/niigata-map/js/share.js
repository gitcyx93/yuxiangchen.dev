// Runtime adapter for the pure public state format; also usable by agent replay scenarios.
import { S, emit } from './state.js';
import { ART } from './art.js';
import { CAMERA_NAV, captureCameraPose, applyCameraPose, setCameraMode, stopCameraMotion, onCameraInteraction } from './camera.js';
import { setSeason } from './seasons.js';
import { DAY, setPeriod, setPresentationHour, getLightingMix, setLightingMix } from './daytime.js';
import { captureTrip, restoreTrip } from './route.js';
import { normalizeMapState, encodeMapState, decodeMapState, tripShareURL, MAP_STATE_VERSION } from './share-state.js';

// A link to a saved view opens on that view's exact moment; the map runs again once it is moved.
let stillFromLink = false;
onCameraInteraction(() => { if (stillFromLink) { stillFromLink = false; S.freezeT = null; } });
export function captureMapState() {
  return normalizeMapState({ v: MAP_STATE_VERSION, lang: S.lang, season: S.season, time: DAY.period,
    camera: { ...captureCameraPose(), mode: CAMERA_NAV.mode },
    lighting: { hour: DAY.hour, mix: getLightingMix() }, frameTime: S.freezeT ?? null,
    place: S.selectedPlaceId, route: captureTrip() });
}
export async function applyMapState(value) {
  const state = normalizeMapState(value); if (!state) return false;
  emit('view-restore');
  stopCameraMotion();
  S.lang = state.lang;
  setSeason(state.season, { immediate: true, refresh: true });
  if (state.time) setPeriod(state.time, undefined, { immediate: true });
  if (state.lighting) { setPresentationHour(state.lighting.hour); setLightingMix(state.lighting.mix); }
  setCameraMode(state.camera.mode || 'free');
  applyCameraPose(state.camera);
  S.freezeT = state.frameTime ?? null; stillFromLink = state.frameTime != null;
  emit('lang'); emit('select-place', state.place, { quiet: true });
  return await restoreTrip(state.route);
}
export function mapShareURL(base = globalThis.NIIGATA_SHARE_BASE_URL || location.href) {
  const url = new URL(base);
  if (!/^https?:$/.test(url.protocol)) throw new Error('A canonical web URL is required to share this map');
  if (S.tripMode) return tripShareURL(url.href, S.tripId, S.tripDay ?? -1);
  url.search = ''; // agent preview and experiment flags are never part of a public view
  if (ART.model) url.searchParams.set('art', 'model'); // A whole-board view needs the same scene and far clip on a fresh visit.
  url.hash = encodeMapState(captureMapState());
  return url.href;
}
export function initSharedView() {
  const state = decodeMapState(location.hash);
  // Applying the camera is synchronous; a shared trip fetches its graph without blocking the first map frame.
  const ready = state ? applyMapState(state) : Promise.resolve(false);
  addEventListener('hashchange', () => {
    const next = decodeMapState(location.hash);
    if (next) void applyMapState(next);
    else if (/^#?(zh|en|ja)?$/.test(location.hash)) {
      S.lang = location.hash.slice(1) || 'zh'; emit('lang');
    }
  });
  return { restored: !!state, ready, capture: captureMapState, apply: applyMapState, url: mapShareURL };
}
