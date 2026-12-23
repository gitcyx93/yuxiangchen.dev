// The Japanese farmstead version of the pilot patch (?review=cozy&village=japan): a 中門造り farmhouse under thatch, a
// neighbour whose thatch is sheathed in red tin, a storehouse, a barn, terraced paddies on both sides of the farm road,
// a はさ木 row, a 杉 windbreak, utility poles, a roadside 地蔵. Same contract as buildPatch: returns {near, exclusions}.
import * as T from 'three';
import { Kit, rng, chumonHouse, kura, barn, keiTruck } from './japan.js';
import { createTree } from './vegetation.js';
import { createMeadow, pathCenterAt } from './meadow.js';
import { cachedSurface, conformMeadow, cloneMaterials } from './patch.js';

// x east, z south, patch units. rot: radians about y.
const BUILDINGS = [
  { make: () => chumonHouse({ seed: 11, roof: 'thatch' }), x: -7, z: -4, rot: 0, s: 1 },
  { make: () => chumonHouse({ seed: 23, roof: 'tinRed' }), x: 10, z: -9.5, rot: 0, s: .86 },
  { make: () => kura({ seed: 5 }), x: -16, z: -10, rot: 0, s: 1 },
  { make: () => barn({ seed: 8, roof: 'tinBlue' }), x: 15.4, z: .6, rot: 0, s: .95 },
  { make: () => keiTruck({ seed: 4 }), x: 9.2, z: 1.6, rot: .35, s: 1 },
];
// terraced paddy groups: x range, the z lines between terraces (they wander like contours)
const TERRACES = [
  { x0: -18.6, x1: -6.4, lines: [5.6, 9.6, 13.7, 18.4], seed: 3 },
  { x0: 5.8, x1: 18.6, lines: [6.8, 10.4, 14.4, 18.6], seed: 9 },
];
const PLOT = { x0: -17.4, x1: -11.2, z0: .9, z1: 4.4 };
const SUGI = [[-13, -13.5, 9], [-10.4, -14.6, 10], [-8, -13.2, 8.4], [-5.6, -14.8, 9.6], [-3.4, -13.4, 8], [-18.4, -15.8, 9.4], [-15.4, -16.8, 10.4],
  [5.8, -16.4, 9], [8.4, -17.6, 10.2], [11.2, -16.2, 8.6], [14, -17.4, 9.8], [16.8, -15.8, 9], [-1.2, -17.8, 9]];
const TREES = [[-19, -3.4, 5.6, 'broadleaf', 3], [18.6, -6.4, 6.2, 'broadleaf', 7], [-1.6, -11.8, 5.2, 'blossom', 13], [17.8, -18.6, 6.6, 'broadleaf', 21]];
const KAKI = [-1.4, -6.6]; // the persimmon by the house

function placed(group, b, surface) {
  group.rotation.y = b.rot; group.scale.setScalar(b.s); group.position.set(b.x, 0, b.z); group.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(group), pts = [];
  for (const fx of [.15, .5, .85]) for (const fz of [.15, .5, .85]) pts.push(surface(T.MathUtils.lerp(box.min.x, box.max.x, fx), T.MathUtils.lerp(box.min.z, box.max.z, fz)));
  const top = Math.max(...pts), low = Math.min(...pts); group.position.y = top; group.userData.cozyKind = 'house'; group.userData.anchor = [b.x, b.z];
  return { box, top, low };
}

// rice plant: a tuft of seven blades
function riceGeometry() {
  const P = [], r = rng('rice');
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2 + r() * .4, lean = .12 + r() * .25, h = .75 + r() * .35, w = .035;
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz * w, pz = dx * w, tx = dx * lean, tz = dz * lean;
    P.push(-px, 0, -pz, px, 0, pz, tx, h, tz);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * .3, 1, n.getZ(i) * .3); // lit like a canopy
  g.normalizeNormals?.(); return g;
}
const inPoly = (x, z, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };

function terraces(k, surface, exclusions) {
  const paddies = [];
  for (const t of TERRACES) {
    const r = rng(t.seed), line = (i, x) => t.lines[i] + .55 * Math.sin(x * .35 + i * 1.7 + t.seed) + .3 * Math.sin(x * .9 + i);
    for (let i = 0; i < t.lines.length - 1; i++) {
      const poly = [], N = 22, xa = t.x0 + r() * .6, xb = t.x1 - r() * .6;
      for (let s = 0; s <= N; s++) { const x = T.MathUtils.lerp(xa, xb, s / N); poly.push([x, line(i, x) + .3]); }
      for (let s = N; s >= 0; s--) { const x = T.MathUtils.lerp(xa, xb, s / N); poly.push([x, line(i + 1, x) - .3]); }
      // round the four corners a little
      for (const c of [0, N, N + 1, 2 * N + 1]) { const prev = poly[(c + poly.length - 1) % poly.length], next = poly[(c + 1) % poly.length]; poly[c] = [(prev[0] + poly[c][0] * 2 + next[0]) / 4, (prev[1] + poly[c][1] * 2 + next[1]) / 4]; }
      let hi = -1e9, lo = 1e9; for (const [x, z] of poly) { const h = surface(x, z); hi = Math.max(hi, h); lo = Math.min(lo, h); }
      for (let s = 0; s < 40; s++) { const x = T.MathUtils.lerp(xa, xb, r()), z = T.MathUtils.lerp(line(i, x), line(i + 1, x), r()); if (inPoly(x, z, poly)) hi = Math.max(hi, surface(x, z)); }
      paddies.push({ poly, level: hi + .1, lo, xa, xb });
      const zs = poly.map(p => p[1]); exclusions.push({ x: (xa + xb) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, halfWidth: (xb - xa) / 2 + .2, halfDepth: (Math.max(...zs) - Math.min(...zs)) / 2 + .2 });
    }
  }
  const rice = [], tint = new T.Color();
  paddies.forEach((p, n) => {
    const shape = new T.Shape(p.poly.map(([x, z]) => new T.Vector2(x, -z))), g = new T.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, p.level, 0);
    const v = .9 + (n % 3) * .05; k.add('paddy', g, new T.Color(v, v, v).getHex());
    // levee (畦) along the rim and the earth bank down to the ground below
    for (let i = 0; i < p.poly.length; i++) {
      const [x0, z0] = p.poly[i], [x1, z1] = p.poly[(i + 1) % p.poly.length], len = Math.hypot(x1 - x0, z1 - z0); if (len < .01) continue;
      const nx = (z1 - z0) / len, nz = -(x1 - x0) / len, cx = (x0 + x1) / 2 + nx * .1, cz = (z0 + z1) / 2 + nz * .1;
      k.box('levee', [cx, p.level + .03, cz], [len + .12, .16, .3], [0, -Math.atan2(z1 - z0, x1 - x0), 0]);
      const b0 = Math.min(surface(x0 + nx * .25, z0 + nz * .25), p.lo) - .25, b1 = Math.min(surface(x1 + nx * .25, z1 + nz * .25), p.lo) - .25;
      const bank = new T.BufferGeometry(), o = .25;
      bank.setAttribute('position', new T.Float32BufferAttribute([x0 + nx * o, p.level + .1, z0 + nz * o, x1 + nx * o, p.level + .1, z1 + nz * o, x1 + nx * (o + .25), b1, z1 + nz * (o + .25),
        x0 + nx * o, p.level + .1, z0 + nz * o, x1 + nx * (o + .25), b1, z1 + nz * (o + .25), x0 + nx * (o + .25), b0, z0 + nz * (o + .25)], 3));
      bank.computeVertexNormals(); k.add('earth', bank, 0x5e6a3a);
    }
    // rice in rows, 0.24 apart
    const zs = p.poly.map(q => q[1]), r = rng(n + 40);
    for (let z = Math.min(...zs) + .2; z < Math.max(...zs); z += .24) for (let x = p.xa + .25; x < p.xb - .1; x += .2) {
      const px = x + (r() - .5) * .03, pz = z + Math.sin(x * .3) * .05; if (!inPoly(px, pz, p.poly)) continue;
      rice.push([px, p.level, pz, r() * Math.PI * 2, .55 + r() * .2, tint.setHSL(.2 + r() * .03, .5, .45 + r() * .1).getHex()]);
    }
  });
  return { paddies, rice };
}

