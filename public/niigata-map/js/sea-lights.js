// The fishing fleets' lights on the Sea of Japan at night (isaribi): the sign, from any distance, that it is night
// (user 11-10: the scene itself should say whether it is day or night, not only the light). Small fleets lie a few
// kilometres off the coast and around Sado; each boat is one warm point that glows (night-grade.js) and flickers a
// little. They come on with the town lights (daytime.js uLights) and are not drawn by day.
import * as THREE from 'three';
import { scene, P, SEA, OPEN } from './scene.js';
import { onLand } from './world.js';

let lights = null, failed = false;
function build() {
  let s = 4711; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const near = (lon, lat, r) => { for (let a = 0; a < 8; a++) if (onLand(lon + Math.cos(a * .7854) * r * 1.25, lat + Math.sin(a * .7854) * r)) return true; return false; };
  const p = [], look = [];
  for (let tries = 0, fleets = 0; tries < 4000 && fleets < 34; tries++) {
    const lon = OPEN[0] + rnd() * (OPEN[1] - OPEN[0]), lat = OPEN[2] + rnd() * (OPEN[3] - OPEN[2]);
    // open water, clear of the shore but within sight of it
    if (onLand(lon, lat) || near(lon, lat, .05) || !(near(lon, lat, .16) || near(lon, lat, .3))) continue;
    fleets++;
    for (let i = 0, n = 4 + Math.floor(rnd() * 8); i < n; i++) {
      const bl = lon + (rnd() - .5) * .09, bt = lat + (rnd() - .5) * .07;
      if (onLand(bl, bt) || near(bl, bt, .025)) continue;
      const [x, z] = P(bl, bt); p.push(x, SEA + .06, z); look.push(.7 + .6 * rnd(), rnd() * 6.283, .5 + rnd());
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('look', new THREE.Float32BufferAttribute(look, 3));
  const mesh = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uOn: { value: 0 }, uScale: { value: 1 } },
    transparent: true, depthWrite: false, fog: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec3 look; uniform float uT, uScale; varying float vK;
      void main() {
        vec4 mv = modelViewMatrix * vec4( position, 1. );
        vK = .8 + .2 * sin( uT * look.z * 2. + look.y );
        // from far away still a clear point, close by not a ball
        gl_PointSize = clamp( 170. * look.x / - mv.z, 3.2, 12. ) * uScale;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uOn; varying float vK;
      void main() {
        float r = length( gl_PointCoord - .5 ) * 2., k = ( ( 1. - smoothstep( .18, .4, r ) ) + .35 * ( 1. - smoothstep( .2, 1., r ) ) ) * vK * uOn;
        gl_FragColor = vec4( vec3( 1.3, 1.16, .86 ) * min( k, 1. ), min( k, 1. ) );
      }`
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.visible = false; scene.add(mesh);
  return mesh;
}

// on: 0 by day … 1 at night; time in seconds; scale: the renderer's pixel ratio
export function updateSeaLights(on, time, scale = 1) {
  if (on <= .01) { if (lights) lights.visible = false; return; }
  if (!lights && !failed) { try { lights = build(); } catch (error) { failed = true; console.error(error); } }
  if (!lights) return;
  const u = lights.material.uniforms; lights.visible = true; u.uOn.value = on; u.uT.value = time; u.uScale.value = scale;
}
export const seaLightCount = () => lights?.geometry.attributes.position.count ?? 0;
