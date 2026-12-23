import { beachNodes } from './map-surface-nodes.js';
import { beachPage } from './shore-apron.js';
import { storeStaticInstanceMatrices } from './map-material-nodes.js';
import { houseNodeShareEnabled } from './webgpu-house-node-sharing.js';
// Niigata's coast, after the coastline references (docs/visual-references/coastline-four-
// seasons-20261101 on the assets branch; user 11-01: the shore had no buffer and looked blurry and rough).
// One sharp field drives everything here: the signed distance to the coastline, computed once from the outline at
// about 70 m a pixel (the old shore texture was ~140 m a pixel and blurred, which is what made the coast look soft).
//   · sea: a clean white surf line on the shore, a fainter second line further out, turquoise shallows fading to blue
//   · land: a pale sand beach along sandy shores (and the land's sloping edge in sand), rock where hills meet the sea
//   · behind sandy shores, a belt of black pine (防砂林); fields and houses stay behind it
//   · harbours with their breakwaters, groins and offshore breakwaters along the Niigata beach, rocks and islets on
//     rocky shores
// Linear things are drawn wider than true, like the houses and trees, so they can be seen: beach ~150 m, surf ~60 m.
// The whole of Niigata's coast (user 11-05): Itoigawa to Murakami, Sado and Awashima, and a little of the coast beyond
// either end. The field is a long strip turned to lie along the coast (SW to NE), so it holds little inland or open sea.
// It is drawn from the real coastline (world.js LAND), so the prefecture's border is not a shore.
import { LITE } from './quality.js';
import * as THREE from 'three';
import { freezeMapStaticMatrices } from './static-matrices.js';
import { seasonPalette, SEASON_KEYS, seasonWeights, landWeights, seasonTransition, mixSeasonColour } from './season-blend.js';
import { setSeasonWeight } from './fade.js';
import { rngFor } from './random.js';
import { scene, P, lonOf, latOf, SURF, renderer } from './scene.js';
import { rawHeight, heightAtXZ } from './relief.js';
import { instanceByTile } from './details.js';
import { TREE, pineMat } from './trees.js';
import { inPref, nearRiver, onLand } from './world.js';
import { signedDistance } from './shore-distance.js';
import { D } from './data.js';
import { W100, WATER100_GLSL, waterNear } from './water-map.js';
import { pilotScale, plantPineBelt } from './mountain.js';
import { ART } from './art.js';
const useGrove = () => ART.model && !LITE;
import { WITHIN } from './show-law.js';
import { hasFineSight } from './sight-fine.js';
import { BATHING_KIT, BATHING_PLAIN, hutGeometry, lockersGeometry, showerGeometry, towerGeometry, canopyGeometry } from './bathing-beaches.js';

const PX = LITE ? 20 : 40;          // pixels per map unit (1 unit ≈ 2.8 km)
const RANGE = 1.2;      // distances stored up to ±RANGE units
// the land's edge is a bevel reaching FOOT units out from the outline (world.js), so the water's edge is there
export const FOOT = .35;
// the flat beach on top, about 500 m, and the pine belt behind it (drawn wider than true, user 11-05)
export const BEACH = .18;
// The beach proper. On sandy shores dunes and beach run from the land's edge (d = 0) out under the water at FOOT + w, w
// each stretch's own beach width (user 11-05: the coast followed one recipe everywhere; now each stretch follows what is
// really there, data/coast.json, drawn wider than true so it can be seen). The land sits just above the sea, so there
// is no step behind the beach. The water's edge moves out with the beach. Not at harbours or river mouths.
export const APRON = .3; // a typical beach width, for things that need one
// the ground's height there: d = signed distance to the outline, w = the beach's width there
export const beachY = (d, w = APRON) => { const R = FOOT + w; return d <= 0 ? SURF + .004 : d < R ? (SURF + .004) * Math.pow(1 - d / R, 1.2) : -.02 * Math.min(1, (d - R) / .06); };
// the strip: from a point off Oyashirazu (west of Itoigawa) toward one past Nezugaseki (the Yamagata border); along it u,
// across it v (toward the land), its corner O. Sized from the coast's points in data/outline.json, RANGE to spare.
const [AX, AZ] = P(137.45, 36.93), [BX, BZ] = P(139.66, 38.62), AL = Math.hypot(BX - AX, BZ - AZ);
const UX = (BX - AX) / AL, UZ = (BZ - AZ) / AL, VX = -UZ, VZ = UX;
const A0 = 2.6, LU = 93.3, B0 = -19.5, LV = 32.6;  // along: A0 .. A0+LU, across: B0 .. B0+LV
const OX = AX + UX * A0 + VX * B0, OZ = AZ + UZ * A0 + VZ * B0;
const W = Math.round(LU * PX), H = Math.round(LV * PX);
// strip coordinates (map units from O) <-> map
const toU = (x, z) => (x - OX) * UX + (z - OZ) * UZ, toV = (x, z) => (x - OX) * VX + (z - OZ) * VZ;
const fromUV = (u, v) => [OX + UX * u + VX * v, OZ + UZ * u + VZ * v];
// river mouths (filled in buildShore): where each meets the sea (x, z) and the way out (nx, nz); size in MOUTH_K
const MOUTH_N = 24, MOUTH = Array.from({ length: MOUTH_N }, () => new THREE.Vector4()), MOUTH_K = new Array(MOUTH_N).fill(0);
// The showcase beach (user 11-05: pick a beautiful beach and do it well): Kakuda beach, the pocket beach under Kakuda
// mountain north of Yahiko, Kakuda cape and its lighthouse at its south end. Inside this circle (x, z, radius) the sea
// is clearer, breakers roll in and the swash runs up the sand. SHORE_T: the time (world.js sets it every frame).
export const SHOWCASE = { at: [138.812, 37.776], r: 1.6 }, SHOW = new THREE.Vector3(0, 0, -1), SHORE_T = { value: 0 };
// the dunes through the year (refs: bright yellow-green in summer, dry gold under snow in winter); shoreSeason eases to it
const DUNE_GRASS = { spring: 0x9fc95a, summer: 0x8cc23c, autumn: 0xb3b056, winter: 0xc9a456 };
const DUNE = { grass: new THREE.Color(DUNE_GRASS.autumn), snow: { value: 0 } };
const DUNE_COLOURS = SEASON_KEYS.map(k => new THREE.Color(DUNE_GRASS[k]));
const SUMMER_OBJECTS = new Set(), OPEN_OBJECTS = new Set();
// where the parasols stand and their colours (season-things-layer.js: their mid and far forms)
export const BEACH_PARASOLS = [];
export function shoreSeason() {
  mixSeasonColour(DUNE.grass, DUNE_COLOURS, landWeights); DUNE.snow.value = landWeights[3];
  SUMMER_OBJECTS.forEach(m => setSeasonWeight(m, seasonTransition.parts.beach[1]));
  OPEN_OBJECTS.forEach(m => setSeasonWeight(m, 1 - seasonTransition.parts.beach[3]));
}
export const SHORE = { tex: null, grid: new THREE.Vector4(OX, OZ, UX, UZ), size: new THREE.Vector2(LU, LV), d: null, sand: null };

