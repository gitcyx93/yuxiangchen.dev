// Piece library: every plank, tile and stone is one instance of a small bevelled mesh.
// Nothing here knows about houses; house.js and yard.js lay pieces by rule.
import * as THREE from 'three';

export function rng(seed) {
  let s = seed >>> 0;
  const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (a, b) => a + (b - a) * r();
  r.jit = a => (r() * 2 - 1) * a;
  r.pick = a => a[Math.floor(r() * a.length)];
  return r;
}

const _c = new THREE.Color(), _hsl = {};
// One base colour, a slightly different tone for every piece.
export function vary(hex, r, dv = 0.06, ds = 0.04, dh = 0.012) {
  _c.set(hex).getHSL(_hsl);
  return new THREE.Color().setHSL(_hsl.h + r.jit(dh), THREE.MathUtils.clamp(_hsl.s * (1 + r.jit(ds * 4)), 0, 1), THREE.MathUtils.clamp(_hsl.l * (1 + r.jit(dv * 2.2)), 0, 1));
}
export const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

// ---------- geometry ----------
function finish(pos, nor, extra) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals();
  for (const k in extra || {}) g.setAttribute(k, new THREE.Float32BufferAttribute(extra[k], 3));
  return g;
}

// Unit box whose chamfer width is decided in the vertex shader in real metres
// (attribute `bev` marks which axes of a vertex are pulled in), so one mesh serves
// a 3 m beam and a 3 cm lattice bar with the same 4 mm bevel. 44 triangles.
export function bevelBoxGeometry() {
  const pos = [], nor = [], bev = [];
  const corner = (s, face) => ({ p: [s[0] * .5, s[1] * .5, s[2] * .5], b: [face === 0 ? 0 : 1, face === 1 ? 0 : 1, face === 2 ? 0 : 1] });
  const real = v => v.p.map((c, i) => c - Math.sign(c) * v.b[i] * 0.1);
  const poly = (vs, n) => {
    const a = real(vs[0]), b = real(vs[1]), c = real(vs[2]);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) vs = vs.slice().reverse();
    const l = Math.hypot(...n);
    for (let i = 1; i < vs.length - 1; i++) for (const v of [vs[0], vs[i], vs[i + 1]]) { pos.push(...v.p); bev.push(...v.b); nor.push(n[0] / l, n[1] / l, n[2] / l); }
  };
  const S = [-1, 1];
  for (let ax = 0; ax < 3; ax++) { // faces
    const a1 = (ax + 1) % 3, a2 = (ax + 2) % 3;
    for (const s of S) {
      const vs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const c = [0, 0, 0]; c[ax] = s; c[a1] = u; c[a2] = v; return corner(c, ax); });
      const n = [0, 0, 0]; n[ax] = s; poly(vs, n);
    }
  }
  for (let ax = 0; ax < 3; ax++) { // edge chamfers: the edge runs along ax
    const a1 = (ax + 1) % 3, a2 = (ax + 2) % 3;
    for (const s1 of S) for (const s2 of S) {
      const mk = (t, face) => { const c = [0, 0, 0]; c[ax] = t; c[a1] = s1; c[a2] = s2; return corner(c, face); };
      const n = [0, 0, 0]; n[a1] = s1; n[a2] = s2;
      poly([mk(-1, a1), mk(1, a1), mk(1, a2), mk(-1, a2)], n);
    }
  }
  for (const sx of S) for (const sy of S) for (const sz of S) poly([corner([sx, sy, sz], 0), corner([sx, sy, sz], 1), corner([sx, sy, sz], 2)], [sx, sy, sz]);
  return finish(pos, nor, { bev });
}

// Parametric sheet helper: p(u,v) on an nu x nv grid, outward normal = dv x du.
function sheet(out, fn, nu, nv) {
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = fn(i / nu, j / nv), b = fn(i / nu, (j + 1) / nv), c = fn((i + 1) / nu, j / nv), d = fn((i + 1) / nu, (j + 1) / nv);
    out.push(...a, ...b, ...c, ...c, ...b, ...d);
  }
}
function smooth(tris) { // weld by position, then smooth normals
  const g = finish(tris), p = g.attributes.position, key = new Map(), acc = [];
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 2e4)).join(',');
    if (!key.has(k)) { key.set(k, acc.length); acc.push([0, 0, 0]); }
    const a = acc[key.get(k)]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i);
  }
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 2e4)).join(','), a = acc[key.get(k)], l = Math.hypot(...a) || 1;
    n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
  }
  return g;
}
function join(geos) {
  const pos = [], nor = [];
  for (const g of geos) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
  return finish(pos, nor);
}

