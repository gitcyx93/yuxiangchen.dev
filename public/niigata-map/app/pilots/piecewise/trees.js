// Trees, shrubs and hedges: a branching wooden skeleton plus a crown of leaf cards, in three tiers.
// Method (after Pounce Light's public description of Tiny Glade's trees — "billboards expanded from
// geometry", depth-written so the crown breaks up into individual leaves):
//   * the skeleton is real geometry: tapered tubes with root flare and surface roots;
//   * every leaf / needle spray / pine tuft is one instance of a small leaf-shaped polygon (no alpha
//     test), expanded in the vertex shader partly toward the camera (the sun, in the shadow pass) and
//     partly in the leaf's own plane, so a crown has both full faces and foreshortened, edge-on leaves;
//   * a leaf's normal is a blend of its sub-clump's, its cluster's and its crown's rounded normals, so
//     the crown shades in large light and shadow masses first and leaf detail second; a midrib fold
//     tilts each half of the leaf; depth in the crown is baked as darker, cooler colour; translucency,
//     a creamy sunlit term and a soft rim are added in the directional-light loop.
// Tiers (the same tree, three ways; exchanged per pixel by a screen-door dither so nothing pops):
//   near — every leaf (1–3 k cards for a broadleaf, ~2 k sprays for a sugi) on the full skeleton;
//   mid  — every leaf cluster of the near form as 1–3 large leafy clump cards (100–250 per tree) on
//          the trunk and first limbs: same places, normals and colours, so the masses do not move;
//   far  — a handful of clump cards (one per crown lobe / per height band) on a bare trunk.
// Which tier draws is chosen in the shader from the tree's height in screen pixels (uTierPx).
import * as THREE from 'three';
import { rng } from './pieces.js';

export const TREE_U = {
  uTime: { value: 0 }, uWindAmp: { value: 1 }, uWind: { value: new THREE.Vector2(0.8, 0.6).normalize() }, uSunW: { value: new THREE.Vector3(0, 1, 0) },
  uEye: { value: new THREE.Vector3() }, uFocalPx: { value: 1000 }, uTierMode: { value: 0 },
  // a tree taller than w px on screen is near, under z px far; the bands between are dithered
  uTierPx: { value: new THREE.Vector4(250, 330, 55, 75) },
};
export const TIER_MODES = { auto: 0, near: 1, mid: 2, far: 3 };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0), DOWN = V3(0, -1, 0);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const C = h => new THREE.Color(h);

// ---------- card shapes (unit: x across, y from -0.5 base to +0.5 tip, z = 0); every shape is a fan ----------
function fan(outline, c = [0, 0], closed = true) { return { c, o: outline, closed }; }
function leafShape() { // pointed almond leaf, widest a third of the way up, 16 triangles
  const o = [], n = 9;
  for (let i = 0; i <= n; i++) { const t = i / n, y = -0.5 + t, w = 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 1.25); o.push([w, y]); }
  for (let i = n - 1; i >= 1; i--) { const [x, y] = o[i]; o.push([-x, y]); }
  return fan(o);
}
function sprayShape() { // 杉: a hanging spray — a narrow rachis bristling with short needles, teeth staggered side to side
  const o = [], n = 16;
  for (let i = 0; i <= n; i++) { const t = i / n, y = -0.5 + t, env = Math.pow(Math.sin(Math.PI * (0.06 + 0.94 * t)), 0.45) * (1 - 0.45 * t);
    o.push([0.5 * env * (i % 2 ? 1.0 : 0.32), y + (i % 2 ? 0.025 : 0)]); }
  o[n] = [0, 0.5];
  for (let i = n - 1; i >= 1; i--) { const [x, y] = o[i]; o.push([-x * (i % 2 ? 0.85 : 1.15), y - 0.5 / n]); }
  return fan(o, [0, -0.1]);
}
function tuftShape() { // 松: a brush of needles fanning up from the base — a spiky half-disc
  const o = [[0.06, -0.5]], n = 13;
  for (let i = 0; i < n; i++) { const a = (i / (n - 1) - .5) * 2.6, l = i % 2 ? 0.45 : 1.0 - 0.06 * Math.cos(i * 1.7); o.push([Math.sin(a) * l * 0.5, -0.5 + Math.cos(a) * l]); }
  o.push([-0.06, -0.5]);
  return fan(o, [0, -0.42], false);
}
function floretShape() { // 紫陽花: four rounded petals
  const o = [], n = 16;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, r = 0.32 + 0.18 * Math.pow(Math.abs(Math.cos(2 * a)), 0.6); o.push([Math.cos(a) * r, Math.sin(a) * r]); }
  return fan(o);
}
function clumpShape() { // mid / far: a clump of leaves — a round body whose edge is a ring of leaf tips
  const o = [], n = 22, r = rng(5);
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, tip = i % 2 === 0, rr = (tip ? 0.5 : 0.36 + 0.05 * r()) * (1 - 0.06 * Math.sin(a * 3 + 1));
    o.push([Math.cos(a + (tip ? 0.05 : 0)) * rr, Math.sin(a) * rr * 0.96]); }
  return fan(o);
}
function sprayClumpShape() { // mid / far 杉: a hanging clump of sprays — rounded shoulder, a fringe of drooping tips below
  const o = [], teeth = 7;
  const side = [[0, 0.5], [0.16, 0.46], [0.29, 0.36], [0.38, 0.22], [0.45, 0.06], [0.48, -0.1]];
  for (const p of side) o.push(p);
  for (let i = 0; i <= teeth * 2; i++) { const t = i / (teeth * 2), x = 0.48 - t * 0.96, tip = i % 2 === 1; o.push([x * (tip ? 0.98 : 1), tip ? -0.5 + 0.05 * Math.abs(x) : -0.24 - 0.04 * Math.cos(t * 9)]); }
  for (let i = side.length - 1; i >= 1; i--) o.push([-side[i][0], side[i][1]]);
  // fan centre inside; the outline above runs clockwise, shapeGeometry fixes the winding
  return fan(o, [0, 0.05]);
}
function shapeGeometry(sh) {
  const v = [sh.c, ...sh.o], pos = [], idx = [], n = sh.o.length;
  for (const [x, y] of v) pos.push(x, y, 0);
  for (let i = 0; i < (sh.closed ? n : n - 1); i++) {
    const a = 1 + i, b = 1 + (i + 1) % n, ax = v[a][0] - v[0][0], ay = v[a][1] - v[0][1], bx = v[b][0] - v[0][0], by = v[b][1] - v[0][1];
    if (ax * by - ay * bx >= 0) idx.push(0, a, b); else idx.push(0, b, a);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 2 ? 1 : 0), 3));
  return g;
}
const shapeTris = sh => sh.closed ? sh.o.length : sh.o.length - 1;

// ---------- shared GLSL ----------
const SWAY = /* glsl */`
uniform float uTime, uWindAmp; uniform vec2 uWind; uniform vec3 uSunW;
// whole-crown sway: bends with the square of relative height; tw = (base y, height, phase, flutter)
vec3 treeSway(vec3 p, vec4 tw){
  float h = clamp((p.y - tw.x) / tw.y, 0., 1.4);
  float g = sin(uTime * .83 + tw.z) * .55 + sin(uTime * 1.91 + tw.z * 1.7) * .22 + .45;
  g *= .75 + .25 * sin(uTime * .21 + tw.z * .3);
  vec2 o = uWind * g * .016 * tw.y * h * h * uWindAmp;
  return vec3(o.x, -.3 * dot(o, o) / max(tw.y * h, .5), o.y);
}`;
// tr = (root x, root z, tier 0 near · 1 mid · 2 far, 1 = this tree has no near form); returns the slice
// [lo, hi) of a per-pixel threshold that this piece draws, so the tiers of one tree add up to exactly one.
const TIER = /* glsl */`
uniform vec3 uEye; uniform float uTierMode, uFocalPx; uniform vec4 uTierPx;
vec2 tierRange(vec4 tr, float baseY, float H){
  float d = max(distance(uEye, vec3(tr.x, baseY + H * .5, tr.y)), .1), px = H * uFocalPx / d;
  float w0 = smoothstep(uTierPx.x, uTierPx.y, px), w2 = (1. - smoothstep(uTierPx.z, uTierPx.w, px)) * (1. - w0);
  if (uTierMode > .5) { w0 = float(abs(uTierMode - 1.) < .1); w2 = float(abs(uTierMode - 3.) < .1); }
  if (tr.w > .5) w0 = 0.;                              // no near form: the mid form stands in
  float w1 = 1. - w0 - w2;
  return tr.z < .5 ? vec2(0., w0) : tr.z < 1.5 ? vec2(w0, w0 + w1) : vec2(w0 + w1, 1.);
}`;
const TIER_DISCARD = '#ifndef TREE_SOLID_TIER\nfloat tierH = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));\nif (tierH < vTier.x || tierH >= vTier.y) discard;\n#endif\n';
const DEAD_TIER = 'vTier.y - vTier.x < 1e-3', CLIP_VERTEX = 'gl_Position = vec4(2., 2., 2., 1.);';
const COLLAPSE = `\nif (${DEAD_TIER}) ${CLIP_VERTEX}`;
const EARLY_LEAF = new URLSearchParams(globalThis.location?.search || '').get('treevertex') === 'skip';
// Every vertex of an invisible card already clips to the same point; omit
// orientation and wind work only for those cards, including in the depth pass.
const LEAF_START = `vTier = tierRange(iTree, iTw.x, iTw.y);\n${EARLY_LEAF ? `if (${DEAD_TIER}) { ${CLIP_VERTEX} return; }` : ''}\nleafCard();\n`;
const LEAF_END = EARLY_LEAF ? '' : COLLAPSE;

