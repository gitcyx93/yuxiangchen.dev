// The scene profile controls what gets built, independently of optional rendering effects.
import { ART } from './art.js';
const KEY = 'nm-quality', MODE = 'nm-scene-profile', NAMES = ['sharp', 'shadows', 'terrain'];
const query = new URLSearchParams(globalThis.location?.search), asked = query.get('quality');
const reference = !!globalThis.NIIGATA_SCENE_RECIPE || query.has('clean');
const tool = reference || ['review','dev','perf','bakeForest','bakeTerrain','bakeFields'].some(k => query.has(k));
let profile, saved = {};
try { profile = localStorage.getItem(MODE); saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* defaults work without storage */ }
// (the model art needs the whole scene and its shadows: art.js)
export const LITE = !ART.model && (asked === 'lite' || asked === 'low' || (!tool && asked !== 'high' && asked !== 'full' && profile !== 'full'));
export const QUALITY = Object.freeze(Object.fromEntries(NAMES.map(name => [name, !LITE && (reference || asked === 'high' || saved[name] === true || (ART.model && name === 'shadows'))])));
export const QUALITY_NAMES = NAMES;
export function setSceneProfile(full) {
  const url = new URL(location.href);
  // Explicit model-art URLs otherwise override the persisted lite profile on reload.
  if (!full) url.searchParams.delete('art');
  try { localStorage.setItem(MODE, full ? 'full' : 'lite'); url.searchParams.delete('quality'); }
  catch { url.searchParams.set('quality', full ? 'full' : 'lite'); }
  if (url.href === location.href) location.reload(); else location.replace(url.href);
}
export function setQuality(name, on) {
  if (LITE || !NAMES.includes(name)) return;
  try { localStorage.setItem(KEY, JSON.stringify({ ...QUALITY, [name]: !!on })); } catch { return; }
  if (asked === 'high') setSceneProfile(true); else location.reload();
}
