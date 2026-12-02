// Art direction (the miniature model is the default since 11-25; docs/map-rules.md 3.5): 'model' draws the whole map as one tabletop model under one light —
// the close view's sun and sky, real light and shadow on the ground, the close view's colours at every distance, soft
// (not faceted) trees — where 'classic' keeps the painted bird's-eye map with a separate close view.
// ?art=model / ?art=classic picks one and remembers it; setArt() switches and reloads (most of it is compiled in).
// No scene or DOM state: quality.js, scene.js, ground.js, daytime.js, seasons.js and the tree materials read from here.
import { MODEL_CAMERA_DISTANCE } from './camera-pose.js';
const KEY = 'nm-art', query = new URLSearchParams(globalThis.location?.search || ''), asked = query.get('art');
let saved = null, profile = null;
try { saved = localStorage.getItem(KEY); profile = localStorage.getItem('nm-scene-profile'); } catch { /* the address alone decides */ }
const tool = !!globalThis.NIIGATA_SCENE_RECIPE || query.has('clean'); // (fixed-frame tools keep the classic picture unless the address asks)
// A light launch must stay light, even when the browser previously saved the model art.
// Keep that preference dormant so switching back to full scene can restore it.
const quality = query.get('quality');
const requestedLite = quality === 'lite' || quality === 'low';
// The miniature model is the map's own look now (user 11-25), no longer a comparison to switch on:
//   · the whole scene (full profile: quality.js) is the model unless the viewer chose the classic map (the setting, or
//     ?art=classic); ?art=model asks for it outright, as before;
//   · the light scene (the first visit's default, and ?quality=lite) cannot carry the model's shadows and picture pass,
//     so it takes what costs nothing: the model's colours and its lamp (`mini`: seasons.js, daytime.js);
//   · fixed-frame tools keep the classic picture unless the address asks, so their recorded frames stay comparable.
const classic = asked === 'classic' || (asked !== 'model' && saved === 'classic');
const inspect = ['review', 'dev', 'perf', 'bakeForest', 'bakeTerrain', 'bakeFields'].some(key => query.has(key));
const fullScene = quality === 'high' || quality === 'full' || profile === 'full' || inspect;
const mini = asked === 'model' || (!classic && !tool);
const model = mini && !requestedLite && (asked === 'model' || fullScene);
export const ART = Object.freeze({ model, mini });
if (asked === 'model' || asked === 'classic') try { localStorage.setItem(KEY, asked); } catch { /* not remembered */ }
if (ART.model) globalThis.document?.documentElement.classList.add('art-model'); // (css/map.css: the labels as paper tags)
export function setArt(enabled, lite) {
  const url = new URL(location.href), id = enabled ? 'model' : 'classic';
  // A direct ?art=model link can select full quality on its own. Keep that scene when editing its look.
  if (!lite && asked === 'model' && !quality && !fullScene) url.searchParams.set('quality', 'full');
  try {
    localStorage.setItem(KEY, id);
    if (tool) url.searchParams.set('art', id);
    else url.searchParams.delete('art');
  } catch {
    url.searchParams.set('art', id);
    if (lite && !requestedLite) url.searchParams.set('quality', 'lite');
  }
  if (url.href === location.href) location.reload(); else location.replace(url.href);
}
// The model's light: what the close view had (scene.js NEAR_TONE until 11-19), now at every distance. The sun carries
// more of the light and is a little warm, the sky less and cool, and what faces down takes the ground's warm bounce.
// How warm the model's picture is: 1 as first set on 11-25, 0 without the extra warmth (the sun and the bounce as before that
// day, the grade's tint neutral). The warmth is laid on twice, in the light and again in the grade (MINI below), each
// taking about a sixth of the blue; together the whole picture leans orange. ?warm=0…1 to compare.
export const WARM = (() => { const v = parseFloat(query.get('warm')); return Number.isFinite(v) ? Math.max(0, Math.min(1.5, v)) : .4; })(); // (.4 since 11-25: at 1 the whole picture read as too warm, user)
const warmly = (plain, warm) => plain.map((v, i) => +(v + (warm[i] - v) * WARM).toFixed(4));
export const MODEL_LIGHT = Object.freeze({ sun: warmly([1.1, 1, .84], [1.24, 1, .66]), sky: [.96, .97, 1.06], ground: warmly([1.2, 1.05, .8], [1.3, 1.05, .72]), sunGain: 1.38, skyGain: .56,
  // bounce: the sunlit ground throws light back up — walls, eaves and the shade side of things take this much more of the
  // ground's warm light by day (the same everywhere: it does not know which ground is lit or what colour it is)
  bounce: 1.7 });
