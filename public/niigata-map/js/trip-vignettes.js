// NOTE for whoever works on the trip (user 11-26): the round ground under each fine model and the tray it stands on
// when spread are a stopgap; the user means to remake this ground. Ask before building on them. The rule they follow
// is docs/map-rules.md 3 (the trip's exception) and 2 ("a place's ground belongs to the land"); js/trip-models.js
// groundOrTray does the stopgap.
// The fine models of a guest trip's places (user 11-26: "this time every place we go gets a fine model"). Each stop is
// a small composition of the asset library's models (js/assets/: thatched farmhouses, townhouses, storehouses, the
// keep of Tsuruga Castle, Sazaedo, a brewery's chimney, boats, ponds, trees, stalls), set on a rounded plinth like a
// model on a table, and fitted to the size of the place models on the map (trip-models.js shows it in place of the
// simple one once it is built). What stands at each place follows what the place is; the arrangement is made up [est].
// Built in metres, the front toward +z (the side the trip's camera looks from), y = 0 the plinth's top.
import * as THREE from 'three';
import { buildAsset, makeContext } from './assets/index.js';
import { MAP_GAIN } from './scenes/standalone-look.js';

const wind = { strength: { value: .65 }, direction: { value: new THREE.Vector2(.8, .6) }, time: { value: 0 } }, gain = { value: MAP_GAIN }, snow = { value: 0 };
export const VIGNETTE_LIGHT = { wind, snow }; // (the trip turns the wind's clock and the snow)

