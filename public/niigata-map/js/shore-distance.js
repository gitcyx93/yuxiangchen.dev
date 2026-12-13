// Exact signed Euclidean distance to the opposite class in a binary shore mask.
// Distances keep the original half-pixel offset; positive values point out to sea.

// 1-D squared distance transform (Felzenszwalb & Huttenlocher).
function dt1(f, n, out, v, z) {
  let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; out[q] = (q - v[k]) ** 2 + f[v[k]]; }
}

export function signedDistance(land, width, height, pixelsPerUnit) {
  const INF = 1e12, column = new Int32Array(width * height), d = new Float32Array(width * height);
  const lastLand = new Int32Array(width), lastSea = new Int32Array(width);
  // In a binary mask, the first-axis nearest opposite pixel is above or below in the same column.
  // Store the integer pixel distance (-1 means absent), shared by both sea and land transforms.
  lastLand.fill(-1); lastSea.fill(-1);
  for (let y = 0; y < height; y++) for (let x = 0, row = y * width; x < width; x++) {
    const k = row + x; let other;
    if (land[k]) { lastLand[x] = y; other = lastSea[x]; }
    else { lastSea[x] = y; other = lastLand[x]; }
    column[k] = other < 0 ? -1 : y - other;
  }
  lastLand.fill(-1); lastSea.fill(-1);
  for (let y = height - 1; y >= 0; y--) for (let x = 0, row = y * width; x < width; x++) {
    const k = row + x; let other;
    if (land[k]) { lastLand[x] = y; other = lastSea[x]; }
    else { lastSea[x] = y; other = lastLand[x]; }
    if (other >= 0 && (column[k] < 0 || other - y < column[k])) column[k] = other - y;
  }
  const f = new Float64Array(width), out = new Float64Array(width), v = new Int32Array(width), zz = new Float64Array(width + 1);
  // The second axis is the original transform, with the same Float64 squared distances and finite sentinel.
  // Only the opposite class consumes each result, so two full-size output grids are unnecessary.
  for (let y = 0; y < height; y++) for (const target of [0, 1]) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const k = row + x, a = column[k];
      f[x] = land[k] === target ? 0 : a < 0 ? INF : a * a;
    }
    dt1(f, width, out, v, zz);
    for (let x = 0; x < width; x++) if (land[row + x] !== target)
      d[row + x] = (target ? Math.sqrt(out[x]) - .5 : -Math.sqrt(out[x]) + .5) / pixelsPerUnit;
  }
  return d;
}
