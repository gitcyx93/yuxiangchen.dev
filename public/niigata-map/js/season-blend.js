// The map's materials share one season field. The four anchors stay in world space,
// so moving the camera or changing the destination never remaps the current colours.
import * as THREE from 'three';
import { SeasonTransition, SEASON_KEYS } from './season-transition.js';

export { SEASON_KEYS };
export const seasonTransition = new SeasonTransition('autumn');
export const seasonWeights = new Float32Array([0, 0, 1, 0]);
export const seasonUniforms = {
  uSeasonWeights: { value: seasonTransition.weights },
  uSeasonActive: { value: 0 },
  uSeasonAxis: { value: new THREE.Vector3() },
  uSeasonHeight: { value: new THREE.Vector2(.06, 1 / 2.2) }
};
// How much of the winter's snow still lies (1: all of it), for every kind of thing that carries snow with a thickness
// (roofs in houses.js, paddies in fields.js). Nothing lowers it yet: wind and thaw will, in one place for all of them.
export const SNOW_LIES = { value: 1 };
// While the thaw is on, how far the snow has slipped (0 lying … 1 gone over the eaves): roofs shed it (houses.js).
export const SNOW_SLIDE = { value: 0 };
// The cherries' crowns against their full size: they swell as the blossom opens, a little past full, and settle
// (seasons.js, with the blossom's stretch of spring's arrival).
export const BLOOM = { value: 1 };
// The wind, one for the whole map: whatever it moves (the sea, the rice, later trees, snow, smoke) reads it here, so a
// gust is the same gust everywhere. strength: 0 still … 1 a gale, set with the season (seasons.js); direction: where it
// blows to on the map (x east, z south), a unit vector: off the Sea of Japan, from the north-west; time: seconds, set
// every frame (world.js animateWorld).
export const WIND = { strength: { value: .65 }, direction: { value: new THREE.Vector2(.71, .71) }, time: { value: 0 } };
export const windUniforms = { uWind: WIND.strength, uWindDir: WIND.direction, uWindT: WIND.time };
// windSway: how far the wind has pushed things over at a place on the map, -1 … 1 times its strength: broad gusts that
// travel downwind, a few hundred metres from one to the next, their fronts a little uneven.
export const WIND_GLSL = `
uniform float uWind, uWindT; uniform vec2 uWindDir;
float windSway( vec2 place ) {
  float along = dot( place, uWindDir ), across = dot( place, vec2( -uWindDir.y, uWindDir.x ) );
  float gust = sin( along * 9. - uWindT * 1.3 + 1.7 * sin( across * 2.3 + along * .7 ) );
  float ripple = sin( along * 23. - uWindT * 2.9 + across * 5.1 );
  return uWind * ( .7 * gust + .3 * ripple );
}
`;
export function configureSeasonSpace(southWest, northEast, surface) {
  const dx = .6, dz = -.8;
  const start = southWest[0] * dx + southWest[1] * dz;
  const span = northEast[0] * dx + northEast[1] * dz - start;
  seasonUniforms.uSeasonAxis.value.set(dx / span, dz / span, -start / span);
  seasonUniforms.uSeasonHeight.value.x = surface;
}
// what the land's own flat colours follow: the mixture in the middle of the map
export const landWeights = new Float32Array([0, 0, 1, 0]);
export function syncSeasonWeights() {
  seasonWeights.set(seasonTransition.parts.all); seasonTransition.sample(.5, .5, landWeights);
  seasonUniforms.uSeasonActive.value = seasonTransition.active ? 1 : 0;
}

// Palette objects are kept stable: fade materials and shader uniforms share them.
export const seasonPalettes = new Map();
export function seasonPalette(material, colours) {
  let p = seasonPalettes.get(material);
  if (!p) { p = SEASON_KEYS.map(() => material.color.clone()); seasonPalettes.set(material, p); }
  if (colours) colours.forEach((c, i) => c.isColor ? p[i].copy(c) : p[i].set(c));
  return p;
}
export function mixSeasonColour(out, colours, weights = seasonWeights) {
  out.setRGB(0, 0, 0);
  for (let i = 0; i < 4; i++) {
    out.r += colours[i].r * weights[i]; out.g += colours[i].g * weights[i]; out.b += colours[i].b * weights[i];
  }
  return out;
}
export const SEASON_GLSL = `
uniform vec4 uSeasonWeights[4];
uniform float uSeasonActive;
uniform vec3 uSeasonAxis;
uniform vec2 uSeasonHeight;
vec4 seasonAt(vec3 position) {
  if (uSeasonActive < .5) return uSeasonWeights[0];
  float along = clamp(dot(position.xz, uSeasonAxis.xy) + uSeasonAxis.z, 0., 1.);
  float height = clamp((position.y - uSeasonHeight.x) * uSeasonHeight.y, 0., 1.);
  return mix(mix(uSeasonWeights[0], uSeasonWeights[1], along),
             mix(uSeasonWeights[2], uSeasonWeights[3], along), height);
}
vec3 seasonMix(vec3 colours[4], vec4 weights) {
  return colours[0] * weights.x + colours[1] * weights.y + colours[2] * weights.z + colours[3] * weights.w;
}
`;
