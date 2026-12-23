// The model's picture pass (map-post-nodes.js filmColourPass with cozy-lens.js FilmPass at rest: AgX at LENS.agxExposure,
// then filmGrade with the miniature grade) worked on the CPU, for one colour at a time; and the way back from a colour
// on screen to the light that comes out as it.
// Why: everything in the scene, the sky too, goes through that pass. The sky's colours in seasons.js and daytime.js
// (DAY_BASE.skyTop, the hour's KEYS) were chosen as the colours the page shows (they were the CSS gradient behind the
// canvas); put into the scene as they are, AgX and the grade take a bright blue to a pale grey (12-16, the low-angle sky:
// 'a whole sheet of grey-white, no blue'). The sky shell (sky-dome.js) asks for the light that the pass turns into them.
// Keep in step with filmGrade and miniGrade (map-post-nodes.js): the same constants are read from LENS and MINI.
import { LENS } from './cozy-lens.js';
import { MINI } from './art.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const sat = x => Math.min(1, Math.max(0, x));
const luma = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
// column-major, as GLSL/TSL mat3(c0, c1, c2): M·v = c0·v.x + c1·v.y + c2·v.z
const mul = (m, v) => [0, 1, 2].map(i => m[0][i] * v[0] + m[1][i] * v[1] + m[2][i] * v[2]);
const TO2020 = [[.6274, .0691, .0164], [.3293, .9195, .0880], [.0433, .0113, .8956]];
const FROM2020 = [[1.6605, -.1246, -.0182], [-.5876, 1.1329, -.1006], [-.0728, -.0083, 1.1187]];
const INSET = [[.856627153315983, .137318972929847, .11189821299995], [.0951212405381588, .761241990602591, .0767994186031903], [.0482516061458583, .101439036467562, .811302368396859]];
const OUTSET = [[1.1271005818144368, -.1413297634984383, -.14132976349843826], [-.11060664309660323, 1.157823702216272, -.11060664309660294], [-.016493938717834573, -.016493938717834257, 1.2519364065950405]];
const contrastApprox = x => { const x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232; };

function agx(c, exposure) {
  let v = mul(INSET, mul(TO2020, c.map(x => Math.max(0, x) * exposure)));
  v = v.map(x => sat((Math.log2(Math.max(x, 1e-10)) + 12.47393) / 16.5));
  v = mul(OUTSET, v.map(contrastApprox)).map(x => Math.pow(Math.max(0, x), 2.2));
  return mul(FROM2020, v).map(sat);
}
function miniGrade(input) {
  let c = input.slice();
  const chroma = () => { const hi = Math.max(...c), lo = Math.min(...c); return (hi - lo) / Math.max(hi, 1e-4); };
  const keep = (1 - smooth(MINI.loud[0], MINI.loud[1], chroma()) * MINI.quiet) * MINI.rich, l0 = luma(c);
  c = c.map(x => Math.max(0, l0 + (x - l0) * keep));
  c = c.map(x => x + (x * x * (3 - 2 * x) - x) * MINI.depth);
  const green = sat((c[1] - Math.max(c[0], c[2])) * 5), cyan = sat((c[1] - c[0]) * 6);
  const blue = sat((c[2] - Math.max(c[0], c[1])) * 5) * cyan, shift = (c[2] - c[1]) * MINI.teal * blue;
  if (MINI.calm !== 0) { const leafy = sat((c[1] - Math.max(c[0], c[2])) * 8), l = luma(c); c = c.map(x => x + (l - x) * leafy * MINI.calm); }
  c = [c[0] + green * (c[1] - c[0]) * MINI.olive, c[1] + shift, c[2] - shift];
  const water = sat((c[2] - c[0]) * 3) * sat((c[2] - c[1] * .85) * 8) * cyan;
  c = c.map((x, i) => x * (1 - [1, .9, 1.1][i] * water * MINI.deep));
  const hi = Math.max(...c), lo = Math.min(...c), white = smooth(.3, .6, lo) * (1 - smooth(.35, .7, chroma()));
  return c.map((x, i) => x + (hi * [1, .985, .95][i] - x) * white * MINI.snow);
}
function filmGrade(input) {
  let c = input.map(x => x + (x * x * (3 - 2 * x) - x) * LENS.contrast);
  const l = luma(c);
  c = c.map(x => Math.max(0, l + (x - l) * LENS.colour));
  const k = smooth(.04, .5, l);
  c = c.map((x, i) => x * (1 + ((MINI.shade[i] + (MINI.lit[i] - MINI.shade[i]) * k) - 1) * LENS.split));
  return miniGrade(c);
}
// scene light (linear) → the colour on screen (display-linear, before the sRGB encoding); exposure: the renderer's
// toneMappingExposure, as FilmPass passes it on
export function filmDisplay(linear, exposure = 1.08) {
  return filmGrade(agx(linear, exposure / 1.08 * LENS.agxExposure));
}
// the scene light that comes out on screen as `display` (display-linear), found step by step from `start`. Some colours
// the pass cannot give (the grade draws pale cyan toward teal, film-look's miniGrade water term): then the nearest it can,
// within MAX_LIGHT (a damped search; the best step found is kept)
const MAX_LIGHT = 4;
export function lightForDisplay(display, exposure = 1.08, start = null) {
  const err = y => Math.hypot(...y.map((v, i) => v - display[i]));
  let x = (start || display).map(v => Math.min(MAX_LIGHT, Math.max(1e-3, v))), y = filmDisplay(x, exposure), e = err(y), damp = 1e-3;
  for (let step = 0; step < 40 && e > 2e-4; step++) {
    const J = [0, 1, 2].map(j => { const h = x.slice(); h[j] *= 1.01; const yj = filmDisplay(h, exposure); return yj.map((v, i) => (v - y[i]) / (x[j] * .01)); });
    const A = [0, 1, 2].map(i => [0, 1, 2].map(j => J[j][i])), r = y.map((v, i) => display[i] - v);
    // (Aᵀ A + damp·diag) dx = Aᵀ r
    const N = [0, 1, 2].map(i => [0, 1, 2].map(j => A.reduce((t, row) => t + row[i] * row[j], 0) + (i === j ? damp * (1 + A.reduce((t, row) => t + row[i] * row[i], 0)) : 0)));
    const g = [0, 1, 2].map(i => A.reduce((t, row, k) => t + row[i] * r[k], 0)), dx = solve3(N, g);
    if (!dx) break;
    const next = x.map((v, i) => Math.min(MAX_LIGHT, Math.max(1e-3, v + Math.max(-v * .6, Math.min(v * 1.5, dx[i]))))), yn = filmDisplay(next, exposure), en = err(yn);
    if (en < e) { x = next; y = yn; e = en; damp = Math.max(1e-6, damp * .3); } else damp *= 10;
    if (damp > 1e6) break;
  }
  return x;
}
function solve3(A, b) {
  const [a, c, e] = A, det = a[0] * (c[1] * e[2] - c[2] * e[1]) - a[1] * (c[0] * e[2] - c[2] * e[0]) + a[2] * (c[0] * e[1] - c[1] * e[0]);
  if (Math.abs(det) < 1e-12) return null;
  const col = (k, v) => A.map((row, i) => row.map((x, j) => j === k ? v[i] : x));
  const d3 = M => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  return [0, 1, 2].map(k => d3(col(k, b)) / det);
}

