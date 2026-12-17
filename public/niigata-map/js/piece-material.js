// Piece-built houses, part 4: one material per kind of piece (piece-kit.js PIECE_KINDS), all drawn from the same
// per-instance numbers, so a board, a post and a plaster panel are one draw:
//   instanceColor   the piece's own tone (each house's wall, boards and roof colour already multiplied in)
//   aPw  (vec4)     bevel (world units), wood grain, mottling, the mottling's scale (per metre of the house)
//   aPm  (vec4)     roughness, night glow (1 paper, 2 glass), snow (1: grows with the winter), tier (0 both, 1 near, 2 middle)
//   aHouse (vec4)   the house's foot (world x, y, z) and its size (world units per metre)
//   aShow           when the house last joined (> 0) or left (< 0) the near tier, seconds: it changes over uPieceFade
// Which pixels a piece fills: a house shows its pieces or its plain form (house-models.js) pixel by pixel, by its
// own distance from the camera (fade.js NEAR_SWAP: the same rule and the same pattern, so the two never overlap and
// never leave a hole), and among its pieces the near tier or the middle one, the same way, over a moment (aShow). Everything is
// measured at the house's foot, not the piece's, so a house changes as one.
// The rest: the study's metre-true bevel and grain (app/pilots/piecewise/pieces.js), snow that lies in winter (the
// map's ROOF_SNOW and SNOW_LIES), paper and glass that light up at night (uLights), the close view's darker foot of
// a wall (near-light.js, measured from the house's foot), and a hole under a place's model (show-law.js PLACE_HOLES).
import { pieceNodes } from './piece-nodes.js';
import * as THREE from 'three';
import { PIECE_KINDS, roofTileNormalSamples, tileProfile, TILE } from './piece-kit.js';
import { NEAR_SCENE_GLSL } from './near-scenes.js';

export const PIECE_NOISE_GLSL = /* glsl */`
float pwHash(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float pwNoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(pwHash(i), pwHash(i+vec3(1,0,0)), f.x), mix(pwHash(i+vec3(0,1,0)), pwHash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(pwHash(i+vec3(0,0,1)), pwHash(i+vec3(1,0,1)), f.x), mix(pwHash(i+vec3(0,1,1)), pwHash(i+vec3(1,1,1)), f.x), f.y), f.z); }`;
// the tile's profile and its slope across, for the middle distance's flat tile (GLSL twin of piece-kit.js tileProfile)
const PROFILE = /* glsl */`
float pwProfile(float u){ float t = clamp((u - .78) / .22, 0., 1.); return .024 * cos(6.2831853 * pow(max(u, 1e-3), .8)) + .010 * (1. - u) - .012 * t * t * (3. - 2. * t); }`;

// Samples of the detailed tile's smooth top normals, not an independently chosen bump shape.
const ROOF_FACE = /* glsl */`
vec2 roofFaceNormal(float u) {
  vec2 n[6] = vec2[6](${roofTileNormalSamples().map(([x,y]) => `vec2(${x.toFixed(7)},${y.toFixed(7)})`).join(',')});
  float k = clamp(u,0.,1.)*5.; int i = min(4,int(k));
  return mix(n[i],n[i+1],k-float(i));
}`;

