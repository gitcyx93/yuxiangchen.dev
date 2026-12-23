// Three natural sights whose land the survey layers do not carry at this scale: Imori Pond, Lake Daigenta and
// Mt. Myoko's summit. Their shape is here once and everything reads it: the ground (fine-surface.js, before its faces
// are made), the map's water (site-ground.js), the baked woods and rocks set on the new ground (mountain.js), the
// colour under the woods, and what stands there (nature-sight-models.js). Map units; heights above the land's top.
//   Imori Pond     lies at 138.175, 36.866. That spot is the highland hotel's own model (data/spots.json myoko), so the
//                  pond is on the open grass some 1.5 km north-east of it, not at the old mark 3 km east, which is
//                  Myoko-Kogen station. Drawn about 9 times its size.
//   Lake Daigenta  is 210 m long and in neither the 100 m water raster nor the land use (all woods there). Its outline is
//                  OpenStreetMap's (way 1116139829), drawn nearly 7 times its size about its own middle.
//   Mt. Myoko      the levelled ground of the places round it had taken its summit down to 2.9; it is given back as its
//                  own form, a lava dome inside a broken ring of outer peaks.
import { P } from './scene.js';
import { ART } from './art.js';
import { partSD, writeSiteWater } from './site-ground.js';
import { SURFACE_SHAPERS } from './fine-surface.js';

const smooth = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const place = (id, lon, lat, level, collar, points) => { const [x, z] = P(lon, lat);
  return { id, x, z, level, collar, outline: points, kind: 'water', shape: 'polygon', cx: x, cz: z, a: 0, b: 0, rot: 0, points: points.map(([u, v]) => [x + u, z + v]) }; };
export const NATURE_LAKES = [
  place('imori', 138.1855, 36.8772, 2.27, .2, [[-0.221, -0.026], [-0.215, -0.130], [-0.156, -0.202], [-0.052, -0.215], [0.039, -0.182], [0.098, -0.195], [0.169, -0.156], [0.215, -0.065], [0.208, 0.026], [0.150, 0.078], [0.130, 0.143], [0.052, 0.189], [-0.039, 0.176], [-0.098, 0.117], [-0.169, 0.078]]),
  place('daigenta', 138.8862, 36.9187, 1.86, .3, [[-0.223, -0.146], [-0.170, -0.184], [-0.084, -0.180], [-0.007, -0.188], [0.116, -0.099], [0.207, -0.003], [0.242, 0.096], [0.239, 0.211], [0.180, 0.252], [-0.057, 0.144], [-0.228, 0.026], [-0.262, -0.046]]),
];
export const natureLake = id => NATURE_LAKES.find(l => l.id === id);
const REACH = { imori: .9, daigenta: 2.4 }; // how far round each lake the land is looked at
const [MX, MZ] = P(138.1085, 36.8913);
export const MYOKO = Object.freeze({ x: MX, z: MZ, r: 1.05, top: 4 });