function riceMeshes(rice) {
  const g = riceGeometry(), out = [], o = new T.Object3D(), c = new T.Color();
  for (const [name, sc] of [['jp-rice', 1], ['jp-seedling', .32]]) {
    const m = new T.InstancedMesh(g, new T.MeshStandardMaterial({ color: 0xffffff, roughness: .85, side: T.DoubleSide }), rice.length);
    m.material.name = name; m.name = name;
    rice.forEach(([x, y, z, a, s, col], i) => { o.position.set(x, y, z); o.rotation.set(0, a, 0); o.scale.set(s * sc * 1.1, s * sc, s * sc * 1.1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setHex(col)); });
    m.castShadow = name === 'jp-rice'; m.receiveShadow = true; m.computeBoundingBox(); m.computeBoundingSphere(); out.push(m);
  }
  return out;
}

function sugi(k, x, y, z, h, r) {
  k.shape('cyl', 'bark', [x, y + h * .3, z], [.32, h * .6, .32]);
  const tiers = 7;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers, rad = (1 - t) * h * .16 + .25, y0 = y + h * (.22 + .78 * t), hh = h * .26 * (1 - t * .45);
    const g = new T.ConeGeometry(rad * (.9 + r() * .2), hh, 7, 2, false);
    const p = g.attributes.position; for (let j = 0; j < p.count; j++) { const yy = p.getY(j); if (yy < hh / 2 - .01) { const f = 1 + (r() - .5) * .35; p.setX(j, p.getX(j) * f); p.setZ(j, p.getZ(j) * f); p.setY(j, yy + (r() - .5) * .12); } }
    g.rotateY(r() * 6).translate(x + (r() - .5) * .15, y0 + hh / 2, z + (r() - .5) * .15); g.computeVertexNormals(); k.add('sugi', g);
  }
}

function hasagi(k, surface, x0, z0, x1, z1) {
  const n = 8, rungs = [.72, 1.08, 1.44, 1.8, 2.16], pts = [];
  for (let i = 0; i < n; i++) { const t = i / (n - 1), x = T.MathUtils.lerp(x0, x1, t), z = T.MathUtils.lerp(z0, z1, t) + Math.sin(i * 2.1) * .12; pts.push([x, surface(x, z), z]); }
  for (const [x, y, z] of pts) {
    k.shape('cyl', 'bark', [x, y + 1.9, z], [.18, 3.8, .18], [(k.r() - .5) * .05, 0, (k.r() - .5) * .05]);
    for (let j = 0; j < 6; j++) k.shape('sphere', 'hasaTop', [x + (k.r() - .5) * .7, y + 3.5 + k.r() * .9, z + (k.r() - .5) * .7], [.55 + k.r() * .4, .5 + k.r() * .4, .55 + k.r() * .4]);
  }
  for (let i = 0; i < n - 1; i++) {
    const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), yaw = -Math.atan2(bz - az, bx - ax);
    for (const h of rungs) {
      const y = (ay + by) / 2 + h; k.shape('cyl', 'bamboo', [(ax + bx) / 2, y, (az + bz) / 2], [.06, len + .1, .06], [0, yaw, Math.PI / 2]);
      // sheaves: autumn only (the shader hides them otherwise); each an inverted V of rice hung over the pole
      for (let s = .1; s < len - .05; s += .13) {
        const t = s / len, x = T.MathUtils.lerp(ax, bx, t), z = T.MathUtils.lerp(az, bz, t), sz = .2 + k.r() * .05;
        for (const side of [1, -1]) {
          const ox = Math.sin(-yaw) * side * .07, oz = Math.cos(-yaw) * side * .07;
          k.box('sheaf', [x + ox, y - .17, z + oz], [.11, .36, .09], [side * .22, yaw, 0], undefined, 'autumn');
        }
        void sz;
      }
    }
  }
}