// The light that shows `display` as near as the pass can and never another hue: where the colour is out of reach (a pale
// sky full of colour, as spring's #bfe3f7: the curve whitens a bright colour, the grade draws pale cyan toward teal) the
// same colour a step darker, as dark as it must be (`scale`, at least .5), not the colour the plain nearest-in-RGB search
// lands on — that turned spring's sky lavender, red over green, 12-16. (ArtLab study-daynight: a day sky's green stays
// well above its red at the horizon and overhead; the design tokens' sky #80B3DB is what summer's comes to.)
// `last` is the previous answer: the same display and exposure as last time return it as it is. (Each new colour starts
// from itself, not from the last answer: from another season's light the search settles in the wrong colour.)
const REACHED = 3e-3;
export function skyLightForDisplay(display, exposure = 1.08, last = null) {
  if (last && last.exposure === exposure && last.display.every((v, i) => v === display[i])) return last;
  const fit = (s, start) => {
    const want = display.map(v => v * s), x = lightForDisplay(want, exposure, start), y = filmDisplay(x, exposure);
    return { x, e: Math.hypot(...y.map((v, i) => v - want[i])), s };
  };
  const pack = r => ({ light: r.x, x: r.x, scale: r.s, display: display.slice(), exposure });
  // a step of the clock: from the last answer at its scale, a step brighter if that holds too (one or two short searches,
  // not the whole one: relight runs as often as the clock moves). Out of reach at that scale: the whole search, from
  // the colour itself (stepping darker from the last answer drifted to far too dark a sky)
  if (last && last.exposure === exposure && last.display.every((v, i) => Math.abs(v - display[i]) < .03)) {
    let r = fit(last.scale, last.x);
    if (r.e <= REACHED) {
      if (r.s < 1) { const up = fit(Math.min(1, r.s + .02), r.x); if (up.e <= REACHED) r = up; }
      return pack(r);
    }
  }
  let best = fit(1, null);
  if (best.e > REACHED) {
    let lo = fit(.5, null), hi = 1;
    for (let k = 0; k < 7; k++) { const mid = fit((lo.s + hi) / 2, lo.x); if (mid.e <= REACHED) lo = mid; else hi = mid.s; }
    best = lo;
  }
  return pack(best);
}
