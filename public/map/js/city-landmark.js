import * as THREE from 'three';
import { houseShrink, stationScale, citySpotGrow, fittedScale } from './city-layout.js';
import { CITY_GROUP, cityGroupFold, cityGroupGrowth, closeViewWeight, smooth, SPOT_GROW_MIN } from './scale-law.js';
import { CITY_GROUP_SWITCH } from './show-law.js';
import { hallScale } from './sights/city-hall.js';
import { groundLimit } from './landmark-stand.js';
import { STAGE_CHANGE, hopProgress, stageChangeSeconds, reducedMotion, nowMoving } from './motion-law.js';

export const CITY_LANDMARK_STYLE = {
  ...CITY_GROUP, frameAngle: .42, towerHeightRatio: 4,
  station: { x: -.28, z: .54, turn: -Math.PI / 2, scale: .72 },
  market: { x: .69, z: .03, turn: 0, scale: .48 },
  tokiMesse: { x: -.12, z: -.47, turn: 0, scale: .82 }
};
export const CITY_LANDMARK = {
  active: false, blend: 0, distance: 0, pitch: 0,
  center: new THREE.Vector3(), bounds: new THREE.Box3(), labelPosition: new THREE.Vector3(),
  focusTarget: new THREE.Vector3(), focusDistance: 4.4, focusPolarAngle: 1.02, focusBearing: 24,
  members: Object.create(null)
};
export const CITY_LANDMARK_UNIFORMS = {
  uCityLandmarkBlend: { value: 0 },
  uCityLandmarkBoxes: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }
};

const roles = ['station', 'market', 'tokiMesse'], saved = new WeakMap();
let towerGirth = 1;
// In their own places the station and the market are at least `share` of their size in the group from zoom `from[1]`
// outward, easing down to true size by `from[0]`, where the houses are true size too. (12-11 the market had it, as it was
// lost among the blocks; 12-12 the station too: unfolded at zoom 7 it was 83 px across beside the market's 115.)
export const LANDMARK_KEPT = { share: .7, from: [4.5, 7], roles: ['station', 'market'] };
const up = new THREE.Vector3(0, 1, 0), cameraPosition = new THREE.Vector3();
const nativeCenter = new THREE.Vector3(), farCenter = new THREE.Vector3(), center = new THREE.Vector3();
const offset = new THREE.Vector3(), size = new THREE.Vector3(), nearScale = new THREE.Vector3(), farScale = new THREE.Vector3();
const farRotation = new THREE.Quaternion(), matrix = new THREE.Matrix4();
let surfaceAt = null, folded = false, changed = 0;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

function localBounds(object) {
  object.updateWorldMatrix(true, true);
  const inverse = object.matrixWorld.clone().invert(), bounds = new THREE.Box3();
  object.traverse(child => {
    if (!child.isMesh) return;
    for (let parent = child; parent && parent !== object; parent = parent.parent) if (parent.userData.anim) return;
    child.geometry.computeBoundingBox();
    bounds.union(child.geometry.boundingBox.clone().applyMatrix4(matrix.multiplyMatrices(inverse, child.matrixWorld)));
  });
  return bounds;
}
function remember(object) {
  if (!saved.has(object)) {
    const bounds = localBounds(object), baseScale = object.scale.clone();
    saved.set(object, {
      object, nativePosition: object.position.clone(), nativeQuaternion: object.quaternion.clone(), baseScale,
      localBounds: bounds, localCenter: bounds.getCenter(new THREE.Vector3()).setY(0),
      scaleRatio: baseScale.clone().divideScalar(baseScale.x || 1),
      bounds: new THREE.Box3(), labelPosition: new THREE.Vector3(), radius: 0,
      scaleMax: object.userData.cityScaleMax ?? Infinity, legacyScale: object.userData.k ?? 1
    });
  }
  return saved.get(object);
}
function ground(x, z) {
  const value = surfaceAt?.(x, z);
  return Number.isFinite(value) ? value : CITY_LANDMARK.center.y;
}
function updateBounds(member) {
  const object = member.object;
  object.updateWorldMatrix(true, false);
  member.bounds.copy(member.localBounds).applyMatrix4(object.matrixWorld);
  member.bounds.getCenter(member.labelPosition);
  member.labelPosition.y = member.bounds.max.y + .065;
  member.bounds.getSize(size); member.radius = Math.hypot(size.x, size.z) / 2;
}

