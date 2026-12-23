// A sight rebuilt from the asset library (js/assets/), in place of its toy model (art review 12-11: the place models
// were large flat faces in toy colours beside a ground, trees and houses that are already the miniature's).
// One layout per sight, in metres, read twice:
//   · fineSight(id, unit)   the close form: the library's own buildings and props, piece by piece (a kura's plaster
//                            bands, namako dado and tiles; a brick chimney course by course; a vat's staves and hoops);
//   · fineFar(id, api, unit) the form from afar: the same things at the same places and sizes as plain blocks in the
//                            same colours (the library's albedo under the map's gain), so the two change places
//                            without the place moving or changing its bulk.
// spotmodels.js builds the far form with the map, builds the close form the first time the camera comes near, and
// fades the two into each other pixel by pixel (sight-near.js sightFormFades), like every other model's two forms.
// Size: a metre here is the houses' own drawn metre at the zoom level where a sight stops shrinking (scale-law.js
// fineSightMetre), so the houses beside it are its ruler; the model follows the sights' own law (sightGrow) like the rest.
// ?sightfine=off draws the old toy model, to compare.
import * as THREE from 'three';
import { ART } from './art.js';
import { landmarkCrown } from './assets/parts/landmark-crown.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildAsset, makeContext, ASSETS, defaultParams } from './assets/index.js';
import { LOOK } from './assets/core/look.js';
import { MAP_GAIN } from './scenes/standalone-look.js';
import { smooth } from './scale-law.js';
import { KEEP } from './assets/buildings/castle.js';
import { waterPlaces, waterBlocks } from './sights/water.js';
import { hallWindows, HALL_FLOOR } from './assets/buildings/modern.js';
import { hallPlaces, hallBlocks } from './sights/hall.js';
import { terraceBays } from './assets/buildings/mine.js';
import { valleyPlaces } from './sights/valley.js';
import { STOREY, FISH, marketLamps } from './assets/buildings/sight-fronts.js';
import { templeFront } from './assets/buildings/temple.js';
import { townPlaces, townBlocks } from './sights/town.js';
import { uplandPlaces, uplandBlocks, uplandLamps } from './sights/upland.js';
import { COAST_PLACES, coastFar } from './sights/coast.js';

export const SIGHT_FINE_ON = new URLSearchParams(globalThis.location?.search || '').get('sightfine') !== 'off';
// camera to model, map units: the close form is built once the camera is within `build`, is all there nearer than
// swap[0] and gone beyond swap[1]. At swap[1] a 12 m kura is some ten pixels long in a window 800 px tall (show-law.js
// PIXELS: a shape is recognised from about 10 px), so its tiles and joints are not drawn where they cannot be read. [est]
// (the distances are for the size the sights are drawn at: scale-law.js FINE_SIGHT_LIFT)
// (art3 12-13, the owner on 宝徳山稲荷: "它没有任何过渡…突然就会变成没有任何细节的一个盒子".) It was a cut in practice: the
// two forms changed places pixel by pixel only while the weight crossed fade.js SWAP_BAND, a fraction of a map unit
// of zoom that one turn of the wheel jumps, and at one distance for every place, large or small. Now:
//   size   each place changes by its own size on the screen. Places drawn by one law (scale-law.js spotGrow) keep the
//          same ratio of sizes on the screen at every distance, so a place's swap is `swap` times its width over
//          `ref` (a middling place's, model units drawn: half its width times its tier's scale), within `size`: a
//          large one keeps its close form farther out, a small one changes nearer. (Not the pixels themselves: a place
//          grows as the camera draws back and shrinks as it comes in, so its pixels hardly change across the swap.)
//   ease   the weight goes toward that at no more than 1 / ease a second, so the pixels change over (SWAP_BAND) in
//          some .4 s whatever the zoom does, and a close form built late comes in, not on.
// [est: ref from the places' sizes, /Volumes/T7/niigata-projects/coord-1213/art/px-check.log; swap a little wider and
// later than the 12 to 16 it was.] row: the cherry rows' cut (details.js), where it was.
export const SIGHT_FINE = Object.freeze({ build: 22, swap: [13, 20], ref: .65, size: [.75, 1.3], ease: 1, row: 14 });
export const fineSize = drawnHalf => Math.min(SIGHT_FINE.size[1], Math.max(SIGHT_FINE.size[0], drawnHalf / SIGHT_FINE.ref));
export const fineSightWeight = (distance, size = 1) => 1 - smooth(distance, SIGHT_FINE.swap[0] * size, SIGHT_FINE.swap[1] * size);
// the weight one frame on, going toward `target` at no more than 1 / SIGHT_FINE.ease a second (the first time: there)
export const easeForm = (current, target, dt) => { if (current === undefined || !Number.isFinite(current)) return target; const step = dt / SIGHT_FINE.ease;
  return target > current ? Math.min(target, current + step) : Math.max(target, current - step); };