function utilityPoles(k, surface, exclusions, house) {
  const zs = [-18, -6.5, 5, 16.5], tops = [];
  for (const z of zs) {
    const x = pathCenterAt(z, exclusions) - 2.15, y = surface(x, z), h = 6.4;
    k.shape('cyl', 'pole', [x, y + h / 2, z], [.17, h, .17]);
    k.box('pole', [x, y + h - .35, z], [.08, .08, 1.3], undefined, 0x7f7c75);
    for (const s of [-.55, 0, .55]) k.shape('cyl', 'white', [x, y + h - .25, z + s], [.07, .12, .07]);
    k.box('pole', [x + .14, y + h - 1.4, z], [.16, .45, .3], undefined, 0x8e8b83); // transformer-ish box
    tops.push([x, y + h - .2, z]);
  }
  const wire = (a, b, sag) => { const m = new T.Vector3().lerpVectors(a, b, .5); m.y -= sag; const c = new T.QuadraticBezierCurve3(a, m, b); k.add('cable', new T.TubeGeometry(c, 16, .018, 4, false), 0x1b1b1b); };
  for (let i = 0; i < tops.length - 1; i++) for (const s of [-.55, .55]) wire(new T.Vector3(tops[i][0], tops[i][1], tops[i][2] + s), new T.Vector3(tops[i + 1][0], tops[i + 1][1], tops[i + 1][2] + s), .45);
  if (house) wire(new T.Vector3(...tops[1]), house, .35); // service drop to the farmhouse
}

function jizo(k, x, y, z) {
  k.box('stone', [x, y + .1, z], [.7, .2, .55]);
  k.shape('cyl', 'stone', [x, y + .42, z], [.3, .45, .26], undefined, 0x8b8a84);
  k.shape('sphere', 'stone', [x, y + .74, z], [.24, .26, .24], undefined, 0x8b8a84);
  k.box('red', [x, y + .52, z + .1], [.32, .22, .08], [.25, 0, 0]);
  for (const [dx, dz] of [[-.4, -.35], [.4, -.35], [-.4, .35], [.4, .35]]) k.box('darkWood', [x + dx, y + .6, z + dz], [.07, 1.2, .07]);
  for (const s of [1, -1]) k.box('ridge', [x, y + 1.32, z + s * .28], [1.1, .05, .66], [s * .55, 0, 0], 0x7d2c24);
  k.box('stone', [x + .25, y + .3, z + .2], [.1, .2, .1], undefined, 0x9a978d);
}

function vegetablePlot(k, surface) {
  const { x0, x1, z0, z1 } = PLOT;
  for (let z = z0 + .3; z < z1; z += .58) {
    const y = surface((x0 + x1) / 2, z);
    k.box('soil', [(x0 + x1) / 2, y + .06, z], [x1 - x0, .16, .36]);
    for (let x = x0 + .3; x < x1 - .2; x += .34) k.shape('sphere', 'leafy', [x + (k.r() - .5) * .06, surface(x, z) + .2, z], [.3 + k.r() * .08, .2, .3 + k.r() * .08]);
  }
  for (let x = x0; x <= x1; x += 1.03) k.box('bamboo', [x, surface(x, z0 - .2) + .3, z0 - .2], [.04, .6, .04]); // a low bamboo fence
  k.box('bamboo', [(x0 + x1) / 2, surface(x0, z0) + .5, z0 - .2], [x1 - x0, .03, .03]);
}

