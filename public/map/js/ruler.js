// The scale bar: a short line in the lower left with how far it is and how long that takes.
// It measures the map where it stands (the ground under it), so it is true at every zoom and tilt, and it steps
// between round lengths so it is always a hand's width long. Only Three here: labels.js gives it the camera,
// the ground, the words and what it must keep clear of, so tests can load it without the page.
import * as THREE from 'three';

export const RULER = {
  // the lengths it can show, km. The step is the longest one whose line is no longer than `long`.
  // (12-11: there was only 50 km; at zoom 45 that was 693 px across the land, so it was hidden there.)
  steps: [100, 50, 20, 10, 5, 2, 1, .5],
  long: 170,       // px: the line is at most this long when a new step is picked …
  keep: [64, 250], // … and a step is kept while its line stays inside this, so zooming across a boundary does not flicker
  at: [22, 112],   // px: the line's left end, from the left edge and from the bottom (above the transport toggle)
  swap: .24,       // s: one step gives way to the next; tokens.json motion.dur
  free: 12,        // px: when its place is taken it moves up (or down) by this much at a time …
  tries: 14,       // … this many times at most …
  aside: [24, 24]  // … and where the whole height is taken (an open card), it moves right by this much, this many times
};

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const foot = new THREE.Vector3(), side = new THREE.Vector3(), end = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();

// The point of the ground under a pixel: the ray meets a level plane at the ground's height there (three rounds, so
// it settles on hills too). null when the pixel looks above the horizon.
export function groundUnder(camera, sx, sy, W, H, groundY) {
  ndc.set(sx / W * 2 - 1, -(sy / H) * 2 + 1); ray.setFromCamera(ndc, camera);
  let y = groundY(camera.position.x, camera.position.z);
  for (let i = 0; i < 3; i++) {
    plane.constant = -y; if (!ray.ray.intersectPlane(plane, foot)) return null;
    y = groundY(foot.x, foot.z);
  }
  foot.y = y; return foot;
}

// How many pixels each step's line is when it starts at that point of the ground and runs to the right of the screen.
export function stepLengths(camera, at, W, H, kmPerUnit, steps = RULER.steps) {
  side.setFromMatrixColumn(camera.matrixWorld, 0); side.y = 0;
  if (side.lengthSq() < 1e-9) return null; side.normalize();
  a.copy(at).project(camera); const ax = (a.x * .5 + .5) * W, ay = (-a.y * .5 + .5) * H;
  return steps.map(km => {
    b.copy(end.copy(at).addScaledVector(side, km / kmPerUnit)).project(camera);
    return b.z > 1 || b.z < -1 ? Infinity : Math.hypot((b.x * .5 + .5) * W - ax, (-b.y * .5 + .5) * H - ay);
  });
}

// Which step to show: keep the one shown while its line is inside `keep`, else the longest one no longer than `long`
// (the shortest when even it is too long).
export function rulerStep(lengths, current, r = RULER) {
  const i = r.steps.indexOf(current);
  if (i >= 0 && lengths[i] >= r.keep[0] && lengths[i] <= r.keep[1]) return current;
  const k = lengths.findIndex(px => px <= r.long);
  return r.steps[k < 0 ? r.steps.length - 1 : k];
}

// One frame of the bar. `taken(left, right, top, bottom)` says whether a box meets a control or a label already placed.
// `words(km)` is the HTML of one step's words. Returns whether it is shown.
const state = { km: 0, from: 0, since: -1, out: null, textW: 0 };
const ease = x => x * x * (3 - 2 * x); // close to tokens.json motion.ease (cubic-bezier(.4,0,.6,1))
export function layoutRuler(el, { camera, W, H, t, kmPerUnit, groundY, words, taken, edge = 6 }) {
  const top = 24, low = 5;
  let x = RULER.at[0], y = H - RULER.at[1], at = groundUnder(camera, x, y, W, H, groundY), lengths = at && stepLengths(camera, at, W, H, kmPerUnit);
  if (!lengths || !lengths.some(Number.isFinite)) { el.classList.add('gone'); return false; }
  const km = rulerStep(lengths, state.km);
  if (km !== state.km) swap(el, km, t, words);
  // while a step gives way, the line runs from the old length to the new one
  const k = state.since < 0 ? 1 : Math.min(1, (t - state.since) / RULER.swap), shown = state.from + (km - state.from) * ease(k);
  if (k >= 1) state.since = -1;
  const width = () => lengths[RULER.steps.indexOf(km)] * shown / km;
  // clear of the controls and the labels: up (or down) by the least that frees it, measured again where it ends up
  const box = (yy, w) => { const half = state.textW / 2, mid = x + w / 2; return [Math.min(x, mid - half) - 4, Math.max(x + w, mid + half) + 4, yy - top, yy + low]; };
  let w = width();
  const settle = () => {
    if (!taken(...box(y, w))) return true;
    for (let i = 1; i <= RULER.tries; i++) {
      const up = y - i * RULER.free, down = y + i * RULER.free;
      if (up - top > edge && !taken(...box(up, w))) { y = up; return true; }
      if (down + low < H - edge && !taken(...box(down, w))) { y = down; return true; }
    }
    return false;
  };
  if (!settle()) {
    for (let i = 1; i <= RULER.aside[1]; i++) { x = RULER.at[0] + i * RULER.aside[0]; if (!taken(...box(y, w))) break; }
    if (taken(...box(y, w))) { el.classList.add('gone'); return false; }
  }
  if (y !== H - RULER.at[1] || x !== RULER.at[0]) {
    at = groundUnder(camera, x, y, W, H, groundY); const again = at && stepLengths(camera, at, W, H, kmPerUnit);
    if (again && Number.isFinite(again[RULER.steps.indexOf(km)])) { lengths = again; w = width(); }
  }
  if (!Number.isFinite(w) || w > W * .5) { el.classList.add('gone'); return false; }
  el.classList.remove('gone');
  // the words sit on the middle of the line, and slide right when that would put them past the left edge
  el.style.setProperty('--slide', `${Math.max(0, edge - (x + w / 2 - state.textW / 2))}px`);
  el.style.translate = `${Math.round(x)}px ${Math.round(y)}px`; el.style.width = `${Math.round(w)}px`;
  return true;
}

// The old step's words fade out where they were while the new ones fade in (no jump from one to the other).
function swap(el, km, t, words) {
  const first = !state.km;
  state.from = first ? km : state.km; state.km = km; state.since = first ? -1 : t;
  const old = el.querySelector?.('b:not(.out)');
  if (old && !first) { old.classList.add('out'); setTimeout(() => old.remove(), RULER.swap * 1000 + 60); }
  else if (old) old.remove();
  const b = document.createElement('b'); b.innerHTML = words(km); if (!first) b.classList.add('in');
  el.appendChild(b); state.textW = b.offsetWidth || 0;
}
// the words were written again (language): measure them again on the next frame
export function resetRuler(el) { state.km = 0; state.textW = 0; el.replaceChildren?.(); }
