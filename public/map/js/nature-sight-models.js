// What stands at the natural sights (nature-sights.js), from the asset library (js/assets/):
// Senkaku Bay's sea stacks, Imori Pond's mirror, reeds and boardwalk, Lake Daigenta's footbridge and arch dam. Built the first time each comes
// near, and again when the season changes (their grass, reeds and lilies follow it).
import { buildAsset, makeContext } from './assets/index.js';
import { MAP_GAIN } from './scenes/standalone-look.js';
import { fineSightMetre } from './scale-law.js';
import { ROOF_SNOW } from './kit.js';
import { WIND } from './season-blend.js';
import { SURF, lonOf, latOf, invalidateShadows } from './scene.js';
import { S } from './state.js';
import { natureLake } from './nature-sights.js';

const sights = [];
const disposeTree = g => g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) m.dispose(); } });
// detail(lon, lat, y): a group that grows in when near (details.js); refade(group): gives new meshes its present fade
export function addNatureSights(detail, refade) {
  const u = fineSightMetre();
  const add = (name, lon, lat, y, items) => { const g = detail(lon, lat, y); g.name = 'nature-sight:' + name; sights.push({ g, items, refade, season: null, pending: false }); };
  // Senkaku Bay: the stacks stand in the water between the beach and the tour boat (which keeps its place, details.js).
  // The drawn shore runs .29 rad off north here, and the group is turned to follow it
  add('senkaku', 138.22715, 38.089, 0, () => [['sea-stacks', {}, 0, 0, 0, -.29, 23]]);
  const at = l => [lonOf(l.x), latOf(l.z), SURF + l.level];
  const pond = natureLake('imori'), lake = natureLake('daigenta');
  add('imori', ...at(pond), () => [['mirror-pond', { shore: pond.outline.map(([x, z]) => [x / u, z / u]) }, 0, 0, 0, 0, 31]]);
  // the footbridge over the southern arm; the dam across the north-western end, its bow to the lake
  const span = (name, params, a, b, y, seed, over = 0) => [name, { ...params, length: Math.hypot(b[0] - a[0], b[1] - a[1]) / u + over }, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, -Math.atan2(b[1] - a[1], b[0] - a[0]), seed];
  add('daigenta', ...at(lake), () => [['lake-emerald', { shore: lake.outline.map(([x, z]) => [x / u, z / u]) }, 0, 0, 0, 0, 5], span('footbridge-suspended', {}, [-.068, .159], [.257, .105], 0, 7), span('arch-dam', { height: 9 }, [-.176, -.196], [-.27, -.041], 0, 9, 1.5)]);
}
export function updateNatureSights() {
  for (const s of sights) {
    if (!s.g.visible || s.pending || s.season === S.season) continue;
    s.pending = true; const season = S.season;
    setTimeout(() => { try {
      const old = s.g.children.slice();
      for (const [name, params, x, y, z, turn, seed] of s.items()) {
        const o = buildAsset(name, params, makeContext({ seed, unit: fineSightMetre(), season, wind: WIND, snow: ROOF_SNOW, gain: { value: MAP_GAIN } })).object;
        o.position.set(x, y, z); o.rotation.y = turn; s.g.add(o);
      }
      for (const o of old) { s.g.remove(o); disposeTree(o); }
      s.season = season; s.refade(s.g); invalidateShadows();
    } catch (e) { console.error('nature sight', s.g.name, e); s.season = season; } s.pending = false; }, 0);
  }
}