// data/coast.json (tools/build_coast.py) on the coarse grid: per cell the weighted sums of each measure over the coast
// points within about a kilometre (so a stretch reads as a whole, and a point measured the wrong way is outvoted), and
// the weight (has); a measure there is sum / has
function coastProps(CS, cw, ch) {
  const pts = (D.coast?.points || []).map(([lo, la, beach, woods, built, dune, cliff]) => { const [x, z] = P(lo, la); return { x, z, beach, woods, built, dune, cliff }; });
  const cell = .45, hash = new Map(), key = (i, j) => i + ',' + j;
  pts.forEach(p => { const k = key(Math.floor(p.x / cell), Math.floor(p.z / cell)); (hash.get(k) || hash.set(k, []).get(k)).push(p); });
  const out = { has: new Float32Array(cw * ch) }; ['beach', 'woods', 'built', 'dune', 'cliff'].forEach(k => out[k] = new Float32Array(cw * ch));
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const [x, z] = fromUV((i + .5) * CS / PX, (j + .5) * CS / PX), ci = Math.floor(x / cell), cj = Math.floor(z / cell), c = j * cw + i;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of hash.get(key(ci + a, cj + b)) || []) {
      const r = Math.hypot(p.x - x, p.z - z); if (r > cell) continue; const wgt = 1 - r / cell;
      out.has[c] += wgt; out.beach[c] += p.beach * wgt; out.woods[c] += p.woods * wgt; out.built[c] += p.built * wgt; out.dune[c] += p.dune * wgt; out.cliff[c] += p.cliff * wgt;
    }
  }
  return out;
}
export function planShore(rings) {
  // land mask at PX pixels a unit
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff';
  g.setTransform(UX * PX, VX * PX, UZ * PX, VZ * PX, -(OX * UX + OZ * UZ) * PX, -(OX * VX + OZ * VZ) * PX); // map -> strip pixels
  rings.forEach(r => { g.beginPath(); r.forEach(([lon, lat], i) => { const [x, z] = P(lon, lat); i ? g.lineTo(x, z) : g.moveTo(x, z); }); g.closePath(); g.fill(); });
  g.setTransform(1, 0, 0, 1, 0, 0);
  const px = g.getImageData(0, 0, W, H).data, land = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) land[i] = px[i * 4] > 127 ? 1 : 0;
  const d = signedDistance(land, W, H, PX); // + out to sea
  const patches = bathingPatches(), plain = softenBays(d, patches), was = [], kept = new Set();
  // sandy or rocky: rocky where the ground rises within ~1.5 km of the shore (sampled on a coarse grid, then spread)
  const CS = 8, cw = Math.ceil(W / CS), ch = Math.ceil(H / CS), rock = new Float32Array(cw * ch);
  const probes = new Float64Array(12);
  for (let a = 0; a < 6; a++) { const r = .25 + (a % 2) * .3, t = a * 1.05; probes[a * 2] = Math.cos(t) * r; probes[a * 2 + 1] = Math.sin(t) * r; }
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const [x, z] = fromUV((i + .5) * CS / PX, (j + .5) * CS / PX); let h = 0;
    for (let a = 0; a < 6; a++) {
      h = Math.max(h, rawHeight(lonOf(x + probes[a * 2]), latOf(z + probes[a * 2 + 1])));
      if (h >= .45) break; // smoothstep is already 1; later samples cannot change this cell's rock value.
    }
    rock[j * cw + i] = THREE.MathUtils.smoothstep(h, .2, .45);
  }
  // Coordinates repeat across every row/column. Keep fractions in Float64 to preserve the original interpolation.
  const sand = new Float32Array(W * H), xi = new Int32Array(W), xf = new Float64Array(W);
  for (let x = 0; x < W; x++) { const u = Math.min(cw - 1.001, Math.max(0, x / CS - .5)); xi[x] = u | 0; xf[x] = u - xi[x]; }
  for (let y = 0; y < H; y++) {
    const w = Math.min(ch - 1.001, Math.max(0, y / CS - .5)), j = w | 0, fw = w - j, row = y * W, lo = j * cw, hi = (j + 1) * cw;
    for (let x = 0; x < W; x++) {
      const i = xi[x], fu = xf[x];
      const R = (rock[lo + i] * (1 - fu) + rock[lo + i + 1] * fu) * (1 - fw) + (rock[hi + i] * (1 - fu) + rock[hi + i + 1] * fu) * fw;
      sand[row + x] = 1 - R;
    }
  }
  // where the rule above gets it wrong: Kakuda beach is sand though its mountain stands right behind it; the cape is rock
  // [lon, lat, radius in degrees, sandiness]
  [[138.812, 37.777, .017, 1], [138.802, 37.757, .006, 0]].forEach(([lo, la, r, val]) => {
    const [cx, cz] = P(lo, la), R = r * 40, cu = toU(cx, cz) * PX, cv = toV(cx, cz) * PX, Rp = R * PX;
    for (let y = Math.max(0, Math.floor(cv - Rp)); y < Math.min(H, Math.ceil(cv + Rp)); y++) for (let x = Math.max(0, Math.floor(cu - Rp)); x < Math.min(W, Math.ceil(cu + Rp)); x++) {
      const k = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - cu, y - cv) / Rp, .6, 1); sand[y * W + x] += (val - sand[y * W + x]) * k;
    }
  });
  // where the beach proper lies: sandy shores, not inside harbours or across river mouths
  // each stretch's own make-up (data/coast.json), smoothed along the coast over about a kilometre, on a coarse grid
  const props = coastProps(CS, cw, ch);
  const P4 = (arr, x, y) => { const u = Math.min(cw - 1.001, Math.max(0, x / CS - .5)), w = Math.min(ch - 1.001, Math.max(0, y / CS - .5)), i = u | 0, j = w | 0, fu = u - i, fw = w - j;
    return (arr[j * cw + i] * (1 - fu) + arr[j * cw + i + 1] * fu) * (1 - fw) + (arr[(j + 1) * cw + i] * (1 - fu) + arr[(j + 1) * cw + i + 1] * fu) * fw; };
  const pine = new Float32Array(W * H), duneK = new Float32Array(W * H), built = new Float32Array(W * H);
  const apron = new Float32Array(W * H), keepOff = [...HARBOURS.map(h => [...P(...h.at), .45 * h.size + .25]), ...MOUTHS_ALL().map(([lo, la, k]) => [...P(lo, la), .22 + .3 * k])];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (d[i] < -1.2 || d[i] > 1.4) continue;
    const has = P4(props.has, x, y); if (has < .05) { apron[i] = THREE.MathUtils.smoothstep(sand[i], .45, .8) * APRON; continue; }
    const beachM = P4(props.beach, x, y) / has, woodsM = P4(props.woods, x, y) / has, town = P4(props.built, x, y) / has, dune = P4(props.dune, x, y) / has, cliff = P4(props.cliff, x, y) / has;
    // a beach in the land use, or low ground at the shore: sand; high ground right at the shore and no beach: rock
    if (beachM > 40) sand[i] = Math.max(sand[i], .9); else if (cliff > 35) sand[i] = Math.min(sand[i], .25);
    let a = THREE.MathUtils.smoothstep(sand[i], .45, .8); if (a <= 0) continue;
    // how wide (aesthetics first: every sandy shore keeps a beach that reads; real dunes and wide beaches wider still, towns narrower)
    const dk = dune > 60 ? .3 : THREE.MathUtils.clamp((dune - 5) / 30, 0, 1);
    let w = THREE.MathUtils.clamp(.2 + beachM * .0007 + dk * .12 - town * .08, .13, .5);
    if (Math.abs(d[i] - FOOT - w / 2) < w + .6) { const [mx, mz] = fromUV((x + .5) / PX, (y + .5) / PX); for (const [kx, kz, r] of keepOff) a *= THREE.MathUtils.smoothstep(Math.hypot(mx - kx, mz - kz), r, r + .15); }
    apron[i] = a * w; built[i] = town * a; duneK[i] = dk * a * (1 - town);
    // the pine belt: only where there are real woods behind the shore, as wide as they are (drawn wider)
    pine[i] = woodsM > 60 ? THREE.MathUtils.clamp(.08 + woodsM * .00035, .08, .5) * (1 - town * .7) : 0;
  }
  // the bathing beaches are sand for all of their length, whatever the coarse measures say of the harbour or the hill
  // beside them; a river is cut out of the sand pixel by pixel (12-23: Teradomari's and Kashiwazaki's lay inside their harbours' clear
  // circle, so no beach was drawn there and the land's bare sloping edge showed in big flat facets)
  eachPatchPixel(patches, (i, k, x, z, b) => {
    if (d[i] < -1.2 || d[i] > 1.4) return;
    if (!kept.has(i)) { kept.add(i); was.push([i, plain.get(i) ?? d[i], sand[i], apron[i]]); } // (once: two beaches' ground can overlap)
    sand[i] = Math.max(sand[i], .95 * k);
    apron[i] += (b.sand * (.9 + .24 * vn(x * 4.3, z * 4.3)) - apron[i]) * k; // (the width swells and narrows a little, as a real one)
    duneK[i] *= 1 - .75 * k; built[i] *= 1 - .8 * k;
  });
  SHORE.was = was; SHORE.d = d; SHORE.sand = sand; SHORE.apron = apron; SHORE.pine = pine; SHORE.duneK = duneK;
  // half floats: the beach's fine bands (ripples, the drift line, the wet edge) need the distance to a few metres,
  // which 8 bits over ±RANGE could not give
  const half = new Uint16Array(W * H * 4), hf = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < W * H; i++) { half[i * 4] = hf(d[i]); half[i * 4 + 1] = hf(sand[i]); half[i * 4 + 2] = hf(apron[i]); half[i * 4 + 3] = hf(built[i]); }
  const tex = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType); tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true; SHORE.tex = tex;
  return built; // Float32 values are only needed on the CPU until the shore paths have been planned.
}
// signed distance to the shore (map units, + out to sea) and how sandy it is there; null outside the box
export function shoreAt(x, z, built) {
  if (!SHORE.d) return null;
  const u = toU(x, z) * PX - .5, v = toV(x, z) * PX - .5; if (u < 1 || v < 1 || u > W - 2 || v > H - 2) return null;
  const i = u | 0, j = v | 0, fu = u - i, fv = v - j, k = j * W + i, L = (a, b, c, e) => (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + e * fu) * fv;
  const A = SHORE.apron, Pn = SHORE.pine, Dk = SHORE.duneK;
  const s = { pine: L(Pn[k], Pn[k + 1], Pn[k + W], Pn[k + W + 1]), duneK: L(Dk[k], Dk[k + 1], Dk[k + W], Dk[k + W + 1]), d: L(SHORE.d[k], SHORE.d[k + 1], SHORE.d[k + W], SHORE.d[k + W + 1]), sand: L(SHORE.sand[k], SHORE.sand[k + 1], SHORE.sand[k + W], SHORE.sand[k + W + 1]), apron: L(A[k], A[k + 1], A[k + W], A[k + W + 1]) };
  if (built) s.built = L(built[k], built[k + 1], built[k + W], built[k + W + 1]); // only path planning requests this field
  return s;
}
// the GLSL both the sea and the land use: uShore (r: distance, g: sandiness), uShoreGrid (corner O, direction u),
// uShoreSize (length along, width across)
export const SHORE_GLSL = `uniform sampler2D uShoreField; uniform vec4 uShoreGrid; uniform vec2 uShoreSize;
vec3 shoreAt(vec2 p) { // x: signed distance (+ sea), y: sandiness, z: 1 inside the field
  vec2 q = p - uShoreGrid.xy, ax = uShoreGrid.zw;
  vec2 uv = vec2( dot( q, ax ), dot( q, vec2( -ax.y, ax.x ) ) ) / uShoreSize;
  float inside = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);
  vec4 t = texture2D(uShoreField, clamp(uv, 0., 1.));
  float edge = min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y));
  return vec3(clamp(t.r, -${RANGE.toFixed(2)}, ${RANGE.toFixed(2)}), t.g, inside * smoothstep(0., .03, edge));
}
float apronAt(vec2 p) { vec2 q = p - uShoreGrid.xy, ax = uShoreGrid.zw; return texture2D(uShoreField, clamp(vec2( dot( q, ax ), dot( q, vec2( -ax.y, ax.x ) ) ) / uShoreSize, 0., 1.)).b; }
// distance from the water's edge: the foot of the land's sloping edge, or the outer edge of the beach where there is one
float waterEdge(float d, float apron) { return d - ${FOOT.toFixed(2)} - apron; } // apron: the beach's width there (apronAt)
float builtAt(vec2 p) { vec2 q = p - uShoreGrid.xy, ax = uShoreGrid.zw; return texture2D(uShoreField, clamp(vec2( dot( q, ax ), dot( q, vec2( -ax.y, ax.x ) ) ) / uShoreSize, 0., 1.)).a; }
// The beach (user 11-05: the sand matters most; drawn wider than true, like everything linear on the map). d is the
// signed distance to the outline: the flat beach runs from -BEACH to 0, then the land's sloping edge down to the
// water at FOOT. Back to front: dunes with marram grass, dry sand in wind ripples, the drift line, wet sand, the film
// of the last wave. Fine detail only once it is big enough on screen, so it never shimmers from afar.
float sdHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float sdNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f );
  return mix( mix( sdHash( i ), sdHash( i + vec2( 1, 0 ) ), f.x ), mix( sdHash( i + vec2( 0, 1 ) ), sdHash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
// the season on the shore (shoreSeason sets it, easing): the dunes' grass colour, how much snow lies on dunes and beach
uniform vec3 uDuneGrass; uniform float uShoreSnow;
// After the coast references (assets branch, coast close-ups 11-05): a wide warm cream beach; behind it dunes of bright
// grass mounds with sand showing in the hollows, thicker toward the pines; a strong orange-brown band of wet sand at
// the water; in winter snow on the dunes with the dry golden grass poking through. dune: the mound's height there (the
// beach's own surface knows it, 0..1), or -1 to take it from noise (the land's top and its edge).
// px is the map footprint evaluated in main, before coastal branches or river-mouth discards.
vec3 sandAt2( vec2 p, float d, float dune, float px ) {
  float F = ${FOOT.toFixed(3)};
  float grainK = 1. - smoothstep( .0015, .005, px ), rippleK = 1. - smoothstep( .003, .01, px ), duneK = 1. - smoothstep( .01, .04, px );
  float big = sdNoise( p * 7. ) * .6 + sdNoise( p * 23. ) * .4;
  vec3 c = mix( vec3( .98, .91, .72 ), vec3( .95, .85, .63 ), smoothstep( .3, .85, big ) * .6 );
  // wind ripples and grain on the dry sand
  float rip = sin( d * 1100. + sdNoise( p * 45. ) * 7. );
  c *= 1. + rip * .035 * rippleK * ( 1. - smoothstep( F - .14, F - .11, d ) );
  c *= 1. + ( sdHash( floor( p * 1400. ) ) - .5 ) * .08 * grainK;
  // the dunes: grass on the mounds, sand in the hollows, thicker toward the back
  float zone = 1. - smoothstep( -.1, -.02, d );
  float mound = dune >= 0. ? dune : sdNoise( p * 14. ) * .6 + sdNoise( p * 35. ) * .4;
  float tuft = sdNoise( p * 90. ) * .5 + ( sdHash( floor( p * 500. ) ) - .5 ) * .3 * grainK;
  float grass = smoothstep( .12, .38, mound * .8 + tuft * .35 + ( 1. - smoothstep( -.3, -.12, d ) ) * .5 ) * zone;
  c = mix( c, uDuneGrass * ( .82 + .32 * sdNoise( p * 60. ) ), grass );
  // the drift line, then the wet sand: warm orange-brown, darker at the very edge
  float dl = abs( d - ( F - .13 ) + ( sdNoise( p * 60. ) - .5 ) * .025 );
  c = mix( c, vec3( .66, .55, .4 ), ( 1. - smoothstep( .004, .01, dl ) ) * smoothstep( .4, .62, sdNoise( p * 90. ) ) * .5 * duneK );
  float wet = smoothstep( F - .12 - .05 * uShoreSnow, F - .06, d );
  c = mix( c, mix( vec3( .82, .62, .41 ), vec3( .55, .45, .36 ), uShoreSnow ), wet * .9 );
  c = mix( c, mix( vec3( .7, .52, .35 ), vec3( .45, .38, .32 ), uShoreSnow ), smoothstep( F - .05, F - .01, d ) * .6 );
  // snow on the dunes and the upper beach, in patches toward the wet sand; the dry grass pokes through it
  float snow = uShoreSnow * ( 1. - smoothstep( F - .24 + ( sdNoise( p * 25. ) - .5 ) * .08, F - .15, d ) );
  c = mix( c, vec3( .95, .97, .99 ), snow * ( 1. - grass * smoothstep( .55, .8, tuft + .3 ) * .8 ) );
  return c;
}
vec3 sandAt( vec2 p, float d, float px ) { return sandAt2( p, d, -1., px ); }
// River mouths: a fan of muddy river water spreading out to sea, its edges breaking up and drifting; the channel
// through the beach (z), and foam where the river meets the waves (y). x: how much river water.
uniform vec4 uMouth[${MOUTH_N}]; uniform float uMouthK[${MOUTH_N}];
vec3 mouthAt( vec2 p, float t ) {
  float plume = 0., foam = 0., chan = 0.;
  for ( int i = 0; i < ${MOUTH_N}; i++ ) {
    vec4 m = uMouth[i]; float k = uMouthK[i]; if ( k <= 0. ) continue;
    vec2 q = p - m.xy; float a = dot( q, m.zw ), b = dot( q, vec2( -m.w, m.z ) );
    b += .3 * k * sin( a * 2.2 / k + sdNoise( p * 1.5 ) * 2. ) * smoothstep( .3, 1.5, a ); // the plume bends with the current
    float w = .07 * k + max( a, 0. ) * .5, wob = ( sdNoise( p * 7. + vec2( t * .03, -t * .02 ) ) - .5 ) * .2 * k;
    plume = max( plume, ( 1. - smoothstep( w * .45, w, abs( b ) + wob ) ) * smoothstep( -.1, .05, a ) * ( 1. - smoothstep( 1.1 * k, 2.6 * k, a ) ) );
    chan = max( chan, ( 1. - smoothstep( .02 + .07 * k, .035 + .1 * k, abs( b ) ) ) * smoothstep( -.25, -.15, a ) * ( 1. - smoothstep( ${FOOT.toFixed(2)}, ${(FOOT + .08).toFixed(2)}, a ) ) );
    foam = max( foam, ( 1. - smoothstep( 0., .06, abs( a - ${(FOOT + .12).toFixed(2)} ) ) ) * ( 1. - smoothstep( w * .5, w * .9, abs( b ) ) ) * smoothstep( .45, .72, sdNoise( p * 40. + vec2( t * .5, 0. ) ) ) );
  }
  return vec3( plume, foam, chan );
}
// The showcase beach (SHOWCASE): how much of it is here (0..1)
uniform vec3 uShow; uniform float uShoreT;
float showAt( vec2 p ) { return uShow.z > 0. ? 1. - smoothstep( uShow.z * .65, uShow.z, length( p - uShow.xy ) ) : 0.; }
// its sea, d from the water's edge: clear water over sand (emerald to turquoise, light rippling on the bottom up close),
// rows of breakers rolling in, foam spreading behind each. Returns colour and amount.
vec4 showSea( vec2 p, float d, float t, float px ) {
  float fine = 1. - smoothstep( .003, .012, px );
  vec3 c = mix( vec3( .42, .86, .78 ), vec3( .22, .7, .8 ), smoothstep( .03, .45, d ) );
  c = mix( c, vec3( .16, .5, .68 ), smoothstep( .4, .95, d ) );
  // light on the sandy bottom: a moving net of bright lines, only in the shallows and once it is big enough to see
  vec2 q = p * 160.; float net = abs( sdNoise( q + vec2( t * .6, t * .4 ) ) - sdNoise( q * 1.3 - vec2( t * .5, -t * .3 ) ) );
  c += vec3( .14, .16, .12 ) * ( 1. - smoothstep( .0, .08, net ) ) * fine * ( 1. - smoothstep( .05, .35, d ) );
  // breakers: crests moving in toward the shore, broken along their length, foam spreading behind them as they come in
  float ph = d / .085 + t * .32 + ( sdNoise( p * 9. ) - .5 ) * .6, f = fract( ph );
  float crest = smoothstep( .86, .97, f ) * smoothstep( .38, .6, sdNoise( p * vec2( 30., 30. ) + floor( ph ) * 7. ) );
  float trail = ( 1. - smoothstep( .0, .25, f ) ) * smoothstep( .5, .75, sdNoise( p * 70. + floor( ph ) * 3. ) ) * .5;
  float zone = smoothstep( .015, .05, d ) * ( 1. - smoothstep( .22, .36, d ) );
  c = mix( c, vec3( .97, .99, 1. ), clamp( ( crest + trail ) * zone, 0., 1. ) );
  return vec4( c, 1. );
}
// the swash on the sand: the last of each wave runs up the beach's sloping edge and slides back. h: how far up from
// the water's edge (map units across). Returns colour and amount (on top of the sand).
vec4 showSwash( vec2 p, float h, float t ) {
  float cyc = fract( t * .23 + sdNoise( p * 6. ) * .35 ), reach = .085 * sin( 3.1416 * pow( cyc, .7 ) );
  reach *= .75 + .5 * sdNoise( p * 22. );
  float film = 1. - smoothstep( reach - .006, reach, h ), edge = ( 1. - smoothstep( .0, .007, abs( h - reach ) ) ) * step( .004, reach );
  vec3 c = mix( vec3( .55, .8, .8 ), vec3( .97, .99, 1. ), edge );
  return vec4( c, clamp( film * .55 + edge, 0., 1. ) );
}
// A rocky shore's cliff (the land's sloping edge, y: height above the sea): layered rock, darker cracks, grass
// hanging over the top, a dark wet band with weed at the foot.
vec3 rockAt( vec2 p, float y, float px ) {
  float fineK = 1. - smoothstep( .004, .015, px );
  float n = sdNoise( p * 18. ) * .6 + sdNoise( p * 55. ) * .4;
  vec3 c = mix( vec3( .6, .55, .47 ), vec3( .44, .41, .38 ), smoothstep( .25, .8, n ) );
  float strata = sin( y * 110. + sdNoise( p * 25. ) * 3. );
  c *= 1. + strata * .07 * fineK;
  c *= 1. - .28 * smoothstep( .62, .75, sdNoise( p * vec2( 140., 140. ) + y * 6. ) ) * fineK; // cracks
  c = mix( c, vec3( .42, .56, .32 ), smoothstep( ${(SURF - .07).toFixed(3)}, ${(SURF - .02).toFixed(3)}, y + ( sdNoise( p * 70. ) - .5 ) * .04 ) ); // grass over the top
  c = mix( c, vec3( .3, .3, .27 ), 1. - smoothstep( .025, .06, y ) );       // wet
  c = mix( c, vec3( .3, .33, .22 ), ( 1. - smoothstep( .008, .025, y ) ) * .7 ); // weed
  return c;
}
// Off a rocky shore: in places a wave-cut platform (海食台) at the water line with tide pools, and broken surf that
// bursts on it. d: distance from the water's edge (waterEdge), r: how rocky (0..1), t: time. Returns colour and amount.
vec4 rockSea( vec2 p, float d, float r, float t ) {
  float where = smoothstep( .48, .62, sdNoise( p * 3.2 ) );                         // only along some stretches
  float w = ( .04 + .07 * sdNoise( p * 9. ) ) * where, edge = d - w + ( sdNoise( p * 70. ) - .5 ) * .03;
  float shelf = ( 1. - smoothstep( -.004, .004, edge ) ) * r;
  vec3 c = mix( vec3( .55, .51, .45 ), vec3( .4, .38, .35 ), sdNoise( p * 120. ) );
  c = mix( c, vec3( .25, .5, .55 ), smoothstep( .62, .7, sdNoise( p * 160. ) ) * .8 ); // tide pools
  // surf breaking on the shelf's edge (or the cliff's foot where there is none): broken, moving
  float burst = ( 1. - smoothstep( 0., .05, edge ) ) * smoothstep( .35, .75, sdNoise( p * 45. + vec2( t * .7, -t * .4 ) ) ) * ( 1. - shelf ) * r;
  c = mix( c, vec3( .98, .99, 1. ), 1. - shelf );
  return vec4( c, clamp( shelf + burst * .9, 0., 1. ) );
}
`;
// the rivers (water-map.js), for the beach and the land's edge to let them through
export const riverUniforms = () => ({ uWater100: { value: W100.tex }, uWater100Flow: { value: W100.flow }, uWater100Along: { value: W100.along }, uWater100Grid: { value: W100.grid } });
export const shoreUniforms = () => ({ uShoreField: { value: SHORE.tex }, uShoreGrid: { value: SHORE.grid }, uShoreSize: { value: SHORE.size }, uMouth: { value: MOUTH }, uMouthK: { value: MOUTH_K }, uShow: { value: SHOW }, uShoreT: SHORE_T, uDuneGrass: { value: DUNE.grass }, uShoreSnow: DUNE.snow });

