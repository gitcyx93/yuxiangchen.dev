// A camera occupies the space from its eye to its near plane. All coordinates
// and heightAt values here use the rendered terrain, including its surface Y.
const SKIN = .006, STEP = .05, MIN_NEAR = .012, MAX_SWEEP = 4;
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

function viewDirection(position, target) {
  const d = target.map((v, i) => v - position[i]), length = Math.hypot(...d);
  return length ? d.map(v => v / length) : [0, -1, 0];
}

function frame(position, target) {
  const forward = viewDirection(position, target);
  const horizontal = Math.hypot(forward[0], forward[2]);
  const right = horizontal ? [-forward[2] / horizontal, 0, forward[0] / horizontal] : [1, 0, 0];
  const up = [-right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1]];
  return { forward, right, up };
}

// Check the centre, corners and edge midpoints, including the space in front of
// the eye. Testing only the final plane could miss a crest inside the near clip.
export function cameraTerrainClearance(options) {
  return clearanceAtPose(options);
}

function clearanceAtPose({ position, target, near, fov, aspect, heightAt }, eyeGround) {
  const { forward, right, up } = frame(position, target), half = Math.tan(fov * Math.PI / 360);
  let gap = position[1] - (eyeGround ?? heightAt(position[0], position[2]));
  const depths = Math.max(1, Math.ceil(near / STEP));
  for (let i = 1; i <= depths; i++) {
    const d = near * i / depths, h = d * half, w = h * aspect;
    const x = position[0] + forward[0] * d, y = position[1] + forward[1] * d, z = position[2] + forward[2] * d;
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      const px = x + right[0] * w * u + up[0] * h * v;
      const py = y + right[1] * w * u + up[1] * h * v;
      const pz = z + right[2] * w * u + up[2] * h * v;
      gap = Math.min(gap, py - heightAt(px, pz));
    }
  }
  return gap - SKIN;
}

function at(previous, current, t) {
  return { position: mix3(previous.position, current.position, t), target: mix3(previous.target, current.target, t) };
}

function sweep(previous, current, optics, heightAt) {
  const a = viewDirection(previous.position, previous.target), b = viewDirection(current.position, current.target);
  const angle = Math.acos(Math.max(-1, Math.min(1, a.reduce((sum, v, i) => sum + v * b[i], 0))));
  const half = Math.tan(optics.fov * Math.PI / 360);
  const radius = optics.near * Math.sqrt(1 + half * half * (1 + optics.aspect * optics.aspect));
  const travel = Math.hypot(current.position[0] - previous.position[0], current.position[2] - previous.position[2]);
  const steps = Math.max(1, Math.ceil((travel + angle * radius) / STEP));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, pose = at(previous, current, t);
    const eyeGround = heightAt(pose.position[0], pose.position[2]);
    const eyeBlocked = pose.position[1] < eyeGround + SKIN;
    if (eyeBlocked || clearanceAtPose({ ...pose, ...optics, heightAt }, eyeGround) < 0) {
      return { low: Math.max(0, (i - 1) / steps), high: t, eyeBlocked };
    }
  }
  return null;
}

// Clearance grows from zero at the target to margin at the eye. A crest near
// the target needs a steeper viewing angle than the same crest near the eye.
export function sightHeight({ position, target, heightAt, margin = 0, samples = 28 }) {
  const dx = position[0] - target[0], dz = position[2] - target[2];
  const distance = Math.hypot(dx, dz);
  if (distance < 1e-6) return position[1];
  // When panning uphill, the focus eases up to the ground. Raising the eye
  // cannot reveal a point below that ground; check visibility to its surface.
  const targetY = Math.max(target[1], heightAt(target[0], target[2]));
  const maxStep = distance / Math.min(256, Math.max(1, samples));
  let need = position[1], crest = 0, interval = 0;
  function check(along) {
    const s = along / distance;
    const height = heightAt(target[0] + dx * s, target[2] + dz * s);
    const eye = targetY + (height - targetY) / s + margin;
    if (eye <= need) return false;
    need = eye; crest = along; return true;
  }
  for (let start = 0; start < distance;) {
    // Begin at terrain scale. Gradually widen the intervals on longer views
    // without skipping a fixed percentage of the sight line at either end.
    const step = Math.min(maxStep, Math.max(2 * STEP, start / 8));
    const end = Math.min(distance, start + step);
    if (check((start + end) / 2)) interval = end - start;
    start = end;
  }
  // A sample on a flank underestimates the lift at the summit. Refine the
  // strongest obstruction locally; an already clear view needs no extra probes.
  for (let i = 0; interval > 0 && i < 7; i++) {
    const centre = crest;
    interval *= .5;
    if (centre - interval > 0) check(centre - interval);
    if (centre + interval <= distance) check(centre + interval);
  }
  return need;
}

// First shorten the near clip, preserving the requested low view. Move the eye
// only where the terrain actually reaches it (or the smallest near plane).
// A short continuous move stops at contact if its endpoints straddle a ridge;
// explicit jumps reset previous in the camera adapter and validate their arrival.
export function resolveTerrainCamera({ position, target, previous = null, heightAt, fov, aspect, clearance = .25, near = .5 }) {
  const pose = { position: [...position], target: [...target] };
  const ground = heightAt(position[0], position[2]);
  pose.position[1] = Math.max(pose.position[1], ground + clearance);
  const optics = { fov, aspect, near: Math.min(near, Math.max(MIN_NEAR, (pose.position[1] - ground) * .35)) };
  const gap = () => cameraTerrainClearance({ ...pose, ...optics, heightAt });
  let remaining = gap();
  while (remaining < 0 && optics.near > MIN_NEAR) {
    optics.near = Math.max(MIN_NEAR, optics.near * .5); remaining = gap();
  }
  while (remaining < 0) {
    pose.position[1] += -remaining + SKIN; remaining = gap();
  }

  // Large placement changes (for example a restored view) have no intervening
  // frames to sweep. Ordinary drags, orbits and flight steps take this path.
  // A stationary eye and target have no path to sweep. Still run the current
  // volume check above, so changed terrain, FOV or aspect cannot reuse stale safety.
  const unchanged = previous && previous.position.every((v, i) => v === pose.position[i]) && previous.target.every((v, i) => v === pose.target[i]);
  const travel = previous && !unchanged && Math.hypot(...position.map((v, i) => v - previous.position[i]));
  let blocked = false;
  if (previous && !unchanged && travel <= MAX_SWEEP) {
    let hit = sweep(previous, pose, optics, heightAt);
    while (hit && !hit.eyeBlocked && optics.near > MIN_NEAR) {
      optics.near = Math.max(MIN_NEAR, optics.near * .5); hit = sweep(previous, pose, optics, heightAt);
    }
    if (hit) {
      // previous was a safe rendered pose. Locate contact instead of letting
      // motion easing leave the camera inside the slope for several frames.
      let { low, high } = hit;
      for (let i = 0; i < 10; i++) {
        const mid = (low + high) / 2;
        if (cameraTerrainClearance({ ...at(previous, pose, mid), ...optics, heightAt }) >= 0) low = mid;
        else high = mid;
      }
      Object.assign(pose, at(previous, pose, low)); blocked = true;
    }
  }
  return { ...pose, near: optics.near, blocked };
}