// what stands at each place: [asset, params, x, z, turn (radians), seed]; ground: the plinth's top (0 grass, 1 gravel,
// 2 earth, 3 water's edge). F: the front toward the camera (the assets face −z).
const F = Math.PI;
// (a row along the road, which runs along z: each house's length runs back from it, along x, its end to the road)
// the thatched house as the Ouchi-juku scene builds it (clean thatch, Aizu's dark ridge cap, a steep roof, thick eaves)
const THATCH = { moss: 0, pitch: 1.4, eave: .9, ridgeCap: 1, toy: 1, detail: .5 };
const minkaRow = (n, x, gap) => Array.from({ length: n }, (_, i) => ['minka-thatch', { length: 15, width: 9, veranda: 0, ...THATCH }, x, -gap * (n - 1) / 2 + gap * i, x < 0 ? 0 : Math.PI, 10 + i + (x > 0 ? 5 : 0)]);
const PLACES = {
  // Ouchi-juku: thatched houses in two rows, their ends to the old road; channels, gravel yards, stubble fields beyond
  ouchijuku: { patch: 0, items: [...minkaRow(3, -14, 14), ...minkaRow(3, 14, 14),
    ['nobori', { colour: 0, height: 3.2 }, -5.8, -12, 0, 301], ['nobori', { colour: 1, height: 3 }, 5.8, 2, 0, 302], ['nobori', { colour: 2, height: 3.4 }, -5.8, 15, 0, 303],
    ['shop-sign', { dark: 0, height: 1.3 }, 6, -13, -Math.PI / 2, 304], ['goods-table', { length: 1.6 }, -6.2, 1, Math.PI / 2, 305], ['shrub', { size: .8 }, 6.2, 15, 0, 306], ['potted-plant', { size: .5 }, -6, -2, 0, 307]] },
  // Misawaya: its thatched house by the road, a red-felt bench and parasol in its yard, a lantern, firewood
  misawaya: { patch: 0, items: [['minka-thatch', { length: 15, width: 10, veranda: 0, ...THATCH, detail: .6 }, -14, 0, 0, 21], ['nobori', { colour: 1, height: 3.2 }, -5.8, -4, 0, 26], ['shop-sign', { dark: 1, height: 1.3 }, -6, 3, Math.PI / 2, 27], ['potted-plant', { size: .5 }, -5.8, -1, 0, 28], ['chaya-bench', { length: 2 }, -6, 7, Math.PI / 2, 22], ['stone-lantern', {}, -6, -6, 0, 23], ['firewood', { length: 3 }, -14, -6.5, 0, 24],
    ['minka-thatch', { length: 15, width: 9, veranda: 0, ...THATCH }, 14, 4, Math.PI, 25], ['shrub', { size: .8 }, 6, 10, 0, 29]] },
  // Tsuruga Castle: the keep with its red tiles on the island, the stone wall and moat round it
  tsurugajo: { patch: 4, radius: 36, items: [['tenshu', { scale: .8 }, 0, 0, F, 31, 3]] },
  // the lacquer workshop: a storehouse and a townhouse on the street
  lacquer: { patch: 1, items: [['kura', { length: 6, width: 5 }, -5, 0, F, 41], ['machiya', { width: 7 }, 4, 0, F, 42]] },
  // Ashina, an inn of hearths: a thatched house in its garden, a lantern
  ashina: { patch: 2, items: [['minka-thatch', { length: 15, width: 8, veranda: 1, ...THATCH, detail: .6 }, 0, -2, F, 51], ['shrub', { size: .9 }, 6, 6, 0, 54], ['stone-lantern', {}, -6, 7, 0, 52]] },
  // Iimori and Sazaedo: the hexagonal hall on its hill among cedars
  iimori: { patch: 2, items: [['sazaedo', {}, 0, -2, 0, 61], ['stone-lantern', {}, -3, 6, 0, 64], ['stone-lantern', {}, 3, 6, 0, 65]] },
  // Nanokamachi: townhouses along the street
  nanokamachi: { patch: 1, items: [['machiya', { width: 7 }, -8, 0, F, 71], ['machiya', { width: 6.5 }, 0, 0, F, 72], ['machiya', { width: 7.5, lanterns: 1 }, 8, 0, F, 73]] },
  bkitchen: { patch: 1, items: [['machiya', { width: 8 }, 0, 0, F, 81], ['chaya-bench', { length: 1.8, parasol: 0 }, -3, 9, 0, 82]] },
  tsugawa: { patch: 1, items: [['machiya', { width: 7 }, 0, 0, F, 91], ['chaya-bench', { length: 1.8 }, 4, 9, 0, 92]] },
  // Rankeiso: an inn on the bank of a mountain stream
  rankeiso: { patch: 3, items: [['house-tiled', { length: 14, width: 6 }, -3, -3, F, 101], ['house-tiled', { length: 9, width: 5 }, 10, -5, F + .3, 102]] },
  // the copper workshop: a tiled house on the street, its pots out on a stall
  tumbler: { patch: 1, items: [['house-tiled', { length: 11, width: 5 }, 0, -1, F, 111], ['stall', { length: 2.6 }, 0, 6, F, 112]] },
  bit: { patch: 1, items: [['machiya', { width: 8 }, 0, 0, F, 121]] },
  // the knife maker: a shed with the forge's fire in a yard, firewood
  knife: { patch: 2, items: [['shed', { length: 7, width: 4 }, 0, -2, F, 131], ['fish-grill', { fish: 4 }, -5, 4, 0, 132], ['firewood', { length: 3 }, 5, 4, 0, 133]] },
  // Yukiro Uohyo, a teahouse: a townhouse behind a black board fence, red lanterns
  uohyo: { patch: 1, items: [['machiya', { width: 8, lanterns: 3, fence: 1 }, 0, 0, F, 141]] },
  // the port town walk: the old customs house's white walls on the quay, a boat on the water
  portwalk: { patch: 3, items: [['kura', { length: 8, width: 5 }, -3, -2, F, 151], ['boat', { length: 6 }, 4, 13, .3, 153, -.7]] },
  marui: { patch: 1, items: [['machiya', { width: 7, lanterns: 1 }, 0, 0, F, 161]] },
  // the Former Saito Villa: the house and its garden pond
  saito: { patch: 2, items: [['house-tiled', { length: 13, width: 6 }, -2, -4, F, 171], ['pond', { radius: 5 }, 6, 6, 0, 172], ['stone-lantern', {}, -5, 6, 0, 173]] },
  nipponia: { patch: 1, items: [['machiya', { width: 7, lanterns: 2 }, -4, 0, F, 181], ['machiya', { width: 6.5 }, 4.5, 0, F, 182]] },
  // the izakaya crawl: lanterns along a lane, a ramen cart in the street
  pubs: { patch: 1, items: [['machiya', { width: 6.5, lanterns: 3 }, -4, 0, F, 191], ['machiya', { width: 6, lanterns: 2 }, 4, 0, F, 192], ['yatai', { length: 2.2 }, 0, 10, -Math.PI / 2, 193]] },
  // Fukushimagata: the lagoon's water and its reed beds, egrets, a boat
  fukushimagata: { patch: 5, radius: 30, items: [['egret', { size: 1.6 }, -12, 10, .5, 204], ['egret', { size: 1.6 }, 13, -6, 2, 205], ['boat', { length: 5 }, 3, 2, .8, 206, -.35]] },
  kataraitei: { patch: 1, items: [['kura', { length: 6, width: 4.5 }, -4, 0, F, 211], ['house-tiled', { length: 9, width: 5 }, 5, 0, F, 212]] },
  // the Northern Culture Museum: a great landowner's house, its storehouse, its garden
  hoppo: { patch: 2, items: [['house-tiled', { length: 16, width: 7 }, 0, -3, F, 221], ['kura', { length: 5.6, width: 4.4 }, -12, 2, F, 222], ['pond', { radius: 4 }, 8, 7, 0, 223]] },
  // Ponshukan in Niigata station
  ponshukan: { patch: 1, items: [['station', { length: 30 }, 0, -3, F, 231], ['stall', { length: 2.4 }, 0, 9, F, 232]] },
  hotaru: { patch: 1, items: [['machiya', { width: 7.5, lanterns: 2, fence: 1 }, 0, 0, F, 241]] },
  // the brewery: storehouses and the brick chimney
  sasaiwai: { patch: 1, items: [['kura', { length: 8, width: 5 }, -4, -1, F, 251], ['kura', { length: 6, width: 4.4 }, 6, 1, F, 252], ['chimney', { height: 16 }, -9, -5, 0, 253]] },
  kanoha: { patch: 1, items: [['machiya', { width: 7.5, lanterns: 1 }, 0, 0, F, 261], ['stone-lantern', {}, 5, 7, 0, 262]] },
  tsubamesanjo: { patch: 1, items: [['station', { length: 40 }, 0, -2, F, 271]] },
};
export const hasVignette = id => !!PLACES[id];

// Builds a stop's fine model, in metres: its ground (assets/ground/patch.js) with what stands on it; returns
// { group, ground, size: across (m), height (m) }.
export function buildVignette(id, season) {
  const spec = PLACES[id]; if (!spec) return null;
  const group = new THREE.Group(); group.name = 'fine:' + id;
  const things = new THREE.Group(); group.add(things);
  for (const [name, params, x, z, ry, seed, y = 0] of spec.items) {
    const o = buildAsset(name, params, makeContext({ seed, season, wind, gain, snow })).object; o.position.set(x, y, z); o.rotation.y = ry; things.add(o);
  }
  const box = new THREE.Box3().setFromObject(things), half = Math.max(Math.abs(box.min.x), box.max.x, Math.abs(box.min.z), box.max.z);
  const R = spec.radius || Math.max(20, half * 1.3);
  const ground = buildAsset('ground-patch', { radius: R, kind: spec.patch, trees: 6 }, makeContext({ seed: 7 + spec.patch, season, wind, gain, snow })).object; group.add(ground);
  things.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
  return { group, ground, size: R * 2, height: box.max.y };
}
