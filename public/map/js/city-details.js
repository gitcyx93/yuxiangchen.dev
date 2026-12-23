import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { renderer,scene } from './scene.js';
import { cityHouses } from './city.js';
import { HOUSE_FOOTPRINTS } from './house-footprints.js';
import { placeHouse, houseScale, hasMidForm, standsAsPart } from './houses.js';
import { seedFor } from './random.js';
import { setFade } from './fade.js';
import { stageTileObjectFade } from './tile-object-fade.js';
import { markKind } from './show-law.js';

const C = { frame: 0xe5ded0, glass: 0x607b80, wood: 0x826449, metal: 0x89948e,
  stone: 0xb3afa1, dark: 0x534b43, pot: 0xb77b60, leaf: 0x758d68, sign: 0xf5edda };
const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, flatShading: true });
const meshes = [];
function colour(g, hex) {
  const geometry = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), colours = [];
  for (let i = 0; i < geometry.attributes.position.count; i++) colours.push(c.r, c.g, c.b);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.deleteAttribute('uv'); return geometry;
}
function box(p, w, h, d, x, y, z, hex, turn = 0) {
  p.push(colour(new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y + h / 2, z), hex));
}
function window(p, x, y, z, w, h, turn) {
  const nx = Math.sin(turn), nz = Math.cos(turn);
  box(p, w + .002, h + .002, .0008, x, y - .001, z, C.frame, turn);
  box(p, w, h, .0008, x + nx * .0005, y, z + nz * .0005, C.glass, turn);
  box(p, .0011, h, .0007, x + nx * .001, y, z + nz * .001, C.frame, turn);
  if (h > .017) box(p, w, .001, .0007, x + nx * .001, y + h * .56, z + nz * .001, C.frame, turn);
  box(p, w + .0035, .0013, .0025, x + nx * .0005, y - .002, z + nz * .0005, C.stone, turn);
}
function sideWindows(p, x, zs, ys, w, h, side = 1) {
  for (const z of zs) for (const y of ys) window(p, x, y, z, w, h, side * Math.PI / 2);
}
function gutters(p, width, depth, y) {
  for (const side of [-1, 1]) box(p, width, .0017, .002, 0, y - .002, side * depth / 2, C.metal);
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - .005), z = depth / 2 - .003;
    box(p, .0014, y - .004, .0014, x, .002, z, C.metal);
    box(p, .0014, .0014, .005, x, .0014, z + .0015, C.metal);
  }
}
function vent(p, x, y, z) {
  box(p, .013, .007, .010, x, y, z, C.frame);
  for (const dy of [.0015, .004]) box(p, .009, .0009, .0008, x, y + dy, z + .0053, C.metal);
  box(p, .0145, .001, .0115, x, y + .007, z, C.metal);
}
function planter(p, x, z) {
  p.push(colour(new THREE.CylinderGeometry(.0035, .0028, .0045, 7).translate(x, .00225, z), C.pot));
  p.push(colour(new THREE.IcosahedronGeometry(.005, 1).scale(1, .65, .85).translate(x, .0065, z), C.leaf));
}

