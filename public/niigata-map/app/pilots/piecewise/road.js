// Roads of a snow-country village, built the same way as the houses: the ground is shaped and
// painted from one function (surf), and everything that sits on it is a piece.
//   main road   worn asphalt, patches, cracks, faded edge lines, a 消雪パイプ down the middle with
//               its rust fans, a U字溝 with lids on the house side, snow poles
//   south lane  narrow paved lane over a slab bridge, 止まれ and a stop line, then the paving
//               gives out and it goes on as a farm track
//   farm track  two wheel ruts, a grass crown, gravel in between (north, through the plate)
//   用水路       a concrete irrigation channel along the south verge
// planRoads() rewrites the plate's field (height / grass mask / ground paint) before anything is
// placed on it; buildRoads() lays the surfaces and the pieces and carves the backdrop plain.
import * as THREE from 'three';
import { rng, vary, Pieces, pieceMaterial, bevelBoxGeometry, roundGeometry, prismGeometry } from './pieces.js';
import { HALF, SIZE } from './yard.js';

export const ROAD = { z: 17.2, hw: 1.7, x: 18.3, laneHw: 1.3, gutter: [14.87, 15.33], canal: [20.2, 21.4], paveEnd: 42, far: 230, near: 90, gate: 3.1, open: [-16.6, -13.4] };
const R = ROAD, GZ = (R.gutter[0] + R.gutter[1]) / 2, CZ = (R.canal[0] + R.canal[1]) / 2;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash2(xi, yi) * (1 - u) + hash2(xi + 1, yi) * u) * (1 - v) + (hash2(xi, yi + 1) * (1 - u) + hash2(xi + 1, yi + 1) * u) * v; }
const fbm = (x, y) => vnoise(x, y) * .55 + vnoise(x * 2.1 + 9.2, y * 2.1 + 3.7) * .3 + vnoise(x * 4.3 + 1.7, y * 4.3 + 8.1) * .15;
const S3 = hex => { const c = new THREE.Color(hex).convertLinearToSRGB(); return [c.r, c.g, c.b]; };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const COL = { under: S3('#4c5a2c'), underDry: S3('#6e6a3a'), soil: S3('#7a6046'), gravel: S3('#a39a88'), gravelD: S3('#857e70'), bed: S3('#5f5a52'), rut: S3('#a8987a'), puddle: S3('#6a5f50'), conc: S3('#8f8d84'), trod: S3('#a08a68') };

// centre line of the farm track: it wanders a little once it is clear of the junction
export const trackX = z => R.x + 0.32 * Math.sin(z * 0.085 + 0.6) * sstep(13, 4, z);
// half-width of the paved lane: flares where it meets the main road
export const laneHalf = z => R.laneHw + 1.5 * Math.pow(1 - sstep(18.9, 20.2, z), 2);
export const crownY = z => 0.035 - 0.012 * Math.pow((z - R.z) / R.hw, 2);
const inPlate = (x, z) => Math.abs(x) < HALF && Math.abs(z) < HALF;

// two ruts and a grass crown; dx is the signed distance from the track's centre line
function trackAt(dx, x, z, n1, n2, n3, floor) {
  const ad = Math.abs(dx), wob = (n2 - .5) * .22;
  const rut = 1 - sstep(.13, .34, Math.abs(ad - .62) + wob * .6), crown = 1 - sstep(.1, .42, ad + wob), edge = sstep(.9, 1.25, ad + wob);
  const d = clamp(Math.max(crown * (.55 + .5 * n3), edge) * (1 - rut));
  const puddle = sstep(.6, .76, fbm(x * .35 + 5, z * .12 + 2)) * rut;
  let c = mix3(COL.gravel, COL.soil, clamp(n2 * 1.1 - .2)); c = mix3(c, COL.rut, rut * .8); c = mix3(c, COL.puddle, puddle * .7); c = mix3(c, floor, d * .9);
  return { c, d, t: crown * .42 + edge * 1.05 + (1 - crown) * (1 - edge) * .25, g: (1 - d) * (1 - rut * .65), dh: -.05 * rut - .03 * puddle + .025 * crown };
}

