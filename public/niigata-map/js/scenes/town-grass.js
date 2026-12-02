const f = Math.fround, fract = x => f(x - Math.floor(x));
// Reference for the first (density) grass vertex hash. The geometry still uses
// its original GPU hash, not this CPU approximation, for retained blades.
export function grassCellHash(x, z) {
  const a = fract(f(x * f(.1031))), b = fract(f(z * f(.103))), c = fract(f(x * f(.0973)));
  const q = f(f(f(a * f(b + f(33.33))) + f(b * f(c + f(33.33)))) + f(c * f(a + f(33.33))));
  return fract(f(f(f(a + q) + f(b + q)) * f(c + q)));
}
const HASH_GUARD = .05;
export function grassCellMayGrow(maxDensity, x, z) {
  if (maxDensity <= .23) return false;
  const t = Math.max(0, Math.min(1, (maxDensity - .2) / .75));
  const probability = 1.02 * t * t * (3 - 2 * t) - .01;
  const hash = grassCellHash(x, z);
  // If contraction or implementation differences could affect the decision,
  // including wrapping fract near 1, leave it to the original vertex shader.
  return hash >= 1 - HASH_GUARD || hash <= probability + HASH_GUARD;
}

// The blade shader jitter stays inside each cell. Any linearly filtered texel that
// could support a blade in that cell must fall inside these conservative bounds.
// Below .23 the shader's keep test is negative even when the blade's hash is zero.
export async function packedGrassCells(mask, size, grid, rest = () => {}, thinning = false, rejectHash = false) {
  const first = i => Math.max(0, Math.floor(i * size / grid - .5));
  const last = i => Math.min(size - 1, Math.floor((i + 1) * size / grid - .5) + 1);
  const bins = Array.from({ length: thinning ? 128 : 1 }, () => []);
  for (let j = 0; j < grid; j++) {
    const y0 = first(j), y1 = last(j);
    for (let i = 0; i < grid; i++) {
      const x0 = first(i), x1 = last(i);
      let max = 0;
      for (let y = y0; y <= y1 && (rejectHash || max <= .23); y++) for (let x = x0; x <= x1; x++) {
        max = Math.max(max, mask[(y * size + x) * 4 + 1]);
        if (!rejectHash && max > .23) break;
      }
      if (max <= .23 || (rejectHash && !grassCellMayGrow(max, i, j))) continue;
      const id = j * grid + i;
      if (!thinning) { bins[0].push(id); continue; } // keep even the original draw order
      // A stable random prefix: lowering the instance count thins grass across the
      // patch instead of chopping off rows or moving the remaining blades.
      let hash = Math.imul(id ^ (id >>> 16), 0x45d9f3b);
      hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
      bins[(hash ^ (hash >>> 16)) & 127].push(id);
    }
    if ((j & 31) === 31) await rest();
  }
  const out = new Float32Array(bins.reduce((n, b) => n + b.length, 0)); let offset = 0;
  for (const b of bins) { out.set(b, offset); offset += b.length; }
  return out;
}

// Keep every original id, but let the renderer reject 10 m squares instead of
// an entire 40 m tile. The mask and the blade shader still use the tile's origin.
export function groupGrassCells(ids, grid, sides) {
  const bins = Array.from({ length: sides * sides }, () => []);
  for (const id of ids) {
    const x = Math.floor((id % grid) * sides / grid), z = Math.floor(Math.floor(id / grid) * sides / grid);
    bins[z * sides + x].push(id);
  }
  return bins.flatMap((bin, i) => bin.length ? [{ x: i % sides, z: Math.floor(i / sides), ids: new Float32Array(bin) }] : []);
}

// Retain the entire silhouette when close. Only thin the grass whose usual width
// has become subpixel, using the nearest point of the patch rather than its middle.
export function grassBudget(pixelWidth) {
  const t = Math.max(0, Math.min(1, (pixelWidth - .35) / .6));
  return .10 + .90 * t * t * (3 - 2 * t);
}
