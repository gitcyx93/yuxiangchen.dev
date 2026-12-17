// The average a grass clump cell comes to (the clumps' colour where they are too small to draw), measured once.
// On its own, without three, so the native ground's shader text (native-map/land-shaders.js) can read it too.
import { GRASS_CARPET as G } from './grass-carpet.js';
let MEAN = null;
export const grassMean = () => clumpMean();
function clumpMean() {
  if (MEAN) return MEAN;
  const C = G.clump, fr = x => x - Math.floor(x), h = (x, y) => { let a = fr(x * .1031), b = fr(y * .1031), c = fr(x * .1031); const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fr((a + b) * c); };
  let sum = 0, n = 0;
  for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { const fx = (i + .5) / 64 * 6, fz = (j + .5) / 64 * 6; let top = 0, cover = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const cx = Math.floor(fx) + a, cz = Math.floor(fz) + b;
      const ox = cx + h(cx, cz), oz = cz + h(cx + 17.3, cz + 5.1), size = C.size[0] + (C.size[1] - C.size[0]) * h(cx + 3.7, cz + 11.9), r5 = h(cx + 5.5, cz + 7.7);
      const H = (C.height[0] + (C.height[1] - C.height[0]) * h(cx + 9.1, cz + 2.3)) * r5 * r5, d = Math.hypot(fx - ox, fz - oz) / (size * .5 / C.cell), dome = Math.pow(Math.max(0, 1 - d), .6);
      top = Math.max(top, H * dome); cover = Math.max(cover, Math.min(1, Math.max(0, (1 - d) / .25))); }
    const t = top / C.height[1], k = G.root + (1 - G.root) * Math.pow(t, .7);
    sum += (1 - cover) * G.floor[1] + cover * k * (1 + (G.tip[1] - 1) * t); n++; }
  return MEAN = sum / n;
}