// What the road corridor wants the ground to be at (x, z): W = how much it overrides the land,
// h = top surface, sink = how far the bare ground lies below that (under an asphalt sheet),
// d / t = grass density and height, g = loose gravel, c = ground colour (sRGB).
export function makeSurf(baseHeight) {
  return function surf(x, z) {
    const mainB = z > 14.4 && z < 22.4, dxL = Math.abs(x - R.x);
    const laneB = z > 18.7 && z < 120 && dxL < 2.6, dxT = x - trackX(z), trackB = z < 15.6 && z > -125 && Math.abs(dxT) < 2.7;
    if (!mainB && !laneB && !trackB) return null;
    const baseH = baseHeight(x, z);
    const n1 = fbm(x * .16 + 3.1, z * .16 + 7.7), n2 = fbm(x * .55 + 11.3, z * .55 + 2.9), n3 = vnoise(x * 2.3, z * 2.3), e = (n2 - .5) * .3 + (n3 - .5) * .1;
    const floor = mix3(mix3(COL.underDry, COL.under, sstep(.35, .6, n1)), COL.soil, .12);
    const S = { W: 0, h: baseH, sink: 0, d: 1, t: .75 + .5 * n1, g: 0, c: floor };
    const put = (k, o) => { if (k <= 0) return; k = Math.min(1, k); for (const key of ['h', 'sink', 'd', 't', 'g']) if (o[key] !== undefined) S[key] += (o[key] - S[key]) * k; if (o.c) S.c = mix3(S.c, o.c, k); };
    const grav = () => mix3(COL.gravel, COL.gravelD, clamp(n2 * 1.3 - .15));

    if (mainB) {
      S.W = sstep(14.4, 14.75, z) * (1 - sstep(22.0, 22.4, z));
      S.h = z < 21.4 ? 0.0 : -0.085 * sstep(21.5, 22.3, z) + baseH * sstep(22.0, 22.4, z) * 0;
      S.t = (z < R.gutter[0] ? 1.15 : 0.95) + .35 * n1;                                       // nobody mows the strip by the fence
      if (z < R.gutter[0]) put(1 - sstep(1.2, 1.8, Math.abs(x - R.gate) + e), { c: mix3(COL.trod, grav(), .5), d: .06, t: .3, g: .7 });   // the way in at the gate
    }
    if (laneB) {
      const k = (1 - sstep(2.0, 2.6, dxL)) * sstep(18.7, 19.0, z) * (1 - sstep(110, 120, z));
      S.W = Math.max(S.W, k);
      if (z > 22.0) put(sstep(22.0, 22.4, z), { h: baseH + (0.0 - baseH) * (1 - sstep(1.75, 2.6, dxL)), t: 1.0 + .3 * n1 });   // a low bank through the paddies
      const paved = 1 - sstep(R.paveEnd - .6, R.paveEnd + .6, z + e * 4), fw = laneHalf(z);
      if (paved > 0) { put(paved * (1 - sstep(fw + .1, fw + .45, dxL + e)), { c: grav(), d: .22 * sstep(.45, .7, n2 + n3 * .3), t: .45, g: 1 });
        put(paved * (1 - sstep(fw + .02, fw + .1, dxL)), { c: COL.bed, d: 0, g: 0, h: 0.028, sink: .03 }); }
      if (paved < 1) { const tr = trackAt(x - R.x, x, z, n1, n2, n3, floor), kk = (1 - paved) * (1 - sstep(1.3, 1.75, dxL)); put(kk, { c: tr.c, d: tr.d, t: tr.t, g: tr.g }); S.h += tr.dh * kk; }
    }
    if (trackB) {
      const flare = .9 * Math.pow(sstep(13.6, 15.4, z), 2), ad = Math.max(0, Math.abs(dxT) - flare);
      const k = (1 - sstep(1.35, 1.9, ad)) * sstep(-125, -115, z) * (1 - sstep(15.35, 15.6, z));
      S.W = Math.max(S.W, k * (z < R.gutter[0] ? 1 : 0) + (mainB ? 0 : 0));
      const tr = trackAt(Math.sign(dxT) * ad, x, z, n1, n2, n3, floor);
      put(k, { c: tr.c, d: tr.d, t: tr.t, g: tr.g }); S.h += tr.dh * k * (z < 14.6 ? 1 : .4);
    }
    if (mainB) {
      const a = Math.abs(z - R.z) - R.hw;
      put(1 - sstep(.08, .42, a + e), { c: grav(), d: .2 * sstep(.45, .7, n2 + n3 * .3), t: .4, g: 1, h: z < R.z ? 0.0 : S.h });
      put(1 - sstep(0, .07, a), { c: COL.bed, d: 0, g: 0, h: crownY(z), sink: .03 });
      if (z > R.gutter[0] - .03 && z < R.gutter[1] + .03 && Math.abs(x) < 125) put(1, { c: COL.conc, d: 0, g: 0, h: 0.0, sink: x > R.open[0] && x < R.open[1] && z > R.gutter[0] + .05 && z < R.gutter[1] - .05 ? .36 : .1 });
      if (z > R.canal[0] && z < R.canal[1]) put(1, { c: COL.conc, d: 0, g: 0, h: 0.0, sink: Math.abs(x) < 125 ? (z > R.canal[0] + .14 && z < R.canal[1] - .14 ? .8 : .06) : 0 });
    }
    return S.W > 0 ? S : null;
  };
}

