// Versioned public scene state. Only bounded data crosses the URL boundary; no module names, HTML or code.
import { normalizeCameraPose } from './camera-pose.js';
export const MAP_STATE_VERSION = 1;
export const MAX_MAP_HASH_LENGTH = 32768;
const LANGS = ['zh', 'en', 'ja'], SEASONS = ['spring', 'summer', 'autumn', 'winter'], TIMES = ['morning', 'day', 'dusk', 'night'];
const rounded = n => Math.round(n * 10000) / 10000;
const point = value => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90 ? value.map(rounded) : null;
const placeId = value => typeof value === 'string' && value.length <= 160 && /^(spot|station|beach|port|landmark):[^\u0000-\u001f<>]+$/u.test(value) ? value : null;

export function normalizeMapState(input) {
  if (!input || typeof input !== 'object' || input.v !== MAP_STATE_VERSION || !LANGS.includes(input.lang) || !SEASONS.includes(input.season)) return null;
  const camera = normalizeCameraPose(input.camera); if (!camera) return null;
  // Rounding can collapse a valid close-up below the minimum camera distance. Such views keep their precision.
  const snapped = normalizeCameraPose({ ...camera, position: camera.position.map(rounded), target: camera.target.map(rounded) });
  const { position, target } = snapped || camera;
  const state = { v: MAP_STATE_VERSION, lang: input.lang, season: input.season, camera: { position, target }, place: placeId(input.place) };
  if (TIMES.includes(input.time)) state.time = input.time; // the time of day (optional; older links have none)
  if (input.camera.fov != null) {
    state.camera.fov = rounded(camera.fov);
  }
  if (['free', 'map'].includes(input.camera.mode)) state.camera.mode = input.camera.mode;
  if (input.lighting != null) {
    const { hour, mix } = input.lighting;
    if (!Number.isFinite(hour) || hour < 0 || hour >= 24 || !Number.isFinite(mix) || mix < 0 || mix > 1) return null;
    state.lighting = { hour: rounded(hour) % 24, mix: rounded(mix) };
  }
  if (input.frameTime != null) {
    if (!Number.isFinite(input.frameTime) || input.frameTime < 0 || input.frameTime > 1e9) return null;
    state.frameTime = rounded(input.frameTime);
  }
  if (input.route != null) {
    if (!['rail', 'car'].includes(input.route.mode) || !Array.isArray(input.route.stops) || input.route.stops.length < 2 || input.route.stops.length > 24) return null;
    const stops = [];
    for (const stop of input.route.stops) {
      if (!stop || typeof stop !== 'object') return null;
      const id = placeId(stop.id), at = point(stop.point);
      if (!id && !at) return null;
      if (stop.stay != null && (!Number.isFinite(stop.stay) || stop.stay < 0 || stop.stay > 480)) return null;
      stops.push({ ...(id ? { id } : {}), ...(at ? { point: at } : {}), stay: Math.round(stop.stay || 0) });
    }
    state.route = { mode: input.route.mode, stops };
  } else state.route = null;
  return state;
}
export function encodeMapState(input) {
  const state = normalizeMapState(input); if (!state) throw new TypeError('Invalid map state');
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  const hash = '#map=v1.' + btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  if (hash.length > MAX_MAP_HASH_LENGTH) throw new TypeError('Map state exceeds link limit');
  return hash;
}
export function decodeMapState(hash) {
  if (typeof hash !== 'string' || hash.length > MAX_MAP_HASH_LENGTH || !/^#?map=v1\.[A-Za-z0-9_-]+$/.test(hash)) return null;
  try {
    const data = hash.slice(hash.indexOf('.') + 1).replaceAll('-', '+').replaceAll('_', '/');
    const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0));
    return normalizeMapState(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  } catch { return null; }
}
// Guest trips use their own day links, including when a packaged preview supplies a canonical web URL.
export function tripShareURL(base, id, day = -1) {
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(id)) throw new TypeError('Invalid trip id');
  if (!Number.isSafeInteger(day) || day < -1) throw new TypeError('Invalid trip day');
  const url = new URL(base);
  url.search = '';
  url.searchParams.set('trip', id);
  url.hash = day >= 0 ? 'day-' + (day + 1) : '';
  return url.href;
}
// A fresh document owns the replacement canvas. Keep this visit's options and
// recover through the normal shared-view/trip entry whenever startup got that far.
export function webGLRecoveryURL(href, map) {
  const url = new URL(href);
  url.searchParams.set('backend', 'webgl');
  try {
    if (map?.S.tripMode) url.hash = new URL(tripShareURL(href, map.S.tripId, map.S.tripDay ?? -1)).hash;
    else if (map?.shared && !url.searchParams.has('trip')) url.hash = encodeMapState(map.shared.capture());
  } catch { /* Early startup may have only the original URL to restore. */ }
  return url.href;
}
export function languageFromHash(hash = '') {
  const shared = decodeMapState(hash); if (shared) return shared.lang;
  const pieces = hash.replace(/^#/, '').split('/');
  return pieces.includes('en') ? 'en' : pieces.includes('ja') ? 'ja' : 'zh';
}
export function languageHash(hash, lang) {
  if (!LANGS.includes(lang)) return hash;
  const shared = decodeMapState(hash);
  return shared ? encodeMapState({ ...shared, lang }) : lang === 'zh' ? '' : '#' + lang;
}