// 桟瓦 pantile. x across, +z towards the eave, y out of the roof. The left roll rides
// higher than the right edge, so neighbours overlap without sharing a surface.
export const TILE = { w: 0.315, l: 0.35, ew: 0.272, el: 0.262 };
export function tileProfile(u) { const t = Math.min(1, Math.max(0, (u - 0.78) / 0.22)); return 0.024 * Math.cos(2 * Math.PI * Math.pow(u, 0.8)) + 0.010 * (1 - u) - 0.012 * t * t * (3 - 2 * t); }
export function tileGeometry({ frontDrop = 0.024, boss = false } = {}) {
  const { w, l } = TILE, top = [], skirt = [];
  const P = (u, v) => [(u - .5) * w, tileProfile(u), (v - .5) * l];
  sheet(top, P, 9, 2);
  sheet(skirt, (u, v) => { const p = P(u, 1); return [p[0], p[1] - v * frontDrop, p[2]]; }, 9, 1);              // front lip
  sheet(skirt, (u, v) => { const p = P(1, 1 - u); return [p[0], p[1] - v * 0.02, p[2]]; }, 1, 1);               // right edge
  sheet(skirt, (u, v) => { const p = P(0, u); return [p[0], p[1] - v * 0.02, p[2]]; }, 1, 1);                   // left edge
  const parts = [smooth(top), finish(skirt)];
  if (boss) { // 万十: the round face of an eave tile under the roll
    const b = [], b2 = [], cx = -w * .5 + 0.04, cy = tileProfile(0.05) - 0.022, z = l * .5, R = 0.04;
    sheet(b, (u, v) => { const a = -u * Math.PI * 2; return [cx + Math.cos(a) * R * (1 - v), cy + Math.sin(a) * R * (1 - v), z + 0.012 + v * 0.006]; }, 12, 1);
    sheet(b2, (u, v) => { const a = -u * Math.PI * 2; return [cx + Math.cos(a) * R, cy + Math.sin(a) * R, z - 0.03 + v * 0.042]; }, 12, 1);
    parts.push(finish(b), smooth(b2));
  }
  return join(parts);
}

// Half-round ridge cap (冠瓦), axis along x, sitting on y = 0.
export function capGeometry() {
  const t = [];
  sheet(t, (u, v) => { const a = (1 - v) * Math.PI; return [(u - .5), Math.sin(a) * .5, Math.cos(a) * .5]; }, 1, 8);
  const ends = [];
  for (const s of [-1, 1]) sheet(ends, (u, v) => { const a = (s > 0 ? u : 1 - u) * Math.PI; return [s * .5, Math.sin(a) * .5 * (1 - v), Math.cos(a) * .5 * (1 - v)]; }, 8, 1);
  return join([smooth(t), finish(ends)]);
}

// Field stones: a box pushed part-way to a sphere, with a lumpy offset. Radius ~0.5.
export function stoneGeometry(seed, round = 0.5, lump = 0.085) {
  const r = rng(seed), g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2).toNonIndexed(), p = g.attributes.position, off = new Map();
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i), k = v.toArray().map(c => Math.round(c * 100)).join(',');
    if (!off.has(k)) off.set(k, new THREE.Vector3(r.jit(lump), r.jit(lump), r.jit(lump)));
    const sph = v.clone().normalize().multiplyScalar(0.56);
    v.lerp(sph, round).add(off.get(k));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute('uv'); g.computeVertexNormals();
  return smooth([...p.array]);
}