// ---------- 1. the plate's field: height, grass mask and ground paint follow the roads ----------
export function planRoads(field, seed) {
  const old = field.sample;
  const landBase = (x, z) => { const cx = clamp(x, -HALF, HALF), cz = clamp(z, -HALF, HALF), d = Math.hypot(x - cx, z - cz), s = sstep(0, 6, d); return old(cx, cz).h * (1 - s) - 0.1 * s; };
  const surf = makeSurf((x, z) => (inPlate(x, z) ? old(x, z).h : landBase(x, z)));
  field.sample = (x, z) => { const b = old(x, z), S = surf(x, z); if (!S) return b;
    b.h += (S.h - b.h) * S.W; b.dens += (S.d - b.dens) * S.W; b.tall += (S.t - b.tall) * S.W; b.path *= 1 - S.W; b.road = 0; b.roadW = S.W; b.roadSink = S.sink * S.W; return b; };
  field.height = (x, z) => field.sample(x, z).h;
  const touched = (x, z) => z > 14.3 || x > R.x - 3.2;

  // grass mask
  const md = field.mask.image.data, M = field.mask.image.width;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const x = (i + .5) / M * SIZE - HALF, z = (j + .5) / M * SIZE - HALF; if (!touched(x, z)) continue;
    const s = field.sample(x, z); if (!s.roadW) continue; const o = (j * M + i) * 4;
    md[o] = clamp(s.tall / 1.5) * 255; md[o + 1] = clamp(s.dens) * 255; md[o + 3] = clamp(s.h - s.roadSink + .5) * 255; }
  field.mask.needsUpdate = true;

  // ground paint
  const ground = field.group.children[0], cv = ground.material.map.image, G = cv.width, ctx = cv.getContext('2d'), img = ctx.getImageData(0, 0, G, G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const x = (i + .5) / G * SIZE - HALF, z = (j + .5) / G * SIZE - HALF; if (!touched(x, z)) continue;
    const S = surf(x, z); if (!S) continue; const o = (j * G + i) * 4;
    const dens = S.d, c = mix3(S.c, S.c === COL.bed ? S.c : mix3(COL.underDry, COL.under, .6), 0);
    const n = .86 + .2 * vnoise(x * 2.3, z * 2.3) + .14 * (hash2(i, j) - .5) + (S.g > .3 ? .2 * (hash2(i >> 1, j >> 1) - .5) : 0) - dens * .0;
    for (let k = 0; k < 3; k++) img.data[o + k] += (clamp(c[k] * n) * 255 - img.data[o + k]) * S.W; }
  ctx.putImageData(img, 0, 0); ground.material.map.needsUpdate = true;

  // ground mesh
  const p = ground.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); if (!touched(x, z)) continue; const s = field.sample(x, z); if (s.roadW) p.setY(i, s.h - s.roadSink); }
  p.needsUpdate = true; ground.geometry.computeVertexNormals();
  return { surf, landBase, seed, field };
}

// ---------- materials ----------
const GLSL_NOISE = /* glsl */`
float rh(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rh(i), rh(i + vec2(1, 0)), f.x), mix(rh(i + vec2(0, 1)), rh(i + vec2(1, 1)), f.x), f.y); }
float rf(vec2 p){ return rn(p) * .55 + rn(p * 2.1 + 7.3) * .3 + rn(p * 4.7 + 1.9) * .15; }
float cellEdge(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 9., d2 = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); float d = length(g + vec2(rh(i + g), rh(i + g + 31.7)) - f); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
  return d2 - d1; }`;