const LEAF_VS = /* glsl */`
attribute vec3 iPos; attribute vec3 iNor; attribute vec3 iDir; attribute vec3 iCol; attribute vec2 iSize; attribute vec4 iTw; attribute vec4 iMisc; attribute vec4 iTree; attribute float iTip;
varying vec3 vLeafCol; varying vec2 vLeaf; varying vec2 vTier; varying vec3 vCard;
${SWAY}
${TIER}
vec3 lfPos; vec3 lfNor;
void leafCard(){
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 F = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec2 d = vec2(dot(iDir, R), dot(iDir, U)); float dl = length(d);
  d = dl > 1e-3 ? d / dl : vec2(0., 1.);
  float fl = (sin(uTime * (2.6 + iMisc.y * 2.4) + iMisc.y * 61.) * .6 + sin(uTime * 5.3 + iMisc.y * 17.) * .25) * .22 * uWindAmp * iTw.w;
  float c = cos(fl), s = sin(fl); d = vec2(c * d.x - s * d.y, s * d.x + c * d.y);
  vec2 side2 = vec2(d.y, -d.x);
  // leaves of one tree differ in where they are widest
  float sk = (fract(iMisc.y * 7.31) - .5) * .7;
  float px = position.x * (1. + sk * position.y * 1.6), py = position.y;
  float fore = mix(1., .55, abs(dot(iDir, F)));
  vec3 bill = R * (side2.x * px * iSize.y + d.x * py * iSize.x * fore) + U * (side2.y * px * iSize.y + d.y * py * iSize.x * fore);
  // the leaf in its own plane: across its normal, tip along its own direction, turned by the flutter
  vec3 sw = cross(iNor, iDir); sw = length(sw) > 1e-3 ? normalize(sw) : R;
  vec3 dw = normalize(cross(sw, iNor)); dw = dot(dw, iDir) < 0. ? -dw : dw;
  vec3 dwf = normalize(dw + sw * fl * .6), swf = normalize(sw - dw * fl * .6);
  vec3 own = swf * px * iSize.y + dwf * py * iSize.x;
  float f = iMisc.z * smoothstep(.05, .45, abs(dot(iNor, F)));   // an own-plane leaf seen edge-on turns back toward the eye
  vec3 off = mix(bill, own, f);
  vec3 p = iPos + treeSway(iPos, iTw);
  lfPos = p + off;
  vec3 sideW = normalize(mix(R * side2.x + U * side2.y, swf, f)), upW = normalize(mix(R * d.x + U * d.y, dwf, f));
  float b = iMisc.w;   // > 0: a dome (clump cards); < 0: a leaf folded along its midrib
  vec3 n = iNor + F * .1;
  n += b > 0. ? (sideW * position.x * 2. + upW * position.y * 1.7) * b : sideW * sign(position.x) * (-b);
  lfNor = normalize(n);
  float t = py + .5;
  vLeafCol = mix(iCol, iCol * vec3(1.25, 1.32, .8) + vec3(.04, .05, .0), iTip * smoothstep(.3, 1., t)) * (1. + py * .1);
  vLeaf = iMisc.xy;
  // a clump card (mid / far) carries a pattern of leaves the size of the near form's leaves: cells across it
  float leafPx = iTree.z > 1.5 ? 1.9 : 1.;   // far cards: coarser leaves, so they do not shimmer
  vCard = vec3(position.xy, b > 0. ? (iTip > .05 ? -iSize.x / (.42 * leafPx) : iSize.x / (.36 * leafPx)) : 0.);
}`;

const CARD_CUT = 'if (L.x < .5 && L.y > .5 + .25 * cardH(floor(vCard.xy * 9.)).x) discard;';
const CARD_GLSL = /* glsl */`
vec2 cardH(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// Clump cards use a jittered grid of elliptical leaves, with holes at the rim.
vec3 cardLeaves(vec3 cd, out vec2 rnd){
  float spray = step(cd.z, 0.); vec2 q = cd.xy * abs(cd.z) * (spray > .5 ? vec2(1.6, .8) : vec2(1.)); vec2 cell = floor(q), f = fract(q);
  float best = 9.; rnd = vec2(.5);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = cell + vec2(i, j), h = cardH(c);
    vec2 o = vec2(i, j) + .5 + (h - .5) * .7 - f; float a = spray > .5 ? (h.x - .5) * .8 : h.x * 6.2832;
    vec2 ro = mat2(cos(a), -sin(a), sin(a), cos(a)) * o; float d = length(ro * (spray > .5 ? vec2(2.2, .8) : vec2(1., 1.55)));
    if (d < best) { best = d; rnd = h; } }
  float inLeaf = 1. - smoothstep(.44, .56, best);
  return vec3(inLeaf, length(cd.xy) * 2., best);
}`;
function leafMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, side: THREE.DoubleSide });
  m.userData.streetDepthKind = 'leaf';
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, TREE_U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + LEAF_VS)
      .replace('#include <beginnormal_vertex>', LEAF_START + 'vec3 objectNormal = lfNor;')
      .replace('#include <begin_vertex>', 'vec3 transformed = lfPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>' + LEAF_END)
      // receive shadows from a point nudged toward the sun by about one leaf, so a card does not shadow itself
      .replace('#include <shadowmap_vertex>', '#ifdef USE_SHADOWMAP\nworldPosition.xyz += uSunW * iSize.x * .9;\n#endif\n#include <shadowmap_vertex>');
    const prepass = sh.defines?.STREET_COVERAGE_DEPTH, equal = sh.defines?.STREET_COVERAGE_EQUAL;
    if (prepass || equal) sh.vertexShader = 'invariant gl_Position;\n' + sh.vertexShader;
    if (prepass) {
      // The camera depth prepass uses the color shader's complete mask. The
      // existing shadow depth shader intentionally uses a different mask.
      sh.fragmentShader = `varying vec2 vTier; varying vec3 vCard;\n${CARD_GLSL}
void main() {
  ${TIER_DISCARD}
  if (vCard.z != 0.) { vec2 rnd; vec3 L = cardLeaves(vCard, rnd); ${CARD_CUT} }
  gl_FragColor = vec4(0.);
}`;
      return;
    }
    const lights = THREE.ShaderChunk.lights_fragment_begin, k = lights.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
    const patched = lights.slice(0, k) + lights.slice(k).replace('RE_Direct( directLight, geometryPosition', 'leafDirect( directLight, geometryNormal, geometryViewDir, material, reflectedLight );\n\t\tRE_Direct( directLight, geometryPosition');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vLeafCol; varying vec2 vLeaf; varying vec2 vTier; varying vec3 vCard;
${CARD_GLSL}
vec2 cardRnd = vec2(.5); float cardIn = 1.;`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
// light through the leaves seen against the sun; a creamy sunlit face; a soft rim on the silhouette
void leafDirect(IncidentLight L, vec3 N, vec3 Vw, PhysicalMaterial mat, inout ReflectedLight rl){
  float open = 1. - vLeaf.x, NL = dot(N, L.direction);
  float back = pow(clamp(dot(-Vw, L.direction), 0., 1.), 3.) * (.25 + .75 * open);
  float wrap = clamp(-NL * .5 + .25, 0., 1.) * .3 * open;
  float sunlit = pow(clamp(NL, 0., 1.), 2.) * open;
  float rim = pow(1. - clamp(abs(dot(N, Vw)), 0., 1.), 3.) * (.3 + .7 * clamp(NL + .35, 0., 1.)) * open;
  vec3 cream = mix(mat.diffuseColor, vec3(1., .94, .7) * dot(mat.diffuseColor, vec3(.3, .59, .11)) * 2.2, .45);
  rl.directDiffuse += L.color * (mat.diffuseColor * vec3(1.05, 1.1, .55) * (back + wrap) + cream * (sunlit * .22 + rim * .18));
}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + (equal ? '' : TIER_DISCARD))
      .replace('#include <color_fragment>', `diffuseColor.rgb = vLeafCol;
