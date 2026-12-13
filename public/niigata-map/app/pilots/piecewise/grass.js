// Blade grass. One 5-vertex blade, drawn N times; every per-blade quantity (place, facing,
// lean, height, tone) comes from a hash of gl_InstanceID in the vertex shader. The painted
// field texture shortens / thins the blades at wall feet, on the path and round stones.
import * as THREE from 'three';
import { rng } from './pieces.js';
import { SIZE } from './yard.js';

export function makeGrass(field, { grid = 560, bladeIndices = null, thinning = false, skipEmpty = false } = {}) {
  const g = new THREE.InstancedBufferGeometry();
  // x = side (-1..1, already tapered), y = t along the blade
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.9, 0.34, 0, 0.9, 0.34, 0, -0.62, 0.68, 0, 0.62, 0.68, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6]);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(21).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  g.instanceCount = bladeIndices ? bladeIndices.length : grid * grid;
  if (bladeIndices) g.setAttribute('aGrassId', new THREE.InstancedBufferAttribute(bladeIndices, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);
  const U = { uMask: { value: field.mask }, uTime: { value: 0 }, uGrid: { value: grid }, uSize: { value: SIZE }, uWind: { value: new THREE.Vector2(0.8, 0.6).normalize() }, uWindAmp: { value: 1 }, uOrigin: { value: new THREE.Vector2() } }; // (uOrigin: where the patch's middle stands, for a patch that is not at the origin)
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  m.userData.streetDepthKind = 'grass';
  if (bladeIndices) m.defines = { GRASS_PACKED: 1 };
  if (skipEmpty) m.defines = { ...m.defines, GRASS_SKIP_EMPTY: 1 };
  if (bladeIndices && thinning) {
    m.defines.GRASS_THIN = 1;
    Object.assign(U, { uGrassBudget: { value: 1 }, uGrassWidth: { value: 1 }, uGrassCount: { value: bladeIndices.length } });
  }
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', /* glsl */`#include <common>
uniform sampler2D uMask; uniform float uTime, uGrid, uSize, uWindAmp; uniform vec2 uWind, uOrigin;
#ifdef GRASS_PACKED
attribute float aGrassId;
#endif
#ifdef GRASS_THIN
uniform float uGrassBudget, uGrassWidth, uGrassCount;
#endif
varying vec3 vGrass;
float gH(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 gPos; vec3 gNor;
void grassBlade(){
  #ifdef GRASS_PACKED
  float id = aGrassId;
  #else
  float id = float(gl_InstanceID);
  #endif
  vec2 cell = vec2(mod(id, uGrid), floor(id / uGrid));
  float h1 = gH(cell), h2 = gH(cell + 17.3), h3 = gH(cell + 41.7), h4 = gH(cell + 73.1), h5 = gH(cell + 5.9);
  vec2 xz = (cell + vec2(h4, h5)) / uGrid * uSize - uSize * .5;
  vec4 mk = texture2D(uMask, xz / uSize + .5);
  float keep = step(h1, smoothstep(.2, .95, mk.g) * 1.02 - .01);
  #ifdef GRASS_SKIP_EMPTY
  // Every vertex of a rejected blade already collapses to its origin.
  if (keep == 0.) { gPos = vec3(xz.x, mk.a - .5 - .015, xz.y); gNor = vec3(0., 1., 0.); vGrass = vec3(0.); return; }
  #endif
  // tall tufts: a few coarse cells carry a clump of long, straighter, paler blades
  vec2 cc = floor(xz / 1.9), cp = (cc + .25 + .5 * vec2(gH(cc + 3.1), gH(cc + 8.7))) * 1.9;
  float clump = step(.8, gH(cc + 1.7)) * (1.0 - smoothstep(.1, .75, distance(xz, cp))) * step(.5, mk.r);
  float tall = mk.r * 1.5;
  float height = (0.15 + 0.2 * h2 * h2 + 0.09 * h3) * (0.3 + tall) * (1.0 + clump * 1.7) * mix(.4, 1., smoothstep(.15, .8, mk.g)) * keep;
  float t = position.y;
  float camD = distance(cameraPosition.xz, xz + uOrigin);
  float width = (0.021 + 0.012 * h3) * (0.75 + .35 * tall) * (0.62 + smoothstep(4., 22., camD) * .38 + smoothstep(22., 75., camD) * 1.0) * keep;   // fluffier far away
  #ifdef GRASS_THIN
  // A blade appears at zero width, including the last ones as the budget reaches 1.
  float rank = float(gl_InstanceID) / max(1., uGrassCount);
  float tail = min(.10 * uGrassBudget, 1. - uGrassBudget);
  float fadeTail = uGrassBudget < 1. ? 1. - smoothstep(uGrassBudget - tail, uGrassBudget, rank) : 1.;
  width *= uGrassWidth * fadeTail;
  #endif
  float ang = h3 * 6.2832; vec2 face = vec2(cos(ang), sin(ang)), fn = vec2(-face.y, face.x);
  // wind: two crossed travelling waves make gusts that sweep the yard, plus a fast flutter
  float gust = sin(dot(xz, uWind) * .34 - uTime * 1.25 + sin(dot(xz, uWind.yx * vec2(-1., 1.)) * .21 + uTime * .3) * 1.4);
  gust = .5 + .5 * gust; gust *= gust;
  float flutter = sin(uTime * 4.3 + h1 * 6.28 + dot(xz, uWind) * 2.1) * .5;
  vec2 lean = fn * (h2 - .5) * .55 + face * (h4 - .5) * .35 + uWind * (0.1 + gust * .62 + flutter * .07 * (.4 + gust)) * uWindAmp;
  lean *= (0.55 + .5 * tall) * (1.0 - clump * .45);
  float bend = t * t;
  float ll = min(length(lean) * bend, 1.3), drop = cos(ll * .9);
  gPos = vec3(xz.x, (mk.a - .5) - 0.015, xz.y) + vec3(face.x, 0., face.y) * position.x * width + vec3(lean.x, 0., lean.y) * bend * height + vec3(0., t * height * drop, 0.);
  // soft normal: mostly "up", nudged by facing, the blade's cross-section and its lean, so the field shades as one surface
  gNor = normalize(vec3(0., 1., 0.) + vec3(fn.x, 0., fn.y) * .22 + vec3(face.x, 0., face.y) * position.x * .28 + vec3(lean.x, 0., lean.y) * .55 * t);
  vec3 dry = vec3(.50, .47, .21), lush = vec3(.20, .36, .12), mid = vec3(.33, .43, .15);
  float tone = clamp(mk.b * 1.5 - .25 + (h5 - .5) * .35, 0., 1.);
  vec3 tip = mix(mix(dry, mid, smoothstep(0., .5, tone)), lush, smoothstep(.45, 1., tone));
  tip = mix(tip, vec3(.62, .58, .30), clump * .55);
  vec3 root = tip * vec3(.42, .5, .45);
  vGrass = mix(root, tip * (1.08 + gust * .16 * uWindAmp), pow(t, .8)) * (.92 + .16 * h1);
}`)
      .replace('#include <beginnormal_vertex>', 'grassBlade();\nvec3 objectNormal = gNor;')
      .replace('#include <begin_vertex>', 'vec3 transformed = gPos;');
    const prepass = sh.defines?.STREET_COVERAGE_DEPTH;
    if (prepass || sh.defines?.STREET_COVERAGE_EQUAL) sh.vertexShader = 'invariant gl_Position;\n' + sh.vertexShader;
    // Grass has no alpha mask: the mesh is the exact blade silhouette.
    if (prepass) { sh.fragmentShader = 'void main() { gl_FragColor = vec4(0.); }'; return; }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrass;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vGrass;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'grass';
  return { mesh, uniforms: U, count: g.instanceCount };
}

// Small flowers in loose drifts, only where the grass is allowed to grow.
// Yield between attempts, including places where none of the candidates grow.
function* flowerPatches(field, seed, n) {
  const r = rng(seed), head = new THREE.IcosahedronGeometry(0.5, 0).scale(1, 0.55, 1), stem = new THREE.CylinderGeometry(0.07, 0.07, 1.6, 4).translate(0, -0.9, 0);
  const pos = [...head.attributes.position.array, ...stem.toNonIndexed().attributes.position.array];
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), n), m = new THREE.Matrix4(), c = new THREE.Color();
  const cols = ['#f4f1e4', '#f4f1e4', '#ecd45a', '#c9b4dc', '#f0c9d0'];
  let k = 0, guard = 0;
  try { while (k < n && guard++ < n * 40) {
    if (guard % 32 === 0) yield;
    const cx = r.range(-19, 19), cz = r.range(-19, 19), col = r.pick(cols), cnt = 4 + Math.floor(r() * 26), rad = r.range(0.5, 2.2);
    for (let i = 0; i < cnt && k < n; i++) {
      const a = r() * 6.283, d = rad * Math.sqrt(r()), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (Math.abs(x) > 19.6 || Math.abs(z) > 19.6) continue;
      const s = field.sample(x, z); if (s.dens < 0.85 || s.tall < 0.5) continue;
      const h = 0.1 + s.tall * 0.17 + r() * 0.06, sz = r.range(0.035, 0.06);
      m.compose(new THREE.Vector3(x, s.h + h, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(r.jit(0.3), r() * 6, r.jit(0.3))), new THREE.Vector3(sz, h / 1.05 * 0 + sz * 1.0, sz));
      mesh.setMatrixAt(k, m); mesh.setColorAt(k, c.set(col).offsetHSL(r.jit(0.01), 0, r.jit(0.04))); k++;
    }
  }
  mesh.count = k; mesh.castShadow = false; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'flowers';
  return mesh;
  } finally { if (mesh.name !== 'flowers') { mesh.dispose(); geo.dispose(); mesh.material.dispose(); } }
}
export function makeFlowers(field, seed, n = 2600) {
  const work = flowerPatches(field, seed, n);
  for (;;) { const step = work.next(); if (step.done) return step.value; }
}
export async function buildFlowers(field, seed, n, rest) {
  const work = flowerPatches(field, seed, n);
  try { for (;;) { const step = work.next(); if (step.done) return step.value; await rest(5); } }
  finally { work.return(); }
}
