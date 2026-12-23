// The fishing fleets' lights on the Sea of Japan at night (isaribi): the sign, from any distance, that it is night
// (user 11-10: the scene itself should say whether it is day or night, not only the light). Small fleets lie a few
// kilometres off the coast and around Sado; each boat is one warm point that glows (night-grade.js) and flickers a
// little. They come on with the town lights (daytime.js uLights) and are not drawn by day.
import { createSeaLightParticles } from './particle-nodes.js';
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
  const mesh = createSeaLightParticles({ positions: p, looks: look });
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
export const seaLightCount = () => lights?.geometry.instanceCount ?? 0;
