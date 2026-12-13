// Rivers and lakes from the 100 m land-use grid (data/water100.png, tools/build_water.py; user 11-06, the water redone):
// the whole network at its real place — big rivers at their width, tributaries, mountain rivers, real lake shapes —
// instead of a 1 km water mask and two hand-traced channels. The ground draws it (ground.js); everything that keeps
// off water (houses, trees, fields) asks waterNear here, so they follow the same rivers.
//   R  signed distance to the water's edge in cells (100 m), + outside: 128 + 12·d
//   G  lake (255) or running water (0)
//   B  the water's half-width around here, cells × 20 (wide rivers get a grassy bank along each side, ground.js)
// Every stream is drawn a little wider than true (WIDEN cells each side), so the thinnest still read.
import * as THREE from 'three';
import { lonOf, latOf, P, KX, K } from './scene.js';
import { assetURL } from './asset-url.js';
import { WATER_WIDEN, waterDistanceFromChannels, WATER_BANK_GLSL } from './water-distance.js';

export const W100 = { west: 137.55, north: 38.6, cellLon: .00125, cellLat: 1 / 1200, cols: 2160, rows: 2280, px: null, tex: null, flow: null, along: null, grid: new THREE.Vector4() };
export const WIDEN = WATER_WIDEN; // cells
export const CELL = .1 / (111 / K); // a cell (100 m) in map units, north-south