// What stands at each sight: [asset, params, x, z, turn (radians), seed, optional elevation], metres, +z the side the map is looked at from
// (the assets face −z: FRONT turns one to the viewer). yard: what it stands on [x0, x1, z0, z1], laid as the land's
// own ground (site-ground.js): gravel, or with lawn: true a round lawn. The arrangements are made up [est]; what
// stands there follows the place.
// Trees are planted stem by stem: ['tree-grove', { stems: [[x, z, height, kind], …] }, …] (the library's asset of that
// name, its kinds); they follow the season (bare in winter, a cherry in flower in spring), so a place with trees is
// built again when the season changes. From afar each is a trunk and a crown the size of the tree's.
const FRONT = Math.PI;
const cherries = list => ({ stems: list.map(([x, z, h]) => ({ x, z, h, kind: 'sakura' })) });
const PLACES = {
  ...townPlaces,
  ...valleyPlaces,
  ...uplandPlaces,
  ...COAST_PLACES,
  ...waterPlaces,
  // 摂田屋, Nagaoka's brewers' quarter (sake, miso, soy sauce): white storehouses with namako dados round a gravel
  // yard, the shop's town house on the street, the brick chimney behind, and the great cedar vats set out to dry
  settaya: { yard: [-16.5, 17, -16.5, 12.5], items: [
    ['kura', { length: 12, width: 7 }, -8, -7.5, FRONT, 11],        // the brewing storehouse, its long side to the yard
    ['kura', { length: 8, width: 5.2 }, 9, -9.5, Math.PI / 2, 12],  // a second, its doors to the yard
    ['kura', { length: 5.6, width: 4.4 }, 12.5, 6.5, FRONT, 13],    // the small one by the street
    ['machiya', { width: 8, depth: 8 }, -10.5, 7.5, FRONT, 14],     // the shop
    ['chimney', { height: 17 }, 1.5, -13.5, .2, 15],
    ['brew-vat', { height: 2, width: 2.1 }, 2.6, 4.2, 0, 16], ['brew-vat', { height: 1.8, width: 1.9 }, 5.3, 5.6, .7, 17],
  ], // lit at night: the shop's lattice front and its upper windows, the street storehouse's doorway
    lamps: [[-12.4, 1.5, 11.62, 2.4, 1.3], [-8.6, 1.5, 11.62, 2.4, 1.3], [-12, 4.3, 11.27, 1.3, .8], [-9, 4.3, 11.27, 1.3, .8], [12.5, 1.35, 8.78, 1.1, 1.9]] },
  // 悠久山公園, Nagaoka's「お山」: the town's local history museum (郷土史料館), a small keep of three roofs in white
  // plaster and grey tile on a stone base (built 1968; not a castle that stood here), among the park's cherry trees.
  // The keep's size is an estimate: the library's keep with three storeys at .7 (a first storey of about 11 × 10 m,
  // 17 m to the ridge).
  yukyuzan_park: { yard: [-27, 27, -21, 21], lawn: [-27, 27, -21, 21], items: [
    ['tenshu', { storeys: 3, tile: 1, scale: .7 }, 0, -4, FRONT, 21],
    ['tree-grove', cherries([[-15, -3, 7.5], [15, -5, 8], [-8, 9, 7], [8.5, 10, 7.5], [17.5, 6, 6.5], [-18, 7, 7], [0, 12.5, 6], [-12.5, -11.5, 8], [12, -12.5, 7.5]]), 0, 0, 0, 22],
  ], // the museum's windows on its first two storeys, front [est: where the keep's own window bays fall]
    lamps: [[-4.1, 5.85, 1.22, 1.5, 1.0], [-1.4, 5.85, 1.22, 1.5, 1.0], [1.4, 5.85, 1.22, 1.5, 1.0], [4.1, 5.85, 1.22, 1.5, 1.0], [-1.5, 9.0, .17, 1.4, .9], [1.5, 9.0, .17, 1.4, .9]] },
  // 北方文化博物館: the great landlord Itō's house in Niigata's rice plain. The main house under its hip-and-gable
  // roof, two storehouses, the garden's pond with a lantern and pines, the wisteria trellis (the great wisteria is
  // what people come for in May). Sizes and arrangement [est].
  hoppo_bunka: { yard: [-27, 27, -19, 19], lawn: [-27, 27, -19, 19], items: [
    ['house-tiled', { length: 18, width: 8, irimoya: 1 }, -6, -7, FRONT, 51],
    ['kura', { length: 9, width: 6 }, 15.5, -9, FRONT, 52],
    ['kura', { length: 6, width: 4.6 }, 18.5, 1.5, -Math.PI / 2, 53],
    ['pond', { radius: 5 }, 3, 8.5, 0, 54],
    ['stone-lantern', {}, 9, 6, 0, 55],
    ['wisteria-trellis', { length: 9, width: 5.5 }, -15, 9.5, 0, 56],
    ['tree-grove', { stems: [[10.5, 11.5, 5, 'matsu'], [-3.5, 13.5, 4.5, 'matsu'], [-21, -10, 9, 'matsu-tall'], [21.5, 12, 6, 'momiji']].map(([x, z, h, kind]) => ({ x, z, h, kind })) }, 0, 0, 0, 57],
  ], lamps: [[-10.5, 1.45, -2.9, 1.5, 1.4], [-6.9, 1.45, -2.9, 1.5, 1.4], [-3.3, 1.45, -2.9, 1.5, 1.4], [.3, 1.45, -2.9, 1.5, 1.4]] },
  // 新発田城: what stands today round the inner bailey's south side. The three-storey turret that stood for the keep
  // (御三階櫓, rebuilt 2004: a T-shaped ridge with three dolphins), the main gate (表門, a two-storey gate house, 1732),
  // the corner turret (旧二の丸隅櫓), the stone wall along the moat and the bridge to the gate. White plaster over grey
  // tile; the real walls' lower half is namako tiling, which the library's turret does not have. Sizes [est].
  shibata_castle: { yard: [-32, 32, -17, 21.5], lawn: [-31, 31, -17, 6.5], water: [[-31, 31, 7.5, 19]], items: [
    ['ishigaki', { length: 62, height: 3.5, setback: .9, size: 1.2 }, -31, 7.4, 0, 31],
    ['yagura', { length: 10.5, width: 9.5, storeys: 3, footing: 3.5, tile: 1, tee: 1 }, -21, -1.5, FRONT, 32],
    ['yagura', { length: 15, width: 6, storeys: 2, footing: 3.2, gate: 1, tile: 1 }, 6, 1.5, FRONT, 33],
    ['yagura', { length: 9, width: 7, storeys: 2, footing: 3.5, tile: 1 }, 24.5, -1, FRONT, 34],
    ['stone-bridge', { length: 12.5, width: 4.5, rise: .5 }, 6, 13.2, Math.PI / 2, 35],
    ['tree-grove', { stems: [[-8, -9, 9], [15, -10, 10], [-25, -11, 8.5]].map(([x, z, h]) => ({ x, z, h, kind: 'matsu-tall' })) }, 0, 0, 0, 36],
  ] },
  // 高田城址公園: the three-storey turret (三重櫓, rebuilt 1993) on its bank, the moat before it, the vermilion bridge
  // (極楽橋) over the moat, and the cherry trees the park is known for (one of Japan's three great night-cherry sights).
  // Takada had no stone walls, only earthworks: the turret's footing is kept low. Sizes [est].
  takada: { yard: [-32, 32, -20, 22], lawn: [-30, 30, -19, 7.5], water: [[-30, 30, 8.5, 20]], items: [
    ['yagura', { length: 11, width: 10, storeys: 3, footing: 1.6, tile: 1 }, -4, -5, FRONT, 41],
    ['tama-bridge', { length: 10, width: 3 }, 13, 13.4, Math.PI / 2, 42],
    // The moat starts at z=8.5. Return its two outer cherries to the bank,
    // with small breaks at the turret and at either side of Gokuraku Bridge.
    ['tree-grove', cherries([[-27, 4, 6.5], [-21, 2.5, 8], [-15, 4.5, 7.5], [-10, 5, 6],
      [2, 5, 6.7], [6, 3.5, 7.4], [20, 3.5, 7.5], [26, 4, 6.7],
      [-24, -9, 8], [10, -13, 7.5], [22, -8, 8]]), 0, 0, 0, 43],
  ] },
  // (art3 sights 12-13) 史跡 佐渡金山: what the gold mine is known by. Behind, 道遊の割戸, the mountain split down its
  // crest by open working (the toy model's own landmark and its size: about 150 m across and 85 m high at the place's
  // scale, so from afar it is no smaller than it was); at its foot the mine's mouth with a train of ore carts coming out
  // of it (宗太夫坑, 道遊坑), the steel headframe over the Ōdate shaft (大立竪坑櫓) with its winding house, and the
  // crushing plant's few concrete steps (高任粗砕場). Cedars and pines round the works. Arrangement [est]; the pieces'
  // own sizes [est] (buildings/mine.js, ground/crags.js).
  kinzan: { yard: [-74, 74, -44, 58], lawn: [-74, 74, -44, 58], items: [
    ['split-crag', { width: 140, depth: 64, height: 84, cleft: .2 }, 0, -10, 0, 81],
    ['mine-portal', { width: 4.5, bank: 1 }, 30, 24, FRONT, 82],
    ['mine-cart', { length: 14, carts: 3 }, 30, 37, 0, 83],
    ['headframe', { height: 20 }, -34, 40, FRONT, 84],
    ['ore-terraces', { width: 22, steps: 3, rise: 4, run: 5, ivy: .2 }, -2, 36, FRONT, 85],
    ['tree-grove', { stems: [[-58, 30, 12, 'sugi'], [56, 34, 11, 'sugi'], [-14, 50, 9, 'matsu-tall'], [48, 52, 8, 'matsu-tall'], [-52, 46, 10, 'sugi']].map(([x, z, h, kind]) => ({ x, z, h, kind })) }, 0, 0, 0, 86],
  ], lamps: [[30, 2.0, 23.75, 3.2, 2.6]] }, // (the mine's mouth, lit as the tour's entrance is)
  // 北沢浮遊選鉱場跡: the flotation mill's concrete levels stepping up the hillside, roofless and under ivy, and the round
  // thickener below them (the real one about 50 m across; drawn at 32 m, as the place is drawn smaller than it is).
  // Floodlit at night (the ruins are lit after dark in summer): every other bay. Arrangement [est].
  kitazawa: { yard: [-64, 48, -30, 38], lawn: [-64, 48, -30, 38], items: [
    ['ore-terraces', { width: 60, steps: 6, rise: 5, run: 6, ivy: .6 }, 6, -8, FRONT, 91],
    ['thickener', { radius: 16 }, -40, 16, 0, 92],
    ['tree-grove', { stems: [[-30, -16, 10, 'sugi'], [-52, -6, 11, 'sugi'], [40, 16, 9, 'keyaki'], [-14, 30, 8, 'keyaki'], [-56, 30, 9, 'keyaki']].map(([x, z, h, kind]) => ({ x, z, h, kind })) }, 0, 0, 0, 93],
  ] },
  // 彌彦神社 (S): the precinct at the foot of Mt. Yahiko as the close scene stands it (js/scenes/yahiko.js), drawn
  // small: the main hall behind, the great worship hall under its copper hip-and-gable roof, the gate (随神門), the
  // dance pavilion and the ablution pavilion either side of the court, the vermilion first torii at the approach, two
  // lanterns, and the cedars the shrine stands among. The halls face +z (their own front). Lit at night: the worship
  // hall's open front and the lanterns. Arrangement [est], after the scene's plan (PLAN), closed up.
  yahiko: { yard: [-40, 38, -40, 38], plaza: [-11, 11, 6, 16], items: [
    ['shrine-honden', {}, 0, -26, 0, 101],
    ['shrine-haiden-great', {}, 0, -4, 0, 102],
    ['shrine-gate', {}, 0, 18, 0, 103],
    ['kagura-den', {}, -22, 8, .35, 104],
    ['temizuya', {}, 20, 12, Math.PI / 2, 105],
    ['ryobu-torii', { width: 5.4, height: 6.4 }, 0, 32, 0, 106],
    ['stone-lantern', {}, -4, 26, 0, 107], ['stone-lantern', {}, 4, 26, 0, 108],
    ['tree-grove', { stems: [[-30, -24, 18], [28, -26, 17], [-32, -4, 16], [30, -2, 16], [-28, 26, 15], [29, ART.model ? 21 : 30, 15], [-14, -33, 17], [14, -34, 16], [-34, 14, 14]].map(([x, z, h]) => ({ x, z, h, kind: 'sugi' })).concat(ART.model ? [
      { x: -17, z: 27, h: 9, kind: 'sakura' }, { x: -22, z: 32, h: 7.5, kind: 'sakura' },
      { x: 12, z: 19, h: 8.5, kind: 'sakura' }
    ] : []) }, 0, 0, 0, 109],
  ], lamps: [[0, 3.6, 1.6, 8, 2.4], [-4, 1.35, 26.45, .3, .3], [4, 1.35, 26.45, .3, .3]] },
  // 寺泊魚の市場通り (A): the fish market's row of shops under red and blue striped awnings, the catch on ice in front,
  // the giant crab on its roof (the old model's sign, so it is told from afar by the same thing), shoppers on the street,
  // and the fishing boats on the harbour side (−z, which the map turns to the sea: spotmodels.js WATER_SIDE). Lit in the
  // evening: the open shop fronts. Arrangement [est].
  tera: { yard: [-26, 26, -38, 16], plaza: [-16, 16, 0, 8], lift: 1.4, items: [
    ['fish-market', { shops: 8, depth: 9, colours: 2, crab: 7 }, 0, -6, FRONT, 111],
    ['person', { outfit: 2 }, -11, 7, .3, 115], ['person', { outfit: 1 }, -3, 8.5, 2.8, 116], ['person', { outfit: 3 }, 4, 7.5, -.4, 117], ['person', { outfit: 2 }, 12, 9, 1.2, 118],
    ['nobori', { height: 3.2 }, -21, 4, 0, 119], ['nobori', { height: 3.2 }, 21, 4, 0, 120],
  ] },
  // 道の駅 マリンドリーム能生 (A): the crab street (かにや横丁), a row of crab shops with the giant crab on its roof, and the
  // roadside station's hall beside it; the sea behind (−z). Arrangement and sizes [est].
  nou: { yard: [-38, 26, -18, 14], items: [
    ['fish-market', { shops: 5, depth: 9, colours: 0, crab: 6 }, 10, -4, FRONT, 121],
    ['visitor-hall', { length: 22, width: 16, height: 8.5 }, -24, -4, FRONT, 122],
    ['person', { outfit: 2 }, 4, 9, .4, 123], ['person', { outfit: 3 }, 14, 10, 2.6, 124], ['nobori', { height: 3.2 }, -9, 7, 0, 125],
  ] },
  // 越後湯沢 (A): the Shinkansen's station hall with its glass front and canopy (the map draws the line itself), the hot
  // spring town's inns (a tiled one, a larger one with a flat roof) and an open-air bath. Lit at night: the station's
  // glass, the inns' rooms. Arrangement and sizes [est].
  yuzawa: { yard: [-52, 50, -40, 22], plaza: [-12, 12, 13, 21], items: [
    ['modern-hall', { length: 48, width: 18, height: 10, glass: .5, canopy: 1, skin: 0 }, 0, 4, FRONT, 131],
    ['onsen-inn', { length: 26, width: 11, storeys: 5 }, -34, -22, FRONT, 132],
    ['onsen-hotel', { length: 30, width: 13, storeys: 6 }, 32, -24, FRONT, 133],
    ['rotenburo', { radius: 4, shelter: 1 }, -40, 10, 0, 134],
    ['tree-grove', { stems: [[-48, -6, 11, 'sugi'], [46, 6, 10, 'sugi'], [-20, -32, 9, 'keyaki']].map(([x, z, h, kind]) => ({ x, z, h, kind })) }, 0, 0, 0, 135],
  ] },
  // ---- (art3 sights 12-13) the ordinary sights and the lesser places, from the same new pieces ----
  // 妙宣寺 (Sado): the five-storey pagoda among cedars (the only one in Niigata), the main hall and the gate. [est]
  myosenji: { yard: [-36, 38, -38, 34], lift: 1.4, items: [
    ['pagoda', { storeys: 5, base: 5.5 }, -16, -6, FRONT, 141],
    ['temple-hall', { length: 16, width: 12, height: 4.4 }, 14, -12, FRONT, 142],
    ['sanmon', { width: 9, storeys: 1 }, 6, 24, FRONT, 143],
    ['tree-grove', { stems: [[-30, -24, 16], [-28, 12, 15], [30, 8, 14], [-4, -32, 16], [26, 28, 12], [-26, 28, 13]].map(([x, z, h]) => ({ x, z, h, kind: 'sugi' })) }, 0, 0, 0, 144],
  ] },
  // 雲洞庵: the red gate (赤門), the stone-paved approach under the cedars, the main hall at its end. [est]
  untoan: { yard: [-30, 30, -36, 34], items: [
    ['sanmon', { width: 8, storeys: 1, paint: 1 }, 0, 25, FRONT, 151],
    ['temple-hall', { length: 18, width: 14, height: 4.8 }, 0, -16, FRONT, 152],
    ['stone-lantern', {}, -4, 12, 0, 153], ['stone-lantern', {}, 4, 12, 0, 154],
    ['tree-grove', { stems: [[-10, 18, 16], [10, 16, 15], [-10, 4, 17], [10, 2, 16], [-22, -20, 15], [22, -24, 16], [-24, 22, 14], [24, 24, 14]].map(([x, z, h]) => ({ x, z, h, kind: 'sugi' })) }, 0, 0, 0, 155],
  ] },
  // 西福寺開山堂: the founder's hall kept under a great open roof of its own (覆屋) against the snow, the main hall
  // beside it, cedars. [est]
  saifukuji: { yard: [-26, 38, -26, 26], items: [
    ['shrine-hall', { length: 22, width: 19, height: 8, walls: 0, roof: 1, floor: 0 }, -6, -2, 0, 161],
    ['temple-hall', { length: 10, width: 8, height: 3.4, porch: 0 }, -6, -2, FRONT, 162],
    ['temple-hall', { length: 13, width: 11, height: 4.2 }, 24, -6, FRONT, 163],
    ['tree-grove', { stems: [[-22, -20, 15], [14, -22, 14], [34, 16, 13], [-20, 20, 13]].map(([x, z, h]) => ({ x, z, h, kind: 'sugi' })) }, 0, 0, 0, 164],
  ] },
  // 宝徳山稲荷大社: the great hall that rises in tiers like a keep, white walls under vermilion roofs (the owner, 12-13:
  // "那栋红色的高楼，像城一样的": what it is known by from across the fields, so the tiers and the red stay in both forms),
  // on its stone base, the stair up to it, the vermilion torii below, cedars behind. Lit at night: the lanterns. [est:
  // the library's keep in vermilion, four storeys, about as wide and tall as the old model]
  hotokusan_inari: { yard: [-31, 31, -34, 30], plaza: [-8, 8, 3, 13], items: [
    ['tenshu', { storeys: 4, tile: 2, scale: 1.2 }, 0, -10, 0, 171],
    ['stone-stairs', {}, 0, 7, 0, 176],
    ['ryobu-torii', { width: 6, height: 7 }, 0, 24, 0, 172],
    ['stone-lantern', {}, -5, 16, 0, 173], ['stone-lantern', {}, 5, 16, 0, 174],
    ['tree-grove', { stems: [[-22, -22, 17], [22, -20, 17], [-25, 2, 15], [25, 4, 15], [0, -27, 18]].map(([x, z, h]) => ({ x, z, h, kind: 'sugi' })) }, 0, 0, 0, 175],
  ], lamps: [[-5, 1.35, 16.45, .3, .3], [5, 1.35, 16.45, .3, .3]] },
  // the hot-spring towns' inns and baths. 月岡 (spot): a tiled inn and a larger flat-roofed one, the emerald spring.
  tsukioka: { yard: [-34, 34, -26, 24], lift: 1.4, items: [
    ['onsen-inn', { length: 24, width: 11, storeys: 4 }, -16, -12, FRONT, 191],
    ['onsen-hotel', { length: 26, width: 12, storeys: 5 }, 18, -10, FRONT, 192],
    ['rotenburo', { radius: 5, shelter: 1, tint: 1 }, 0, 14, 0, 193],
  ] },
  // 岩室: the free foot bath under its little roof, the old wooden inn of two storeys behind.
  iwamuro: { yard: [-22, 22, -18, 20], items: [
    ['onsen-inn', { length: 20, width: 10, storeys: 2 }, 0, -8, FRONT, 201],
    ['rotenburo', { radius: 3, shelter: 1, tint: 2 }, -2, 9, 0, 202],
    ['tree-grove', { stems: [[14, 6, 8, 'momiji'], [-14, 6, 9, 'keyaki']].map(([x, z, h, kind]) => ({ x, z, h, kind })) }, 0, 0, 0, 203],
  ] },
  // 赤倉: inns under Mt. Myoko, and an open-air bath.
  akakura: { yard: [-30, 30, -22, 20], items: [
    ['onsen-inn', { length: 22, width: 11, storeys: 3 }, -12, -8, FRONT, 211],
    ['onsen-inn', { length: 18, width: 10, storeys: 4 }, 16, -6, FRONT, 212],
    ['rotenburo', { radius: 4, shelter: 1 }, -2, 12, 0, 213],
  ] },
  // 燕温泉: a milk-white open bath among the rocks, the inns up the slope behind.
  tsubame_onsen: { yard: [-24, 24, -22, 20], items: [
    ['rotenburo', { radius: 5.5, shelter: 0 }, -6, 10, 0, 221],
    ['onsen-inn', { length: 16, width: 10, storeys: 3 }, 8, -10, FRONT, 222],
    ['onsen-inn', { length: 14, width: 9, storeys: 2 }, -12, -12, FRONT, 223],
  ] },
  // 松之山温泉: a narrow street of wooden inns in the deep-snow hills.
  matsunoyama_onsen: { yard: [-30, 30, -20, 20], items: [
    ['onsen-inn', { length: 16, width: 10, storeys: 3 }, -18, -8, FRONT, 231],
    ['onsen-inn', { length: 14, width: 9, storeys: 2 }, 0, -9, FRONT, 232],
    ['onsen-inn', { length: 16, width: 10, storeys: 3 }, 18, -8, FRONT, 233],
    ['rotenburo', { radius: 3, shelter: 1 }, 8, 12, 0, 234],
  ] },
  // 瀬波温泉: the large hotels facing the evening sea.
  senami_onsen: { yard: [-34, 34, -18, 18], items: [
    ['onsen-hotel', { length: 30, width: 13, storeys: 6 }, -15, -4, FRONT, 241],
    ['onsen-inn', { length: 24, width: 12, storeys: 5 }, 18, -2, FRONT, 242],
  ] },
  // the halls: 寺泊水族博物館, eight-sided in plan under its dome. [est]
  teradomari_aquarium: { yard: [-22, 22, -20, 22], items: [
    ['visitor-hall', { length: 26, width: 26, height: 8.5, dome: 9.5 }, 0, 0, FRONT, 251],
  ] },
  ...hallPlaces,
  // the gardens. 清水園: the strolling garden's pond, the thatched pavilion on its edge, lanterns and pines.
  shimizu_en: { yard: [-26, 26, -20, 22], lawn: [-26, 26, -20, 22], items: [
    ['pond', { radius: 11 }, -2, 4, 0, 301],
    ['azumaya', { size: 3.6, roof: 0 }, 15, -8, 0, 302],
    ['stone-lantern', {}, -14, -8, 0, 303], ['stone-lantern', {}, 9, 14, 0, 304],
    ['tree-grove', { stems: [[-18, 12, 5, 'matsu'], [16, 6, 4.5, 'matsu'], [-8, -14, 8, 'momiji'], [4, -15, 7, 'momiji'], [20, 16, 9, 'matsu-tall']].map(([x, z, h, kind]) => ({ x, z, h, kind })) }, 0, 0, 0, 305],
  ] },
  // 松雲山荘: maples round a pond on a hillside, the tea house above it.
  shoun_sanso: { yard: [-26, 26, -23, 20], lawn: [-26, 26, -23, 20], items: [
    ['pond', { radius: 8 }, 0, 6, 0, 311],
    ['azumaya', { size: 3.2, roof: 2 }, -12, -9, 0, 312],
    ['stone-lantern', {}, 8, -2, 0, 313],
    ['tree-grove', { stems: [[-16, 6, 8], [16, 8, 8.5], [10, -12, 7.5], [-4, -14, 8], [18, -6, 7], [-18, -4, 7.5]].map(([x, z, h]) => ({ x, z, h, kind: 'momiji' })) }, 0, 0, 0, 314],
  ] },
  // 弥彦公園: the vermilion moon-viewing bridge (観月橋) over the maple ravine's water.
  yahiko_park: { yard: [-26, 26, -24, 20], lawn: [-26, 26, -24, 20], items: [
    ['pond', { radius: ART.model ? 6 : 9 }, 0, 2, 0, 321],
    ['taiko-bridge', { length: ART.model ? 15 : 12, width: 2.2, rise: .2, colour: 0 }, 0, 2, ART.model ? 0 : .25, 322],
    ['tree-grove', { stems: (ART.model ? [[-10,-5,7],[10,-5,6.4],[2,-7,5.5]] : [[-16, -8, 8], [14, -10, 8.5], [-18, 10, 7.5], [16, 12, 7], [0, -15, 8]]).map(([x, z, h]) => ({ x, z, h, kind: 'momiji' })) }, 0, 0, 0, 323],
  ] },
  // 塩沢宿 牧之通り: the snow-country street of town houses under their covered walk (雁木), either side of the way.
  bokushi_dori: { yard: [-26, 26, -18, 20], items: [
    ['gangi-row', { houses: 4 }, -2, -8, 0, 351],
    ['gangi-row', { houses: 4 }, 2, 12, Math.PI, 352],
  ] },
};
export const hasFineSight = id => SIGHT_FINE_ON && !!PLACES[id];
// Where a road crosses a place's moat a stone bridge carries it over (art review 12-12: Takada stands in a town and no
// spot within reach keeps its moat off the lanes; the lanes are laid after the places, so this is asked late, when the
// close form is first wanted). blocked(x, z): whether a road runs over that point of the place, in its own metres.
const CUTS = {}, BRIDGE_ROOM = 1, itemsOf = id => CUTS[id] ? PLACES[id].items.concat(CUTS[id]) : PLACES[id].items;
export function fineBridges(id, blocked) {
  const items = []; let cut = 0, whole = 0;
  for (const [x0, x1, z0, z1] of PLACES[id].water || []) { let from = null; whole += x1 - x0;
    for (let x = x0; x <= x1 + 1e-6; x++) { let hit = false; for (let j = 0; j <= 4; j++) hit = hit || blocked(x, z0 + (z1 - z0) * j / 4);
      if (hit && from === null) from = x;
      if ((!hit || x + 1 > x1) && from !== null) { const a = Math.max(x0, from - BRIDGE_ROOM), b = Math.min(x1, (hit ? x : x - 1) + BRIDGE_ROOM); from = null; cut += b - a;
        // (not where the place has a bridge of its own already)
        if (!PLACES[id].items.some(([name, , ix, iz]) => /bridge/.test(name) && Math.abs(ix - (a + b) / 2) < 6 && iz > z0 && iz < z1))
          items.push(['stone-bridge', { length: z1 - z0 + 1, width: Math.min(8, Math.max(3, b - a)), rise: .5 }, (a + b) / 2, (z0 + z1) / 2, Math.PI / 2, 71 + items.length]); } } }
  if (items.length && cut < whole * .5) CUTS[id] = items; // (a road along the moat rather than across it: left as it was)
  return CUTS[id] || [];
}
export const FINE_SIGHTS = Object.freeze(Object.keys(PLACES)), fineItems = id => itemsOf(id);
const rect = ([x0, x1, z0, z1], unit) => [(x1 - x0) * unit, (z1 - z0) * unit, (x0 + x1) / 2 * unit, (z0 + z1) / 2 * unit];
// the lawn and the water it stands on or by, each [width, depth, x, z] in model units
export const fineLawn = (id, unit) => PLACES[id].lawn ? rect(PLACES[id].lawn, unit) : null, fineWater = (id, unit) => (PLACES[id].water || []).map(r => rect(r, unit));
export const fineFollowsSeason = id => !!COAST_PLACES[id] || PLACES[id].seasonal || PLACES[id].items.some(([name]) => name === 'tree-grove');

