// Which high ground is really under trees. The county's ground colours are painted once from 62 up (ground-cache.js), and
// that paint knows the woods by the land use and by height: every slope above the plain got the far woods' blue-green,
// and wherever no tree had been planted (a glade, a valley floor, a summit) the bare ground lay there like deep water.
// Here the trees as planted say it: each adds its crown's area to its cell, and where the crowns leave the ground open
// it is marked as grass in the copy of the woods raster that paint reads. Marked: alpine cover (alpha) with no autumn
// band (blue); map-surface-nodes.js `openG` reads the two together. Steep faces take rock from the same alpine paint.
const smooth = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const OPEN_GROUND = Object.freeze({
  crown: .6,           // a crown's width, of the tree's size [est]
  shade: [.3, .8],     // crown area over ground area: open below the first, woods from the second on (measured over
                       // the county, 3 x 3 cells: closed woods stand at 1.2 and more, the thin ones on the tops at .1 to .7)
  height: [.2, .5]     // map units above the plain: from here up the paint's blue-green is laid (its own ramp is .3 to .8)
});
let crowns = null;
export function noteCrown(x, z, size, { w, h, step, x0, z0 }) {
  crowns ||= new Float32Array(w * h);
  const i = Math.floor((x - x0) / step), j = Math.floor((z - z0) / step);
  if (i >= 0 && j >= 0 && i < w && j < h) crowns[j * w + i] += Math.PI / 4 * (size * OPEN_GROUND.crown) ** 2 / (step * step);
}
// one running mean over three cells along rows (dx) or columns: wider, and the woods' colour runs out past their edge
function mean3(a, w, h, dx) {
  const out = new Float32Array(a.length), step = dx ? 1 : w;
  for (let j = dx ? 0 : 1; j < (dx ? h : h - 1); j++) for (let i = dx ? 1 : 0; i < (dx ? w - 1 : w); i++) { const k = j * w + i; out[k] = (a[k - step] + a[k] + a[k + step]) / 3; }
  return out;
}
// wooded(x, z): is this woodland or waste in the land use (fields, towns and water keep their own colours); heightAt(x, z): map units above the plain
export function markOpenGround({ bytes, w, h, step, x0, z0, wooded, heightAt }) {
  if (!crowns) return 0;
  const shade = mean3(mean3(crowns, w, h, true), w, h, false); crowns = null;
  const { shade: S, height: H } = OPEN_GROUND; let marked = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const n = j * w + i; if (shade[n] >= S[1]) continue;
    const x = x0 + (i + .5) * step, z = z0 + (j + .5) * step; if (!wooded(x, z)) continue;
    const open = (1 - smooth(shade[n], ...S)) * smooth(heightAt(x, z), ...H), k = n * 4; if (!open) continue;
    bytes[k] = Math.round(bytes[k] * (1 - open)); bytes[k + 2] = Math.round(bytes[k + 2] * (1 - open)); bytes[k + 3] = Math.max(bytes[k + 3], Math.round(255 * open)); marked++;
  }
  return marked;
}
