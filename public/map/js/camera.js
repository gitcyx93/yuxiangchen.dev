// Camera moves and map gestures, Google-Maps style.
// mouse: left-drag pans (the grabbed spot stays under the pointer), right- or Ctrl-drag turns (sideways) and tilts (up/down),
// wheel zooms toward the pointer.
// touch: one finger pans, pinch zooms, twist turns, two fingers sliding up/down tilt.
import { ART, MODEL_FARTHEST } from './art.js';
import { LITE } from './quality.js';
import * as THREE from 'three';
import { camera, controls, renderer, SURF, HOME_TGT, HOME_POS, P, OPEN } from './scene.js';
import { S, $ } from './state.js';
import { heightAtXZ } from './relief.js';
import { zoomFloor } from './areas.js';
import { chooseTerrainView } from './terrain-view.js';
import { resolveTerrainCamera, sightHeight } from './terrain-camera.js';
import { VIEW } from './render-policy.js';
import { VIEW_INSPECTION_PROFILES, cityViewZoomFloor, cityViewPitchOffset, cityViewMaxTilt, cityViewClearance } from './city-view.js';
import { cityLandmarkOrigin } from './city-landmark.js';
import { FREE_CAMERA_LIMITS, CAMERA_POSE_LIMITS, CAMERA_ZOOM_OVERSHOOT, normalizeCameraPose } from './camera-pose.js';
import { SWITCH_STATE } from './art-scene-state.js';
import { CAMERA_MOTION, flightEase, easeStep, reducedMotion, nowMoving } from './motion-law.js';

const UP = new THREE.Vector3(0, 1, 0), clamp = THREE.MathUtils.clamp;
// Free preview keeps the height, pitch and framing the author chose. The map
// mode retains the original distance/ground framing rules for ordinary browsing.
export const CAMERA_NAV = { mode: 'free', locked: false };
const freeCamera = () => CAMERA_NAV.mode === 'free';
// the light scene's free camera keeps the map's own limits on how far out and how low (LITE_REACH below), with the same
// give at the limit and the spring back after it; only the whole scene's free camera goes anywhere
const softLimits = () => !freeCamera() || LITE;
const interactionListeners = new Set();
export function onCameraInteraction(listener) {
  interactionListeners.add(listener);
  return () => interactionListeners.delete(listener);
}
function interaction(type, event) {
  CAMERA_NAV.locked = false;
  for (const listener of interactionListeners) listener({ type, event });
}
function syncCameraLimits() {
  if (freeCamera()) {
    Object.assign(controls, FREE_CAMERA_LIMITS);
    if (ART.model) controls.maxDistance = MODEL_FARTHEST;
    if (LITE) Object.assign(controls, { maxDistance: VIEW.maxDistance, maxPolarAngle: reachTilt(offset().length()) });
  } else Object.assign(controls, { minDistance: cityViewZoomFloor(controls.target.x, controls.target.z, zoomFloor()),
    maxDistance: ART.model ? MODEL_FARTHEST : VIEW.maxDistance, minPolarAngle: .15, maxPolarAngle: maxTilt(offset().length()) });
}
export function setCameraMode(mode) {
  if (mode !== 'free' && mode !== 'map') return false;
  stopCameraMotion(); CAMERA_NAV.mode = mode; CAMERA_NAV.locked = false; syncCameraLimits();
  return true;
}
export function setCameraFov(value = null) {
  if (value !== null && (!Number.isFinite(value) || value < CAMERA_POSE_LIMITS.minFov || value > CAMERA_POSE_LIMITS.maxFov)) return false;
  camera.userData.fixedFov = value;
  const fov = value ?? (innerWidth < 700 ? 48 : 32);
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  return true;
}
export const captureCameraPose = () => ({ position: camera.position.toArray(), target: controls.target.toArray(), fov: camera.fov });
export function applyCameraPose(value, { animate = false, duration, swoop = false, continuous = false, lock = true } = {}) {
  const pose = normalizeCameraPose(value, camera.fov); if (!pose) return false;
  if (!continuous) stopCameraMotion();
  CAMERA_NAV.locked = lock;
  if (animate) return flyTo(new THREE.Vector3().fromArray(pose.target), null, new THREE.Vector3().fromArray(pose.position), null,
    { duration, swoop, fov: pose.fov, managed: true, lock });
  controls.target.fromArray(pose.target); camera.position.fromArray(pose.position); setCameraFov(pose.fov); controls.update();
  return true;
}
// where the point you look at may go: over the open region (scene.js OPEN), drawn in toward its middle the further out
// you are, so a far view never reaches past the land the map has (user 11-05: no world's edge in view)
const [OX0, OZ0] = P(OPEN[0], OPEN[3]), [OX1, OZ1] = P(OPEN[1], OPEN[2]), OCX = (OX0 + OX1) / 2, OCZ = (OZ0 + OZ1) / 2;
const reach = d => Math.max(0, (d - 50) * .18); // (looser, user 11-06: moving about inside Niigata felt locked)
// how far you may tilt toward the horizon: freely up close, less from far out
// The light scene keeps its view on the land it has built (user 11-26): it builds the land and its places but no trees,
// houses or fields, and a low view toward the horizon showed mostly bare ground and the map's edge. Not a fixed angle
// (that felt locked): as in games, how far the view may tilt is set by how far the top of the picture would reach
// along the ground ahead of the place in view — LITE_REACH units. Up close it may tilt nearly level, far out less;
// past the limit it gives a little and springs back (tiltBy, updateCamera), so it simply will not go further.
// (LITE_REACH: the opening view reaches about 48 ahead, so it is left as it was.) GIVE: how far past the limit a tilt
// may be pulled, against a resistance that grows the further it goes; BACK: how fast it then eases back (user 11-26:
// the light scene's was a stiff wall, now it gives more and returns slowly, as in games)
const LITE_REACH = 64, GIVE = LITE ? .32 : .18, BACK = LITE ? 1.4 : CAMERA_MOTION.springBack;
function reachTilt(d) {
  const half = THREE.MathUtils.degToRad(camera.fov) / 2, reach = phi => { const a = phi + half; if (a >= Math.PI / 2 - .01) return Infinity;
    return d * Math.cos(phi) * Math.tan(a) - d * Math.sin(phi); };
  let lo = .15, hi = 1.5; if (reach(hi) <= LITE_REACH) return hi;
  for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (reach(mid) <= LITE_REACH) lo = mid; else hi = mid; }
  return lo;
}
const maxTilt = d => LITE ? Math.min(reachTilt(d), freeCamera() ? Infinity : cityViewMaxTilt(d, controls.target.x, controls.target.z, 1.5)) : freeCamera() ? FREE_CAMERA_LIMITS.maxPolarAngle : Math.min(Infinity, cityViewMaxTilt(d, controls.target.x, controls.target.z,
  1.5 - .38 * THREE.MathUtils.smoothstep(d, 40, VIEW.maxDistance))); // up close low enough to see the horizon and the low sun (user 11-07: more low views)