if (vCard.z != 0.) { vec3 L = cardLeaves(vCard, cardRnd); cardIn = L.x;
  ${equal ? '' : CARD_CUT}
  diffuseColor.rgb *= mix(.7, 1., L.x) * (.86 + .28 * cardRnd.y); }`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nif (vCard.z != 0.) normal = normalize(normal + vec3(cardRnd - .5, 0.) * .9 * cardIn);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_begin>', patched);
  };
  return m;
}
function leafDepthMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, TREE_U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + LEAF_VS).replace('#include <begin_vertex>', LEAF_START + 'vec3 transformed = lfPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>' + LEAF_END);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTier;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + TIER_DISCARD);
  };
  return m;
}

// bark: vertex colours + a furrow pattern in world space; the wood sways with the crown
const BARK_VS = `attribute vec4 aTw; attribute vec4 aBark; attribute vec4 aTree; varying vec4 vBark; varying vec3 vBp; varying vec2 vTier;\n${SWAY}\n${TIER}`;
function barkMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, TREE_U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + BARK_VS)
      .replace('#include <begin_vertex>', 'vec3 transformed = position + treeSway(position, aTw); vBark = aBark; vBp = position; vTier = tierRange(aTree, aTw.x, aTw.y);')
      .replace('#include <project_vertex>', '#include <project_vertex>' + COLLAPSE);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vBark; varying vec3 vBp; varying vec2 vTier;
float bH(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float bN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(bH(i), bH(i+vec3(1,0,0)), f.x), mix(bH(i+vec3(0,1,0)), bH(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(bH(i+vec3(0,0,1)), bH(i+vec3(1,0,1)), f.x), mix(bH(i+vec3(0,1,1)), bH(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + TIER_DISCARD)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ // vBark: y = length along the limb, z = kind (0 furrowed, 1 scaly, 2 banded)
  float l = vBark.y, kind = vBark.z; vec2 h = vBp.xz;   // world xz stands in for the angle round the limb: no seam
  float fur = bN(vec3(h * 14., l * 1.1)) * .6 + bN(vec3(h * 30., l * 2.6)) * .4;                         // long fibres (杉, 欅)
  float scale = bN(vec3(h * 9., l * 4.)) * .65 + bN(vec3(h * 20., l * 8.)) * .35;                          // plates (松, 柿)
  float band = smoothstep(.55, .8, bN(vec3(h * 3., l * 11.)));                                             // 桜: lenticels
  float v = kind < .5 ? (fur - .5) * .6 : kind < 1.5 ? (scale - .5) * .6 - smoothstep(.62, .78, bN(vec3(h * 13., l * 6.))) * .3 : (bN(vec3(h * 10., l * 3.)) - .5) * .2 - band * .3;
  diffuseColor.rgb *= 1. + v;
}`);
  };
  return m;
}
function barkDepthMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, TREE_U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + BARK_VS)
      .replace('#include <begin_vertex>', 'vec3 transformed = position + treeSway(position, aTw); vTier = tierRange(aTree, aTw.x, aTw.y);')
      .replace('#include <project_vertex>', '#include <project_vertex>' + COLLAPSE);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTier;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + TIER_DISCARD);
  };
  return m;
}

// ---------- skeleton → tubes ----------
class Wood {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.tw = []; this.bark = []; this.tree = []; this.tris = [0, 0, 0]; }
  // pts: Vector3[], rad: number[]; tiers: which tiers draw this tube, each with its own number of sides
  tube(pts, rad, tiers, color, T, kind, { flare = 0, lobes = 5, phase = 0, dark = 0.0, step = 1 } = {}) {
    for (const [tier, sides0] of tiers) {
      if (T.noNear && tier === 0) continue;
      const sides = Math.max(3, sides0), P = tier === 2 && step > 1 ? pts.filter((_, i) => i % step === 0 || i === pts.length - 1) : pts;
      const R = tier === 2 && step > 1 ? rad.filter((_, i) => i % step === 0 || i === rad.length - 1) : rad;
      this.one(P, R, sides, color, T, kind, tier, { flare, lobes, phase, dark });
    }
  }
  one(pts, rad, sides, c, T, kind, tier, { flare, lobes, phase, dark }) {
    const n = pts.length, rings = [];
    let prevN = null, len = 0;
    for (let i = 0; i < n; i++) {
      const t = i === 0 ? pts[1].clone().sub(pts[0]) : i === n - 1 ? pts[i].clone().sub(pts[i - 1]) : pts[i + 1].clone().sub(pts[i - 1]);
      t.normalize();
      let nn = prevN ? prevN.clone().sub(t.clone().multiplyScalar(prevN.dot(t))) : (Math.abs(t.y) < 0.9 ? UP.clone() : V3(1, 0, 0)).cross(t);
      if (nn.lengthSq() < 1e-6) nn = V3(1, 0, 0).cross(t);
      nn.normalize(); prevN = nn;
      const bn = t.clone().cross(nn).normalize();
      if (i) len += pts[i].distanceTo(pts[i - 1]);
      const ring = [];
      for (let k = 0; k <= sides; k++) {
        const a = k / sides * Math.PI * 2 + phase, ca = Math.cos(a), sa = Math.sin(a);
        let r = rad[i];
        if (flare) { const hh = pts[i].y - pts[0].y, f = Math.exp(-Math.max(hh, 0) / 0.32); r *= 1 + flare * f * (0.45 + 0.55 * Math.pow(Math.max(0, Math.cos(a * lobes + 0.3)), 2)); }
        const d = nn.clone().multiplyScalar(ca).addScaledVector(bn, sa);
        ring.push({ p: pts[i].clone().addScaledVector(d, r), n: d, l: len });
      }
      rings.push(ring);
    }
    const tr = [T.x, T.z, tier, T.noNear ? 1 : 0], push = (v, shade) => {
      this.pos.push(v.p.x, v.p.y, v.p.z); this.nor.push(v.n.x, v.n.y, v.n.z);
      this.col.push(c.r * shade, c.g * shade, c.b * shade); this.tw.push(...T.tw); this.bark.push(0, v.l, kind, 0); this.tree.push(...tr);
    };
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][k + 1], d = rings[i + 1][k], e = rings[i + 1][k + 1];
      const sa = 1 - dark * clamp(1 - (a.p.y - pts[0].y) / 0.6), sd = 1 - dark * clamp(1 - (d.p.y - pts[0].y) / 0.6);
      push(a, sa); push(d, sd); push(b, sa); push(b, sa); push(d, sd); push(e, sd); this.tris[tier] += 2;
    }
  }
  mesh() {
    const g = new THREE.BufferGeometry(), A = (k, v, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
    A('position', this.pos, 3); A('normal', this.nor, 3); A('color', this.col, 3); A('aTw', this.tw, 4); A('aBark', this.bark, 4); A('aTree', this.tree, 4);
    const m = new THREE.Mesh(g, barkMaterial()); m.castShadow = m.receiveShadow = true; m.name = 'wood'; m.frustumCulled = false; m.customDepthMaterial = barkDepthMaterial();
    this.pos = this.nor = this.col = this.tw = this.bark = this.tree = null;
    return m;
  }
}

// ---------- cards ----------
class Cards {
  constructor(name, shape) { this.name = name; this.shape = shape; this.a = { iPos: [], iNor: [], iDir: [], iCol: [], iSize: [], iTw: [], iMisc: [], iTree: [], iTip: [] }; this.n = 0; this.byTier = [0, 0, 0]; }
  // o: { facing 0 camera … 1 own plane, bulge (+dome / −fold), tip (new-growth tint), tier }
  add(p, n, dir, col, len, wid, T, occ, rnd, { facing = 0, bulge = 0, tip = 0, tier = 0 } = {}) {
    if (T.noNear && tier === 0) return;
    const a = this.a; a.iPos.push(p.x, p.y, p.z); a.iNor.push(n.x, n.y, n.z); a.iDir.push(dir.x, dir.y, dir.z); a.iCol.push(col.r, col.g, col.b);
    a.iSize.push(len, wid); a.iTw.push(...T.tw); a.iMisc.push(occ, rnd, facing, bulge); a.iTree.push(T.x, T.z, tier, T.noNear ? 1 : 0); a.iTip.push(tip);
    this.n++; this.byTier[tier]++;
  }
  mesh(mat, depth) {
    const g = shapeGeometry(this.shape), sz = { iPos: 3, iNor: 3, iDir: 3, iCol: 3, iSize: 2, iTw: 4, iMisc: 4, iTree: 4, iTip: 1 };
    // outer leaves first: they write depth early and most inner leaves are then rejected before shading
    const order = [...Array(this.n).keys()].sort((a, b) => this.a.iMisc[a * 4] - this.a.iMisc[b * 4]);
    for (const k in sz) { const src = this.a[k], d = sz[k], out = new Float32Array(this.n * d); order.forEach((o, i) => { for (let j = 0; j < d; j++) out[i * d + j] = src[o * d + j]; });
      g.setAttribute(k, new THREE.InstancedBufferAttribute(out, d)); }
    g.instanceCount = this.n; g.boundingSphere = new THREE.Sphere(V3(), 600);
    const m = new THREE.Mesh(g, mat); m.customDepthMaterial = depth; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.name = this.name;
    this.a = null;
    return m;
  }
}

