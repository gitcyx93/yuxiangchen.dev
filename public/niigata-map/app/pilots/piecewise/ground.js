// The ground round the houses, to the same grain as the houses. Nothing here is a flat picture:
// the drip line under the eaves is a trench of loose pebbles held by a row of edging stones, weeds
// and moss are single plants set where nobody walks, fallen leaves lie one by one, and the earth
// itself changes material by use (trodden, gravelled, damp, mossy) with borders that break up into
// grains instead of a blurred line.
import * as THREE from 'three';
import { rng, vary, mix, STONES } from './pieces.js';
import { PAL } from './house.js';
import { SIZE, HALF, LAYOUT } from './yard.js';
import { TREE_SPOTS } from './trees.js';
import { pebbleGeometry, mossGeometry, plantKinds, leafGeometry } from '../../../js/ground-kit.js'; // (the same small things the map's close-up ground is laid with)

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash2(xi, yi) * (1 - u) + hash2(xi + 1, yi) * u) * (1 - v) + (hash2(xi, yi + 1) * (1 - u) + hash2(xi + 1, yi + 1) * u) * v; }
const fbm = (x, y) => vnoise(x, y) * .55 + vnoise(x * 2.1 + 9.2, y * 2.1 + 3.7) * .3 + vnoise(x * 4.3 + 1.7, y * 4.3 + 8.1) * .15;
const sdRect = (x, z, c) => { const dx = Math.abs(x - c.x) - c.hw, dz = Math.abs(z - c.z) - c.hd; return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0); };
const sdSeg = (x, z, s) => { const bx = s[2] - s[0], bz = s[3] - s[1], t = clamp(((x - s[0]) * bx + (z - s[1]) * bz) / (bx * bx + bz * bz)); return Math.hypot(x - s[0] - bx * t, z - s[1] - bz * t); };

// What the roofs do to the ground. Each eave drops its water on one line: [x0, z0, x1, z1, outward x, outward z].
// roofs: the plan of each roof (the dry ground under it), walls: the plan of the walls.
export function sitePlan() {
  const L = LAYOUT, h = { x: L.house.x, z: L.house.z, hw: 5.46, hd: 3.64 }, k = { x: L.kura.x, z: L.kura.z, hw: 1.82, hd: 2.73 };
  const hx0 = h.x - h.hw - 0.7, hx1 = h.x + h.hw + 0.7, zs = h.z + h.hd + 0.9, zn = h.z - h.hd - 0.9, ex0 = h.x - h.hw + 1.62, ex1 = h.x - h.hw + 7.48, ez = h.z + h.hd + 1.82;
  const kz0 = k.z - k.hd - 0.4, kz1 = k.z + k.hd + 0.4, kxw = k.x - k.hw - 0.5, kxe = k.x + k.hw + 0.5;
  return {
    house: h, kura: k, walls: [h, k, { x: (ex0 + ex1) / 2, z: h.z + h.hd + 0.6, hw: (ex1 - ex0) / 2, hd: 0.6 }],
    roofs: [{ x: h.x, z: h.z, hw: h.hw + 0.7, hd: h.hd + 0.9 }, { x: (ex0 + ex1) / 2, z: (zs + ez) / 2, hw: (ex1 - ex0) / 2, hd: (ez - zs) / 2 + 0.05 }, { x: k.x, z: k.z, hw: k.hw + 0.5, hd: k.hd + 0.4 }],
    drips: [[hx0, zn, hx1, zn, 0, -1], [hx0, zs, ex0, zs, 0, 1], [ex0, ez, ex1, ez, 0, 1], [ex1, zs, hx1, zs, 0, 1], [kxw, kz0, kxw, kz1, -1, 0], [kxe, kz0, kxe, kz1, 1, 0]],
    door: { x: -0.78, z: h.z + h.hd }, kuraDoor: { x: k.x, z: k.z + k.hd },
    // 空地: the plot east of the storehouse where materials wait — lumber, sand, gravel, blocks
    lot: { x: 16.0, z: -0.4, hw: 2.7, hd: 3.6 },
    piles: [{ x: 15.1, z: -2.0, hw: 2.0, hd: 1.0 }, { x: 17.0, z: 1.5, hw: 1.0, hd: 0.85 }, { x: 14.9, z: 1.1, hw: 0.8, hd: 0.7 }, { x: 18.0, z: -0.85, hw: 0.75, hd: 0.3 }, { x: 18.05, z: -2.55, hw: 0.55, hd: 0.3 }],
    // puddles: [x, z, rx, rz] — the wheel ruts of the lane, the foot of the well, the lot
    puddles: [[-12.4, 16.22, 1.1, 0.3], [-4.6, 17.78, 1.5, 0.34], [5.2, 16.25, 0.8, 0.26], [14.6, 17.8, 1.3, 0.36], [16.4, 16.2, 0.6, 0.22], [5.7, 0.35, 0.42, 0.3], [15.2, 1.9, 0.75, 0.5]],
  };
}

