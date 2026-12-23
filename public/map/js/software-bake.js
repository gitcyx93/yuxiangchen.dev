// The rules behind the software tier's ground picture (software-scene.js): how big it is, what state it was drawn for,
// and when it has to be drawn again. No renderer and no clock in here, so they can be checked without a browser.
//
// The ground's own shader is what a software rasteriser cannot afford per frame, so it is drawn once from straight
// above into a picture and the map then shows that picture. The picture is only right for the state it was drawn in:
// the season, the hour, the snow, the tiles that were there. Those are read each frame as a list of numbers
// (stateOf) and compared; a change redraws the picture, but only once the change has come to rest, because a redraw
// costs seconds of that same shader and a season or an hour passes through hundreds of states on its way.

// Pixels of the picture for a rectangle of the map ([west, east, north, south] in map units), the longer side held to
// `limit`. (About 12 pixels a map unit over the whole region is 2048 across.)
export function bakeSize([west, east, north, south], perUnit, limit = 2048) {
  const w = Math.abs(east - west), h = Math.abs(south - north), k = Math.min(perUnit, limit / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

// The picture is drawn a band of rows at a time, one band a frame, so the map keeps moving while it is made.
// Rows count from the picture's bottom, as the renderer's scissor does: [[from, rows], …], no gaps, no overlap.
export function bakeBands(height, rows) {
  const bands = [], step = Math.max(1, Math.floor(rows));
  for (let from = 0; from < height; from += step) bands.push([from, Math.min(step, height - from)]);
  return bands;
}

// The camera's slice for one band: the orthographic camera looks straight down with the picture's top at `top` and its
// bottom at `bottom` (camera units); a band covers rows from..from+rows of `height`. With the slice the renderer drops
// every tile outside the band instead of running their vertices for nothing.
export function bandFrustum(top, bottom, height, from, rows) {
  const at = row => bottom + (top - bottom) * row / height;
  return { bottom: at(from), top: at(from + rows) };
}

// Uniforms that are not state: clocks (uWindT, uShoreT, uWaterT), the haze (it is laid over the picture afterwards,
// by the camera's own distance) and what follows the camera, which the picture is drawn without (software-scene.js).
export const NOT_STATE = /^(?:fog\w*|u\w*T|uLakeWake\w*|uSeaZoom|uTerrainDistance|uTreeTypify|uHouseTypify|uShowFocal|uFieldNear|uCityDistance)$/;

// One value → numbers appended to `out`: a number, a colour, a vector, a list of those; a texture counts by which
// picture it is (id and version), so a repainted or replaced map is a change too. Lists are read to 64 entries.
export function stateOfValue(value, out) {
  if (typeof value === 'number') out.push(value);
  else if (typeof value === 'boolean') out.push(value ? 1 : 0);
  else if (value == null || typeof value !== 'object') out.push(-1);
  else if (value.isTexture) out.push(value.id ?? 0, value.version ?? 0);
  else if (value.isColor) out.push(value.r, value.g, value.b);
  else if (typeof value.x === 'number') { out.push(value.x, value.y); if (typeof value.z === 'number') out.push(value.z); if (typeof value.w === 'number') out.push(value.w); }
  else if (typeof value.length === 'number') for (let i = 0, n = Math.min(value.length, 64); i < n; i++) stateOfValue(value[i], out);
  else if (value.elements) stateOfValue(value.elements, out);
  else out.push(-1);
  return out;
}
// A material's compiled uniforms ({ name: { value } }) → numbers, the non-state ones left out.
export function stateOf(uniforms, out = [], skip = NOT_STATE) {
  for (const name in uniforms) if (!skip.test(name)) stateOfValue(uniforms[name]?.value, out);
  return out;
}

// How far two states are apart: the largest difference of any one number (∞ where they are not the same list).
export function stateDistance(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let far = 0;
  for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d > far || d !== d) far = d !== d ? Infinity : d; }
  return far;
}

// When to redraw. check(state, now, changing) once a frame → 'keep' | 'wait' | 'bake'; drawn(state) after a redraw;
// drift(state): how far the state is from what the picture shows (∞ with no picture).
//   tolerance: how far the state may drift from what the picture shows before it counts (the clock creeps the sun
//              along all day in steps far smaller than anyone sees: those must not redraw the ground every few seconds)
//   still:     a step smaller than this from one frame to the next is rest, not a change in progress
//   settle:    how long the state must rest (and nothing report itself as changing: motion-law.js) before the redraw
//   patience:  a state that never rests is drawn anyway after this long, so the ground cannot stay a season behind
export function createBakePolicy({ tolerance = .02, still = .004, settle = 350, patience = 30000 } = {}) {
  let shown = null, last = null, restFrom = 0, staleFrom = null;
  return {
    get stale() { return staleFrom !== null; },
    check(state, now, changing = false) {
      const moved = stateDistance(state, last) > still;
      last = state.slice();
      if (!shown) return 'bake'; // nothing to show yet: there is no waiting for a first picture
      if (stateDistance(state, shown) <= tolerance) { staleFrom = null; restFrom = now; return 'keep'; }
      if (staleFrom === null) { staleFrom = now; restFrom = now; }
      if (moved || changing) restFrom = now;
      return now - restFrom >= settle || now - staleFrom >= patience ? 'bake' : 'wait';
    },
    drift: state => stateDistance(state, shown),
    drawn(state) { shown = state.slice(); staleFrom = null; },
    forget() { shown = null; staleFrom = null; } // (a lost graphics context takes the picture with it)
  };
}
