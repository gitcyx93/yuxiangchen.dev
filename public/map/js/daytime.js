// The time of day: one hour drives the sun, the moon and everything they light — the scene's sun and sky lights,
// the shadows, the sky's colours (and so the haze), the water's glints and the shaders that light themselves
// (the woods, the sea, the lakes and rivers, the mist beyond the border).
//
// The sun follows its real path over Niigata (latitude 37.9°, the declination of the season shown), turned a little
// toward the west so the usual afternoon keeps the side light the map was tuned with (art-v2, 11-05), and a high
// summer sun is kept a little lower so the ranges still show a lit and a shaded flank. The moon stands opposite the
// sun, in the sky every night; only its face follows the date (crescent, half, full: beauty first, user 11-10).
// One directional light carries both: the sun by day, the moon by night; they swap while the sun is below the
// horizon and the sky light alone carries the twilight, so the switch is never seen.
// The time of day is told by colour and not by darkness (user 11-10): mornings, dusks and nights keep values close to
// the day's, and the light on the land never comes from lower than about 22°, so the shadows stay short and soft.
//
// Hours are the sun's own time over Niigata (noon: the sun due south). Four times of day (user 11-07): morning, day,
// dusk and night. On opening, the viewer's own clock picks one (morning 5–8, day 8–16, dusk 16–20, night 20–5) and the
// sun then creeps along that time's stretch of sky with the real clock; when the clock reaches the next time, the map
// eases into it. The stretches are set by the sun's height, so a winter dusk and a summer dusk look alike. Night is
// short on purpose. Opening at night, the map starts at dusk and darkens into night with the opening flight.
// The sun-and-moon dial at the top right (when.js) lets people carry the sun to another time; it then stays there.
// For checking: ?time=morning|day|dusk|night, or an hour (?time=17.2) that then stands still; ?moon=14.8 fixes the
// moon's age in days (0 new, 7.4 first quarter, 14.8 full, 22.1 last quarter).
import { ART, MODEL_LIGHT, MODEL_NIGHT } from './art.js';
import * as THREE from 'three';
import { createStarParticles } from './particle-nodes.js';
import { scene, sun, hemi, camera, renderer, P, SEA } from './scene.js';
import { seasonWeights } from './season-blend.js';
import { WATER_LIGHT } from './water-light.js';
import { emit } from './state.js';
import { DAY_MOTION, easeStep, reducedMotion, nowMoving } from './motion-law.js';
import { GRADE } from './night-grade.js';
import { lightDirection, shownLightDirection, litDirection, lightingLevels, moonAge, moonPhase, SYNODIC } from './daylight-model.js';
import { createSkyDome } from './sky-dome.js';
import { skyShellCanShow } from './sky-cover.js';
import { stepRoomAside } from './sky-view.js';
import { skyLightForDisplay } from './film-look.js';
import { MIST } from './haze-nodes.js';
import { SEASON_AIR, seasonAmount, seasonRow } from './season-air.js';
import { updateSeaLights } from './sea-lights.js';
import { updatePlaceLights } from './place-lights.js';

const RAD = Math.PI / 180, LAT = 37.9 * RAD;
const DECL = [10, 21, -10, -21].map(d => d * RAD); // the middle of each season shown: spring, summer, autumn, winter
export const PERIODS = ['morning', 'day', 'dusk', 'night'];
// The model's sun on the land is never higher than about 36° (12-09 b4-shadow). MODEL_LIGHT (art.js) was solved for a
// field under a 35° sun and the study's reference stands at about 27° (docs/art-baseline: low light shows the miniature),
// but a summer afternoon here put it at 43.6°: short shadows tucked under their trees and houses. Above `from` the height
// eases toward `from + span`, and the sun is given as much more strength as a flat field loses by it (sin before ÷ sin
// after), so the lit land keeps its value, the shade beside it is a little deeper and every shadow about a quarter longer.
// Winter's and the mornings' and evenings' suns are under `from` and untouched.
export const MODEL_SUN = Object.freeze({ from: 30, span: 7 });
function modelCeiling(d) {
  const e = Math.asin(THREE.MathUtils.clamp(d[1], -1, 1)) / RAD; if (e <= MODEL_SUN.from) return 1;
  const to = (MODEL_SUN.from + MODEL_SUN.span * Math.tanh((e - MODEL_SUN.from) / MODEL_SUN.span)) * RAD, h = Math.hypot(d[0], d[2]) || 1;
  d[0] = d[0] / h * Math.cos(to); d[1] = Math.sin(to); d[2] = d[2] / h * Math.cos(to);
  return Math.sin(e * RAD) / Math.sin(to);
}
// how deep the model's shadows are at a low sun, as a share of the afternoon's (daylight-model.js: .6 for the map)
export const MODEL_SHADOW = Object.freeze({ low: .92 });
export const DAY = { hour: 14, speed: 0, period: 'day' }; // speed: hours per second (review only)
let lightingMix = 1;
const dayInteractions = new Set();
export const getLightingMix = () => lightingMix;
export function setLightingMix(amount) {
  if (!Number.isFinite(amount)) return false;
  lightingMix = THREE.MathUtils.clamp(amount, 0, 1); return true;
}
export function onDayInteraction(listener) { dayInteractions.add(listener); return () => dayInteractions.delete(listener); }
const dayInteraction = change => { for (const listener of dayInteractions) listener(change); };

// what the seasons give (seasons.js fills these, mixed across a season change); the hour tints them
export const DAY_BASE = {
  skyTop: new THREE.Color('#a9d3ec'), skyBottom: new THREE.Color('#fbefe0'),
  hemiSky: new THREE.Color(0xdbeaff), hemiGround: new THREE.Color(0x8c9a78), version: 0
};

// shared with shaders that light themselves: the light's direction (the sun's or the moon's), how strong the direct
// light is against the reference afternoon (0 at night under the moon's own weak light, 1 by day), and the colour the
// unlit surfaces are multiplied by (white by day)
export const DAY_UNIFORMS = {
  uLightDir: { value: new THREE.Vector3(-74, 54, 14).normalize() },
  uDirect: { value: 1 },
  uDayLight: WATER_LIGHT.uDayLight,
  uLights: { value: 0 }, // 0 by day … 1 at night: windows and town glow (houses.js, ground.js)
  // what the unpainted paper is multiplied by (paper.js; ground.js, tabletop.js): the day's tint, and at night the model's
  // paper falls back into the dim (art.js MODEL_NIGHT.paper)
  uPaperLight: { value: new THREE.Color(1, 1, 1) },
  // the woods by night (art.js MODEL_NIGHT.deep.woods): how many times the rest of the dark land they are (1 by day), and
  // uDayLight times that, for the trees that light themselves (forest-nodes.js, the native forest)
  uWoodsNight: { value: 1 }, uWoodsDay: { value: new THREE.Color(1, 1, 1) },
};