// Triangular prism for gables: base x in [-.5,.5] at y=0, apex at y=1, z in [-.5,.5].
// Weathered fieldstone: a rounded block cut by a handful of random planes (the facets), with
// shading normals half-way between facet and smooth so edges read worn, not sharp. Fits a unit box.
//   flatTop / flatBottom: strength of the bedding cuts; front: flat faces at ±z (a wall face); side: how
//   upright the random cuts are (1 = all vertical, for a stepping stone's outline).
export function fieldStoneGeometry(seed, { cuts = 9, flatTop = 0.3, flatBottom = 0.36, front = 0, side = 0.4, squash = 1, pit = 0.005 } = {}) {
  const r = rng(seed), g = new THREE.IcosahedronGeometry(0.5, 2), p = g.attributes.position, key = new Map();
  const planes = [];
  for (let k = 0; k < cuts; k++) { const a = r() * Math.PI * 2, e = (r() * 2 - 1) * (1 - side) * 1.2; const n = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).normalize(); planes.push([n, r.range(0.33, 0.44)]); }
  if (flatTop) planes.push([new THREE.Vector3(r.jit(.08), 1, r.jit(.08)).normalize(), 0.5 - flatTop * 0.5]);
  if (flatBottom) planes.push([new THREE.Vector3(r.jit(.1), -1, r.jit(.1)).normalize(), 0.5 - flatBottom * 0.5]);
  if (front) for (const s of [-1, 1]) planes.push([new THREE.Vector3(r.jit(.12), r.jit(.12), s).normalize(), 0.5 - front * 0.5]);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const k = v.toArray().map(c => Math.round(c * 1e4)).join(',');
    if (!key.has(k)) {
      const q = v.clone().normalize(); const sq = new THREE.Vector3(Math.sign(q.x) * Math.pow(Math.abs(q.x), 0.7), Math.sign(q.y) * Math.pow(Math.abs(q.y), 0.7), Math.sign(q.z) * Math.pow(Math.abs(q.z), 0.7)).multiplyScalar(0.5);
      for (const [n, d] of planes) { const t = sq.dot(n); if (t > d) sq.addScaledVector(n, -(t - d)); }
      sq.addScaledVector(q, r.jit(pit)); sq.y *= squash; key.set(k, sq);
    }
    p.setXYZ(i, ...key.get(k).toArray());
  }
  g.computeBoundingBox(); const bb = g.boundingBox, c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
  for (let i = 0; i < p.count; i++) p.setXYZ(i, (p.getX(i) - c.x) / sz.x, (p.getY(i) - c.y) / sz.y, (p.getZ(i) - c.z) / sz.z);
  g.deleteAttribute('uv'); g.computeVertexNormals();                       // flat facet normals (non-indexed)
  const flat = g.attributes.normal.array.slice(), sm = smooth([...p.array]), sn = sm.attributes.normal.array;
  for (let i = 0; i < flat.length; i += 3) { const x = flat[i] * .6 + sn[i] * .4, y = flat[i + 1] * .6 + sn[i + 1] * .4, z = flat[i + 2] * .6 + sn[i + 2] * .4, l = Math.hypot(x, y, z) || 1; sn[i] = x / l; sn[i + 1] = y / l; sn[i + 2] = z / l; }
  return sm;
}

export function prismGeometry() {
  const A = [-.5, 0], B = [.5, 0], C = [0, 1], t = [];
  const tri = (a, b, c) => t.push(...a, ...b, ...c);
  tri([...A, .5], [...B, .5], [...C, .5]); tri([...B, -.5], [...A, -.5], [...C, -.5]);
  const side = (p, q) => { tri([...p, .5], [...p, -.5], [...q, -.5]); tri([...p, .5], [...q, -.5], [...q, .5]); };
  side(B, C); side(C, A); side(A, B);
  return finish(t);
}

export function logGeometry() { const g = new THREE.CylinderGeometry(.5, .5, 1, 9, 1).rotateZ(Math.PI / 2).toNonIndexed(); g.deleteAttribute('uv'); return g; } // axis x
export function roundGeometry(n = 10) { const g = new THREE.CylinderGeometry(.5, .5, 1, n, 1).toNonIndexed(); g.deleteAttribute('uv'); return g; }            // axis y
export function coneGeometry(n = 8, top = 0) { const g = new THREE.CylinderGeometry(top, .5, 1, n, 1).toNonIndexed(); g.deleteAttribute('uv'); return g; }
export function blobGeometry(seed) { return stoneGeometry(seed, 0.9, 0.09); }

// ---------- material ----------
const NOISE = /* glsl */`
float pwHash(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float pwNoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(pwHash(i), pwHash(i+vec3(1,0,0)), f.x), mix(pwHash(i+vec3(0,1,0)), pwHash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(pwHash(i+vec3(0,0,1)), pwHash(i+vec3(1,0,1)), f.x), mix(pwHash(i+vec3(0,1,1)), pwHash(i+vec3(1,1,1)), f.x), f.y), f.z); }`;

