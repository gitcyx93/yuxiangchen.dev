// The grass carpet's numbers (ground.js re-exports them as GRASS_CARPET). Kept in a file that imports nothing, so the
// ground's WebGPU nodes (grass-carpet-nodes.js) and the close-up tufts can read them without pulling in the scene.
// The model's open ground as a grass carpet (ground.js at nearGrass, grass-carpet-nodes.js on WebGPU). drift: how many
// broad colour drifts to a map unit (two sizes); deep / dry: what the grass colour is multiplied by in the lush and in
// the sun-bleached drifts; tuft: a tuft's size in map units and how much lighter or darker one is; blade: the
// pixel-sized speckle, and the pixel sizes (map units) between which it fades out, so from afar the land is one quiet
// colour. ?grass=0 to compare. village…: close up (a pixel smaller than villageNear, map units) a village's ground goes
// this far toward earth and grass. (WebGL reads drift … bladeGone; WebGPU reads blade, bladeGone and the rest below.)
export const GRASS_CARPET = Object.freeze({ village: .7, villageNear: [.0006, .0022], villageEarth: [.2, .15, .09], villageGrass: [.2, .26, .09], drift: [2.3, 6.1], deep: [.8, .9, .78], dry: [1.2, 1.1, .74], tuft: .006, tuftLight: .5, blade: .28, bladeGone: [.003, .012],
  // ---- the WebGPU carpet (grass-carpet-nodes.js, 12-09). Lengths in the model's metres: one is `metre` map units, the
  // same metre the close-up grass and houses are built in (near-models.js U). Where each number comes from: the art
  // lab's README「对地图有用的结论」§1 (marked 原 there) unless said otherwise.
  metre: .01,
  // the grass's own colour (linear), before the light: the lab's leaf albedo (0.100, 0.153, 0.038) 原, times the
  // library's gain of 2 for the map's dimmer sun (docs/art-baseline「光不能只换太阳」, js/scenes/hoshitoge.js LIBRARY_GAIN).
  // Summer is exactly that; spring a little fresher and autumn toward straw are our own (编), as the design gives no grass colour.
  albedo: { spring: [.21, .33, .085], summer: [.2, .306, .076], autumn: [.3, .27, .1] },
  // one shared colour over the land, not a random one per tuft: broad patches about 128 m across (the lab's 512² world
  // tint over ~128 m 原) and a second, smaller drift (40 m, 编); `deep` is the lush, darker green, `dry` the sun-bleached olive
  patch: [128, 40], deep: [.72, .86, .74], dry: [1.12, 1.06, .8],
  // clumps: 1.0–2.8 m across 原, height factor 0.70–1.86 times a random number squared 原 (most short, few tall), one per
  // cell of `cell` m (编: ~0.5 clumps/m², the lab's spring core is 0.70/m² 测, with our wider clumps overlapping)
  clump: { cell: 1.45, size: [1, 2.8], height: [.7, 1.86] },
  // how a clump is coloured by its height: the floor between clumps (deep shade-green earth), the root and the lit tip
  // (lighter, toward yellow: the reference's tips catch the light). Our own numbers (编), checked on screen.
  floor: [.5, .56, .44], root: .74, tip: [1.2, 1.13, .78],
  // clumps show once a cell is this many pixels across; the pixel-sized speckle (blade above) carries the far view
  clumpShow: [2.5, 7],
  // where grass gives way (the lab: path middles and banks lose the grass, road and house edges press it low, separately 原):
  // the trodden earth beside a road, the short verge, the gravel yard round a house (design #CFC8BA), in metres
  wear: { earth: [.25, .9], verge: 4.5, houseVerge: 3.5, yard: 1.6, gravel: [0xcf, 0xc8, 0xba], soil: [0xb8, 0xa8, 0x8a] } });