// Where the sun and the moon are drawn in the sky: the light's own direction, but low over the horizon (at most about
// 11° up), so a low camera can see them all day (user 11-07: at least half of the real one in view, more low views).
// Their reflections on the water use the same, so path and disc line up.
const directionSample = { direction: [0, 0, 0], elevation: 0 }, shownSample = [0, 0, 0], lightSample = {};
function shownDirection(dir, out) {
  return out.fromArray(shownLightDirection(dir.toArray(shownSample), 1, shownSample));
}
function artDirection(hour, decl, out) {
  const value = lightDirection(hour, decl, 1, directionSample); out.fromArray(value.direction); return value.elevation;
}

// ---------- the look at each sun elevation (degrees) ----------
// sky: the top and the horizon of the gradient behind the map; light: the sun's colour and strength (×π); sky light:
// its colour and strength; day: what the unlit surfaces are multiplied by. Day keeps the seasons' own sky (null).
const C = h => new THREE.Color(h);
const KEYS = [
  { el: -18, top: C('#0b1640'), bot: C('#2a3d80'), sky: C(0x5a72c4), skyI: .44, gnd: C(0x2c3658), day: C(0x8c9cd2) },
  { el: -9, top: C('#13214e'), bot: C('#3a4a8c'), sky: C(0x6276c2), skyI: .44, gnd: C(0x343c5c), day: C(0x8e9ccc) },
  { el: -4, top: C('#2a3a78'), bot: C('#9a94b8'), sky: C(0x8090c4), skyI: .5, gnd: C(0x4c5068), day: C(0xa8a8c8) },
  // (user 11-10: the morning and dusk tints were too strong, the dusk too red — the map stays clear first; a low sun
  // only warms the picture a little)
  { el: 0, top: C('#6a8cc4'), bot: C('#f0cdb6'), sky: C(0xc8c8d8), skyI: .58, gnd: C(0x74706a), day: C(0xd4d0d4) },
  { el: 5, top: C('#86b0dc'), bot: C('#fbdfc6'), sky: C(0xe6e0de), skyI: .64, gnd: C(0x8a8672), day: C(0xf6eee6) },
  { el: 14, top: null, bot: C('#fdeedc'), sky: null, skyI: .64, gnd: null, day: C(0xfff8f0) },
  { el: 26, top: null, bot: null, sky: null, skyI: .62, gnd: null, day: C(0xffffff) },
];
const SUN_COLOUR = [[-2, C(0xffc49a)], [3, C(0xffd0a8)], [10, C(0xffdab6)], [20, C(0xffe2c0)], [30, C(0xffe7c8)]];
// the sun's own disc, and the glow it leaves along the horizon (sky-dome.js)
const DISC_COLOUR = [[-3, C(0xff8a48)], [1, C(0xff9a50)], [5, C(0xffb45e)], [11, C(0xffd27a)], [24, C(0xfff0b4)]];
const HORIZON_COLOUR = [[-10, C(0x9a80a8)], [-4, C(0xf0a488)], [1, C(0xffb880)], [8, C(0xffcf96)], [16, C(0xffe2b4)]];
// the model's night (art.js MODEL_NIGHT): a paler moon, a slate sky, a warm bounce; they come in with the night's share
const NIGHT = ART.model && MODEL_NIGHT.on ? { sky: C(MODEL_NIGHT.sky), ground: C(MODEL_NIGHT.ground), day: C(MODEL_NIGHT.day), paper: new THREE.Color(...MODEL_NIGHT.paper), gain: MODEL_NIGHT.moonGain,
  deep: MODEL_NIGHT.deepOn ? MODEL_NIGHT.deep.light : 1, woods: MODEL_NIGHT.deepOn ? MODEL_NIGHT.deep.woods : 1, deepPaper: new THREE.Color(...(MODEL_NIGHT.deepOn ? MODEL_NIGHT.deep.paper : [1, 1, 1])) } : null; // (deep: the dark night, the default; ?night=bright is without it)
const MOON_COLOUR = C(NIGHT ? MODEL_NIGHT.moon : 0xa8bcff); // a bright, cool moon: night is told by colour, not by darkness (user 11-07)

function ramp(stops, el, out) { // stops: [el, Color]
  if (el <= stops[0][0]) return out.copy(stops[0][1]);
  for (let i = 1; i < stops.length; i++) if (el <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i];
    return out.copy(ca).lerp(cb, (el - a) / (b - a));
  }
  return out.copy(stops[stops.length - 1][1]);
}
// a key's colour, with null meaning the seasons' own colour
function keyRamp(field, el, base, out) {
  if (el <= KEYS[0].el) return out.copy(KEYS[0][field] ?? base);
  for (let i = 1; i < KEYS.length; i++) if (el <= KEYS[i].el) {
    const t = (el - KEYS[i - 1].el) / (KEYS[i].el - KEYS[i - 1].el);
    return out.copy(KEYS[i - 1][field] ?? base).lerp(KEYS[i][field] ?? base, t);
  }
  return out.copy(KEYS[KEYS.length - 1][field] ?? base);
}
function keyNumber(field, el) {
  if (el <= KEYS[0].el) return KEYS[0][field];
  for (let i = 1; i < KEYS.length; i++) if (el <= KEYS[i].el)
    return THREE.MathUtils.lerp(KEYS[i - 1][field], KEYS[i][field], (el - KEYS[i - 1].el) / (KEYS[i].el - KEYS[i - 1].el));
  return KEYS[KEYS.length - 1][field];
}