// ---------- the wear field ----------
function makeWear(field, plan, sample) {
  const L = LAYOUT;
  return (x, z) => {
    const s = sample(x, z), n1 = fbm(x * 0.9 + 4.4, z * 0.9 + 1.2), n2 = vnoise(x * 3.1 + 2.2, z * 3.1 + 5.5);
    let dW = 1e9, dR = 1e9, dD = 1e9; for (const f of plan.walls) dW = Math.min(dW, sdRect(x, z, f)); for (const f of plan.roofs) dR = Math.min(dR, sdRect(x, z, f)); for (const d of plan.drips) dD = Math.min(dD, sdSeg(x, z, d));
    const gap = Math.min(sstep(0.55, 0.95, Math.hypot(x - plan.door.x, z - plan.door.z - 0.9)), sstep(0.5, 0.85, Math.abs(x - plan.kuraDoor.x) + (z > plan.kuraDoor.z ? 0 : 9)));
    let pile = 0; for (const f of plan.piles) pile = Math.max(pile, 1 - sstep(-0.05, 0.12, sdRect(x, z, f)));
    const drip = (1 - sstep(0.15, 0.25, dD)) * gap, apron = dW > 0 ? (1 - sstep(-0.12, 0.02, dR)) : 0;                      // 雨落ち trench, 犬走り under the eaves
    const sL = sdRect(x, z, plan.lot) + (n1 - .5) * 1.3, lot = 1 - sstep(-0.5, 0.5, sL);
    let pud = 0, wet = 0; for (const p of plan.puddles) { const d = Math.hypot((x - p[0]) / p[2], (z - p[1]) / p[3]) + (n2 - .5) * 0.25; pud = Math.max(pud, 1 - sstep(0.85, 1.0, d)); wet = Math.max(wet, 1 - sstep(0.9, 1.9, d)); }
    // damp and moss: the north side of each building, the foot of the fence, the well, the trunks
    const h = plan.house, k = plan.kura;
    let moss = 0;
    const north = (b, reach) => (x > b.x - b.hw - 1 && x < b.x + b.hw + 1 && z < b.z - b.hd + 0.1) ? 1 - sstep(0.2, reach, b.z - b.hd - z) : 0;
    moss = Math.max(moss, north(h, 3.0) * 0.95, north(k, 2.2) * 0.85);
    moss = Math.max(moss, (1 - sstep(0.75, 1.9, Math.hypot(x - L.well.x, z - L.well.z))) * 0.8);
    if (x > L.fence.x0 && x < L.fence.x1 && z < L.fence.z) moss = Math.max(moss, (1 - sstep(0.05, 0.7, L.fence.z - z)) * 0.6);
    for (const t of TREE_SPOTS) moss = Math.max(moss, (1 - sstep(t.r * 1.2, t.r * 1.2 + 1.3, Math.hypot(x - t.x, z - t.z))) * 0.75);
    moss *= 1 - s.path * 0.9; moss *= 1 - s.paddy; moss *= 1 - pud;
    const rut = s.road, gravel = Math.max(drip, rut * 0.55, lot * (0.25 + 0.5 * sstep(0.35, 0.65, n1)));
    const packed = Math.max(apron * (1 - drip), s.path, s.bare * 0.8, lot * 0.8, rut * 0.9);
    return { s, pile, gap, dW, dR, dD, drip, apron, lot, pud, wet: Math.max(wet, drip * moss * 0.5), moss, gravel, packed, n1, n2,
      clear: Math.max(drip, apron * 0.92, lot * 0.96 * sstep(0.12, 0.4, n1 + n2 * 0.3), pud, pile) };
  };
}

