// The model art (art.js): a town seen from afar has volume. Where the houses are too small to draw, the built-up land
// of the 100 m land-use map (lu100.js) carries low blocks, one for every MASS.cells × MASS.cells cells that are mostly
// built. A block is as tall as the town is dense around it (the share of built land within MASS.core cells), so a
// village is a low crust and the middle of Niigata, Nagaoka or Joetsu stands up as a cluster; each takes the roof
// colours of the houses it stands for, the model's sun and its shadows. They rise as the camera goes out past where
// the houses give way (MASS.within) and sink again coming in, so a house and its block are never both there.
// Nothing here is a real building: the blocks say how much is built, not what.
import { scaleYNodes, townMassSnowNodes, townMassLampNodes, instanceOrigin } from './map-material-nodes.js';
import { diffuseColor, normalWorld, positionWorld, smoothstep as nodeSmooth, fract, vec3, mix, float } from 'three/tsl';
import { riseHeight, nowMoving, STAGE_CHANGE } from './motion-law.js';
import { HOUSE_GLASS } from './house-models.js';
import { DAY_UNIFORMS } from './daytime.js';
import { ROOF_SNOW } from './kit.js';
import * as THREE from 'three';
import { scene, P, SURF, camera, spotShadowChanged, sunShadowTexel } from './scene.js';
import { G100, LU } from './lu100.js';
import { heightAtXZ } from './relief.js';
import { ART } from './art.js';
import { nameLayer } from './far-layers.js';

export const MASS = Object.freeze({ cells: 3, built: .6, core: 9, low: .02, high: .13, within: [9, 16] });
// (midview 12-13; the owner of the round before, looking at Niigata in spring from some 14: 「那个楼也没有任何细节」「也没有
// 过渡的感觉」.) The blocks were boxes in the roof colour all over, walls too, so the centre of Niigata was a crowd of
// red-brown and slate columns; and all of them grew together with the zoom from 9 to 16 (by the camera's distance to its
// target, a uniform), while their shadows kept their full height (the sun's pass did not take the uniform), so from 10
// in the centre lay under the shadows of blocks that had sunk. Now:
//   look: the walls a pale concrete (`wall`, the town's concrete walls, houses.js WALLS.concrete), with a dark band of
//     windows a floor (`floor` map units a storey, the band `band` of it, in the windows' own glass colour, darkened by
//     `glass` so a band reads at a pixel), the roof colour on top only. A block now reads as a building.
//   change: each block rises out of the ground, or sinks into it, once, by the clock (motion-law.js STAGE_CHANGE, the
//     map's own short move: map-rules §3 「出现和消失也用一次设计好的短动作」), when the camera's distance to IT (not to the
//     target) passes `rise` going out or `sink` coming in (apart, so a block at the edge does not bob): the near ones
//     first, a front across the view, each at its own point (its lot, `spread` of the span). How far it is out of the
//     ground is in its instance matrix, so its shadow is as tall as what shows.
export const MASS_LOOK = Object.freeze({ wall: 0xdcd7cb, floor: .03, band: .38, glass: .8, rise: 13.5, sink: 11.5, spread: 2.5 });
const uRise = { value: 0 };
let mesh = null;
const blocks = [];

