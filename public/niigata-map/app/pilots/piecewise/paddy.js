// Paddies south of the lane, built the way the house is: nothing is a flat picture.
// - the land is cut into unequal parcels by a farm track, an irrigation channel and earth bunds;
//   every line is bent a little, every bund has its own width and places where it has slumped
// - rice is planted hill by hill: rows 33 cm apart laid in transplanter passes that do not quite
//   line up, crosswise rows on the headlands where the machine turned, missing hills
// - bund grass, weeds, soybean, buckwheat, stubble, spider lilies are tufts of blades (one draw
//   call per shape); racks, channel walls, pipes and boards are small boxes and rods
// - one ground mesh carries height (bund, floor, ruts, scour holes) and what the soil is made of;
//   water is a level sheet per parcel, so mud shows wherever the floor rises above it
// Five states of the year: flooded, green, gold (some parcels cut, rice drying on racks), stubble, snow.
import * as THREE from 'three';
import { rng } from './pieces.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash2(xi, yi) * (1 - u) + hash2(xi + 1, yi) * u) * (1 - v) + (hash2(xi, yi + 1) * (1 - u) + hash2(xi + 1, yi + 1) * u) * v; }
const fbm = (x, y) => vnoise(x, y) * .55 + vnoise(x * 2.1 + 9.2, y * 2.1 + 3.7) * .3 + vnoise(x * 4.3 + 1.7, y * 4.3 + 8.1) * .15;
const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// the block of land, in its own straight coordinates (u east, v south); the world bends it
export const PADDY = { U0: -36, U1: 60, V0: 21, V1: 88, CREST: 0.28, FLOOR: 0.03, ROW: 0.33, HILL: 0.2 };
const { U0, U1, V0, V1, CREST } = PADDY;
const ramp = v => sstep(V0, V0 + 14, v);
const fwd = (u, v) => [u + 4.2 * Math.sin(v * .043 + 1.3) * ramp(v) + 1.3 * Math.sin(v * .12 + u * .031) * ramp(v), v + (3.4 * Math.sin(u * .039 + .4) + 1.1 * Math.sin(u * .11 + v * .02)) * ramp(v)];
const inv = (x, z) => { let u = x, v = z; for (let i = 0; i < 7; i++) { const p = fwd(u, v); u += x - p[0]; v += z - p[1]; } return [u, v]; };

export const SEASONS = ['flood', 'green', 'gold', 'stubble', 'snow'];
const LABEL = { flood: '灌水', green: '青苗', gold: '金穗', stubble: '稻茬', snow: '雪' };
const FLOOR = 0, BUND = 1, CHANNEL = 2, TRACK = 3, OUT = 4;

// ---------- parcels ----------
function layout(seed) {
  const r = rng(seed);
  const side = kind => ({ kind, hw: kind === 'outer' ? .55 : kind === 'bund' ? r.range(.28, .62) : .5, inner: kind === 'channel' ? .45 : kind === 'track' ? 1.3 : 0, seed: r() * 90 + 3, slump: r() < .55 ? 1 : .25, sheet: kind === 'bund' && r() < .22 });
  const cut = (R, axis, pos, sd) => { const a = { ...R, s: [...R.s] }, b = { ...R, s: [...R.s] };
    if (axis === 'u') { a.u1 = pos; a.s[1] = sd; b.u0 = pos; b.s[0] = sd; } else { a.v1 = pos; a.s[3] = sd; b.v0 = pos; b.s[2] = sd; } return [a, b]; };
  const o = side('outer'), root = { u0: U0, u1: U1, v0: V0, v1: V1, s: [o, o, o, o] };
  const track = side('track'), channel = side('channel'), vT = 49 + r.jit(3), uC = 13 + r.jit(4);
  const blocks = cut(root, 'v', vT, track).flatMap(b => cut(b, 'u', uC, channel));
  const leaves = [];
  const split = (R, limit) => { const w = R.u1 - R.u0, d = R.v1 - R.v0;
    if (w * d < limit || Math.max(w, d) < 17) return leaves.push(R);
    const axis = (w > d) === (r() < .82) ? 'u' : 'v', len = axis === 'u' ? w : d; if (len < 19) return leaves.push(R);
    const t = r.range(.34, .66), [a, b] = cut(R, axis, (axis === 'u' ? R.u0 : R.v0) + len * t, side('bund'));
    split(a, r.range(240, 780)); split(b, r.range(240, 780)); };
  for (const b of blocks) split(b, 0);
  // what grows: mostly rice; a fallow lot and upland crops (転作) mixed in
  const order = leaves.map((_, i) => i).sort(() => r() - .5), crops = ['fallow', 'soy', 'soba', 'soy'];
  leaves.forEach((P, i) => { const k = order.indexOf(i);
    P.id = i; P.seed = r() * 80 + 1; P.crop = k < crops.length ? crops[k] : 'rice'; P.upland = P.crop === 'soy' || P.crop === 'soba';
    P.axis = (P.u1 - P.u0) > (P.v1 - P.v0) ? 'u' : 'v';
    P.lvl = PADDY.FLOOR + r.jit(.035) + (P.upland ? .06 : 0);
    P.tone = r(); P.grow = r.range(.86, 1.12); P.cut = r() < .4; P.rack = false;
    const ch = P.s.findIndex(s => s.kind === 'channel'), cu = ch === 0 ? 0 : ch === 1 ? 1 : r() < .5 ? 0 : 1, cv = r() < .5 ? 0 : 1;
    const tot = s => s.inner + s.hw;
    P.in = [cu ? P.u1 - tot(P.s[1]) - .9 : P.u0 + tot(P.s[0]) + .9, cv ? P.v1 - tot(P.s[3]) - 1.6 : P.v0 + tot(P.s[2]) + 1.6]; P.inSide = cu;
    P.out = [cu ? P.u0 + tot(P.s[0]) + 1 : P.u1 - tot(P.s[1]) - 1, cv ? P.v0 + tot(P.s[2]) + 1 : P.v1 - tot(P.s[3]) - 1]; });
  const cutRice = leaves.filter(P => P.crop === 'rice' && P.cut).sort((a, b) => (b.u1 - b.u0) * (b.v1 - b.v0) - (a.u1 - a.u0) * (a.v1 - a.v0));
  cutRice.slice(0, 2).forEach(P => { P.rack = true; });
  return { leaves, track, channel, vT, uC };
}