// ---------- the earth itself ----------
const GROUND_GLSL = /* glsl */`
uniform sampler2D uGMask, uGDens; uniform float uGOn, uGSize;
varying vec3 vGW;
float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }
float gf(vec2 p){ return gn(p) * .55 + gn(p * 2.13 + 7.1) * .3 + gn(p * 4.31 + 3.3) * .15; }
vec3 gvor(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 9., d2 = 9., id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), c = i + g; vec2 o = vec2(gh(c), gh(c + 19.19)); float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; id = gh(c + 7.7); } else if (d < d2) d2 = d; }
  return vec3(d1, d2 - d1, id); }
vec3 gS(float r, float g, float b){ return pow(vec3(r, g, b), vec3(2.2)); }
float gWet = 0., gHeight = 0., gBumpK = 0.;
void groundDetail(inout vec3 c){
  if (uGOn < .5) return;
  vec2 p = vGW.xz; vec4 m = texture2D(uGMask, p / uGSize + .5); float dens = texture2D(uGDens, p / uGSize + .5).g;
  float dist = length(cameraPosition - vGW), fine = 1. - smoothstep(7., 26., dist), mid = 1. - smoothstep(30., 90., dist);
  float n1 = gf(p * 1.3), n2 = gf(p * 5.7 + 11.), n3 = gn(p * 37.), n4 = gn(p * 90.);
  // which material lies here: every threshold rides on noise, so a border is a ragged scatter of grains and patches
  float packed = smoothstep(.36, .6, m.g + (n2 - .5) * .6 * mid);
  float gravel = smoothstep(.4, .58, m.r + ((n2 - .5) * .5 + (n3 - .5) * .3 * fine) * mid);
  float moss = smoothstep(.42, .6, m.b + ((n1 - .5) * .55 + (n2 - .5) * .45) * mid) * (1. - gravel * .55);
  float bare = clamp(1. - dens * 1.15, 0., 1.);
  // tamped earth (三和土): paler, with hairline cracks and the odd stone trodden flush
  vec3 earth = mix(gS(.56, .46, .33), gS(.66, .58, .44), n1) * (.9 + .2 * n2);
  c = mix(c, earth, packed * bare * .85);
  vec3 cr = gvor(p * 1.9 + n2 * .6); float crack = (1. - smoothstep(.0, .035, cr.y)) * packed * bare * smoothstep(.5, .72, n1) * fine;
  vec3 st = gvor(p * 11.); float stone = step(.82, st.z) * (1. - smoothstep(.16, .24, st.x)) * bare * (.35 + .65 * packed) * fine;
  c = mix(c, mix(gS(.55, .53, .49), gS(.72, .69, .63), gh(floor(p * 11.) + st.z)), stone * .9);
  c *= 1. - crack * .16;
  // loose gravel: each pebble its own grey, dark in the gaps
  vec3 gv = gvor(p * 21.), gv2 = gvor(p * 47. + 3.);
  float tone = gv.z; vec3 peb = mix(gS(.42, .41, .39), gS(.74, .71, .65), tone);
  peb = mix(peb, gS(.60, .50, .38), step(.78, gh(vec2(tone * 91., 3.)))); peb = mix(peb, gS(.45, .50, .55), step(.9, gh(vec2(tone * 57., 9.))));
  float gap = smoothstep(.0, .16, gv.y);
  vec3 gcol = mix(peb * mix(.38, 1.08, gap), peb * mix(.6, 1., smoothstep(0., .2, gv2.y)), 1. - fine);
  c = mix(c, gcol, gravel);
  // moss: a velvet skin, brighter on its humps
  float mh = gn(p * 14.) * .6 + n3 * .4;
  c = mix(c, mix(gS(.20, .30, .12), gS(.42, .52, .20), mh) * (.85 + .3 * n1), moss * (.55 + .45 * bare));
  // grain everywhere, so no stretch of ground is a smooth gradient
  c *= 1. + ((n3 - .5) * .22 + (n4 - .5) * .16) * fine * (1. - gravel) + (n2 - .5) * .12 * mid;
  gWet = m.a * (1. - moss * .5); c *= mix(1., .55, gWet);
  gHeight = (gap * .012 + (1. - smoothstep(.0, .3, gv.x)) * .006) * gravel + stone * (.24 - st.x) * .03 - crack * .004 + (n3 * .004 + n4 * .002) * (1. - gravel) + mh * .008 * moss;
  gBumpK = fine;
}
vec3 gPerturb(vec3 n, vec3 vp, float h){ vec3 sx = dFdx(vp), sy = dFdy(vp), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - grad); }
`;
function patchGround(mesh, U) {
  const m = mesh.material;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GROUND_GLSL)
      .replace('#include <map_fragment>', '#include <map_fragment>\ngroundDetail(diffuseColor.rgb);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .32, gWet * .8);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (gBumpK > 0.) normal = normalize(mix(normal, gPerturb(normal, -vViewPosition, gHeight * 1.6), gBumpK));');
  };
  m.customProgramCacheKey = () => 'pw-ground'; m.needsUpdate = true;
}

// ---------- instanced small things ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
class Batch {
  constructor(name, geometry, material, { cast = false } = {}) { Object.assign(this, { name, geometry, material, cast, m: [], c: [] }); }
  add(x, y, z, sx, sy, sz, ry, color, rx = 0, rz = 0) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
    for (let i = 0; i < 16; i++) this.m.push(_m.elements[i]);
    const c = color.isColor ? color : _c.set(color); this.c.push(c.r, c.g, c.b);
  }
  get n() { return this.c.length / 3; }
  build() { const n = this.n; if (!n) return null; const mesh = new THREE.InstancedMesh(this.geometry, this.material, n);
    mesh.instanceMatrix.array.set(this.m); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.c), 3);
    mesh.castShadow = this.cast; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = this.name; this.m = this.c = null; return mesh; }
}