// Asphalt. Every mark is a function of the road's own coordinates (aRd: along, across, half
// width, kind) or of the world position, so no two metres are alike and nothing is a texture.
function asphaltMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  m.userData.uniforms = { uPaveEnd: { value: R.paveEnd - 18.9 }, uRust: { value: 1 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRd; varying vec4 vRd; varying vec3 vRw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRd = aRd; vRw = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uPaveEnd, uRust; varying vec4 vRd; varying vec3 vRw;\n' + GLSL_NOISE)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
{ vec2 p = vRw.xz; float s = vRd.x, t = vRd.y, hw = vRd.z, kind = vRd.w, edge = hw - abs(t);
  float rag = (rn(p * 1.9) - .5) * .26 + (rn(p * 7.) - .5) * .1;                    // the broken edge of the sheet
  if (edge + rag < 0.) discard;
  if (kind > .5 && s > uPaveEnd + (rn(p * 1.3) - .5) * 1.8 + (rn(p * 6.) - .5) * .3) discard;   // where the paving gives out
  float px = max(fwidth(p.x), fwidth(p.y)), big = rf(p * .21), mid = rf(p * 1.3);
  vec3 c = mix(vec3(.085, .085, .09), vec3(.2, .195, .185), big * .7 + mid * .3);      // old asphalt bleaches unevenly
  float wheel = exp(-pow((abs(t) - hw * .52) / .32, 2.));
  c *= 1. - wheel * .1;
  c *= 1. + (rn(p * 140.) * .6 + rn(p * 61. + 3.) * .4 - .5) * .6 * clamp(.012 / px - .15, 0., 1.);          // aggregate
  // repair patches: newer, blacker rectangles with a tar seam round them
  vec2 pc = vec2(s / 5.7, (t + hw) / hw), ci = floor(pc), cf = fract(pc);
  vec2 lo = vec2(.12 + .3 * rh(ci + 1.1), .1 + .25 * rh(ci + 2.2)), hi = vec2(.55 + .4 * rh(ci + 4.4), .6 + .35 * rh(ci + 5.5));
  vec2 dq = min(cf - lo, hi - cf) * vec2(5.7, hw); float pd = min(dq.x, dq.y) + (rn(p * 9.) - .5) * .02, isP = step(.74, rh(ci + 3.3));
  float inP = isP * smoothstep(0., .015, pd);
  c = mix(c, vec3(.055, .055, .06) * (1. + .3 * mid), inP * .62);
  c = mix(c, vec3(.02), isP * (1. - smoothstep(0., .028, abs(pd))) * .85);
  // a utility trench cut along one side and relaid
  float tr = kind < .5 ? step(.45, rh(vec2(floor(s / 26.), 7.))) : 0., td = min(t - .5, 1.08 - t);
  c = mix(c, c * 1.28 + .012, tr * smoothstep(0., .01, td) * .55); c = mix(c, vec3(.025), tr * (1. - smoothstep(0., .022, abs(td))) * .75);
  // cracks: long wandering ones in patches of the road, crazing in the wheel paths
  vec2 cp = p * 1.5 + (vec2(rn(p * 2.3), rn(p * 2.3 + 5.)) - .5) * .6;
  float crack = (1. - smoothstep(.003, .008 + px, cellEdge(cp) / 1.5)) * smoothstep(.56, .66, rf(p * .13 + 9.)) * smoothstep(.3, .5, rn(p * .9 + 3.)) * (1. - inP);
  float seamL = (1. - smoothstep(.003, .009 + px, abs(t + .42 + (rn(vec2(s * .8, 2.)) - .5) * .16))) * step(.35, rn(vec2(s * .09, 5.))) * (1. - inP);   // the joint between two passes of the paver
  crack = max(crack, seamL * .8);
  float craze = (1. - smoothstep(.0015, .005 + px, cellEdge(p * 6.5) / 6.5)) * smoothstep(.62, .74, rf(p * .3 + 2.)) * wheel * (1. - inP);
  c *= 1. - max(crack, craze * .7) * .55;
  if (kind < .5) {
    // 外側線: a white edge line, mostly worn away
    float ln = 1. - smoothstep(.065, .08, abs(edge - .32)), wear = smoothstep(.28, .62, rn(p * vec2(1.2, 7.)) * .55 + rn(p * 19.) * .45);
    c = mix(c, vec3(.6, .6, .56), ln * wear * .85 * (1. - inP * .9));
    // 消雪パイプ: a concrete strip with a nozzle every 1.5 m; years of iron-rich well water have
    // stained the road rust-brown in fans that run down the camber
    float band = 1. - smoothstep(.1, .112, abs(t));
    vec3 conc = vec3(.3, .29, .27) * (.82 + .36 * mid); conc *= 1. - .55 * (1. - smoothstep(0., .01, abs(fract(s / 3.) - .5) * 3.));
    c = mix(c, conc, band);
    float sn = abs(fract(s / 1.5 + .5) - .5) * 1.5, streak = rn(vec2(s * 6., abs(t) * .8 + 3.)) * (.6 + .4 * rn(vec2(s * 23., 1.)));
    float fan = exp(-abs(t) * .85) * (.3 + .7 * streak) * (.5 + .5 * exp(-sn * 2.2)) * (.7 + .5 * rf(p * .12 + 4.));
    c = mix(c, c * vec3(2.1, 1.08, .5) + vec3(.04, .014, .0), clamp(fan * 1.3, 0., 1.) * .64 * uRust);
  }
  if (edge + rag < .07) c *= .68;
  diffuseColor.rgb = c; }`);
  };
  return m;
}

// ground outside the plate, coloured per vertex from surf(), with a fine speckle so it is not flat
function vergeMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRw = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRw;\n' + GLSL_NOISE)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ float px = max(fwidth(vRw.x), fwidth(vRw.z)); diffuseColor.rgb *= .88 + .2 * rn(vRw.xz * 2.3) + (rh(floor(vRw.xz * 28.)) - .5) * .2 * clamp(.04 / px - .15, 0., 1.); }');
  };
  return m;
}

// roadside grass outside the plate: one small tuft of blades per instance
function tuftGeometry() {
  const pos = [], r = rng(77);
  for (let b = 0; b < 4; b++) { const a = b * 1.57 + r.jit(.6), c = Math.cos(a), s = Math.sin(a), w = .075, lean = r.range(.15, .45), h = r.range(.7, 1), ox = r.jit(.45), oz = r.jit(.45);
    const P = (side, t) => [ox + -s * w * side * (1 - t * .6) + c * lean * t * t, h * t, oz + c * w * side * (1 - t * .6) + s * lean * t * t];
    pos.push(...P(-1, 0), ...P(1, 0), ...P(-1, .55), ...P(-1, .55), ...P(1, 0), ...P(1, .55), ...P(-1, .55), ...P(1, .55), ...P(0, 1)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
  return g;
}
function tuftMaterial(U) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vT;')
      .replace('#include <begin_vertex>', /* glsl */`vec3 transformed = position; vT = position.y;
#ifdef USE_INSTANCING
  vec2 o = instanceMatrix[3].xz; float gust = .5 + .5 * sin(dot(o, vec2(.8, .6)) * .34 - uTime * 1.25 + sin(dot(o, vec2(-.6, .8)) * .21 + uTime * .3) * 1.4);
  transformed.xz += vec2(.8, .6) * (.08 + gust * gust * .5 + sin(uTime * 4.3 + o.x * 2.1) * .04) * position.y * position.y;
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vT;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(.45, 1.1, pow(clamp(vT, 0., 1.), .8));')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  return m;
}

function pebbleGeometry(seed) { const r = rng(seed), g = new THREE.IcosahedronGeometry(.5, 0), p = g.attributes.position, key = new Map();
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 100)).join(','); if (!key.has(k)) key.set(k, 1 + r.jit(.22)); const f = key.get(k); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f); }
  g.deleteAttribute('uv'); g.computeVertexNormals(); return g; }

