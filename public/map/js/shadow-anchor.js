import { Matrix4, Vector3 } from 'three';

const basis = new Matrix4(), origin = new Vector3();
// This bounds movement from the last depth pass, not the last display frame.
// The sample may retain at most 1/64 of the map width (64 texels of 4096, 128 of 8192: a finer map is not drawn again
// any more often for the same pan).
export function shadowPanMargin(distance, half, texel, sample) {
  return sample ? Math.min(half / 32, distance * .016)
    : Math.min(24 * texel, half / 85, distance * .0065);
}
// Keep a fixed world point at the same fractional texel when the view pans. The
// orthographic sun camera's rows, not world X and Z, are the shadow texture axes.
// Round depth as well so floating-point camera jitter doesn't invalidate a cell.
export function snapShadowAnchor(out, target, direction, up, stepX, stepY) {
  const e = basis.lookAt(direction, origin, up).elements;
  const x = target.x, z = target.z; // map footprint, not the camera's altitude
  const u = Math.round((x*e[0] + z*e[2]) / stepX) * stepX;
  const v = Math.round((x*e[4] + z*e[6]) / stepY) * stepY;
  const stepZ = Math.min(stepX, stepY);
  const w = Math.round((x*e[8] + z*e[10]) / stepZ) * stepZ;
  return out.set(u*e[0]+v*e[4]+w*e[8], u*e[1]+v*e[5]+w*e[9], u*e[2]+v*e[6]+w*e[10]);
}
