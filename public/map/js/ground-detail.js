// Detail for the light scene's ground (user 11-26: the ground read smeared). Its colours come from maps of a hundred metres
// a cell and more, stretched over many pixels each: from any distance the land was a smooth wash. Terrain in games is
// drawn in two scales (splat maps): the data says what lies where, small tiling textures say what it looks like there.
// Here the data is the land-use and woods maps the ground already reads; the textures are made here, in code, as
// tone, height and hue only, so the season's palette still gives every colour:
//   · canopy: tree crowns seen from above, two kinds — broadleaf, round and loose with clearings; conifer, small,
//     pointed and close-set — blended by the woods map's share of each. The textures carry no light of their own: the
//     crowns' height becomes a small slope that the scene's own sun lights (crownLight), so in the morning the crowns
//     are lit from the east and in the evening from the west (user 11-27: lit from a fixed north-west, the light was
//     counted twice and never moved with the day)
//   · fields: rows of fields of differing width and tone, with their paler bunds
// Each is read at a few scales, each four times the last, and a scale counts only where its features are large enough
// on screen to see (FEATURE_PX), so there is detail at every zoom and none of it shimmers (distance-blended detail).
// Where woods meet open land, the crowns' height decides which shows (height blending), so the edge follows the crowns
// instead of fading. The whole scene keeps its trees and fields as they are.
import * as THREE from 'three';
import { decodeReliefPNG } from './relief-png.js';

// tile: map units one copy of the texture covers at the finest scale (1 unit ≈ 2.8 km); scales: how many, ×4 each;
// feature: the share of a tile one crown or one field spans (it must match the textures, or the mip levels wash the
// crowns out before they count as seen); strength: how much they lighten and darken
export const GROUND_DETAIL = Object.freeze({
  canopy: {
    tile: .0375, scales: 3, strength: 1.3, // (single trees about 12 m, clumps about 50 m, stands about 190 m)
    broad: { feature: 1 / 9 }, conifer: { feature: 1 / 18 },
    hue: .5, // how far one crown's colour may stray from its neighbours' (toward yellow-green or blue-green)
    shade: .55, own: .3, // the tone: how much darker between the crowns than on their tops; how much one crown differs
    lift: .068, // the woods a little lighter where the crowns show, as when the texture had its light baked in (mean .568)
    lean: 2.1, // how steeply the crowns' flanks turn toward or away from the sun
    lit: .35, // how much more the sun brightens a crown's lit flank than plain shading would, warm, and cools its shade
    leanPx: [3, 6], // the sun models a crown once it is this many pixels across (the mip levels average the slopes to flat below)
    // and by scale: the single crowns fully, the larger copies, which stand for clumps and stands, much less (lit as
    // strongly, they read as a hummocky ground, not as woods)
    leanScale: [1, .6, .25],
  },
  // the fields also lie, fainter, under open grassland (open: a share of their strength; most of the plain's open land
  // is farmland, and without them it stayed the one smooth wash, user 11-27) and, as blocks with paler lanes between,
  // under a town where its houses are too small to draw (town: tone, lanes)
// (user 11-27: merged, the close crowns read soft — shade, lean and the middle scale's lean raised a step for definition)
  fields: { tile: .3, scales: 2, feature: 1 / 8, strength: .45, bund: .16, open: .6, town: [.5, .1] },
  // A scale fades in between these sizes of its features on screen, in pixels. (Until 11-27 from 1 px, with three scales:
  // at the opening view a pixel is some 166 m of ground, and the coarsest scale drew "crowns" 750 m across with dark gaps,
  // 4–5 px each — a structure no wood has, read from afar as a scatter of black dots, user 11-27. Now scales that stand
  // for something real — single trees about 12 m, clumps about 50 m, stands about 190 m — shown only once they are a few
  // pixels: features of one or two pixels are noise, not detail. From afar the woods are their data's colour and the
  // terrain's light.)
  featurePx: [2.5, 5],
  warp: .55, // how far the coordinates are bent, in tiles: rows and repeats wander instead of running straight
});