// tone for one leaf: species colour, darkened and cooled with depth in the crown
const _t = new THREE.Color();
function leafTone(base, r, occ, dv = 0.07) {
  _t.copy(base); const hsl = {}; _t.getHSL(hsl);
  _t.setHSL(hsl.h + r.jit(0.012) + occ * 0.045, clamp(hsl.s * (1 + r.jit(0.12)) * (1 - occ * 0.12)), clamp(hsl.l * (1 + r.jit(dv)) * (1 - occ * 0.68)));
  return _t.clone();
}
// average colour / occlusion of what a cluster emitted, for its mid and far stand-ins
// weighted toward the open leaves: those are the ones seen; inner ones mostly hide behind them
class Avg { constructor() { this.c = new THREE.Color(0, 0, 0); this.o = 0; this.n = 0; } add(c, o) { const w = (1 - o) * (1 - o) + 0.05; this.c.r += c.r * w; this.c.g += c.g * w; this.c.b += c.b * w; this.o += o * w; this.n += w; }
  col() { return this.n ? this.c.clone().multiplyScalar(1 / this.n) : new THREE.Color(0.3, 0.4, 0.2); } occ() { return this.n ? this.o / this.n : 0.3; } }

// ---------- growth ----------
function growLimb(r, p0, d0, len, r0, r1, segs, { trop = 0.1, wander = 0.12, droop = 0 } = {}) {
  const pts = [p0.clone()], rad = [r0], d = d0.clone().normalize(), p = p0.clone();
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    d.addScaledVector(UP, trop - droop * t * t).add(V3(r.jit(wander), r.jit(wander) * .5, r.jit(wander))).normalize();
    p.addScaledVector(d, len / segs); pts.push(p.clone()); rad.push(r0 + (r1 - r0) * Math.pow(t, 0.8));
  }
  return { pts, rad, dir: d.clone() };
}
const pointAt = (L, t) => { const f = t * (L.pts.length - 1), i = Math.min(Math.floor(f), L.pts.length - 2), u = f - i; return { p: L.pts[i].clone().lerp(L.pts[i + 1], u), r: L.rad[i] + (L.rad[i + 1] - L.rad[i]) * u, d: L.pts[i + 1].clone().sub(L.pts[i]).normalize() }; };
function perp(d, a) { const x = (Math.abs(d.y) < .95 ? UP : V3(1, 0, 0)).clone().cross(d).normalize(), y = d.clone().cross(x); return x.multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)); }
const randDir = (r, ymin = -1, ymax = 1) => { for (;;) { const u = V3(r.jit(1), r.range(ymin, ymax), r.jit(1)); const l = u.lengthSq(); if (l <= 1 && l > 1e-3) return u.normalize(); } };

// surface roots: a few short limbs that leave the flare and dive into the ground
function roots(W, r, base, r0, n, bark, T, kind) {
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.283 + r.jit(0.4), d = V3(Math.cos(a), 0, Math.sin(a)), L = r0 * r.range(2.6, 4.2);
    const pts = [base.clone().addScaledVector(d, r0 * 0.4).add(V3(0, r0 * 0.6, 0)), base.clone().addScaledVector(d, r0 * 0.5 + L * 0.5).add(V3(0, -0.01, 0)), base.clone().addScaledVector(d, r0 * 0.5 + L).add(V3(0, -0.2, 0))];
    W.tube(pts, [r0 * 0.42, r0 * 0.26, r0 * 0.16], [[0, 6], [1, 4]], bark, T, kind, { phase: r() * 6 });
  }
}

// ---------- mid and far stand-ins, built from the near form's clusters ----------
// cluster: { c, r, ry, n (outward normal at its place), col, occ, kind: 'leaf' | 'spray' | 'pad', down }
function midFrom(S, clusters, T, r) {
  for (const k of clusters) {
    const K = k.kind === 'pad' ? Math.max(2, Math.round(k.r / 0.35)) : k.r < .42 ? 1 : k.r < .75 ? 2 : 3;
    for (let i = 0; i < K; i++) {
      const tang = perp(k.n, r() * 6.283), off = i === 0 ? V3() : tang.multiplyScalar(k.r * (k.kind === 'pad' ? 0.55 : 0.38));
      if (k.kind === 'pad') off.y *= 0.3;
      const p = k.c.clone().addScaledVector(k.n, k.r * (k.kind === 'pad' ? 0.15 : 0.22)).add(off), col = k.col.clone().multiplyScalar(0.97 + r() * 0.06);
      if (k.kind === 'spray') S.sprayClump.add(p, k.n, k.n.clone().multiplyScalar(0.35).add(V3(0, -0.95, 0)).normalize(), col.multiplyScalar(0.85), k.r * 2.1, k.r * 1.8, T, k.occ, r(), { facing: 0.15, bulge: 0.45, tip: 0.55, tier: 1 });
      else if (k.kind === 'pad') S.clump.add(p, k.n, V3(r.jit(.3), 1, r.jit(.3)).normalize(), col, k.ry * 2.6, k.r * (K > 2 ? 1.35 : 1.6), T, k.occ, r(), { facing: 0.1, bulge: 0.55, tier: 1 });
      else S.clump.add(p, k.n, k.n.clone().add(V3(r.jit(.4), -0.25, r.jit(.4))).normalize(), col, k.r * 1.85, k.r * 1.85, T, k.occ, r(), { facing: 0.12, bulge: 0.6, tier: 1 });
    }
  }
}
// far: k-means of the clusters into a few lobes, one large card each
function farFrom(S, clusters, T, r, G, crownC) {
  if (!clusters.length) return;
  const isSpray = clusters[0].kind === 'spray';
  let cent = clusters.filter((_, i) => i % Math.max(1, Math.floor(clusters.length / G)) === 0).slice(0, G).map(k => k.c.clone());
  let groups = [];
  for (let it = 0; it < 6; it++) {
    groups = cent.map(() => []);
    for (const k of clusters) { let b = 0, bd = Infinity; cent.forEach((c, j) => { const d = c.distanceToSquared(k.c) * (isSpray ? 1 : 1); if (d < bd) { bd = d; b = j; } }); groups[b].push(k); }
    cent = groups.map((g, j) => g.length ? g.reduce((a, k) => a.add(k.c), V3()).multiplyScalar(1 / g.length) : cent[j]);
  }
  groups.forEach((g, j) => {
    if (!g.length) return;
    const c = cent[j], col = new THREE.Color(0, 0, 0); let occ = 0, ext = 0; const n = V3();
    for (const k of g) { col.r += k.col.r; col.g += k.col.g; col.b += k.col.b; occ += k.occ; n.add(k.n); ext = Math.max(ext, c.distanceTo(k.c) + k.r); }
    col.multiplyScalar(1 / g.length); occ /= g.length; n.normalize();
    const out = c.clone().sub(crownC); out.y *= 0.5;
    const p = c.clone().addScaledVector(n, ext * 0.12);
    const dk = col.multiplyScalar(0.9);    // a far card has no leaves shadowing each other inside it
    if (isSpray) S.sprayClump.add(p, n, V3(0, -1, 0).addScaledVector(n, 0.25).normalize(), dk, ext * 1.55, ext * 1.45, T, occ, r(), { facing: 0.0, bulge: 0.3, tip: 0.4, tier: 2 });
    else S.clump.add(p, n, n.clone().add(V3(0, -0.2, 0)).normalize(), dk, ext * 1.6, ext * 1.6, T, occ, r(), { facing: 0.0, bulge: 0.3, tier: 2 });
  });
}