// ---------- the sky, the sun and the moon ----------
// Drawn on a shell around the camera (sky-dome.js): seen only when the camera is low enough to show the sky near the
// horizon (close in, tilted). Hills in front hide them; the haze does not touch them.
// In the model (12-16, redo-sky) the shell is the sky itself wherever a view shows it, opaque, in one drawing with the
// sun and the moon: at the horizon the far air's colour (so the hazed land runs into it), above it the season's sky, as
// the light the picture pass turns into that colour (film-look.js). The close view's second shell (sky-dome.js
// createSkyBackdrop) is no longer drawn; the other arts keep the page's gradient behind the canvas.
const sky = createSkyDome(), SKY = sky.uniforms;
scene.add(sky.mesh);
const SKY_OWN = ART.model;
// what the time of day asks for; placeSky leaves them out of a view where the shell cannot show (sky-cover.js)
let skyWanted = sky.mesh.visible, starsWanted = false;
// whether this view shows the sky (placeSky; cloud-cards.js reads it): open, the shell can show; low, the room has
// stepped aside for it (sky-view.js)
export const SKY_VIEW = { open: false, low: false };
// the sky's colours, for the clouds to take theirs from (cloud-cards.js)
export const skyLights = () => SKY;
// the sky's two colours of this hour and season, before uSkyTop's correction for the picture pass (own-windows.js: the sky in a window)
export const skyColours = () => ({ top, horizon: bot });
let skyTopFound = null;

// Stars: most are small soft points, a few are larger, warm or cool, with a soft halo, and all of them twinkle a
// little. They fade in after dusk and are seen only where a low camera shows the sky.
const stars = (() => {
  const n = 620, p = new Float32Array(n * 3), col = new Float32Array(n * 3), look = new Float32Array(n * 3);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const tints = [[1, 1, 1], [1, .93, .7], [.78, .87, 1], [1, .84, .62]];
  for (let i = 0; i < n; i++) {
    const u = rnd(), a = rnd() * Math.PI * 2, y = .02 + u * .98, r = Math.sqrt(1 - y * y), big = rnd() < .07;
    p.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
    const t = tints[big ? 1 + Math.floor(rnd() * 3) : rnd() < .7 ? 0 : 1 + Math.floor(rnd() * 3)], b = big ? 1 : .5 + .5 * rnd() ** 2;
    col.set([t[0] * b, t[1] * b, t[2] * b], i * 3);
    look.set([big ? 8 + 5 * rnd() : 2 + 2.4 * rnd(), rnd() * 6.283, .6 + 1.8 * rnd()], i * 3); // size (px), twinkle phase and speed
  }
  const m = createStarParticles({ positions: p, colors: col, looks: look });
  m.renderOrder = -1.5; m.frustumCulled = false; m.visible = false; scene.add(m); return m; // (over the sky shell, -2; under the clouds, -1)
})();

// The labels step back a little at night, so they don't glare against the dark map (map.css .is-night #labels did it
// with a timed fade when the night passed half way): here they follow the night's own amount, so a time of day that
// is played quickly (trip-mode.js) or dragged dims them with the picture, never on a timer of their own.
let labelsEl = null, labelsDim = '';
function dimLabels(night) {
  labelsEl ||= document.getElementById?.('labels') || null; if (!labelsEl) return;
  const k = Math.round(THREE.MathUtils.smoothstep(night, .2, .8) * 100) / 100;
  const filter = k > 0 ? `brightness(${(1 - .14 * k).toFixed(3)}) saturate(${(1 - .08 * k).toFixed(3)})` : 'none';
  if (filter === labelsDim) return; labelsDim = filter;
  labelsEl.style.transition = 'none'; labelsEl.style.filter = filter;
}

// ---------- every frame ----------
const sunDir = new THREE.Vector3(), moonDir = new THREE.Vector3(), tmp = new THREE.Color();
const sunShown = new THREE.Vector3(), moonShown = new THREE.Vector3();
const top = new THREE.Color(), bot = new THREE.Color(), fog = new THREE.Color(), tmp2 = new THREE.Color(), mistWarm = [1, 1, 1];
const root = document.documentElement.style;
let skyTime = 0, lastHour = NaN, lastDecl = NaN, lastVersion = -1, lastMix = NaN, lastMoon = NaN, lastTop = '', lastBot = '';
const NIGHT_UP = Math.sin(40 * RAD);
const nightDir = new THREE.Vector3(), litDir = new THREE.Vector3(), toSun = new THREE.Vector3(), phaseSample = {};
// The moon's light on the land: from the moon's side of the sky, but turning at an even pace through the night and
// over a third of the moon's own way (user 11-14: a night played in a few seconds turned the shadows round in a flash:
// a high moon swings from east to west within an hour of midnight), and always falling from at least 40° up (a sinking
// moon must not dim the land on the way to dawn). The disc in the sky keeps its true way.
const MOON_SWEEP = .35, NIGHT_EL = Math.asin(NIGHT_UP), moonSample = { direction: [0, 0, 0], elevation: 0 };
const azimuthAt = (hour, decl) => { const d = lightDirection(hour, decl, 1, moonSample).direction; return Math.atan2(d[0], d[2]); };
function nightLight(decl, out) {
  const md = -decl, half = Math.acos(THREE.MathUtils.clamp(-Math.tan(LAT) * Math.tan(md), -1, 1)) / RAD / 15; // transit to setting, hours
  const south = azimuthAt(12, md), toSet = Math.atan2(Math.sin(azimuthAt(12 + half, md) - south), Math.cos(azimuthAt(12 + half, md) - south));
  const along = THREE.MathUtils.clamp((((DAY.hour + 12) % 24 + 24) % 24 - 12) / Math.max(half, .1), -1, 1); // −1 risen … 0 south … 1 set
  const a = south + along * toSet * MOON_SWEEP, e = Math.max(Math.asin(THREE.MathUtils.clamp(moonDir.y, -1, 1)), NIGHT_EL);
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}
export const DAY_STATE = { sunElevation: 0, moonElevation: 0, night: 0, lightingMix: 1, sunDir, moonDir, moonAge: 0, moonLit: 1 };

// The moon's age in days: the date's, unless one is fixed for checking (?moon=, setMoonAge; null follows the date again)
const MOON = { fixed: null };
{ const q = parseFloat(new URLSearchParams(location.search).get('moon')); if (Number.isFinite(q)) MOON.fixed = ((q % SYNODIC) + SYNODIC) % SYNODIC; }
export const getMoonAge = () => MOON.fixed ?? moonAge();
export function setMoonAge(days) {
  if (days !== null && !Number.isFinite(days)) return false;
  MOON.fixed = days === null ? null : ((days % SYNODIC) + SYNODIC) % SYNODIC; return true;
}

let declinationOverride = null;
function declination() { if (declinationOverride !== null) return declinationOverride; let d = 0; for (let i = 0; i < 4; i++) d += DECL[i] * seasonWeights[i]; return d; }
// the sun of a given date over another season's colours (trip-mode.js: December's short day with autumn's look);
// degrees, null for the season's own
export function setSunDeclination(deg) { declinationOverride = Number.isFinite(deg) ? deg * RAD : null; }