export const offset = () => camera.position.clone().sub(controls.target);
// the tilt that suits a zoom level: nearly top-down far away (reading a map), more oblique up close (standing in it).
// Zooming adds the change in this curve to whatever tilt you set by hand, so your own tilt is kept.
// how far the view tilts toward the horizon at each distance: from afar nearly straight down, closer in a low oblique view that
// shows the horizon, like the bird's-eye maps (art-v2, 11-05)
const FREE_ZOOM_TILT = .6;
const PITCH = d => .72 + .6 * (1 - THREE.MathUtils.smoothstep(Math.log(d), Math.log(VIEW.minDistance), Math.log(VIEW.maxDistance)))
  + cityViewPitchOffset(d, controls.target.x, controls.target.z);

// ---------- smooth moves: interpolate in spherical coordinates so turns arc instead of cutting through ----------
let fly = null, terrainPose = null;
// The flying camera (user 11-07: the opening flight is the loveliest moment; let people call it up). A long hop, and
// the way home, is a swoop: the camera rises high and looks down over the land mid-flight, then comes down into the
// view, like the opening. Short hops just glide.
export function flyTo(target, dist, pos, then, { swoop, duration, fov, managed = false, lock = false } = {}) {
  if (!managed) interaction('navigation');
  zoomQ = null; vel.set(0, 0, 0); CAMERA_NAV.locked = lock;
  const fromT = controls.target.clone(), toT = target.clone(), from = new THREE.Spherical().setFromVector3(offset());
  let to; if (pos) to = new THREE.Spherical().setFromVector3(pos.clone().sub(toT)); else { to = from.clone(); to.radius = dist; }
  if (!Number.isFinite(to.radius) || to.radius < .001 || !Number.isFinite(to.phi) || !Number.isFinite(to.theta)) return false;
  let dth = to.theta - from.theta; while (dth > Math.PI) dth -= 2 * Math.PI; while (dth < -Math.PI) dth += 2 * Math.PI;
  // longer hops take a little longer; zoom eases proportionally (the same feel at every scale)
  const F = CAMERA_MOTION.flight;
  let dur = THREE.MathUtils.clamp(F.least + F.perZoom * Math.abs(Math.log(to.radius / from.radius)) + F.perUnit * fromT.distanceTo(toT), F.least, F.most);
  swoop = swoop ?? fromT.distanceTo(toT) > F.swoopBeyond;
  if (swoop) dur = Math.max(dur, F.swoop);
  if (Number.isFinite(duration) && duration > 0) dur = duration;
  const peak = swoop ? { r: Math.min(190, Math.max(from.radius, to.radius) * 2.2), phi: Math.min(from.phi, to.phi) * .35 } : null;
  // with "reduce motion" set in the system, jump instead of flying
  fly = { t: 0, fromT, toT, from, to, dth, then, peak, fromFov: camera.fov,
    toFov: Number.isFinite(fov) && fov >= 5 && fov <= 120 ? fov : null,
    dur: reducedMotion() ? .01 : dur };
  return true;
}
export const flyHome = ({ swoop = true } = {}) => flyTo(HOME_TGT, null, HOME_POS, null, { swoop }); // the opening comes down from on high already: no swoop
export function inspectCurrentView(name = 'neighborhood', animate = true) {
  const profile = VIEW_INSPECTION_PROFILES[name];
  if (!profile && name !== 'pitch') return false;
  const target = controls.target.clone(), spherical = new THREE.Spherical().setFromVector3(offset());
  if (profile) {
    spherical.radius = THREE.MathUtils.clamp(profile.distance,
      freeCamera() ? FREE_CAMERA_LIMITS.minDistance : cityViewZoomFloor(target.x, target.z, zoomFloor()), controls.maxDistance);
    spherical.phi = profile.polarAngle;
  } else spherical.phi = spherical.phi > .7 ? .28 : 1.4;
  spherical.phi = THREE.MathUtils.clamp(spherical.phi, controls.minPolarAngle, maxTilt(spherical.radius));
  const position = target.clone().add(new THREE.Vector3().setFromSpherical(spherical));
  stopCameraMotion();
  if (animate) flyTo(target, null, position);
  else { interaction('navigation'); controls.target.copy(target); camera.position.copy(position); controls.update(); }
  return true;
}
// Show one place's model: a three-quarter view, close enough that the model fills about half of the map that is
// still visible, and placed in the middle of that free part (beside the card on a wide screen, above it on a phone).
export function showSpot(s, box) {
  const W = innerWidth, H = innerHeight;
  let L = 0, R = W, T = 120, B = H - 80;
  if (box) { if (box.width > W * .6) B = Math.min(B, box.top - 12); else if (box.left < W / 2) L = Math.max(L, box.right + 12); else R = Math.min(R, box.left - 12); }
  const cx = (L + R) / 2, cy = (T + Math.max(T + 80, B)) / 2, freeH = Math.max(120, B - T) / H;
  const sp = new THREE.Spherical().setFromVector3(offset()); sp.phi = .92;
  const size = Math.max(2 * s.r0, s.h0), half = Math.tan(camera.fov * Math.PI / 360);
  sp.radius = THREE.MathUtils.clamp(size / (2 * half * freeH * .55), controls.minDistance, 40);
  // aim at the middle of the model, then slide the whole view so that point lands at (cx, cy)
  const native = s.nativeFocus || cityLandmarkOrigin(s.model) || s.model.position;
  const p = new THREE.Vector3(native.x, native.y + (s.nativeFocus ? .18 : Math.max(.2, s.h0 / 2)), native.z);
  const probe = camera.clone(), r = new THREE.Raycaster();
  const compose = (phi, theta) => {
    const d = new THREE.Vector3().setFromSpherical(new THREE.Spherical(sp.radius, phi, theta));
    probe.position.copy(p).add(d); probe.lookAt(p); probe.updateMatrixWorld();
    r.setFromCamera({ x: cx / W * 2 - 1, y: 1 - cy / H * 2 }, probe);
    const hit = r.ray.intersectPlane(new THREE.Plane(UP, -p.y), new THREE.Vector3());
    const target = hit ? p.clone().sub(hit).add(p) : p.clone();
    target.y = SURF + heightAtXZ(target.x, target.z);
    return { target, position: target.clone().add(d) };
  };
  // Models shrink toward their drawn scale during the flight. Check a low, stable
  // point on the model so a ray through air above its future roof cannot pass.
  const visibleFoot = [native.x, native.y + .12, native.z];
  const view = chooseTerrainView({ target: visibleFoot, distance: sp.radius, phi: sp.phi, theta: sp.theta,
    heightAt: (x, z) => SURF + heightAtXZ(x, z), minPhi: Math.max(.2, controls.minPolarAngle),
    positionFor: (phi, theta) => compose(phi, theta).position.toArray() });
  const framed = compose(view.phi, view.theta);
  flyTo(framed.target, null, framed.position);
}
export function orbitBy(dTheta, dPhi, scale) {
  const sp = new THREE.Spherical().setFromVector3(offset());
  const r0 = sp.radius; sp.radius = THREE.MathUtils.clamp(sp.radius * (scale || 1), controls.minDistance, controls.maxDistance);
  sp.theta += dTheta || 0; sp.phi = THREE.MathUtils.clamp(sp.phi + (dPhi || 0) + (freeCamera() ? 0 : PITCH(sp.radius) - PITCH(r0)), controls.minPolarAngle, controls.maxPolarAngle);
  flyTo(controls.target.clone(), null, controls.target.clone().add(new THREE.Vector3().setFromSpherical(sp)));
}

