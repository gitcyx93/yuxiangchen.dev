// Piece-built houses, part 3: the types a village is made of, each in several forms, so a street is not one model
// repeated. Every form fills the same envelope as the type's plain form (house-models.js) and its close-up yard
// (near-models.js): the same body width and depth within a little, the same eave and ridge heights, the same plot.
// What changes between forms: bays, one or two storeys, gable 切妻 / hip 寄棟 / hip-and-gable 入母屋, which way the
// ridge runs, pitch, the entrance and its canopy, a veranda or a pent roof, the wall (clapboard, plaster over boards,
// boards to the eaves), siding with no frame showing, a raised concrete storey 高床 in the deep snow, a lower wing
// beside the main house (an L), a lean-to 下屋 on two sides, a glazed snow porch 風除室. Each form has a wall system
// (WALLS below) and a house takes a form whose wall suits its own wall colour (houses.js houseLook), so a white
// plastered house has its frame showing, a cedar or charred one is boarded, a pale mortar one is sided. The roof is
// tile or painted steel (houses.js roofSystem): the same form either way, the steel one laid in long seamed sheets.
// Units: u, the house's own frame (+z the street). No scene or DOM state.
import { recordHouse, G } from './piece-build.js';
import { templateTriangles } from './piece-kit.js';

const PI = Math.PI;
const rep = (n, t) => Array.from({ length: n }, () => t);
// sides: S (street), E, N (back), W
const FORMS = {
  home: [
    // a single storey and a loft under a gable, sash windows over a low board band, a tiled canopy over the door
    seed => ({ seed, W: 7.5, D: 6, nx: 4, nz: 3, top: 3.2, rise: 2.5, eave: .9, over: .7, style: 'modern',
      sides: { S: ['sash', 'genkan', 'low', 'sash'], E: ['low', 'sash', 'low'], N: ['sash', 'low', 'sash', 'low'], W: ['low', 'sash', 'low'] },
      extras: [{ type: 'canopy', side: 'S', from: 1, to: 2, depth: 1.1, pitch: .32, y: 2.25 }, { type: 'step', side: 'S', from: 1, to: 2 }] }),
    // under a hip roof, a veranda with paper screens on the garden side
    seed => ({ seed, W: 7.6, D: 6, nx: 4, nz: 3, top: 3.15, rise: 2.4, eave: .85, roof: 'hip', style: 'minka',
      sides: { S: ['genkan', 'half', 'shoji', 'shoji'], E: ['half', 'window', 'half'], N: ['half', 'window', 'half', 'half'], W: ['half', 'half', 'window'] },
      extras: [{ type: 'engawa', side: 'S', from: 2, to: 4, depth: 1.45, pitch: .3, y: 1.95 }, { type: 'canopy', side: 'S', from: 0, to: 1, depth: 1, pitch: .32, y: 2.05 }, { type: 'step', side: 'S', from: 0, to: 1 }] }),
    // the gable to the lane (妻入り), boards to the eaves, a pent roof over the door end
    seed => ({ seed, W: 7, D: 6, nx: 4, nz: 3, top: 3.2, rise: 2.5, eave: .85, over: .75, rot: PI / 2, gable: 'boards', style: 'minka',
      sides: { S: ['board', 'high', 'board', 'high'], E: ['board', 'board', 'board'], N: ['board', 'high', 'board', 'board'], W: ['sashBoard', 'door', 'board'] },
      extras: [{ type: 'pent', side: 'W', from: 0, to: 3, depth: 1.1, pitch: .34, y: 2.3, pad: .1 }, { type: 'step', side: 'W', from: 1, to: 2 }] }),
    // a gable along the lane, plaster above boards, a pent roof over the whole front
    seed => ({ seed, W: 7.8, D: 6.2, nx: 4, nz: 3, top: 3.1, rise: 2.3, eave: .8, over: .6, style: 'minka',
      sides: { S: ['window', 'half', 'doorPlain', 'half'], E: ['half', 'half', 'half'], N: ['half', 'window', 'half', 'half'], W: ['half', 'window', 'half'] },
      extras: [{ type: 'pent', side: 'S', from: 0, to: 4, depth: 1.2, pitch: .3, y: 2.0, pad: .3, posts: true }, { type: 'step', side: 'S', from: 2, to: 3 }] }),
    // 4 the post-war two-storey house: a low-pitched roof, plaster and sash windows, a tiled lean-to over the front and
    //   one end, a glazed snow porch at the door
    seed => postwar(seed, false),
    // 5 the same, boarded to the eaves
    seed => postwar(seed, true),
    // 6 a modern house: pale siding, no frame showing, aluminium windows, a shallow steel roof, the snow porch
    seed => ({ seed, W: 7.2, D: 6, nx: 4, nz: 3, top: 5.55, rise: .75, eave: .55, over: .4, storeys: 2, h1: 2.25, h0: .3, style: 'siding', metal: true,
      sides: { S: ['sidingSash', 'sidingDoor', 'siding', 'sidingSash'], E: ['siding', 'sidingTall', 'siding'], N: ['sidingTall', 'siding', 'sidingSash', 'siding'], W: ['siding', 'sidingSash', 'siding'] },
      upper: { S: ['sidingSash', 'siding', 'sidingSash', 'sidingSash'], E: ['siding', 'sidingSash', 'siding'], N: ['siding', 'sidingTall', 'siding', 'sidingTall'], W: ['siding', 'siding', 'sidingSash'] },
      extras: [{ type: 'porch', side: 'S', from: 1, to: 2, depth: 1.25, h: 2.2, pad: .15 }, { type: 'step', side: 'S', from: 1, to: 2, n: 2 }] }),
    // 7 an L: a single-storey hipped house and a lower gabled wing turned to the lane (妻入り) at its west end
    seed => [
      { seed, W: 7, D: 5.2, nx: 4, nz: 3, top: 3.3, rise: 2.05, eave: .8, roof: 'hip', style: 'minka', x: 1, z: -.9,
        sides: { S: ['half', 'genkan', 'shoji', 'shoji'], E: ['half', 'window', 'half'], N: ['half', 'window', 'half', 'half'], W: ['half', 'half', 'half'] },
        extras: [{ type: 'engawa', side: 'S', from: 2, to: 4, depth: 1.35, pitch: .3, y: 1.95 }, { type: 'step', side: 'S', from: 1, to: 2 }] },
      { seed: seed + 5, W: 4.4, D: 3.6, nx: 2, nz: 2, top: 2.85, rise: 1.55, eave: .6, over: .45, rot: PI / 2, style: 'minka', x: -3.05, z: 1.15,
        sides: { S: ['half', 'window'], E: ['half', 'half'], N: 'none', W: ['window', 'half'] } }],
    // 8 the deep snow's house: a raised concrete storey (高床) with the shutter of its store, the house above it
    //   boarded, the gable to the lane, a steep steel roof, the porch with the stair at the door
    seed => ({ seed, W: 6.4, D: 6.2, nx: 3, nz: 3, top: 4.95, rise: 1.4, eave: .65, over: .5, rot: PI / 2, h0: 1.55, raised: true, garage: 'W', style: 'minka', gable: 'boards', metal: true, snow: true,
      sides: { S: ['sashBoard', 'board', 'sashBoard'], E: ['board', 'sashBoard', 'board'], N: ['board', 'sashBoard', 'board'], W: ['sashBoard', 'board', 'sashBoard'] },
      extras: [{ type: 'porch', side: 'W', from: 2, to: 3, depth: 1.3, h: .75, pad: .1 }, { type: 'step', side: 'W', from: 2, to: 3, n: 2 }] }),
    // 9, 10 (12-09, b2-house) the plain's commonest farmstead today (japan-look/README.md 1, 3; DESIGN.md 「每户：一栋主屋
    //   ＋一栋附属屋」): a two-storey house under a hipped tile roof, glass doors to the yard, and beside it a steel-clad
    //   garage with a roller shutter (卷帘门), its shallow steel roof below the house's eaves. 9 plastered, 10 boarded.
    seed => withGarage(seed, false),
    seed => withGarage(seed, true),
  ],
  town: [
    // 町家: lattice front and the door below a pent roof, a low upper storey with plastered slits (虫籠窓)
    seed => ({ seed, W: 6.4, D: 6.4, nx: 3, nz: 3, top: 5.8, rise: 2.3, eave: .7, over: .55, storeys: 2, h1: 2.75,
      sides: { S: ['koshi', 'koshi', 'genkan'], E: rep(3, 'board'), N: ['board', 'window', 'board'], W: rep(3, 'board') },
      upper: { S: rep(3, 'mushiko'), E: ['plaster', 'plaster', 'plaster'], N: ['plaster', 'sash', 'plaster'], W: rep(3, 'plaster') },
      extras: [{ type: 'pent', side: 'S', from: 0, to: 3, depth: 1.0, pitch: .3, y: 2.7, pad: .3 }, { type: 'step', side: 'S', from: 2, to: 3, n: 1 }] }),
    // boards below, glazed windows above, the shop's door under the pent
    seed => ({ seed, W: 6.4, D: 6.4, nx: 3, nz: 3, top: 5.8, rise: 2.3, eave: .7, over: .55, storeys: 2, h1: 2.6, gable: 'boards',
      sides: { S: ['genkan', 'sashBoard', 'koshi'], E: rep(3, 'board'), N: ['board', 'sashBoard', 'board'], W: ['board', 'sashBoard', 'board'] },
      upper: { S: ['sashBoard', 'sashBoard', 'sashBoard'], E: ['board', 'sashBoard', 'board'], N: rep(3, 'board'), W: rep(3, 'board') },
      extras: [{ type: 'pent', side: 'S', from: 0, to: 3, depth: .9, pitch: .3, y: 2.55, pad: .3 }, { type: 'step', side: 'S', from: 0, to: 1, n: 1 }] }),
    // the gable to the street (妻入り), plaster above boards, a pent roof over the door
    seed => ({ seed, W: 6.6, D: 6.2, nx: 3, nz: 3, top: 5.7, rise: 2.4, eave: .7, over: .6, storeys: 2, h1: 2.7, rot: PI / 2,
      sides: { S: rep(3, 'board'), E: ['board', 'board', 'board'], N: ['board', 'window', 'board'], W: ['koshi', 'genkan', 'koshi'] },
      upper: { S: ['half', 'window', 'half'], E: rep(3, 'half'), N: rep(3, 'half'), W: ['half', 'window', 'half'] },
      extras: [{ type: 'pent', side: 'W', from: 0, to: 3, depth: 1.0, pitch: .3, y: 2.65, pad: .2 }, { type: 'step', side: 'W', from: 1, to: 2, n: 1 }] }),
    // 3 雁木: a deep pent on posts over the whole front (the covered walk of a snow-country street), boards to the eaves
    seed => ({ seed, W: 6.4, D: 5.8, nx: 3, nz: 3, top: 5.6, rise: 2.1, eave: .7, over: .55, storeys: 2, h1: 2.8, gable: 'boards',
      sides: { S: ['doorPlain', 'koshi', 'board'], E: rep(3, 'board'), N: ['board', 'sashBoard', 'board'], W: ['board', 'board', 'sashBoard'] },
      upper: { S: ['sashBoard', 'board', 'sashBoard'], E: ['board', 'sashBoard', 'board'], N: rep(3, 'board'), W: rep(3, 'board') },
      extras: [{ type: 'pent', side: 'S', from: 0, to: 3, depth: 1.55, pitch: .26, y: 2.75, pad: .25, posts: true }] }),
    // 4 a modern shop: glazed front under a steel canopy, siding, a shallow steel roof
    seed => ({ seed, W: 6.4, D: 6.2, nx: 3, nz: 3, top: 6.1, rise: .9, eave: .5, over: .4, storeys: 2, h1: 2.9, h0: .25, style: 'siding', metal: true,
      sides: { S: ['shop', 'shop', 'sidingDoor'], E: ['siding', 'sidingTall', 'siding'], N: ['siding', 'sidingSash', 'siding'], W: rep(3, 'siding') },
      upper: { S: ['sidingSash', 'sidingSash', 'sidingSash'], E: ['siding', 'sidingSash', 'siding'], N: ['sidingTall', 'siding', 'sidingTall'], W: ['siding', 'sidingSash', 'siding'] },
      extras: [{ type: 'canopy', side: 'S', from: 0, to: 2, depth: .95, pitch: .12, y: 2.62, pad: .1 }, { type: 'step', side: 'S', from: 2, to: 3, n: 1 }] }),
    // 5 a low upper storey (つし二階) under a hip roof, plaster with its frame, a pent along the front
    seed => ({ seed, W: 6.4, D: 6.2, nx: 3, nz: 3, top: 4.85, rise: 2.5, eave: .75, roof: 'hip', storeys: 2, h1: 2.7,
      sides: { S: ['koshi', 'genkan', 'window'], E: rep(3, 'half'), N: ['half', 'window', 'half'], W: ['half', 'half', 'window'] },
      upper: { S: ['mushiko', 'plaster', 'mushiko'], E: rep(3, 'plaster'), N: ['plaster', 'sash', 'plaster'], W: rep(3, 'plaster') },
      extras: [{ type: 'pent', side: 'S', from: 0, to: 3, depth: .95, pitch: .3, y: 2.65, pad: .3 }, { type: 'step', side: 'S', from: 1, to: 2, n: 1 }] }),
    // 6 a sided house in the town, its gable to the street, a steel roof, the snow porch at the side door
    seed => ({ seed, W: 6.6, D: 6.2, nx: 3, nz: 3, top: 5.75, rise: 1.7, eave: .55, over: .45, storeys: 2, h1: 2.75, h0: .3, rot: PI / 2, style: 'siding', metal: true,
      sides: { S: ['siding', 'sidingSash', 'siding'], E: ['siding', 'sidingTall', 'siding'], N: ['sidingTall', 'siding', 'siding'], W: ['sidingSash', 'sidingDoor', 'sidingSash'] },
      upper: { S: ['sidingSash', 'siding', 'sidingSash'], E: ['siding', 'sidingSash', 'siding'], N: ['siding', 'sidingTall', 'siding'], W: ['sidingSash', 'siding', 'sidingSash'] },
      extras: [{ type: 'porch', side: 'W', from: 1, to: 2, depth: 1.1, h: 2.3, pad: .15 }, { type: 'step', side: 'W', from: 1, to: 2, n: 1 }] }),
  ],
  kura: [
    // the door in the gable to the lane, under its own little roof
    seed => ({ seed, W: 4.2, D: 5, nx: 2, nz: 2, top: 4.6, rise: 2.6, eave: .7, over: .5, rot: PI / 2, style: 'kura', h0: .4, skirt: 1.16,
      sides: { S: ['window'], E: ['plain'], N: ['plain'], W: ['door'] },
      extras: [{ type: 'canopy', side: 'W', from: .3, to: 1.7, depth: .8, pitch: .4, y: 2.55, pad: .1 }, { type: 'step', side: 'W', from: .5, to: 1.5, n: 2 }] }),
    // the door on the long side; a tall tiled skirt
    seed => ({ seed, W: 4.6, D: 4.8, nx: 2, nz: 2, top: 4.5, rise: 2.5, eave: .7, over: .5, rot: PI / 2, style: 'kura', h0: .45, skirt: 1.7,
      sides: { S: ['door'], E: ['window'], N: ['plain'], W: ['window'] },
      extras: [{ type: 'canopy', side: 'S', from: .55, to: 1.45, depth: .9, pitch: .42, y: 2.5, pad: .2 }, { type: 'step', side: 'S', from: .5, to: 1.5, n: 2 }] }),
    // with a board lean-to (下屋) along its back
    seed => ({ seed, W: 4.2, D: 4.2, nx: 2, nz: 2, top: 4.7, rise: 2.5, eave: .6, over: .5, rot: PI / 2, style: 'kura', h0: .4, skirt: .9,
      sides: { S: ['plain'], E: ['window'], N: ['window'], W: ['door'] },
      extras: [{ type: 'pent', side: 'S', from: 0, to: 2, depth: 1.05, pitch: .36, y: 2.4, pad: .1, posts: true }, { type: 'canopy', side: 'W', from: .3, to: 1.7, depth: .8, pitch: .4, y: 2.55, pad: .1 }, { type: 'step', side: 'W', from: .5, to: 1.5, n: 2 }] }),
    // 3 the snow country's kura, cased in boards to two-thirds of its height (鞘板), the door in the gable
    seed => ({ seed, W: 4.2, D: 4.8, nx: 2, nz: 2, top: 4.6, rise: 2.4, eave: .7, over: .5, rot: PI / 2, style: 'kura', h0: .4, skirt: 1.1, sheath: .66,
      sides: { S: ['window'], E: ['plain'], N: ['plain'], W: ['door'] },
      extras: [{ type: 'canopy', side: 'W', from: .3, to: 1.7, depth: .8, pitch: .4, y: 2.55, pad: .1 }, { type: 'step', side: 'W', from: .5, to: 1.5, n: 2 }] }),
  ],
  // the farmhouse: one per near-models.js FARMS (the yard is the same farmstead), under a great hip-and-gable roof
  farm: [
    seed => farm(seed, 3.5, [{ type: 'louvre', x: 1.2 }]),
    seed => farm(seed, 4.15, [], true),
    seed => farm(seed, 3.05, [{ type: 'louvre', x: -1.8 }]),
  ],
  shed: [
    seed => ({ seed, W: 5, D: 3.5, nx: 3, nz: 2, top: 2.3, rise: 1.4, eave: .6, over: .5, gable: 'boards', h0: .2,
      sides: { S: ['upright', 'doorPlain', 'upright'], E: rep(2, 'upright'), N: rep(3, 'upright'), W: ['upright', 'high'] } }),
    // 1 an implement shed: one bay open, a steel roof
    seed => ({ seed, W: 5.2, D: 3.4, nx: 3, nz: 2, top: 2.35, rise: 1.3, eave: .55, over: .45, gable: 'boards', h0: .15, metal: true,
      sides: { S: ['upright', 'upright', 'open'], E: rep(2, 'upright'), N: rep(3, 'upright'), W: ['upright', 'upright'] } }),
    // 2 a boarded hut under a little hip roof
    seed => ({ seed, W: 4.6, D: 3.4, nx: 3, nz: 2, top: 2.3, rise: 1.4, eave: .6, roof: 'hip', h0: .2,
      sides: { S: ['board', 'doorPlain', 'high'], E: rep(2, 'board'), N: rep(3, 'board'), W: ['high', 'board'] } }),
  ],
  // the garden house: a small hipped house set back in its walled garden (near-models.js garden)
  garden: [
    seed => ({ seed, W: 5, D: 4, nx: 3, nz: 2, top: 2.6, rise: 1.9, eave: .65, roof: 'hip', x: -1.3, z: -2, ground: .55,
      sides: { S: ['shoji', 'genkan', 'shoji'], E: ['half', 'window'], N: ['half', 'window', 'half'], W: ['window', 'half'] },
      extras: [{ type: 'step', side: 'S', from: 1, to: 2, n: 2 }] }),
  ],
};
function postwar(seed, boards) {
  const lo = boards ? 'sashBoard' : 'sash', wall = boards ? 'board' : 'half', up = boards ? 'board' : 'plaster';
  return { seed, W: 7.4, D: 5.8, nx: 4, nz: 3, top: 5.1, rise: .9, eave: .7, over: .55, storeys: 2, h1: 2.15, h0: .25, style: 'modern', gable: boards ? 'boards' : undefined,
    sides: { S: [lo, 'genkan', wall, lo], E: [wall, lo, wall], N: [lo, wall, lo, wall], W: [wall, lo, wall] },
    upper: { S: [lo, up, lo, lo], E: [up, lo, up], N: [up, lo, up, lo], W: [up, up, lo] },
    extras: [{ type: 'pent', side: 'S', from: 0, to: 4, depth: 1.0, pitch: .32, y: 2.12, pad: .15, metal: false },
      { type: 'pent', side: 'W', from: 0, to: 3, depth: .95, pitch: .32, y: 2.12, pad: .15, metal: false },
      { type: 'porch', side: 'S', from: 1, to: 2, depth: .9, h: 1.95, pad: .1 }, { type: 'step', side: 'S', from: 1, to: 2, n: 2 }] };
}
function withGarage(seed, boards) {
  const lo = boards ? 'sashBoard' : 'sash', wall = boards ? 'board' : 'half', up = boards ? 'board' : 'plaster';
  return [
    { seed, W: 6.4, D: 5.8, nx: 3, nz: 3, top: 5.05, rise: 1.1, eave: .7, roof: 'hip', storeys: 2, h1: 2.2, h0: .25, style: 'modern', x: .9, z: -.2,
      sides: { S: ['shoji', 'genkan', lo], E: [wall, lo, wall], N: [lo, wall, lo], W: [wall, wall, lo] },
      upper: { S: [lo, up, lo], E: [up, lo, up], N: [lo, up, lo], W: [up, up, lo] },
      extras: [{ type: 'pent', side: 'S', from: 0, to: 3, depth: 1.0, pitch: .32, y: 2.15, pad: .15, metal: false }, { type: 'step', side: 'S', from: 1, to: 2, n: 2 }] },
    // the garage: 2.6 × 5 m (a car and the tiller), eaves 2.7 m, its door to the street, tucked under the house's eaves to stay in the plot
    { seed: seed + 7, W: 2.6, D: 5, nx: 1, nz: 2, top: 2.7, rise: .5, eave: .3, over: .3, h0: .12, style: 'siding', metal: true, x: -3.95, z: -.5,
      sides: { S: ['shutter'], E: ['sheet', 'sheet'], N: ['sheet'], W: ['sheet', 'sheet'] } }];
}
function farm(seed, rise, extras, boardsHigh = false) {
  const wall = boardsHigh ? 'high' : 'half';
  return { seed, W: 11.6, D: 7.7, nx: 6, nz: 4, top: 3.95, rise, eave: 1.6, roof: 'irimoya', gableFrac: .42, style: 'minka',
    sides: { S: ['shoji', 'shoji', 'shoji', 'shoji', 'genkan', 'window'], E: [wall, 'window', wall, wall], N: ['window', wall, 'window', wall, 'window', wall], W: [wall, 'window', 'window', wall] },
    extras: [{ type: 'engawa', side: 'S', from: 0, to: 4, depth: 1.5, pitch: .3, y: 2.35 }, { type: 'step', side: 'S', from: 4, to: 5 },
      ...extras] };
}
export const PIECE_TYPES = Object.freeze(Object.keys(FORMS));
export const formCount = type => FORMS[type]?.length || 0;
// each form's wall system: frame (plaster or earth between the posts, a board band low), boards (clapboard or upright
// boards to the eaves), siding (no frame showing), any; snow: only where the deep snow lies (houses raised a floor)
const WALLS = {
  home: ['frame', 'frame', 'boards', 'frame', 'frame', 'boards', 'siding', 'frame', 'boards', 'frame', 'boards'],
  town: ['frame', 'boards', 'frame', 'boards', 'siding', 'frame', 'siding'],
  kura: ['any', 'any', 'any', 'any'], shed: ['any', 'any', 'any'], garden: ['any'], farm: ['any', 'any', 'any']
};
const SNOW_ONLY = { home: [8] }, SNOW_LIKES = { home: [8, 5, 4], town: [3], kura: [3] };
// a house's wall colour (houses.js houseLook name) → the wall system it is built with
const SYSTEM = { plaster: 'frame', earth: 'frame', cedar: 'boards', burnt: 'boards', grey: 'boards', mortar: 'siding' };

