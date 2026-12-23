// greens.js as nodes: the tones each kind of land takes from the middle distance out (numbers and reasons there).
import { Vector4 } from 'three';
import { cameraPosition, dot, float, floor, fract, mix, positionWorld, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { seasonWeights } from './season-blend.js';
import { WINTER_READ } from './snow-cover.js';
import { GREENS as G } from './greens.js';

// (value noise on a hash that keeps its precision at the map's coordinates, as snow-cover.js)
const hash = p => { const a = fract(vec3(p.x, p.y, p.x).mul(.1031)), b = a.add(dot(a, vec3(a.y, a.z, a.x).add(33.33))); return fract(b.x.add(b.y).mul(b.z)); };
const noise = p => { const i = floor(p), f = fract(p), u = f.mul(f).mul(vec2(3).sub(f.mul(2)));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), u.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(1)), u.x), u.y); };

// 0 within the near view, 1 from the middle distance out, for a point in the world
export const greensWeight = (world = positionWorld) => smoothstep(G.range[0], G.range[1], cameraPosition.distance(world));
const part = (season, i) => [season.x, season.y, season.z, season.w][i];
// a tone of the table ([spring, summer, autumn, winter?]) for the season's four weights: 1 where the table has none
export const seasonTone = (table, season) => { let t = vec3(1);
  table.forEach((row, i) => { if (row) t = t.add(vec3(...row).sub(1).mul(part(season, i))); }); return t; };
// a colour of the table for the season, and how much of the season the table speaks for (0 in a season it leaves alone)
export const seasonColour = (table, season) => { let c = vec3(0), k = float(0);
  table.forEach((row, i) => { if (row) { c = c.add(vec3(...row).mul(part(season, i))); k = k.add(part(season, i)); } });
  return { colour: c.div(k.max(1e-4)), share: k.clamp() }; };
// broad patches (p: the point on the map, xz): a tone between the patch's deep and light for the season, 1 in winter
export function patchTone(patch, p, season, seed = 0) {
  const n = noise(p.div(patch.size[0]).add(seed + 3.7)).mul(.6).add(noise(p.div(patch.size[1]).add(seed + 17.3)).mul(.4));
  return mix(seasonTone(patch.deep, season), seasonTone(patch.light, season), smoothstep(.25, .75, n));
}
// which belt a wooded point is in: [0 low … 1 middle, 0 … 1 high] (height above the plain, its edges pushed about)
export function woodBelt(p, height) { const B = G.bands, h = height.add(noise(p.div(B.wobble[0]).add(61.3)).sub(.5).mul(2 * B.wobble[1]));
  return [smoothstep(...B.rise[0], h), smoothstep(...B.rise[1], h)]; }
// the woods' tone. broad: 0 conifer … 1 broadleaf; height: above the plain (map units); ridge: 0 valley … 1 ridge
// (or null where it is not known: a tree knows only where it stands)
export function woodTone({ season, broad, p, height, ridge = null }) {
  const [mid, high] = woodBelt(p, height), out = season.w.oneMinus().clamp();
  let tone = mix(mix(seasonTone(G.bands.low, season), seasonTone(G.bands.mid, season), mid), seasonTone(G.bands.high, season), high)
    .mul(mix(vec3(1), seasonTone(G.bands.turn, season), mid.mul(mid.oneMinus()).mul(4)))
    .mul(mix(vec3(1), vec3(...G.conifer), float(broad).oneMinus().mul(out))).mul(patchTone(G.woodPatch, p, season));
  if (ridge) tone = tone.mul(mix(vec3(1), mix(vec3(...G.fold.valley), vec3(...G.fold.ridge), ridge), out));
  return tone;
}
// spring's wild cherry on the low hills: the colour with the clumps in blossom
export function bloomed(colour, { season, p, height }, world = positionWorld, share = float(1)) { const M = G.bloom, [mid] = woodBelt(p, height);
  const clump = smoothstep(...M.at, noise(p.div(M.size).add(88.1)).mul(.65).add(noise(p.div(M.size * .37).add(5.9)).mul(.35)));
  return mix(colour, vec3(...M.colour), clump.mul(mid.oneMinus()).mul(season.x).mul(M.share).mul(greensWeight(world)).mul(share)); }
// towns from afar: the colour with the built-up block over it. dense: the land-use mask's town share at G.town.blur
// (winter: the winter line's colour, and by its own share where no snow lies. lies: 0 bare … 1 snow lying)
// seen: { dense, far } the town share at a level coarser the further off, and how far off by pixel size (the winter
// line's own reading of the built-up area, which joins a town into one piece from afar; winter uses it when given)
export function townBlock(colour, { season, dense, lies = null, seen = null }, world = positionWorld, share = float(1)) { const T = G.town, c = seasonColour([...(G.on ? T.colour.slice(0, 3) : [null, null, null]), T.colour[3] ?? WINTER_READ?.grid ?? null], season);
  if (WINTER_READ && lies) share = share.mul(mix(1, mix(WINTER_READ.bareGrid, 1, lies), season.w.clamp()));
  const far = cameraPosition.distance(world), w = season.w.clamp(), W = T.winter;
  const k = mix(smoothstep(...T.at, dense).mul(smoothstep(...T.range, far)), (seen ? smoothstep(...W.at, seen.dense).mul(seen.far) : smoothstep(...W.at, dense)).mul(smoothstep(...T.range, far)), w);
  return mix(colour, c.colour, k.mul(c.share).mul(T.share).mul(share)); }
// the plain's: rice 0 open land … 1 the land the map calls paddy
export const plainTone = ({ season, rice, p }) => mix(seasonTone(G.open, season), seasonTone(G.rice, season), rice).mul(patchTone(G.plainPatch, p, season, 40));
// a colour under a tone, by how far off the point is (and `share`, where only part of the pixel is that kind)
export const toned = (colour, tone, world = positionWorld, share = float(1)) => colour.mul(mix(vec3(1), tone, greensWeight(world).mul(share)));
// the houses standing on a town's block (Three's; the native house layer does the same from house-look-buffer.js): from
// afar a house takes the block's colour by G.town.houses, lit and shaded as it stands
export const townHouseTint = (out = [0, 0, 0, 0]) => { let r = 0, g = 0, b = 0, k = 0;
  if (G.on) G.town.colour.forEach((c, i) => { if (c) { const w = seasonWeights[i] * G.town.housesIn[i]; r += c[0] * w; g += c[1] * w; b += c[2] * w; k += w; } });
  out[0] = k > 1e-4 ? r / k : 0; out[1] = k > 1e-4 ? g / k : 0; out[2] = k > 1e-4 ? b / k : 0; out[3] = Math.min(1, k) * G.town.houses; return out; };
let houseTint = null;
export function farHouse(colour, world = positionWorld) {
  houseTint ??= uniform(new Vector4()).onFrameUpdate((frame, self) => { self.value.fromArray(townHouseTint()); });
  return mix(colour, houseTint.xyz, houseTint.w.mul(smoothstep(...G.town.range, cameraPosition.distance(world))));
}
