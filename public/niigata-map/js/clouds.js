// A few white clouds drifting over the map, with their shadows on the ground (art-v2, 11-05; the clouds of the
// `weather` branch, without its weather buttons). They float low, toy-map style: from the overview and the region view
// they sit between you and the ground; come close and they fade out, leaving only their shadows.
import * as THREE from 'three';
import { cloudScale } from './scale-law.js';
import { DAY_UNIFORMS } from './daytime.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, camera, SURF, P } from './scene.js';
import { seasonPalette } from './season-blend.js';
import { cloudsShown } from './show-law.js';

const N = 9, SHAPES = 4, CLOUD_Y = SURF + 5;
// Niigata and a margin, so the clouds drift in from outside
const [AX, AZ] = P(137.3, 38.8), [BX, BZ] = P(140.2, 36.5), X0 = Math.min(AX, BX), X1 = Math.max(AX, BX), Z0 = Math.min(AZ, BZ), Z1 = Math.max(AZ, BZ);
let seed = 1234567;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
function shape() {
  const parts = [], n = 4 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const r = .9 + rnd() * .9, g = new THREE.IcosahedronGeometry(r, 1);
    g.scale(1, .5, 1); g.translate((i - (n - 1) / 2) * 1.15 + (rnd() - .5) * .5, r * .2 + (i % 2) * .25, (rnd() - .5) * 1.1);
    parts.push(g);
  }
  return mergeGeometries(parts);
}
const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, emissive: 0x9aa6b0, emissiveIntensity: .35, transparent: true, fog: false });
seasonPalette(mat, [0xffffff, 0xffffff, 0xffffff, 0xe6ebf0]);
const meshes = Array.from({ length: SHAPES }, () => {
  const m = new THREE.InstancedMesh(shape(), mat, N); m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; m.count = 0; m.userData.aloft = true; scene.add(m); return m; // aloft: lint() does not count them as floating
});
const clouds = Array.from({ length: N }, (_, i) => ({ shape: i % SHAPES, x: X0 + rnd() * (X1 - X0), z: Z0 + rnd() * (Z1 - Z0), y: CLOUD_Y + (rnd() - .5) * 1.5, s: .3 + rnd() * .25, a: rnd() * Math.PI }));
clouds.forEach(c => {c.x0=c.x;c.z0=c.z;});
const DRIFT = new THREE.Vector2(.35, .12); // map units a second, from the west (the Sea of Japan side)
// Live controls for review; normal rendering keeps the original values.
export const cloudControls = { enabled: true, speed: 1 };

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
export function updateClouds(dt, dist, time = 0) {
  const day = DAY_UNIFORMS.uDayLight.value; mat.emissiveIntensity = .35 * (.2126 * day.r + .7152 * day.g + .0722 * day.b); // their glow fades at night (daytime.js)
  meshes.forEach(m => { m.visible = cloudControls.enabled; });
  if (!cloudControls.enabled) return;
  const t = time * cloudControls.speed;
  mat.opacity = cloudsShown(dist);
  meshes.forEach(m => m.count = 0);
  clouds.forEach(c => {
    const wrap=(v,a,b)=>a+((v-a)%(b-a)+(b-a))%(b-a);
    c.x=wrap(c.x0+DRIFT.x*t,X0,X1);
    c.z=wrap(c.z0+DRIFT.y*t,Z0,Z1);
    // a little bigger from afar (like the landmarks); a cloud right in front of the camera shrinks away
    const near = camera.position.distanceTo(v.set(c.x, c.y, c.z)), m = meshes[c.shape];
    const s = c.s * cloudScale(dist) * THREE.MathUtils.smoothstep(near, dist * .35, dist * .75);
    if (s < .02) return;
    m4.compose(v.set(c.x, c.y, c.z), q.setFromAxisAngle(up, c.a), sc.set(s, s, s)); m.setMatrixAt(m.count++, m4);
  });
  meshes.forEach(m => { m.instanceMatrix.needsUpdate = true; });
}