// (11-25, after the Tiny Glade replica study, docs/art-baseline: there the sun is about seven times the sky and strongly
// warm, and the shade is warm too, lit by what the ground throws back and not by blue sky. So the sun is warmer and
// carries more, the sky is nearly neutral and carries less, the bounce is stronger.)

// The miniature grade, one for every distance (cozy-lens.js FilmPass): the picture is a painted model on a table under
// a low warm lamp. shade / lit: what the dark and the bright tones are multiplied by (both warm: shade is never blue);
// loud / quiet: colours stronger than a painted model's are drawn in (chroma from loud[0], by `quiet` at loud[1]), so a
// toy-red gate or a lime field sits with the rest; olive: how far greens lean to yellow; teal: how far blues lean to green.
// rich: quiet colours (fields, grass, walls) are given this much more colour first; depth: a further S-curve, so shade
// has weight and the model does not look washed out.
export const MINI = Object.freeze({ shade: warmly([1, 1, 1], [1.1, .97, .84]), lit: warmly([1, 1, 1], [1.085, 1, .85]), loud: [.5, .95], quiet: .42, olive: +(.3 * Math.min(1, WARM)).toFixed(3), teal: .42, rich: 1.22, depth: .5,
  // deep: water is a darker sheet than the land around it (poured resin, not blue paint); snow: how far near-white is
  // drawn back to white, so snow and sand under the warm lamp do not go cream
  deep: .3, snow: .7 });

// The grade itself, as GLSL (display-linear colour in and out). One text for both pictures: the whole scene applies it in
// its picture pass (cozy-lens.js FilmPass); the light scene has no picture pass, so its materials apply it themselves
// where they apply the tone curve (scene.js) — the same colours for one more sum per pixel, no extra screen-sized pass.
const n = v => v.toFixed(2);
export const MINI_GLSL = /* glsl */`
vec3 miniSplit( vec3 film ) { // shade and lit tones both warm
  return film * mix( vec3( ${MINI.shade.join(', ')} ), vec3( ${MINI.lit.join(', ')} ), smoothstep( .04, .5, dot( film, vec3( .2126, .7152, .0722 ) ) ) ); }
vec3 miniGrade( vec3 film ) {
  float mx = max( film.r, max( film.g, film.b ) ), mn = min( film.r, min( film.g, film.b ) ), chroma = ( mx - mn ) / max( mx, 1e-4 ), ml = dot( film, vec3( .2126, .7152, .0722 ) );
  film = max( mix( vec3( ml ), film, ${n(MINI.rich)} * ( 1. - ${n(MINI.quiet)} * smoothstep( ${n(MINI.loud[0])}, ${n(MINI.loud[1])}, chroma ) ) ), 0. );
  film = mix( film, film * film * ( 3. - 2. * film ), ${n(MINI.depth)} );
  float green = clamp( ( film.g - max( film.r, film.b ) ) * 5., 0., 1. ), cyan = clamp( ( film.g - film.r ) * 6., 0., 1. ), blue = clamp( ( film.b - max( film.r, film.g ) ) * 5., 0., 1. ) * cyan; // (cyan: water and sky blues, not a flower's violet)
  film.r += green * ( film.g - film.r ) * ${n(MINI.olive)};
  float bg = ( film.b - film.g ) * ${n(MINI.teal)} * blue; film.g += bg; film.b -= bg;
  float water = clamp( ( film.b - film.r ) * 3., 0., 1. ) * clamp( ( film.b - film.g * .85 ) * 8., 0., 1. ) * cyan;
  film *= 1. - water * ${n(MINI.deep)} * vec3( 1., .9, 1.1 );
  mx = max( film.r, max( film.g, film.b ) ); mn = min( film.r, min( film.g, film.b ) );
  float white = smoothstep( .3, .6, mn ) * ( 1. - smoothstep( .35, .7, ( mx - mn ) / max( mx, 1e-4 ) ) );
  return mix( film, mx * vec3( 1., .985, .95 ), white * ${n(MINI.snow)} ); }`;

// How far the model's land colours are drawn in toward grey (palettes.js MODEL_KEEP, fields.js MODEL_FIELD): 1 is the
// full share written there, 0 leaves the bird's-eye colours. With the close view's tone curve at every distance
// (near-houses.js) half is enough: compared in the Nagaoka pilot, autumn, at 0, .5 and 1. ?artmute=0…1 to compare.
export const ART_MUTE = (() => { const v = parseFloat(query.get('artmute')); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : .5; })();

// the tabletop (tabletop.js): how far out the camera goes in the model art — the whole board of Japan in view
export const MODEL_FARTHEST = MODEL_CAMERA_DISTANCE;
