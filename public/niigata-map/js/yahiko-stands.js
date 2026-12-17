// A stand is a property of the surveyed 100 m land, not of the trees left in
// this frame. Reuse the existing .05-unit woods raster and its world projection.
// The red channel stores canopy closure, blue stores relief under the individual
// crowns. Green (broadleaf fraction) and alpha (alpine cover) stay as surveyed.
const clamp = (x) => Math.max(0, Math.min(1, x));
const rand = (i, j) => {
  let h = Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

// Join close neighbours across small holes, without inflating the banks and
// field margins. Count in two directions so the cost does not grow with radius.
export function standMask(cover, w, h) {
  const count = new Uint8Array(w * h),
    interior = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let n = 0;
    for (let x = 0; x < w; x++) {
      n += cover[row + x];
      if (x >= 7) n -= cover[row + x - 7];
      if (x >= 6) count[row + x - 3] = n;
    }
  }
  for (let x = 3; x < w - 3; x++) {
    let n = 0;
    for (let y = 0; y < h; y++) {
      n += count[y * w + x];
      if (y >= 7) n -= count[(y - 7) * w + x];
      if (y < 6) continue;
      const k = (y - 3) * w + x;
      // A solitary outlying stem is not a clearing. A single forest pixel
      // beside an open field is not a reason to colour the field green.
      const t = clamp((n - 7) / 30);
      interior[k] = Math.round(255 * t * t * (3 - 2 * t) * (cover[k] ? 1 : clamp((n - 17) / 21)));
    }
  }
  return interior;
}

export function paintStands({ bytes, w, h, step, x0, z0, wooded }) {
  const cover = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      cover[j * w + i] = +wooded(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step);
    }
  const fill = standMask(cover, w, h);
  // A soft height field of overlapping tussocks, one highlight on the upper
  // shoulder rather than a hard, dark drop shadow per tree on bright grass.
  const crowns = new Float32Array(w * h);
  for (let j = 4; j < h - 4; j += 2)
    for (let i = 4; i < w - 4; i += 2) {
      if (!fill[j * w + i]) continue;
      const dx = rand(i, j) * 2 - 1,
        dz = rand(j + 33, i - 17) * 2 - 1,
        r = 0.45 + rand(i - 7, j) * 0.55;
      for (let b = -3; b <= 3; b++)
        for (let a = -3; a <= 3; a++) {
          const x = a - dx,
            z = b - dz,
            k = (j + b) * w + i + a;
          crowns[k] = Math.max(crowns[k], r - (x * x + 0.75 * z * z) * 0.15);
        }
    }
  for (let k = w + 1; k < w * (h - 1) - 1; k++) {
    const p = k * 4;
    bytes[p] = Math.max(bytes[p], fill[k]);
    const lean = crowns[k + 1] - crowns[k - 1] + 0.57 * (crowns[k + w] - crowns[k - w]);
    bytes[p + 2] = Math.round(255 * clamp(0.4 + 0.29 * crowns[k] + 0.43 * lean));
  }
}