// ---------- things standing on and off the shore ----------
// behind a sandy shore: the pine belt (fields and houses keep out of it and the beach)
// behind a sandy shore: its pine belt where there is one (fields and houses keep out of it and off the beach's top)
export const shoreBand = (x, z) => { const s = shoreAt(x, z); return !!s && s.sand > .6 && s.d > -Math.max(s.pine + .04, .06) && s.d < .02; };
export const pineBeltAt = (x, z) => { const s = shoreAt(x, z); return !!s && s.sand > .6 && s.pine > 0 && s.d > -(s.pine + .04) && s.d < -.03; };

const BREAKWATER = Object.freeze({ width: .55, height: .035, colour: 0x9fa19a });
// harbours: where they really are; the breakwaters' shape is illustrative
const HARBOURS = [
  { name: 'Niigata West Port', at: [139.045, 37.935], size: 1.3 },
  { name: 'Niigata East Port', at: [139.225, 37.995], size: 1.2 },
  { name: 'Teradomari', at: [138.768, 37.643], size: .7 },
  { name: 'Ryotsu', at: [138.443, 38.081], size: .9 },
  { name: 'Ogi', at: [138.285, 37.812], size: .8 },
  { name: 'Akadomari', at: [138.385, 37.874], size: .6 },
  { name: 'Matsugasaki', at: [138.47, 37.93], size: .5 },
  { name: 'Aikawa', at: [138.24, 38.03], size: .5 },
  // along the rest of the mainland and on Awashima (11-05)
  { name: 'Himekawa (Itoigawa)', at: [137.85, 37.045], size: .8 },
  { name: 'Nou', at: [137.98, 37.1], size: .5 },
  { name: 'Naoetsu', at: [138.245, 37.185], size: 1.1 },
  { name: 'Kashiwazaki', at: [138.545, 37.355], size: .8 },
  { name: 'Iwafune', at: [139.44, 38.195], size: .8 },
  { name: 'Awashima', at: [139.25, 38.47], size: .4 },
];
// is a map point in the detail range? (beyond the border the land is a grey placeholder: no pines, no rocks)
const prefXZ = (x, z) => inPref(lonOf(x), latOf(z));
// every point of the strip, about step apart and jittered, as map points
function eachInStrip(step, kind, fn) {
  for (let v = 0; v < LV; v += step) for (let u = 0; u < LU; u += step) {
    rnd = rngFor(kind, u.toFixed(5), v.toFixed(5));
    const [x, z] = fromUV(u + rnd() * step, v + rnd() * step); fn(x, z);
  }
}
let rnd = rngFor('shore');
// the way out to sea at a point: the distance field's gradient
function outward(x, z) {
  const e = .03, a = shoreAt(x + e, z), b = shoreAt(x - e, z), c = shoreAt(x, z + e), d = shoreAt(x, z - e);
  if (!a || !b || !c || !d) return null;
  const gx = a.d - b.d, gz = c.d - d.d, l = Math.hypot(gx, gz) || 1; return [gx / l, gz / l];
}
// the nearest point on the shoreline to (x, z): step along the gradient
function toShore(x, z) {
  for (let i = 0; i < 12; i++) { const s = shoreAt(x, z), n = outward(x, z); if (!s || !n) return null; x -= n[0] * s.d; z -= n[1] * s.d; if (Math.abs(s.d) < .004) break; }
  return [x, z];
}
const CAPES = [[138.802, 37.757]]; // Kakuda cape stays rock beside its beach
// the stretch each bathing beach covers: its middle, how it is drawn, and k, 1 along its length and easing to 0 beyond
function bathingPatches() {
  return BATHING().map(b => { const k = BATHING_KIT[b.id] || BATHING_PLAIN, [x, z] = P(...(k.cover || b.at)), r = k.reach || .95; return { x, z, sand: k.sand, soft: k.soft || .16, in: r, out: r + .45 }; });
}
function eachPatchPixel(patches, fn) {
  for (const b of patches) {
    const cu = toU(b.x, b.z) * PX, cv = toV(b.x, b.z) * PX, R = b.out * PX;
    for (let y = Math.max(0, Math.floor(cv - R)); y < Math.min(H, Math.ceil(cv + R)); y++) for (let x = Math.max(0, Math.floor(cu - R)); x < Math.min(W, Math.ceil(cu + R)); x++) {
      const [mx, mz] = fromUV((x + .5) / PX, (y + .5) / PX), away = CAPES.map(([lo, la]) => { const [cx, cz] = P(lo, la); return THREE.MathUtils.smoothstep(Math.hypot(mx - cx, mz - cz), .2, .36); });
      const k = (1 - THREE.MathUtils.smoothstep(Math.hypot(mx - b.x, mz - b.z), b.in, b.out)) * Math.min(...away);
      if (k > 0) fn(y * W + x, k, mx, mz, b);
    }
  }
}
// The water's edge is a line of equal distance from the outline, and such a line has a crease in every bay. At a bathing
// beach the distance is averaged over about .16 units (`soft`), so the edge runs round a bay in one soft curve. A straight shore
// averages to itself; a thin pier of the outline goes under the sand.
function softenBays(d, patches) {
  const now = new Map();
  eachPatchPixel(patches, (i, k, mx, mz, patch) => {
    const r = Math.max(2, Math.round(patch.soft * PX));
    const near = THREE.MathUtils.smoothstep(d[i], -.5, -.15); if (near <= 0 || d[i] > 1.1) return;
    const x = i % W, y = (i - x) / W; let sum = 0, n = 0;
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const q = 1 - Math.hypot(a, b) / (r + 1); if (q <= 0) continue;
      const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; sum += d[Y * W + X] * q; n += q; }
    now.set(i, d[i] + (sum / n - d[i]) * near * k);
  });
  const before = new Map(); now.forEach((v, i) => { before.set(i, d[i]); d[i] = v; }); return before;
}
// The harbours and groins are planned on the shore as it is without the bathing beaches' wider sand, so widening a beach
// neither adds a groin nor moves a harbour: this swaps the two shores, and swaps back when called again.
function swapPlainShore() {
  for (const q of SHORE.was) { const i = q[0]; [q[1], SHORE.d[i]] = [SHORE.d[i], q[1]]; [q[2], SHORE.sand[i]] = [SHORE.sand[i], q[2]]; [q[3], SHORE.apron[i]] = [SHORE.apron[i], q[3]]; }
}
// The land's slab ends in a rounded edge that falls to the sea over FOOT units. Where a beach is drawn it lies on that
// edge, and a beach narrower than about .5 is lower than it, so the edge stood out of the sand in flat facets. Its
// lower rings go under the sand there, and so does a thin pier's top once softenBays has laid the beach over it.
// Done here, after world.js has made the slab and drawn its edge in along the basins (coast-bevel.js), so neither knows of the other.
function sinkUnderBeach(geometry) {
  const p = geometry.attributes.position; let sunk = 0;
  for (let i = 0; i < p.count; i++) {
    const s = shoreAt(p.getX(i), p.getZ(i)); if (!s || s.apron < .03 || s.d > FOOT + s.apron) continue;
    if (p.getY(i) > SURF - .001 && s.d < .05) continue;
    p.setY(i, Math.min(p.getY(i), -.5)); sunk++; // (deep, so that where a river is cut through the sand no ramp of it shows)
  }
  if (sunk) p.needsUpdate = true; return sunk;
}
let pendingPines = [], shoreRocks = null;
// the pine belt (and the shore rocks' clearing), planted after the place models, stations and landmarks are built: a pine whose crown would reach into one
// of them is left out (models-v2 11-05, found by niigataMap.lint(): pines stood inside the aquarium, Teradomari, Toki Messe)
export function plantShorePines(blocked) {
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const pines = pendingPines.filter(t => !blocked(t.x, t.z, t.s * .5)); pendingPines = [];
  pines.forEach(t => { t.y = heightAtXZ(t.x, t.z) - .01; t.s *= pilotScale(t.x, t.z, 'pine'); }); // (smaller inside the mountain pilot, as its trees) // the ground as it finally is (pines floated where the relief changed after planning, lint 11-06)
  // the rocks are already placed: those under a place's model (Onogame, Nou) are taken away
  if (shoreRocks) { const { im, rocks } = shoreRocks, Z = new THREE.Matrix4().makeScale(0, 0, 0); rocks.forEach(([x, z, r], i) => { if (blocked(x, z, r)) im.setMatrixAt(i, Z); }); im.instanceMatrix.needsUpdate = true; }
  // Keep the mapped belt and the model clearances, but give each trunk to one renderer.
  if (useGrove()) { plantPineBelt(pines); return; }
  // The woods fade changes the drawn count, not the matrices. Avoid r186's
  // per-draw matrix UBO for batches that fit the uniform buffer limit.
  const build = renderer.backend?.isWebGPUBackend ? {
    userData: houseNodeShareEnabled(globalThis.location?.search) ? { tileObjectFade: 'pine' } : null,
    made: im => storeStaticInstanceMatrices(renderer, im),
  } : null;
  instanceByTile(pines, TREE.pine, pineMat, (t, m) => m.compose(v.set(t.x, SURF + t.y, t.z), q.setFromAxisAngle(up, t.a), sc.set(t.s, t.s * t.h, t.s)), 'woods', true, () => rnd() * .6, false, {}, build);
}
// the rivers' mouths: [lon, lat, size]
// (the hand-placed list of 10-31, sizes as drawn then; user 11-07: every river reaches the sea, so the mouths found by
// tools/build_water.py, data/river-mouths.json, are added: a river's channel through the beach, its plume of river
// water, and no sand or pines over it). Up to MOUTH_N, biggest first; a found mouth near a listed one is that one.
const HAND_MOUTHS = [[139.06, 37.945, 1], [139.125, 37.962, .8], [139.425, 38.11, .5], [138.252, 37.183, .45], [137.865, 37.045, .5], [139.33, 38.045, .35]];
let mouthList = null;
const MOUTHS_ALL = () => mouthList ??= [...HAND_MOUTHS, ...(D['river-mouths'] || []).filter(([lo, la]) => !HAND_MOUTHS.some(([a, b]) => Math.hypot(lo - a, la - b) < .02))].slice(0, MOUTH_N);
// smooth value noise for the dunes' mounds (the same in every visit)
const nh = (x, z) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); };
const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g);
  return (nh(i, j) * (1 - u) + nh(i + 1, j) * u) * (1 - w) + (nh(i, j + 1) * (1 - u) + nh(i + 1, j + 1) * u) * w; };
