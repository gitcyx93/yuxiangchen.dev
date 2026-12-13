// A guest trip's own opening (user 11-19): a page of its own, data/trips/<id>.opening.html, played over the map while
// the map loads. It starts with the page (js/boot.js), long before the trip's data or the 3D map are there, and stays
// until it has both played to its end (an `opening:end` event, with a saved state for completion before load; its button steps
// through or skips it) and the map is ready behind it (trip-mode.js calls release() once the trip's cover is up).
// A trip without such a page, or a link to one day (#day-3), opens as before.
import { chosenTrip } from './trip-plan.js';

let frame = null, ended = false, released = false;
function leave() {
  if (!frame || !ended || !released) return;
  const f = frame; frame = null; f.classList.add('out'); setTimeout(() => f.remove(), 900);
}
export function closeTripOpening() { ended = released = true; leave(); } // (the map failed: its message must be seen)
export function startTripOpening() {
  const id = chosenTrip(location.search, globalThis.NIIGATA_TRIP);
  if (!id || /^#day-\d{1,2}$/.test(location.hash)) return;
  ended = released = false;
  const f = frame = document.createElement('iframe'); f.className = 'trip-opening'; f.title = 'opening';
  const failed = () => { if (frame === f) closeTripOpening(); };
  const finished = () => { if (frame === f) { ended = true; leave(); } };
  f.addEventListener('load', () => {
    if (frame !== f) return; // already closed, for example because the map failed
    try {
      const w = f.contentWindow, state = w.NIIGATA_OPENING_STATE;
      if (!w.document.querySelector('canvas') || state && (!state.ready || state.failed)) throw new Error('no opening');
      w.addEventListener('opening:end', finished);
      w.addEventListener('error', failed);
      w.addEventListener('unhandledrejection', failed);
      // Reduced motion completes synchronously, before the iframe's load event. Do not miss that completion.
      if (state?.ended) finished();
    } catch { failed(); } // absent page, failed script, or an inaccessible frame
  });
  f.addEventListener('error', failed);
  f.src = new URL(`../data/trips/${id}.opening.html`, import.meta.url).href;
  globalThis.NIIGATA_TRIP_OPENING = { release() { released = true; leave(); } };
  document.body.appendChild(f);
}