export function makePaddy({ field, backdrop, seed = 1, panel, setView } = {}) {
  const L = layout(seed), parcels = L.leaves, group = new THREE.Group(); group.name = 'paddy';
  const find = (u, v) => { if (u < U0 || u > U1 || v < V0 || v > V1) return null; for (const P of parcels) if (u >= P.u0 && u <= P.u1 && v >= P.v0 && v <= P.v1) return P; return null; };
  // one side of a parcel at a point: how wide its bund is here, and whether it has slumped
  const sideAt = (s, along) => { const n = vnoise(along * .3 + s.seed, s.seed * 1.7), c = s.kind === 'bund' || s.kind === 'outer' ? sstep(.66, .86, vnoise(along * .13 + s.seed * 3.3, 5.5)) * s.slump : 0;
    return { hw: s.hw * (.78 + .5 * n) + c * .32, c }; };
  const floorH = (P, x, z, u, v) => { let h = P.lvl + (fbm(x * .9, z * .9) - .5) * .05 + (fbm(x * .13 + P.seed, z * .13) - .5) * .07;
    if (P.upland) { const b = P.axis === 'u' ? v : u; return h + .06 * Math.cos(b * 6.2832 / .7); }
    if (P.crop === 'fallow') return h + (fbm(x * .5, z * .5) - .5) * .12 + .04;
    const dO = Math.hypot(u - P.out[0], v - P.out[1]), dI = Math.hypot(u - P.in[0], v - P.in[1]);
    return h - .055 * Math.exp(-dO / 3.2) - .07 * Math.exp(-dI * dI / .5); };
  // distance from the bund foot, inside a known parcel (positive on the floor)
  const margin = (P, u, v) => { const ds = [u - P.u0, P.u1 - u, v - P.v0, P.v1 - v]; let m = 1e9;
    for (let i = 0; i < 4; i++) { const s = P.s[i]; m = Math.min(m, ds[i] - s.inner - sideAt(s, i < 2 ? v : u).hw); } return m; };
  function classify(x, z) {
    const [u, v] = inv(x, z), P = find(u, v);
    if (!P) { const d = Math.max(U0 - u, u - U1, V0 - v, v - V1); return { zone: OUT, d, h: CREST + (-.13 - CREST) * sstep(0, 1.25, d) + (vnoise(x * .7, z * .7) - .5) * .05, grass: 1, u, v }; }
    const ds = [u - P.u0, P.u1 - u, v - P.v0, P.v1 - v], fh = floorH(P, x, z, u, v);
    let rise = 0, zone = FLOOR, slump = 0, tt = 1, m = 1e9, hard = null;
    for (let i = 0; i < 4; i++) { const s = P.s[i], a = sideAt(s, i < 2 ? v : u), d = ds[i];
      m = Math.min(m, d - s.inner - a.hw);
      if (d < s.inner) { if (!hard || s.kind === 'channel') hard = { s, d }; continue; }
      const t = (d - s.inner) / a.hw, k = (1 - sstep(.3, 1, t)) * (1 - .6 * a.c);
      if (k > rise) { rise = k; slump = a.c; tt = t; } }
    if (hard) { const { s, d } = hard;
      if (s.kind === 'channel') return { zone: CHANNEL, P, h: d < .36 ? -.07 : -.07 + (CREST + .07) * sstep(.36, .45, d), d, u, v, grass: 0 };
      const rut = Math.exp(-((d - .7) * (d - .7)) / .03), wob = (vnoise(u * .8 + v * .8, 3.3) - .5) * .25;
      return { zone: TRACK, P, h: CREST + .03 - rut * .045 - sstep(1.0, 1.3, d) * .05 + (vnoise(x * 1.3, z * 1.3) - .5) * .03, d, u, v, rut, grass: clamp(1 - rut * 1.3) * (d < .35 + wob ? .95 : d > 1.05 ? 1 : .55) }; }
    if (rise < .01) return { zone: FLOOR, P, h: fh, m, u, v, grass: 0 };
    const crest = CREST + (vnoise(x * .5, z * .5) - .5) * .05;
    return { zone: BUND, P, h: fh + (crest - fh) * rise, m, rise, slump, t: tt, u, v, grass: clamp(rise * 1.6 + .15) * (1 - slump * .85) };
  }

  // ---------- the ground: static sampling once, the year only recolours it ----------
  const CS = 0.25, X0 = U0 - 5.5, Z0 = V0 - 1.5, NX = Math.ceil((U1 - U0 + 11) / CS), NZ = Math.ceil((V1 - V0 + 6.5) / CS), NV = (NX + 1) * (NZ + 1);
  const cell = new Array(NV), pos = new Float32Array(NV * 3), col = new Float32Array(NV * 3), mixA = new Float32Array(NV * 3), baseH = new Float32Array(NV);
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const k = j * (NX + 1) + i, x = X0 + i * CS, z = Z0 + j * CS, c = classify(x, z);
    cell[k] = c; baseH[k] = c.h; pos[k * 3] = x; pos[k * 3 + 1] = c.h; pos[k * 3 + 2] = z; }
  const idx = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1;
    if ([a, b, c, d].every(k => cell[k].zone === OUT && cell[k].d > 1.5)) continue; idx.push(a, c, b, b, c, d); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.setAttribute('color', new THREE.BufferAttribute(col, 3)); gg.setAttribute('aMix', new THREE.BufferAttribute(mixA, 3)); gg.setIndex(idx);
  const GU = { uGrassC: { value: new THREE.Color() }, uGrain: { value: 1 } };
  const gm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .96 });
  gm.onBeforeCompile = sh => { Object.assign(sh.uniforms, GU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aMix; varying vec3 vMix; varying vec3 vPw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMix = aMix; vPw = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
varying vec3 vMix; varying vec3 vPw; uniform vec3 uGrassC; uniform float uGrain; float pWet;
float ph(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float pn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(ph(i), ph(i + vec2(1, 0)), f.x), mix(ph(i + vec2(0, 1)), ph(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
{ vec2 p = vPw.xz; float n1 = pn(p * 2.3), n2 = pn(p * 9.), n3 = ph(floor(p * 55.));
  vec3 base = diffuseColor.rgb * (1. + uGrain * (-.16 + .22 * n1 + .18 * (n2 - .5) + .12 * (n3 - .5)));
  // clods and cracks in drying mud, pebbles on the track
  base *= 1. - uGrain * .22 * smoothstep(.46, .5, pn(p * 5.3 + 4.)) * (1. - smoothstep(.5, .54, pn(p * 5.3 + 4.))) * (1. - vMix.y);
  float gmk = smoothstep(.4, .6, vMix.x * 1.3 + (n1 * .6 + n2 * .4 - .5) * .75 - .14);
  float straw = step(.84, ph(floor(p * vec2(95., 24.) + n1 * 9.))) * vMix.z;
  base = mix(base, vec3(.62, .52, .27) * (.8 + .4 * n3), straw * .85);
  base *= mix(1., .7, vMix.y * (1. - gmk));
  diffuseColor.rgb = mix(base, uGrassC * (.7 + .55 * n2), gmk); pWet = vMix.y * (1. - gmk); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .28, pWet);'); };
  const ground = new THREE.Mesh(gg, gm); ground.receiveShadow = true; ground.name = 'paddy-ground'; ground.frustumCulled = false; group.add(ground);

  // the old painted plain would cut through: sink it under this block
  const plain = backdrop?.group.getObjectByName('plain');
  if (plain) { const p = plain.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const [u, v] = inv(p.getX(i), p.getZ(i)); if (u > U0 - .2 && u < U1 + .2 && v > V0 - .2 && v < V1 + .2) p.setY(i, p.getY(i) - 1.4); } p.needsUpdate = true; plain.geometry.computeVertexNormals(); }

  // ---------- water ----------
  const waterMat = new THREE.MeshStandardMaterial({ color: '#7e8b8e', roughness: .07, metalness: .74, envMapIntensity: 1.2 });
  const chanMat = new THREE.MeshStandardMaterial({ color: '#4d5a55', roughness: .12, metalness: .6, envMapIntensity: 1 });
  const waterGeo = [], WS = 1.5;
  for (const P of parcels) { if (P.crop !== 'rice') { waterGeo.push(null); continue; }
    const nu = Math.ceil((P.u1 - P.u0) / WS), nv = Math.ceil((P.v1 - P.v0) / WS), p = [], id = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const w = fwd(P.u0 + (P.u1 - P.u0) * i / nu, P.v0 + (P.v1 - P.v0) * j / nv); p.push(w[0], 0, w[1]); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; id.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals();
    const m = new THREE.Mesh(g, waterMat); m.receiveShadow = true; m.name = 'paddy-water'; group.add(m); waterGeo.push(m); }
  { const p = [], id = []; let n = 0; for (let v = V0 - .5; v <= V1 + .5; v += 1) { const a = fwd(L.uC - .4, v), b = fwd(L.uC + .4, v); p.push(a[0], CREST - .2, a[1], b[0], CREST - .2, b[1]); if (n) id.push(n * 2 - 2, n * 2, n * 2 - 1, n * 2 - 1, n * 2, n * 2 + 1); n++; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); const m = new THREE.Mesh(g, chanMat); m.name = 'channel-water'; group.add(m); }

  // ---------- tufts: a fan of blades per instance ----------
  const TU = { uTime: { value: 0 }, uWind: { value: new THREE.Vector2(.8, .6).normalize() }, uWindAmp: { value: 1 }, uThin: { value: new THREE.Vector2(70, 170) } };
  function tuftGeo(blades, segs, sd, cap = 0) {
    const r = rng(sd), p = [], b = [], id = [];
    for (let k = 0; k < blades; k++) { const ang = (k + r.jit(.3)) / blades * 6.2832, lean = k === 0 ? .12 : r.range(.5, 1), hk = k === 0 ? 1 : r.range(.72, 1), v0 = p.length / 3;
      for (let s = 0; s < segs; s++) { const t = s / segs, w = 1 - .3 * t; p.push(-w, t, 0, w, t, 0); }
      p.push(0, 1, 0);
      for (let s = 0; s < segs - 1; s++) { const a = v0 + s * 2; id.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
      const a = v0 + (segs - 1) * 2; id.push(a, a + 1, a + 2);
      if (cap) { const c0 = p.length / 3; p.push(-cap, 1, -cap, cap, 1, -cap, cap, 1, cap, -cap, 1, cap); id.push(c0, c0 + 2, c0 + 1, c0, c0 + 3, c0 + 2); }
      while (b.length < p.length) b.push(ang, lean, hk); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(b, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(id);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((U0 + U1) / 2, 0, (V0 + V1) / 2), 80); return g;
  }
  const tuftMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  tuftMat.onBeforeCompile = sh => { Object.assign(sh.uniforms, TU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', /* glsl */`#include <common>
attribute vec3 aB; attribute vec4 iPos, iDim; attribute vec2 iLean; attribute vec3 iColA, iColB;
uniform float uTime, uWindAmp; uniform vec2 uWind, uThin; varying vec3 vTuft; vec3 tPos, tNor;
void tuft(){
  float seed = iPos.w, t = position.y, ang = aB.x + seed * 6.2832; vec2 dir = vec2(cos(ang), sin(ang)), perp = vec2(-dir.y, dir.x);
  float H = iDim.x * mix(1., aB.z, .6), W = iDim.y, camD = distance(cameraPosition, iPos.xyz);
  float keepF = mix(1., .3, smoothstep(uThin.x, uThin.y, camD)), keep = step(fract(seed * 91.37), keepF);
  W *= (1. + smoothstep(14., 90., camD) * 1.4) / mix(1., keepF, .7);
  float outw = (iDim.z * t + iDim.w * t * t) * aB.y;
  vec2 xz = iPos.xz; float gust = sin(dot(xz, uWind) * .3 - uTime * 1.2 + sin(dot(xz, uWind.yx * vec2(-1., 1.)) * .19 + uTime * .3) * 1.4); gust = .5 + .5 * gust; gust *= gust;
  vec2 bend = iLean * t * t + uWind * (.05 + gust * .3 + sin(uTime * 4. + seed * 40.) * .03) * uWindAmp * t * t;
  float sag = length(dir * outw + bend), up = t * (1. - .28 * min(sag * sag, 1.6));
  vec2 h = dir * (outw * H + position.z * W) + perp * position.x * W + bend * H;
  tPos = mix(iPos.xyz, iPos.xyz + vec3(h.x, up * H, h.y), keep);
  tNor = normalize(vec3(0., 1., 0.) + vec3(dir.x, 0., dir.y) * (.2 + outw * .5) + vec3(perp.x, 0., perp.y) * position.x * .25 + vec3(bend.x, 0., bend.y) * .5);
  vTuft = mix(iColA * .5, iColB * (1. + gust * .1 * uWindAmp), smoothstep(.12, 1., t)) * (.9 + .2 * fract(seed * 13.7 + aB.x));
  if (abs(position.z) > .01) vTuft = iColB * 1.12;
}`).replace('#include <beginnormal_vertex>', 'tuft();\nvec3 objectNormal = tNor;').replace('#include <begin_vertex>', 'vec3 transformed = tPos;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTuft;').replace('#include <color_fragment>', 'diffuseColor.rgb = vTuft;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;'); };
  const KINDS = { hill: tuftGeo(8, 2, 11), grass: tuftGeo(3, 2, 12), stub: tuftGeo(5, 1, 13), leaf: tuftGeo(9, 2, 14), flower: tuftGeo(3, 2, 15, 2.6) };
  const tuftMesh = {}, bins = {};
  for (const k in KINDS) { const m = new THREE.Mesh(KINDS[k], tuftMat); m.frustumCulled = false; m.receiveShadow = true; m.name = 'paddy-' + k; group.add(m); tuftMesh[k] = m; }
  // put(kind, x, y, z, height, width, spread, droop, rootColour, tipColour, leanX, leanZ)
  const put = (k, x, y, z, H, W, sp, dr, a, b, lx = 0, lz = 0) => { bins[k].push(x, y, z, Math.random(), H, W, sp, dr, lx, lz, a[0], a[1], a[2], b[0], b[1], b[2]); };
  function flush() { let n = 0; for (const k in KINDS) { const arr = new Float32Array(bins[k]), g = KINDS[k], ib = new THREE.InstancedInterleavedBuffer(arr, 16);
    g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('iDim', new THREE.InterleavedBufferAttribute(ib, 4, 4)); g.setAttribute('iLean', new THREE.InterleavedBufferAttribute(ib, 2, 8));
    g.setAttribute('iColA', new THREE.InterleavedBufferAttribute(ib, 3, 10)); g.setAttribute('iColB', new THREE.InterleavedBufferAttribute(ib, 3, 13)); g.instanceCount = arr.length / 16; tuftMesh[k].visible = arr.length > 0; n += arr.length / 16; counts[k] = arr.length / 16; } return n; }

  // ---------- small built things: boxes and rods ----------
  const boxG = new THREE.BoxGeometry(1, 1, 1), rodG = new THREE.CylinderGeometry(.5, .5, 1, 7), coneG = new THREE.ConeGeometry(.5, 1, 9), pieceMat = new THREE.MeshStandardMaterial({ roughness: .85 });
  let pieceMeshes = [], pieces = { box: [], rod: [], cone: [] };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color();
  const piece = (kind, x, y, z, sx, sy, sz, hex, ry = 0, rx = 0, rz = 0) => pieces[kind].push([x, y, z, sx, sy, sz, hex, ry, rx, rz]);
  function flushPieces() { for (const m of pieceMeshes) { group.remove(m); m.dispose(); } pieceMeshes = [];
    for (const [k, g] of [['box', boxG], ['rod', rodG], ['cone', coneG]]) { const list = pieces[k]; if (!list.length) continue; const m = new THREE.InstancedMesh(g, pieceMat, list.length);
      list.forEach((a, i) => { _m.compose(new THREE.Vector3(a[0], a[1], a[2]), _q.setFromEuler(_e.set(a[8], a[7], a[9], 'YXZ')), new THREE.Vector3(a[3], a[4], a[5])); m.setMatrixAt(i, _m); m.setColorAt(i, _c.set(a[6])); });
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.name = 'paddy-' + k; group.add(m); pieceMeshes.push(m); counts[k] = list.length; } }
  const dirAt = (u, v, axis) => { const a = fwd(u, v), b = axis === 'u' ? fwd(u + .5, v) : fwd(u, v + .5); return Math.atan2(b[0] - a[0], b[1] - a[1]); };   // yaw of a line of constant v (axis u) or u (axis v)
  const tone = (hex, r, k = .06) => { _c.set(hex); const f = 1 + r.jit(k); return '#' + new THREE.Color(_c.r * f, _c.g * f, _c.b * f).getHexString(); };

  // ---------- the year ----------
  const counts = {}; let season = 'green';
  const YEAR = {
    flood: { grassC: '#6f8a34', water: .055, mud: '#4c4538', wet: 1, bundA: '#4f7426', bundB: '#8fae45', bundH: .7 },
    green: { grassC: '#456a25', water: .03, mud: '#3f3a2e', wet: .9, bundA: '#335c1e', bundB: '#6c9a35', bundH: 1.15 },
    gold: { grassC: '#66702c', water: -.05, mud: '#6a5c46', wet: .35, bundA: '#4d6424', bundB: '#93a046', bundH: 1 },
    stubble: { grassC: '#8a7c45', water: -.04, mud: '#74654d', wet: .2, bundA: '#6c6a30', bundB: '#b3a160', bundH: .8 },
    snow: { grassC: '#e8edf2', water: -1, mud: '#eef2f6', wet: 0, bundA: '#8d7d52', bundB: '#c2b07a', bundH: .9 },
  };
  function build(next) {
    season = next; const Y = YEAR[season], r = rng(seed + 77), snow = season === 'snow';
    for (const k in KINDS) bins[k] = []; pieces = { box: [], rod: [], cone: [] };
    GU.uGrassC.value.set(Y.grassC); GU.uGrain.value = snow ? .22 : 1;
    const mudC = lin(Y.mud), bundSoil = lin('#6b573f'), slumpC = lin('#57483a'), trackC = lin('#8c8270'), bedC = lin('#3c423a'), up = lin('#6b5542'), fallowC = lin('#5f5239'), snowC = lin('#eef2f6'), snowSh = lin('#dfe7f0');
    const lvlW = P => (P && P.crop === 'rice' && Y.water > -.5 ? P.lvl + Y.water : -9);
    // ground
    for (let k = 0; k < NV; k++) { const c = cell[k]; let h = baseH[k], cc, g = c.grass, wet = 0, straw = 0;
      if (snow) { const d = c.zone === CHANNEL ? (c.d < .36 ? 0 : .12) : c.zone === FLOOR ? (c.P.crop === 'rice' && c.P.tone < .4 ? .03 : .3) * sstep(0, .5, c.m) + .06 : c.zone === BUND ? .3 - .1 * c.rise : .24; h += d * (.9 + .25 * vnoise(pos[k * 3] * .35, pos[k * 3 + 2] * .35));
        cc = c.zone === CHANNEL && c.d < .36 ? bedC : lerp3(snowSh, snowC, vnoise(pos[k * 3] * .2, pos[k * 3 + 2] * .2)); g = 0; wet = c.zone === CHANNEL && c.d < .36 ? 1 : 0; }
      else if (c.zone === FLOOR) { const P = c.P;
        if (P.crop === 'rice') { const under = sstep(.02, -.03, h - lvlW(P)); cc = mudC; wet = Math.max(Y.wet * .8, under); straw = season === 'stubble' || (season === 'gold' && P.cut) ? .75 : 0;
          if (straw) { const b = P.axis === 'u' ? c.v : c.u, tr = Math.pow(.5 + .5 * Math.cos(b * 6.2832 / 1.65), 6); h -= tr * .03; cc = lerp3(cc, lin('#55493a'), tr * .6); straw *= 1 - tr * .7; wet = Math.max(wet, tr * .5); } }   // the combine's tracks
        else if (P.upland) { cc = up; straw = season === 'stubble' ? .2 : 0; }
        else { cc = fallowC; g = .75; } }
      else if (c.zone === BUND) { cc = lerp3(bundSoil, slumpC, c.slump); wet = c.slump * .5 + (c.P.crop === 'rice' ? sstep(.75, 1.05, c.t) * Y.wet * .7 : 0); if (c.P.crop === 'fallow') g = Math.max(g, .7); }
      else if (c.zone === TRACK) { cc = lerp3(bundSoil, trackC, clamp(c.rut * 1.2 + .25)); wet = c.rut * .25; }
      else if (c.zone === CHANNEL) { cc = bedC; wet = 1; g = 0; }
      else { cc = bundSoil; }
      pos[k * 3 + 1] = h; col[k * 3] = cc[0]; col[k * 3 + 1] = cc[1]; col[k * 3 + 2] = cc[2]; mixA[k * 3] = g; mixA[k * 3 + 1] = wet; mixA[k * 3 + 2] = straw; }
    for (const a of ['position', 'color', 'aMix']) gg.attributes[a].needsUpdate = true; gg.computeVertexNormals();
    parcels.forEach((P, i) => { const w = waterGeo[i]; if (!w) return; w.visible = Y.water > -.5; w.position.y = P.lvl + Y.water; });

    // bund, track and verge grass, from the same cells
    const gA = lin(Y.bundA), gB = lin(Y.bundB), dry = lin('#b7a563'), dryA = lin('#7d6c3c');
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * (NX + 1) + i, c = cell[k]; if (snow && (c.zone !== BUND || r() > .05)) continue; if (c.zone === FLOOR && c.P.crop !== 'fallow' || c.zone === CHANNEL || c.grass < .12) continue;
      const fal = c.zone === FLOOR, n = (fal ? 1.3 : 4.6) * c.grass + r();
      for (let q = 0; q < Math.floor(n); q++) { const fx = r(), fz = r(), x = pos[k * 3] + fx * CS, z = pos[k * 3 + 2] + fz * CS;
        const y = (pos[k * 3 + 1] * (1 - fx) + pos[k * 3 + 4] * fx) * (1 - fz) + (pos[(k + NX + 1) * 3 + 1] * (1 - fx) + pos[(k + NX + 2) * 3 + 1] * fx) * fz;
        const pt = vnoise(x * .6 + 3, z * .6), foot = c.zone === BUND ? sstep(.45, .95, c.t) : c.zone === OUT ? .5 : 0, d = clamp((pt - .5) * .9 + (season === 'stubble' ? .75 : season === 'gold' ? .35 : season === 'flood' ? .2 : 0) + r.jit(.2));
        let H = (.06 + .12 * r() * r() + .17 * foot * pt) * Y.bundH; if (c.zone === TRACK) H *= .6; if (c.zone === BUND && c.t < .3 && c.P.s.some(s => s.hw > .5)) H *= .6;   // the trodden middle of a wide bund
        if (snow) H = .3 + .5 * r(); if (fal) H = (.35 + .8 * pt * r()) * (season === 'flood' ? .55 : 1);
        put('grass', x, y - .01, z, H, .009 + .008 * r() + (fal ? .012 : 0), .5 + .4 * r(), .25 + .5 * r(), lerp3(gA, dryA, d), lerp3(gB, dry, d)); } }
    // 彼岸花 on the bunds in autumn, dandelions in spring, goldenrod on the fallow lot
    if (season === 'gold' || season === 'flood') { const red = lin('#c8261c'), yel = lin('#e7c93a'), stem = lin('#4c7a2c');
      for (let q = 0; q < 46; q++) { const k = Math.floor(r() * NV), c = cell[k]; if (c.zone !== BUND || c.rise < .5 || c.slump > .3) continue;
        for (let e = 0; e < (season === 'gold' ? 14 : 6); e++) { const x = pos[k * 3] + r.jit(.7), z = pos[k * 3 + 2] + r.jit(.7), cc = classify(x, z); if (cc.zone !== BUND || cc.rise < .35) continue;
          season === 'gold' ? put('flower', x, cc.h, z, .34 + .12 * r(), .012, .12, .05, stem, red) : put('flower', x, cc.h, z, .1 + .06 * r(), .009, .2, .05, stem, yel); } } }

    // crops, parcel by parcel
    const RS = PADDY.ROW, HS = PADDY.HILL;
    for (const P of parcels) { const pr = rng(seed + P.id * 131);
      const rows = (rs, hs, head, fn) => { // rows along the long side in passes of five; crosswise on the two headlands
        const ax = P.axis, a0 = ax === 'u' ? P.u0 : P.v0, a1 = ax === 'u' ? P.u1 : P.v1, b0 = ax === 'u' ? P.v0 : P.u0, b1 = ax === 'u' ? P.v1 : P.u1, hd = head ? 5 * rs + .1 : 0;
        const emit = (a, b, row) => { const u = ax === 'u' ? a : b, v = ax === 'u' ? b : a; const m = margin(P, u, v); if (m < .22) return; const w = fwd(u, v); fn(w[0], w[1], u, v, row, m); };
        let pass = 0, pj = 0, ph = 0, row = 0;
        for (let b = b0 + .3; b < b1 - .3; b += rs, row++) { if (row % 5 === 0) { pass++; pj = pr.jit(.07); ph = pr() * 6; b += pr.range(0, .09); }
          const p2 = pr() * 6; for (let a = a0 + hd + .7; a < a1 - hd - .7; a += hs * (1 + pr.jit(.14))) emit(a, b + pj + .06 * Math.sin(a * .21 + ph) + .025 * Math.sin(a * .7 + p2) + pr.jit(.018), row); }
        if (head) for (const e of [0, 1]) for (let q = 0; q < 5; q++) { const a = e ? a1 - .75 - q * rs - (q ? 0 : pr.range(0, .1)) : a0 + .75 + q * rs, p2 = pr() * 6;
          for (let b = b0 + .3; b < b1 - .3; b += hs * (1 + pr.jit(.14))) emit(a + .05 * Math.sin(b * .25 + p2) + pr.jit(.018), b, 900 + q); } };
      const gap = (x, z) => pr() < .028 || (vnoise(x * .6 + P.seed, z * .6) > .9 && pr() < .6);
      if (P.crop === 'rice') {
        const wl = lvlW(P), cutNow = season === 'stubble' || (season === 'gold' && P.cut);
        if (snow) { if (P.tone < .4) rows(RS, HS, true, (x, z, u, v) => { if (!gap(x, z)) put('stub', x, floorH(P, x, z, u, v), z, .15 + .07 * pr(), .017, .16, 0, lin('#7c6c44'), lin('#bfae78')); }); continue; }
        const A = { flood: ['#4f7c2a', '#8fb845'], green: ['#27521c', P.tone > .5 ? '#5a8e33' : '#679a3b'], gold: P.tone > .7 ? ['#6c7d32', '#a8a44c'] : ['#7c7a32', '#c2a44c'] }[season], cA = A && lin(A[0]), cB = A && lin(A[1]);
        const sA = lin('#8f7d4c'), sB = lin('#cdbb80'), rA = lin('#4a7a28'), rB = lin('#8cb548'), lodDir = pr() * 6.28;
        rows(RS, HS, true, (x, z, u, v) => { if (gap(x, z)) return; const y = floorH(P, x, z, u, v), g = P.grow * (.86 + .28 * fbm(x * .17 + P.seed, z * .17)) * (1 - .3 * Math.exp(-Math.hypot(u - P.in[0], v - P.in[1]) / 2.5));
          if (cutNow) { put('stub', x, y - .005, z, .1 + .05 * pr(), .017, .16, 0, sA, sB); if (season === 'stubble' && pr() < .3) put('hill', x, y, z, .1 + .1 * pr(), .012, .5, .3, rA, rB); return; }   // ひこばえ regrowth
          if (season === 'flood') { if (y > wl + .03) return; put('hill', x, y, z, (wl - y) + .11 + .05 * pr(), .0085, .26, .12, cA, cB); return; }
          if (season === 'green') return put('hill', x, y, z, (.62 + .12 * pr()) * g, .014, .5, .3, cA, lerp3(cB, lin('#7fa64a'), pr() * .5));
          const lod = sstep(.6, .78, fbm(x * .07 + P.seed * 2, z * .07)), jj = pr.jit(.25);
          put('hill', x, y, z, (.78 + .1 * pr()) * g * (1 - .2 * lod), .014, .28, .55 + .2 * lod, cA, lerp3(cB, lin('#b08a3e'), pr() * .6), Math.cos(lodDir + jj) * lod * .95, Math.sin(lodDir + jj) * lod * .95); });
        if (P.rack && season === 'gold') rack(P, pr);
        if (cutNow && !P.rack && season === 'stubble' && pr() < .6) for (let q = 0; q < 5; q++) { const u = pr.range(P.u0 + 3, P.u1 - 3), v = pr.range(P.v0 + 3, P.v1 - 3), w = fwd(u, v); piece('cone', w[0], floorH(P, w[0], w[1], u, v) + .5, w[1], .95, 1.1, .95, tone('#c2ab6c', pr), pr() * 6); }   // わらぼっち
      } else if (P.crop === 'soy') {
        if (snow || season === 'flood') continue;
        const A = { green: ['#35631f', '#5f9433'], gold: ['#8a8232', '#c2a445'], stubble: ['#7a6238', '#9a8250'] }[season], cA = lin(A[0]), cB = lin(A[1]);
        rows(.7, .26, false, (x, z, u, v) => { if (pr() < .05) return; const y = floorH(P, x, z, u, v);
          season === 'stubble' ? put('stub', x, y, z, .12 + .06 * pr(), .014, .3, 0, cA, cB) : put('leaf', x, y, z, (season === 'green' ? .3 : .36) + .1 * pr(), .034, .6, .45, cA, cB); });
      } else if (P.crop === 'soba') {
        if (snow || season === 'flood') continue;
        const cA = lin(season === 'gold' ? '#9a4a3a' : '#3d6c26'), cB = lin(season === 'gold' ? '#f1efe4' : season === 'stubble' ? '#8a6a4a' : '#6ea03a'), sAx = lin('#6a4634');
        rows(.3, .13, false, (x, z, u, v) => { if (pr() < .08) return; const y = floorH(P, x, z, u, v) + .03;
          season === 'gold' ? put('flower', x, y, z, .5 + .16 * pr(), .011, .35, .1, cA, cB) : season === 'stubble' ? put('stub', x, y, z, .14 + .1 * pr(), .01, .4, 0, sAx, cB) : put('leaf', x, y, z, .2 + .1 * pr(), .03, .7, .3, cA, cB); });
      } else if (season === 'gold' || season === 'stubble') { const stem = lin('#6c7a30'), yel = lin(season === 'gold' ? '#d9bd3a' : '#b9a878');   // セイタカアワダチソウ on the fallow lot
        for (let q = 0; q < 900; q++) { const u = pr.range(P.u0, P.u1), v = pr.range(P.v0, P.v1); if (margin(P, u, v) < .3 || vnoise(u * .2, v * .2) < .45) continue; const w = fwd(u, v); put('flower', w[0], floorH(P, w[0], w[1], u, v), w[1], .8 + .6 * pr(), .018, .25, .1, stem, yel); } }
    }

    // 稲架: two crossed-leg frames carrying three rails of sheaves, standing on the cut parcel
    function rack(P, pr) { const ax = P.axis, len = Math.min(16, (ax === 'u' ? P.u1 - P.u0 : P.v1 - P.v0) - 7), mid = [(P.u0 + P.u1) / 2 + pr.jit(2), (P.v0 + P.v1) / 2 + pr.jit(2)];
      for (const off of [-1.6, 1.8]) { const at = t => { const u = ax === 'u' ? mid[0] + t : mid[0] + off, v = ax === 'u' ? mid[1] + off : mid[1] + t, w = fwd(u, v); return [w[0], floorH(P, w[0], w[1], u, v), w[1], u, v]; };
        const yaw = dirAt(mid[0], mid[1], ax === 'u' ? 'u' : 'v') + Math.PI / 2, y0 = at(0)[1], sn = Math.sin(yaw), cs = Math.cos(yaw);
        for (let t = -len / 2; t <= len / 2 + .01; t += 2) { const p = at(t); for (const s of [-1, 1]) piece('rod', p[0] + sn * s * .0 + cs * s * .28, y0 + 1.45, p[2] - sn * s * .28, .075, 3.0, .075, tone('#7d6a4c', pr), yaw, 0, s * .19); }
        for (const [hy, k] of [[.95, .19], [1.75, .09], [2.55, 0]]) { const a = at(-len / 2 - .4), b = at(len / 2 + .4);
          piece('rod', (a[0] + b[0]) / 2, y0 + hy, (a[2] + b[2]) / 2, .06, Math.hypot(b[0] - a[0], b[2] - a[2]), .06, tone('#a08a5c', pr), Math.atan2(b[0] - a[0], b[2] - a[2]), Math.PI / 2);
          for (let t = -len / 2 - .2; t < len / 2 + .2; t += .21) { const p = at(t), j = pr.jit(.08); for (const s of [-1, 1]) piece('box', p[0] + cs * s * .09, y0 + hy - .2, p[2] - sn * s * .09, .17, .56 + pr() * .08, .1, tone(pr() < .5 ? '#cdb46a' : '#c2a55a', pr, .08), yaw + j, 0, s * (.22 + pr() * .1));
            piece('box', p[0], y0 + hy - .52, p[2], .2, .22, .22, tone('#b8922f', pr, .08), yaw + j); } } } }

    // channel walls, a slab where the track crosses, pipes and boards at every inlet, あぜ波 sheets
    { const pr = rng(seed + 5);
      for (let v = V0 - .5; v < V1 + .5; v += 1) for (const s of [-1, 1]) { const w = fwd(L.uC + s * .43, v + .5); const yw = dirAt(L.uC + s * .43, v + .25, 'v'); piece('box', w[0], CREST - .2, w[1], .09, .52, 1.03, tone('#a8a69c', pr, .05), yw, pr.jit(.004), pr.jit(.01)); if (snow) piece('box', w[0], CREST + .12, w[1], .2, .14, 1.03, '#eef2f6', yw); }
      const b = fwd(L.uC, L.vT); piece('box', b[0], CREST + .05, b[1], 1.5, .12, 2.9, '#b2b0a6', dirAt(L.uC, L.vT, 'v'));
      for (const P of parcels) { if (P.crop !== 'rice') continue; const s = P.inSide, uB = s ? P.u1 : P.u0, sd = P.s[s], w = fwd(uB + (s ? -1 : 1) * (sd.inner + sd.hw * .5), P.in[1]), yaw = dirAt(uB, P.in[1], 'u');
        piece('rod', w[0], CREST - .12, w[1], .11, sd.hw * 2 + .5, .11, '#8e9296', yaw, Math.PI / 2);
        const g = fwd(uB + (s ? -1 : 1) * (sd.inner + sd.hw + .12), P.in[1]); piece('box', g[0], P.lvl + .1, g[1], .5, .26, .03, tone('#8a7352', pr), yaw); for (const e of [-1, 1]) piece('box', g[0] + Math.cos(yaw) * e * .27, P.lvl + .14, g[1] - Math.sin(yaw) * e * .27, .05, .42, .05, tone('#7a6648', pr), yaw);
        P.s.forEach((sd2, i) => { if (!sd2.sheet || sd2.done === season) return; sd2.done = season;
          const along0 = i < 2 ? P.v0 : P.u0, along1 = i < 2 ? P.v1 : P.u1, fixed = [P.u0, P.u1, P.v0, P.v1][i], sg = i % 2 ? -1 : 1;
          for (let a = along0 + 1; a < along1 - 1; a += 1.2) { const hw = sideAt(sd2, a).hw, q = fixed + sg * (hw * .92), w2 = i < 2 ? fwd(q, a + .6) : fwd(a + .6, q); piece('box', w2[0], P.lvl + .1, w2[1], .012, .3, 1.22, '#2b2d2c', dirAt(i < 2 ? q : a, i < 2 ? a : q, i < 2 ? 'v' : 'u'), 0, pr.jit(.12)); } }); }
      for (const P of parcels) for (const sd2 of P.s) sd2.done = null; }
    flushPieces(); counts.tufts = flush(); counts.parcels = parcels.length; counts.season = season;
    panel?.querySelectorAll('#pseason button').forEach(b => b.classList.toggle('on', b.dataset.v === season));
  }

  // ---------- panel (its own rows, so the page file is untouched) ----------
  const VIEWS = { pwide: { p: [52, 30, 14], t: [12, 0, 52] }, pnear: { p: [2, 2.4, 33], t: [9, .3, 44] }, pbund: { p: [16.5, 1.3, 40], t: [13.5, .25, 50] }, phigh: { p: [10, 60, 30], t: [10, 0, 54] }, ptrack: { p: [-22, 2.2, 51], t: [0, .4, 49] } };
  if (panel) { const stats = panel.querySelector('#stats'), mk = html => { const d = document.createElement('div'); d.innerHTML = html; const e = d.firstElementChild; panel.insertBefore(e, stats); return e; };
    const chk = mk('<label><input type="checkbox" id="paddy" checked>水田（逐株）</label>'); chk.querySelector('input').addEventListener('change', e => { group.visible = e.target.checked; });
    mk(`<div class="row" id="pseason">${SEASONS.map(s => `<button data-v="${s}">${LABEL[s]}</button>`).join('')}</div>`).querySelectorAll('button').forEach(b => b.addEventListener('click', () => build(b.dataset.v)));
    mk('<div class="row" id="pviews"><button data-v="pwide">田全景</button><button data-v="pnear">稻行</button><button data-v="pbund">田埂</button><button data-v="ptrack">农道</button></div>').querySelectorAll('button').forEach(b => b.addEventListener('click', () => setView?.(b.dataset.v, VIEWS[b.dataset.v]))); }

  const q = new URLSearchParams(location.search).get('paddy');
  build(SEASONS.includes(q) ? q : 'green');
  const api = { group, counts, parcels, build, VIEWS, get season() { return season; },
    update(time) { TU.uTime.value = time; const env = field?.water.material.envMap; if (env && waterMat.envMap !== env) { waterMat.envMap = chanMat.envMap = env; waterMat.needsUpdate = chanMat.needsUpdate = true; } } };
  window.__paddy = api; return api;
}