// The library's trees under the map's gain stood a step lighter and yellower than the map's own woods beside them
// (Yukyuzan's cherries in summer, art review 12-11): a sight's trees take this much of the gain, so they sit among the
// map's greens. Only here: the library's leaf colours and the scenes' trees are as they were. [est, by eye on the map]
export const TREE_GAIN = .62;
// Lit windows at night: [x, y, z, width, height] in metres, panes facing the viewer's side (+z), in the houses' own
// lamp colour (LOOK.houseShade.lamp; the map's strength for it, art.js MODEL_NIGHT.lamp, is given by setFineLamps).
// A castle's turrets stay dark. One material for all of them: its colour is the lamp times how far the night is in.
const LAMP = LOOK.houseShade.lamp;
export const fineLampMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 }); fineLampMaterial.userData.sightForm = 'near'; fineLampMaterial.visible = false;
// night: 0 day, 1 night (daytime.js DAY_STATE.night); gain: the map's lamp gain
export function setFineLamps(night, gain = LAMP[3]) { const k = night * gain; fineLampMaterial.visible = night > .02; fineLampMaterial.color.setRGB(LAMP[0] * k, LAMP[1] * k, LAMP[2] * k); }
// A row or a stand of the library's trees outside any place (details.js: the cherry rows), stems in metres about the
// group's origin; heightAt(x, z) in metres gives the ground under each. The same gain as a sight's trees.
export function fineGrove(stems, unit, { season, wind, heightAt, seed = 1 } = {}) {
  return buildAsset('tree-grove', { stems }, makeContext({ seed, unit, wind, season, heightAt, gain: { value: MAP_GAIN * TREE_GAIN } })).object;
}
// The leaf colour such trees show, season by season (linear, as drawn): for the crowns' far blobs, so the two forms are
// one colour. A cherry: blossom, leaf, turned leaf, and bare wood in winter.
export function fineCrownColours(kind = 'sakura') { const B = LOOK.albedo.broadleaf[kind], k = MAP_GAIN * TREE_GAIN, mean = ([a, b]) => a.map((v, i) => (v + b[i]) / 2 * k);
  return { spring: mean(B.spring), summer: mean(B.summer), autumn: mean(B.autumn), winter: LOOK.albedo.barkBrown.map(v => v * k * 1.6) }; }
