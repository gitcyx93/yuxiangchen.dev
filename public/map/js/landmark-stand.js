import * as THREE from 'three';
import { FAR_VIEW } from './far-view.js';
import { FAR_DETAIL } from './far-detail.js';
import { smooth } from './scale-law.js';

const stand = FAR_VIEW.stand, plate = stand.plate;
export const STAND_ON = FAR_VIEW.on && FAR_DETAIL.on && stand.on;
export const stands = s => STAND_ON && !!s.signature && stand.tiers.includes(s.tier);
// Aiming at a pin should reveal that site rather than a neighbour of the same tier (Naeba / Kiyotsu).
// Outside the small centre target, retain spread order so a pan doesn't continually reshuffle the map.
export function standRank(s, x, y) {
  if (!STAND_ON) return s.rank;
  if (!stands(s)) return 1000 + s.rank;
  const aim = s.standW > .5 ? Math.hypot(x, y) / plate.radius[s.tier] : Infinity;
  return (s.tier === 'S' ? 0 : 100) + (aim < 1 ? aim : s.rank + 1);
}
export const groundLimit = native => STAND_ON ? native * stand.groundMax : Infinity;
export const groundScale = (s, wanted, native) => stand.tiers.includes(s.tier)
  ? Math.min(wanted, groundLimit(native)) : wanted;

function subject(s) {
  if (!s.site) return s.model.userData.signPiece || s.model;
  const feature = s.site.features.find(f => f.legacy || f.anchor.userData.part === stand.pieces[s.id]);
  return feature?.visual || s.site.landscape;
}

// Only the root gets a new pose. Share each child's local matrix, geometry and live seasonal material,
// not its world matrix, shadow caster or close-range replacement. The site keeps its own picking and footprint.
function replica(s, root, animations) {
  const skip = new Set([...(s.contextParts || []), ...(s.near?.meshes || []), s.fine?.group]);
  // Show the festival itself on the stand, even when the real launch site has its daytime sign.
  // Keep the live burst matrices; the paper sign and fireworks must not both contribute to the fit.
  const event = s.id === 'nagaoka' && animations.some(a => a.kind === 'night' && a.o.parent === root);
  const modes = event ? new Map(animations.map(a => [a.o, a.kind])) : null;
  const links = [], model = new THREE.Group();
  function visit(source, parent) {
    const mode = modes?.get(source);
    if (mode === 'day' || skip.has(source) || source.userData.detailStage || source.isSprite || source.userData.fineLamp) return;
    let copy;
    if (source.isInstancedMesh) {
      copy = new THREE.InstancedMesh(source.geometry, source.material, 0);
      copy.instanceMatrix = source.instanceMatrix;
      copy.instanceColor = source.instanceColor;
      copy.count = source.count;
    } else copy = source.isMesh ? new THREE.Mesh(source.geometry, source.material) : new THREE.Group();
    copy.matrixAutoUpdate = false;
    // Measure the largest pulse, not the 0.7–1.0 scale that happened to be on screen at first sight.
    if (mode === 'burst') copy.matrix.makeTranslation(source.position);
    else copy.matrix = source.matrix;
    copy.userData.moving = source.userData.anim;
    parent.add(copy);
    links.push({ source, copy, show: mode === 'night' });
    for (const child of source.children) visit(child, copy);
  }
  root.updateWorldMatrix(true, true);
  for (const child of root.children) visit(child, model);
  model.updateMatrixWorld(true);
  return { model, links, event };
}