function plantMaterial(U) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  float gph = instanceMatrix[3].x * .9 + instanceMatrix[3].z * .7, gb = position.y * position.y;
  transformed.xz += vec2(sin(uTime * 1.6 + gph), cos(uTime * 1.25 + gph * 1.3)) * gb * .07 + vec2(sin(uTime * 4.1 + gph * 3.)) * gb * .012;
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;'); };
  return m;
}

// ---------- build ----------
// P: the yard's piece batch (edging stones and stacked materials go in it, so call before P.build()).
export function buildGround(P, field, seed) {
  const r = rng(seed), plan = sitePlan(), wear = makeWear(field, plan, field.sample), H = field.height, L = LAYOUT;
  { const base = field.sample; field.sample = (x, z) => { const s = base(x, z); if (sdRect(x, z, plan.lot) < 1.5) for (const f of plan.piles) if (sdRect(x, z, f) < 0.1) s.dens = 0; return s; }; }   // nothing flowers through a stack of boards
  const U = { uTime: { value: 0 }, uGOn: { value: 1 }, uGSize: { value: SIZE }, uGMask: { value: null }, uGDens: { value: field.mask } };
  const group = new THREE.Group(); group.name = 'ground-detail';
  const count = {}, before = P.count();

  // 1. masks. The ground's own material mask, and the blade mask cleared where gravel, apron and water are.
  const M = field.mask.image.width, md = field.mask.image.data, orig = md.slice(), gd = new Uint8Array(M * M * 4);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const w = wear((i + .5) / M * SIZE - HALF, (j + .5) / M * SIZE - HALF), o = (j * M + i) * 4;
    gd[o] = w.gravel * 255; gd[o + 1] = w.packed * 255; gd[o + 2] = w.moss * 255; gd[o + 3] = w.wet * 255;
    md[o + 1] = md[o + 1] * (1 - w.clear); if (w.dW > 0.05 && w.dW < 0.9 && w.apron < 0.5) md[o] = Math.min(255, md[o] * (1 + 0.5 * (1 - sstep(0.1, 0.9, w.dW)))); }
  const cleared = md.slice(); field.mask.needsUpdate = true;
  const gmask = new THREE.DataTexture(gd, M, M, THREE.RGBAFormat); gmask.magFilter = gmask.minFilter = THREE.LinearFilter; gmask.needsUpdate = true; U.uGMask.value = gmask;
  patchGround(field.group.children[0], U);

  // 2. 雨落ち: a row of edging stones along each drip line, the trench between them and the wall side filled with pebbles
  const stoneC = () => r() < 0.3 ? mix(PAL.stone, PAL.stoneMoss, r.range(0.3, 0.7)) : vary(PAL.stone, r, 0.08);
  const at = (x, z, y = 0) => new THREE.Matrix4().setPosition(x, H(x, z) + y, z);
  for (const d of plan.drips) { const len = Math.hypot(d[2] - d[0], d[3] - d[1]), ux = (d[2] - d[0]) / len, uz = (d[3] - d[1]) / len, ang = Math.atan2(-uz, ux);
    for (const side of [1, -1]) { let t = -0.1; while (t < len + 0.1) { const w = r.range(0.16, 0.3), off = side > 0 ? 0.26 : -0.24, x = d[0] + ux * (t + w / 2) + d[4] * off, z = d[1] + uz * (t + w / 2) + d[5] * off;
      if ((side > 0 || r() < 0.3) && wear(x, z).gap > 0.6) P.put(r.pick(STONES), at(x, z), [r.jit(0.012), 0.0 + r.jit(0.01), r.jit(0.012)], [w, r.range(0.09, 0.13), r.range(0.11, 0.16)], stoneC(), [r.jit(0.06), ang + r.jit(0.12) + (r() < .5 ? Math.PI : 0), r.jit(0.06)]); t += w * 0.96; } }
    for (const cap of [0, 1]) { const x = (cap ? d[2] : d[0]) + ux * (cap ? 0.16 : -0.16), z = (cap ? d[3] : d[1]) + uz * (cap ? 0.16 : -0.16); P.put(r.pick(STONES), at(x, z), [0, 0.0, 0], [0.16, 0.11, 0.4], stoneC(), [0, ang, 0]); } }
  count['雨落缘石'] = P.count() - before;

  const pebA = new Batch('pebbleA', pebbleGeometry(seed + 1), new THREE.MeshStandardMaterial({ roughness: 0.9 })), pebB = new Batch('pebbleB', pebbleGeometry(seed + 2), pebA.material);
  const PEB = ['#8f8a80', '#a39c8e', '#6f6a63', '#b5ada0', '#9a9388', '#7d7870', '#c2bbae', '#9a8468', '#585450', '#7d858a'];
  const pebble = (x, z, s, lift = 0) => { const sy = s * r.range(0.55, 0.95); (r() < .5 ? pebA : pebB).add(x, H(x, z) + sy * 0.18 + lift, z, s * r.range(0.8, 1.5), sy, s * r.range(0.7, 1.1), r() * 6.28, vary(r.pick(PEB), r, 0.07, 0.03), r.jit(0.25), r.jit(0.25)); };
  for (const d of plan.drips) { const len = Math.hypot(d[2] - d[0], d[3] - d[1]), ux = (d[2] - d[0]) / len, uz = (d[3] - d[1]) / len, n = Math.round(len * 150);
    for (let i = 0; i < n; i++) { const t = r() * len, o = r.jit(0.2) + r.jit(0.04), x = d[0] + ux * t + d[4] * o, z = d[1] + uz * t + d[5] * o; if (wear(x, z).drip < 0.3) continue; pebble(x, z, r.range(0.03, 0.062) * (r() < 0.04 ? 1.8 : 1), r() * 0.012); }
    for (let i = 0; i < len * 9; i++) { const t = r() * len, o = 0.3 + Math.abs(r.jit(0.5)) * r(), x = d[0] + ux * t + d[4] * o, z = d[1] + uz * t + d[5] * o; pebble(x, z, r.range(0.025, 0.05)); } }   // kicked out of the trench
  // loose stones elsewhere: along the trodden paths, on the lane, in the lot, at wall feet
  for (let i = 0; i < 90000 && pebA.n + pebB.n < 15500; i++) { const x = r.range(-HALF + 0.2, HALF - 0.2), z = r.range(-HALF + 0.2, HALF - 0.2), w = wear(x, z), s = w.s;
    if (s.paddy > 0.05 || s.veg > 0.3 || w.pud > 0.3 || w.pile > 0.5) continue;
    const edge = s.path * (1 - s.path) * 4, p = edge * 0.2 + s.path * 0.06 + s.road * 0.32 + w.lot * (0.12 + w.gravel * 0.5) + w.apron * 0.04 + (1 - sstep(0.05, 0.4, w.dW)) * 0.12 + s.bare * 0.05;
    if (r() < p) pebble(x, z, r.range(0.022, 0.055) * (r() < 0.05 ? 2.2 : 1)); }
  count['砾石'] = pebA.n + pebB.n;

  // 3. moss: low cushions where it stays damp, thickest at the foot of things
  const moss = new Batch('moss', mossGeometry(), new THREE.MeshStandardMaterial({ roughness: 1 }));
  const mossAt = (x, z, s) => moss.add(x, H(x, z) - s * 0.1, z, s * r.range(0.8, 1.4), s * r.range(0.3, 0.5), s * r.range(0.8, 1.3), r() * 6.28, vary(mix('#5a6a36', '#8c9a50', r() * r()), r, 0.07, 0.02), r.jit(0.15), r.jit(0.15));
  for (let i = 0; i < 60000 && moss.n < 2600; i++) { const x = r.range(-HALF + 0.2, HALF - 0.2), z = r.range(-HALF + 0.2, HALF - 0.2), w = wear(x, z);
    if (w.dW < 0.03 || w.pud > 0.2 || w.pile > 0.3) continue; const p = w.moss * w.moss * (0.25 + 0.75 * sstep(0.4, 0.7, w.n1 + w.n2 * 0.3)) * (w.drip > 0.5 ? 0.5 : 1);
    if (r() < p) { const s = r.range(0.07, 0.2) * (0.6 + w.moss * 0.6); mossAt(x, z, s); if (r() < 0.6) for (let k = 0; k < 3; k++) mossAt(x + r.jit(s * 1.3), z + r.jit(s * 1.3), s * r.range(0.4, 0.8)); } }
  for (const st of field.steps) for (let k = 0; k < 3; k++) if (r() < 0.55) { const a = r() * 6.28; mossAt(st.x + Math.cos(a) * st.w * 0.56, st.z + Math.sin(a) * st.d * 0.56, r.range(0.05, 0.11)); }   // round the stepping stones
  count['苔'] = moss.n;

  // 4. weeds, by where they are left alone
  const kinds = plantKinds(seed + 5), pm = plantMaterial(U), B = {}; for (const k in kinds) B[k] = new Batch('weed-' + k, kinds[k], pm);
  const tint = () => _c.setRGB(r.range(0.82, 1.12), r.range(0.86, 1.12), r.range(0.75, 1.0)).clone();
  const weed = (k, x, z, s) => { const sy = s * r.range(0.8, 1.25); B[k].add(x, H(x, z) - 0.01, z, s, sy, s, r() * 6.28, tint(), r.jit(0.08), r.jit(0.08)); };
  const nearDoor = (x, z) => Math.hypot(x - plan.door.x, z - plan.door.z) < 1.6 || Math.hypot(x - plan.kuraDoor.x, z - plan.kuraDoor.z) < 1.5;
  const ring = (c, off) => { const t = r() * 4 | 0, u = r.jit(1); return t === 0 ? [c.x + u * (c.hw + off), c.z + c.hd + off] : t === 1 ? [c.x + u * (c.hw + off), c.z - c.hd - off] : t === 2 ? [c.x + c.hw + off, c.z + u * (c.hd + off)] : [c.x - c.hw - off, c.z + u * (c.hd + off)]; };
  for (const b of [plan.house, plan.kura]) for (let i = 0; i < 520; i++) {                               // wall feet: thick on the gable sides and the north, thin by the doors
    const [x, z] = ring(b, r.range(0.12, 0.6) + (r() < 0.3 ? r.range(0, 0.5) : 0)), w = wear(x, z); if (nearDoor(x, z) || w.drip > 0.4 || w.dW < 0.08 || w.s.path > 0.4) continue;
    const northSide = z < b.z - b.hd, p = w.apron > 0.5 ? (northSide ? 0.5 : 0.16) : 0.9; if (r() > p) continue;
    const k = northSide ? (r() < 0.55 ? 'broad' : r() < 0.5 ? 'tuft' : 'rosette') : (r() < 0.45 ? 'tuft' : r() < 0.5 ? 'tall' : r() < 0.6 ? 'rosette' : 'broad');
    weed(k, x, z, k === 'tall' ? r.range(0.5, 0.95) : k === 'broad' ? r.range(0.3, 0.5) : k === 'rosette' ? r.range(0.16, 0.28) : r.range(0.25, 0.5)); }
  for (const d of plan.drips) { const len = Math.hypot(d[2] - d[0], d[3] - d[1]), ux = (d[2] - d[0]) / len, uz = (d[3] - d[1]) / len;        // outside the edging stones, and a few pushing up through the gravel
    for (let i = 0; i < len * 5; i++) { const t = r() * len, o = r() < 0.16 ? r.jit(0.15) : r.range(0.36, 0.7), x = d[0] + ux * t + d[4] * o, z = d[1] + uz * t + d[5] * o; if (nearDoor(x, z) || wear(x, z).s.path > 0.35) continue;
      weed(o < 0.3 ? 'rosette' : r() < 0.6 ? 'tuft' : r() < 0.5 ? 'rosette' : 'tall', x, z, o < 0.3 ? r.range(0.1, 0.18) : r.range(0.2, 0.45)); } }
  for (let i = 0; i < 260; i++) { const F = L.fence, x = r.range(F.x0, F.x1), z = F.z + (r() < 0.5 ? -1 : 1) * r.range(0.1, 0.4); if (x > F.gate[0] - 0.4 && x < F.gate[1] + 0.4) continue;            // the foot of the fence, never mown
    weed(r() < 0.5 ? 'tall' : r() < 0.6 ? 'tuft' : 'broad', x, z, r.range(0.35, 0.85)); }
  for (const st of field.steps) if (r() < 0.5) { const a = r() * 6.28; weed(r() < 0.6 ? 'rosette' : 'tuft', st.x + Math.cos(a) * (st.w * 0.5 + 0.08), st.z + Math.sin(a) * (st.d * 0.5 + 0.08), r.range(0.12, 0.22)); }
  for (let i = 0; i < 26000; i++) { const x = r.range(-HALF + 0.3, HALF - 0.3), z = r.range(-HALF + 0.3, HALF - 0.3), w = wear(x, z), s = w.s;
    if (s.paddy > 0.02 || s.veg > 0.2 || w.dW < 0.15 || w.pud > 0.1 || w.drip > 0.3 || w.pile > 0.2) continue;
    const trod = Math.max(s.path, s.bare * 0.8, s.road), edge = clamp(trod * (1 - trod) * 4);
    if (trod > 0.25 && r() < 0.03 + edge * 0.05) weed('rosette', x, z, r.range(0.1, 0.22));                // plantain: the one plant that likes being walked on
    else if (edge > 0.5 && r() < 0.05) weed('tuft', x, z, r.range(0.16, 0.34));
    else if (w.lot > 0.15) { const rim = clamp(w.lot * (1 - w.lot) * 4); if (r() < 0.02 + rim * 0.2) weed(r() < 0.4 ? 'tall' : r() < 0.6 ? 'tuft' : 'broad', x, z, r.range(0.3, 0.9) * (0.5 + rim * 0.6)); else if (r() < 0.03) weed('rosette', x, z, r.range(0.12, 0.24)); }
    else if (w.moss > 0.5 && r() < 0.035) weed('broad', x, z, r.range(0.25, 0.45));
    else if (s.dens > 0.7 && r() < 0.012) weed(r() < 0.5 ? 'tall' : 'broad', x, z, r.range(0.4, 0.9)); }       // taller weeds standing out of the grass
  for (const f of plan.piles) for (let i = 0; i < 26; i++) { const [x, z] = ring(f, r.range(0.05, 0.3)); weed(r() < 0.45 ? 'tall' : r() < 0.6 ? 'tuft' : 'broad', x, z, r.range(0.3, 0.8)); }
  count['杂草'] = Object.values(B).reduce((a, b) => a + b.n, 0);

  // 5. fallen leaves: under the crowns, and where the wind leaves them — wall feet, the fence, the trench
  const leaves = new Batch('litter', leafGeometry(), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }));
  const LEAF = ['#a58a5a', '#b89a5c', '#8a6e48', '#c4aa62', '#9a7a4a', '#a86c40', '#cdb468', '#7c8048', '#a09858'];
  const leaf = (x, z, lift = 0) => { const s = r.range(0.07, 0.13); leaves.add(x, H(x, z) + 0.006 + lift, z, s, s * r.range(0.5, 1.6), s * r.range(0.7, 1.1), r() * 6.28, vary(r.pick(LEAF), r, 0.1, 0.06), r.jit(0.35), r.jit(0.35)); };
  for (const t of TREE_SPOTS) for (let i = 0; i < t.cr * t.cr * 55; i++) { const a = r() * 6.28, d = t.cr * 1.15 * Math.pow(r(), 0.7), x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; if (Math.abs(x) > HALF - 0.2 || Math.abs(z) > HALF - 0.2) continue;
    const w = wear(x, z); if (w.dW < 0.02 || w.s.paddy > 0.05 || w.pud > 0.5) continue; leaf(x, z, w.s.dens > 0.5 ? r() * 0.05 : 0); }
  for (const b of [plan.house, plan.kura]) for (let i = 0; i < 220; i++) { const [x, z] = ring(b, 0.06 + Math.abs(r.jit(0.5)) * r()); if (nearDoor(x, z) && r() < 0.8) continue; if (wear(x, z).dW < 0.03) continue; leaf(x, z, r() * 0.01); }
  for (const d of plan.drips) { const len = Math.hypot(d[2] - d[0], d[3] - d[1]), ux = (d[2] - d[0]) / len, uz = (d[3] - d[1]) / len; for (let i = 0; i < len * 3; i++) { const t = r() * len, o = r.jit(0.22); leaf(d[0] + ux * t + d[4] * o, d[1] + uz * t + d[5] * o, 0.02); } }
  for (let i = 0; i < 420; i++) { const F = L.fence, x = r.range(F.x0, F.x1), z = F.z - Math.abs(r.jit(0.5)) * r() - 0.05; leaf(x, z, 0.005); }
  count['落叶'] = leaves.n;

  // 6. puddles: a skin of water that follows the ground, in the ruts and the low places
  const pp = [], pi = []; for (const p of plan.puddles) { const base = pp.length / 3, N = 22; pp.push(p[0], H(p[0], p[1]) + 0.012, p[1]);
    for (let i = 0; i < N; i++) { const a = i / N * 6.283, k = 0.78 + 0.3 * vnoise(Math.cos(a) * 1.3 + p[0], Math.sin(a) * 1.3 + p[1]), x = p[0] + Math.cos(a) * p[2] * k, z = p[1] + Math.sin(a) * p[3] * k; pp.push(x, H(x, z) + 0.008, z); pi.push(base, base + 1 + (i + 1) % N, base + 1 + i); } }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pp.length / 3).fill([0, 1, 0]).flat(), 3)); pg.setIndex(pi);
  const puddles = new THREE.Mesh(pg, field.water.material); puddles.receiveShadow = true; puddles.name = 'puddles'; group.add(puddles); count['水洼'] = plan.puddles.length;

  // 7. 空地: what a farm keeps lying about — lumber on sleepers, a sand heap, a gravel heap, blocks, old tiles, stakes
  const b7 = P.count(), lot = plan.lot, tc = () => vary(PAL.timber, r, 0.07), grey = () => vary(mix(PAL.cedar, PAL.cedarGrey, r.range(.3, .9)), r, 0.09);
  { const g = at(lot.x - 0.9, lot.z - 1.9); for (const x of [-1.2, 0, 1.2]) P.put('timber', g, [x, 0.06, 0], [0.12, 0.12, 1.1], tc(), [0, r.jit(0.04), 0]);                          // 材木
    for (let j = 0; j < 4; j++) for (let i = 0; i < (j === 3 ? 3 : 5); i++) P.put('board', g, [r.jit(0.06), 0.15 + j * 0.05, -0.42 + i * 0.21 + (j === 3 ? 0.1 : 0) + r.jit(0.01)], [r.range(3.2, 3.7), 0.04, 0.19], j === 3 || r() < 0.3 ? grey() : vary(PAL.pale, r, 0.07), [0, r.jit(0.012), 0]);
    P.put(r.pick(STONES), g, [0.9, 0.38, 0.05], [0.3, 0.16, 0.24], stoneC(), [0, r() * 6, 0]);
    for (let i = 0; i < 7; i++) P.put('round', g, [r.jit(0.08), 0.06 + (i > 3 ? 0.07 : 0), 0.85 + (i % 4) * 0.075], [0.06, r.range(1.7, 2.1), 0.06], vary('#a58f66', r, 0.08), [0, r.jit(0.03), Math.PI / 2]); }           // 杭
  const heap = (x, z, rx, rz, h, c) => { P.put('leaf', at(x, z), [0, 0, 0], [rx * 2, h * 2, rz * 2], c, [0, r() * 6, 0]); return (dx, dz) => { const q = 1 - (dx / rx) ** 2 - (dz / rz) ** 2; return q > 0 ? h * Math.sqrt(q) * 0.92 : -1; }; };
  { const sx = lot.x + 1.0, sz = lot.z + 1.9, top = heap(sx, sz, 1.15, 1.0, 0.55, vary('#c4ae84', r, 0.04));                                                                              // 砂
    P.put('board', at(sx - 0.35, sz + 0.5), [0, 0.5, 0], [0.035, 1.25, 0.035], tc(), [0.5, 0.6, 0]); P.put('board', at(sx - 0.35, sz + 0.5), [0.13, 0.08, 0.3], [0.2, 0.012, 0.26], vary('#6d6f72', r, 0.05), [0.5, 0.6, 0]);  // a shovel left in it
    for (let i = 0; i < 120; i++) { const a = r() * 6.28, d = r.range(0.95, 1.5); pebble(sx + Math.cos(a) * 1.15 * d, sz + Math.sin(a) * d, r.range(0.012, 0.03)); } void top; }
  { const gx = lot.x - 1.1, gz = lot.z + 1.5, top = heap(gx, gz, 0.95, 0.85, 0.42, vary('#8d8a82', r, 0.05));                                                                             // 砕石
    for (let i = 0; i < 1500; i++) { const dx = r.jit(1.25), dz = r.jit(1.15), y = top(dx, dz); if (y < 0 && Math.hypot(dx / 1.25, dz / 1.15) > 1) continue; const s = r.range(0.03, 0.06); const x = gx + dx, z = gz + dz;
      (r() < .5 ? pebA : pebB).add(x, H(x, z) + Math.max(y, 0) + s * 0.2, z, s * r.range(0.8, 1.4), s * r.range(0.6, 1), s, r() * 6.28, vary(r.pick(PEB), r, 0.07, 0.03), r.jit(0.5), r.jit(0.5)); } }
  { const g = at(lot.x + 1.5, lot.z - 0.6); for (let j = 0; j < 3; j++) for (let i = 0; i < (j === 2 ? 2 : 3); i++) for (let k = 0; k < 2; k++) P.put('cut', g, [i * 0.4 + (j % 2) * 0.1 + r.jit(0.008), 0.095 + j * 0.19, k * 0.2 + r.jit(0.008)], [0.39, 0.19, 0.19], vary('#a8a69d', r, 0.05), [0, r.jit(0.02), 0]);   // ブロック
    P.put('cut', g, [1.35, 0.075, 0.5], [0.39, 0.15, 0.19], vary('#a8a69d', r, 0.05), [0, 0.7, 0]); }
  { const g = at(lot.x + 1.7, lot.z - 2.3); for (let s = 0; s < 3; s++) for (let i = 0; i < 9 - s * 2; i++) P.put('tileBox', g, [s * 0.33 + r.jit(0.006), 0.16, i * 0.04 + r.jit(0.004)], [0.3, 0.3, 0.028], vary(PAL.tile, r, 0.08), [-0.16, 0, 0]); }           // 古瓦, stood on edge
  count['堆料'] = P.count() - b7; count['砾石'] = pebA.n + pebB.n;

  for (const b of [pebA, pebB, moss, leaves, ...Object.values(B)]) { const mesh = b.build(); if (mesh) group.add(mesh); }
  let tris = 0; for (const o of group.children) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
  const setOn = on => { group.visible = on; U.uGOn.value = on ? 1 : 0; md.set(on ? cleared : orig); field.mask.needsUpdate = true; };
  return { group, uniforms: U, count, triangles: Math.round(tris), setOn, plan, wear };
}