export function registerNiigataCity({ station, market, tokiMesse, center: origin, surfaceAt: surface, enabled = true } = {}) {
  // Re-registering a live scene still starts from the captured, unfolded roots.
  for (const member of Object.values(CITY_LANDMARK.members)) {
    member.object.position.copy(member.nativePosition);
    member.object.quaternion.copy(member.nativeQuaternion);
    member.object.scale.copy(member.baseScale);
  }
  CITY_LANDMARK.members = Object.create(null);
  surfaceAt = typeof surface === 'function' ? surface : null; folded = false; changed = 0;
  const objects = { station, market, tokiMesse };
  CITY_LANDMARK.center.set(0, 0, 0);
  let count = 0, floor = Infinity;
  for (const role of roles) {
    const object = objects[role]; if (!object?.isObject3D) continue;
    const member = remember(object); if (member.localBounds.isEmpty()) continue;
    CITY_LANDMARK.members[role] = member;
    CITY_LANDMARK.center.add(member.nativePosition);
    floor = Math.min(floor, member.nativePosition.y + member.localBounds.min.y * member.baseScale.y);
    updateBounds(member); count++;
  }
  if (count) {
    CITY_LANDMARK.center.divideScalar(count); CITY_LANDMARK.center.y = floor;
    if (origin?.isVector3) CITY_LANDMARK.center.copy(origin);
    else if (Array.isArray(origin) && origin.length === 3) CITY_LANDMARK.center.fromArray(origin);
    CITY_LANDMARK.center.y = ground(CITY_LANDMARK.center.x, CITY_LANDMARK.center.z);
  }
  CITY_LANDMARK.focusTarget.copy(CITY_LANDMARK.center);
  CITY_LANDMARK.labelPosition.copy(CITY_LANDMARK.center);
  CITY_LANDMARK.active = enabled && count >= 2; CITY_LANDMARK.blend = 0;
  CITY_LANDMARK_UNIFORMS.uCityLandmarkBlend.value = 0;
  CITY_LANDMARK_UNIFORMS.uCityLandmarkBoxes.value.forEach(box => box.set(0, 0, 0, 0));
  return CITY_LANDMARK;
}

export const cityLandmarkOrigin = object => saved.get(object)?.nativePosition || object?.position;
export const objectPose = role => CITY_LANDMARK.members[role] || null;
export function cityLandmarkFocus() {
  return { target: CITY_LANDMARK.focusTarget, distance: CITY_LANDMARK.focusDistance,
    polarAngle: CITY_LANDMARK.focusPolarAngle, bearing: CITY_LANDMARK.focusBearing };
}

function nativeScale(role, member, distance, factor) {
  const base = role === 'station' ? stationScale(distance)
    : role === 'market' ? member.baseScale.x * citySpotGrow(distance)
      : houseShrink(distance) * member.legacyScale;
  return fittedScale(base, member.scaleMax) * factor;
}