export function updateDaytime(dt) {
  const decl = declination();
  skyTime += dt; stepClock(dt, decl);
  const hourKey = Math.round(DAY.hour * 1e4), declKey = Math.round(decl * 1e4), moonKey = Math.round(getMoonAge() * 100);
  // Keep the clock's existing precision, but always apply the exact fill endpoint.
  if (hourKey !== lastHour || declKey !== lastDecl || DAY_BASE.version !== lastVersion || lightingMix !== lastMix || moonKey !== lastMoon) {
    lastHour = hourKey; lastDecl = declKey; lastVersion = DAY_BASE.version; lastMix = lightingMix; lastMoon = moonKey; relight(decl);
  }
  placeSky();
}

function relight(decl) {
  const el = artDirection(DAY.hour, decl, sunDir);
  const age = lastMoon / 100, mel = artDirection((DAY.hour + 12) % 24, -decl, moonDir), phase = moonPhase(age, phaseSample);
  DAY_STATE.sunElevation = el; DAY_STATE.moonElevation = mel; DAY_STATE.moonAge = age; DAY_STATE.moonLit = phase.lit;
  DAY_STATE.lightingMix = lightingMix;

  // the direct light: the moon's by night, the sun's by day, and across the twilight one turning into the other
  // (direction, colour and strength together), so nothing dips or jumps on the way
  const light = lightingLevels(el, mel, lightingMix, lightSample), { sun: sunK, night, moon: moonK } = light;
  DAY_STATE.night = night;
  sun.shadow.intensity = light.shadow;
  // (the model, 12-09 b4-shadow: a morning's and an evening's long shadows are where the miniature reads most, so they
  // stay nearly as deep as the afternoon's — MODEL_SHADOW.low of it at a low sun, where the map has .6; the moon's and the
  // crossing at twilight as before)
  if (ART.model) { const day = MODEL_SHADOW.low + (1 - MODEL_SHADOW.low) * THREE.MathUtils.smoothstep(el, 6, 28);
    sun.shadow.intensity = (day + (.5 - day) * night) * (1 - 4 * sunK * night); }
  // (the light on the land keeps a height the plain can use: daylight-model.js litDirection)
  nightLight(decl, nightDir);
  litDirection(sunDir.toArray(shownSample), shownSample);
  const raise = ART.model ? modelCeiling(shownSample) : 1;
  litDir.fromArray(shownSample).multiplyScalar(sunK).addScaledVector(nightDir, 1 - sunK);
  if (litDir.lengthSq() < 1e-4) litDir.set(0, 1, 0); litDir.normalize();
  // (the dark night comes after the dusk's colour and the lamps: art.js MODEL_NIGHT.deep.dusk)
  const dark = NIGHT ? 1 - THREE.MathUtils.smoothstep(el, ...MODEL_NIGHT.deep.dusk) : 0;
  if (NIGHT) light.moonIntensity *= NIGHT.gain * (1 + (NIGHT.deep - 1) * dark);
  const total = light.sunIntensity * (1 + (raise - 1) * sunK) + light.moonIntensity, share = total > 0 ? light.sunIntensity / total : sunK;
  sun.userData.dir = litDir; ramp(SUN_COLOUR, el, tmp); sun.color.copy(MOON_COLOUR).lerp(tmp, share); sun.intensity = total;
  DAY_UNIFORMS.uLightDir.value.copy(litDir); DAY_UNIFORMS.uDirect.value = sunK + light.moonDirect;
  WATER_LIGHT.uSunColour.value.copy(MOON_COLOUR).multiplyScalar(.55 * moonK).lerp(tmp, sunK);

  // the sky light, and the sky behind the map
  keyRamp('sky', el, DAY_BASE.hemiSky, hemi.color); hemi.intensity = keyNumber('skyI', el) * Math.PI * light.skyScale;
  keyRamp('gnd', el, DAY_BASE.hemiGround, hemi.groundColor);
  if (NIGHT) { hemi.color.lerp(NIGHT.sky, night); hemi.groundColor.lerp(NIGHT.ground, night); hemi.intensity *= 1 + (NIGHT.deep - 1) * dark; }
  // the model's light (art.js): by day the sun carries more of the light and the sky less, warm against cool
  // (sun : sky about 7 : 1, all the indirect light tilted warm, the bounce greyed then warmed: art.js MODEL_LIGHT)
  if (ART.mini) { const k = sunK, g = (v, i) => 1 + (v[i] - 1) * k, L = MODEL_LIGHT, w = seasonWeights[3]; // (mini: also the light scene, art.js)
    const sunTint = L.sun.map((v, i) => v + (L.winter.sun[i] - v) * w), tilt = L.indirect.map((v, i) => v + (L.winter.indirect[i] - v) * w);
    sun.color.setRGB(sun.color.r * g(sunTint, 0), sun.color.g * g(sunTint, 1), sun.color.b * g(sunTint, 2)); sun.intensity *= 1 + (L.sunGain - 1) * k;
    if (ART.model) { // (12-09, b5-shadow: the sky's share keeps some of its blue, the bounce is a pale grey: art.js MODEL_LIGHT.shade)
      const S = L.shade, sky = S.sky.tint, bt = S.bounce.tint;
      hemi.color.setRGB(hemi.color.r * g(sky, 0), hemi.color.g * g(sky, 1), hemi.color.b * g(sky, 2)); hemi.intensity *= 1 + (L.skyGain * S.sky.gain - 1) * k;
      const gc = hemi.groundColor, grey = .2126 * gc.r + .7152 * gc.g + .0722 * gc.b, b = S.bounce.gain;
      gc.setRGB(gc.r + (grey * bt[0] * b - gc.r) * k, gc.g + (grey * bt[1] * b - gc.g) * k, gc.b + (grey * bt[2] * b - gc.b) * k);
    } else {
    hemi.color.setRGB(hemi.color.r * g(tilt, 0), hemi.color.g * g(tilt, 1), hemi.color.b * g(tilt, 2)); hemi.intensity *= 1 + (L.skyGain - 1) * k;
    const gc = hemi.groundColor, grey = (.2126 * gc.r + .7152 * gc.g + .0722 * gc.b) * L.groundGrey * k, keep = 1 - L.groundGrey * k, b = 1 + (L.bounce - 1) * k;
    gc.setRGB((gc.r * keep + grey) * g(tilt, 0) * b, (gc.g * keep + grey) * g(tilt, 1) * b, (gc.b * keep + grey) * g(tilt, 2) * b); } }
  keyRamp('top', el, DAY_BASE.skyTop, top); keyRamp('bot', el, DAY_BASE.skyBottom, bot);
  // the far air: the sky toward the horizon. The model's (12-09) leans to the horizon's colour, not the sky above, so the
  // far land pales toward a warm haze, not toward blue; its low mist takes the horizon's colour warmed by the sunlit
  // land under it (haze-nodes.js MIST; the study: the ground mist takes the ground's light)
  fog.copy(bot).lerp(top, ART.model ? .45 : .8); scene.fog.color.copy(fog);
  // (12-09, b2-look: how much mist follows the season — thin in summer, thick in winter, and winter's is not warmed: the
  // study's winter cold comes from its mist, not from a blue grade. 12-15: each of the four seasons its own amount, start
  // and warmth, season-air.js SEASON_AIR.mist, mixed by the season's weights)
  if (ART.model) { const air = SEASON_AIR.mist, warm = seasonRow(air.warm, seasonWeights, mistWarm);
    MIST.colour.value.copy(bot).lerp(top, .15).multiply(tmp.setRGB(warm[0], warm[1], warm[2]).lerp(tmp2.setRGB(1, 1, 1), 1 - sunK));
    MIST.amount.value = seasonAmount(air.amount, seasonWeights); MIST.start.value = seasonAmount(air.start, seasonWeights); }
  // the sky shell (12-16): the far air at the horizon, the season's (and the hour's) sky above, as the screen is to show it
  SKY.uSkyHorizon.value.copy(fog);
  // (the hue kept and, where the pass cannot show so pale and full a colour, a step darker: film-look.js skyLightForDisplay)
  if (SKY_OWN) { skyTopFound = skyLightForDisplay([top.r, top.g, top.b], light.exposure, skyTopFound); SKY.uSkyTop.value.setRGB(...skyTopFound.light); }
  keyRamp('day', el, tmp.setRGB(1, 1, 1), DAY_UNIFORMS.uDayLight.value);
  if (NIGHT) DAY_UNIFORMS.uDayLight.value.lerp(NIGHT.day, night).multiplyScalar(1 + (NIGHT.deep - 1) * dark);
  DAY_UNIFORMS.uDayLight.value.multiplyScalar(light.unlitScale);
  // (not under winter's snow: the white hills already stand well above the paper there, and lifted they glowed)
  DAY_UNIFORMS.uWoodsNight.value = NIGHT ? 1 + (NIGHT.woods - 1) * dark * (1 - seasonWeights[3]) : 1;
  DAY_UNIFORMS.uWoodsDay.value.copy(DAY_UNIFORMS.uDayLight.value).multiplyScalar(DAY_UNIFORMS.uWoodsNight.value);
  DAY_UNIFORMS.uPaperLight.value.copy(DAY_UNIFORMS.uDayLight.value);
  // (the dark night: the paper takes half of the land's further dimming in stops, so it stays a sheet and not a black hole)
  if (NIGHT) DAY_UNIFORMS.uPaperLight.value.multiply(tmp2.setRGB(1, 1, 1).lerp(NIGHT.paper, night)).multiply(tmp2.setRGB(1, 1, 1).lerp(NIGHT.deepPaper, dark));
  const t = top.getStyle(), b = bot.getStyle();
  if (t !== lastTop) { root.setProperty('--sky-top', t); lastTop = t; }
  if (b !== lastBot) { root.setProperty('--sky-bot', b); lastBot = b; }
  // a little more exposure at night so the map stays readable: a storybook night, not a black one
  renderer.toneMappingExposure = light.exposure;
  document.documentElement.classList.toggle('is-night', night > .5);
  dimLabels(night); // the labels dim a little at night
  GRADE.amount = light.grade; // the existing night grade is independent of the fill demonstration
  DAY_UNIFORMS.uLights.value = THREE.MathUtils.smoothstep(-el, -4, 6); // the lights come on around sunset

  shownDirection(sunDir, sunShown); shownDirection(moonDir, moonShown);
  // the sun's path on the water follows whichever is up
  if (el > -3.5) { WATER_LIGHT.uPathDir.value.copy(sunShown); WATER_LIGHT.uPathColour.value.copy(sun.color).multiplyScalar(.5 + .9 * (1 - THREE.MathUtils.smoothstep(el, 5, 35))).multiplyScalar(THREE.MathUtils.smoothstep(el, -3, 1)); }
  // (the moon's path comes in from nothing where it takes over from the sun's, which has faded out by then)
  else { WATER_LIGHT.uPathDir.value.copy(moonShown); WATER_LIGHT.uPathColour.value.setRGB(.85, .9, 1).multiplyScalar(light.moonReflection * THREE.MathUtils.smoothstep(-el, 3.5, 7)); }

  // the sun in the sky: higher up a small pale disc, toward the horizon larger and red; and its glow along the horizon
  SKY.uSunDir.value.copy(sunShown); ramp(DISC_COLOUR, el, SKY.uSunColour.value); ramp(SUN_COLOUR, el, SKY.uSunGlow.value);
  SKY.uSun.value = THREE.MathUtils.smoothstep(el, -3, -.5);
  SKY.uSunSize.value = THREE.MathUtils.lerp(.031, .021, THREE.MathUtils.smoothstep(el, 0, 20));
  ramp(HORIZON_COLOUR, el, SKY.uHorizon.value).multiplyScalar(.38 * THREE.MathUtils.smoothstep(el, -13, -3) * (1 - THREE.MathUtils.smoothstep(el, 5, 18)));
  SKY.uHorizonDir.value.set(sunDir.x, sunDir.z).normalize();
  // the moon: a ball lit from one side by as much as the date says — from the right while it grows, from the left
  // while it shrinks, the bright edge leaning a little toward the ground
  toSun.set(-moonShown.z, 0, moonShown.x).normalize().multiplyScalar(phase.waxing ? 1 : -1); toSun.y = -.35; toSun.normalize();
  SKY.uMoonDir.value.copy(moonShown);
  SKY.uMoonLight.value.copy(toSun).multiplyScalar(Math.abs(Math.sin(phase.shown))).addScaledVector(moonShown, Math.cos(phase.shown)).normalize();
  const moonSeen = THREE.MathUtils.smoothstep(mel, -5, -1) * (.7 + .3 * night); // (paler while the sky is still light)
  SKY.uMoon.value = moonSeen; SKY.uMoonSize.value = THREE.MathUtils.lerp(.018, .022, night); // a little larger at night
  SKY.uEarthshine.value = .5 * night; SKY.uMoonHalo.value = moonSeen * night * (.5 + .5 * phase.lit);
  skyWanted = SKY_OWN || SKY.uSun.value > 0 || moonSeen > 0 || SKY.uHorizon.value.r > .002;
  paintBadgeMoon(phase);
  stars.material.uniforms.uOpacity.value = THREE.MathUtils.smoothstep(-el, 4, 14);
  starsWanted = stars.material.uniforms.uOpacity.value > .01;
}