// how much dune mound stands at a map point (0..1), and how much of the ground there is dune (only the upper beach)
const moundAt = (x, z) => Math.max(0, (vn(x * 14, z * 14) * .65 + vn(x * 33, z * 33) * .35 - .3) / .7);
const duneZone = (d, w = APRON) => THREE.MathUtils.smoothstep(d, 0, .05) * (1 - THREE.MathUtils.smoothstep(d, .45 * (FOOT + w), .62 * (FOOT + w)));
// how tall the mounds stand: low dunes everywhere there is a beach, the real high dunes (Niigata's 20-40 m) much taller
const moundH = dk => .018 + .075 * dk;
// ---------- paths (user 11-05, after the coast references): sandy tracks through the dunes from the pine belt down to the
// beach, and a zigzag up Kakuda cape to its lighthouse. Kept as polylines; the dunes are levelled under them, the pines
// keep off them, and a strip of trodden sand is laid along them (buildPaths).
const PATHS = [], PATH_CELL = .25, pathHash = new Map();
function addPath(pts, w) {
  const path = { pts, w }; PATHS.push(path);
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    for (let t = 0; t <= 1; t += .25) { const k = Math.floor((ax + (bx - ax) * t) / PATH_CELL) + ',' + Math.floor((az + (bz - az) * t) / PATH_CELL); (pathHash.get(k) || pathHash.set(k, new Set()).get(k)).add(path); }
  }
}
// 1 on a path, falling to 0 a little beyond its edge
export function pathAt(x, z) {
  const near = pathHash.get(Math.floor(x / PATH_CELL) + ',' + Math.floor(z / PATH_CELL)); if (!near) return 0;
  let best = 0;
  for (const { pts, w } of near) for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), dd = Math.hypot(x - ax - dx * t, z - az - dz * t);
    best = Math.max(best, 1 - THREE.MathUtils.smoothstep(dd, w * .5, w * 1.6));
  }
  return best;
}
// the same nearest shore point traffic.js stands its lighthouses on (so Kakuda cape's path ends at that lighthouse)
function coastNear(lon, lat, r = .04) {
  let best = null, bd = Infinity;
  for (let i = -16; i <= 16; i++) for (let j = -16; j <= 16; j++) {
    const lo = lon + i * r / 16, la = lat + j * r / 16; if (!onLand(lo, la)) continue;
    const sea = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => !onLand(lo + a * .006, la + b * .006));
    const d = Math.hypot(i, j); if (sea && d < bd) { bd = d; best = [lo, la]; }
  }
  return best;
}
export const KAKUDA_LIGHT = [138.813, 37.76]; // traffic.js's Kakuda cape lighthouse is asked for here
const smoothLine = (pts, n = 6) => { const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'); return c.getSpacedPoints(Math.max(2, pts.length * n)).map(v => [v.x, v.z]); };
function planPaths(built) {
  // through the dunes: about every 2.5 km where there are dunes, from the pine belt's edge (or the land's) to the beach
  let last = null, k = 0;
  const across = (q, n, o0, o1, wig) => { const pts = []; for (let i = 0; i <= 10; i++) { const o = o0 + (o1 - o0) * i / 10, side = Math.sin(i * .9 + wig) * .028 * Math.sin(Math.PI * i / 10); pts.push([q[0] + n[0] * o - n[1] * side, q[1] + n[1] * o + n[0] * side]); } return pts; };
  for (const [lo, la] of D.coast?.points || []) {
    const q0 = P(lo, la); if (last && Math.hypot(q0[0] - last[0], q0[1] - last[1]) < .9) continue;
    const s = shoreAt(...q0, built); if (!s || s.sand < .75 || s.apron < .18 || s.duneK < .12 || s.built > .3 || !prefXZ(...q0)) continue;
    const q = toShore(...q0), n = q && outward(...q); if (!n) continue;
    // from the edge of the pines (at most ~700 m in), and only where the land behind is low: not up a mountain's flank
    const o0 = -Math.min(s.pine > .02 ? s.pine + .05 : .08, .25); if (heightAtXZ(q[0] + n[0] * o0, q[1] + n[1] * o0) > .06) continue;
    addPath(smoothLine(across(q, n, o0, FOOT * .78, k++ * 2.3)), .026); last = q0;
  }
  // one at each bathing beach, down to its huts
  BATHING().forEach((b, i) => { const q = toShore(...P(...b.at)), n1 = q && outward(...q), s = q && shoreAt(...q); if (!n1 || !s) return;
    const n = outward(q[0] + n1[0] * .35, q[1] + n1[1] * .35) || n1; // (as buildBathingBeaches takes it)
    if (PATHS.some(({ pts }) => pts.some(p => Math.hypot(p[0] - q[0], p[1] - q[1]) < .35))) return; // (a dune track already comes down here)
    const o0 = -Math.min(s.pine > .02 ? s.pine + .05 : .08, .25); if (heightAtXZ(q[0] + n[0] * o0, q[1] + n[1] * o0) > .06) return;
    addPath(smoothLine(across(q, n, o0, FOOT * .7, i * 1.7)), .024); });
  // Kakuda cape: from the beach's south end, zigzagging up the cape to the lighthouse's door
  const L = coastNear(...KAKUDA_LIGHT), B = toShore(...P(138.8105, 37.7665));
  if (L && B) {
    const [lx, lz] = P(...L), nB = outward(...B), b0 = [B[0] - nB[0] * .02, B[1] - nB[1] * .02], dx = lx - b0[0], dz = lz - b0[1], len = Math.hypot(dx, dz) || 1;
    const pts = []; for (let i = 0; i <= 6; i++) { const t = i / 6, side = (i % 2 ? 1 : -1) * .035 * Math.sin(Math.PI * t) ** .5; pts.push([b0[0] + dx * t * .93 - dz / len * side, b0[1] + dz * t * .93 + dx / len * side]); }
    addPath(smoothLine(pts, 10), .02); KAKUDA.path = PATHS[PATHS.length - 1]; KAKUDA.light = [lx, lz];
  }
}
const KAKUDA = { path: null, light: null };
// the strip of trodden sand along each path, on the ground as it is there (beach, dunes levelled, or the land and its
// relief), a fence of posts along the cape path, pines on the cape
function buildPaths(pines) {
  rnd = rngFor('shore-paths');
  const pos = [], idx = [], up = .006;
  const ground = (x, z) => shoreGroundAt(x, z) ?? (onLand(lonOf(x), latOf(z)) ? SURF + heightAtXZ(x, z) : 0);
  PATHS.forEach(({ pts, w }) => {
    const base = pos.length / 3;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2;
      const [x, z] = pts[i];
      pos.push(x + nx, ground(x + nx, z + nz) + up, z + nz, x - nx, ground(x - nx, z - nz) + up, z - nz);
      if (i) { const k = base + i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
    }
  });
  if (pos.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const nrm = g.attributes.normal; let sum = 0; for (let i = 0; i < nrm.count; i++) sum += nrm.getY(i);
    if (sum < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
    const m = new THREE.MeshStandardMaterial({ color: 0xd9bb86, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    seasonPalette(m, [0xd9bb86, 0xd9bb86, 0xd9bb86, 0xa08a6c]); // a brown track through winter snow
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.name = 'paths'; scene.add(mesh); freezeMapStaticMatrices(mesh);
  }
  if (KAKUDA.path) {
    // posts along the cape path's sea side, and pines over the cape round it (the lighthouse itself is traffic.js's)
    const posts = [], { pts } = KAKUDA.path, [lx, lz] = KAKUDA.light;
    for (let i = 2; i < pts.length - 2; i += 3) {
      const a = pts[i - 1], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, x = pts[i][0] + dz / l * .016, z = pts[i][1] - dx / l * .016;
      posts.push({ x, y: ground(x, z), z });
    }
    const post = new THREE.BoxGeometry(.004, .02, .004); post.translate(0, .01, 0);
    const Q = new THREE.Quaternion(), V = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    instanceByTile(posts, post, new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: .9 }), (it, M) => M.compose(V.set(it.x, it.y, it.z), Q, one), 'beach', false, () => rnd() * .6, false);
    for (let i = 0; i < 160 && pines.length < 1e6; i++) {
      const a = rnd() * 6.28, r = .05 + rnd() * .22, x = lx + Math.cos(a) * r, z = lz + Math.sin(a) * r;
      if (!onLand(lonOf(x), latOf(z)) || pathAt(x, z) > .05) continue;
      const s = shoreAt(x, z); if (s && s.d > -.03) continue;
      pines.push({ x, y: heightAtXZ(x, z) - .01, z, a: rnd() * 6.28, s: .3 + rnd() * .16, h: .9 + rnd() * .3 });
    }
  }
}
// the ground's height where the shore puts something under it: the beach (with its dune mounds); null elsewhere. For things standing there and for niigataMap.lint() (devtools.js), which otherwise sees the sea.
export function shoreGroundAt(x, z) {
  const s = shoreAt(x, z); if (!s || !(s.apron > .01) || s.d < -.04 || s.d > FOOT + s.apron + .08) return null;
  return beachY(s.d, s.apron) + moundH(s.duneK) * moundAt(x, z) * duneZone(s.d, s.apron) * (1 - pathAt(x, z));
}
// the beach proper as a surface: a grid on the shore field's own pixels, only where there is beach; the upper part rises
// in grassy dune mounds (the references' dunes), only upward, so the land's edge under them never shows
function buildApron() {
  const D = SHORE.d, A = SHORE.apron, Dk = SHORE.duneK, idx = new Int32Array(W * H).fill(-1), pos = [], dune = [];
  // (the band's outline is cut per pixel in the shader below and in beachNodes, on the field's filtered values: a mesh of whole
  // cells only had a staircase of 70 m cells for its outline, at the river mouths and along the land. So the mesh takes
  // every cell with a corner in the band, and the vertices one cell beyond it that those need)
  const inBand = i => A[i] > .01 && D[i] > -.04 && D[i] < FOOT + A[i] + .08;
  const near = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inBand(y * W + x))
    for (let b = Math.max(0, y - 1); b <= Math.min(H - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(W - 1, x + 1); a++) near[b * W + a] = 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!near[i]) continue;
    const [mx, mz] = fromUV((x + .5) / PX, (y + .5) / PX), a = A[i];
    const mo = moundAt(mx, mz);
    const pk = pathAt(mx, mz);
    idx[i] = pos.length / 3; pos.push(mx, beachY(D[i], a) + moundH(Dk[i]) * mo * duneZone(D[i], a) * (1 - pk), mz); dune.push(mo * (1 - pk));
  }
  // the faces in pieces of the coast (user 11-13: one mesh along the whole coast was never left out of view, so its
  // 300 thousand faces were drawn even from the mountains): each piece is culled on its own; all share the vertices
  const PIECE = 96, pieces = new Map();
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const a = idx[y * W + x], b = idx[y * W + x + 1], c = idx[(y + 1) * W + x], e = idx[(y + 1) * W + x + 1];
    if (a < 0 || b < 0 || c < 0 || e < 0) continue;
    if (!inBand(y * W + x) && !inBand(y * W + x + 1) && !inBand((y + 1) * W + x) && !inBand((y + 1) * W + x + 1)) continue;
    const key = Math.floor(x / PIECE) + ',' + Math.floor(y / PIECE);
    if (!pieces.has(key)) pieces.set(key, []);
    pieces.get(key).push(a, c, b, b, c, e);
  }
  const tri = [...pieces.values()].flat();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aDune', new THREE.Float32BufferAttribute(dune, 1)); g.setIndex(tri); g.computeVertexNormals();
  // keep the faces pointing up whichever way the strip's axes turn
  const nrm = g.attributes.normal; let up = 0; for (let i = 0; i < nrm.count; i++) up += nrm.getY(i);
  if (up < 0) { for (let i = 0; i < tri.length; i += 3) { const t = tri[i + 1]; tri[i + 1] = tri[i + 2]; tri[i + 2] = t; } g.setIndex(tri); g.computeVertexNormals(); }
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 });
  m.onBeforeCompile = sh => {
    beachNodes(sh,FOOT);
    Object.assign(sh.uniforms, shoreUniforms(), riverUniforms());
    sh.vertexShader = 'attribute float aDune; varying float vDune; varying vec3 vBeachW;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n vBeachW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vDune = aDune;');
    sh.fragmentShader = 'varying float vDune; varying vec3 vBeachW;\n' + SHORE_GLSL + '\n' + WATER100_GLSL + '\n' + sh.fragmentShader
      .replace('void main() {', 'void main() {\n float shorePixelSize = length( fwidth( vBeachW.xz ) );')
      .replace('#include <color_fragment>', `#include <color_fragment>
  { vec2 p = vBeachW.xz;
    if ( water100( p ).x < 0. ) discard; // a river crossing the beach to the sea (user 11-07): the sea and its plume show through
    vec3 s = shoreAt( p ); float ap = apronAt( p );
    if ( ap <= .01 || s.x <= -.04 || s.x >= ${FOOT.toFixed(2)} + ap + .08 ) discard; // the band's own outline (buildApron)
    vec3 c = sandAt2( p, s.x - ap, vDune, shorePixelSize );
    // where a town comes to the shore: a sea wall of concrete steps along the land's edge, the beach in front narrow
    float town = builtAt( p ), wall = ( 1. - smoothstep( .03, .06, s.x ) ) * smoothstep( -.05, -.03, s.x ) * town;
    c = mix( c, vec3( .78, .78, .75 ) * ( .9 + .1 * step( .5, fract( s.x * 160. ) ) ), wall );
    // the swash runs up every beach (more at the showcase beach)
    vec4 w = showSwash( p, -waterEdge( s.x, ap ), uShoreT ); c = mix( c, w.rgb, w.a * max( showAt( p ), .75 ) * ap * ( 1. - uShoreSnow * .3 ) * ( 1. - wall ) );
    diffuseColor.rgb = c; }`);
  };
  const group = new THREE.Group(); group.name = 'beaches';
  const page = renderer.backend?.isWebGPUBackend && beachPage(g, m, pieces);
  if (page) { group.add(page); scene.add(group); return pos.length / 3; }
  let at = 0; const box = new THREE.Box3(), v = new THREE.Vector3(), P3 = g.attributes.position;
  for (const list of pieces.values()) {
    const index = tri.slice(at, at + list.length); at += list.length;
    const pg = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(g.attributes)) pg.setAttribute(name, attribute); // shared, not copied
    pg.setIndex(index);
    box.makeEmpty(); for (const i of index) box.expandByPoint(v.fromBufferAttribute(P3, i));
    pg.boundingBox = box.clone(); pg.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); // its own piece, not the coast
    const mesh = new THREE.Mesh(pg, m); mesh.receiveShadow = true; mesh.name = 'beaches'; group.add(mesh);
  }
  scene.add(group);
  return pos.length / 3;
}
export function buildShore(built) {
  rnd = rngFor('shore-structures');
  planPaths(built); // first: the beach's dunes are levelled under them
  const apronVerts = buildApron();
  scene.children.forEach(o => { if (o.geometry?.type === 'ExtrudeGeometry' && o.geometry.parameters?.options?.bevelSize === FOOT) sinkUnderBeach(o.geometry); }); // the land's slabs
  MOUTHS_ALL().forEach(([lo, la, k], i) => {
    const at = toShore(...P(lo, la)), n = at && outward(...at); if (!n) return;
    MOUTH[i].set(at[0], at[1], n[0], n[1]); MOUTH_K[i] = k;
  });
  const pieces = []; // [x0, z0, x1, z1, width] breakwater strips
  const port = []; // what stands in each harbour (harbourDetails)
  swapPlainShore();
  HARBOURS.forEach(h => {
    let at = toShore(...P(...h.at)); if (!at) return;
    const n = outward(...at); if (!n) return; at = [at[0] + n[0] * FOOT, at[1] + n[1] * FOOT];
    const t = [-n[1], n[0]], L = .4 * h.size, A = .18 * h.size;
    // two arms out from the shore, the far one hooking round across the mouth, the near one shorter
    const p = (s, o) => [at[0] + t[0] * s + n[0] * o, at[1] + t[1] * s + n[1] * o];
    const a0 = p(-A, -.01), a1 = p(-A, L), a2 = p(A * .35, L * 1.15), b0 = p(A, -.01), b1 = p(A, L * .6);
    pieces.push([...a0, ...a1, .05], [...a1, ...a2, .05], [...b0, ...b1, .045]);
    // a quay inside, along the shore
    pieces.push([...p(-A * .8, .03), ...p(A * .8, .03), .06, true]); // (true: the quay keeps its width, the sheds and boats stand on it)
    port.push({ h, p, A, L, ang: Math.atan2(n[0], n[1]), ends: [a2, b1] });
  });
  // groins and offshore breakwaters along the sandy mainland beach (the Niigata coast has rows of them)
  // [west, east, south, north]: Niigata city's beach; Joetsu (Gochi to Ogata and Kakizaki) and Kashiwazaki (user 11-05)
  GROINS.length = 0; const planned = [];
  const GROIN_BEACHES = [[138.8, 139.3, 37.66, 38.05], [138.15, 138.45, 37.15, 37.3], [138.47, 138.66, 37.33, 37.46]], done = [];
  GROIN_BEACHES.forEach(([w, e, so, no]) => {
  const [gx0, gz0] = P(w, no), [gx1, gz1] = P(e, so);
  for (let z = gz0; z < gz1; z += .04) for (let x = gx0; x < gx1; x += .04) {
    const s = shoreAt(x, z); if (!s || Math.abs(s.d) > .02 || s.sand < .8) continue;
    if (done.some(q => Math.hypot(q[0] - x, q[1] - z) < .5) || HARBOURS.some(h => { const [hx, hz] = P(...h.at); return Math.hypot(hx - x, hz - z) < .7; })) continue;
    const at = toShore(x, z), n = at && outward(...at); if (!n) continue; done.push(at); planned.push([at, n]);
  }
  });
  swapPlainShore();
  const beaches = bathingPatches();
  planned.forEach(([at, n]) => {
    // out to the water's edge, where the beach as drawn meets the sea
    let o = FOOT + (shoreAt(...at)?.apron || 0); const o0 = o;
    // (only where a bathing beach moved that edge; every other groin stands where it always has)
    if (beaches.some(b => Math.hypot(at[0] - b.x, at[1] - b.z) < b.out)) {
      for (let i = 0; i < 8; i++) { const q = shoreAt(at[0] + n[0] * o, at[1] + n[1] * o); if (!q) break; o += (FOOT + q.apron - q.d) * .8; }
      if (Math.abs(o - o0) > .8) o = o0;
    }
    at = [at[0] + n[0] * o, at[1] + n[1] * o]; GROINS.push(at);
    const t = [-n[1], n[0]], p = (a, o) => [at[0] + t[0] * a + n[0] * o, at[1] + t[1] * a + n[1] * o];
    pieces.push([...p(0, -.01), ...p(0, .16), .035], [...p(-.08, .16), ...p(.08, .16), .035]); // a T-shaped groin
    pieces.push([...p(.16, .3), ...p(.36, .3), .04]);                                            // an offshore breakwater
  });
  if (pieces.length) {
    // (they were .035–.06 wide, .07 high and near white (0xdcdcd6): from the middle distances each bar was wider than a
    // house is drawn there (.07 at zoom level 14) and the brightest thing on the coast. BREAKWATER: drawn at 0.55 of the
    // planned width and half the height, in the grey of wet concrete blocks, so the row reads as a thin line off the
    // beach and the houses come first. The plan above (where they are, how long) is unchanged.)
    const geos = pieces.map(([ax, az, bx, bz, w0, quay]) => {
      const w = quay ? w0 : w0 * BREAKWATER.width, len = Math.hypot(bx - ax, bz - az), g = new THREE.BoxGeometry(len + w, BREAKWATER.height, w);
      g.rotateY(-Math.atan2(bz - az, bx - ax)); g.translate((ax + bx) / 2, .02, (az + bz) / 2); return g;
    });
    const m = new THREE.Mesh(mergeAll(geos), new THREE.MeshStandardMaterial({ color: BREAKWATER.colour, roughness: .9 }));
    m.castShadow = m.receiveShadow = true; m.name = 'breakwaters'; scene.add(m); freezeMapStaticMatrices(m);
  }
  // rocks along rocky shores and a few islets
  const rocks = [];
  eachInStrip(.06, 'shore-rocks', (tx, tz) => {
    const s = shoreAt(tx, tz); if (!s || s.sand > .45 || s.d < FOOT - .04 || s.d > FOOT + .5) return;
    const n = outward(tx, tz); if (!n || !prefXZ(tx - n[0] * (s.d + .1), tz - n[1] * (s.d + .1))) return; // off Niigata's own shore
    if (s.d < FOOT + .1 && rnd() < .35) rocks.push([tx, tz, .03 + rnd() * .06]);
    else if (s.d > FOOT + .12 && rnd() < .025) for (let i = 0; i < 2 + rnd() * 3; i++) rocks.push([tx + (rnd() - .5) * .12, tz + (rnd() - .5) * .12, .05 + rnd() * .08]);
  });
  // the well-known rocks off the coast, where they are; their shapes illustrative: tall stacks, a pine or two on the
  // bigger ones, as on the bird's-eye maps. [lon, lat, how big, how many, how far out]
  const STACKS = [
    [138.5, 38.33, 1.6, 2, .1, 'futatsugame'],      // Futatsugame (Sado): two humps off the sand spit
    [138.245, 38.07, 1, 7, .15, 'senkaku'],     // Senkaku Bay (Sado): its own stacks stand there (nature-sight-models.js)
    [138.33, 38.205, .9, 4, .12],    // Sotokaifu coast (Sado)
    [139.465, 38.3, 1, 8, .15, 'sasagawa'],      // Sasagawa Nagare (Megane-iwa and the islets)
    [139.48, 38.36, .9, 5, .12, 'sasagawa'],     //   its northern part
    [137.985, 37.1, 1.3, 1, .06, 'benten_iwa'],    // Bentenjima, Nou
    [137.69, 36.98, .8, 3, .08, 'oyashirazu'],     // under the Oyashirazu cliffs
    [138.487, 37.3505, .8, 3, .3],  // Kujiranami: the rocks at the beach's west end
    [138.801, 37.756, .8, 5, .05],   // off Kakuda cape
  ], stacks = [];
  STACKS.forEach(([lo, la, size, count, out, sight]) => {
    const at = toShore(...P(lo, la)), n = at && outward(...at); if (!n) return;
    const t = [-n[1], n[0]];
    for (let i = 0; i < count; i++) {
      const a = (i - (count - 1) / 2) * .09 + (rnd() - .5) * .04, o = FOOT + out + rnd() * .1, r = (.05 + rnd() * .04) * size;
      stacks.push({ replaced: sight && (hasFineSight(sight) || ART.model && sight === 'senkaku'), x: at[0] + t[0] * a + n[0] * o, z: at[1] + t[1] * a + n[1] * o, r, h: r * (1.6 + rnd() * 1.2), pine: r > .07 });
    }
  });
  if (stacks.length) {
    const im = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x8d8272, roughness: 1, flatShading: true }), stacks.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), Sc = new THREE.Vector3();
    // Consume the same random draws for the other coastlines, but submit no old rock under a rebuilt sight.
    im.count = 0;
    stacks.forEach(k => { M.compose(V.set(k.x, k.h * .45, k.z), Q.setFromEuler(E.set(0, rnd() * 6, 0)), Sc.set(k.r, k.h * .55, k.r * (.8 + rnd() * .3))); if (!k.replaced) im.setMatrixAt(im.count++, M); });
    im.castShadow = im.receiveShadow = true; im.name = 'sea stacks'; scene.add(im); freezeMapStaticMatrices(im);
    const tops = useGrove() ? [] : stacks.filter(k => k.pine && !k.replaced);
    // (the pine's shape lifted off its origin: it stands on a rock, not on the ground, which niigataMap.lint() then leaves be)
    const pineOnRock = TREE.pine.clone(); pineOnRock.translate(0, .02, 0);
    if (tops.length) instanceByTile(tops.map(k => ({ x: k.x, z: k.z, y: k.h - .02 * k.r * 3.2, s: k.r * 3.2, a: rnd() * 6 })), pineOnRock, pineMat,
      (t, m) => m.compose(V.set(t.x, t.y, t.z), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.a), Sc.set(t.s, t.s, t.s)), 'always', true, () => 0, false);
  }
  if (rocks.length) {
    const im = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x9a8e7a, roughness: 1, flatShading: true }), rocks.length);
    const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion();
    rocks.forEach(([x, z, s], i) => { M.compose(new THREE.Vector3(x, s * .35, z), Q.setFromEuler(E.set(rnd() * .6, rnd() * 6, rnd() * .6)), new THREE.Vector3(s, s * (.9 + rnd() * .8), s * (.8 + rnd() * .4))); im.setMatrixAt(i, M); });
    im.castShadow = im.receiveShadow = true; im.name = 'shore rocks'; scene.add(im); freezeMapStaticMatrices(im);
    shoreRocks = { im, rocks };
  }
  // the pine belt behind sandy shores: crowns touching, a little ragged along its edges
  const pines = [];
  // (user 11-04: it read as a dark wall) a narrower belt, the trees smaller and further apart, broken by clearings
  // where the sand and grass show through; from afar only some of them stand, like the woods ('woods' tier, details.js)
  eachInStrip(.06, 'shore-pines', (tx, tz) => {
    const s = shoreAt(tx, tz); if (!s || s.sand < .7 || !(s.pine > .02) || s.d > -.03 || s.d < -(s.pine + .1)) return;
    const inner = -(s.pine + .04) + .05 * Math.sin(tx * 9 + tz * 7), gaps = Math.sin(tx * 6.1 + tz * 2.3) + Math.sin(tz * 7.7 - tx * 3.1);
    if (s.d < inner || rnd() < .25 || gaps < -1.1 || !prefXZ(tx, tz) || nearRiver(tx, tz, .05)) return;
    pines.push({ x: tx, y: heightAtXZ(tx, tz) - .01, z: tz, a: rnd() * 6.28, s: .34 + rnd() * .18, h: .9 + rnd() * .3 });
  });
  buildPaths(pines);
  pendingPines = pines.filter(t => pathAt(t.x, t.z) < .05); // planted once the place models and landmarks stand (plantShorePines), so they can keep off them
  WALLS.length = 0; WALLS.push(...pieces);
  buildBathingBeaches(); harbourDetails(port); showcase();
  console.info('paths:', PATHS.length);
  console.info('shore:', apronVerts, 'beach vertices,', pines.length, 'pines,', W + '×' + H, 'field,', pieces.length, 'breakwater pieces,', rocks.length, 'rocks');
}
// ---------- the showcase beach: its circle ----------
function showcase() {
  const at = toShore(...P(...SHOWCASE.at)); if (at) SHOW.set(at[0], at[1], SHOWCASE.r);
  // (Kakuda cape's lighthouse is traffic.js's, with the other capes')
}