const N = 256;
let seed = 777;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
function texture(data) {
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
const wrap = v => ((v % N) + N) % N;

// a tileable value noise on the texture's own grid (cells per side), for the woods' density
function tileNoise(cells) {
  const lat = Float32Array.from({ length: cells * cells }, rnd), step = N / cells, out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const fx = x / step, fy = y / step, i = Math.floor(fx), j = Math.floor(fy); let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const g = (a, b) => lat[(b % cells) * cells + (a % cells)];
    out[y * N + x] = (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
  }
  return out;
}
// Crowns of differing size, height and kind, set close where the woods are dense and apart where thin (a low noise), so
// they gather in stands and clearings instead of an even scatter of pebbles. No light is baked in (crownLight lights
// them by the scene's sun): R and B are the height's slope across and down the texture (.5 flat), G the height (0
// between crowns), A one number per crown (.5 between them) that makes it a little lighter and yellower or darker and
// bluer than its neighbours (crownColour). A light blur ties the crowns together, and the mip levels average the slopes
// to flat, so from afar nothing is left to flicker.
//   broadleaf: round domes, 7–21 texels in radius (about a ninth of the tile across), loose, with clearings
//   conifer: pointed cones, 4–10 texels, close-set (user 11-27)
const SLOPE = 3; // (slope per texel, as stored: ±.17 a texel fills the channel)
function canopy({ count, radius: [r0, r1], cone, keep }) {
  const h = new Float32Array(N * N), own = new Float32Array(N * N).fill(.5), dense = tileNoise(4);
  for (let n = 0; n < count; n++) {
    const cx = rnd() * N, cy = rnd() * N; if (rnd() > keep + (1 - keep) * dense[(Math.floor(cy) % N) * N + (Math.floor(cx) % N)]) continue;
    const r = r0 + Math.pow(rnd(), 1.4) * (r1 - r0), top = .55 + rnd() * .45, u = .5 + (rnd() - .5) * .7;
    // A crown is a cluster of lobes, not one disc (user 11-27: magnified, perfect round domes with a dark rim covered the
    // ground in circles): a few smaller lobes round its middle, each with a ragged outline, and a profile with no rim —
    // flat to the edge, so the light finds the lobes, not a ring. (A conifer stays one narrow cone.)
    const lobes = cone ? [[cx, cy, r, 1]] : Array.from({ length: 3 + Math.floor(rnd() * 4) }, (_, n) => {
      const a = rnd() * Math.PI * 2, o = n ? (.3 + rnd() * .35) * r : 0, lr = (n ? .38 + rnd() * .3 : .55 + rnd() * .2) * r;
      return [cx + Math.cos(a) * o, cy + Math.sin(a) * o, lr, .8 + rnd() * .2]; });
    const ph = rnd() * 6.28, ph2 = rnd() * 6.28;
    for (const [lx, ly, lr, lt] of lobes) for (let y = Math.floor(ly - lr * 1.15); y <= ly + lr * 1.15; y++) for (let x = Math.floor(lx - lr * 1.15); x <= lx + lr * 1.15; x++) {
      const ang = Math.atan2(y - ly, x - lx), edge = 1 + (cone ? 0 : .13 * Math.sin(ang * 5 + ph) + .07 * Math.sin(ang * 9 + ph2));
      const d = Math.hypot(x - lx, y - ly) / (lr * edge); if (d >= 1) continue;
      const k = wrap(y) * N + wrap(x), v = top * lt * (cone ? 1 - d : Math.pow(1 - d * d, 1.5));
      if (v > h[k]) { h[k] = v; own[k] = u; }
    }
  }
  const hb = new Float32Array(N * N), ob = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { // (a 3×3 blur, wrapping)
    let a = 0, b = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = wrap(y + j) * N + wrap(x + i); a += h[q]; b += own[q]; }
    hb[y * N + x] = a / 9; ob[y * N + x] = b / 9;
  }
  const out = new Uint8Array(N * N * 4), byte = v => Math.round(Math.min(1, Math.max(0, v)) * 255);
  let mean = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x; mean += hb[k];
    out[k * 4] = byte(.5 + (hb[y * N + wrap(x + 1)] - hb[y * N + wrap(x - 1)]) * .5 * SLOPE);
    out[k * 4 + 1] = byte(hb[k]);
    out[k * 4 + 2] = byte(.5 + (hb[wrap(y + 1) * N + x] - hb[wrap(y - 1) * N + x]) * .5 * SLOPE);
    out[k * 4 + 3] = byte(ob[k]);
  }
  const t = texture(out); t.userData.meanHeight = mean / (N * N);
  return t;
}
const broadleaf = () => canopy({ count: 420, radius: [7, 21], cone: false, keep: .25 });
const conifers = () => canopy({ count: 1500, radius: [4, 10], cone: true, keep: .6 });

