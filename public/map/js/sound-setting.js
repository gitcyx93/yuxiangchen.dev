// Whether the map makes sound, kept apart from js/sound.js so the start menu can ask before any of the map's code is
// there. sound.js follows it; app/trip-stops/play.js reads the same stored value.
import { emit } from './state.js';
let muted = false;
try { muted = localStorage.getItem('nm-sound') === 'off'; } catch { /* on, as without a choice */ }
export const soundMuted = () => muted;
export function setSoundMuted(value) {
  muted = !!value;
  try { localStorage.setItem('nm-sound', muted ? 'off' : 'on'); } catch { /* the choice still holds for this visit */ }
  emit('sound', muted);
}
