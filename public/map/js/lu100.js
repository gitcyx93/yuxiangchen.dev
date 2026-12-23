// The 100 m land-use grid (国土数値情報 土地利用細分メッシュ 2021; see data/README.md), generalized for drawing:
// small patches merged away and edges smoothed (tools/generalize_landuse100.py -> data/landuse100-smooth.png), so the
// map shows whole woods, plains and towns instead of speckle.
// One byte per cell, the class numbers below. Read once at start; everything that needs to know "what kind of land
// is this" asks here, so the ground colours, the fields, the houses and the woods all follow the same map.
import { lonOf, latOf, P } from './scene.js';
import { CITY_ENABLED } from './city-layout.js';
import { createCityRaster } from './city-water.js';
import { assetURL } from './asset-url.js';

export const LU = { OUT: 0, PADDY: 1, FARM: 2, FOREST: 3, WASTE: 4, BUILT: 5, ROAD: 6, RAIL: 7, OTHER: 8, WATER: 9, BEACH: 10, GOLF: 11 };
export const G100 = { west: 137.55, north: 38.6, cellLon: .00125, cellLat: 1 / 1200, cols: 2160, rows: 2280, cls: null }; // east to 140.25 (Aizu, user 11-13)

export async function loadLu100() {
  // no colour conversion: the pixel values are class numbers, not colours
  const img = await createImageBitmap(await (await fetch(assetURL('data/landuse100-smooth.png'))).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = G100.cols; c.height = G100.rows;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, G100.cols, G100.rows).data, cls = new Uint8Array(G100.cols * G100.rows);
  for (let i = 0; i < cls.length; i++) cls[i] = px[i * 4]; // grey PNG: red channel holds the class
  G100.cls = cls;
  if (CITY_ENABLED) {
    const response = await fetch(assetURL('data/landuse100.png'));
    if (!response.ok) throw new Error('City land-use source: ' + response.status);
    const raw = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    g.clearRect(0, 0, c.width, c.height); g.drawImage(raw, 0, 0);
    const pixels = g.getImageData(0, 0, c.width, c.height).data;
    const source = new Uint8Array(cls.length);
    for (let i = 0; i < source.length; i++) source[i] = pixels[i * 4];
    G100.city = createCityRaster(G100, source, P); raw.close();
  }
  img.close();
}
// class at a map point (x, z)
export function luAt(x, z) {
  const lon = lonOf(x), lat = latOf(z);
  const c = Math.floor((lon - G100.west) / G100.cellLon), r = Math.floor((G100.north - lat) / G100.cellLat);
  return c < 0 || r < 0 || c >= G100.cols || r >= G100.rows ? 0 : G100.cls[r * G100.cols + c];
}
// share of a square around (x, z) (half-size h, n×n samples) that is of class k (or any of an array of classes)
export function luShare(x, z, h, k, n = 5) {
  const ks = [k].flat(); let hit = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (ks.includes(luAt(x - h + 2 * h * (i + .5) / n, z - h + 2 * h * (j + .5) / n))) hit++;
  return hit / (n * n);
}