export const FINE_SNOW = [.82, .84, .87]; // a far roof under snow (linear)
// (art3 sights 12-13) The lit windows a piece brings with it, so a place need not list them pane by pane: a hall's
// window bands and curtain wall (modern.js hallWindows), from the piece's own sizes. Each [x, y, z, width, height] on the piece's front (−z, its own frame); here turned and moved with the piece.
const LAMPS = { ...uplandLamps, 'modern-hall': hallWindows, 'ore-terraces': terraceBays, 'temple-hall': templeFront, 'fish-market': marketLamps };
export function assetLamps(id) {
  const out = [];
  for (const [name, params, x, z, ry, , y = 0] of itemsOf(id)) { const of = LAMPS[name]; if (!of) continue; const c = Math.cos(ry), sn = Math.sin(ry);
    for (const [px, py, pz, w, h] of of({ ...defaultParams(ASSETS.get(name)), ...params })) out.push([x + px * c + pz * sn, py + y, z - px * sn + pz * c, w, h, ry + Math.PI]); }
  return out;
}
// The lit panes [x, y, z, width, height, turn] (metres) as one mesh: one draw at night for all of a place's windows
const lampPanes = (list, unit) => { if (!list.length) return null;
  const geo = mergeGeometries(list.map(([x, y, z, w, h, ry]) => new THREE.PlaneGeometry(w * unit, h * unit).rotateY(ry).translate(x * unit, y * unit, z * unit)));
  const m = new THREE.Mesh(geo, fineLampMaterial); m.userData.fineLamp = true; return m; };