// ---------- ground-anchored moves ----------
const cvs = renderer.domElement, groundPlane = new THREE.Plane(UP, -SURF);
export const ray = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2(), groundProbe = new THREE.Vector3();
export function aim(cx, cy) { controls.update(); ray.setFromCamera(pointerNdc.set(cx / innerWidth * 2 - 1, -cy / innerHeight * 2 + 1), camera); return ray; }
function groundAt(cx, cy, hit = new THREE.Vector3()) {
  const h = aim(cx, cy).ray.intersectPlane(groundPlane, hit);
  // The whole board is up to 1400 units away; its off-centre edges are farther than the orbit radius.
  // Retain a bounded pick range so a ray grazing the horizon cannot send a gesture across the world.
  const maxSq = Math.min(camera.far * camera.far, Math.max(500 * 500, camera.position.distanceToSquared(controls.target) * 4));
  return h && h.distanceToSquared(camera.position) <= maxSq ? h : null;
}
const moveBy = d => { controls.target.add(d); camera.position.add(d); };
// a drag that takes the view past the open region's edge moves it less and less (it springs back in updateCamera)
function bounds() {
  const dd = camera.position.distanceTo(controls.target);
  return [Math.max(0, (OX1 - OX0) / 2 - reach(dd)), Math.max(0, (OZ1 - OZ0) / 2 - reach(dd))];
}
function dragBy(d) {
  if (freeCamera()) { moveBy(d); return; }
  const [rx, rz] = bounds(), t = controls.target;
  const give = (c, dc, mid, r) => { const o = Math.abs(c - mid) - r; return o > 0 && Math.sign(dc) === Math.sign(c - mid) ? dc * Math.exp(-o / 6) : dc; };
  d.x = give(t.x, d.x, OCX, rx); d.z = give(t.z, d.z, OCZ, rz); moveBy(d);
}
// Past the far limit the view gives a little, harder the further you push, and springs back once you let go (user 11-06:
// like games, not a hard stop). SOFT: how far past the limit it can be pushed, as a share of the limit.
const SOFT = CAMERA_ZOOM_OVERSHOOT;
const soften = (want, max, cur) => {
  if (want <= max || want <= cur) return Math.min(want, Math.max(cur, max) * (1 + SOFT)); // within the limit, or coming back
  const over = Math.max(0, cur - max), push = want - Math.max(cur, max), room = max * SOFT - over;
  return Math.max(cur, max) + Math.max(0, room) * (1 - Math.exp(-push * 3 / (max * SOFT)));
};
function zoomAt(p, f) { // scale the view about ground point p, so p stays put on screen
  const d = offset().length(), next = !softLimits() ? THREE.MathUtils.clamp(d * f, controls.minDistance, controls.maxDistance)
    : Math.max(controls.minDistance, soften(d * f, controls.maxDistance, d)), k = next / d;
  if (!p) p = controls.target.clone();
  { const off = offset().multiplyScalar(k); controls.target.addScaledVector(controls.target.clone().sub(p), k - 1); camera.position.copy(controls.target).add(off); }
  // coming closer also brings the view down toward the horizon: fully in map mode, partly with the free camera
  // (user 11-12), which otherwise keeps the tilt you gave it
  tiltBy((PITCH(d * k) - PITCH(d)) * (freeCamera() ? FREE_ZOOM_TILT : 1));
}
function turnAt(p, a) { controls.target.sub(p).applyAxisAngle(UP, a).add(p); camera.position.sub(p).applyAxisAngle(UP, a).add(p); }
function tiltBy(dPhi) {
  const sp = new THREE.Spherical().setFromVector3(offset());
  const max = controls.maxPolarAngle, want = sp.phi + dPhi;
  // tilting toward the horizon gives a little past the limit too (springs back in updateCamera)
  sp.phi = !softLimits() ? THREE.MathUtils.clamp(want, controls.minPolarAngle, max)
    : Math.max(controls.minPolarAngle, want > max && want > sp.phi ? sp.phi + (max + GIVE - Math.max(sp.phi, max)) * (1 - Math.exp(-(want - Math.max(sp.phi, max)) / GIVE)) + Math.max(0, max - sp.phi) : want);
  camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sp));
}