// Measure the entire footprint in the model's own XZ plane, including trees and instance offsets. A screen
// bounding box cannot say where the back row stands. Bake the short contact shade into the turned top's vertices.
function fit(model, water) {
  const bounds = new THREE.Box3(), v = new THREE.Vector3(), matrix = new THREE.Matrix4(), points = [];
  let seat = Infinity;
  model.traverse(o => {
    if (!o.isMesh) return;
    // A paddle enters the water, it isn't the foot of the boat. Likewise moving fireworks aren't the rack.
    let moving = false;
    for (let p = o; p !== model; p = p.parent) moving ||= p.userData.moving;
    const pos = o.geometry.attributes.position;
    for (let j = 0; j < (o.isInstancedMesh ? o.count : 1); j++) {
      if (o.isInstancedMesh) { o.getMatrixAt(j, matrix); matrix.premultiply(o.matrixWorld); }
      else matrix.copy(o.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
        bounds.expandByPoint(v);
        if (!moving) seat = Math.min(seat, v.y);
        points.push(v.x, v.y, v.z);
      }
    }
  });
  if (!Number.isFinite(seat)) seat = bounds.min.y;
  const center = bounds.getCenter(v);
  const sin = Math.sin(plate.pitch), cos = Math.cos(plate.pitch);
  let radius = 0, projected = 0;
  for (let i = 0; i < points.length; i += 3) {
    const z = points[i + 2] - center.z;
    radius = Math.max(radius, Math.hypot(points[i] - center.x, z));
    projected = Math.max(projected, (points[i + 1] - seat) * cos - z * sin);
  }
  // One uniform scale for the whole exhibit. A deep model's back edge can reach above its nominal height.
  const scale = Math.min(.92 / radius, 2 * plate.heightPerDiameter / (bounds.max.y - seat),
    2 * plate.topPerDiameter / projected);
  model.position.set(-center.x, -seat, -center.z).multiplyScalar(scale);
  model.scale.setScalar(scale);
  const n = 48, shade = new Float32Array(n * n), contacts = new Float32Array(n * n);
  const top = Math.max(sin, projected * scale);
  for (let i = 0; i < points.length; i += 3) {
    const y = (points[i + 1] - seat) * scale;
    if (y < 0 || y > .35) continue;
    const x = Math.round(((points[i] - center.x) * scale + 1) * n / 2);
    const z = Math.round(((points[i + 2] - center.z) * scale + 1) * n / 2);
    contacts[z * n + x] = Math.max(contacts[z * n + x], .68 * Math.exp(-y * 6));
  }
  for (let i = 0; i < contacts.length; i++) {
    if (!contacts[i]) continue;
    const x = i % n, z = Math.floor(i / n);
    for (let a = Math.max(0, x - 5); a <= Math.min(n - 1, x + 5); a++) {
      for (let b = Math.max(0, z - 5); b <= Math.min(n - 1, z + 5); b++) {
        const d = ((a - x) ** 2 + (b - z) ** 2) / 11;
        shade[b * n + a] = Math.max(shade[b * n + a], contacts[i] * Math.exp(-d));
      }
    }
  }
  return {
    shade: (x, z) => 1 - shade[Math.round((z + 1) * n / 2) * n + Math.round((x + 1) * n / 2)],
    depth: water ? (seat - bounds.min.y) * scale : 0, top,
  };
}

const finish = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78 });
function turned(profile, segments, shade, arc = 2 * Math.PI) {
  const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments, Math.PI - arc / 2, arc);
  const pos = geo.attributes.position, colors = [], color = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const [r, y, tint] = profile[i % profile.length];
    color.setHex(tint);
    if (shade && !y && r < .94) color.multiplyScalar(shade(pos.getX(i), pos.getZ(i)));
    colors.push(color.r, color.g, color.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(geo, finish);
}

// The open side faces the viewer. The dark lining curves up behind the burst, so thin light trails
// don't disappear into bright snow or map lettering. Nothing is attached to the actual launch site.
function nightLining() {
  const { floor, sky, radius: r, height: h, arc } = plate.night;
  const shell = turned([[r, 0, floor], [r, h - .04, sky], [r - .01, h, plate.edge], [r - .04, h, plate.gold],
    [r - .06, h - .03, sky], [r - .06, h * .65, sky], [r - .06, .08, floor], [r - .08, 0, floor]], 48, null, arc);
  const { position, uv } = shell.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i) * 2 - 1;
    position.setY(i, position.getY(i) * Math.sqrt(1 - u * u));
  }
  shell.geometry.computeVertexNormals();
  return shell;
}