// ---- the close form ----
// unit: model units per metre. Returns a group in the model's own frame (y = 0 the ground), its meshes marked as the
// close form. snow, wind: the map's own shared quantities (kit.js ROOF_SNOW, season-blend.js WIND), as
// assets/core/context.js takes them; left out, the stage's defaults. season: the trees' (context.js SEASONS).
// panes: the map's light for the windows of parts/front.js (js/own-windows.js MAP_PANES); left out, plain dark glass.
export function fineSight(id, unit, { snow, wind, season, heightAt, panes } = {}) {
  const spec = PLACES[id], group = new THREE.Group(), gain = { value: MAP_GAIN }, leafGain = { value: MAP_GAIN * TREE_GAIN }; group.name = 'fine-sight:' + id;
  for (const [name, params, x, z, ry, seed, y = 0] of itemsOf(id)) {
    const o = buildAsset(name, params, makeContext({ seed, unit, snow, wind, gain: name === 'tree-grove' ? leafGain : gain, season, heightAt, panes })).object;
    o.position.set(x * unit, y * unit, z * unit); o.rotation.y = ry; group.add(o);
  }
  group.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    const g = o.geometry;
    if (!o.isInstancedMesh && !g.index && !g.attributes.aSway && !g.attributes.aPane && g.attributes.position.count >= 1500)
      o.userData.sightStructure = true;
    for (const m of [].concat(o.material)) m.userData.sightForm = 'near';
  });
  const lit = lampPanes([...(spec.lamps || []).map(([x, y, z, w, h]) => [x, y, z, w, h, 0]), ...assetLamps(id)], unit); if (lit) group.add(lit);
  return group;
}

// One piece of the library standing on its own in the map (not a place's layout): Niigata Station's hall (traffic.js).
// Drawn at the map's gain as the places' close forms are, with its own lamps lit at night (fineLampMaterial). Its
// front is the asset's (−z); one form at every distance, as the thing it replaces was.
export function fineBuilding(name, params, unit, seed = 1, snow = undefined) { // snow: the map's (kit.js ROOF_SNOW)
  const full = { ...defaultParams(ASSETS.get(name)), ...params }, o = buildAsset(name, full, makeContext({ seed, unit, snow, gain: { value: MAP_GAIN } })).object;
  o.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
  const lit = lampPanes((LAMPS[name]?.(full) || []).map(([x, y, z, w, h]) => [x, y, z, w, h, Math.PI]), unit); if (lit) o.add(lit);
  return o;
}