// The vertex part both the drawing and the shadow use: bevel, snow, and the window of the dither pattern
// (vPwWin: the piece fills the pixels whose pattern value lies in [x, y)).
function vertexHead(holes) {
  return `
attribute vec3 bev; attribute vec4 aPw; attribute vec4 aPm; attribute vec4 aHouse; attribute float aShow;
uniform vec3 uNearEye; uniform vec2 uNearRange; uniform float uPieceTime, uPieceFade; uniform float uRoofSnow, uSnowLies, uPieceOn;
${holes ? `uniform vec3 uPlaceHoles[ ${holes} ]; uniform vec4 uSceneClear; uniform vec3 uSceneEdge;` : ''}
varying vec2 vPwWin;
float pwSwap(float d, vec2 range) { return smoothstep(.3, .7, 1. - smoothstep(range.x, range.y, d)); }
${NEAR_SCENE_GLSL}`;
}
function vertexBody(holes, snowFull, cpuSelected = false) {
  if (cpuSelected) return `
  if (aPm.z > .5) {
    float pwSnow = smoothstep(.02, ${snowFull.toFixed(3)}, uRoofSnow) * uSnowLies;
    // Degenerate primitive when there is no snow; no fragment discard.
    transformed = pwSnow <= 0. ? vec3(0.) : vec3(transformed.x, (transformed.y + .5) * pwSnow - .5, transformed.z);
  }`;
  return `
  float pwD = distance(aHouse.xyz, uNearEye);
  float pwFine = smoothstep(.3, .7, nearStep(1. - smoothstep(uNearRange.x, uNearRange.y, pwD), aHouse.xz) * nearSceneKeep(aHouse.xz)) * uPieceOn, pwNear = clamp((uPieceTime - abs(aShow)) / uPieceFade, 0., 1.);
  pwNear = aShow > 0. ? pwNear : 1. - pwNear; // (joining the near tier, or leaving it)
  ${holes ? `for (int i = 0; i < ${holes}; i++) { vec3 hole = uPlaceHoles[i]; if (hole.z > 0.) pwFine *= step(.03, length(aHouse.xz - hole.xy) - hole.z); }
  if (uSceneClear.z > 0. && length(aHouse.xz - uSceneClear.xy) < uSceneClear.z && dot(aHouse.xz, uSceneEdge.xy) <= uSceneEdge.z) pwFine = 0.; // (city-view.js uSceneClear)` : ''}
  vPwWin = aPm.w < .5 ? vec2(0., pwFine) : aPm.w < 1.5 ? vec2(0., pwFine * pwNear) : vec2(pwFine * pwNear, pwFine);
  float pwSnow = 1.;
  if (aPm.z > .5) { pwSnow = smoothstep(.02, ${snowFull.toFixed(3)}, uRoofSnow) * uSnowLies; transformed.y = (transformed.y + .5) * pwSnow - .5; }
  if (vPwWin.y - vPwWin.x < .002 || pwSnow <= 0.) transformed = vec3(0.);`;
}
const DITHER = `
  float pwCov = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  if (pwCov < vPwWin.x || pwCov >= vPwWin.y) discard;`;

// Age, by where a fragment is (the study's weathering, app/pilots/piecewise/pieces.js, made subtle for the map): which
// way it faces, how high it is above the house's foot (the plot's top lies at G, piece-build.js), and what it is made
// of, told by its numbers (piece-kit.js STUFF: tile .6-.67 rough, painted steel .5, wood has grain, plaster .95):
//   tile     moss and lichen on the north slopes (the map's north is -z), patchy
//   steel    chalky and paler on the sunny south slopes
//   boards   the grey splash-back zone at the foot; silvered, sun-bleached south faces higher up
//   plaster  earth splashed up at the foot, faint grey rain streaks down from the eaves
export const PIECE_WEATHER_GLSL = /* glsl */`
{ vec3 wN = inverseTransformDirection(normal, viewMatrix);
  float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11)), vert = 1. - abs(wN.y), h = vPwWo.y - .9, rough = vPwM.x;
  if (rough > .6 && rough < .67) {
    float north = smoothstep(-.05, -.4, wN.z), up = smoothstep(.1, .6, wN.y);
    float patchy = smoothstep(.45, .8, pwNoise(vPwWo * 1.3) * .6 + pwNoise(vPwWo * 5.) * .4);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.27, .3, .17), patchy * (north * .75 + .15) * up * .5);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.6, .58, .46), smoothstep(.88, .92, pwNoise(vPwWo * 19.)) * .07 * up);
  } else if (rough > .48 && rough < .52) {
    float south = smoothstep(.1, .6, wN.z) * smoothstep(.2, .7, wN.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * 1.25 + .03, south * (.16 + .1 * pwNoise(vPwWo * 2.)));
  } else if (vPwP.y > .05) {
    float splash = (1. - smoothstep(.25, 1.1, h + (pwNoise(vPwWo * vec3(9., 1.4, 9.)) - .5) * .3)) * vert;
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(lum), .5) * .72, splash * .5);
    float south = smoothstep(.35, .9, wN.z) * smoothstep(.6, 1.4, h) * (.75 + .5 * pwNoise(vPwWo * vec3(3., 9., 3.)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * vec3(1.16, 1.13, 1.08) + .025, south * .22);
  } else if (rough > .94 && vPwP.z > .06 && vPwP.z < .08) {
    float base = (1. - smoothstep(.3, 1.1, h + (pwNoise(vPwWo * 3.) - .5) * .4)) * vert;
    diffuseColor.rgb *= mix(vec3(1.), vec3(.84, .79, .69), base * .55);
    float streak = smoothstep(.58, .8, pwNoise(vec3((vPwWo.x + vPwWo.z) * 7., vPwWo.y * .6, 3.))) * vert * smoothstep(1.2, 3., h);
    diffuseColor.rgb *= 1. - streak * .1;
  }
}`;
const cache = new Map();
// U: the shared uniforms { uNearEye, uNearRange, uPieceTime, uPieceFade, uPieceOn, uRoofSnow, uSnowLies, uLights, uNearLight,
// uPlaceHoles? }, snowFull: ROOF_SNOW's midwinter value, foot: { reach, dark } (near-light.js KIND_LIGHT.house)
// key: a set of pieces with uniforms of its own (a place's close-up scene, saito-villa.js) gets its own materials
export function pieceMaterial(kind, U, { snowFull = .7, foot = { reach: .016, dark: .34 }, cpuSelected = false, noGrain = false } = {}, key = '') {
  const id = (key ? kind + ':' + key : kind) + (cpuSelected ? ':cpu-selected' : '') + (noGrain ? ':no-grain' : '');
  if (cache.has(id)) return cache.get(id);
  const spec = PIECE_KINDS[kind], holes = U.uPlaceHoles ? U.uPlaceHoles.value.length / 3 : 0;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85, metalness: 0, side: spec.midTile ? THREE.DoubleSide : THREE.FrontSide });
  if (spec.proxy) { m.colorWrite = false; m.depthWrite = false; }
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    pieceNodes(sh,{snowFull,cpuSelected,foot,noGrain,spec,holes});
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${vertexHead(holes)}
varying vec3 vPw; varying vec3 vPwG; varying vec4 vPwP; varying vec3 vPwM; varying float vNearUp; varying vec2 vPwUv; varying vec3 vPwT; varying vec3 vPwL; varying vec3 vPwWo;`)
      .replace('#include <beginnormal_vertex>', `vec3 pwS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vec3 pwO = instanceMatrix[3].xyz;
vec3 objectNormal = normal${spec.bevel ? ' * pwS' : ''};
#ifdef USE_TANGENT
vec3 objectTangent = vec3( tangent.xyz );
#endif`)
      .replace('#include <begin_vertex>', `vec3 transformed = position${spec.bevel ? ' - sign(position) * bev * min(vec3(aPw.x) / pwS, vec3(0.28))' : ''};
${vertexBody(holes, snowFull, cpuSelected)}
vPw = transformed * pwS / aHouse.w + fract(pwO * 7.13) * 40.;
float pwM = max(pwS.x, max(pwS.y, pwS.z));
${noGrain ? '' : 'vPwG = vPw * mix(vec3(34.0), vec3(1.4), step(pwM - 1e-4, pwS));'}
vPwP = aPw; vPwUv = uv;
// night: about two panes in three are lit, each its own
vPwM = vec3(aPm.x, aPm.y, step(.34, fract(sin(dot(floor((modelMatrix * vec4(pwO, 1.)).xyz * 4000.), vec3(12.9898, 78.233, 37.719))) * 43758.5453)));
vPwT = normalize((modelViewMatrix * vec4(instanceMatrix[0].xyz, 0.)).xyz);
// a strip's tiles (count, metres each) or a panel's clapboards (height in metres, the panel's own number)
vPwL = vec3((position.y + .5) * pwS.y / aHouse.w, pwS.x * ${TILE.w.toFixed(3)} / aHouse.w / max(1., aPw.x), ${spec.roofFace ? 'pwS.y / pwS.x' : 'fract(dot(pwO, vec3(71.3, 13.7, 37.1)))'});`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vec3 pwWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
vNearUp = pwWorld.y - aHouse.y;
vPwWo = (pwWorld - aHouse.xyz) / aHouse.w + vec3(fract(aHouse.x * 37.1) * 60., 0., fract(aHouse.z * 41.3) * 60.); // (metres from the house's foot, each house its own pattern)`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uRoofSnow, uLights, uNearLight; varying vec2 vPwWin;
varying vec3 vPw; varying vec3 vPwG; varying vec4 vPwP; varying vec3 vPwM; varying float vNearUp; varying vec2 vPwUv; varying vec3 vPwT; varying vec3 vPwL; varying vec3 vPwWo;
float pwH1(float x) { return fract(sin(x * 91.17 + 7.31) * 43758.5453); }
${PIECE_NOISE_GLSL}${PROFILE}${spec.roofFace ? ROOF_FACE : ''}`)
      .replace('void main() {', `void main() {${cpuSelected ? '' : DITHER}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float pwV = (pwNoise(vPw * vPwP.w) - .5) * vPwP.z + (pwNoise(vPw * vPwP.w * 4.3) - .5) * vPwP.z * .5;
${noGrain ? '' : 'pwV += (pwNoise(vPwG) - .5) * vPwP.y + (pwNoise(vPwG * 2.7) - .5) * vPwP.y * .6;'}
diffuseColor.rgb *= 1.0 + pwV;
${spec.midTile ? `// (the rolls fade out where they would be finer than a pixel or two: no shimmer from afar)
float pwN = max(1., vPwP.x), pwU = fract(vPwUv.x * pwN), pwH = pwProfile(pwU), pwAA = 1. - smoothstep(.25, .7, fwidth(vPwUv.x * pwN));
diffuseColor.rgb *= mix(.95, .82 + 6. * (pwH + .02), pwAA) * (1. + (pwH1(floor(vPwUv.x * pwN) + vPwL.z * 31.) - .5) * .16 * pwAA);
diffuseColor.rgb *= mix(vec3(1.), vec3(1.1, .98, .9), step(.95, pwH1(floor(vPwUv.x * pwN) * 1.7 + vPwL.z * 53.)) * pwAA); // (a replaced tile now and then, a browner batch)` : ''}
${spec.stripes ? `if (vPwP.x > 0.) { float row = vPwP.x, s = fract(vPwL.x / row), aa = 1. - smoothstep(.25, .7, fwidth(vPwL.x / row));
  diffuseColor.rgb *= mix(.93, 1. - .26 * smoothstep(.62, 1., s) + .07 * (1. - smoothstep(0., .14, s)), aa) * (1. + (pwH1(floor(vPwL.x / row) + vPwL.z * 17.) - .5) * .14 * aa); }` : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPwM.x;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${spec.midTile ? `{ float pwN = max(1., vPwP.x), u = fract(vPwUv.x * pwN), e = .04, dy = (pwProfile(u + e) - pwProfile(u - e)) / (2. * e * vPwL.y), aa = 1. - smoothstep(.25, .7, fwidth(vPwUv.x * pwN));
  normal = normalize(normal - vPwT * clamp(dy, -1.5, 1.5) * aa * (gl_FrontFacing ? 1. : -1.)); }` : ''}
${spec.roofFace ? `if (vPwUv.y < .5) { vec2 n = roofFaceNormal(vPwUv.x); normal = normalize(normal*n.y + vPwT*n.x*vPwL.z); }` : ''}
${PIECE_WEATHER_GLSL}
{ float up = inverseTransformDirection(normal, viewMatrix).y; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .95, .97), .9 * min(1., uRoofSnow * 1.35) * smoothstep(.55, .85, up)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (vPwM.y > .5) totalEmissiveRadiance += (vPwM.y < 1.5 ? vec3(1., .70, .40) * 1.3 : vec3(1., .62, .26) * 2.2) * uLights * vPwM.z;`)
      .replace('#include <aomap_fragment>', `{ float nearFoot = 1. - ${foot.dark.toFixed(3)} * uNearLight * (1. - smoothstep(0., ${foot.reach.toFixed(4)}, vNearUp));
  reflectedLight.indirectDiffuse *= nearFoot; reflectedLight.directDiffuse *= mix(1., nearFoot, .6); }
#include <aomap_fragment>`);
  };
  m.customProgramCacheKey = () => 'piece:' + id;
  m.userData.nearLit = 'house'; m.userData.kind = 'house'; m.userData.pieceKind = kind;
  cache.set(id, m);
  return m;
}
// the shadow of a stand-in: the same dither and the same tiers, so a house's shadow changes with it
export function pieceDepthMaterial(kind, U, { snowFull = .7, cpuSelected = false } = {}, key = '') {
  const holes = U.uPlaceHoles ? U.uPlaceHoles.value.length / 3 : 0;
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    pieceNodes(sh,{snowFull,cpuSelected,holes});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + vertexHead(holes))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vertexBody(holes, snowFull, cpuSelected));
    if (!cpuSelected) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPwWin;').replace('void main() {', 'void main() {' + DITHER);
  };
  m.customProgramCacheKey = () => 'piece-depth:' + kind + (key ? ':' + key : '') + (cpuSelected ? ':cpu-selected' : '');
  return m;
}
export { tileProfile };