// ---------- species ----------
// Broadleaf: trunk → limbs → branches → twigs; at every twig end a cluster of 3–4 overlapping sub-clumps of leaves.
function broadleaf(W, S, r, base, P, T) {
  const bark = C(P.bark), tips = [];
  const trunk = growLimb(r, base.clone().add(V3(0, -0.25, 0)), V3(r.jit(.12) + P.lean[0], 1, r.jit(.12) + P.lean[1]), P.trunk + 0.1, P.r0, P.r0 * 0.78, 6, { trop: 0.02, wander: 0.06 });
  W.tube(trunk.pts, trunk.rad, [[0, 12], [1, 8], [2, 5]], bark, T, P.kind, { flare: P.flare, dark: 0.25 });
  roots(W, r, base, P.r0, P.roots || 5, bark, T, P.kind);
  const rec = (L, depth) => {
    const kids = P.kids[depth];
    if (!kids) { tips.push({ p: L.pts[L.pts.length - 1], d: L.dir }); return; }
    for (let i = 0; i < kids; i++) {
      const t = depth === 0 ? 1 : P.from[depth] + (1 - P.from[depth]) * (kids === 1 ? 1 : i / (kids - 1)) * r.range(.85, 1);
      const at = pointAt(L, Math.min(t, 1)), az = i / kids * 6.283 + r() * (depth === 0 ? 0.8 : 3), sp = P.spread[depth] * r.range(.8, 1.2);
      const d = at.d.clone().multiplyScalar(Math.cos(sp)).addScaledVector(perp(at.d, az), Math.sin(sp));
      const len = P.len[depth] * r.range(.75, 1.15), r0 = Math.min(at.r * (depth === 0 ? 0.62 : 0.68), at.r);
      const C2 = growLimb(r, at.p.clone().addScaledVector(at.d, -at.r * 0.5), d, len, r0, r0 * 0.5, depth < 1 ? 5 : 3, { trop: P.trop[depth], wander: P.wander, droop: P.droop[depth] });
      if (C2.pts[C2.pts.length - 1].y < base.y + 0.6) continue;
      W.tube(C2.pts, C2.rad, depth === 0 ? [[0, 8], [1, 5], [2, 3]] : depth === 1 ? [[0, 6], [1, 3]] : [[0, 4]], bark, T, P.kind, { phase: r() * 6, step: 2 });
      rec(C2, depth + 1);
    }
  };
  rec(trunk, 0);
  const bb = new THREE.Box3(); for (const t of tips) bb.expandByPoint(t.p);
  const cc = bb.getCenter(V3()), rr = bb.getSize(V3()).multiplyScalar(0.5).addScalar(P.cr * 0.8);
  cc.y += P.cr * 0.25;
  const tones = P.tones.map(C), clusters = [];
  for (const t of tips) {
    const cr = P.cr * r.range(.8, 1.2), c = t.p.clone().addScaledVector(t.d, cr * 0.35).add(V3(0, cr * 0.15, 0));
    const tone = tones[Math.floor(r() * tones.length)], scale = r.range(.85, 1.2), avg = new Avg();
    const qC = c.clone().sub(cc).divide(rr), nC = qC.clone().divide(rr).normalize();
    const subs = Array.from({ length: 3 + (r() < .5 ? 1 : 0) }, (_, i) => { const u = i === 0 ? nC.clone() : randDir(r, -0.5, 1); return { c: c.clone().addScaledVector(u, cr * 0.42), r: cr * r.range(.5, .68) }; });
    const per = Math.round(P.dens * cr * cr / subs.length);
    for (const sb of subs) for (let i = 0; i < per; i++) {
      const u = randDir(r);
      const p = sb.c.clone().addScaledVector(u, sb.r * (0.72 + 0.28 * Math.sqrt(r())));
      p.y -= Math.max(0, -u.y) * cr * 0.15;                                                // clumps hang a little
      const q = p.clone().sub(cc).divide(rr), e = q.length(), nT = q.clone().divide(rr).normalize();
      if (e < 0.7 && u.dot(nT) < -0.1 && r() < 0.7) continue;                             // the inner side of inner clumps is never seen
      const nCl = p.clone().sub(c).normalize();
      const nrm = nT.clone().multiplyScalar(0.75).addScaledVector(nCl, 0.45).addScaledVector(u, 0.25).addScaledVector(UP, 0.1).normalize();
      const occ = clamp((1 - e) * 1.25 + clamp(-q.y) * 0.45 + clamp(-u.y) * 0.12 - 0.1);
      const dir = nT.clone().addScaledVector(u, 0.6).add(V3(0, -0.4, 0)).add(V3(r.jit(.6), r.jit(.6), r.jit(.6))).normalize();
      const col = leafTone(tone, r, occ), s = scale * r.range(.72, 1.28);
      avg.add(col, occ);
      S.leaves.add(p, nrm, dir, col, P.leaf[0] * s, P.leaf[1] * s * r.range(.85, 1.15), T, occ, r(), { facing: r.range(.25, .7), bulge: -r.range(.2, .45) });
    }
    const n = nC.clone().multiplyScalar(0.8).addScaledVector(UP, 0.15).normalize();
    clusters.push({ c: c.clone(), r: cr * 1.05, n, col: avg.col(), occ: avg.occ(), kind: 'leaf' });
  }
  midFrom(S, clusters, T, r);
  farFrom(S, clusters, T, r, P.far || 8, cc);
  return { clusters: clusters.length, crown: { c: cc, r: rr } };
}

// 杉: a straight (sometimes leaning) trunk; whorls of branches that rise, then droop, shorter upward;
// from every branch hang sprays of needles, yellow-green at their tips. Individuals differ in height,
// lean, where the crown starts (windbreak trees are pruned high), missing and broken tiers, width, tone.
const SUGI_TONES = [['#365538', '#3d5d3c', '#324f34'], ['#3d5c37', '#44643c', '#395634'], ['#325139', '#385a42', '#2f4c37'], ['#415e34', '#486638', '#3c5831']];
function sugi(W, S, r, base, I, T) {
  const H = I.h, bark = C(r() < .5 ? '#6e4a36' : '#7a5440');
  const lean = V3(I.lean[0], 1, I.lean[1]).normalize();
  const trunk = growLimb(r, base.clone().add(V3(0, -0.25, 0)), lean, H, I.girth, 0.035, 12, { trop: 0.0, wander: 0.01 });
  W.tube(trunk.pts, trunk.rad, [[0, 10], [1, 7], [2, 5]], bark, T, 0, { flare: 0.75, dark: 0.3, step: 3 });
  roots(W, r, base, I.girth, 4, bark, T, 0);
  const h0 = H * I.crown, Rm = H * I.width, tones = SUGI_TONES[I.tone].map(C), brown = C('#6a5434');
  const clusters = []; let az = r() * 6.28;
  for (let y = h0; y < H - 0.4; ) {
    const t = (y - h0) / (H - h0);
    const gap = t < 0.3 ? r.range(.6, .85) : r.range(.34, .48);        // the lower third is open: the trunk shows between tiers
    const skip = r() < I.missing * (t < 0.6 ? 1.4 : 0.6);
    if (!skip) {
      const R = Rm * Math.pow(1 - t, 0.8) * (t < 0.08 ? 0.7 + 3.7 * t : 1) * (1 + I.ragged * r.jit(1)) + 0.3, nb = t > .85 ? 2 : r() < .5 ? 3 : 4;
      const tone = tones[Math.floor(r() * tones.length)];
      for (let b = 0; b < nb; b++) {
        az += 2.39996 + r.jit(.5);
        if (I.side && Math.cos(az - I.side) < -0.4 && r() < 0.7) continue;    // one side thinned (wind, a neighbour)
        const at = pointAt(trunk, (y + 0.25) / H), out = V3(Math.cos(az), 0, Math.sin(az)), len = R * r.range(.75, 1.1);
        const L = growLimb(r, at.p, out.clone().add(V3(0, 0.45 - t * 0.25, 0)), len, 0.045 * (1 - t * .7) + 0.012, 0.012, 3, { trop: 0, wander: 0.05, droop: 0.65 });
        W.tube(L.pts, L.rad, t < 0.75 ? [[0, 4], [1, 3]] : [[0, 3]], bark, T, 0, { phase: r() * 6 });
        for (let s = 0.3; s <= 1.0; s += r.range(.2, .3)) {
          const a = pointAt(L, s), c = a.p.clone().add(V3(0, -0.06, 0)), m = Math.round((9 + 9 * (1 - t)) * r.range(.8, 1.2)), avg = new Avg();
          const radial = V3(c.x - base.x, 0, c.z - base.z); const rad = radial.length(); radial.normalize();
          const nC = radial.clone().add(V3(0, 0.55 + 0.3 * t, 0)).normalize();
          for (let i = 0; i < m; i++) {
            const side = perp(a.d, r() * 6.283).multiplyScalar(r.range(.08, .22)), p = c.clone().add(side).add(V3(0, r.range(-.05, .1), 0));
            const occ = clamp((1 - rad / (R + .2)) * 0.8 + (i < m * 0.3 ? 0.18 : 0) - 0.05 + r.jit(.08));
            const up = r() < 0.3;                                             // a third lie out along the top of the branch: the tiers read as layers
            const dir = up ? a.d.clone().add(V3(0, 0.15, 0)).add(V3(r.jit(.5), 0, r.jit(.5))).normalize()
              : radial.clone().multiplyScalar(r.range(.25, .6)).add(V3(0, -1, 0)).addScaledVector(a.d, 0.3).add(V3(r.jit(.3), 0, r.jit(.3))).normalize();
            const nrm = nC.clone().multiplyScalar(0.8).addScaledVector(side.normalize(), 0.25).addScaledVector(UP, 0.2).normalize();
            const col = leafTone(tone, r, occ * 0.9, 0.08).lerp(brown, occ * 0.3 * r());
            avg.add(col, occ);
            const len = r.range(.5, .8) * (1 - t * 0.25);
            S.sprays.add(p.addScaledVector(dir, len * 0.42), nrm, dir, col, len, r.range(.2, .28), T, occ, r(), { facing: r.range(.15, .45), bulge: -0.3, tip: r.range(.4, .9) });
          }
          clusters.push({ c: c.clone().add(V3(0, -0.22, 0)), r: 0.38 + 0.12 * (1 - t), n: nC, col: avg.col(), occ: avg.occ(), kind: 'spray' });
        }
      }
    }
    y += gap;
  }
  // the leader: upright sprays, or a broken top
  const top = trunk.pts[trunk.pts.length - 1], avgT = new Avg();
  if (!I.broken) for (let i = 0; i < 16; i++) {
    const p = top.clone().add(V3(r.jit(.14), -r() * 0.9, r.jit(.14))), radial = V3(p.x - base.x + 1e-3, 0, p.z - base.z).normalize(), col = leafTone(tones[1], r, 0.05);
    avgT.add(col, .05);
    S.sprays.add(p, radial.clone().add(V3(0, 1, 0)).normalize(), V3(r.jit(.35), 1, r.jit(.35)).normalize(), col, r.range(.35, .55), .17, T, 0.05, r(), { facing: .3, bulge: -.3, tip: 1 });
  }
  if (!I.broken) clusters.push({ c: top.clone().add(V3(0, -0.35, 0)), r: 0.35, n: UP.clone(), col: avgT.col(), occ: .05, kind: 'spray' });
  midFrom(S, clusters, T, r);
  farFrom(S, clusters, T, r, Math.max(5, Math.round((H - h0) / 1.2)), base.clone().add(V3(0, (h0 + H) / 2, 0)));
  return { clusters: clusters.length };
}