export function buildTownMass() {
  if (!ART.model || !G100.cls || mesh) return;
  const { cols, rows, cls, west, north, cellLon, cellLat } = G100, n = MASS.cells, bc = Math.floor(cols / n), br = Math.floor(rows / n);
  const built = new Float32Array(bc * br);
  for (let r = 0; r < br; r++) for (let c = 0; c < bc; c++) { let k = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (cls[(r * n + j) * cols + c * n + i] === LU.BUILT) k++;
    built[r * bc + c] = k / (n * n); }
  // how built the surroundings are: a summed-area table over the blocks
  const sat = new Float32Array((bc + 1) * (br + 1));
  for (let r = 0; r < br; r++) for (let c = 0, row = 0; c < bc; c++) { row += built[r * bc + c]; sat[(r + 1) * (bc + 1) + c + 1] = sat[r * (bc + 1) + c + 1] + row; }
  const around = (c, r, h) => { const c0 = Math.max(0, c - h), c1 = Math.min(bc, c + h + 1), r0 = Math.max(0, r - h), r1 = Math.min(br, r + h + 1);
    return (sat[r1 * (bc + 1) + c1] - sat[r0 * (bc + 1) + c1] - sat[r1 * (bc + 1) + c0] + sat[r0 * (bc + 1) + c0]) / ((c1 - c0) * (r1 - r0)); };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const list = [];
  for (let r = 0; r < br; r++) for (let c = 0; c < bc; c++) if (built[r * bc + c] >= MASS.built) list.push(c, r);
  if (!list.length) return;
  const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
  const material = new THREE.MeshStandardMaterial({ roughness: .92, metalness: 0 });
  const L = MASS_LOOK, wallColour = new THREE.Color(L.wall), glassColour = new THREE.Color(HOUSE_GLASS).multiplyScalar(L.glass);
  material.onBeforeCompile = sh => { sh.uniforms.uRise = uRise; scaleYNodes(sh,'uRise');
    // (midview 12-13) walls and their window bands; the instance's own (roof) colour stays on the top only
    sh.mapNodes?.('colour', (U, b) => { const foot = instanceOrigin(b), up = positionWorld.y.sub(foot.y), top = nodeSmooth(.55, .85, normalWorld.y);
      const inBand = nodeSmooth(float(L.band * .5 - .04), float(L.band * .5), fract(up.div(L.floor)).sub(.5).abs()).oneMinus();
      const walls = mix(vec3(wallColour.r, wallColour.g, wallColour.b), vec3(glassColour.r, glassColour.g, glassColour.b), inBand.mul(nodeSmooth(L.floor * .4, L.floor * .7, up)));
      diffuseColor.rgb.assign(mix(walls, diffuseColor.rgb, top)); }); sh.uniforms.uRoofSnow = ROOF_SNOW; sh.uniforms.uLights = DAY_UNIFORMS.uLights; townMassLampNodes(sh); // (night: lit windows on the blocks, art.js MODEL_NIGHT.far)
    townMassSnowNodes(sh); // (地面线 12-10: snow on their tops; the GLSL below has none)
    sh.vertexShader = 'uniform float uRise;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.y *= uRise;'); };
  mesh = new THREE.InstancedMesh(geometry, material, list.length / 2);
  const [x0, z0] = P(west, north), [x1, z1] = P(west + cellLon * n, north - cellLat * n), sx = x1 - x0, sz = z1 - z0;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scale = new THREE.Vector3(), colour = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  // the houses' roof colours (houses.js ROOF_COLOURS), mostly slate
  const ROOFS = [0x76787c, 0x76787c, 0x6c7076, 0x87523a, 0x4e6a85, 0x8a8d90, 0x6f3d33];
  for (let i = 0; i < list.length / 2; i++) {
    const c = list[i * 2], r = list[i * 2 + 1], h1 = hash(c, r), h2 = hash(c + 31, r + 7), h3 = hash(c + 5, r + 91);
    const core = THREE.MathUtils.smoothstep(around(c, r, MASS.core), .28, .78);
    const x = x0 + (c + .5 + (h1 - .5) * .3) * sx, z = z0 + (r + .5 + (h2 - .5) * .3) * sz;
    // a tall one now and then in a town's middle, so its outline is a skyline and not a slab
    const tall = core > .55 && h3 > .86 ? 1.7 + h1 : 1;
    const row = hash(Math.floor(c/4),Math.floor(r/3));
    const heading = ((ART.model ? row : h3) - .5)*.5;
    // Reserve an open strip down the long side of each group, without moving its centre.
    const street = ART.model && (c%4===0 || r%3===0);
    scale.set(Math.abs(sx) * (.52 + .3 * h2) * (street ? .72 : 1),
      (MASS.low + (MASS.high - MASS.low) * core * core) * (.7 + .6 * h3) * tall,
      Math.abs(sz) * (.52 + .3 * h1) * (street ? .81 : 1));
    pos.set(x, SURF + heightAtXZ(x, z), z); q.setFromAxisAngle(up, heading);
    blocks.push({ x: pos.x, y: pos.y, z: pos.z, a: heading, sx: scale.x, sy: scale.y, sz: scale.z, lot: hash(c + 77, r + 13), standing: false, p: 0 });
    mesh.setMatrixAt(i, m.compose(pos, q, scale.setY(1e-4)));
    // Roof materials vary within a street too, even when ridges share a direction.
    const roof = ART.model ? (h3 < .4 ? row : h1) : h1;
    mesh.setColorAt(i, colour.setHex(ROOFS[Math.floor(roof * ROOFS.length)]).multiplyScalar(ART.model ? .65 + .73*h2 : .85+.3*h2));
  }
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'town-mass';
  const group = new THREE.Group(); group.add(mesh); scene.add(group); nameLayer(scene, 'townmass');
  return list.length / 2;
}
// each frame: which blocks stand (by their own distance from the camera), and the ones on the move
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const changedBox = new THREE.Box3(), corner = new THREE.Vector3();
let lastTime = null;
export function updateTownMass(dist) {
  if (!mesh) return;
  uRise.value = 1; // (the rise is in each block's own matrix now)
  const now = performance.now(), dt = lastTime == null ? 0 : Math.min(.1, (now - lastTime) / 1000), L = MASS_LOOK, eye = camera.position;
  lastTime = now;
  let moved = false, up = 0, moving = 0;
  const texel = sunShadowTexel(); changedBox.makeEmpty();
  for (let i = 0; i < blocks.length; i++) { const b = blocks[i], off = (b.lot - .5) * L.spread, d = Math.hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z);
    const standing = d > (b.standing ? L.sink : L.rise) + off;
    // the first frame places them as they are, without a move
    if (lastTime && dt === 0) { b.standing = standing; b.p = standing ? 1 : 0; }
    b.standing = standing;
    const p = Math.max(0, Math.min(1, b.p + (standing ? 1 : -1) * dt / STAGE_CHANGE.seconds));
    if (p !== b.p || b.dirty !== false) { b.p = p; b.dirty = false; moved = true;
      // (fix round 12-13) A block that is down is not drawn at all (scale 0): it was left a ten-thousandth of its
      // height tall at its full footprint, so from 9 the towns round Nagaoka lay strewn with roof-coloured tiles on
      // the ground (the coordinator, of the first fix picture: 「一片片橙红色的斜方块」), and a block near the end of its
      // sinking was the same tile. On the move it keeps its own shape and goes down into the ground whole (its top
      // `h` of its height above its foot), never squeezed flat; the ground hides the rest, and its shadow is as tall
      // as what stands out.
      const h = p <= 0 ? 0 : Math.min(1, riseHeight(p)), k = p <= 0 ? 0 : 1;
      mesh.setMatrixAt(i, M4.compose(V.set(b.x, b.y - (1 - h) * b.sy, b.z), Q.setFromAxisAngle(UP, b.a), S3.set(b.sx * k, b.sy * k, b.sz * k)));
      // (its shadow: only where its top has moved a sun-map texel or more since that was last told)
      const top = h * k * b.sy;
      if (!(Math.abs(top - (b.shadowTop ?? -Infinity)) < texel)) { b.shadowTop = top; const r = Math.hypot(b.sx, b.sz) / 2;
        changedBox.expandByPoint(corner.set(b.x - r, b.y - b.sy, b.z - r)).expandByPoint(corner.set(b.x + r, b.y + b.sy, b.z + r)); }
      if (p > 0 && p < 1) moving++; }
    if (b.p > 0) up++; }
  // A block rising or sinking (the camera moving past its distance, often every frame of a near pan) changes only
  // the blocks' shadow: they are drawn over the saved static sun map like a landmark (scene.js updateSpotShadows),
  // not the whole 4096² map again.
  if (moved) { mesh.instanceMatrix.needsUpdate = true; spotShadowChanged(mesh.parent, { box: changedBox.clone() }); }
  if (moving) nowMoving('entry');
  mesh.visible = up > 0;
}