// ---------- pointers ----------
const ptrs = new Map(), vel = new THREE.Vector3(), liftKeys = new Set();
let gest = null, zoomQ = null;
const pair = () => { const [a, b] = [...ptrs.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x) }; };
function begin(e) {
  if (ptrs.size === 1) {
    const p = [...ptrs.values()][0], turn = e.pointerType === 'mouse' && (e.button === 2 || e.ctrlKey || e.metaKey || e.shiftKey);
    gest = turn ? { k: 'turn' } : { k: 'pan', g: groundAt(p.x, p.y), t: performance.now() };
  } else if (ptrs.size === 2) gest = { k: 'two', mode: null, q: pair() };
  else gest = null;
}
function onDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
  interaction('pointer', e);
  if (S.trainTool && e.button === 0 && !S.spaceDown && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) return; // plain left draws; Space or modifiers keep camera gestures available
  fly = null; vel.set(0, 0, 0); zoomQ = null;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  if (e.target === cvs) { try { cvs.setPointerCapture(e.pointerId); } catch {} }
  if (ptrs.size === 1) S.dragged = false;
  begin(e);
}
function onMove(e) {
  const p = ptrs.get(e.pointerId); if (!p || !gest) return;
  const px = p.x, py = p.y; p.x = e.clientX; p.y = e.clientY;
  if (Math.hypot(p.x - p.x0, p.y - p.y0) > 6) S.dragged = true;
  if (gest.k === 'pan') {
    const g1 = groundAt(p.x, p.y, groundProbe); if (!gest.g || !g1) return;
    const d = gest.g.clone().sub(g1); d.y = 0; const lim = offset().length() * .6; if (d.length() > lim) d.setLength(lim); dragBy(d.clone());
    const now = performance.now(), dt = Math.max(8, now - gest.t) / 1000; vel.lerp(d.divideScalar(dt), .5); gest.t = now;
  } else if (gest.k === 'turn') {
    // one drag does one thing: up/down only tilts, sideways only turns (user 11-05: tilting also turned the map round)
    if (!gest.ax) { const dx = p.x - p.x0, dy = p.y - p.y0; if (Math.hypot(dx, dy) < 8) return; gest.ax = Math.abs(dy) > Math.abs(dx) ? 'v' : 'h'; }
    const r = 2 * Math.PI / innerHeight;
    if (gest.ax === 'h') turnAt(controls.target.clone(), -(p.x - px) * r); else tiltBy(-(p.y - py) * r);
  } else if (gest.k === 'two' && ptrs.size === 2) {
    const q = pair(), o = gest.q;
    if (!gest.mode) { // decide once the fingers have moved a little: both sliding up/down together = tilt, otherwise pinch/twist/pan
      const [a, b] = [...ptrs.values()], day = a.y - a.y0, dby = b.y - b.y0, acc = Math.max(Math.hypot(a.x - a.x0, day), Math.hypot(b.x - b.x0, dby));
      if (acc < 10) return;
      const sameDir = day * dby > 0 && Math.abs(day) > Math.abs(a.x - a.x0) && Math.abs(dby) > Math.abs(b.x - b.x0);
      gest.mode = sameDir && Math.abs(q.d - o.d) < acc * .5 ? 'tilt' : 'xform';
    }
    if (gest.mode === 'tilt') tiltBy(-(q.y - o.y) * 2 * Math.PI / innerHeight * .6);
    else {
      const g0 = groundAt(o.x, o.y), g1 = groundAt(q.x, q.y); if (g0 && g1) { const d = g0.sub(g1); d.y = 0; dragBy(d); }
      const m = groundAt(q.x, q.y);
      if (m) {
        if (q.d > 0) zoomAt(m, o.d / q.d);
        let da = q.a - o.a; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
        // the map turns only once the fingers clearly twist (~10°), so a pinch or a slide doesn't turn it by accident
        gest.tw = (gest.tw || 0) + da; if (gest.turning || Math.abs(gest.tw) > .17) { if (!gest.turning) { da = gest.tw; gest.turning = true; } turnAt(m, da); }
      }
    }
    gest.q = q;
  }
}
function onUp(e) {
  if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
  if (cvs.hasPointerCapture?.(e.pointerId)) cvs.releasePointerCapture(e.pointerId);
  if (gest && (gest.k !== 'pan' || performance.now() - gest.t > 90)) vel.set(0, 0, 0); // held still before letting go: no glide
  if (ptrs.size) { [...ptrs.values()].forEach(q => { q.x0 = q.x; q.y0 = q.y; }); begin(e); } else gest = null;
  if (S.dragged) setTimeout(() => S.dragged = false, 0); // swallow the click that ends a drag started on a flag
}

