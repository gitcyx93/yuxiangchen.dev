// Portable camera collections and smooth tracks, independent of DOM / WebGL.
import { normalizeCameraPose } from './camera-pose.js';
export const CAMERA_LIBRARY_KEY = 'niigata-camera-library:v1';
export const MAX_CAMERA_VIEWS = 48;
export const MAX_CAMERA_FILE_BYTES = 262144;
const seasons = ['spring', 'summer', 'autumn', 'winter'];
const finite = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;

export function normalizeCameraView(value) {
  if (!value || typeof value !== 'object') return null;
  const camera = normalizeCameraPose(value.camera, NaN);
  if (!camera ||
      !seasons.includes(value.season) || !finite(value.hour, 0, 24) || !finite(value.lightingMix, 0, 1) ||
      (value.frameTime !== null && !finite(value.frameTime, 0, 1e9))) return null;
  const id = typeof value.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value.id) ? value.id : null;
  const name = typeof value.name === 'string' ? value.name.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 60) : '';
  if (!id || !name) return null;
  return { id, name, camera, mode: value.mode === 'map' ? 'map' : 'free',
    season: value.season, hour: value.hour % 24, lightingMix: value.lightingMix, frameTime: value.frameTime };
}

export function normalizeCameraLibrary(value) {
  if (!value || value.format !== 'niigata-camera' || value.version !== 1 || !Array.isArray(value.views) || value.views.length > MAX_CAMERA_VIEWS) return null;
  const views = value.views.map(normalizeCameraView);
  if (views.some(v => !v) || new Set(views.map(v => v.id)).size !== views.length) return null;
  return { format: 'niigata-camera', version: 1, views };
}

// PCHIP-style tangents keep camera radius and light bounded, with continuous
// velocity through each waypoint. Endpoints ease to rest; turns take the short arc.
// Frames do not change during playback: calculate their derivatives once.
function trackTangents(frames, key) {
  const slopes = frames.slice(1).map((frame, i) => (frame[key] - frames[i][key]) / (frame.at - frames[i].at));
  return frames.map((_, j) => {
    if (!j || j === frames.length - 1) return 0;
    const l = slopes[j - 1], r = slopes[j];
    if (l * r <= 0) return 0;
    const left = frames[j].at - frames[j - 1].at, right = frames[j + 1].at - frames[j].at;
    const w1 = 2 * right + left, w2 = right + 2 * left;
    return (w1 + w2) / (w1 / l + w2 / r);
  });
}
function sampleScalar(frames, tangents, key, i, u) {
  const a = frames[i], b = frames[i + 1], span = b.at - a.at;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a[key] + (u3 - 2 * u2 + u) * span * tangents[key][i] +
    (-2 * u3 + 3 * u2) * b[key] + (u3 - u2) * span * tangents[key][i + 1];
}

// radiusRate: the speed the camera is already closing in at when the track starts (change of ln distance per second,
// negative inward), so a move that is under way carries on instead of starting from rest.
export function createCameraTrack(keyframes, { radiusRate = 0 } = {}) {
  if (!Array.isArray(keyframes) || keyframes.length < 2) throw new TypeError('A camera track needs two frames');
  let previousTheta;
  const frames = keyframes.map((frame, index) => {
    const camera = normalizeCameraPose(frame.camera, NaN);
    if (!camera || !finite(frame.at, 0, 3600) || (index && frame.at <= keyframes[index - 1].at) ||
        !finite(frame.light, 0, 1)) throw new TypeError('Invalid camera frame');
    const { position, target, fov } = camera;
    const d = position.map((v, i) => v - target[i]), radius = Math.hypot(...d);
    let theta = Math.atan2(d[0], d[2]);
    if (previousTheta !== undefined) {
      while (theta - previousTheta > Math.PI) theta -= 2 * Math.PI;
      while (theta - previousTheta < -Math.PI) theta += 2 * Math.PI;
    }
    previousTheta = theta;
    return { at: frame.at, x: target[0], y: target[1], z: target[2], radius: Math.log(radius),
      phi: Math.acos(Math.max(-1, Math.min(1, d[1] / radius))), theta, fov, light: frame.light };
  });
  if (frames[0].at !== 0) throw new RangeError('A camera track starts at zero');
  const duration = frames.at(-1).at;
  const tangents = Object.fromEntries(['x', 'y', 'z', 'radius', 'phi', 'theta', 'fov', 'light'].map(key => [key, trackTangents(frames, key)]));
  // Only toward the next frame, and never faster than the straight run to it: the curve stays between its two ends.
  const run = (frames[1].radius - frames[0].radius) / frames[1].at;
  if (Number.isFinite(radiusRate) && radiusRate * run > 0) tangents.radius[0] = Math.abs(radiusRate) < Math.abs(run) ? radiusRate : run;
  function sample(time) {
    const t = Math.max(0, Math.min(duration, Number.isFinite(time) ? time : 0));
    let i = frames.findIndex((f, j) => j && t <= f.at) - 1;
    if (i < 0) i = frames.length - 2;
    const u = (t - frames[i].at) / (frames[i + 1].at - frames[i].at), value = key => sampleScalar(frames, tangents, key, i, u);
    const target = [value('x'), value('y'), value('z')], r = Math.exp(value('radius')), phi = value('phi'), theta = value('theta');
    const h = r * Math.sin(phi);
    return { camera: { target, position: [target[0] + h * Math.sin(theta), target[1] + r * Math.cos(phi), target[2] + h * Math.cos(theta)], fov: value('fov') },
      light: Math.max(0, Math.min(1, value('light'))), progress: t / duration };
  }
  return { duration, sample };
}