// a PNG's bytes as they are (no colour conversion), and a texture of them
async function bytes(url) {
  const response = await fetch(assetURL(url));
  if (!response.ok) throw new Error(`Water raster ${url}: HTTP ${response.status}`);
  const img = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  if (img.width !== W100.cols || img.height !== W100.rows) { img.close(); throw new Error(`Unexpected water raster dimensions: ${url}`); }
  const c = document.createElement('canvas'); c.width = W100.cols; c.height = W100.rows;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); img.close();
  const px = g.getImageData(0, 0, W100.cols, W100.rows).data;
  const tex = new THREE.DataTexture(px, W100.cols, W100.rows, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.flipY = false; tex.needsUpdate = true;
  return { px, tex };
}
export async function loadWater100() {
  const [water, flow, along] = await Promise.all([bytes('data/water100.png'), bytes('data/water100-flow.png'), bytes('data/water100-along.png')]);
  W100.px = water.px; W100.tex = water.tex; W100.flow = flow.tex; W100.along = along.tex; // which way it runs (tools/build_water.py)
  const [x0, z0] = P(W100.west, W100.north), [x1, z1] = P(W100.west + W100.cols * W100.cellLon, W100.north - W100.rows * W100.cellLat);
  W100.grid.set(x0, z0, x1 - x0, z1 - z0);
}
// signed distance to the drawn water's edge (cells, + outside), filtered like the GPU does
export function waterSD(x, z) {
  if (!W100.px) return 99;
  const u = (lonOf(x) - W100.west) / W100.cellLon - .5, v = (W100.north - latOf(z)) / W100.cellLat - .5;
  if (u < 0 || v < 0 || u >= W100.cols - 1 || v >= W100.rows - 1) return 99;
  const i = u | 0, j = v | 0, fu = u - i, fv = v - j, px = W100.px, k = (j * W100.cols + i) * 4, R = W100.cols * 4;
  const channel = n => (px[k+n]*(1-fu)+px[k+4+n]*fu)*(1-fv)+(px[k+R+n]*(1-fu)+px[k+R+4+n]*fu)*fv;
  return waterDistanceFromChannels(channel(0), channel(1), channel(2));
}
// The nearest classified water texel distinguishes a river from a lake when placing a river landmark.
export function runningWaterAt(x, z) {
  if (waterSD(x, z) >= 0) return false;
  const i = Math.floor((lonOf(x) - W100.west) / W100.cellLon);
  const j = Math.floor((W100.north - latOf(z)) / W100.cellLat);
  return W100.px[(j * W100.cols + i) * 4 + 1] < 128;
}
// is (x, z) on the water, or within pad map units of it?
export const waterNear = (x, z, pad = 0) => waterSD(x, z) < pad / CELL;
// how wide the water is across (x, z), and which way across it is: walks out from the point both ways along the slope
// of the distance; null if (x, z) is not on the water
export function across(x, z) {
  if (waterSD(x, z) >= 0) return null;
  const e = CELL * .5, gx = waterSD(x + e, z) - waterSD(x - e, z), gz = waterSD(x, z + e) - waterSD(x, z - e), l = Math.hypot(gx, gz) || 1;
  const dx = gx / l, dz = gz / l, reach = s => { let t = 0; while (t < 40 * CELL && waterSD(x + dx * s * t, z + dz * s * t) < 0) t += CELL * .25; return t; };
  const a = reach(1), b = reach(-1);
  return { x: x + dx * (a - b) / 2, z: z + dz * (a - b) / 2, dx, dz, width: a + b };
}
// the GLSL the ground reads it with
export const WATER100_GLSL = `${WATER_BANK_GLSL}
uniform sampler2D uWater100, uWater100Flow, uWater100Along; uniform vec4 uWater100Grid;
// which way the water runs here (map x, z, a unit vector) and how much (1 river, 0 lake or still)
vec3 water100Flow(vec2 p) { vec4 t=texture2D(uWater100Flow,(p-uWater100Grid.xy)/uWater100Grid.zw);
  vec2 d=t.rg*255./127.-128./127.; float l=length(d); return vec3(l>.01?d/l:vec2(0.),t.b*smoothstep(.2,.5,l)); }
// x: signed distance to the drawn edge (cells, + outside), y: lake 0..1, z: the water's half-width around here (cells)
vec3 water100(vec2 p) { vec2 uv=(p-uWater100Grid.xy)/uWater100Grid.zw;
  vec2 edge=.5/vec2(textureSize(uWater100,0));
  if(any(lessThan(uv,edge)) || any(greaterThanEqual(uv,1.-edge))) return vec3(99.,0.,0.);
  vec4 t=texture2D(uWater100,uv); float halfW=t.b*255./20.;
  return vec3((t.r*255.-128.)/12.-${WIDEN.toFixed(2)}+waterBankInset(halfW,t.g),t.g,halfW); }
`;
// after WATER_GLSL (it uses waterField, uWaterT, waterPixelSize)
export const RIVER_FLOW_GLSL = `
// From afar a river is drawn with white strokes running downstream (user 11-07: rivers must be seen to flow; cartoon
// far, real near). The strokes run down the river's own along-the-river phase (data/water100-along.png, 6.4 km a
// period), so they follow every bend; they keep to the middle of the stream. inward: cells in from the drawn edge;
// halfW: the stream's half-width there, cells.
float riverDash(float ph, float n, float t, float phaseWidth) { // n strokes a period, moving downstream
  float u = ph * n + t, aa = phaseWidth * n * 1.2 + .01;
  float id = floor(u), f = fract(u), len = .45 + .25 * wHash(vec2(id + n * 13., 7.));
  return smoothstep(.0, aa + .06, f) * (1. - smoothstep(len - aa - .06, len, f)) * step(.15, wHash(vec2(id + n * 13., 3.)));
}
float riverStrokes(vec2 p, float inward, float halfW) {
  vec4 t = texture2D(uWater100Along, (p - uWater100Grid.xy) / uWater100Grid.zw);
  vec2 sc = t.rg * 255. / 127. - 128. / 127.;
  float length2 = dot(sc, sc);
  float ph = length2 > 1e-6 ? atan(sc.x, sc.y) / 6.2832 : 0.; // a full turn over 6.4 km of river
  // Differentiate the circular encoding, not atan's jump from +pi to -pi. All
  // derivatives are evaluated before the water-mask return and before ground branches.
  vec2 dx = dFdx(sc), dy = dFdy(sc);
  float phaseWidth = (abs(sc.y * dx.x - sc.x * dx.y) + abs(sc.y * dy.x - sc.x * dy.y)) / max(length2 * 6.2832, 1e-6);
  float r = inward / max(halfW, .6), ar = fwidth(r) + .02;
  if (t.b < .5) return 0.;
  // strokes stay about the same size on screen: the further out, the fewer to a period (a power of two, so they stay
  // continuous; cross-faded between two counts as the zoom changes)
  float lv = clamp(log2(170. / max(uSeaZoom, 1.)), 0., 5.), n0 = exp2(floor(lv)), k = fract(lv);
  float time = uWaterT * .5;                                 // the same ground speed at every count
  float dash = mix(riverDash(ph, n0, time * n0 / 8., phaseWidth), riverDash(ph, n0 * 2., time * n0 / 4., phaseWidth), smoothstep(.6, 1., k));
  // a line down the middle of the stream (halfW is the widest nearby, so the middle band sits a little under it)
  float mid = smoothstep(.68, .68 + ar + .1, r);
  return dash * mid;
}
// A river's surface running downstream (a flow map): the fine ripples are carried along the flow, in two phases that
// take turns so the pattern never stretches; streaks drawn out along the flow. Faded out where too small to see.
vec3 riverFlowSlope(vec2 p, vec3 flow) {
  float seen = 1. - smoothstep(.004, .012, waterPixelSize);
  if (seen <= 0. || flow.z <= 0.) return vec3(0.);
  vec2 d = flow.xy, side = vec2(-d.y, d.x);
  float T = uWaterT * .5, f1 = fract(T), f2 = fract(T + .5), w = abs(1. - 2. * f1);
  float speed = .018;                                                       // map units a second, drawn faster than true
  vec2 a1 = p - d * speed * f1 * 2., a2 = p - d * speed * f2 * 2. + vec2(.031, .017);
  vec2 q1 = vec2(dot(a1, d) * 12., dot(a1, side) * 35.), q2 = vec2(dot(a2, d) * 12., dot(a2, side) * 35.);
  vec3 n1 = waterField(q1), n2 = waterField(q2);
  vec2 g = mix(n2.yz, n1.yz, w);
  vec2 s = d * g.x * 12. + side * g.y * 35.;
  return vec3(s.x, 0., s.y) * .004 * seen * flow.z;
}
`;