// 松 (garden-trained black pine): a leaning, kinked trunk; near-horizontal branches that each end in a
// flat cloud pad of needle tufts, lit on top and dark beneath.
function pine(W, S, r, base, P, T) {
  const H = P.h, bark = C('#4d4038'), lean = V3(P.lean[0], 0, P.lean[1]);
  const pts = [], rad = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10, s = Math.sin(t * Math.PI * 1.15) * 0.55 + t * 0.9;
    pts.push(base.clone().add(V3(0, -0.2 + t * H * 0.92, 0)).addScaledVector(lean, s * P.bend).add(V3(Math.sin(t * 7.1) * 0.06, 0, Math.cos(t * 5.3) * 0.06))); rad.push(P.r0 * (1 - t * 0.72)); }
  const trunk = { pts, rad };
  W.tube(pts, rad, [[0, 10], [1, 7], [2, 5]], bark, T, 1, { flare: 0.55, dark: 0.2, step: 2 });
  roots(W, r, base, P.r0, 3, bark, T, 1);
  const tone = [C('#2f4c2c'), C('#35542f'), C('#3d5932')], tip = C('#6d8a45'), clusters = [];
  const pad = (c, rx, ry, rz, yaw) => {
    const cnt = Math.round(P.dens * rx * rz * 3.2), q = new THREE.Quaternion().setFromAxisAngle(UP, yaw), qi = q.clone().invert(), tn = tone[Math.floor(r() * 3)], avg = new Avg();
    for (let i = 0; i < cnt; i++) {
      const u = randDir(r, -0.45, 1);
      const l = V3(u.x * rx, u.y * ry, u.z * rz).multiplyScalar(0.55 + 0.45 * Math.sqrt(r())).applyQuaternion(q), p = c.clone().add(l);
      const loc = l.clone().applyQuaternion(qi), nT = V3(loc.x / (rx * rx), loc.y / (ry * ry), loc.z / (rz * rz)).applyQuaternion(q).normalize();
      const nrm = nT.addScaledVector(UP, 0.35).normalize();
      const occ = clamp(clamp(-u.y) * 0.85 + (1 - l.length() / Math.max(rx, rz)) * 0.25);
      const dir = UP.clone().multiplyScalar(0.8).addScaledVector(nrm, 0.6).add(V3(r.jit(.4), 0, r.jit(.4))).normalize();
      const col = leafTone(tn, r, occ).lerp(tip, (1 - occ) * clamp(u.y) * 0.22 * r());
      avg.add(col, occ);
      S.tufts.add(p, nrm, dir, col, r.range(.17, .24), r.range(.2, .27), T, occ, r(), { facing: .2, tip: .3 });
    }
    clusters.push({ c: c.clone().add(V3(0, ry * 0.2, 0)), r: Math.max(rx, rz), ry, n: UP.clone().multiplyScalar(0.9).addScaledVector(c.clone().sub(base).setY(0).normalize(), 0.3).normalize(), col: avg.col(), occ: avg.occ() * 0.8, kind: 'pad' });
  };
  for (const b of P.branches) { // [height t on trunk, azimuth, length, rise, pad size]
    const at = pointAt(trunk, b[0]), out = V3(Math.cos(b[1]), 0, Math.sin(b[1]));
    const L = growLimb(r, at.p, out.clone().add(V3(0, -0.15, 0)), b[2], at.r * 0.55, 0.035, 4, { trop: b[3], wander: 0.18 });
    W.tube(L.pts, L.rad, [[0, 6], [1, 4], [2, 3]], bark, T, 1, { phase: r() * 6, step: 2 });
    const e = L.pts[L.pts.length - 1];
    pad(e.clone().add(V3(0, 0.16, 0)), b[4] * r.range(.9, 1.1), 0.3 * b[4] + 0.08, b[4] * r.range(.7, .9), b[1] + r.jit(.4));
    if (b[2] > 1.2) { const m = pointAt(L, 0.55), side = perp(L.dir, r() < .5 ? 0.6 : -0.6); side.y = 0; side.normalize();
      const L2 = growLimb(r, m.p, side.add(V3(0, 0.1, 0)), b[2] * 0.42, m.r * 0.7, 0.025, 3, { trop: 0.2, wander: 0.15 });
      W.tube(L2.pts, L2.rad, [[0, 5], [1, 3]], bark, T, 1); const e2 = L2.pts[3]; pad(e2.clone().add(V3(0, 0.12, 0)), b[4] * 0.6, 0.18 * b[4] + 0.07, b[4] * 0.5, r() * 6); }
  }
  const top = pts[pts.length - 1];
  pad(top.clone().add(V3(0, 0.15, 0)), P.top, P.top * 0.5, P.top * 0.85, r() * 6);
  midFrom(S, clusters, T, r);
  // far: one card per pad
  for (const k of clusters) S.clump.add(k.c.clone().add(V3(0, k.ry * 0.3, 0)), k.n, UP, k.col, k.ry * 2.8 + 0.2, k.r * 2.1, T, k.occ, r(), { bulge: 0.5, tier: 2 });
  return { clusters: clusters.length };
}

// clipped shrubs (生垣, 刈込み): leaves on the surface of a rounded box, normals from its SDF
function sdRoundBox(p, b, rr) { const q = V3(Math.abs(p.x) - b.x + rr, Math.abs(p.y) - b.y + rr, Math.abs(p.z) - b.z + rr);
  return V3(Math.max(q.x, 0), Math.max(q.y, 0), Math.max(q.z, 0)).length() + Math.min(Math.max(q.x, q.y, q.z), 0) - rr; }
function clipped(S, r, c, half, rr, P, T) {
  const tone = P.tones.map(C);
  const sdf = p => sdRoundBox(p, half, rr), grad = p => { const e = 2e-3; return V3(sdf(p.clone().add(V3(e, 0, 0))) - sdf(p.clone().add(V3(-e, 0, 0))), sdf(p.clone().add(V3(0, e, 0))) - sdf(p.clone().add(V3(0, -e, 0))), sdf(p.clone().add(V3(0, 0, e))) - sdf(p.clone().add(V3(0, 0, -e)))).normalize(); };
  const onSurface = (pick) => { // a point on the box surface (faces weighted by area), pushed to the rounded surface
    const area = 4 * (half.x * half.y + half.z * half.y) + 4 * half.x * half.z;
    const p = V3(r.jit(half.x), r.jit(half.y), r.jit(half.z)), ax = r() * area;
    if (ax < 4 * half.x * half.z) p.y = r() < 0.92 ? half.y : -half.y; else if (ax < 4 * half.x * half.z + 4 * half.x * half.y) p.z = r() < .5 ? half.z : -half.z; else p.x = r() < .5 ? half.x : -half.x;
    const g = grad(p); p.addScaledVector(g, -sdf(p) + pick); return { p, g };
  };
  const area = 4 * (half.x * half.y + half.z * half.y) + 4 * half.x * half.z, n = Math.round(area * P.dens);
  const avg = new Avg();
  for (let i = 0; i < n; i++) {
    const { p, g } = onSurface(r.range(-0.06, 0.035));
    if (p.y < -half.y + 0.01 && r() < 0.8) continue;
    const nrm = g.clone().addScaledVector(UP, 0.15).normalize(), h = (p.y + half.y) / (2 * half.y);
    const occ = clamp((1 - h) * 0.5 + clamp(-g.y) * 0.5 + (p.y < -half.y + 0.25 ? 0.25 : 0));
    const col = leafTone(tone[Math.floor(r() * tone.length)], r, occ, 0.09); avg.add(col, occ);
    S.leaves.add(p.add(c), nrm, V3(r.jit(1), r.jit(1) + 0.3, r.jit(1)).normalize(), col, P.leaf[0] * r.range(.8, 1.2), P.leaf[1] * r.range(.8, 1.2), T, occ, r(), { facing: r.range(.2, .6), bulge: -.3 });
  }
  // mid / far: clumps over the surface, ~0.5 m apart
  const m = Math.max(4, Math.round(area * 3.2));
  for (let i = 0; i < m; i++) {
    const { p, g } = onSurface(-0.12); if (p.y < -half.y + 0.05) { i--; continue; }
    const occ = clamp((1 - (p.y + half.y) / (2 * half.y)) * 0.5 + clamp(-g.y) * 0.5), col = avg.col().multiplyScalar((1 - occ * 0.5) / Math.max(.2, 1 - avg.occ() * .5));
    for (const tier of [1, 2]) S.clump.add(p.clone().add(c), g.clone().addScaledVector(UP, .15).normalize(), V3(r.jit(1), 0.5, r.jit(1)).normalize(), col, 0.62, 0.62, T, occ, r(), { bulge: 0.45, tier });
  }
}