// MeshStandardMaterial + (a) metre-true bevel, (b) a faint grain / mottling computed in the
// piece's own space so no two pieces carry the same pattern. No textures anywhere.
// Age without textures: every weathering cue is a function of where a fragment is in the world
// (height above the ground, which way it faces, distance below a window sill) or in its own
// piece (top of a plaster panel, the trough of a pantile). Sills are registered by house.js.
export const SILLS = [];
const SILL_U = { uSills: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) }, uSillN: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) } };
export function registerSill(frame, x, y, halfW) {
  if (SILLS.length >= 24) return;
  const p = new THREE.Vector3(x, y, 0).applyMatrix4(frame), n = new THREE.Vector3(0, 0, 1).transformDirection(frame);
  SILL_U.uSills.value[SILLS.length].set(p.x, p.z, halfW, p.y); SILL_U.uSillN.value[SILLS.length].set(n.x, n.z, 0, 0); SILLS.push(p);
}
const WEATHER = { wood: 1, plaster: 2, tile: 3, stone: 4 };
const WEATHER_FS = /* glsl */`
#ifdef PW_WEATHER
{
  vec3 wN = normalize((vec4(vNormal, 0.) * viewMatrix).xyz);
  float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11)), vert = 1. - abs(wN.y);
#if PW_WEATHER == 1
  // splash-back: greyer and darker toward the ground; sun-bleached silver on the south faces; rain streaks under sills
  float splash = (1. - smoothstep(.32, 1.2, vPwW.y + (pwNoise(vPwW * vec3(9., 1.4, 9.)) - .5) * .3)) * vert;
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(lum), .5) * .7, splash * .65);
  float south = smoothstep(.35, .9, wN.z) * smoothstep(.7, 1.5, vPwW.y) * (.75 + .5 * pwNoise(vPwW * vec3(3., 9., 3.)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * vec3(1.16, 1.13, 1.08) + .025, south * .3);
  float st = 0.;
  for (int i = 0; i < 24; i++) { vec4 a = uSills[i]; if (a.z <= 0.) break; vec2 nn = uSillN[i].xy, tg = vec2(-nn.y, nn.x), d = vPwW.xz - a.xy;
    float al = dot(d, tg), ac = dot(d, nn), below = a.w - vPwW.y;
    float inside = step(abs(ac), .25) * (1. - smoothstep(a.z - .06, a.z + .06, abs(al))) * step(0., below);
    float len = .6 + .8 * pwHash(vec3(floor(al * 14.), a.xy));
    float lines = smoothstep(.3, .7, pwNoise(vec3(al * 30., below * .5, a.x)));
    st = max(st, inside * (1. - smoothstep(0., len, below)) * (.25 + .75 * lines)); }
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(lum), .4) * vec3(.6, .6, .63), st * .7);
#elif PW_WEATHER == 2
  // plaster: earth splash at the foot, grey drip under the eave at the top of each panel
  float base = (1. - smoothstep(.45, 1.3, vPwW.y + (pwNoise(vPwW * 3.) - .5) * .4)) * vert;
  diffuseColor.rgb *= mix(vec3(1.), vec3(.82, .77, .67), base * .7);
  float eave = smoothstep(.12, .5, vLoc.y) * vert * smoothstep(.3, .75, pwNoise(vec3((vPwW.x + vPwW.z) * 9., vPwW.y * .9, 3.)) * .7 + pwNoise(vPwW * 2.) * .5);
  diffuseColor.rgb *= 1. - eave * .13;
#elif PW_WEATHER == 3
  // tiles: moss and lichen, mostly on the north slope and in the troughs between rolls
  float north = smoothstep(-.05, -.35, wN.z), u = vLoc.x / .315 + .5, trough = 1. - smoothstep(.02, .12, abs(u - .42));
  float patchy = smoothstep(.42, .78, pwNoise(vPwW * 1.6) * .6 + pwNoise(vPwW * 7.) * .4);
  float moss = patchy * (north * (.45 + .55 * trough) + .3 * trough) * smoothstep(.1, .6, wN.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.26, .29, .16), clamp(moss, 0., 1.) * .62);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.6, .58, .46), smoothstep(.85, .9, pwNoise(vPwW * 21.)) * .16 * smoothstep(.2, .7, wN.y));
#elif PW_WEATHER == 4
  // stone: damp, darker base with moss creeping up from the ground; lichen specks on top
  float base = smoothstep(.3, -.45, vLoc.y) * (1. - smoothstep(.3, .8, vPwW.y)), up = smoothstep(.45, .95, wN.y);
  float n1 = pwNoise(vPwW * 4.3) * .6 + pwNoise(vPwW * 14.) * .4;
  diffuseColor.rgb *= 1. - base * .4;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.92, .97, .86), base);
  float moss = smoothstep(.55, .8, n1 + base * .3 + up * .08) * (base * .95 + up * .3);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.23, .28, .13) * (.75 + n1 * .5), clamp(moss, 0., .8));
  float lich = smoothstep(.72, .82, pwNoise(vPwW * 6.)) * smoothstep(.45, .6, pwNoise(vPwW * 37.));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.68, .68, .58), lich * (1. - base) * .16);
#endif
}
#endif`;