export function updateNiigataCity(camera, viewState = {}, { dt = 0, expanded = false } = {}) {
  const state = CITY_LANDMARK;
  if (!state.active || !camera?.position) return state;
  if (camera.getWorldPosition) camera.getWorldPosition(cameraPosition); else cameraPosition.copy(camera.position);
  // Two fixed arrangements, each in its own place up close and one group from afar, chosen by the zoom level alone.
  // The change is started once and then runs on the clock, not on the zoom: each symbol hops to its new place in an
  // arc, together (motion-law.js STAGE_CHANGE; docs/map-rules.md).
  const cameraDistance = Math.max(.05, cameraPosition.distanceTo(state.center));
  const pitch = Math.asin(clamp((cameraPosition.y - state.center.y) / cameraDistance, -1, 1));
  const distance = Math.max(.05, Number.isFinite(viewState.distance) ? viewState.distance : cameraDistance);
  const style = CITY_LANDMARK_STYLE;
  const fold = cityGroupFold(distance), want = !expanded && fold > (folded ? CITY_GROUP_SWITCH.unfoldBelow : CITY_GROUP_SWITCH.foldAbove);
  folded = want;
  const count = roles.filter(role => state.members[role]).length, step = dt > 0 && !reducedMotion() ? dt / stageChangeSeconds(count) : 1;
  changed = folded ? Math.min(1, changed + step) : Math.max(0, changed - step);
  const blend = changed; if (changed > 0 && changed < 1) nowMoving('hop', folded ? changed : 1 - changed);
  const growth = cityGroupGrowth(distance);
  const factor = clamp(viewState.landmarkScale ?? 1, .3, 1);
  const localNear = closeViewWeight(distance);
  const ca = Math.cos(style.frameAngle), sa = Math.sin(style.frameAngle);
  state.blend = blend; state.distance = distance; state.pitch = pitch; state.bounds.makeEmpty();
  const station = state.members.station;
  const stationHeight = station ? (station.localBounds.max.y - station.localBounds.min.y)
    * nativeScale('station', station, distance, factor) : 0;

  roles.forEach((role, index) => {
    const member = state.members[role], box = CITY_LANDMARK_UNIFORMS.uCityLandmarkBoxes.value[index];
    if (!member) { box.set(0, 0, 0, 0); return; }
    const object = member.object, recipe = style[role];
    let scalar = nativeScale(role, member, distance, factor);
    // The station and the market are the city's landmarks, not buildings among others: held at LANDMARK_KEPT of their
    // size in the group while unfolded.
    if (role === 'market' && object.userData.hallPlot) scalar = hallScale(object, distance);
    else if (LANDMARK_KEPT.roles.includes(role)) scalar = Math.max(scalar, LANDMARK_KEPT.share * recipe.scale * growth * smooth(distance, ...LANDMARK_KEPT.from));
    // The market is also a destination. Cap both ends of the city hop against the *unfolded* ground model.
    let far = recipe.scale * growth;
    if (role === 'market') {
      const cap = groundLimit(object.userData.hallPlot ? hallScale(object, 0) : member.baseScale.x * SPOT_GROW_MIN);
      scalar = Math.min(scalar, cap);
      far = Math.min(far, cap);
    }
    nearScale.copy(member.scaleRatio).multiplyScalar(scalar);
    if (role === 'tokiMesse' && stationHeight) {
      const height = member.localBounds.max.y - member.localBounds.min.y;
      const tall = Math.max(nearScale.y, stationHeight * style.towerHeightRatio / Math.max(.01, height));
      towerGirth = Math.sqrt(tall / Math.max(1e-6, nearScale.y)); nearScale.y = tall;
    }
    const hop = hopProgress(changed, index, count), air = Math.sin(Math.PI * hop);
    farScale.copy(member.scaleRatio).multiplyScalar(far);
    object.scale.copy(nearScale).lerp(farScale, hop); object.scale.y *= 1 + STAGE_CHANGE.stretch * air;
    if (role === 'tokiMesse') { // in its own place the tower is held tall beside the station; it keeps some of its girth
      // with that height (the square root of it), or it is a needle a pixel wide that nobody finds (12-11)
      const tower = member.tower ??= object.getObjectByName?.('nikkoTower') || null, w = 1 + (towerGirth - 1) * (1 - hop);
      if (tower && tower.scale.x !== w) tower.scale.set(w, 1, w);
    }
    farRotation.setFromAxisAngle(up, style.frameAngle + recipe.turn);
    object.quaternion.copy(member.nativeQuaternion).slerp(farRotation, hop);

    const nearY = role === 'market'
      ? member.nativePosition.y + (Math.max(.004, -(object.userData.baseY || 0) * scalar + .004) - .04) * localNear
      : member.nativePosition.y;
    nativeCenter.copy(member.localCenter).multiply(nearScale).applyQuaternion(member.nativeQuaternion)
      .add(member.nativePosition); nativeCenter.y = nearY;
    farCenter.set(state.center.x + (ca * recipe.x + sa * recipe.z) * growth, 0,
      state.center.z + (-sa * recipe.x + ca * recipe.z) * growth);
    farCenter.y = ground(farCenter.x, farCenter.z) - member.localBounds.min.y * farScale.y;
    center.copy(nativeCenter).lerp(farCenter, hop);
    center.y += STAGE_CHANGE.lift * air * Math.hypot(farCenter.x - nativeCenter.x, farCenter.z - nativeCenter.z);
    offset.copy(member.localCenter).multiply(object.scale).applyQuaternion(object.quaternion);
    object.position.copy(center).sub(offset);
    if (hop === 0) { object.position.set(member.nativePosition.x, nearY, member.nativePosition.z); object.quaternion.copy(member.nativeQuaternion); }

    updateBounds(member); state.bounds.union(member.bounds);
    box.set(member.bounds.min.x, member.bounds.min.z, member.bounds.max.x, member.bounds.max.z);
  });
  if (!state.bounds.isEmpty()) {
    state.bounds.getCenter(state.labelPosition);
    state.labelPosition.y = state.bounds.max.y + .12 * growth;
  }
  CITY_LANDMARK_UNIFORMS.uCityLandmarkBlend.value = blend;
  return state;
}