// 紫陽花: a mound of large leaves with flower heads made of florets
function hydrangea(S, r, base, hue, T) {
  const R = r.range(.55, .7), Hh = r.range(.75, .95), green = [C('#36572c'), C('#3f6232'), C('#2f4f2a')];
  const c = base.clone().add(V3(0, Hh * 0.35, 0)), avg = new Avg();
  for (let i = 0; i < 300; i++) {
    const u = randDir(r, -0.3, 1);
    const p = c.clone().add(V3(u.x * R, u.y * Hh * 0.65, u.z * R).multiplyScalar(0.6 + 0.4 * Math.sqrt(r())));
    if (p.y < base.y + 0.05) continue;
    const nrm = V3(u.x / R, u.y / (Hh * .65), u.z / R).normalize().addScaledVector(UP, 0.2).normalize(), occ = clamp(clamp(-u.y) * 0.6 + (1 - (p.y - base.y) / Hh) * 0.35);
    const col = leafTone(green[i % 3], r, occ); avg.add(col, occ);
    S.leaves.add(p, nrm, V3(u.x, u.y * 0.3 + 0.2, u.z).add(V3(r.jit(.5), r.jit(.5), r.jit(.5))).normalize(), col, r.range(.2, .27), r.range(.14, .19), T, occ, r(), { facing: r.range(.3, .7), bulge: -.35 });
  }
  const hc = C(hue), pale = C('#d9d4e6');
  for (let k = 0; k < 7; k++) { const u = randDir(r, 0, 1), p = c.clone().add(V3(u.x * R * .7, u.y * Hh * .5, u.z * R * .7));
    for (const tier of [1, 2]) S.clump.add(p, u.clone().addScaledVector(UP, .3).normalize(), UP, avg.col(), 0.55, 0.55, T, avg.occ(), r(), { bulge: 0.5, tier }); }
  for (let h = 0; h < 9; h++) {
    const a = r() * 6.283, e = r.range(0.1, 1.15), hcen = c.clone().add(V3(Math.sin(e) * Math.cos(a) * R * 0.95, Math.cos(e) * Hh * 0.62, Math.sin(e) * Math.sin(a) * R * 0.95));
    const hr = r.range(.11, .15), mx = r() * 0.4, nH = V3(Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a));
    for (let i = 0; i < 30; i++) {
      const u = randDir(r, -0.2, 1);
      const p = hcen.clone().addScaledVector(u, hr * (0.8 + 0.2 * r())), nrm = u.clone().multiplyScalar(0.6).addScaledVector(nH, 0.5).normalize();
      const occ = clamp(clamp(-u.y) * 0.5);
      S.florets.add(p, nrm, u.clone().add(V3(r.jit(1), r.jit(1), r.jit(1))).normalize(), leafTone(hc.clone().lerp(pale, mx + r() * 0.15), r, occ * 0.8, 0.05), r.range(.075, .095), r.range(.075, .095), T, occ, r());
    }
    for (const tier of [1, 2]) S.clump.add(hcen, nH, UP, hc.clone().lerp(pale, mx + .07), hr * 2.3, hr * 2.3, T, 0.1, r(), { bulge: 0.5, tier });
  }
}

// ---------- species table ----------
const SPECIES = {
  keyaki: { h: 9.5, trunk: 2.1, r0: 0.3, flare: 0.9, lean: [0.02, 0.0], kind: 0, bark: '#7b6e60', kids: [5, 3, 3], from: [0, .35, .3], spread: [0.55, 0.6, 0.7], len: [4.2, 2.2, 1.3], trop: [0.06, 0.04, 0.03], droop: [0, 0.1, 0.2], wander: 0.12,
    cr: 1.15, dens: 120, leaf: [0.3, 0.17], tones: ['#5b8a3a', '#6a9440', '#557f37', '#64873b'], far: 9 },
  cherry: { h: 6.5, trunk: 1.5, r0: 0.25, flare: 0.6, lean: [0.08, -0.05], kind: 2, bark: '#4e3a35', kids: [4, 3, 3], from: [0, .35, .3], spread: [1.05, 0.6, 0.7], len: [3.8, 2.0, 1.1], trop: [0.0, 0.0, 0.02], droop: [0.25, 0.3, 0.3], wander: 0.14,
    cr: 1.05, dens: 135, leaf: [0.3, 0.17], tones: ['#5f8a34', '#6b9038', '#58802f'], far: 8 },
  kaki: { h: 5.4, trunk: 1.0, r0: 0.2, flare: 0.5, lean: [-0.1, 0.06], kind: 1, bark: '#4a4038', kids: [3, 3, 2], from: [0, .3, .35], spread: [0.75, 0.75, 0.7], len: [2.4, 1.6, 1.0], trop: [0.05, 0.02, 0.0], droop: [0.1, 0.25, 0.3], wander: 0.24,
    cr: 1.05, dens: 95, leaf: [0.36, 0.22], tones: ['#3f6a2c', '#4a7330', '#3a612a', '#5d7a2c'], far: 6 },
};
// sugi individuals: height, girth, crown start (share of height), width (share of height), lean, missing-tier rate, ragged outline, broken top, thinned side, tone
const SUGI_KINDS = [
  { crown: .42, width: .13, missing: .12, ragged: .18 },   // windbreak: pruned high, narrow
  { crown: .3, width: .16, missing: .06, ragged: .12 },    // full, older
  { crown: .5, width: .12, missing: .2, ragged: .25 },     // thin, gappy, wind-worn
  { crown: .36, width: .15, missing: .1, ragged: .2 },     // middling, one side thinned
];
function sugiIndividual(r, h, k) {
  const K = SUGI_KINDS[k % 4];
  return { h, girth: 0.26 * h / 13 * r.range(.85, 1.15), crown: K.crown * r.range(.9, 1.1), width: K.width * r.range(.9, 1.1), lean: [r.jit(.05) + (k === 2 ? .05 : 0), r.jit(.05)],
    missing: K.missing, ragged: K.ragged, broken: k === 2 && r() < .6, side: k === 3 ? r() * 6.283 : 0, tone: (k + Math.floor(r() * 2)) % 4 };
}

// plate trees (their spots also thin the grass round their feet, yard.js)
export const TREE_SPOTS = [{ x: -14.2, z: -3.2, r: 0.45, cr: 5.0 }, { x: 15.0, z: 11.4, r: 0.32, cr: 3.4 }, { x: 14.8, z: -10.2, r: 0.38, cr: 4.6 }, { x: 0.1, z: 12.7, r: 0.3, cr: 2.2 }];
const SUGI_PLATE = [[-17.6, -17.2, 13.5], [-14.4, -18.1, 15.5], [-11.2, -17.0, 12.8], [-8.0, -18.2, 14.6], [-4.6, -17.4, 12.2], [-1.2, -18.1, 14.0], [2.4, -17.3, 11.8], [5.6, -18.2, 12.6],
  [-18.3, -13.6, 12.5], [-17.9, -9.8, 11.4], [-18.4, -6.4, 10.2], [-16.0, -15.2, 9.6], [-9.6, -15.6, 9.0], [-2.9, -15.5, 8.6], [4.0, -15.8, 8.2], [-15.8, -11.6, 8.8]];
for (const [x, z] of SUGI_PLATE) TREE_SPOTS.push({ x, z, r: 0.3, cr: 2.2 });

// farmsteads on the plain: [x, z, near form?]; each a windbreak of sugi on its north and west sides and a yard tree
export const FARMS = [[-46, -44, true], [44, -46, true], [-75, -48, false], [62, -82, false], [95, 42, false], [-58, 78, false], [20, 112, false], [-122, 10, false], [135, -12, false], [-25, -108, false], [-150, -70, false], [160, 80, false]];

