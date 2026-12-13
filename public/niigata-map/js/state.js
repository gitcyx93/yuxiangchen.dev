// Shared state, language lookup and a tiny event bus, so modules can react to each other
// ('lang', 'season', 'pick', 'tap', 'opts') without importing each other in circles.

import { languageFromHash, languageHash } from './share-state.js';

export const S = {
  lang: languageFromHash(location.hash),
  selectedPlaceId: null,
  season: 'autumn',
  planning: false, // trip calculator open
  current: null,   // spot whose card is open
  place: null,     // station, beach or facility whose shared card is open
  showCities: true,
  dragged: false,  // the pointer moved since it went down, so the click that follows is not a tap
  frame: 0
};

// settled design choices (the options panel that compared them is gone): mountains, labels, and the bubble flags (user 2026-10-31)
export const OPT = { mtn: 'xray', lbl: 'lean', flag: 'bubble' };

const subs = {};
export const on = (ev, f) => (subs[ev] = subs[ev] || []).push(f);
export const emit = (ev, ...a) => (subs[ev] || []).forEach(f => f(...a));

export const $ = id => document.getElementById(id);

// texts are {zh, en, ja}; falls back to English, then Chinese
export function L(v) {
  if (v == null) return '';
  if (typeof v === 'object') return v[S.lang] ?? v.en ?? v.zh;
  return v;
}

export function syncHash() {
  const h = languageHash(location.hash, S.lang);
  try { history.replaceState(null, '', h || location.pathname + location.search); } catch (e) {}
}
