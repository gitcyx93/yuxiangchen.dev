// How water takes the light (user 11-06: the water did not move, did not look liquid, did not reflect — all of which
// matter more for water than its colours). Shared by the sea, the lakes and rivers on the ground and the place models'
// water: each works out how its surface leans (its waves or ripples, moving), and this lights it:
//   · the sky mirrored in it, more the flatter you look across it (Fresnel), from the season's sky colours
//   · the sun: sharp glints on the wave faces turned toward it, and a broad sheen around them
// No reflection pass (a second render of the scene): the sky and the sun are what water mostly reflects seen from above.
import * as THREE from 'three';
import { sun, hemi } from './scene.js';
import { updateWaterLook } from './water-look.js';

export const WATER_LIGHT = {
  uSunDir: { value: new THREE.Vector3(-.8, .58, .15).normalize() },
  uSunColour: { value: new THREE.Color(1, .95, .84) },
  uSkyTop: { value: new THREE.Color('#a9d3ec') },
  uSkyHorizon: { value: new THREE.Color('#fbefe0') },
  uDayLight: { value: new THREE.Color(1, 1, 1) }, // daytime.js: what the unlit water is multiplied by (white by day)
  uPathDir: { value: new THREE.Vector3(-.9, .15, .2).normalize() }, uPathColour: { value: new THREE.Color(0, 0, 0) }, // the sun's or moon's path (daytime.js)
};
const root = document.documentElement.style;
let lastTop = '', lastBot = '';
// every frame: the sun's direction and the sky's colours (seasons.js keeps those in --sky-top, --sky-bot)
export function updateWaterLight() {
  WATER_LIGHT.uSunDir.value.copy(sun.position).sub(sun.target.position).normalize();
  updateWaterLook(sun, hemi);
  const top = root.getPropertyValue('--sky-top'), bot = root.getPropertyValue('--sky-bot');
  if (top && top !== lastTop) { WATER_LIGHT.uSkyTop.value.setStyle(top); lastTop = top; }
  if (bot && bot !== lastBot) { WATER_LIGHT.uSkyHorizon.value.setStyle(bot); lastBot = bot; }
}

export const WATER_LIGHT_GLSL = `
uniform vec3 uSunDir, uSunColour, uSkyTop, uSkyHorizon, uDayLight, uPathDir, uPathColour;
// slope: how the surface leans (x, z; the normal is (slope.x, 1, slope.z)); mirror: how much of the sky it shows (calm
// lake 1, sea about .5); gloss: how sharp the sun's glints are (higher: smaller, brighter)
// User 11-07: the earlier near water (ripples lit light and dark, a corduroy of waves) looked neither true nor pretty.
// Now the surface is calm: its colour, the sky laid over it more as you look across it, a soft sheen where the sun
// is mirrored, and in that sheen a glitter of sparkles that twinkle (each a tiny wave face catching the sun) — the
// sun's path on the water, as painters draw it. The slope only nudges the sky and the sheen; it draws no bands.
vec3 waterLit(vec3 position, vec3 slope, vec3 body, float mirror, float gloss) {
  vec3 n = normalize(vec3(slope.x, 1., slope.z));
  vec3 v = normalize(cameraPosition - position);
  vec3 r = reflect(-v, n);
  // Fresnel, softened: a map is mostly seen from above, where true Fresnel would show almost no sky at all
  float fres = pow(1. - max(v.y, 0.), 3.);
  vec3 sky = mix(uSkyHorizon, uSkyTop, smoothstep(-.05, .55, r.y));
  vec3 c = mix(body, sky, clamp(mirror * (.08 + .85 * fres), 0., .8));
  float s = max(dot(r, uSunDir), 0.);
  c += uSunColour * pow(s, gloss * .04) * .10 * mirror;              // the broad sheen
  // the glitter: on a fine grid each cell holds one tiny facet, tilted at random; it flashes when it mirrors the sun
  vec2 g = position.xz * 260., id = floor(g), f = fract(g) - .5;
  float h1 = wHash(id), h2 = wHash(id + 3.7), h3 = wHash(id + 9.1);
  vec3 fn = normalize(vec3((h1 - .5) * .5, 1., (h2 - .5) * .5));
  float fs = max(dot(reflect(-v, fn), uSunDir), 0.);
  float twinkle = smoothstep(.55, 1., sin(uWaterT * (2. + 3. * h3) + h1 * 40.) * .5 + .5);
  float dotK = 1. - smoothstep(.12, .3, length(f));
  float seen = 1. - smoothstep(.5, 1.2, waterPixelSize * 260.);   // the facets only once a cell is about a pixel or more
  c += uSunColour * pow(fs, gloss * .5) * twinkle * dotK * seen * 2.2 * mirror;
  return c;
}
// The sun's (or the moon's) path on the water, seen looking across it toward them (user 11-07: they light the map
// and are mirrored): the ripples break the mirror image into a glittering band that runs from the disc toward you.
// uPathDir is where the disc is drawn (daytime.js), so the band lines up with it. Nothing from high above.
vec3 skyPath(vec3 position, vec3 slope) {
  vec3 v = normalize(cameraPosition - position);
  vec2 q = position.xz;
  float n1 = wNoise(q * 5. + vec2(uWaterT * .22, 0.)) - .5, n2 = wNoise(q * 21. + vec2(0., uWaterT * .5)) - .5;
  vec3 n = normalize(vec3(slope.x * .6 + n1 * .05 + n2 * .03, 1., slope.z * .6 + n1 * .16 - n2 * .09)); // rippled more along z: a band, not a blot
  float s = max(dot(reflect(-v, n), uPathDir), 0.);
  float glow = pow(s, 90.) * .22 + pow(s, 420.) * 1.6;
  return uPathColour * glow * smoothstep(.02, .45, 1. - v.y);
}
`;