// rows of fields, each row cut into fields of differing width, each field its own tone, the bunds between them paler
function fields() {
  const out = new Uint8Array(N * N * 4);
  let y0 = 0;
  while (y0 < N) {
    let rh = Math.round(14 + rnd() * 20); if (N - (y0 + rh) < 14) rh = N - y0;
    const shift = Math.floor(rnd() * N); let x0 = 0;
    while (x0 < N) {
      let fw = Math.round(18 + rnd() * 42); if (N - (x0 + fw) < 18) fw = N - x0;
      const tone = .4 + rnd() * .2; // (fields differ a little in tone; strongly, they read as a brick wall, user 11-26)
      for (let y = y0; y < y0 + rh; y++) for (let x = x0; x < x0 + fw; x++) {
        const k = y * N + wrap(x + shift), edge = Math.min(x - x0, x0 + fw - 1 - x, y - y0, y0 + rh - 1 - y);
        const bund = edge < 1 ? .7 : edge < 2 ? .25 : 0;
        out[k * 4] = Math.round(tone * 255); out[k * 4 + 1] = Math.round(bund * 255); out[k * 4 + 3] = 255;
      }
      x0 += fw;
    }
    y0 += rh;
  }
  return texture(out);
}

let made = null;
export const groundDetailUniforms = () => {
  if (!made) {
    const b = broadleaf(), c = conifers();
    made = { uCanopy: { value: b }, uConifers: { value: c }, uCrownMean: { value: new THREE.Vector2(b.userData.meanHeight, c.userData.meanHeight) }, uFields: { value: fields() } };
  }
  return made;
};

const f = v => v.toFixed(4);
export const DETAIL_TURNS = [[.8, -.6], [.28, .96], [-.96, .28]]; // (each scale turned, so the copies never line up)
const sum = (n, term) => Array.from({ length: n }, (_, k) => term(k)).join(' + ');
// the coordinates of scale k: bent a little by a slow noise first, so straight rows and repeats wander like real land
function scaleUV(k, tile) {
  const t = tile * Math.pow(4, k), [c, sn] = DETAIL_TURNS[k % DETAIL_TURNS.length];
  return `  vec2 wq${k} = p / ${f(t * 1.7)}, wp${k} = p + ${f(t * GROUND_DETAIL.warp)} * vec2( paperNoise( wq${k} + ${f(3.1 * k)} ), paperNoise( wq${k} + ${f(7.7 + k)} ) ) - ${f(t * GROUND_DETAIL.warp * .5)};
  mat2 m${k} = mat2( ${f(c)}, ${f(sn)}, ${f(-sn)}, ${f(c)} ); vec2 q${k} = m${k} * wp${k} / ${f(t)} + ${f(.37 * k)};\n`;
}
// How much each scale counts (w: seen at all), and the finest that can be seen leads: each coarser one gives way where
// a finer one shows (averaged evenly, the coarse clumps stayed whole up close and the single crowns were lost in them,
// user 11-26). Names are prefixed (n) so the two kinds of crown can be weighed side by side.
function lead(n, scales, tile, feature) {
  let s = '';
  for (let k = 0; k < scales; k++) s += `  float ${n}w${k} = smoothstep( ${GROUND_DETAIL.featurePx[0].toFixed(1)}, ${GROUND_DETAIL.featurePx[1].toFixed(1)}, ${f(tile * Math.pow(4, k) * feature)} / px );\n`;
  s += `  float ${n}e0 = ${n}w0`;
  for (let k = 1; k < scales; k++) s += `, ${n}e${k} = ${n}w${k} * ( 1. - .75 * ${n}w${k - 1} )`;
  return s + `;\n  float ${n}sum = max( ${sum(scales, k => `${n}e${k}`)}, 1e-4 );\n`;
}
const seenOf = (n, scales) => Array.from({ length: scales }, (_, k) => `${n}w${k}`).reduce((a, w) => `max( ${a}, ${w} )`);