function cancelGesture() {
  for (const id of ptrs.keys()) if (cvs.hasPointerCapture?.(id)) cvs.releasePointerCapture(id);
  ptrs.clear(); liftKeys.clear(); gest = null;
  S.dragged = false; S.spaceDown = false; stopCameraMotion();
}

export function initCamera() {
  syncCameraLimits();
  cvs.addEventListener('pointerdown', onDown);
  $('labels').addEventListener('pointerdown', e => { if (e.target.closest('.pin,[data-city-landmark]')) onDown(e); });
  addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', cancelGesture);
  addEventListener('blur', cancelGesture);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelGesture(); });
  cvs.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('wheel', e => {
    if (e.target !== cvs && !e.target.closest('.pin')) return;
    e.preventDefault(); interaction('wheel', e); fly = null; vel.set(0, 0, 0);
    const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1);
    const l = THREE.MathUtils.clamp(dy * (e.ctrlKey ? .01 : .0018), -.6, .6); // ctrlKey = trackpad pinch
    let q = (zoomQ ? zoomQ.l : 0) + l;
    if (q > .3 && offset().length() >= controls.maxDistance) q = .3; // pushing past the far limit: don't store up more zoom than it will give
    zoomQ = { p: groundAt(e.clientX, e.clientY), l: q };
  }, { passive: false });
  addEventListener('keydown', e => {
    if (!freeCamera() || e.ctrlKey || e.metaKey || e.altKey || !['KeyQ', 'KeyE'].includes(e.code)
      || e.target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')) return;
    e.preventDefault();
    if (!liftKeys.has(e.code)) { interaction('keyboard', e); fly = null; zoomQ = null; vel.set(0, 0, 0); }
    liftKeys.add(e.code);
  });
  addEventListener('keyup', e => liftKeys.delete(e.code));
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || e.target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')) return;
    const move = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    const zoom = { '+': -.35, '=': -.35, '-': .35, '_': .35 }[e.key];
    if (!move && !zoom && e.key !== 'Home') return;
    e.preventDefault(); interaction('keyboard', e); fly = null;
    if (e.key === 'Home') { flyHome(); return; }
    if (zoom) { zoomQ = { p: null, l: clamp(zoom + (zoomQ ? zoomQ.l : 0), -.7, .7) }; return; }
    // a push along the ground that glides to a stop, like letting go of a drag
    const ahead = controls.target.clone().sub(camera.position); ahead.y = 0; ahead.normalize();
    const side = new THREE.Vector3(-ahead.z, 0, ahead.x), d = offset().length();
    vel.copy(ahead.multiplyScalar(move[1]).addScaledVector(side, move[0])).multiplyScalar(d * 1.1);
  });
  // on-screen buttons
  cvs.addEventListener('dblclick', e => {
    if (S.trainTool) return;
    interaction('wheel', e); fly = null; vel.set(0, 0, 0); zoomQ = { p: groundAt(e.clientX, e.clientY), l: -.7 };
  });
  // The compass is also a handle: drag it sideways to turn the map, up or down to tilt it; a tap turns north up.
  // On a phone the two-finger twist and the two-finger slide are hard to tell apart and to do on purpose, so the turn
  // and the tilt get a place of their own. One drag does one thing, as with the right mouse button.
  const nN = $('nN'); let hold = null, held = false;
  nN.addEventListener('pointerdown', e => {
    hold = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, ax: null }; held = false;
    try { nN.setPointerCapture(e.pointerId); } catch {}
  });
  nN.addEventListener('pointermove', e => {
    if (!hold) return;
    if (!hold.ax) {
      const dx = e.clientX - hold.x0, dy = e.clientY - hold.y0; if (Math.hypot(dx, dy) < 6) return;
      hold.ax = Math.abs(dy) > Math.abs(dx) ? 'v' : 'h'; held = true; nN.dataset.drag = hold.ax;
      interaction('pointer', e); fly = null; vel.set(0, 0, 0); zoomQ = null;
    }
    const dx = e.clientX - hold.x, dy = e.clientY - hold.y; hold.x = e.clientX; hold.y = e.clientY;
    if (hold.ax === 'h') turnAt(controls.target.clone(), -dx * .012); else tiltBy(-dy * .007);
  });
  const release = () => { hold = null; delete nN.dataset.drag; };
  nN.addEventListener('pointerup', release); nN.addEventListener('pointercancel', release);
  nN.onclick = () => { if (held) { held = false; return; } const sp = new THREE.Spherical().setFromVector3(offset()); orbitBy(-sp.theta); }; // north up
}