function makeStand(s, animations) {
  const root = subject(s), { model, links, event } = replica(s, root, animations);
  const water = s.id === 'ogi', { shade, depth, top: modelTop } = fit(model, water);
  if (event) for (const { source, copy } of links) copy.matrix = source.matrix;
  const { ivory, edge, foot, pitch, stem } = plate;
  const h = Math.max(plate.thickness, depth + .04);
  const trim = s.tier === 'S' ? plate.gold : edge;
  const r = event ? plate.radius.S : plate.radius[s.tier];
  const face = event ? plate.night.floor : water ? plate.water : ivory;
  const top = Array.from({ length: 25 }, (_, i) => [.93 * (1 - i / 24), 0, face]);
  const tray = turned([[0, -h, foot], [.88, -h, foot], [.95, -h + .02, edge], [.98, -h + .06, ivory],
    [1, -.16, ivory], [1, -.12, trim], [1, -.075, trim], [.99, -.03, ivory], [.97, -.008, ivory], [.95, 0, ivory], ...top], 64, shade);
  tray.scale.setScalar(r);
  tray.add(model);
  let back = modelTop;
  if (event) {
    tray.add(nightLining());
    back = Math.max(back, plate.night.radius * Math.sin(pitch) + plate.night.height * Math.cos(pitch));
  }
  const front = r * (Math.sin(pitch) + h * Math.cos(pitch));
  const pin = turned([[0, -4, foot], [5, -3, foot], [7, -1, trim], [7, 1, ivory], [5, 3, ivory],
    [2, 4, trim], [1.7, stem + front, trim], [0, stem + front, edge]], 24);
  pin.position.y = -front - stem;
  const group = new THREE.Group();
  group.name = 'stand-plate:' + s.id;
  group.add(tray, pin);
  return { group, tray, pin, links, radius: r, front, top: back * r + 3, rise: front + stem };
}

const eye = new THREE.Vector3(), towardCamera = new THREE.Vector3(), forward = new THREE.Vector3(0, 0, 1);
export function layPlates(spots, scene, camera, height, animations = []) {
  camera.updateMatrixWorld();
  const per = 2 * Math.tan(camera.fov * Math.PI / 360) / height;
  for (const s of spots) {
    if (!stands(s)) continue;
    eye.copy(s.model.position);
    eye.y = s.ground;
    eye.applyMatrix4(camera.matrixWorldInverse);
    const depth = -eye.z;
    const margin = Math.min(height * camera.aspect / 2 - Math.abs(eye.x) / (depth * per),
      height / 2 - eye.y / (depth * per) - 72, height / 2 + eye.y / (depth * per));
    const w = s.plateWeight = depth > 0 ? s.standW * (s._drawn ?? s._fv ?? 1) * smooth(margin, 0, 54) : 0;
    if (w < .01) {
      if (s.plate) s.plate.visible = false;
      s.onPlate = false;
      continue;
    }
    if (!s.stand) {
      s.stand = makeStand(s, animations);
      s.plate = s.stand.group;
      s.plateFoot = new THREE.Vector3();
      scene.add(s.plate);
    }
    const { group, tray, pin, links, rise, front } = s.stand;
    for (const { source, copy, show } of links) {
      copy.visible = show || source.visible;
      if (copy.isMesh) copy.material = source.material;
      if (copy.isInstancedMesh) copy.count = source.count;
    }
    // Move along the viewing ray so terrain can't clip the close-up. Its bottom pin still projects to the
    // original site. The entire assembly folds into that single point as the real site comes into view.
    const unit = depth * per * .5;
    eye.multiplyScalar(.5);
    const lift = front * w + plate.stem * (1 - (1 - w) ** 3);
    pin.position.y = -lift / w;
    pin.scale.y = lift / (rise * w);
    eye.y += lift * unit;
    // Compensate for perspective at the edges of the picture without tilting the locating pin.
    tray.quaternion.setFromUnitVectors(forward, towardCamera.copy(eye).negate().normalize());
    tray.rotateX(plate.pitch);
    group.position.copy(eye).applyMatrix4(camera.matrixWorld);
    group.quaternion.copy(camera.quaternion);
    group.scale.setScalar(unit * w);
    group.visible = true;
    group.updateMatrixWorld(true);
    s.onPlate = w > .3;
    eye.y -= (front * w - 2) * unit;
    s.plateFoot.copy(eye).applyMatrix4(camera.matrixWorld);
  }
}