// From above the sky is out of sight, so the sun and the moon are drawn the way an illustrated map draws them: a
// little picture at the top of the map, on the side the light comes from (user 11-07: cartoon far, real near, like
// the sea). As the camera comes down far enough to show the real sky, the picture fades and the real ones take over.
const badge = document.createElement('div');
badge.className = 'skybadge'; badge.setAttribute('aria-hidden', 'true');
badge.innerHTML = '<svg class="sun" viewBox="-24 -24 48 48"><g class="rays">' +
  Array.from({ length: 10 }, (_, i) => `<path d="M0 -15.5L2.6 -21L-2.6 -21Z" transform="rotate(${i * 36})"/>`).join('') +
  '</g><circle r="11.5"/><circle class="shine" cx="-3.5" cy="-3.5" r="3.6"/></svg>' +
  '<svg class="moon" viewBox="-24 -24 48 48"><circle class="dark" r="12.5"/><path class="lit" d=""/><circle class="star" cx="17" cy="-13" r="1.6"/><circle class="star" cx="-18" cy="9" r="1.1"/></svg>';
document.body.append(badge);
// (its opacity follows the sun and the moon frame by frame, and the sun's picture gives way to the moon's only while
// neither is shown: map.css's timed fades would let one be seen jumping to the other's place)
badge.style.transition = 'none'; badge.querySelectorAll?.('svg').forEach(svg => { svg.style.transition = 'none'; });
// the picture's moon has today's phase: the lit part is the outer edge on the sun's side and the line between light
// and dark, which is half an ellipse (bright on the right while it grows, on the left while it shrinks)
const badgeLit = badge.querySelector?.('.moon .lit');
let badgePhase = '';
function paintBadgeMoon(phase) {
  const r = 12.5, k = Math.cos(phase.shown), side = phase.waxing ? 1 : 0;
  const d = `M0 ${-r}A${r} ${r} 0 0 ${side} 0 ${r}A${(r * Math.abs(k)).toFixed(2)} ${r} 0 0 ${k > 0 ? 1 - side : side} 0 ${-r}Z`;
  if (d === badgePhase || !badgeLit) return; badgePhase = d; badgeLit.setAttribute('d', d);
}
const fwd = new THREE.Vector3(), ndc = new THREE.Vector3();
let badgeKey = '';
// The picture says where the sun or the moon really is: across the view it sits above where it would be; turned away,
// it slides to that edge of the screen and fades within about 30° more; behind you it is gone. Once the real one is
// in view (a low camera), the picture fades and leaves it.
function placeBadge() {
  const up = DAY_STATE.sunElevation > -2, dir = up ? sunShown : moonShown, el = up ? DAY_STATE.sunElevation : DAY_STATE.moonElevation;
  camera.getWorldDirection(fwd);
  const h = Math.hypot(fwd.x, fwd.z) || 1, fx = fwd.x / h, fz = fwd.z / h, d = Math.hypot(dir.x, dir.z) || 1;
  const across = Math.atan2((dir.x * -fz + dir.z * fx) / d, (dir.x * fx + dir.z * fz) / d) / RAD; // −left … +right, degrees
  const half = Math.atan(Math.tan(camera.fov / 2 * RAD) * camera.aspect) / RAD, a = Math.abs(across);
  const x = 50 + 26 * Math.sign(across) * (a <= half ? Math.tan(a * RAD) / Math.tan(half * RAD) : 1);
  const turned = 1 - THREE.MathUtils.smoothstep(a, half, half + 30);
  ndc.copy(camera.position).addScaledVector(dir, camera.far * .85).project(camera);
  const realSeen = ndc.z < 1 && Math.abs(ndc.x) < 1.25 ? 1 - THREE.MathUtils.smoothstep(ndc.y, 1.2, 1.45) : 0; // (any of the real disc's glow on screen)
  // the sun fades out as it sets and the moon fades in after it, so the picture never swaps while seen
  const S = DAY_STATE.sunElevation, risen = up ? THREE.MathUtils.smoothstep(S, -2, 2) : THREE.MathUtils.smoothstep(-S, 2, 6) * THREE.MathUtils.smoothstep(el, -6, 2);
  const show = turned * (1 - realSeen) * risen;
  const y = 18 + 26 * (1 - THREE.MathUtils.clamp(Math.asin(dir.y) / RAD / 11, 0, 1));
  const key = `${up}|${x.toFixed(1)}|${y.toFixed(0)}|${show.toFixed(2)}`;
  if (key === badgeKey) return; badgeKey = key;
  badge.classList.toggle('night', !up);
  badge.style.cssText = `left:${x.toFixed(1)}%;top:${y.toFixed(0)}px;opacity:${show.toFixed(2)};transition:none`;
}