export function pieceMaterial({ bevel = 0, roughness = 0.85, grain = 0, mottle = 0.1, scale = 6, emissive = 0x000000, side = THREE.FrontSide, metalness = 0, noFlip = false, weather = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness, metalness, emissive, side });
  m.userData.uniforms = { uBevel: { value: bevel }, uGrain: { value: grain }, uMottle: { value: mottle }, uScale: { value: scale }, ...SILL_U };
  if (weather) m.defines = { PW_WEATHER: WEATHER[weather] };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${bevel ? 'attribute vec3 bev;' : ''}\nuniform float uBevel; uniform float uGrain; varying vec3 vPw; varying vec3 vPwG; varying vec3 vPwW; varying vec3 vLoc;`)
      .replace('#include <beginnormal_vertex>', `vec3 pwS = vec3(1.0); vec3 pwO = vec3(0.0);
#ifdef USE_INSTANCING
  pwS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); pwO = instanceMatrix[3].xyz;
#endif
vec3 objectNormal = normal${bevel ? ' * pwS' : ''};`)
      .replace('#include <begin_vertex>', `vec3 transformed = position${bevel ? ' - sign(position) * bev * min(vec3(uBevel) / pwS, vec3(0.28))' : ''};
vPw = transformed * pwS + pwO * 3.71;
float pwM = max(pwS.x, max(pwS.y, pwS.z));
vPwG = vPw * mix(vec3(34.0), vec3(1.4), step(pwM - 1e-4, pwS));
vLoc = position; vec4 pwWp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
pwWp = instanceMatrix * pwWp;
#endif
vPwW = (modelMatrix * pwWp).xyz;`);
    if (noFlip) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uGrain; uniform float uMottle; uniform float uScale; varying vec3 vPw; varying vec3 vPwG; varying vec3 vPwW; varying vec3 vLoc;\nuniform vec4 uSills[24]; uniform vec4 uSillN[24];\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float pwV = (pwNoise(vPw * uScale) - .5) * uMottle + (pwNoise(vPw * uScale * 4.3) - .5) * uMottle * .5;
pwV += (pwNoise(vPwG) - .5) * uGrain + (pwNoise(vPwG * 2.7) - .5) * uGrain * .6;
diffuseColor.rgb *= 1.0 + pwV;
${WEATHER_FS}`);
  };
  return m;
}

// ---------- batching ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export class Pieces {
  constructor(name = 'pieces') { this.kinds = new Map(); this.group = new THREE.Group(); this.group.name = name; }
  define(name, geometry, material, { cast = true, receive = true } = {}) { this.kinds.set(name, { geometry, material, cast, receive, m: [], c: [] }); return this; }
  // frame: Matrix4 (rotation + translation). pos/size/rot are in that frame.
  put(kind, frame, pos, size, color, rot) {
    const k = this.kinds.get(kind);
    if (!k) throw new Error('unknown piece kind ' + kind);
    _e.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0, 'YXZ');
    _m.compose(_p.set(pos[0], pos[1], pos[2]), _q.setFromEuler(_e), _s.set(size[0], size[1], size[2]));
    if (frame) _m.premultiply(frame);
    for (let i = 0; i < 16; i++) k.m.push(_m.elements[i]);
    const c = color.isColor ? color : _c.set(color);
    k.c.push(c.r, c.g, c.b);
  }
  count(kind) { if (kind) return this.kinds.get(kind).c.length / 3; let n = 0; for (const k of this.kinds.values()) n += k.c.length / 3; return n; }
  build() {
    this.total = 0; this.byKind = {};
    for (const [name, k] of this.kinds) {
      const n = k.c.length / 3; if (!n) continue;
      const mesh = new THREE.InstancedMesh(k.geometry, k.material, n);
      mesh.instanceMatrix.array.set(k.m); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(k.c), 3);
      mesh.castShadow = k.cast; mesh.receiveShadow = k.receive; mesh.name = name; mesh.frustumCulled = false;
      this.group.add(mesh); this.total += n; this.byKind[name] = n;
      k.m = k.c = null;
    }
    return this.group;
  }
}