export function buildJapanPatch(sampleSurface = () => 0) {
  const surface = cachedSurface(sampleSurface), near = new T.Group(); near.name = 'cozy-near-mother';
  const exclusions = [], buildings = [];
  for (const b of BUILDINGS) {
    const g = b.make(), { box, top, low } = placed(g, b, surface); buildings.push(g); near.add(g);
    const inset = g.name === 'jp-kei-truck' ? 0 : .9;
    exclusions.push({ x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2, halfWidth: (box.max.x - box.min.x) / 2 - inset, halfDepth: (box.max.z - box.min.z) / 2 - inset });
    // fill under each plinth where the ground falls away (in the building's own frame, so it turns and scales with it)
    for (const [x0, x1, z0, z1] of g.userData.plinths || []) {
      const hh = (top - low + .15) / b.s, base = new T.Mesh(new T.BoxGeometry(x1 - x0, hh, z1 - z0), new T.MeshStandardMaterial({ color: 0x77746c, roughness: .97 }));
      base.position.set((x0 + x1) / 2, -hh / 2 + .02, (z0 + z1) / 2); base.name = 'jp-foundation'; base.castShadow = base.receiveShadow = true; g.add(base);
    }
  }
  exclusions.push({ x: (PLOT.x0 + PLOT.x1) / 2, z: (PLOT.z0 + PLOT.z1) / 2, halfWidth: (PLOT.x1 - PLOT.x0) / 2, halfDepth: (PLOT.z1 - PLOT.z0) / 2 });
  const props = new Kit(77, 'jp-props');
  const { rice } = terraces(props, surface, exclusions);
  const meadow = createMeadow({ seed: 38, exclusions }); conformMeadow(meadow, surface); meadow.userData.cozyKind = 'meadow'; near.add(meadow);
  const r = rng(5);
  for (const [x, z, h] of SUGI) sugi(props, x, surface(x, z), z, h, r);
  hasagi(props, surface, 5.6, 5.0, 18.4, 5.6);
  const wing = buildings[0], eave = new T.Vector3(3.6, 2.1, 4.5).applyMatrix4(wing.matrixWorld);
  utilityPoles(props, surface, exclusions, eave);
  const jx = pathCenterAt(9.5, exclusions) + 2.3; jizo(props, jx, surface(jx, 9.5), 9.5);
  vegetablePlot(props, surface);
  // the persimmon: a broadleaf from the pilot's kit with fruit hung in its crown
  const kaki = createTree({ species: 'broadleaf', seed: 31, height: 5.4 }); kaki.position.set(KAKI[0], surface(...KAKI), KAKI[1]); kaki.userData.cozyKind = 'tree'; near.add(kaki); kaki.updateMatrixWorld(true);
  const kb = new T.Box3().setFromObject(kaki), kc = kb.getCenter(new T.Vector3()), ks = kb.getSize(new T.Vector3());
  for (let i = 0; i < 60; i++) {
    const a = r() * Math.PI * 2, e = (r() - .3) * 1.2, rad = .82 + r() * .12;
    props.shape('sphere', 'kaki', [kc.x + Math.cos(a) * Math.cos(e) * ks.x / 2 * rad, kc.y + Math.sin(e) * ks.y / 2 * rad, kc.z + Math.sin(a) * Math.cos(e) * ks.z / 2 * rad], [.17, .15, .17]);
  }
  for (const [x, z, height, species, seed] of TREES) { const t = createTree({ height, species, seed }); t.position.set(x, surface(x, z), z); t.userData.cozyKind = 'tree'; t.userData.anchor = [x, z]; near.add(t); }
  near.add(props.finish(), ...riceMeshes(rice));
  cloneMaterials(near);
  return { near, exclusions };
}

// Season for the jp-* meshes, spliced into the pilot's shader (uCozySeason = spring, summer, autumn, winter weights).
// Snow settles on whatever faces up; the paddies go water → green → gold → snow; sheaves only in autumn; the
// persimmons hang on into winter; seedlings stand in the water in spring, the grown rice in summer and autumn.
export function japanSeasonShader(shader, name) {
  const paddy = name.startsWith('jp-paddy'), rice = name === 'jp-rice', seedling = name === 'jp-seedling';
  const sheaf = name.includes('sheaf'), kaki = name.includes('kaki'), levee = name.includes('levee') || name.includes('earth') || name.includes('hasaTop');
  let colour = '';
  if (paddy) colour = `vec3 jpS=uCozySeason.x*vec3(.20,.30,.36)+uCozySeason.y*vec3(.20,.34,.10)+uCozySeason.z*vec3(.47,.36,.14)+uCozySeason.w*vec3(.5);diffuseColor.rgb*=jpS;`;
  if (rice) colour = `if(uCozySeason.x+uCozySeason.w>.5)discard;diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.55,.95,.45),vec3(.80,.62,.22),uCozySeason.z);`;
  if (seedling) colour = `if(uCozySeason.x<.5)discard;diffuseColor.rgb*=vec3(.75,1.,.6);`;
  if (sheaf) colour = `if(uCozySeason.z<.5)discard;`;
  if (kaki) colour = `if(uCozySeason.z+uCozySeason.w<.5)discard;`;
  if (levee) colour = `diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.38,.16)*(.6+dot(diffuseColor.rgb,vec3(.33))),uCozySeason.z*.5);`;
  shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + colour);
  if (paddy) shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.08,uCozySeason.x);');
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `{vec3 jpN=inverseTransformDirection(normal,viewMatrix);
 float jpUp=smoothstep(${paddy ? '.2,.5' : '.38,.72'},jpN.y);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.90,.93,.97),uCozySeason.w*jpUp);}
#include <lights_physical_fragment>`);
}