// Move the eye and its focus together, preserving the authored viewing angle.
export function raiseCamera(delta, { notify = true } = {}) {
  if (!freeCamera() || !Number.isFinite(delta)) return false;
  if (notify) { interaction('navigation'); fly = null; zoomQ = null; vel.set(0, 0, 0); }
  const ground = SURF + heightAtXZ(camera.position.x, camera.position.z) + FREE_CAMERA_LIMITS.clearance;
  const dy = Math.max(delta, ground - camera.position.y);
  camera.position.y += dy; controls.target.y += dy; controls.update();
  return true;
}

export function stopCameraMotion() { fly = null; zoomQ = null; liftKeys.clear(); vel.set(0, 0, 0); terrainPose = null; }

// one step of camera motion; returns the camera's distance from what it looks at
const cmp = document.getElementById('cmp'); let heading = 9;
// Frame-local scratch: sightHeight only reads these arrays and resolveTerrainCamera
// copies them before returning a pose that can survive into the next frame.
const framePosition = [0, 0, 0], frameTarget = [0, 0, 0];
const frameDelta = new THREE.Vector3(), frameOrbit = new THREE.Spherical();
const terrainHeight = (x, z) => SURF + heightAtXZ(x, z);
export function updateCamera(dt) {
  if (freeCamera() && liftKeys.size) {
    const direction = (liftKeys.has('KeyE') ? 1 : 0) - (liftKeys.has('KeyQ') ? 1 : 0);
    raiseCamera(direction * THREE.MathUtils.clamp(offset().length() * .35, .15, 18) * dt, { notify: false });
  }
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / fly.dur); const e = flightEase(fly.t); nowMoving('flight', fly.t);
    controls.target.lerpVectors(fly.fromT, fly.toT, e);
    const sp = frameOrbit.set(fly.from.radius * Math.pow(fly.to.radius / fly.from.radius, e), THREE.MathUtils.lerp(fly.from.phi, fly.to.phi, e), fly.from.theta + fly.dth * e);
    if (fly.peak) { const b = Math.sin(Math.PI * e) ** 2; sp.radius = THREE.MathUtils.lerp(sp.radius, fly.peak.r, b); sp.phi = THREE.MathUtils.lerp(sp.phi, fly.peak.phi, b); } // the swoop
    camera.position.copy(controls.target).add(frameDelta.setFromSpherical(sp));
    if (fly.toFov !== null) setCameraFov(THREE.MathUtils.lerp(fly.fromFov, fly.toFov, e));
    if (fly.t >= 1) { const f = fly.then; fly = null; if (f) f(); }
  }
  if (zoomQ) { const st = zoomQ.l * easeStep(dt, CAMERA_MOTION.wheel); zoomAt(zoomQ.p, Math.exp(st)); zoomQ.l -= st; if (Math.abs(zoomQ.l) < .002) zoomQ = null; }
  if (!ptrs.size && vel.lengthSq() > .01) { dragBy(vel.clone().multiplyScalar(dt)); vel.multiplyScalar(1 - easeStep(dt, CAMERA_MOTION.glide)); }
  // All corrections below use position/target values. Update the view matrix
  // once, after the final terrain-safe pose is known.
  if (freeCamera()) {
    controls.minDistance = SWITCH_STATE.floorAt(controls.target.x, controls.target.z, FREE_CAMERA_LIMITS.minDistance);
    const off = frameDelta.subVectors(camera.position, controls.target), dl = off.length();
    if (dl < controls.minDistance - 1e-3) camera.position.copy(controls.target).addScaledVector(off, THREE.MathUtils.lerp(dl, controls.minDistance, easeStep(dt, CAMERA_MOTION.zoomFloor)) / dl);
    // (the light scene: past its limits it gave a little while held; let go and it springs back inside them)
    if (LITE && !CAMERA_NAV.locked) {
      const held = ptrs.size > 0 || !!zoomQ || !!fly, back = held ? 0 : easeStep(dt, BACK), dd = camera.position.distanceTo(controls.target);
      if (dd > controls.maxDistance + 1e-3 && back) { const o = frameDelta.subVectors(camera.position, controls.target); camera.position.copy(controls.target).addScaledVector(o, THREE.MathUtils.lerp(dd, controls.maxDistance, back) / dd); }
      controls.maxPolarAngle = maxTilt(Math.min(camera.position.distanceTo(controls.target), controls.maxDistance));
      const sp = frameOrbit.setFromVector3(frameDelta.subVectors(camera.position, controls.target));
      if (sp.phi > controls.maxPolarAngle + 1e-3 && (back || sp.phi > controls.maxPolarAngle + GIVE)) {
        sp.phi += (controls.maxPolarAngle + (back ? 0 : GIVE) - sp.phi) * (back || 1); camera.position.copy(controls.target).add(frameDelta.setFromSpherical(sp)); }
    }
  }
  if (!freeCamera() && !CAMERA_NAV.locked) {
    // keep the map on screen: while you hold it the limits give a little (dragBy, zoomAt, tiltBy); let go and the view
    // springs back inside them (user 11-06)
    const held = ptrs.size > 0 || !!zoomQ || !!fly, back = held ? 0 : easeStep(dt, CAMERA_MOTION.springBack); // a slow, soft return
    const dd = camera.position.distanceTo(controls.target), [rx, rz] = bounds();
    const tg = controls.target, cx = THREE.MathUtils.clamp(tg.x, OCX - rx, OCX + rx), cz = THREE.MathUtils.clamp(tg.z, OCZ - rz, OCZ + rz);
    if (cx !== tg.x || cz !== tg.z) {
      // never more than a few units out, held or not
      const hx = THREE.MathUtils.clamp(tg.x, OCX - rx - 10, OCX + rx + 10), hz = THREE.MathUtils.clamp(tg.z, OCZ - rz - 10, OCZ + rz + 10);
      const d = frameDelta.set(hx - tg.x + (cx - hx) * back, 0, hz - tg.z + (cz - hz) * back); tg.add(d); camera.position.add(d);
    }
    if (dd > controls.maxDistance + 1e-3 && back) { const o = frameDelta.subVectors(camera.position, controls.target); camera.position.copy(controls.target).addScaledVector(o, THREE.MathUtils.lerp(dd, controls.maxDistance, back) / dd); }
    controls.maxPolarAngle = maxTilt(Math.min(dd, controls.maxDistance));
    { const sp = frameOrbit.setFromVector3(frameDelta.subVectors(camera.position, controls.target)); if (sp.phi > controls.maxPolarAngle + 1e-3 && (back || sp.phi > controls.maxPolarAngle + .18)) { sp.phi += (controls.maxPolarAngle + (back ? 0 : .18) - sp.phi) * (back || easeStep(dt, CAMERA_MOTION.tiltBack)); camera.position.copy(controls.target).add(frameDelta.setFromSpherical(sp)); } }
    // never nearer than the map is ready to be looked at here (areas.js zoomFloor); if you pan out of a close-up that allowed
    // more, the camera eases back out instead of jumping
    controls.minDistance = SWITCH_STATE.floorAt(controls.target.x, controls.target.z, cityViewZoomFloor(controls.target.x, controls.target.z, zoomFloor()));
    const off = frameDelta.subVectors(camera.position, controls.target), dl = off.length();
    if (dl < controls.minDistance - 1e-3) { camera.position.copy(controls.target).addScaledVector(off, THREE.MathUtils.lerp(dl, controls.minDistance, easeStep(dt, CAMERA_MOTION.zoomFloor)) / dl); }
    // the point you look at rests on the ground (over hills and close-up terrain too), and grabbing works on that height
    const gy = SURF + heightAtXZ(controls.target.x, controls.target.z), dy = SWITCH_STATE.inside ? 0 : (gy - controls.target.y) * easeStep(dt, CAMERA_MOTION.ground);
    if (Math.abs(dy) > 1e-5) { controls.target.y += dy; camera.position.y += dy; }
  }
  if (SWITCH_STATE.inside) {
    // The unmagnified map terrain is not the ground the eye is standing over here.
    // Scene-switch checks the eye against the local collision surface after navigation.
    terrainPose = null;
    delete camera.userData.terrainNear;
    controls.update();
  } else {
    // On the ordinary map, keep the original terrain/line-of-sight protection.
    const distance = camera.position.distanceTo(controls.target);
    const clearance = freeCamera() || CAMERA_NAV.locked ? FREE_CAMERA_LIMITS.clearance
      : cityViewClearance(distance, camera.position.x, camera.position.z, Math.min(.25, distance * .3));
    // Over the map, a ridge between the eye and the point in view lifts the eye smoothly.
    if (!freeCamera() && !CAMERA_NAV.locked) { const need = Math.min(sightHeight({ position: camera.position.toArray(framePosition), target: controls.target.toArray(frameTarget), heightAt: terrainHeight, margin: distance * .015 }), controls.target.y + distance * 4);
      if (need > camera.position.y + 1e-4) camera.position.y += (need - camera.position.y) * easeStep(dt, CAMERA_MOTION.ground); }
    terrainPose = resolveTerrainCamera({ position: camera.position.toArray(framePosition), target: controls.target.toArray(frameTarget), previous: terrainPose,
      heightAt: terrainHeight, fov: camera.fov, aspect: camera.aspect, clearance });
    camera.position.fromArray(terrainPose.position); controls.target.fromArray(terrainPose.target); controls.update();
    camera.userData.terrainNear = terrainPose.near;
    if (camera.near > terrainPose.near) { camera.near = terrainPose.near; camera.updateProjectionMatrix(); }
  }
  groundPlane.constant = -controls.target.y;
  // compass needle points to map north
  const hd = Math.atan2(controls.target.x - camera.position.x, camera.position.z - controls.target.z);
  if (Math.abs(hd - heading) > .002) { heading = hd; cmp.style.transform = `rotate(${-hd}rad)`; }
  return camera.position.distanceTo(controls.target);
}