// Frame helpers. Wall: x along the wall (to the right seen from outside), y up, z outward.
// Roof slope: x along the eave, y out of the roof, z DOWN the slope; origin on the ridge.
const UP = new THREE.Vector3(0, 1, 0);
export function wallFrame(origin, outward) {
  const z = outward.clone().normalize(), x = new THREE.Vector3().crossVectors(UP, z);
  return new THREE.Matrix4().makeBasis(x, UP, z).setPosition(origin);
}
export function slopeFrame(origin, downhill, pitch) {
  const d = downhill.clone().normalize(), x = new THREE.Vector3().crossVectors(UP, d);
  const z = d.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(UP, -Math.sin(pitch)), y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(origin);
}
export const V = (x, y, z) => new THREE.Vector3(x, y, z);

// The shared kit of piece kinds used by houses and yard things.
export function defineKit(P) {
  const box = bevelBoxGeometry();
  const wood = o => pieceMaterial({ bevel: 0.006, roughness: 0.82, grain: 0.22, mottle: 0.08, scale: 3, weather: 'wood', ...o });
  P.define('board', box, wood());                                              // cladding, planks, fence boards
  P.define('timber', box, wood({ bevel: 0.012, grain: 0.16 }));                // posts, beams, rafters
  P.define('lath', box, wood({ bevel: 0.003, grain: 0.08 }), { cast: false }); // lattice bars, kumiko
  P.define('plaster', box, pieceMaterial({ bevel: 0.01, roughness: 0.95, mottle: 0.07, scale: 2.2, weather: 'plaster' }));
  P.define('paper', box, pieceMaterial({ bevel: 0.002, roughness: 1, mottle: 0.05, scale: 5, emissive: 0xffffff }));
  P.define('dark', box, pieceMaterial({ roughness: 1, mottle: 0 }), { cast: true });
  const tileMat = pieceMaterial({ roughness: 0.42, mottle: 0.16, scale: 9, weather: 'tile' });
  P.define('tile', tileGeometry(), tileMat);
  P.define('tileEave', tileGeometry({ frontDrop: 0.05, boss: true }), tileMat);
  P.define('tileBox', box, pieceMaterial({ bevel: 0.008, roughness: 0.5, mottle: 0.16, scale: 9 }));
  P.define('cap', capGeometry(), tileMat);
  P.define('prism', prismGeometry(), pieceMaterial({ roughness: 0.95, mottle: 0.07, scale: 2.2, weather: 'plaster' }));
  const stoneMat = pieceMaterial({ roughness: 0.9, mottle: 0.2, scale: 7, weather: 'stone' });
  [11, 23, 37, 51].forEach((s, i) => P.define('stone' + i, fieldStoneGeometry(s, { cuts: 10, flatTop: 0.12, flatBottom: 0.3 }), stoneMat));     // loose fieldstones
  [13, 29, 43, 61, 71, 97].forEach((s, i) => P.define('fstone' + i, fieldStoneGeometry(s, { cuts: 11, flatTop: 0.38, flatBottom: 0.25, front: 0.12, side: 0.5, pit: 0.006 }), stoneMat)); // foundation: bedded top, a face to the outside
  P.define('slab', fieldStoneGeometry(77, { cuts: 9, flatTop: 0.5, flatBottom: 0.45, side: 1 }), stoneMat);
  P.define('slab2', fieldStoneGeometry(83, { cuts: 7, flatTop: 0.5, flatBottom: 0.45, side: 1 }), stoneMat);
  P.define('cut', box, pieceMaterial({ bevel: 0.02, roughness: 0.92, mottle: 0.2, scale: 7, weather: 'stone' }));
  P.define('log', logGeometry(), wood({ bevel: 0, grain: 0.1 }));
  P.define('round', roundGeometry(), wood({ bevel: 0, grain: 0.1 }));
  P.define('soil', capGeometry(), pieceMaterial({ roughness: 1, mottle: 0.25, scale: 9 }));
  P.define('leaf', blobGeometry(5), pieceMaterial({ roughness: 0.9, mottle: 0.25, scale: 9 }));
  P.define('cone', coneGeometry(9), pieceMaterial({ roughness: 0.95, mottle: 0.3, scale: 5 }));
  return P;
}
export const STONES = ['stone0', 'stone1', 'stone2', 'stone3'], FSTONES = ['fstone0', 'fstone1', 'fstone2', 'fstone3', 'fstone4', 'fstone5'];