function placeSky() {
  const R = camera.far * .85;
  // a low view: the play table steps aside so the sky shows past the sea (sky-view.js), before the shell is asked
  SKY_VIEW.low = SKY_OWN && stepRoomAside(scene, camera, P, SEA);
  const open = (skyWanted || starsWanted) && skyShellCanShow(scene, camera, R);
  SKY_VIEW.open = SKY_OWN && open; SKY.uSky.value = SKY_VIEW.open ? 1 : 0;
  sky.mesh.visible = skyWanted && open; stars.visible = starsWanted && open;
  if (sky.mesh.visible) { sky.mesh.position.copy(camera.position); sky.mesh.scale.setScalar(R); }
  placeBadge();
  updateSeaLights(DAY_UNIFORMS.uLights.value, skyTime, renderer.getPixelRatio?.() ?? 1);
  if (NIGHT) updatePlaceLights(DAY_UNIFORMS.uLights.value, skyTime, renderer.getPixelRatio?.() ?? 1);
  if (stars.visible) {
    stars.position.copy(camera.position); stars.scale.setScalar(R * .98);
    stars.material.uniforms.uT.value = skyTime; stars.material.uniforms.uScale.value = renderer.getPixelRatio?.() ?? 1;
  }
}

// ---------- the clock: four times of day ----------
const BANDS = { morning: [5, 8], day: [8, 16], dusk: [16, 20], night: [20, 29] }; // the viewer's clock, hours
const RISE = 1, SET = -1;
// the hour (sun time) when the sun stands at an elevation, rising or setting, for a declination
function hourAt(el, decl, side) {
  const c = (Math.sin(el * RAD) - Math.sin(LAT) * Math.sin(decl)) / (Math.cos(LAT) * Math.cos(decl));
  return 12 - side * Math.acos(THREE.MathUtils.clamp(c, -1, 1)) / RAD / 15;
}
// each time's stretch of sky, as hours: from the sun 2° to 14° up in the morning; the afternoon; from 14° up in the
// evening through sunset into the blue hour; the night from 9 pm to 3 am under the moon
function stretch(period, decl) {
  if (period === 'morning') return [hourAt(2, decl, RISE), hourAt(14, decl, RISE)];
  if (period === 'day') return [11.5, 15];
  if (period === 'dusk') return [hourAt(14, decl, SET), hourAt(-4, decl, SET)];
  return [21, 27];
}
function clockNow() {
  const d = new Date(), h = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600, x = h < 5 ? h + 24 : h;
  const period = PERIODS.find(p => x >= BANDS[p][0] && x < BANDS[p][1]);
  const [a, b] = BANDS[period];
  return { period, progress: (x - a) / (b - a) };
}
const CLOCK = { period: 'day', progress: .75, chosen: false, fixed: null, chase: null, since: 0 };
let glide = null, opened = false;
const forward = (from, to) => ((to - from) % 24 + 24) % 24;