// ---------- what stands in the harbours (user 11-05) ----------
// Lighthouses on the breakwater heads (red on one, white on the other, as in Japanese ports), seen from afar; up close
// ('beach' tier) the big ports get gantry cranes, warehouses and moored ships, the fishing ports rows of small boats.
const BIG_PORTS = new Set(['Niigata West Port', 'Niigata East Port', 'Naoetsu', 'Ryotsu']);
const CRANES_ELSEWHERE = new Set(['Niigata East Port', 'Naoetsu']); // traffic.js stands its container cranes there
// where a harbour's lamps stand at night (place-lights.js): [x, y, z, kind] — a crane's top, a lighthouse's lamp room
export const HARBOUR_LAMPS = [];
function harbourDetails(port) {
  const lights = [], cranes = [], sheds = [], ships = [], boats = [];
  port.forEach(({ h, p, A, L, ang, ends }) => {
    ends.forEach((e, i) => lights.push({ x: e[0], z: e[1], c: i }));
    if (BIG_PORTS.has(h.name)) {
      for (let s = -A * .75; s <= A * .75; s += .045 * h.size) {
        const [x, z] = p(s, .03); if (!CRANES_ELSEWHERE.has(h.name) && rnd() < .55) cranes.push({ x, z, a: ang, c: Math.floor(rnd() * 2) });
        const [wx, wz] = p(s + (rnd() - .5) * .04, -FOOT - .07 - rnd() * .08); // on the land, behind its edge sheds.push({ x: wx, z: wz, a: ang, c: Math.floor(rnd() * 3), s: .8 + rnd() * .5 });
        if (rnd() < .4) { const [sx, sz] = p(s, .075); ships.push({ x: sx, z: sz, a: ang + Math.PI / 2, c: Math.floor(rnd() * 3), s: .8 + rnd() * .4 }); }
      }
    } else {
      for (let s = -A * .7; s <= A * .7; s += .028) if (rnd() < .75) { const [x, z] = p(s, .06 + rnd() * .02); boats.push({ x, z, a: ang + (rnd() - .5) * .3, c: Math.floor(rnd() * 3) }); }
      const [wx, wz] = p(0, -FOOT - .08); sheds.push({ x: wx, z: wz, a: ang, c: 2, s: .7 });
    }
  });
  for (const c of cranes) HARBOUR_LAMPS.push([c.x, .175, c.z, 'crane']);
  for (const l of lights) HARBOUR_LAMPS.push([l.x, .15, l.z, 'beacon']);
  const Q = new THREE.Quaternion(), V = new THREE.Vector3(), S1 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const col = a => a.map(c => new THREE.Color(c)), mat = hex => new THREE.MeshStandardMaterial({ color: hex, roughness: .75 });
  const put = (list, geo, m, tier, colour, y = 0, shadows = true) => instanceByTile(list, geo, m, (it, M, i, im) => {
    M.compose(V.set(it.x, y, it.z), Q.setFromAxisAngle(up, it.a || 0), S1.setScalar(it.s || 1)); if (colour) im.setColorAt(i, colour(it));
  }, tier, shadows, () => rnd() * .6, false);
  const box = (w, h, d, y = h / 2) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, y, 0); return g; };
  // a lighthouse: a slim tower with a lamp room
  const tower = new THREE.CylinderGeometry(.01, .014, .085, 8); tower.translate(0, .09, 0);
  put(lights, tower, mat(0xffffff), 'always', it => col([0xd8392f, 0xf6f6f2])[it.c]);
  const lamp = new THREE.CylinderGeometry(.013, .013, .012, 8); lamp.translate(0, .138, 0);
  put(lights, lamp, mat(0x3a3f45), 'always');
  // gantry cranes: two legs and a long boom out over the water (x across the quay)
  const crane = mergeAll([box(.012, .1, .012).translate(-.025, 0, -.02), box(.012, .1, .012).translate(-.025, 0, .02), box(.012, .1, .012).translate(.025, 0, -.02), box(.012, .1, .012).translate(.025, 0, .02), box(.012, .014, .16, .1).translate(0, 0, .02)]);
  put(cranes, crane, mat(0xffffff), 'beach', it => col([0x2f72c4, 0xe07a2e])[it.c], .055); // on the quay
  put(sheds, box(.13, .05, .07), mat(0xffffff), 'beach', it => col([0xcfd4d8, 0x8fa3b5, 0xd9cdb7])[it.c], SURF);
  put(sheds, box(.14, .012, .08, .056), mat(0xffffff), 'beach', it => col([0x4f6f8f, 0x9a4b3c, 0x5d7a5a])[it.c], SURF);
  // moored ships: a long hull with a white superstructure at the stern
  const hull = box(.06, .03, .26, .01), deck = box(.045, .035, .05, .04).translate(0, 0, -.09);
  put(ships, hull, mat(0xffffff), 'beach', it => col([0x2d3e55, 0xb8352d, 0x2f6a4f])[it.c], 0);
  put(ships, deck, mat(0xf4f4f0), 'beach', null, 0);
  // fishing boats: small white hulls with a coloured cabin
  put(boats, box(.022, .012, .06, .004), mat(0xf6f6f2), 'beach', null, 0, false);
  put(boats, box(.016, .014, .018, .016).translate(0, 0, -.01), mat(0xffffff), 'beach', it => col([0x2f72c4, 0xd8392f, 0x3a9a6a])[it.c], 0, false);
  console.info('harbours:', lights.length, 'lighthouses,', cranes.length, 'cranes,', ships.length, 'ships,', boats.length, 'boats');
}

