// The ground's blend as nodes (numbers and sources in ground-blend.js; used by map-surface-nodes.js setGroundNodes).
import { dot, max, mix, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import { GROUND_BLEND as B } from './ground-blend.js';
import { grassTint, grassMean } from './grass-carpet-nodes.js';
import { GRASS_CARPET as G } from './grass-carpet.js';
import { Color } from 'three';
import { WINTER_LAND, WINTER_FAR } from './snow-cover.js';
import { FAR_VIEW } from './far-view.js';

// the game's weighting for one material showing through another by a height (study-ground/rules.json「地面｜让土按微地形
// 露出」原): m how much of it there is, h the height at this point, both 0..1
export function heightWeight(m, h) {
  const a = m.clamp().sqrt().mul(.6), u = a.oneMinus().mul(.15), v = h.mul(a), t = max(u, v).sub(.1);
  const top = v.sub(t).max(0);
  return top.div(top.add(u.sub(t).max(0)).max(1e-5));
}
export const shown = (m, h) => smoothstep(.2, .65, heightWeight(m, h)); // (the game's own edge for the first earth, 原)

// a mask channel spread over B.reach map units: the centre and two rings (the mask has no mipmaps to blur with)
export function spread(sampleAt, uv, extent, channel) {
  const r = vec2(B.reach).div(extent);
  let sum = sampleAt(uv)[channel].mul(2), weight = 2;
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + .4; sum = sum.add(sampleAt(uv.add(r.mul(vec2(Math.cos(a), Math.sin(a)))))[channel]); weight++; }
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; sum = sum.add(sampleAt(uv.add(r.mul(.5).mul(vec2(Math.cos(a), Math.sin(a)))))[channel].mul(1.5)); weight += 1.5; }
  return sum.div(weight);
}

// the one ground under everything: the season's grass in its broad patches, a little toward grey and down; the snow
// season keeps the land's own colour
// (winter line 12-11) `snowed`: how much of the snow season's snow lies here. Given, the ground under a snowless
// winter is the winter's own (winterGround) and only the snow takes the land's colour.
export function sharedGround(season, p, land, tint, snowed = null) {
  const grass = quietGround(tint.mul(grassMean()), season);
  if (!snowed) return mix(grass, land, season.w.clamp());
  return mix(mix(grass, winterGround(p), season.w.clamp()), land, snowed.clamp());
}
// the grass carpet's broad patches alone (its lush and its sun-bleached drifts), as a factor about 1: the carpet's
// tint for one season over that season's colour and the two drifts' mean
export const groundPatch = p => grassTint(vec4(0, 0, 1, 0), p).div(vec3(...G.albedo.autumn.map((v, i) => v * (G.deep[i] + G.dry[i]) / 2)));
// the winter's ground where no snow lies: withered grass (WINTER_LAND.grass) in the carpet's own patches
export const winterGround = p => groundPatch(p).mul(vec3(...WINTER_LAND.grass)).mul(B.gain);
// a ground colour drawn toward grey by the season's share and set to the ground's gain
export const quietGround = (colour, season) => mix(vec3(dot(colour, vec3(.2126, .7152, .0722))), colour, mix(B.sat, B.fall, season.z.clamp())).mul(B.gain);
export const toneOf = (a, b, k) => mix(vec3(...a), vec3(...b), k);
export const shade = (colour, tone, k) => colour.mul(mix(vec3(1), vec3(...tone), k));

// (snow-cover.js WINTER_FAR) the far wooded hills in winter: far-view.js farWood with the winter column
// split in three — snowy (cool white, whiter toward the tops), bare (warm brown), and by `lies` between them.
const linear = hex => { const c = new Color(hex); return vec3(c.r, c.g, c.b); };
export function winterFarWood(mountain, winter, lies, height) {
  const W = FAR_VIEW.winter, F = WINTER_FAR, snowy = mix(linear(F.low), linear(W.snow), smoothstep(W.tops[0], W.tops[1], height));
  return mix(mountain.mul(FAR_VIEW.step.wood), mix(linear(F.bare), snowy, lies), winter.mul(F.share));
}