// Myoko: how high its own form stands at (x, z). The ring is open to the east, where the two hot-spring valleys leave it.
function myokoHeight(x, z) {
  const dx = x - MX, dz = z - MZ, a = Math.atan2(dz, dx), r0 = Math.hypot(dx, dz);
  const spurs = Math.cos(5 * a + .6) * .06 + Math.cos(9 * a + 2.1) * .04 + Math.cos(14 * a + r0 * 5) * .022;
  const r = r0 * (1 - spurs * smooth(r0, .08, .4));
  const dome = MYOKO.top - .8 * Math.pow(r / .36, 1.35), gap = .3 * smooth(Math.cos(a - .15), .72, .98);
  const rim = 3.3 + .13 * Math.cos(3 * a + 1.2) + .07 * Math.cos(7 * a) - gap - (r < .55 ? 1.6 * (.55 - r) : 1.9 * (r - .55));
  const k = 14; return Math.log(Math.exp(k * dome) + Math.exp(k * rim)) / k;
}
// the ground's height at (x, z) where it was h
export function natureHeight(x, z, h) {
  if (Math.abs(x - MX) < MYOKO.r && Math.abs(z - MZ) < MYOKO.r) {
    const r = Math.hypot(x - MX, z - MZ), own = myokoHeight(x, z), k = 9;
    if (r < MYOKO.r) h += (Math.log(Math.exp(k * own) + Math.exp(k * h)) / k - h) * (1 - smooth(r, .72, MYOKO.r));
  }
  for (const l of NATURE_LAKES) {
    if (Math.abs(x - l.x) > REACH[l.id] || Math.abs(z - l.z) > REACH[l.id]) continue;
    const d = partSD(l, x, z);
    // no slope round it rises faster than the eye looks down over it (heights are drawn several times life size, and the
    // hill south of Lake Daigenta stood in front of the water)
    if (d > 0) { const bowl = l.level + .14 * d + .3 * d * d, k = 12; if (h > bowl - .4) h = -Math.log(Math.exp(-k * h) + Math.exp(-k * bowl)) / k; }
    if (d < l.collar + .06) h = l.level + (h - l.level) * smooth(d, .06, l.collar + .06);
  }
  return h;
}
export function shapeNatureSights(g, project) {
  if (g.name === 'Beyond') return;
  const { west, east, south, north, nx, ny, h } = g, W = nx + 1, [x0, z0] = project(west, south), [x1, z1] = project(east, north), dx = (x1 - x0) / nx, dz = (z1 - z0) / ny;
  for (const [cx, cz, R] of [[MX, MZ, MYOKO.r], ...NATURE_LAKES.map(l => [l.x, l.z, REACH[l.id]])]) {
    const i0 = Math.max(0, Math.ceil((cx - R - x0) / dx)), i1 = Math.min(nx, Math.floor((cx + R - x0) / dx)), js = [(cz - R - z0) / dz, (cz + R - z0) / dz].sort((a, b) => a - b);
    for (let j = Math.max(0, Math.ceil(js[0])); j <= Math.min(ny, Math.floor(js[1])); j++) for (let i = i0; i <= i1; i++) { const k = j * W + i; h[k] = natureHeight(x0 + i * dx, z0 + j * dz, h[k]); }
  }
}
// The two waters, before anything is planted or built: houses, fields, roads' trees and woods keep off them
export const layNatureWater = () => { if (ART.model) writeSiteWater(NATURE_LAKES, 11); };

// ---- the baked woods and rocks on this ground ----
const near = (x, z) => Math.abs(x - MX) < MYOKO.r && Math.abs(z - MZ) < MYOKO.r || NATURE_LAKES.some(l => Math.abs(x - l.x) < REACH[l.id] && Math.abs(z - l.z) < REACH[l.id]);
export const onNatureGround = (x, z) => ART.model && near(x, z);
// Is there room for a tree here? The shore keeps a strip of grass; toward the side the map is looked at from (+z) the
// woods stand farther back, so the water is seen over them; and near Myoko's top they thin out, as every high ridge's do.
export function natureTree(x, z, height, chance) {
  for (const l of NATURE_LAKES) {
    if (Math.abs(x - l.x) > 1 || Math.abs(z - l.z) > 1) continue;
    const d = partSD(l, x, z), front = smooth(z - l.z, .02, .16) * (1 - smooth(Math.abs(x - l.x - .1), .24, .4));
    if (d < .09 + .3 * front || d < .16 + .4 * front && chance < .55) return false;
  }
  return !(Math.hypot(x - MX, z - MZ) < MYOKO.r && smooth(height, 3.15, 3.75) > chance);
}
// Crags on Myoko's dome and along its ring, for the mountains' own rocks (mountain.js placeRocks): [x, z, size, turn, tallness]
export const NATURE_ROCKS = (() => { let s = 77; const r = () => (s = s * 16807 % 2147483647) / 2147483647, out = [];
  for (let i = 0; i < 13; i++) { const a = i * 2.4, d = .02 + .13 * Math.sqrt(i / 13); out.push([MX + Math.cos(a) * d, MZ + Math.sin(a) * d, .022 + r() * .03, r() * 6.28, .1 + r() * .5]); }
  for (let i = 0; i < 14; i++) { const a = .75 + i / 14 * 4.9 + r() * .15, d = .52 + r() * .07; out.push([MX + Math.cos(a) * d, MZ + Math.sin(a) * d, .02 + r() * .028, r() * 6.28, .1 + r() * .4]); }
  return out; })();
SURFACE_SHAPERS.push(shapeNatureSights); // (fine-surface.js shapes the ground with it before its faces are built)