{ // the start: ?time for checking, otherwise the viewer's clock
  const q = new URLSearchParams(location.search).get('time');
  if (PERIODS.includes(q)) Object.assign(CLOCK, { period: q, progress: .5, chosen: true });
  else if (q !== null && Number.isFinite(parseFloat(q))) { CLOCK.fixed = ((parseFloat(q) % 24) + 24) % 24; DAY.hour = CLOCK.fixed; }
  else Object.assign(CLOCK, clockNow());
  DAY.period = CLOCK.period;
}

function target(decl) {
  const [a, b] = stretch(CLOCK.period, decl);
  return (a + forward(a, b) * THREE.MathUtils.clamp(CLOCK.progress, 0, 1)) % 24;
}
function moveTo(period, dur) {
  if (period === CLOCK.period) return;
  CLOCK.period = DAY.period = period;
  glide = reducedMotion() ? null : { from: DAY.hour, t: 0, dur, short: true };
  emit('timeofday', period);
}
function initializeClock(decl) {
  if (opened) return;
  opened = true;
  if (CLOCK.fixed !== null) {
    DAY.hour = CLOCK.fixed; CLOCK.period = DAY.period = periodAtHour(DAY.hour, decl);
  } else if (CLOCK.chase === null) {
    if (CLOCK.period === 'night' && !CLOCK.chosen && !reducedMotion()) {
      DAY.hour = stretch('dusk', decl)[1] - .3; glide = { from: DAY.hour, t: 0, dur: DAY_MOTION.opening };
    } else DAY.hour = target(decl);
  }
}
// A change of time runs at an even pace of what is seen, not of the hours (user 11-11: changes felt slow and not
// smooth — measured, four fifths of a change from dusk to night happened in half a second of its five, the rest stood
// still: the look hangs on the sun's height, which hardly matters deep in the night or high in the day). The way from
// one hour to another is measured by how much the look changes along it (the night giving way to the day, the sky's
// fill, the low sun's lift, the sky's colours, the moon's light, and the light turning while the sun is up), and the glide covers equal
// shares of that in equal times.
const PACE_STEPS = 96, paceAt = new Float32Array(PACE_STEPS + 1), paceSample = { direction: [0, 0, 0], elevation: 0 }, paceMoon = { direction: [0, 0, 0], elevation: 0 }, paceLast = [0, 0, 0];
let paceKey = '', paceTotal = 0;
function measurePace(from, span, decl) {
  const key = from.toFixed(3) + '|' + span.toFixed(3) + '|' + decl.toFixed(4);
  if (key === paceKey) return paceTotal;
  paceKey = key; const { smoothstep, clamp } = THREE.MathUtils; let total = 0, was = null;
  for (let i = 0; i <= PACE_STEPS; i++) {
    const { direction, elevation: el } = lightDirection(from + span * i / PACE_STEPS, decl, 1, paceSample);
    const now = [smoothstep(el, -7, 1), smoothstep(el, -9, 18), smoothstep(el, 8, 30), clamp((el + 18) / 44, 0, 1), 0];
    now[4] = (1 - now[0]) * smoothstep(lightDirection(from + span * i / PACE_STEPS + 12, -decl, 1, paceMoon).elevation, -2, 12); // the moon's light
    if (was) {
      const turned = Math.acos(clamp(direction[0] * paceLast[0] + direction[1] * paceLast[1] + direction[2] * paceLast[2], -1, 1));
      total += 2 * Math.abs(now[0] - was[0]) + Math.abs(now[1] - was[1]) + .5 * Math.abs(now[2] - was[2]) + Math.abs(now[3] - was[3]) + Math.abs(now[4] - was[4])
        + .6 * turned * Math.min(now[0], was[0]) + 1e-4;
    }
    paceAt[i] = total; was = now; paceLast[0] = direction[0]; paceLast[1] = direction[1]; paceLast[2] = direction[2];
  }
  return paceTotal = total;
}
// the share of the way in hours covered when `share` of the change has been seen
function pacedShare(from, span, decl, share) {
  const want = share * measurePace(from, span, decl); let i = 0;
  while (i < PACE_STEPS - 1 && paceAt[i + 1] < want) i++;
  return (i + THREE.MathUtils.clamp((want - paceAt[i]) / Math.max(1e-9, paceAt[i + 1] - paceAt[i]), 0, 1)) / PACE_STEPS;
}
const nearWay = (from, to) => ((to - from + 12) % 24 + 24) % 24 - 12;
// how long a chosen change takes: longer the more there is to see change, a whole night-to-day at most
const changeSeconds = (from, to, decl) => DAY_MOTION.chosen.least
  + (DAY_MOTION.chosen.most - DAY_MOTION.chosen.least) * Math.min(1, measurePace(from, nearWay(from, to), decl) / DAY_MOTION.chosen.wholeChange);