// one template per form, roof system (tile 0, steel 1), and two tone patterns of each, so neighbours of one form
// differ piece by piece. A farm's steel roof is the old thatch sheathed in steel (茅葺トタン覆い): a steep hip.
const SEEDS = 2, cache = new Map();
const specsOf = (type, form, seed) => [FORMS[type][form](seed)].flat();
// a form's specs as built: tone its pattern of tones, metal its roof in steel (the middle-distance house is pressed
// from the same specs: mid-houses.js)
// (12-09, b2-house) Light walls over deep wood (DESIGN.md: 「浅墙、深木」, 「深的只有瓦和杉」, deep wood only on small faces; the
// old house 上白下深木): a boarded house keeps its weatherboards on the ground floor up to the sill (half), the upper storey
// is plaster, and its glazed bays sit in plaster over a board band. The deep snow's houses (boards to the eaves against the
// drifts), the kura, the sheds and the sided houses are as they were. Both levels of detail are laid from these specs.
const LIGHTER = { board: 'half', sashBoard: 'sash' }, UPPER = { board: 'plaster', sashBoard: 'sash' };
function lighter(type, s) {
  if (type === 'kura' || type === 'shed' || s.snow || s.style === 'siding') return s;
  const map = (sides, to) => sides && Object.fromEntries(Object.entries(sides).map(([k, v]) => [k, Array.isArray(v) ? v.map(b => to[b] || b) : v]));
  return { ...s, sides: map(s.sides, LIGHTER), ...(s.upper ? { upper: map(s.upper, UPPER) } : {}) };
}
export function formSpecs(type, form, tone = 0, metal = 0) {
  return specsOf(type, form, 1000 + 97 * form + 31 * tone + type.length * 7).map(s => lighter(type, s)).map(s => {
    if (!metal) return s;
    if (type === 'farm') return { ...s, metal: true, roof: 'hip', rise: Math.min(4.3, s.rise + .45), extras: s.extras.filter(e => e.type !== 'louvre') };
    return { ...s, metal: true };
  });
}
export function pieceTemplate(type, form, tone = 0, metal = 0, separateRoofTiles = false, separateWallBoards = false) {
  const key = type + ':' + form + ':' + tone + ':' + (metal ? 1 : 0) + ':' + +separateRoofTiles + ':' + +separateWallBoards;
  if (cache.has(key)) return cache.get(key);
  const { template } = recordHouse(formSpecs(type, form, tone, metal), { separateRoofTiles, separateWallBoards });
  template.triangles = templateTriangles(template);
  cache.set(key, template); return template;
}
// whether a form's roof is always steel (a modern house, the raised snow house)
export const formMetal = (type, form) => !!specsOf(type, form, 0)[0].metal;
// The forms a house may take: those whose wall system suits its wall (look: houses.js houseLook name), and in the
// deep snow (snow: the house stands raised, settle.js it.sy) the snow country's forms more often.
export function formChoices(type, look, snow) {
  const n = formCount(type), all = [...Array(n).keys()].filter(f => snow || !SNOW_ONLY[type]?.includes(f));
  const want = SYSTEM[look], fit = all.filter(f => !want || WALLS[type]?.[f] === want || WALLS[type]?.[f] === 'any');
  return fit.length ? fit : all;
}
// which form a house takes: farms follow their yard (near-models.js FARMS, by the same number houses.js uses);
// the others by a number of their own among the forms that suit their wall
export function pickForm(type, it, spot, look, snow = false) {
  const n = formCount(type); if (!n) return null;
  if (type === 'farm') return Math.min(n - 1, Math.floor(spot(it, 1) * n));
  const list = formChoices(type, look, snow), likes = snow ? list.filter(f => SNOW_LIKES[type]?.includes(f)) : [];
  if (likes.length && spot(it, 12) < .55) return likes[Math.min(likes.length - 1, Math.floor(spot(it, 11) * likes.length))];
  if (!snow && SNOW_LIKES[type] && type === 'kura' && spot(it, 12) < .8) { const rest = list.filter(f => !SNOW_LIKES.kura.includes(f)); if (rest.length) return rest[Math.min(rest.length - 1, Math.floor(spot(it, 11) * rest.length))]; }
  if (type === 'town' && look === 'mortar') return spot(it, 11) < .35 ? 4 : 6; // (a shop now and then, not a street of them)
  return list[Math.min(list.length - 1, Math.floor(spot(it, 11) * list.length))];
}
export const toneOf = (it, spot) => Math.min(SEEDS - 1, Math.floor(spot(it, 13) * SEEDS));
export { G };