// ---------- bathing beaches (海水浴場, user 11-05): parasols, beach huts (海の家), a lifeguard tower, a buoy line ----------
// Real beaches, the gear illustrative. Seen only fairly close (details.js 'beach' tier), fading in like the houses.
// Parasols and buoys are out in summer only; the huts and the tower stand from spring to autumn, not in the snow.
const BATHING = () => D.beaches || [];
// the bathing beaches' names, on the beach (labels.js shows them as close as the parasols: BEACH_DIST)
export const BEACH_LABELS = [], BEACH_DIST = WITHIN.beach;
const WALLS = []; // the breakwaters' and quays' centre lines, for the beach's things to keep off
const segmentGap = (x, z, [ax, az, bx, bz]) => { const dx = bx - ax, dz = bz - az, t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
const GROINS = []; // where the groins stand at the water's edge: the swimming water is roped off between two of them
function buildBathingBeaches() {
  // each beach has its own huts, tower, showers and colours (bathing-beaches.js); here they are stood on its sand
  const canopies = [], striped = [], poles = [], towels = [], buoys = [], ropes = [], people = [], swimmers = [], rings = [], planks = [], towers = [], built = [];
  const gy = (x, z, dd, w) => shoreGroundAt(x, z) ?? beachY(dd, w); // the beach's height there, its dune mounds included
  const rope = (a, b, y) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]); ropes.push({ x: (a[0] + b[0]) / 2, y, z: (a[1] + b[1]) / 2, a: Math.atan2(-(b[1] - a[1]), b[0] - a[0]), sx: len }); };
  BATHING().forEach(b => {
    rnd = rngFor('bathing-beach', b.id);
    const spec = BATHING_KIT[b.id] || BATHING_PLAIN, at = toShore(...P(...b.at)), n1 = at && outward(...at); if (!n1) return;
    // which way the sea is: measured out on the sand, where the outline's small corners no longer turn it
    const n0 = outward(at[0] + n1[0] * .35, at[1] + n1[1] * .35) || n1;
    // the beach's own line: walked in steps of .02 along the sand .2 up from the water's edge, both ways from the middle, so
    // that round a point or a bay a length along the beach is that length (a straight ruler skipped from one side of
    // Kujiranami's point to the other)
    const UP = .2, STEP = .02, REACH = Math.ceil((b.len / 2 + .45) / STEP), walk = [];
    const settleOn = (x, z, n, e, turns = 6) => { let s; for (let i = 0; i < turns; i++) { s = shoreAt(x, z); if (!s) return null; const m = FOOT + s.apron - e - s.d; x += n[0] * m * .85; z += n[1] * m * .85; if (Math.abs(m) < .001) break; } return { x, z, s: shoreAt(x, z) }; };
    const first = settleOn(at[0] + n0[0] * (FOOT + spec.sand - UP), at[1] + n0[1] * (FOOT + spec.sand - UP), n0, UP); if (!first) return;
    walk[REACH] = { x: first.x, z: first.z, n: n0 };
    for (const dir of [1, -1]) for (let i = 1, q = walk[REACH]; i <= REACH; i++) {
      const x = q.x - q.n[1] * STEP * dir, z = q.z + q.n[0] * STEP * dir, n = outward(x, z), r = n && settleOn(x, z, n, UP, 3); if (!r) break;
      q = walk[REACH + i * dir] = { x: r.x, z: r.z, n: outward(r.x, r.z) || n };
    }
    // which way the sea is there, over .2 of the beach
    const facing = i => { let nx = 0, nz = 0; for (let k = -5; k <= 5; k++) { const q = walk[i + k]; if (q) { nx += q.n[0]; nz += q.n[1]; } } const l = Math.hypot(nx, nz) || 1; return [nx / l, nz / l]; };
    // the point `a` along the beach and `e` up the sand from the water's edge there (e < 0: in the water)
    const on = (a, e) => {
      const u = a / STEP + REACH, i = Math.floor(u), f = u - i, p = walk[i], q = walk[i + 1]; if (!p || !q) return null;
      const n = facing(f < .5 ? i : i + 1), g = settleOn(p.x + (q.x - p.x) * f + n[0] * (UP - e), p.z + (q.z - p.z) * f + n[1] * (UP - e), n, e), s = g?.s;
      if (!s || s.sand < .6 || s.apron < .1 || nearRiver(g.x, g.z, .08) || waterNear(g.x, g.z, .07)) return null;
      return { x: g.x, z: g.z, y: gy(g.x, g.z, s.d, s.apron), n, a: Math.atan2(n[0], n[1]) };
    };
    const mid0 = spec.middle || 0; // (where a landmark takes one end of the beach, its bathers keep to the other)
    const taken = [], free = (x, z, r) => taken.every(q => Math.hypot(q[0] - x, q[1] - z) > q[2] + r) && WALLS.every(w => segmentGap(x, z, w) > r + .02);
    const stand = (it, geo, r) => { let p = null; // (on a curved shore two things planned side by side can meet: the second moves along)
      for (const da of [0, .04, -.04, .08, -.08, .13, -.13]) { const q = on(it.a + da, it.e); if (q && free(q.x, q.z, r)) { p = q; break; } }
      if (!p) { console.warn('bathing beach: no room', b.id); return; } taken.push([p.x, p.z, r]); built.push({ geo, x: p.x, y: p.y, z: p.z, a: p.a + (it.turn || 0) }); };
    spec.huts.forEach(h => stand(h, hutGeometry(h), h.w / 2 + .012));
    if (spec.lockers) stand(spec.lockers, lockersGeometry(spec.lockers), .065);
    if (spec.shower) stand(spec.shower, showerGeometry(), .045);
    { const p = spec.tower && on(spec.tower.a, spec.tower.e); if (p) { taken.push([p.x, p.z, .03]); towers.push(p); } }
    // the boardwalk, plank by plank from the dunes to where the sand is wet
    if (spec.walk) {
      const row = []; let last = null;
      for (let e = spec.sand + .1; e > .13; e -= .0125) { const p = on(spec.walk.a + .012 * Math.sin(e * 16), e); if (p) row.push({ x: p.x, y: p.y + .002, z: p.z, a: p.a + (rnd() - .5) * .07, c: rnd() }); }
      if (row.length > 14) for (const p of row) { planks.push(p); if (!last || Math.hypot(p.x - last.x, p.z - last.z) > .04) { taken.push([p.x, p.z, .022]); last = p; } } // (never a stray plank or two)
    }
    // parasols: two loose lines that follow the water's edge, the front one fuller, with gaps between families
    [[.125, 1, .82], [.215, 1.55, .6]].forEach(([e0, wide, share], row) => {
      for (let a = mid0 - b.len / 2 + rnd() * spec.gap; a < mid0 + b.len / 2; a += spec.gap * wide * (.75 + rnd() * .6)) {
        if (rnd() > share) continue;
        const p = on(a, e0 + (rnd() - .5) * .045); if (!p || !free(p.x, p.z, .038)) continue; taken.push([p.x, p.z, .034]);
        const c = Math.floor(rnd() * spec.parasols.length), it = { x: p.x, y: p.y - .003, z: p.z, hex: spec.parasols[c], tilt: (rnd() - .5) * .3, a: rnd() * 6.28 };
        (rnd() < .45 && it.hex !== 0xe8dcc0 ? striped : canopies).push(it); poles.push(it);
        const mats = 1 + Math.floor(rnd() * 2); for (let k = 0; k < mats; k++) { const q = on(a + (k ? -.022 : .02), e0 - .012 + rnd() * .02); if (q) towels.push({ x: q.x, y: q.y + .001, z: q.z, a: p.a + (rnd() - .5) * .5, c: Math.floor(rnd() * 5) }); }
        if (rnd() < .6) { const q = on(a + (rnd() - .5) * .07, e0 - .035 - rnd() * .02); if (q) people.push({ x: q.x, y: q.y, z: q.z, a: rnd() * 6, c: Math.floor(rnd() * 7) }); }
      }
    });
    for (let i = 0; i < b.len * 14; i++) { // walking on the wet sand and paddling
      const q = on(mid0 + (rnd() - .5) * b.len, .05 - rnd() * .075); if (q) people.push({ x: q.x, y: Math.max(q.y, -.012), z: q.z, a: rnd() * 6, c: Math.floor(rnd() * 7) }); }
    // the swimming water: roped off with buoys between the groins, in the widest stretch near the beach's middle
    const stems = GROINS.flatMap(q => { let best = .4, a = null; walk.forEach((w, i) => { const far = Math.hypot(w.x - q[0], w.z - q[1]); if (far < best) { best = far; a = (i - REACH) * STEP; } }); return a !== null && Math.abs(a - mid0) < b.len / 2 ? [a] : []; });
    for (let a = mid0 - b.len / 2; a <= mid0 + b.len / 2; a += .03) if (!on(a, -.12)) stems.push(a); // a river's mouth, or a landmark's rock
    const ends = [mid0 - b.len / 2, ...stems.sort((p, q) => p - q), mid0 + b.len / 2]; let zone = null;
    for (let i = 1; i < ends.length; i++) { const l = ends[i - 1] + (i > 1 ? .11 : 0), r = ends[i] - (i < ends.length - 1 ? .11 : 0), mid = (l + r) / 2, w = Math.min(.46, r - l), score = w - Math.abs(mid - mid0) * .3; if (w > .12 && (!zone || score > zone.score)) zone = { l: mid - w / 2, r: mid + w / 2, score }; }
    if (zone) {
      const path = [], OUT = -.12, line = (a, e) => { const p = on(a, e); if (p) path.push([p.x, p.z]); };
      for (let e = .01; e > OUT; e -= .032) line(zone.l, e);
      for (let a = zone.l; a <= zone.r + .001; a += .035) line(a, OUT);
      for (let e = OUT + .032; e < .01; e += .032) line(zone.r, e);
      path.forEach((p, i) => { buoys.push({ x: p[0], z: p[1] }); if (i) rope(path[i - 1], p, .002); });
      for (let i = 0; i < (zone.r - zone.l) * 22; i++) { const p = on(zone.l + rnd() * (zone.r - zone.l), -.025 - rnd() * .075); if (!p) continue; swimmers.push({ x: p.x, y: .002, z: p.z }); if (rnd() < .35) rings.push({ x: p.x, y: .001, z: p.z, c: Math.floor(rnd() * 2) }); }
    }
    const [lx, lz] = [at[0] + n0[0] * (FOOT + .15), at[1] + n0[1] * (FOOT + .15)]; BEACH_LABELS.push({ name: b.name, info: b.info, source: b.source, id: b.id, at: b.at, x: lx, z: lz, y: beachY(FOOT + .15, spec.sand) + .2 });
  });
  const col = a => a.map(c => new THREE.Color(c)), ink = new THREE.Color();
  const TOWEL = col([0x5c94a4, 0xc8583f, 0xe0b85a, 0x6a9a7c, 0xe8dcc0]), SUIT = col([0x2f6fd6, 0xe8463c, 0x2fa36b, 0xf2c53d, 0xef8fb0, 0x1f2f4a, 0xffffff]);
  // drawn bigger than true like the houses, so a beach in summer reads as one from the town view
  const g = (geo, x, y, z) => { geo.translate(x, y, z); return geo; };
  const pole = g(new THREE.CylinderGeometry(.0018, .0018, .085, 5), 0, .031, 0), towel = g(new THREE.BoxGeometry(.034, .0018, .018), 0, .0009, 0);
  towel.rotateY(Math.PI / 2); // (its length toward the sea)
  const plank = new THREE.BoxGeometry(.04, .004, .0105);
  const buoy = new THREE.SphereGeometry(.006, 6, 4), line = new THREE.BoxGeometry(1, .0016, .0016);
  const body = g(new THREE.CylinderGeometry(.0045, .0055, .022, 6), 0, .011, 0), head = g(new THREE.SphereGeometry(.0055, 6, 4), 0, .0275, 0);
  const swimHead = new THREE.SphereGeometry(.0055, 6, 4), ring = new THREE.TorusGeometry(.01, .0036, 5, 10); ring.rotateX(Math.PI / 2);
  const mat = (hex, more) => new THREE.MeshStandardMaterial({ color: hex, roughness: .85, ...more });
  const summer = SUMMER_OBJECTS, open = OPEN_OBJECTS, Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), Sc = new THREE.Vector3();
  const put = (list, geo, m, keep, colour, shadows = true) => list.length && instanceByTile(list, geo, m, (it, M, i, im) => {
    M.compose(V.set(it.x, it.y ?? .005, it.z), Q.setFromEuler(E.set(it.tilt || 0, it.a || 0, 0)), Sc.set(it.sx || 1, 1, 1));
    if (colour) im.setColorAt(i, colour(it)); keep.add(im);
  }, 'beach', shadows, () => rnd() * .6, false);
  for (const it of poles) BEACH_PARASOLS.push({ x: it.x, y: it.y, z: it.z, colour: new THREE.Color(it.hex) });
  const cloth = mat(0xffffff, { side: THREE.DoubleSide }), cream = mat(0xe8dcc0, { side: THREE.DoubleSide }), own = it => ink.setHex(it.hex);
  put(canopies, canopyGeometry(), cloth, summer, own); put(striped, canopyGeometry(0), cloth, summer, own); put(striped, canopyGeometry(1), cream, summer);
  put(poles, pole, mat(0xd8c8a8), summer, null, false);
  put(towels, towel, mat(0xffffff), summer, it => TOWEL[it.c], false);
  put(buoys, buoy, mat(0xe0662e), summer, null, false); put(ropes, line, mat(0xe4dcc8), summer, null, false);
  put(people, body, mat(0xffffff), summer, it => SUIT[it.c], false); put(people, head, mat(0xf0c39c), summer, null, false);
  put(swimmers, swimHead, mat(0xf0c39c), summer, null, false); put(rings, ring, mat(0xffffff), summer, it => col([0xef8fb0, 0xf4c542])[it.c], false);
  const timber = mat(0xffffff, { vertexColors: true });
  for (const it of built) put([it], it.geo, timber, open);
  put(towers, towerGeometry(), timber, open);
  put(planks, plank, mat(0xffffff), open, it => ink.setHex(0xb4966a).multiplyScalar(.82 + it.c * .34));
  shoreSeason(); // shared transition, multiplied by the distance fade
  console.info('bathing beaches:', poles.length, 'parasols,', built.length, 'huts and sheds,', people.length + swimmers.length, 'people,', buoys.length, 'buoys');
}
function mergeAll(geos) {
  const pos = [], nor = [], idx = []; let base = 0;
  geos.forEach(g => { const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); } g.index.array.forEach(i => idx.push(i + base)); base += p.count; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