function stepClock(dt, decl) {
  initializeClock(decl);
  if (CLOCK.chase !== null) { // being dragged: follow smoothly, the near way round
    const d = ((CLOCK.chase - DAY.hour + 12) % 24 + 24) % 24 - 12;
    DAY.hour = ((DAY.hour + d * easeStep(dt, 1 / DAY_MOTION.drag)) % 24 + 24) % 24; return;
  }
  if (CLOCK.fixed !== null) { if (DAY.speed) DAY.hour = CLOCK.fixed = (CLOCK.fixed + DAY.speed * dt + 24) % 24; return; }
  // follow the clock: the sun creeps on within the time shown; when the clock reaches the next time, ease into it
  CLOCK.since += dt;
  if (CLOCK.since > 2) {
    const real = CLOCK.since; CLOCK.since = 0;
    if (!CLOCK.chosen) { const now = clockNow(); if (now.period !== CLOCK.period) moveTo(now.period, DAY_MOTION.clockTurn); CLOCK.progress = now.progress; }
    else { const [a, b] = BANDS[CLOCK.period]; CLOCK.progress = Math.min(1, CLOCK.progress + real / 3600 / (b - a)); }
  }
  const to = target(decl);
  if (glide) {
    glide.t = Math.min(1, glide.t + dt / glide.dur); nowMoving('day', glide.t);
    const e = glide.t * glide.t * (3 - 2 * glide.t);
    const span = glide.short ? nearWay(glide.from, to) : forward(glide.from, to);
    DAY.hour = ((glide.from + span * pacedShare(glide.from, span, decl, e)) % 24 + 24) % 24;
    if (glide.t >= 1) glide = null;
  } else DAY.hour = Math.round(to * 100) / 100; // in steps of about half a minute of sun, so shadows don't shimmer
}

// The time-of-day control (when.js). Choosing a time keeps it: the map stops following the clock's changes of
// time, though the sun still creeps on within the chosen one.
const SETTLE = { morning: .4, day: .7, dusk: .35, night: .4 }; // where in its stretch each time settles when chosen
export function setPeriod(period, progress = SETTLE[period], { fromPreview = false, immediate = false } = {}) {
  if (!PERIODS.includes(period) || !Number.isFinite(progress)) return false;
  dayInteraction({ kind: 'period', period });
  CLOCK.fixed = null; CLOCK.chase = null; CLOCK.chosen = true; CLOCK.progress = THREE.MathUtils.clamp(progress, 0, 1);
  if (period !== CLOCK.period || fromPreview) {
    CLOCK.period = DAY.period = period;
    glide = reducedMotion() || immediate ? null : { from: DAY.hour, t: 0, dur: fromPreview ? DAY_MOTION.afterDrag : changeSeconds(DAY.hour, target(declination()), declination()), short: true }; // the near way round: night to day through dawn, day to night through dusk
    emit('timeofday', period);
  }
  if (immediate) { glide = null; DAY.hour = target(declination()); opened = true; }
  return true;
}
// while the sun is being dragged along the slider: the map follows at once. u: 0 morning, 1 day, 2 dusk, 3 night;
// between two times the hour runs on through the sky between them
export function previewAt(u) {
  if (!Number.isFinite(u)) return false;
  dayInteraction({ kind: 'preview' });
  u = THREE.MathUtils.clamp(u, 0, 3);
  const decl = declination(), i = Math.min(2, Math.floor(u)), f = u - i;
  const anchor = p => { const [a, b] = stretch(p, decl); return (a + forward(a, b) * SETTLE[p]) % 24; };
  const a = anchor(PERIODS[i]), b = anchor(PERIODS[i + 1]);
  glide = null; CLOCK.chase = (a + forward(a, b) * f) % 24; // the map eases after the sun being dragged (stepClock)
  return true;
}

// console and review controls
function periodAtHour(hour, decl = declination()) {
  const el = lightDirection(hour, decl, 1, directionSample).elevation;
  return el < -4 ? 'night' : el < 14 ? (hour < 12 ? 'morning' : 'dusk') : 'day';
}
function fixedHour(h) {
  glide = null; CLOCK.chase = null; CLOCK.fixed = ((h % 24) + 24) % 24; DAY.hour = CLOCK.fixed; opened = true;
  const period = periodAtHour(DAY.hour), changed = period !== DAY.period;
  CLOCK.period = DAY.period = period;
  if (changed) emit('timeofday', period);
}
export function setHour(h) {
  if (!Number.isFinite(h)) return false;
  dayInteraction({ kind: 'hour', hour: h }); fixedHour(h); return true;
}

// A presentation borrows the clock, then returns the exact user's choice and its
// transition. These setters deliberately do not emit a user-interaction signal.
export function setPresentationHour(hour) {
  if (!Number.isFinite(hour)) return false;
  DAY.speed = 0; fixedHour(hour); return true;
}
export function captureDayState() {
  initializeClock(declination());
  return { format: 1, hour: DAY.hour, speed: DAY.speed, period: DAY.period,
    clock: { ...CLOCK }, glide: glide ? { ...glide } : null, opened, lightingMix };
}
export function restoreDayState(state) {
  const clock = state?.clock, transition = state?.glide;
  if (state?.format !== 1 || !Number.isFinite(state.hour) || !Number.isFinite(state.speed) || !PERIODS.includes(state.period) ||
    !clock || !PERIODS.includes(clock.period) || !Number.isFinite(clock.progress) || typeof clock.chosen !== 'boolean' ||
    !Number.isFinite(clock.since) || ![clock.fixed, clock.chase].every(h => h === null || Number.isFinite(h)) ||
    typeof state.opened !== 'boolean' || !Number.isFinite(state.lightingMix) ||
    (transition !== null && (!transition || !Number.isFinite(transition.from) || !Number.isFinite(transition.t) ||
      !Number.isFinite(transition.dur) || transition.dur <= 0))) return false;
  Object.assign(DAY, { hour: state.hour, speed: state.speed, period: state.period });
  Object.assign(CLOCK, { period: clock.period, progress: clock.progress, chosen: clock.chosen,
    fixed: clock.fixed, chase: clock.chase, since: clock.since });
  glide = transition ? { from: transition.from, t: transition.t, dur: transition.dur,
    ...(typeof transition.short === 'boolean' ? { short: transition.short } : {}) } : null;
  opened = state.opened; setLightingMix(state.lightingMix); lastHour = NaN;
  emit('timeofday', DAY.period); return true;
}
