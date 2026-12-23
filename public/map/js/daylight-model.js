// The map's established sun/moon paths and lighting. The optional presentation
// amount only reduces ambient fill; 1 is the original design in every respect.
const RAD = Math.PI / 180, LAT = 37.9 * RAD;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function solarDirection(hour, declination, out = [0, 0, 0]) {
  const h = (hour - 12) * 15 * RAD, c = Math.cos(declination);
  out[0] = -c * Math.sin(h);
  out[1] = Math.sin(LAT) * Math.sin(declination) + Math.cos(LAT) * c * Math.cos(h);
  out[2] = c * Math.sin(LAT) * Math.cos(h) - Math.sin(declination) * Math.cos(LAT);
  return out;
}

const reference = solarDirection(14, -10 * RAD);
const turn = Math.atan2(-74, 14) - Math.atan2(reference[0], reference[2]);
const illustratedElevation = el => el <= 30 ? el : 30 + 18 * Math.tanh((el - 30) / 18);

// Keep the amount argument for callers of the presentation API, but never move
// the sun or moon when changing fill. An optional output avoids per-frame arrays.
export function lightDirection(hour, declination, _amount = 1, out = { direction: [0, 0, 0], elevation: 0 }) {
  const v = solarDirection(hour, declination, out.direction), elevation = Math.asin(clamp(v[1], -1, 1)) / RAD;
  const el = illustratedElevation(elevation), az = Math.atan2(v[0], v[2]) + turn, e = el * RAD;
  v[0] = Math.sin(az) * Math.cos(e); v[1] = Math.sin(e); v[2] = Math.cos(az) * Math.cos(e);
  out.elevation = el; return out;
}

// Where the light that falls on the map comes from: the sun's or moon's own side, but never from lower than about 22°
// (user 11-10: mornings and dusks were too dark to read, and their shadows ran too long to look good). A low sun gives
// flat land almost none of its light and throws shadows ten times an object's height; the picture's sun may sit on the
// horizon while its light still rakes the land from a height that keeps the plain lit and the shadows near twice the
// height. From 34° up it is the sun's own direction, so the afternoon the map was tuned with is untouched.
const LIGHT_FLOOR = 22, LIGHT_TRUE = 34;
export const litElevation = el => el >= LIGHT_TRUE ? el : LIGHT_FLOOR + (LIGHT_TRUE - LIGHT_FLOOR) * Math.pow(Math.max(el, 0) / LIGHT_TRUE, 2);
export function litDirection(direction, out = [0, 0, 0]) {
  const el = Math.asin(clamp(direction[1], -1, 1)) / RAD, h = Math.hypot(direction[0], direction[2]) || 1, e = litElevation(el) * RAD;
  out[0] = direction[0] / h * Math.cos(e); out[1] = Math.sin(e); out[2] = direction[2] / h * Math.cos(e);
  return out;
}

export function shownLightDirection(direction, _amount = 1, out = [0, 0, 0]) {
  const el = Math.asin(clamp(direction[1], -1, 1)) / RAD, h = Math.hypot(direction[0], direction[2]) || 1;
  const e = (el <= 0 ? el : 11 * (1 - Math.exp(-el / 14))) * RAD;
  out[0] = direction[0] / h * Math.cos(e); out[1] = Math.sin(e); out[2] = direction[2] / h * Math.cos(e);
  return out;
}

// ---------- the moon ----------
// Only its face follows the date (user 11-10: beauty first, no astronomy): a new moon every 29.53 days, counted from
// the one of 6 January 2000. It stays where the map always had it, opposite the sun, in the sky every night and as
// bright as ever; around the new moon it is drawn as a thin crescent rather than not at all.
export const SYNODIC = 29.530588853;
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14) / 864e5, THINNEST = 38 * RAD;
export const moonAge = (date = new Date()) => (((date.getTime() / 864e5 - NEW_MOON) % SYNODIC) + SYNODIC) % SYNODIC;
export function moonPhase(age, out = {}) {
  const e = (((age % SYNODIC) + SYNODIC) % SYNODIC) / SYNODIC * 2 * Math.PI;
  out.waxing = e < Math.PI; out.shown = clamp(e, THINNEST, 2 * Math.PI - THINNEST); // the angle its face is drawn with
  out.lit = (1 - Math.cos(out.shown)) / 2;
  return out;
}

export function lightingLevels(elevation, moonElevation, amount = 1, out = {}) {
  // One crossing from night to day (user 11-10: a change of time dimmed before it brightened): as the sun comes up
  // from 7° under the horizon the night's light, colour and grade give way to the day's by the same measure, so every
  // step between a night and a day is brighter than the one before. By day the time is told by colour, not by
  // brightness: a low, coloured sun is given more so the land keeps the values of the afternoon.
  const sun = smooth(elevation, -7, 1), night = 1 - sun, low = 1 + .3 * (1 - smooth(elevation, 8, 30));
  const moon = night * smooth(moonElevation, -2, 12);
  const daylight = smooth(elevation, -8, 12);
  out.sun = sun; out.night = night; out.moon = moon;
  out.sunIntensity = 1.05 * Math.PI * sun * low;
  out.moonIntensity = .55 * Math.PI * moon; out.moonDirect = .55 * moon;
  // shadows: full by day, lighter in the morning and at dusk, lighter still under the moon, and none while the light
  // crosses from the moon's side to the sun's
  out.shadow = mix(mix(.6, 1, smooth(elevation, 6, 28)), .5, night) * (1 - 4 * sun * night);
  out.skyScale = mix(mix(.04, .5, smooth(elevation, -9, 18)), 1, amount);
  out.unlitScale = mix(mix(.12, 1, daylight), 1, amount);
  out.skyBrightness = 1;
  out.exposure = 1.08 + .08 * night;
  out.grade = night;
  out.moonReflection = .75 * night * smooth(moonElevation, -2, 4);
  return out;
}