// fieldsAt( p ): .x brightness about 0; .y the fields' bund (0..1); .z how much of any scale is seen (0: too small here)
function fieldLayer({ tile, scales, feature }) {
  let s = `vec3 fieldsAt( vec2 p ) {\n  float px = max( length( fwidth( p ) ), 1e-6 );\n`;
  for (let k = 0; k < scales; k++) s += scaleUV(k, tile) + `  vec2 v${k} = texture2D( uFields, q${k} ).rg;\n`;
  s += lead('', scales, tile, feature);
  s += `  float b = ( ${sum(scales, k => `( v${k}.x - .5 ) * e${k}`)} ) / max( sum, 1. );\n`;
  s += `  float hgt = ( ${sum(scales, k => `v${k}.y * e${k}`)} ) / sum;\n`;
  return s + `  return vec3( b, hgt, ${seenOf('', scales)} );\n}\n`;
}

// canopyAt( p ): both kinds of crown, read at the same places (one warp for both). Each kind is kept apart in
// crownB / crownC (.x tone about 0, .y height 0..1, .z the crown's own variation about 0, .w seen) and crownSlopeB /
// crownSlopeC (its slope on the ground, turned back from each scale's own turn; only where crowns are large enough on
// screen for the sun to model them, leanPx); the woods block sets crownConifer once it has read the woods map, and
// crownColour / crownLight blend the two by it. The return value is that blend as it stands when called (.x tone,
// .y height, .z seen), for the woods' edge, which comes before the woods map is read.
function canopyLayer({ tile, scales, broad, conifer, leanPx, leanScale, shade, own }) {
  let s = `vec3 canopyAt( vec2 p ) {\n  float px = max( length( fwidth( p ) ), 1e-6 );\n`;
  for (let k = 0; k < scales; k++) s += scaleUV(k, tile) + `  vec4 b${k} = texture2D( uCanopy, q${k} ), c${k} = texture2D( uConifers, q${k} );\n`;
  for (const [n, out, { feature }, i] of [['b', 'B', broad, 'x'], ['c', 'C', conifer, 'y']]) {
    s += lead(n, scales, tile, feature);
    const t = k => f(tile * Math.pow(4, k) * feature);
    // (tone: lower between the crowns and lighter toward their tops, light-independent, plus each crown's own)
    s += `  crown${out} = vec4( ( ${sum(scales, k => `( ( ${n}${k}.y - uCrownMean.${i} ) * ${f(shade)} + ( ${n}${k}.a - .5 ) * ${f(own)} ) * ${n}e${k}`)} ) / max( ${n}sum, 1. ),
    ( ${sum(scales, k => `${n}${k}.y * ${n}e${k}`)} ) / ${n}sum, ( ${sum(scales, k => `( ${n}${k}.a - .5 ) * ${n}e${k}`)} ) / max( ${n}sum, 1. ), ${seenOf(n, scales)} );
  crownSlope${out} = ( ${sum(scales, k => `( ${n}${k}.rb - .5 ) * m${k} * ${f(leanScale[k] ?? 0)} * smoothstep( ${leanPx[0].toFixed(1)}, ${leanPx[1].toFixed(1)}, ${t(k)} / px ) * ${n}e${k}`)} ) / max( ${n}sum, 1. );\n`;
  }
  return s + `  vec4 m = mix( crownB, crownC, crownConifer );\n  return vec3( m.x, m.y, m.w );\n}\n`;
}

