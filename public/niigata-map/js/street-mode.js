// Detailed street scenes are an explicit choice, independent of picture quality and review recipes.
// ?street=on/off overrides the saved choice for one visit; changing the setting makes the saved choice current.
const KEY = 'nm-street-mode:v1', query = new URLSearchParams(globalThis.location?.search || '');
export const STREET_MODE_AVAILABLE = query.get('near') !== 'off' && query.get('scenes') !== 'inplace';
function read() {
  const asked = query.get('street');
  if (asked === 'on' || asked === 'off') return asked === 'on';
  try { return globalThis.localStorage?.getItem(KEY) === 'true'; } catch { return false; }
}
let enabled = STREET_MODE_AVAILABLE && read();
const listeners = new Set();
export const streetModeEnabled = () => enabled;
export function onStreetModeChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }
export function setStreetMode(value, { save = true } = {}) {
  if (!STREET_MODE_AVAILABLE) return false;
  const next = value === true, changed = next !== enabled;
  enabled = next;
  if (save) {
    try { globalThis.localStorage?.setItem(KEY, String(enabled)); } catch { /* the choice still works for this visit */ }
    try {
      const url = new URL(globalThis.location.href);
      if (url.searchParams.has('street')) { url.searchParams.delete('street'); globalThis.history?.replaceState(null, '', url.href); }
    } catch { /* a tool or a restricted file preview may not have a writable URL */ }
  }
  if (changed) for (const listener of listeners) listener(enabled);
  return enabled;
}