// 止まれ, painted on the road: each character stretched along the direction of travel, worn by tyres
function paintTexture(seed, text, sign) {
  const r = rng(seed), cv = document.createElement('canvas'); cv.width = sign ? 256 : text ? 256 : 512; cv.height = sign ? 80 : text ? 1024 : 64; const ctx = cv.getContext('2d');
  ctx.fillStyle = sign ? '#f4f2ea' : '#d9d7cc';
  if (sign) { ctx.font = '900 70px "Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic","Noto Sans CJK JP","Noto Sans JP","PingFang SC",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 128, 42); }
  else if (text) { ctx.font = '900 232px "Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic","Noto Sans CJK JP","Noto Sans JP","PingFang SC",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    [...text].reverse().forEach((ch, i) => { ctx.save(); ctx.translate(128, 172 + i * 340); ctx.scale(1.0, 1.36); ctx.fillText(ch, 0, 0); ctx.restore(); }); }
  else ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.globalCompositeOperation = 'destination-out';
  const W = cv.width, H = cv.height;
  if (!sign) { for (let i = 0; i < W * H / 9; i++) { const x = text && r() < .55 ? W / 2 + (r() < .5 ? -1 : 1) * W * .3 + r.jit(W * .13) : r() * W; ctx.globalAlpha = .35 + .5 * r(); ctx.fillRect(x, r() * H, r.range(.6, 2.2), r.range(.8, text ? 5 : 2.5)); }
    for (let i = 0; i < (text ? 60 : 16); i++) { ctx.globalAlpha = .7; ctx.beginPath(); const x = r() * W, y = r() * H; for (let k = 0; k < 7; k++) ctx.ellipse(x + r.jit(9), y + r.jit(text ? 16 : 5), r.range(1.5, 6), r.range(1.5, text ? 9 : 4), r() * 3, 0, 7); ctx.fill(); } }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---------- 2. surfaces and pieces ----------
export function buildRoads(plan, { backdrop, seed = plan.seed } = {}) {
  const { surf, landBase, field } = plan, r = rng(seed), group = new THREE.Group(); group.name = 'roads';
  const count = {}, U = { uTime: { value: 0 } };
  const groundY = (x, z) => { const S = surf(x, z), b = inPlate(x, z) ? field.height(x, z) : landBase(x, z); return S ? b + (S.h - b) * S.W - S.sink * S.W : b; };
  const topY = (x, z) => { const S = surf(x, z), b = inPlate(x, z) ? field.height(x, z) : landBase(x, z); return inPlate(x, z) ? b : S ? b + (S.h - b) * S.W : b; };

  // ---- asphalt sheets ----
  const sheet = (rows) => { const pos = [], rd = [], idx = [], n = rows[0].length;
    for (const row of rows) for (const v of row) { pos.push(v[0], v[1], v[2]); rd.push(v[3], v[4], v[5], v[6]); }
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + 1, c = a + n, d = c + 1; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aRd', new THREE.Float32BufferAttribute(rd, 4)); g.setIndex(idx); g.computeVertexNormals(); return g; };
  const asphalt = asphaltMaterial(), across = [-1, -.82, -.6, -.3, 0, .3, .6, .82, 1];
  const xs = []; for (let x = -R.far; x <= R.far + .01; x += Math.abs(x) < R.near ? 1 : 7) xs.push(x);
  const mainRows = xs.map(x => across.map(u => { const t = u * (R.hw + .32), z = R.z + t; return [x, crownY(z), z, x, t, R.hw, 0]; }));
  const zs = []; for (let z = 18.5; z <= R.paveEnd + 2.5; z += .5) zs.push(z);
  const laneRows = zs.map(z => across.map(u => { const hw = laneHalf(z), t = u * (hw + .32); return [R.x + t, 0.028, z, z - 18.9, t, hw, 1]; })).reverse();
  for (const [name, g] of [['asphalt-main', sheet(mainRows)], ['asphalt-lane', sheet(laneRows)]]) { const m = new THREE.Mesh(g, asphalt); m.receiveShadow = true; m.name = name; group.add(m); }

  // ---- road paint: 止まれ and the stop line ----
  const decal = (tex, w, l, x, z, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: .3, roughness: .75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.position.set(x, y, z); m.receiveShadow = true; m.renderOrder = 2; group.add(m); return m; };
  decal(paintTexture(seed + 1, '止まれ'), 1.5, 5.6, R.x - .1, 25.3, 0.031).name = '止まれ';
  decal(paintTexture(seed + 2), 2.9, .4, R.x, 19.72, 0.031).name = 'stop-line';

  // ---- ground outside the plate ----
  const P = [], C = [], I = [], col = new THREE.Color();
  const patch = (x0, x1, dx, z0, z1, dz) => { const nx = Math.round((x1 - x0) / dx), nz = Math.round((z1 - z0) / dz), base = P.length / 3, keep = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz, S = surf(x, z), b = landBase(x, z);
      const y = S && S.W > .02 ? b + (S.h - S.sink - b) * S.W + .012 : b - .05, c = S ? S.c : COL.under;
      P.push(x, y, z); col.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); C.push(col.r, col.g, col.b); keep.push(S && S.sink > .5 ? 0 : 1); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1, mx = x0 + (x1 - x0) * (i + .5) / nx, mz = z0 + (z1 - z0) * (j + .5) / nz;
      if (inPlate(mx, mz) || !(keep[a] && keep[b] && keep[c] && keep[d])) continue; I.push(base + a, base + c, base + b, base + b, base + c, base + d); } };
  for (const s of [-1, 1]) { patch(s > 0 ? HALF : -R.near, s > 0 ? R.near : -HALF, .25, 14.3, 22.4, .15); patch(s > 0 ? R.near : -R.far, s > 0 ? R.far : -R.near, 7, 14.3, 22.4, .15); }
  patch(-HALF, HALF, .25, HALF, 22.4, .15);
  patch(R.x - 2.55, HALF + .7, .13, -125, -HALF, .35); patch(R.x - 2.7, R.x + 2.7, .15, 22.4, 120, .35);
  const vg = new THREE.BufferGeometry(); vg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); vg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); vg.setIndex(I); vg.computeVertexNormals();
  const verge = new THREE.Mesh(vg, vergeMaterial()); verge.receiveShadow = true; verge.name = 'verge'; group.add(verge);

  // the backdrop's plain lies under all this: push it down out of the way, and open the channel
  const plain = backdrop?.group.getObjectByName('plain');
  if (plain) { const p = plain.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); let y = p.getY(i);
      if (z > 14.25 && z < 22.45) y = Math.min(y, z > R.canal[0] + .1 && z < R.canal[1] - .1 && Math.abs(x) < 126 ? -1.0 : -0.22);
      else if ((z < -HALF && x > R.x - 3 && x < HALF + 1.2) || (z > 22.4 && z < 121 && Math.abs(x - R.x) < 3.2)) y = Math.min(y, -0.22);
      p.setY(i, y); }
    p.needsUpdate = true; plain.geometry.computeVertexNormals(); }

  // ---- pieces ----
  const K = new Pieces('road-pieces'), box = bevelBoxGeometry(), mark = (name, fn) => { const a = K.count(); fn(); count[name] = K.count() - a; };
  K.define('conc', box, pieceMaterial({ bevel: 0.01, roughness: 0.94, mottle: 0.2, scale: 5, weather: 'stone' }));
  K.define('lid', box, pieceMaterial({ bevel: 0.008, roughness: 0.94, mottle: 0.22, scale: 9 }));
  K.define('dark', box, pieceMaterial({ roughness: 1, mottle: 0 }), { cast: false });
  K.define('steel', box, pieceMaterial({ bevel: 0.003, roughness: 0.55, metalness: 0.5, mottle: 0.25, scale: 14 }));
  K.define('paint', box, pieceMaterial({ bevel: 0.006, roughness: 0.45, mottle: 0.12, scale: 9 }));
  K.define('pipe', roundGeometry(8), pieceMaterial({ roughness: 0.45, mottle: 0.1, scale: 9 }));
  K.define('iron', roundGeometry(20), pieceMaterial({ roughness: 0.6, metalness: 0.5, mottle: 0.3, scale: 30 }), { cast: false });
  K.define('mirror', roundGeometry(20), pieceMaterial({ roughness: 0.08, metalness: 0.9, mottle: 0 }));
  K.define('tri', prismGeometry(), pieceMaterial({ roughness: 0.4, mottle: 0.04 }));
  [3, 5, 8].forEach((s, i) => K.define('pebble' + i, pebbleGeometry(s), pieceMaterial({ roughness: 0.95, mottle: 0.18, scale: 30 }), { cast: false }));
  const grey = (h = '#aaa89e') => vary(h, r, 0.05, 0.03), at = (x, y, z) => new THREE.Matrix4().setPosition(x, y, z);

  mark('侧沟盖板', () => {       // U字溝: rims, lids with hand slots, a grating now and then, one run left open
    const [z0, z1] = R.gutter, w = z1 - z0;
    for (let x = -R.near; x < R.near; x += 2) for (const z of [z0 + .03, z1 - .03]) K.put('conc', null, [x + 1, -.14, z], [1.985, .3, .06], grey('#a3a197'));
    for (let x = -R.near; x < R.near - .01; x += .5) { const g = at(x + .25, 0, GZ);
      if (x >= R.open[0] && x < R.open[1]) continue;
      if (hash2(x * 2 + 500, 3) > .9 && Math.abs(x - R.gate) > 2) {                                       // グレーチング
        K.put('steel', g, [0, -.012, 0], [.495, .03, w - .13], '#2c2d2e'); for (let k = 0; k < 9; k++) K.put('steel', g, [-.22 + k * .055, .003, 0], [.012, .03, w - .15], vary('#6d6f6e', r, .08)); continue; }
      const tilt = hash2(x * 2 + 500, 9) > .86 ? r.jit(.035) : r.jit(.006);
      K.put('lid', g, [0, -.028 + r.jit(.004), r.jit(.006)], [.492, .07, w - .135], grey(hash2(x * 2 + 500, 5) > .85 ? '#b9b7ae' : '#a19f95'), [tilt, r.jit(.01), r.jit(.008)]);
      for (const s of [-1, 1]) K.put('dark', g, [s * .246, -.02, 0], [.022, .06, .09], '#1c1d1c'); }
    K.put('dark', null, [(R.open[0] + R.open[1]) / 2, -.3, GZ], [R.open[1] - R.open[0], .04, w - .12], '#2a2f2b');
  });

  mark('用水路', () => {         // precast flume, 2 m segments; the water is the paddy's own material so it mirrors the same sky
    const [z0, z1] = R.canal;
    for (let x = -124; x < 124; x += 2) for (const [z, s] of [[z0 + .07, 1], [z1 - .07, -1]]) K.put('conc', null, [x + 1, -.44 + r.jit(.006), z + r.jit(.006)], [1.985, .95, .14], grey('#9f9d93'), [s * .012 + r.jit(.006), 0, 0]);
    for (let x = -122; x < 124; x += 4) K.put('conc', null, [x, -.05, CZ], [.12, .12, z1 - z0 - .2], grey('#a5a399'));    // 梁: struts that keep the walls apart
    // (a channel's water is darker and duller than a paddy's sheet; it borrows the paddy's sky once that is made)
    const wm = new THREE.MeshStandardMaterial({ color: '#3f4a45', roughness: 0.16, metalness: 0.55, envMapIntensity: 0.55 });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(248, z1 - z0 - .26).rotateX(-Math.PI / 2), wm); water.onBeforeRender = () => { const e = field.water.material.envMap; if (wm.envMap !== e) { wm.envMap = e; wm.needsUpdate = true; } }; water.position.set(0, -.4, CZ); water.receiveShadow = true; water.name = 'canal-water'; group.add(water);
    const gw = new THREE.Mesh(new THREE.PlaneGeometry(R.open[1] - R.open[0], .3).rotateX(-Math.PI / 2), wm); gw.position.set((R.open[0] + R.open[1]) / 2, -.24, GZ); group.add(gw);
  });

  mark('小桥', () => {           // a slab bridge: deck, 地覆 kerbs, a pipe rail gone rusty at the joints
    const g = at(R.x, 0, CZ), L = R.canal[1] - R.canal[0] + .5;
    K.put('conc', g, [0, -.085, 0], [3.5, .2, L], grey('#a9a79d'));
    for (const s of [-1, 1]) { K.put('conc', g, [s * 1.6, .1, 0], [.24, .24, L + .1], grey('#b0aea4'));
      for (const e of [-1, 0, 1]) K.put('pipe', g, [s * 1.6, .58, e * (L / 2 - .12)], [.06, .74, .06], vary('#d9d7cc', r, .04));
      for (const y of [.55, .9]) K.put('pipe', g, [s * 1.6, y, 0], [.048, L - .1, .048], vary(y > .7 ? '#d9d7cc' : '#c9b9a4', r, .05), [Math.PI / 2, 0, 0]); }
    // 縁石: a run of kerb blocks along the south edge, east of the junction
    for (let x = R.x + 3.4; x < R.x + 16; x += .6) K.put('conc', null, [x + .3, .045 + r.jit(.004), R.z + R.hw + .1 + r.jit(.005)], [.592, .2, .16], grey('#b1afa5'), [0, r.jit(.008), 0]);
  });

  mark('消雪喷嘴与井盖', () => {
    for (let x = -R.near + .75; x < R.near; x += 1.5) { K.put('iron', null, [x, crownY(R.z) + .003, R.z], [.1, .012, .1], vary('#5a4334', r, .08)); K.put('iron', null, [x, crownY(R.z) + .006, R.z], [.028, .014, .028], '#3a2a20'); }
    for (const [x, z] of [[-6.5, 17.9], [33, 16.5], [-41, 17.8]]) { K.put('iron', null, [x, crownY(z) + .002, z], [.68, .012, .68], '#4a4744'); K.put('iron', null, [x, crownY(z) + .005, z], [.6, .014, .6], vary('#3a3632', r, .05)); }
  });

  mark('雪杆与标志', () => {
    // スノーポール: red and white poles that still mark the road's edge when it lies under a metre of snow
    for (let x = -105, i = 0; x < 110; x += 15, i++) { const z = i % 2 ? 15.42 : 19.12; if (Math.abs(x - R.gate) < 2.5 || Math.abs(x - R.x) < 4.5) continue;
      const g = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r.jit(.05), 0, r.jit(.05))).setPosition(x, topY(x, z), z);
      for (let k = 0; k < 6; k++) K.put('pipe', g, [0, .2 + k * .4, 0], [.05, .4, .05], vary(k % 2 ? '#eeece4' : '#c2281e', r, .04)); K.put('pipe', g, [0, 2.44, 0], [.075, .08, .075], '#e8b81e'); }
    const s = at(R.x + 2.25, 0, 20.02);                                                                          // 止まれ sign
    K.put('pipe', s, [0, 1.2, 0], [.06, 2.5, .06], '#c8cac6');
    K.put('tri', s, [0, 2.52, .035], [.86, .76, .012], '#f1efe8', [0, 0, Math.PI]); K.put('tri', s, [0, 2.49, .043], [.76, .67, .012], '#bf2a20', [0, 0, Math.PI]);
    { const t = new THREE.Mesh(new THREE.PlaneGeometry(.42, .13), new THREE.MeshStandardMaterial({ map: paintTexture(seed + 3, '止まれ', true), transparent: true, alphaTest: .4, roughness: .5 })); t.position.set(R.x + 2.25, 2.235, 20.02 + .051); t.name = 'sign-text'; group.add(t); }
    const m = new THREE.Matrix4().makeRotationY(-.75).setPosition(R.x - 2.6, 0, 19.55);                             // カーブミラー
    K.put('pipe', m, [0, 1.4, 0], [.075, 2.9, .075], vary('#e07a2c', r, .03));
    K.put('pipe', m, [0, 2.72, .1], [.82, .05, .82], '#e07a2c', [Math.PI / 2, 0, 0]); K.put('mirror', m, [0, 2.72, .125], [.72, .02, .72], '#c5d2d8', [Math.PI / 2, 0, 0]);
    K.put('paint', m, [0, 3.14, .2], [.86, .02, .34], '#e07a2c', [.25, 0, 0]);
  });

  mark('砾石', () => {            // loose stones on the shoulders, the track and the mouths of the lanes
    const zone = (x0, x1, z0, z1, n) => { for (let i = 0; i < n; i++) { const x = r.range(x0, x1), z = r.range(z0, z1), S = surf(x, z); if (!S || r() > S.g * S.W * .8) continue;
      const big = r() < .06, sz = big ? r.range(.09, .15) : r.range(.025, .075);
      K.put('pebble' + (i % 3), null, [x, groundY(x, z) + (inPlate(x, z) ? 0 : .012) + sz * .12, z], [sz * r.range(.8, 1.3), sz * r.range(.45, .7), sz], vary(r.pick(['#9a958a', '#8b867c', '#a9a294', '#7d7870', '#b0a48e', '#8e8474']), r, .08), [r.jit(.3), r() * 6.3, r.jit(.3)]); } };
    zone(-60, 60, 14.4, 20.2, 26000); zone(R.x - 2.3, R.x + 2.3, -60, 15.5, 16000); zone(R.x - 2.6, R.x + 2.6, 19, 80, 12000);
  });
  group.add(K.build());

  // ---- roadside grass outside the plate ----
  const spots = [], zone = (x0, x1, z0, z1, per) => { const n = Math.round((x1 - x0) * (z1 - z0) * per);
    for (let i = 0; i < n; i++) { const x = r.range(x0, x1), z = r.range(z0, z1); if (inPlate(x, z)) continue; const S = surf(x, z); if (!S || S.sink > .04 || r() > S.d * Math.max(S.W, z > R.canal[1] ? .75 : 0)) continue;
      spots.push([x, landBase(x, z) + (S.h - landBase(x, z)) * S.W + .005, z, S.t, fbm(x * .16 + 3.1, z * .16 + 7.7)]); } };
  zone(-70, -HALF, 14.4, 22.4, 60); zone(HALF, 70, 14.4, 22.4, 60); zone(-R.near, -70, 14.4, 22.4, 16); zone(70, R.near, 14.4, 22.4, 16); zone(-HALF, HALF, HALF, 22.4, 60);
  zone(R.x - 2.4, HALF + .6, -70, -HALF, 60); zone(R.x - 2.7, R.x + 2.7, 22.4, 85, 60);
  const tufts = new THREE.InstancedMesh(tuftGeometry(), tuftMaterial(U), spots.length), mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const dry = new THREE.Color(.50, .47, .21), mid = new THREE.Color(.33, .43, .15), lush = new THREE.Color(.20, .36, .12);
  spots.forEach(([x, y, z, t, tone], i) => { const h = (.17 + .22 * r() * r() + .08 * r()) * (.3 + t * 1.2), w = r.range(.1, .17);
    mt.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, r() * 6.3, 0)), new THREE.Vector3(w, h, w)); tufts.setMatrixAt(i, mt);
    const k = clamp(tone * 1.5 - .25 + r.jit(.18)); tufts.setColorAt(i, col.copy(dry).lerp(mid, sstep(0, .5, k)).lerp(lush, sstep(.45, 1, k)).multiplyScalar(.92 + .16 * r())); });
  tufts.receiveShadow = true; tufts.frustumCulled = false; tufts.name = 'roadside-grass'; group.add(tufts);
  count['路边草丛'] = spots.length;

  return { group, count, uniforms: U, total: K.total, byKind: K.byKind, asphalt };
}