// Attachments fill the blank side walls and roof edges of the existing models.
// Their local origin and instance transform are exactly the house's own frame (houses.js placeHouse).
// They fit the icon (house-models.js). They are only large enough to show nearer than a house changes to its middle
// form (mid-swap.js), whose walls and eaves are elsewhere and which has its own windows and gutters: a type with one
// gets no windows or gutters here, else they hang in the air beside it.
function frontageGeometry(type, planted, fitted = !hasMidForm(type)) {
  const p = [];
  switch (type) {
    case 'home':
      if (fitted) {
        sideWindows(p, -.038, [-.012, .012], [.012], .014, .012, -1);
        sideWindows(p, .0395, [-.003], [.008], .016, .012);
        gutters(p, .093, .078, .032);
      }
      if (planted) planter(p, .027, .043);
      break;
    case 'town':
      if (fitted) {
        for (const side of [-1, 1]) sideWindows(p, side * .033, [-.014, .014], [.009, .040], .014, .012, side);
        gutters(p, .078, .078, .058);
      }
      if (planted) planter(p, -.029, .043);
      break;
    case 'block':
      sideWindows(p, -.0495, [-.019, .019], [.014, .038, .062, .086], .020, .012, -1);
      vent(p, .026, .107, -.017);
      break;
    case 'rowhouse':
      for (const side of [-1, 1]) sideWindows(p, side * .0795, [-.016, .016], [.041], .020, .013, side);
      gutters(p, .176, .090, .060);
      if (planted) { planter(p, -.070, .047); planter(p, .036, .047); }
      break;
    case 'shop':
      for (const side of [-1, 1]) sideWindows(p, side * .0565, [-.021, .007], [.013], .019, .017, side);
      gutters(p, .130, .094, .044);
      box(p, .012, .003, .001, -.024, .0365, .0415, C.sign);
      box(p, .026, .0012, .001, .004, .0374, .0415, C.sign);
      if (planted) planter(p, -.052, .050);
      break;
    case 'corner':
      sideWindows(p, -.0495, [-.023, .011], [.010, .046], .019, .013, -1);
      gutters(p, .115, .103, .066);
      box(p, .022, .003, .0015, -.020, .0325, .059, C.sign);
      break;
    case 'apartment':
      sideWindows(p, -.0685, [-.020, .016], [.014, .046, .078], .019, .019, -1);
      sideWindows(p, .0685, [.016], [.014, .046, .078], .019, .019);
      vent(p, -.034, .110, -.014); vent(p, -.010, .110, -.014);
      if (planted) planter(p, .025, .055);
      break;
    case 'office':
      for (const side of [-1, 1]) sideWindows(p, side * .0605, [-.023, .020], [.015, .045], .026, .019, side);
      sideWindows(p, -.0565, [-.026, .006], [.085, .111, .137], .021, .016, -1);
      vent(p, -.034, .164, .011);
      break;
    case 'warehouse':
      sideWindows(p, -.0825, [-.039, -.013, .013, .039], [.030], .018, .008, -1);
      for (const x of [-.060, -.020, .020, .060]) box(p, .0018, .033, .001, x, .002, -.0617, C.metal);
      break;
    case 'civic':
      for (const side of [-1, 1]) sideWindows(p, side * .0905, [-.023, .018], [.014], .022, .022, side);
      gutters(p, .208, .134, .045);
      if (planted) { planter(p, -.070, .065); planter(p, .070, .065); }
      break;
    default: return null;
  }
  if (!p.length) return null;
  const g = mergeGeometries(p);
  p.forEach(part => part.dispose());
  g.computeBoundingSphere(); return g;
}

export function buildCityDetails(items = cityHouses()) {
  items = items.filter(h => !h.nearScene); // (古町's houses: their scene lays its own, city-block.js)
  for (const mesh of meshes) {
    scene.remove(mesh);mesh.geometry.dispose();
    if(!mesh.userData.tileObjectFade)mesh.material.dispose();
    mesh.customDepthMaterial?.dispose();
  }
  meshes.length = 0;
  const groups = new Map();
  for (const house of items) {
    if (standsAsPart(house)) continue; // (the art lab's part has its own windows and gutters)
    const planted = seedFor('city-threshold', house.x, house.z) % 4 === 0;
    const key = house.type + (planted ? ':planted' : ':plain');
    if (!groups.has(key)) groups.set(key, { type: house.type, planted, items: [] });
    groups.get(key).items.push(house);
  }
  const matrix = new THREE.Matrix4();
  let houses = 0;
  for (const { type, planted, items: list } of groups.values()) {
    const geometry = frontageGeometry(type, planted); if (!geometry) continue;
    geometry.setAttribute('aDelay', new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1));
    geometry.setAttribute('aCityLimit', new THREE.InstancedBufferAttribute(Float32Array.from(list, it => it.cityLimit ?? 1e5), 1));
    geometry.setAttribute('aCityRegion', new THREE.InstancedBufferAttribute(Float32Array.from(list, it => it.cityRegion || 0), 1));
    geometry.setAttribute('aCityDetailHeight', new THREE.InstancedBufferAttribute(Float32Array.from(list,
      it => HOUSE_FOOTPRINTS[it.type].height * houseScale(it) * (it.sy || 1)), 1));
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    mesh.name = 'city-frontage-' + type + (planted ? '-planted' : '');
    mesh.userData.cityViewRole = 'house'; markKind(mesh, 'house');
    list.forEach((it, i) => mesh.setMatrixAt(i, placeHouse(it, matrix)));
    mesh.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = true;
    stageTileObjectFade(mesh,renderer,'frontage');
    setFade(mesh, 1); scene.add(mesh); meshes.push(mesh); houses += list.length;
  }
  return { houses, batches: meshes.length };
}
