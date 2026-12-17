// Asset: a gondola lift (ゴンドラ) as the map's far landmarks show it: lattice masts, one cable you can see, the cabins
// hanging from it. Naeba's red cabins, GALA Yuzawa's orange (redesign 12-12: both were boxes laid straight into
// spotmodels.js and could not be seen on the stage).
// In metres. The cable runs from (0, start, 0) toward −x, `length` along the ground and `rise` up. The masts stand on
// the ground under them: ctx.heightAt (scene units, about the asset's own origin, as context.js has it) if the place
// gives one, so on the map they reach down to the real slope; else flat ground at y = 0, as on the stage.
// Drawn plain, for a county away: a mast is a post and its cross-arm, a cabin a box and its glass band.
import * as THREE from 'three';
import { rng } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { Pieces, at, tone, IDENTITY } from '../parts/pieces.js';

const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
defineAsset({ name: 'gondola', label: '缆车（柱、索、厢）', budget: { triangles: 1200 },
  params: { length: { label: '水平长（米）', min: 20, max: 150, step: 1, value: 86 }, rise: { label: '爬升（米）', min: 0, max: 80, step: 1, value: 54 },
    start: { label: '起点离地（米）', min: 2, max: 30, step: .5, value: 13.5 }, masts: { label: '支柱（根）', min: 1, max: 4, step: 1, value: 2 },
    cabins: { label: '吊厢（个）', min: 1, max: 5, step: 1, value: 3 }, colour: { label: '吊厢颜色（0 红 / 1 橙）', min: 0, max: 1, step: 1, value: 0 },
    cabin: { label: '吊厢宽（米）', min: 4, max: 9, step: .1, value: 7.6 } },
  build({ length: L, rise: R, start, masts, cabins, colour, cabin: s }, ctx) {
    const A = ctx.look.albedo.spot, H = ctx.look.albedo.house, P = new Pieces(), F = IDENTITY, u = ctx.unit, r = rng(ctx.seed), v = c => tone(c, .94 + .12 * r()); // (each cabin a shade of its own)
    const ground = (x, z) => ctx.heightAt(x * u, z * u) / u, on = t => new THREE.Vector3(-L * t, start + R * t, 0);
    const a = on(0), b = on(1), run = b.clone().sub(a);
    // the cable: one long bar along the run
    P.box(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(.5), Q.setFromUnitVectors(X, run.clone().normalize()), ONE).premultiply(F), run.length(), .95 + .1 * r(), 1, H.tile);
    // the masts, from a fifth of the way up to near its top end, each a post down to the ground and its cross-arm
    for (let i = 1; i <= masts; i++) { const t = masts > 1 ? .2 + (i - 1) / (masts - 1) * .75 : .5, p = on(t), g = ground(p.x, p.z), h = p.y - g;
      if (h > .5) P.box(at(F, p.x, g + h / 2, p.z), 2.25, h, 2.25, H.tile);
      P.box(at(F, p.x, p.y + .9, p.z), 2.25, 1.8, 9.9, H.tile); }
    // the cabins, hanging under the cable on a short arm: a box in the lift's colour, a dark glass band
    const body = colour ? A.cabinOrange : A.vermilion;
    for (let i = 0; i < cabins; i++) { const p = on((i + .25) / cabins * .95);
      P.box(at(F, p.x, p.y - 2.25, p.z), .63, 4.5, .63, H.tile);
      P.box(at(F, p.x, p.y - 4.5 - s * .45, p.z), s * 1.13, s * .9, s, v(body));
      P.box(at(F, p.x, p.y - 4.5 - s * .3, p.z), s * 1.16, s * .38, s * 1.03, A.glassDeep); }
    const g = new THREE.Group(), m = new THREE.Mesh(P.geometry(), assetMaterial(ctx, { albedo: true, roughness: .7 }));
    m.castShadow = m.receiveShadow = true; g.add(m); g.scale.setScalar(u); return g; } });