// ---- the form from afar ----
// The library's albedo as the close form draws it (linear, times the map's gain), as a plain colour.
const C = LOOK.albedo, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const farMaterials = new Map();
let seasonalFar = null; // (set while a far form is laid: api.seasonal(material, { spring, summer, autumn, winter } linear colours))
// roof: a roof's block, white under the winter's snow as the houses' roofs are
function farMaterial(lin, k = 1, roof = false) {
  if (roof && seasonalFar) { const key = 'roof' + lin.join(); if (!farMaterials.has(key)) { const m = farMaterial(lin, k).clone(); m.userData = { sightForm: 'far' };
      const c = lin.map(v => v * k * MAP_GAIN); seasonalFar(m, { spring: c, summer: c, autumn: c, winter: FINE_SNOW.map(v => v * MAP_GAIN * .5) }); farMaterials.set(key, m); }
    return farMaterials.get(key); }
  const key = lin.map(v => (v * k).toFixed(4)).join();
  if (!farMaterials.has(key)) farMaterials.set(key, Object.assign(new THREE.MeshStandardMaterial({ roughness: .85, flatShading: true }), {
    color: new THREE.Color().setRGB(lin[0] * k * MAP_GAIN, lin[1] * k * MAP_GAIN, lin[2] * k * MAP_GAIN), userData: { sightForm: 'far' } }));
  return farMaterials.get(key);
}
// a 入母屋 roof's blocks (parts/castle.js irimoyaRoof): the skirt up to the gable, the gable roof; returns the ridge's height
const irimoya = (B, a, b, y, o, pitch, upper) => { const rise1 = (b + o) * .5 * pitch; B.frustum(a + o, b + o, a * .8, b * .5, rise1, y, C.tile); B.gable(2 * a * .8 - .8, b * .5 + .4, b * .5 * upper, y + rise1 - .1, C.tile); return y + rise1 + b * .5 * upper; };
// each asset as blocks, in metres, in its own frame (front −z, as the asset); sizes read from the assets' own builders
const BLOCKS = {
  ...townBlocks,
  ...hallBlocks,
  ...uplandBlocks,
  ...waterBlocks,
  kura(B, { length: L, width: W }) {
    const hw = W / 2, rise = (hw + .55) * .7;
    B.box(L, 4.3, W, 0, 0, 0, C.plasterWhite);
    B.box(L + .1, 1.25, W + .1, 0, .34, 0, mix(C.slate, C.plasterWhite, .3));   // the namako dado: dark tiles, white joints
    B.box(1.3, 2.3, .12, 0, .3, -hw - .02, C.dark, 3);                              // the doorway
    B.box(L + .5, .16, W + .5, 0, 4.26, 0, C.plasterWhite, .95);                    // the eave moulding
    B.gable(L + 1, hw + .55, rise, 4.4, C.tileWarm);
    return 4.4 + rise;
  },
  machiya(B, { width: Wd, depth: D }) {
    const hw = D / 2, rise = (hw + .6) * .5;
    B.box(Wd, 3.1, D, 0, 0, 0, mix(C.wood, C.plaster, .45));                        // boards under plaster, the lattice front
    B.box(Wd + .6, .22, 1.9, 0, 3.05, -hw - .25, C.tile);                           // the lean-to roof over the front
    B.box(Wd - .2, 2.5, D - .6, 0, 3.1, 0, C.plaster);
    B.hip(Wd / 2 + .8, hw + .6, rise, 5.6, C.tile);
    return 5.6 + rise;
  },
  chimney(B, { height: h }) {
    B.taper(.9, 1.6, h, 0, 0, 0, C.brick);
    B.box(1.25, .9, 1.25, 0, h * .85 - .45, 0, C.plasterWhite, .9);
    return h + .3;
  },
  // the keep as its builder stacks it (assets/buildings/castle.js): the stone base, each storey a white block, each
  // roof a skirt up to the next storey's wall, a pyramid on top
  tenshu(B, { storeys = 5, tile = 0, scale: k = 1 }) {
    const list = KEEP.storeys.slice(KEEP.storeys.length - storeys), f = storeys / KEEP.storeys.length, set = KEEP.base.setback * f, roof = [C.tileRed, C.tile, C.lacquer][tile];
    const s0 = list[0]; let y = KEEP.base.h * f;
    B.frustum((s0.a + set + .5) * k, (s0.b + set + .5) * k, (s0.a + .5) * k, (s0.b + .5) * k, y * k, 0, C.stone);
    list.forEach((s, i) => { const next = list[i + 1], eave = y + s.h - .2;
      B.box(2 * s.a * k, (s.h - .2) * k, 2 * s.b * k, 0, y * k, 0, C.plasterWhite);
      // (from afar too each storey shows its row of windows and the dark line under its eaves: the tiers read as tiers,
      // not as a white block, art3 12-13)
      B.box((2 * s.a + .1) * k, s.h * .22 * k, (2 * s.b + .1) * k, 0, (y + s.h * .4) * k, 0, C.dark, 2.2);
      B.box((2 * s.a + .1) * k, .45 * k, (2 * s.b + .1) * k, 0, (eave - .45) * k, 0, C.dark, 1.4);
      if (next) { const rise = (s.b + s.o - next.b) * .46; B.frustum((s.a + s.o) * k, (s.b + s.o) * k, next.a * k, next.b * k, rise * k, eave * k, roof); y = eave + rise * .62; }
      else { const rise = (s.b + s.o) * .5 * .55 + s.b * .52 * .95 + 1.4 /* the ridge and its dolphins */; B.hip((s.a + s.o) * k, (s.b + s.o) * k, rise * k, eave * k, roof);
        for (const e of [-1, 1]) B.box(.7 * k, 1.3 * k, .5 * k, e * (s.a + s.o) * .45 * k, (eave + rise - 1.4) * k, 0, C.gold); y = eave + rise; } }); // (the gilt dolphins on the ridge)
    return y * k;
  },
  'house-tiled'(B, { length: L, width: W, irimoya }) {
    const hl = L / 2, hw = W / 2, h = 2.66;
    B.box(L, h, W, 0, 0, 0, mix(C.wood, C.plasterWhite, .6));
    if (!irimoya) { const rise = (hw + .8) * .62; B.gable(L + 1.4, hw + .8, rise, h, C.tile); return h + rise; }
    const rise1 = (hw + 1.1) * .25, b2 = hw * .5;
    B.frustum(hl + 1.1, hw + 1.1, hl * .8, b2, rise1, h, C.tile); B.gable(2 * hl * .8 - .8, b2 + .4, b2, h + rise1 - .1, C.tile);
    return h + rise1 + b2;
  },
  pond(B, { radius: R }) { const m = B.round(R, R, .05, 0, .02, 0, C.glass, 3.5); m.scale.z = .8; return .1; },
  'stone-lantern'(B) { B.box(.5, 1.8, .5, 0, 0, 0, C.stone); return 1.8; },
  'wisteria-trellis'(B, { length: L, width: W }) { B.box(L + .4, .35, W + .4, 0, 2.4, 0, C.leaf, .9); for (const ex of [-1, 1]) for (const ez of [-1, 1]) B.box(.25, 2.4, .25, ex * L / 2, 0, ez * W / 2, C.wood); return 2.8; },
  // a turret as its builder stacks it (castle.js yagura): the footing, each storey a white block under a skirt, a ridge
  yagura(B, { length, width, storeys = 1, footing = 1.6, tile = 0 }) {
    const roof = tile ? C.tile : C.tileRed, hl = length / 2, hw = width / 2;
    if (footing > .2) B.frustum(hl + .6, hw + .6, hl + .1, hw + .1, footing, 0, C.stone);
    const hs = storeys > 2 ? [4.2, 3.6, 3.4] : storeys > 1 ? [4.2, 3.6] : [3.6], step = Math.min(hl, hw) * .2;
    let a = hl, b = hw, y = footing;
    hs.forEach((h, i) => { B.box(2 * a, h - .1, 2 * b, 0, y, 0, C.plasterWhite);
      if (i < hs.length - 1) { const a2 = storeys > 2 ? a - step : a * .8, b2 = storeys > 2 ? b - step : b * .75; B.frustum(a + 1.4, b + 1.4, a2, b2, 1.4, y + h - .1, roof); a = a2; b = b2; y += h + .85; }
      else { const rise = (b + 1.3) * .62 + (storeys > 2 ? 1.3 : 0) /* the dolphins */; B.gable(2 * a + 2, b + 1.3, rise, y + h - .1, roof); y += h + rise; } });
    return y;
  },
  ishigaki(B, { length, height }) { B.box(length, height, 1, length / 2, 0, -.5, C.stone); return height; },
  'stone-bridge'(B, { length, width, rise }) { B.box(length, .5, width, 0, rise * .5, 0, C.stone); B.box(length, .7, .25, 0, rise * .5 + .5, width / 2, C.stone, .9); B.box(length, .7, .25, 0, rise * .5 + .5, -width / 2, C.stone, .9); return rise + 1.2; },
  'tama-bridge'(B, { length, width }) { B.box(length, .4, width, 0, length * .1, 0, C.wood); for (const e of [-1, 1]) B.box(length, 1, .2, 0, length * .1 + .4, e * width / 2, C.red); return length * .14 + 1.6; },
  // (art3 sights 12-13) a great shrine's buildings (shrine-yahiko.js), their bulk and copper roofs; the front is +z here
  'shrine-honden'(B) { B.box(15, .9, 13, 0, 0, 1.5, C.stone); B.box(9, 4.2, 7, 0, .9, -1, C.woodPale); B.gable(15.2, 8.1, 3.4, 5.1, C.shrineCopper, 1.5); return 8.5; },
  'shrine-haiden-great'(B) { B.box(20, 1, 16, 0, 0, .9, C.stone); B.box(15, 5.5, 10.8, 0, 1, 0, C.woodPale); B.box(15.1, .5, 10.9, 0, 6, 0, C.dark, 1.4); B.frustum(10.5, 8.1, 4.5, 1.2, 4.95, 7.05, C.shrineCopper); B.box(7.4, .7, 4, 0, 6.4, 9.9, C.shrineCopper); return 12; },
  'shrine-gate'(B) { B.box(11, 4.5, 4.4, 0, 0, 0, C.woodPale); B.gable(13, 3.6, 3.4, 4.5, C.shrineCopper); return 7.9; },
  'stone-stairs'(B) { B.box(1.8, 1.2, 5.6, 0, 0, 0, C.stone); return 1.4; },
  'ryobu-torii'(B, { width = 5.4, height = 6.4 }) { for (const s of [-1, 1]) B.box(.6, height, 2.4, s * width / 2, 0, 0, C.lacquer); B.box(width + 3.6, .5, .8, 0, height - .1, 0, C.lacquer); B.box(width + 3.8, .3, .9, 0, height + .2, 0, C.dark, 3); return height + .5; },
  'kagura-den'(B) { B.box(8, 4, 8, 0, 0, 0, C.woodPale); B.frustum(4.9, 5, 1, 1, 3.3, 4, C.shrineCopper); return 7.3; },
  temizuya(B) { B.box(4, 3, 3, 0, 0, 0, C.woodPale); B.gable(6.6, 2.5, 2.2, 3, C.shrineCopper); return 5.2; },
  'shrine-hall'(B, { length: L, width: W, height: H, walls, roof, floor: FL }) { const top = FL + H, hz = W / 2 + 1.1; let hx2;
    B.box(L + .8, Math.max(.3, FL), W + .8, 0, 0, 0, C.stone); B.box(L, H, W, 0, Math.max(.3, FL), 0, walls === 0 ? mix(C.woodPale, C.dark, .5) : walls === 2 ? C.wood : C.plasterWhite);
    if (roof === 0) { const rise = Math.min(5.5, hz * .62); B.hip(hx2 = L / 2 + 1.1, hz, rise, top + .25, C.shrineCopper); return top + .25 + rise; }
    const rise = Math.min(4.5, hz * .55); B.gable(L + 1.8, hz, rise, top + .15, C.shrineCopper); return top + .15 + rise; },
  'shrine-haiden'(B) { B.box(6, 3, 5.6, 0, 0, .4, C.woodPale); B.gable(7.4, 4, 2.3, 3, C.shrineCopper, 1.2); return 5.3; },
  torii(B, { width = 3, height: h = 3.1 }) { for (const s of [-1, 1]) B.box(.3, h, .3, s * width / 2, 0, 0, C.red); B.box(width + 1.8, .3, .4, 0, h * .78 + .2, 0, C.red); return h + .3; },
  hokora(B) { B.box(1.1, 1.8, 1.1, 0, 0, 0, C.woodPale); return 1.8; },
  'gangi-row'(B, { houses: n = 3 }) { const half = 2.7 * Math.min(4, Math.round(n)) + .3; B.box(2 * half - .6, 5, 8, 0, 0, .9, mix(C.wood, C.plasterWhite, .5)); B.gable(2 * half, 5, 1.8, 5, C.tile, .95); return 6.8; },
  boat(B, { length: L = 7 }) { B.box(L, 1.1, 1.9, 0, 0, 0, C.woodPale); B.box(L * .25, 1, 1.3, -L * .15, 1.1, 0, C.plasterWhite); return 2.1; },
  person(B) { B.box(.4, 1.55, .45, 0, 0, 0, C.indigo); return 1.55; },
  nobori(B, { height: h = 3.2 }) { B.box(.06, h, .06, 0, 0, 0, C.wood); B.box(.04, h * .75, .55, .25, h * .2, 0, C.noboriRed); return h; },
  // (art3 sights 12-13) the new pieces, each as its builder stacks it
  'temple-hall'(B, { length: L, width: W, height: H, porch }) {
    const a = L / 2, b = W / 2, eave = 1.1 + H + .45;
    B.box(L + 4, .6, W + 4, 0, 0, 0, C.stone); B.box(L + 2.4, .1, W + 2.4, 0, 1, 0, C.templeWood);
    B.box(L, H, W, 0, 1.1, 0, mix(C.templeWood, C.plasterWhite, .35)); B.box(L * .8, H * .8, .1, 0, 1.1, -b - .05, C.templeWoodDark, 1.4);
    if (porch) B.box(6.6, .4, 3.6, 0, eave - .5, -b - 3.6, C.tile);
    B.box(L + .1, .5, W + .1, 0, 1.1 + H - .5, 0, C.dark, 1.4); // (the dark line under the eaves)
    return irimoya(B, a, b, eave, 2.4, .66, 1.15);
  },
  pagoda(B, { storeys: N, base }) { // (with the dark line under each eave, as the keep's: the tiers read from afar)
    const shrink = N > 3 ? .075 : .1, half = i => base / 2 * (1 - shrink * i), o = base * .36; let y = .7;
    B.box(base + 2.8, .7, base + 2.8, 0, 0, 0, C.stone);
    for (let i = 0; i < N; i++) { const a = half(i), h = i ? 2.2 : 3, last = i === N - 1, eave = y + h + .5, next = last ? .35 : half(i + 1), rise = last ? (a + o) * .62 : 1.1;
      B.box(2 * a, h + .5, 2 * a, 0, y, 0, C.templeWood); B.box(2 * a + .1, .4, 2 * a + .1, 0, eave - .4, 0, C.dark, 1.4); B.frustum(a + o, a + o, next, next, rise, eave, C.tile); y = last ? eave + rise : eave + rise * .55; }
    B.round(.14, .2, 7.2, 0, y, 0, C.bronze); return y + 7.4;
  },
  sanmon(B, { width: Wd, storeys, paint }) {
    let a = Wd / 2, b = 2.4, top = .35 + 4.2; const wood = paint ? C.lacquer : C.templeWood;
    B.box(Wd + 1.6, .35, 6.4, 0, 0, 0, C.stone); B.box(Wd, 4.2, 2 * b, 0, .35, 0, mix(wood, C.plasterWhite, .25)); B.box(Wd + .1, .45, 2 * b + .1, 0, 4.1, 0, C.dark, 1.4);
    if (storeys > 1) { B.frustum(a + 1.4, b + 1.4, a - .1, b - .1, .9, top + .4, C.tile); top += 1.3; a -= .4; b -= .4; B.box(2 * a, 3, 2 * b, 0, top, 0, wood); top += 3; }
    return irimoya(B, a, b, top + .45, 1.9, .66, 1.15);
  },
  'split-crag'(B, { width: W, depth: D, height: H, cleft }) {
    const hw = W / 2, cut = cleft * hw, half = (hw - cut * .35) / 2;
    for (const s of [-1, 1]) B.frustum(half, D * .42, half * .4, D * .16, H, 0, C.mineRock, s * (cut * .35 + half), 0);
    B.frustum(hw, D / 2, hw * .8, D * .3, H * .22, 0, C.mineRockDark);
    return H;
  },
  'mine-portal'(B, { width: w, bank }) {
    const face = w * 2.6, fh = w * 1.25 + 1.6;
    if (bank) B.frustum(face * .8, 6.5, face * .55, 2.5, fh + 2.5, 0, mix(C.mineRock, C.village.shrub, .5), 0, 7.2);
    B.box(face, fh, 1, 0, 0, 0, mix(C.stone, C.mineRockPale, .35)); B.box(w, w * 1.15, .1, 0, 0, -.55, C.dark);
    return fh + 2.5;
  },
  headframe(B, { height: H }) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(.5, H, .5, sx * 1.75, 0, sz * 1.75, C.ironRed);
    B.box(3.6, 3.6, 3.6, 0, H, 0, C.iron); for (const s of [-1, 1]) B.box(.5, H * .9, .5, s * 1.5, 0, H * .3, C.ironRed);
    B.box(7, 5, 6, 0, 0, H * .55 + 5, C.concreteOld);
    return H + 3.6;
  },
  'ore-terraces'(B, { width: W, steps: N, rise: R, run: D }) {
    const z0 = -N * D / 2;
    for (let i = 0; i < N; i++) { const w = W * (1 - .05 * i), z = z0 + i * D;
      B.box(w, (i + 1) * R, D, 0, 0, z + D / 2, C.concreteOld); B.box(w * .9, R * .6, .1, 0, i * R + R * .15, z - .05, C.dark, 1.6); }
    return N * R;
  },
  thickener(B, { radius: Rd }) { B.round(Rd, Rd, 2.2, 0, 0, 0, C.concreteOld); B.round(Rd - .5, Rd - .5, .1, 0, 2.15, 0, C.thickWater); return 2.3; },
  'mine-cart'(B, { length: L, carts }) { B.box(1.4, .2, L, 0, 0, 0, C.iron); if (carts) B.box(1.1, 1.3, 1.9 * carts, 0, 0, -L / 2 + 1 + .95 * carts, C.ironRed); return 1.3; },
  rotenburo(B, { radius: R, shelter, tint }) { B.round(R, R, .5, 0, 0, 0, C.stone); B.round(R - .4, R - .4, .05, 0, .3, 0, [mix(C.water.body, C.shoji, .35), C.onsenEmerald, C.water.body][tint]); if (shelter) B.box(R, .3, R * .7, R * .55, 2.6, R * .2, C.woodGrey); return shelter ? 3 : .6; },
  'modern-hall'(B, { length: L, width: W, height: H, glass, canopy, dome, tower, skin }) {
    const wall = C[['panel', 'panelWarm', 'concreteOld'][skin]], b = W / 2, a = L / 2, gw = L * glass, floors = Math.max(1, Math.round(H / HALL_FLOOR)), fh = H / floors;
    B.box(L, H, W, 0, 0, 0, wall); B.box(L + .2, .9, W + .2, 0, H, 0, wall, .92);
    for (let f = 0; f < floors; f++) B.box(L - 1, fh * .32, .1, 0, f * fh + fh * .39, -b - .05, C.curtain);
    if (gw > 1) B.box(gw, H - .4, .2, 0, .2, -b - .15, C.curtain);
    if (canopy) B.box(Math.min(L * .5, Math.max(8, gw * .8)), .35, 4.5, 0, 4.12, -b - 2.25, C.panel);
    let top = H + .9;
    if (dome > 0) { const R = Math.min(dome, Math.min(a, b) - .5); B.round(R * .3, R, R * .6, 0, H + .8, 0, C.panel); top = Math.max(top, H + .8 + R * .6); }
    if (tower > 0) { const tx = a - 4, tz = b * .2; B.box(4.5, tower, 4.5, tx, 0, tz, wall); B.box(7.5, 4.4, 7.5, tx, tower, tz, C.curtain); B.box(8.1, .5, 8.1, tx, tower + 4.4, tz, wall); top = Math.max(top, tower + 4.9); }
    return top;
  },
  'fish-market'(B, { shops: N, depth: D, colours, crab: cw }) {
    const w = FISH.shop, L = N * w, b = D / 2, h = FISH.height;
    B.box(L, h, D - 3, 0, 0, 1.5, C.panelWarm, .68); B.box(L + .6, .25, D + .4, 0, h + .15, .3, mix(C.totanBlue, C.steel, .3), .8);
    B.box(L + .3, FISH.sign, .25, 0, h, -b + .1, C.signBoard, 1.6);
    for (let i = 0; i < N; i++) B.box(w - .5, .12, 2.3, -L / 2 + w * (i + .5), h - .7, -b - 1.15, colours === 0 || (colours === 2 && i % 2 === 0) ? C.awningRed : C.awningBlue, .9);
    if (cw > 0) { const k = cw / 2, y = h + FISH.crabFoot; B.box(cw, k * .7, k * 1.4, 0, y + k * .2, b * .15, C.lacquer, .85); // (its shell; its legs, a claw each side)
      for (const e of [-1, 1]) { B.box(k * 1.05, k * .16, k * 1.1, e * k * 1.5, y + k * .5, b * .15, C.lacquer, .85); B.box(k * .5, k * .4, k * .9, e * k * .7, y + k * .75, b * .15 - k * 1.35, C.lacquer, .85); } return y + k * 1.15; }
    return h + FISH.sign;
  },
  'onsen-inn'(B, { length: L, width: W, storeys: N }) {
    const H = STOREY.ground + (N - 1) * STOREY.floor, b = W / 2;
    B.box(L, STOREY.foot + H, W, 0, 0, 0, mix(C.plaster, C.innWood, .35), .85);
    B.box(Math.min(5.6, L / Math.max(3, Math.round(L / STOREY.bay)) * 1.5) + 1, 4.4, 3.3, 0, 0, -b - 1.65, C.innWood); // (the gabled porch)
    for (let s = 1; s < N; s++) { const y = STOREY.foot + STOREY.ground + (s - 1) * STOREY.floor; B.box(L - .4, 1.5, .1, 0, y + .6, -b - .05, C.shoji, .5); B.box(L + .4, .3, .95, 0, y - .3, -b - .45, C.tile); }
    return irimoya(B, L / 2, b, STOREY.foot + H + .2, 1.3, .55, 1.05);
  },
  'onsen-hotel'(B, { length: L, width: W, storeys: N }) {
    const top = STOREY.foot + STOREY.ground + (N - 1) * STOREY.floor, b = W / 2, wing = L - 4, x = -2, band = mix(C.innWood, C.panelWarm, .22);
    B.box(L, top - STOREY.floor, W, 0, 0, 0, C.panelWarm, .68); B.box(L, STOREY.floor, W, 0, top - STOREY.floor, 0, band);
    for (let s = 0; s < N; s++) { const y = STOREY.foot + (s ? STOREY.ground + (s - 1) * STOREY.floor : 0); B.box(wing - .4, s ? 1.7 : 2.6, .1, x, y + (s ? .75 : .2), -b - .05, C.curtain, .8); if (s) B.box(wing, .6, 1.05, x, y, -b - .52, C.panelWarm, .76); }
    B.box(4, top + 1.5, 3.6, L / 2 - 2, 0, -b + 1.3, band); B.box(7.4, .4, 3.7, x, 3.9, -b - 1.9, C.concrete, .62);
    B.gable(L, b, .05, top + .95, C.concrete); B.box(L + .1, .95, W + .1, 0, top, 0, C.panelWarm, .68); B.box(3.7, 2.75, 3.1, L / 4, top, b * .28, C.panelWarm, .68);
    return top + 2.75;
  },
  'visitor-hall'(B, { length: L, width: W, height: H, dome }) {
    const wall = dome ? C.panel : C.panelWarm, k = .7, b = W / 2, floors = Math.max(1, Math.round(H / HALL_FLOOR)), fh = (H - .5) / floors, side = dome ? W * .414 : L, gw = dome ? side - .8 : L * .5;
    if (dome) B.round(b * 1.04, b * 1.04, H + .9, 0, 0, 0, wall, k); else { B.box(L, H + .9, W, 0, 0, 0, wall, k); for (let f = 0; f < floors; f++) B.box(L - 1.5, 1.5, W + .1, 0, .5 + f * fh + 1.1, 0, C.curtain, .8); }
    B.box(gw, H - .9, .3, 0, .5, -b - .3, C.curtain, .8); B.box(Math.min(gw * .9, 12), .3, 4.1, 0, 4.1, -b - 2.35, C.panel, .85);
    if (!dome) { B.box(3.7, 2.75, 3.1, L / 4, H, b * .28, wall, k); return H + 2.75; }
    const D = Math.min(dome, b - 2), metal = mix(C.shrineCopper, C.panel, .4); B.round(D, D, 1.5, 0, H, 0, C.panel, .85);
    B.round(D * .8, D, D * .3, 0, H + 1.6, 0, metal, .87); B.round(D * .25, D * .8, D * .2, 0, H + 1.6 + D * .3, 0, metal, .87); return H + 1.6 + D * .5 + .5;
  },
  azumaya(B, { size, roof }) { const a = size / 2, rise = (a + .7) * (roof === 0 ? 1.05 : .75);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(.2, 2.5, .2, sx * a, .2, sz * a, C.woodPale);
    B.frustum(a + .7, a + .7, .12, .12, rise, 2.75, roof === 1 ? C.tile : roof === 2 ? C.woodGrey : C.thatch); return 2.75 + rise; },
  'taiko-bridge'(B, { length: L, width: Wd, rise, colour }) { const lac = colour ? C.woodPale : C.lacquer, Hm = L * rise;
    B.box(L * .8, Hm * .7, Wd, 0, Hm * .3, 0, C.woodPale); for (const s of [-1, 1]) B.box(L * .85, .9, .15, 0, Hm * .6 + .3, s * Wd / 2, lac); return Hm + 1.2; },
  'tree-grove'(B, { stems }) { let top = 0;
    for (const t of stems) { B.tree(t.x, t.z, t.h, t.kind); top = Math.max(top, t.h); }
    return top; },
  'brew-vat'(B, { height: h, width: w }) { B.round(w / 2, w / 2 * .88, h, 0, .06, 0, C.woodPale); B.round(w / 2 * .9, w / 2 * .9, .04, 0, h + .03, 0, C.dark, 2); return h + .06; },
};
let sakuraFar = null;
// api: the place models' own building blocks (spotmodels.js add, box, cyl, prism, ball), and for trees the map's own
// materials: crown (the cherry colour that follows the season, seasons.js) and bark. Returns the model's height.
export function fineFar(id, g, { add, box, cyl, prism, ball, crown, bark, pine, seasonal }, unit, items = PLACES[id].items) {
  if (COAST_PLACES[id]) return coastFar(id, g, unit, MAP_GAIN, seasonal);
  const spec = PLACES[id], u = unit; let top = 0;
  if (spec.far) return spec.far(id,g,unit,seasonal);
  seasonalFar = seasonal || null;
  if (seasonal && !sakuraFar) { sakuraFar = new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true }); sakuraFar.userData.sightForm = 'far'; seasonal(sakuraFar, fineCrownColours('sakura')); }
  if (sakuraFar) crown = sakuraFar;
  for (const [name, params, x, z, ry, , y = 0] of items) {
    const p = new THREE.Group(); p.position.set(x * u, y * u, z * u); p.rotation.y = ry; g.add(p);
    top = Math.max(top, y + BLOCKS[name]({
      group: p, unit: u,
      box: (w, h, d, bx, by, bz, lin, k) => box(p, w * u, h * u, d * u, farMaterial(lin, k), bx * u, by * u, bz * u),
      // a pitched roof, its ridge along x: half-length a… (length), half-width b, rise, eave height y
      gable: (length, b, rise, y, lin, gz = 0, gx = 0) => { const r = add(p, prism([[-b * u, 0], [b * u, 0], [0, rise * u]], length * u), farMaterial(lin, 1, true), gx * u, y * u, gz * u); r.rotation.y = Math.PI / 2; },
      // a hipped roof: half-widths a (x) and b (z)
      hip: (a, b, rise, y, lin) => { const r = add(p, new THREE.ConeGeometry(Math.SQRT2, rise * u, 4).rotateY(Math.PI / 4), farMaterial(lin, 1, true), 0, (y + rise / 2) * u, 0); r.scale.set(a * u, 1, b * u); },
      taper: (top, bottom, h, bx, by, bz, lin, k) => { const m = cyl(p, top / Math.SQRT2 * u, bottom / Math.SQRT2 * u, h * u, farMaterial(lin, k), bx * u, by * u, bz * u, 4); m.rotation.y = Math.PI / 4; },
      // a skirt or a battered base: from half-widths a0 × b0 up to about a1 × b1, h high, its foot at y
      frustum: (a0, b0, a1, b1, h, y, lin, fx = 0, fz = 0) => { const m = add(p, new THREE.CylinderGeometry(Math.SQRT2 * (a1 / a0 + b1 / b0) / 2, Math.SQRT2, h * u, 4).rotateY(Math.PI / 4), farMaterial(lin, 1, lin !== C.stone), fx * u, (y + h / 2) * u, fz * u); m.scale.set(a0 * u, 1, b0 * u); },
      // a tree h high: its trunk and a crown (a cherry's parasol: wider than tall)
      // (a pine: a narrower, taller crown in the map's conifer green)
      tree: (tx, tz, h, kind) => { const tall = kind === 'matsu-tall' || kind === 'matsu' || kind === 'sugi', w = { sugi: .2, 'matsu-tall': .48, momiji: .86, keyaki: .46, shii: .46 }[kind] ?? (tall ? .42 : .68); // (each crown's half-width to its height, as the close form grows it)
        cyl(p, .18*u, .26*u, h*.5*u, bark, tx*u, 0, tz*u, 5);
        const mat=tall && pine || (kind==='sakura'||!pine?crown:pine), y=h*(tall?.72:.68)*u;
        const c=ART.model ? add(p,landmarkCrown(tall?4:kind==='sakura'?3:1),mat,tx*u,y,tz*u) : ball(p,1,mat,tx*u,y,tz*u,7);
        c.scale.set(h*w*u,h*(tall?.28:.3)*u,h*w*u); return c; },
      round: (rt, rb, h, bx, by, bz, lin, k) => cyl(p, rt * u, rb * u, h * u, farMaterial(lin, k), bx * u, by * u, bz * u, 10),
    }, { ...defaultParams(ASSETS.get(name)), ...params })); // (the asset's own defaults for what the layout leaves out)
  }
  return top * u;
}
// the yard, in model units: [width, depth, x, z]
export const fineYard = (id, unit) => rect(PLACES[id].yard, unit);
// The whole far form on its ground, for a place's builder (sight-models.js, spotmodels.js): the lawn (by `lawn`, the
// builder's own lawn: it follows the land's colour) or the gravel yard (the land's own ground, site-ground.js), the
// water (`water`: the map's water material; a flat strip the land takes as a moat), then the blocks. unit: model
// units per metre (scale-law.js fineSightMetre over the model's own scale). Marks the model for spotmodels.js.
// (art3 12-13, review: the yards were pale square trays with straight edges, laid on the grass and the fields
// with nothing between, "像贴上去的托盘" as the owner once said of the fields. Now no yard and no lawn is drawn: the
// buildings and their trees stand on the land itself. `plaza` [x0, x1, z0, z1]: a small paved court where the place
// really has one, an oval in the place's gravel (spotmodels.js, sight-models.js: a warm grey nearer the land's colour than the pale it was). `yard` stays the place's footprint (houses and trees
// keep off it, settle.js). `lift`: the place drawn larger than the others by this (the review: Myosenji, Tsukioka and
// Teradomari were too small to find, their main building a corner of the yard).)
export function layFine(id, g, api, unit) {
  unit *= PLACES[id].lift || 1;
  if (PLACES[id].plaza) { const [w, d, x, z] = rect(PLACES[id].plaza, unit), m = api.cyl(g, .5, .5, .012, api.gravel, x, 0, z, 18); m.scale.set(w, 1, d); }
  for (const [w, d, x, z] of fineWater(id, unit)) api.box(g, w, .06, d, api.water, x, .015, z);
  g.userData.fineSight = { id, unit };
  return fineFar(id, g, api, unit);
}