export function buildTrees(field, seed, { farms = FARMS } = {}) {
  const r = rng(seed), H = (x, z) => (Math.abs(x) < 20 && Math.abs(z) < 20 ? field.height(x, z) : -0.1), at = (x, z) => V3(x, H(x, z), z);
  const W = new Wood();
  const S = { leaves: new Cards('leaves', leafShape()), sprays: new Cards('sprays', sprayShape()), tufts: new Cards('tufts', tuftShape()), florets: new Cards('florets', floretShape()),
    clump: new Cards('clumps', clumpShape()), sprayClump: new Cards('sprayClumps', sprayClumpShape()) };
  const all = Object.values(S), report = [];
  const tierCount = () => [0, 1, 2].map(t => ({ cards: all.reduce((a, L) => a + L.byTier[t], 0), tris: all.reduce((a, L) => a + L.byTier[t] * shapeTris(L.shape), 0) + W.tris[t] }));
  const note = (name, n, fn) => { const a = tierCount(); fn(); const b = tierCount();
    report.push({ name, n, tiers: b.map((x, i) => ({ cards: Math.round((x.cards - a[i].cards) / n), tris: Math.round((x.tris - a[i].tris) / n) })) }); };
  const Tree = (base, h, noNear = false, flutter = 1) => ({ x: base.x, z: base.z, noNear, tw: [base.y, h, r() * 6.28, flutter] });

  note('欅 keyaki', 1, () => { const b = at(-14.2, -3.2); broadleaf(W, S, r, b, SPECIES.keyaki, Tree(b, 9.5)); });
  note('柿 kaki', 1, () => { const b = at(15.0, 11.4); broadleaf(W, S, r, b, SPECIES.kaki, Tree(b, 5.4)); });
  note('桜 cherry', 1, () => { const b = at(14.8, -10.2); broadleaf(W, S, r, b, SPECIES.cherry, Tree(b, 6.5)); });
  note('松 pine', 1, () => { const b = at(0.1, 12.7); pine(W, S, r, b, { h: 4.4, r0: 0.17, lean: [0.55, 0.45], bend: 1.7, dens: 150, top: 0.75,
    branches: [[0.32, 0.9, 2.0, 0.08, 0.95], [0.42, 3.6, 1.5, 0.12, 0.8], [0.55, 0.1, 1.7, 0.1, 0.85], [0.62, 2.4, 1.2, 0.15, 0.7], [0.72, 5.2, 1.1, 0.12, 0.65], [0.8, 1.4, 1.0, 0.16, 0.6], [0.9, 4.0, 0.7, 0.2, 0.5]] }, Tree(b, 4.4, false, 0.45)); });
  note('杉 sugi (院内)', SUGI_PLATE.length, () => SUGI_PLATE.forEach(([x, z, h], i) => { const b = at(x, z); sugi(W, S, r, b, sugiIndividual(r, h, i), Tree(b, h, false, 0.7)); }));
  const shrubT = (b, h) => Tree(b, h, false, 0.35);
  note('生垣 hedge', 1, () => { const b = at(-8.95, 8.6); clipped(S, r, b.clone().add(V3(0, 0.62, 0)), V3(0.42, 0.62, 5.0), 0.22, { dens: 120, leaf: [0.17, 0.11], tones: ['#34552a', '#3b5d2e', '#2f4d27'] }, shrubT(b, 1.3)); });
  note('刈込み azalea', 2, () => { for (const [x, z, hx, hy, hz, rr] of [[-6.0, 6.0, .55, .36, .45, .3], [-3.3, 7.2, .42, .3, .4, .27]]) { const b = at(x, z);
    clipped(S, r, b.clone().add(V3(0, hy, 0)), V3(hx, hy, hz), rr, { dens: 150, leaf: [0.13, 0.085], tones: ['#3e5f2c', '#466833'] }, shrubT(b, hy * 2)); } });
  note('紫陽花 hydrangea', 5, () => { for (const [x, z, hue] of [[-9.9, 1.3, '#7f8fc9'], [-10.6, -0.6, '#9a86c4'], [-7.6, 13.0, '#8aa0d2'], [5.6, 13.5, '#b48fbf'], [12.4, 1.6, '#7f8fc9']]) { const b = at(x, z); hydrangea(S, r, b, hue, Tree(b, 1.0, false, 0.6)); } });

  // the farmsteads of the plain
  const farmTrees = { near: 0, far: 0 };
  for (const [fx, fz, near] of farms) {
    const rows = [];
    for (let i = 0; i < 8; i++) rows.push([fx - 13 + i * 3.4 + r.jit(.6), fz - 11 + r.jit(.8)]);
    for (let i = 0; i < 4; i++) rows.push([fx - 15 + r.jit(.6), fz - 7 + i * 3.6 + r.jit(.6)]);
    note(near ? '农家 sugi (近)' : '农家 sugi (远, 无近景)', rows.length, () => rows.forEach(([x, z], i) => { const h = r.range(10, 16), b = at(x, z);
      sugi(W, S, r, b, sugiIndividual(r, h, (i * 3 + (fx | 0)) & 3), Tree(b, h, !near, 0.7)); }));
    const sp = r() < .5 ? 'keyaki' : r() < .5 ? 'kaki' : 'cherry', b = at(fx - 6 + r.jit(2), fz + 7 + r.jit(1.5));
    note(near ? '农家 ' + sp + ' (近)' : '农家 ' + sp + ' (远)', 1, () => broadleaf(W, S, r, b, SPECIES[sp], Tree(b, SPECIES[sp].h, !near)));
    farmTrees[near ? 'near' : 'far'] += rows.length + 1;
  }

  const mat = leafMaterial(), depth = leafDepthMaterial();
  const group = new THREE.Group(); group.name = 'trees';
  const totals = { wood: W.tris.slice(), cards: all.map(L => [L.name, L.byTier.slice(), shapeTris(L.shape)]), farmTrees };
  group.add(W.mesh(), ...all.map(L => L.mesh(mat, depth)));
  return { group, report, totals, material: mat };
}

// The same trees for another scene (js/scenes/niigata-town.js): a list of { x, y, z, h, kind } laid with the rules,
// cards, tiers and materials above. kind: 'keyaki' | 'cherry' | 'kaki' | 'maple' | 'willow' | 'pine' | 'sugi'. A pine is
// the garden pine's spreading form (横に張る枝ぶり) grown to its height; maple and willow are the keyaki's and the
// cherry's rules with their own habit and leaf. sphere: what the set is culled by.
const MORE_SPECIES = {
  maple: { ...SPECIES.kaki, h: 7, trunk: 1.3, r0: 0.2, spread: [0.9, 0.8, 0.75], len: [3.0, 1.9, 1.1], droop: [0.05, 0.15, 0.2], dens: 150, leaf: [0.2, 0.17], tones: ['#5d8a3c', '#6b9443', '#4f7d36', '#73993f'], bark: '#6a5d52' },
  willow: { ...SPECIES.cherry, h: 7.5, trunk: 2.4, r0: 0.22, spread: [0.6, 0.75, 0.9], len: [2.6, 2.2, 1.8], droop: [0.35, 0.75, 1.0], dens: 150, leaf: [0.26, 0.07], tones: ['#7d9c4c', '#88a654', '#739247'], bark: '#5c5248' },
};
export function buildTreeSet(list, seed, { sphere = null } = {}) {
  const r = rng(seed), W = new Wood();
  const S = { leaves: new Cards('leaves', leafShape()), sprays: new Cards('sprays', sprayShape()), tufts: new Cards('tufts', tuftShape()), florets: new Cards('florets', floretShape()),
    clump: new Cards('clumps', clumpShape()), sprayClump: new Cards('sprayClumps', sprayClumpShape()) };
  let noNear = false; // (a tree the camera cannot come near may leave out its leaf-by-leaf tier: t.noNear)
  const Tree = (base, h, flutter = 1) => ({ x: base.x, z: base.z, noNear, tw: [base.y, h, r() * 6.28, flutter] });
  list.forEach((t, i) => { const b = V3(t.x, t.y, t.z); noNear = !!t.noNear;
    if (t.kind === 'pine') { const k = t.h / 4.4, kl = Math.pow(k, .78), a = r() * 6.28, up = k > 1.6 ? .22 : 0; // (a tall pine carries its crown higher on a barer trunk)
      pine(W, S, r, b, { h: t.h, r0: 0.17 * Math.pow(k, .85), lean: [Math.cos(a) * .55, Math.sin(a) * .55], bend: 1.7 * Math.pow(k, .6) * r.range(.5, 1.1), dens: 150 / Math.pow(k, .55), top: 0.75 * kl,
        branches: [[0.32, 0.9, 2.0, 0.08, 0.95], [0.42, 3.6, 1.5, 0.12, 0.8], [0.55, 0.1, 1.7, 0.1, 0.85], [0.62, 2.4, 1.2, 0.15, 0.7], [0.72, 5.2, 1.1, 0.12, 0.65], [0.8, 1.4, 1.0, 0.16, 0.6], [0.9, 4.0, 0.7, 0.2, 0.5]]
          .map(([f, az, len, rise, size]) => [Math.min(.95, f + up * (1 - f) / .68 * .68), az + a + r.jit(.5), len * kl * r.range(.85, 1.2), rise, size * kl]) }, Tree(b, t.h, 0.45)); }
    else if (t.kind === 'sugi') sugi(W, S, r, b, sugiIndividual(r, t.h, i), Tree(b, t.h, 0.7));
    else { const sp = SPECIES[t.kind] || MORE_SPECIES[t.kind] || SPECIES.keyaki, k = t.h / sp.h;
      broadleaf(W, S, r, b, { ...sp, h: t.h, trunk: sp.trunk * k, r0: sp.r0 * k, flare: sp.flare * k, len: sp.len.map(l => l * k), cr: sp.cr * Math.pow(k, .5) }, Tree(b, t.h)); } });
  const mat = leafMaterial(), depth = leafDepthMaterial(), group = new THREE.Group(); group.name = 'trees';
  group.add(W.mesh(), ...Object.values(S).filter(L => L.n).map(L => { const m = L.mesh(mat, depth); m.userData.deciduous = L.name === 'leaves' || L.name === 'clumps' || L.name === 'florets'; return m; }));
  if (sphere) for (const m of group.children) { m.geometry.boundingSphere = sphere; m.frustumCulled = true; }
  return { group, material: mat, depth };
}