// Where a form's house stands in its plot (for the yard, piece-yard.js): its body's rectangle in the house frame
// (u; a form with a wing: the box round both), and its door: where it is and which way it faces.
const SIDE = { S: [-1, 1, 1, 0, 0, 1], E: [1, 1, 0, -1, 1, 0], N: [1, -1, -1, 0, 0, -1], W: [-1, -1, 0, 1, -1, 0] }; // corner (×hw, ×hd), along, out
export function placeOf(type, form) {
  const all = specsOf(type, form, 0).map(s => ({ x: 0, z: 0, rot: 0, eave: .9, ...s })), xs = [], zs = [];
  for (const B of all) { const c = Math.cos(B.rot), s = Math.sin(B.rot);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { xs.push(B.x + x * B.W / 2 * c + z * B.D / 2 * s); zs.push(B.z - x * B.W / 2 * s + z * B.D / 2 * c); } }
  const S = all[0], c = Math.cos(S.rot), s = Math.sin(S.rot);
  const turn = (x, z) => [S.x + x * c + z * s, S.z - x * s + z * c];
  const body = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  const step = (S.extras || []).find(e => e.type === 'step'), side = SIDE[step?.side || 'S'], len = side[2] ? S.W : S.D, bays = side[2] ? S.nx : S.nz;
  const t = step ? (step.from + step.to) / 2 * len / bays : len / 2;
  const [dx, dz] = turn(side[0] * S.W / 2 + side[2] * t, side[1] * S.D / 2 + side[3] * t), [ox, oz] = turn(side[4], side[5]);
  return { body, door: { x: dx, z: dz, out: [ox - S.x, oz - S.z] }, eave: S.eave };
}
