// Asset: the trodden ground of a yard and its paths. Packed earth wherever ctx.keepOff keeps the grass off (the same
// cover flora/grass.js reads, so earth and grass meet without a seam), feathered into the meadow and faded out at the
// disc's rim into whatever ground is already there. Lighter where feet go most (the middle of a path, the yard before
// a veranda), darker toward the grass, with a little grit in the tone. A thin painted layer, in metres, centred on the
// origin; it draws nothing where the cover asks for grass.
import * as THREE from 'three';
import { rng, grassCover } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';

const mixc = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t), smooth = THREE.MathUtils.smoothstep;

defineAsset({ name: 'yard-soil', label: '院土与土路', params: { radius: { label: '半径（米）', min: 4, max: 40, step: 1, value: 12 } },
  budget: { triangles: 40000 },
  build({ radius }, ctx) {
    const C = ctx.look.albedo, u = ctx.unit, n = Math.min(140, Math.ceil(2 * radius / .4)), // about .4 m cells, at most 140 a side
      r = rng(ctx.seed * 7 + 1);
    const g = new THREE.PlaneGeometry(2 * radius, 2 * radius, n, n).rotateX(-Math.PI / 2), p = g.attributes.position, rgba = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), m = grassCover(ctx.keepOff(x * u, z * u)); p.setY(i, ctx.heightAt(x * u, z * u) / u + .004 + .003 * r()); // trodden earth: a few millimetres of grit and ruts
      const bare = smooth(m.remove, .2, .85) * (1 - smooth(Math.hypot(x, z), radius - 3, radius));
      const trodden = smooth(m.remove, .6, 1) * (.75 + .25 * Math.sin(x * .9 + 1.7 * Math.sin(z * .7)));
      rgba.push(...mixc(C.soilWorn, C.soilPacked, trodden).map(v => v * (.93 + .14 * r())), bare);
    }
    g.computeVertexNormals(); g.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
    const mat = assetMaterial(ctx, { albedo: true, roughness: 1 }); mat.transparent = true; mat.depthWrite = false;
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.name = '院土'; mesh.scale.setScalar(u); return mesh; } });