const C = GROUND_DETAIL.canopy;
export const GROUND_DETAIL_GLSL = `uniform sampler2D uCanopy, uConifers, uFields; uniform vec2 uCrownMean;
uniform vec3 uCrownSun; uniform float uCrownDirect; // (daytime.js: the light's direction, and how much of it is direct)
vec4 crownB = vec4( 0. ), crownC = vec4( 0. ); vec2 crownSlopeB = vec2( 0. ), crownSlopeC = vec2( 0. );
float crownConifer = .35, crownWooded = 0.; // (outside the woods map, a mixed wood; crownWooded: set by crownColour)
${canopyLayer(C)}${fieldLayer(GROUND_DETAIL.fields)}
// the crowns' own tone and hue over wooded ground (wooded 0..1). With a hue: the shade between crowns cools and
// greens — darkening alone turned the woods a muddy grey-brown (user 11-26) — and each crown is a little lighter and
// yellower or darker and bluer than the next, as a wood's trees differ (user 11-27)
vec3 crownColour( vec3 c, float wooded ) {
  vec4 m = mix( crownB, crownC, crownConifer ); float k = wooded * m.w; crownWooded = wooded;
  c *= 1. + ( m.x + ${f(C.lift)} ) * ${f(C.strength * 2)} * k * vec3( 1.08, 1., .8 );
  return c * ( 1. + m.z * ${f(C.hue)} * k * vec3( .55, .12, -.9 ) );
}
// The sun on the crowns: their slope turns the shading normal (n, view space) of wooded ground, so the scene's own light
// lights one flank and shades the other; the lit flanks also warm and the shaded ones cool, by how much the slope
// turned them toward the sun or away (n is the normal as it stands; albedo the colour about to be lit)
void crownLight( inout vec3 n, inout vec3 albedo ) {
  vec2 lean = mix( crownSlopeB, crownSlopeC, crownConifer ) * crownWooded * ${f(C.lean)};
  if ( dot( lean, lean ) < 1e-8 ) return;
  vec3 n0 = n; n = normalize( n + ( viewMatrix * vec4( -lean.x, 0., -lean.y, 0. ) ).xyz );
  vec3 L = normalize( ( viewMatrix * vec4( uCrownSun, 0. ) ).xyz );
  albedo *= 1. + clamp( dot( n, L ) - dot( n0, L ), -.5, .5 ) * uCrownDirect * ${f(C.lit)} * vec3( 1.15, 1., .55 );
}
`;

// The light scene's relief at the whole scene's detail (tools/bake-lite-relief.mjs, user 11-27): its own mesh is a quarter
// of the grid each way, and lit over triangles that large the hills read smeared. The ground reads the baked normal,
// ridge and height per pixel instead (ground.js). Until it has loaded, and where it has no land (A = 0), the mesh's own.
export const LITE_RELIEF = { tex: { value: new THREE.DataTexture(new Uint8Array([128, 128, 128, 0]), 1, 1) }, grid: { value: new THREE.Vector4(0, 0, 1, 1) }, ridge: { value: .6 }, top: { value: 8 }, blend: { value: 0 } };
LITE_RELIEF.tex.value.needsUpdate = true;
let readyAt = null;
export function updateLiteReliefBlend(now, immediate = false) {
  if (readyAt === null) return;
  const t = immediate ? 1 : Math.max(0, Math.min(1, (now - readyAt) / 450));
  LITE_RELIEF.blend.value = Math.max(LITE_RELIEF.blend.value, t*t*(3-2*t));
}
export async function loadLiteRelief(fetchJSON, fetchBytes, project, surfaceKey) {
  const [meta, bytes, key] = await Promise.all([fetchJSON('data/relief-lite.json'), fetchBytes('data/relief-lite.png'), surfaceKey()]);
  if (!meta || !bytes) return;
  if (!key || key !== meta.key + '-lite') throw new Error('Relief texture does not match the loaded lite terrain bake');
  if (![meta.west,meta.east,meta.south,meta.north,meta.ridge,meta.top].every(Number.isFinite) ||
      meta.east<=meta.west || meta.north<=meta.south || meta.ridge<=0 || meta.top<=0) throw new Error('Invalid relief metadata');
  const rgba = await decodeReliefPNG(bytes, meta.width, meta.height);
  const t = new THREE.DataTexture(rgba, meta.width, meta.height);
  t.colorSpace = THREE.NoColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  const [x0,z0] = project(meta.west,meta.north), [x1,z1] = project(meta.east,meta.south);
  const previous = LITE_RELIEF.tex.value;
  LITE_RELIEF.tex.value = t; LITE_RELIEF.grid.value.set(x0,z0,x1-x0,z1-z0); LITE_RELIEF.ridge.value = meta.ridge; LITE_RELIEF.top.value = meta.top;
  previous.dispose(); readyAt = performance.now(); LITE_RELIEF.blend.value = 0;
  performance.mark('niigata:lite-relief-ready');
}
