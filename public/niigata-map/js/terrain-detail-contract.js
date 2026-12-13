// Pure, testable contract shared by the optional DEM bake and ground shader.
export const TERRAIN_FADE = Object.freeze({ fineStart: 18, fineEnd: 35, start: 32, end: 55 });
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const terrainDetailWeight = distance => 1 - smooth(TERRAIN_FADE.start, TERRAIN_FADE.end, distance);
export const terrainFineWeight = distance => 1 - smooth(TERRAIN_FADE.fineStart, TERRAIN_FADE.fineEnd, distance);

export function validateTerrainMetadata(meta) {
  if (meta?.version !== 1 || !Array.isArray(meta.bounds) || meta.bounds.length !== 4 || !meta.bounds.every(Number.isFinite))
    throw new Error('Invalid pilot terrain metadata');
  const [west, east, south, north] = meta.bounds;
  if (!(west < east && south < north && west >= -180 && east <= 180 && south >= -90 && north <= 90))
    throw new Error('Invalid pilot terrain bounds');
  if (![meta.width, meta.height].every(n => Number.isInteger(n) && n >= 2 && n <= 4096))
    throw new Error('Invalid pilot terrain raster dimensions');
  if (meta.origin !== 'north-west' || meta.texels !== 'cell-centred' ||
      ![meta.fineGradientScale, meta.mediumGradientScale].every(n => Number.isFinite(n) && n > 0 && n <= 4))
    throw new Error('Unsupported pilot terrain encoding');
  return meta;
}
