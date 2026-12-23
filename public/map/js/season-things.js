// The season's things with a shape (redesign 12-12, seasons line; ?seasonthings=0 for the map without them).
// User 12-11: 「目前的四季几乎只改了颜色」; the summer line's first round gave the seasons colours of their own (the last
// snow, the wind in the rice, the harvest, the levees' rape blossom and pampas) and nothing with a shape: the asset
// library's things could only stand in the registered close-up scenes. This is how they are spread over the whole map.
//
// ONE ROW A THING. A row says what it is, which season it belongs to, where it stands (a rule on the map's own data,
// below), how many, and how it is drawn at each distance. Adding a thing is adding a row (and, for a new kind of place,
// a rule in season-things-layer.js PLACES). Every thing has three forms, one after the other, never two at once:
//   near  the asset library's own model (js/assets/), built square by square round where the camera looks, while the
//         camera is nearer than `near.swap` (the rebuilt places' own swap distance, sight-fine.js SIGHT_FINE: the
//         library's trees are some 8 px tall there and read as trees, not specks);
//   mid   one plain shape a thing in the near model's own colour (a crown, a parasol's dome), typified as the map's woods
//         are (docs/map-rules.md §5; scale-law.js treeTypify): from `mid.full` out each kept shape grows with the
//         distance so it stays `mid.pixels` tall on screen, up to `mid.grow` times its size, and of the shapes one in
//         grow^`mid.thin` is kept (thin 1 for a row: the row stays as long and as unbroken; 2 for a scatter: the same
//         ground covered). Which are kept is fixed (each has a lot), so those kept farther are among those kept nearer.
//         Drawn out to `mid.within` (camera distance), round where the camera looks as the houses are (details.js tiles);
//   far   beyond `mid.within`, the ground's own season colours stand for them (season-life.js riverside's belt and
//         greens.js), as they did: nothing new is painted on the ground (12-12: a picture of the things on the ground,
//         tried first, took the ground's shader past WebGPU's 16 textures a stage). `mid.within` is set past the
//         opening view (camera distance 83), so a row of cherries is a dotted pink line there.
// Out of season a thing is not there at any distance (the season's weight, season-blend.js landWeights, fades it).
// mid.tone: the mid shape's colour against the near model's, its saturation (`tone` times as far from its own grey): a
// lit cherry in flower is all but white, and from 14 out a row of white dots read as the woods' wild cherry (12-12)
// A row's own near.swap, where it has one, stands for the table's (the persimmon). kind 'field' is a thing that is a
// piece of ground and not a point (the sunflowers): its own two forms, laid by the same layer.
// Budget: `cap` things on the map at most; near.live squares built at once.
// Numbers: by eye on the whole-page picture (shot-live.sh, time 14), 编, unless a reason is given.
import { ART } from './art.js';
import { SEASON_LIFE } from './season-life.js';
const ask = new URLSearchParams(globalThis.location?.search || '').get('seasonthings');
// The cherries' mid form, both rows (midview 12-13; the owner of the round before, 12-13: 「樱花太难看了」). It was a
// faceted pink ball (an icosahedron, flat-lit) with no stem, saturated 2.2 times (tone) to a hot pink [1.24, .51, .60],
// one a water cell (.036) apart and .08 wide: two bands of beads along every river. Now:
//   shape 'crowned' (season-things-layer.js): a low crown lit as one mass on a short dark stem on the ground;
//     crown: half-width r over all, its lobes; stem: radius r, height h (all of the tree's height). A somei-yoshino
//     is wider than it is tall, the crown from a third of the height up.
//   tone 1.8, light .72: the pink kept and the lightness brought down. At 2.2 the colour was over 1 in red (linear) and
//     the sun washed the crowns to a pinkish white (the before shot at 14, Niigata: white puffs over the fields), so the
//     saturation was there but not seen; a step darker, the sun lifts it to a clear pale pink and no further
//   apart .055, size 1, vary .22 (fix round 12-13; the coordinator on the first round's picture, Nagaoka 9 and 14:
//     「矫枉过正……一串稀稀拉拉的小粉珠子，比路还细」: a crown .06 wide and those kept .1 apart or more): of a row the
//     trees kept are no nearer than `apart` (evenly, the same ones at every distance). The rows as planted are uneven
//     (a tree a water cell, .036, where the band takes the cell, and stretches left out), so those kept stand .055 to
//     some .12 apart (.075 on the first try of this round still left three crowns' ground between two: looked at). A
//     crown is some .085 wide (size 1, a 7.5 m tree, the lobes 1.15 of its height across) and a fifth bigger or smaller
//     by its lot (vary), so neighbours touch or leave a little ground between them: a row of trees one can count that
//     is still one pale pink line. At 9 a tree is some 11 px tall; from 11 out it is kept 9 px tall (pixels; 7 left
//     the rows too faint at 14: looked at), a fifth of them given up at 14 for it
//   crown.lobes: the crown as three round masses run together, uneven (season-things-layer.js crowned)
//   (编, from the code's numbers; looked at on the whole-page picture, Nagaoka 9 and 14)
const SAKURA_MID = Object.freeze({ pixels: 9, full: 0, grow: 2.8, thin: 1, size: 1, vary: .22, tone: 1.8, light: .72, within: 105, shape: 'crowned', apart: .055,
  crown: { r: .58, lobes: [[0, .68, 0, .40, .31], [.30, .58, .08, .28, .21], [-.27, .62, -.13, .31, .24]] }, stem: { r: .045, h: .5 }, wood: .5 });
// season: which of season-blend.js SEASON_KEYS (spring 0, summer 1, autumn 2, winter 3)
export const THING_SEASON = Object.freeze({ spring: 0, summer: 1, autumn: 2, winter: 3 });
export const SEASON_THINGS = Object.freeze({ on: ask != null ? ask !== '0' : ART.model && SEASON_LIFE.on,
  // the close form's squares: cell (map units) a side; live: squares built at once; reach: how far round the point looked
  // at, against the camera's distance (the screen at camera distance d is some 1.1 d wide); swap: the camera distance at
  // which the close form takes over from the mid one, a cut (as sight-fine.js SIGHT_FINE.swap). Not the rebuilt places'
  // 14: there a library tree is some 8 px tall and, lit, a cherry in flower is all but white, so a levee's row read
  // as the woods' wild cherry; the mid crowns (tone below) carry the season's colour to 8, where a tree is some 14 px.
  // Cost (12-12, autumn, distance 5, 50 persimmons in 20 squares): 630 thousand triangles held, some 50 thousand drawn
  // a frame (the library's own near/far choice, parts/woodland-lod.js, skips the near leaves and wood at this size).
  // reveal: squares turned to the close form in one frame, the nearest first (r2 12-12: autumn, Yahiko, 3.5, sixteen
  // squares of persimmons shown in one frame held the map 0.6 … 1.9 s; every mesh is set up for the screen in the frame
  // it first draws, a few milliseconds each and its sun's pass again, so they come in over a few frames, the mid shape
  // standing till then; a square is some ten meshes, two variants of five parts).
  near: { cell: .6, live: 20, reach: .9, swap: 8, reveal: 1 },
  things: [
    // SPRING. Cherries on the big rivers' levees (堤の桜並木): the Shinano's and the Agano's levees and their tributaries'
    // have rows of somei-yoshino, often over the rape blossom (桜と菜の花, the riverside belt's own yellow). Where: the
    // riverside belt's own judgement (season-life.js riverside: by a river whose half-width in the water map is
    // `trunk[1]` cells or more, not a lake; the belt is strong to some 2 cells out from the water's edge, where the
    // stored width fades), the row along it where the levee stands (`band`, cells out from the edge), in stretches (a
    // noise `stretch` map units across, planted above `cover`: not every levee has its row).
    // The tree: the asset library's cherry (flora/tree-grove.js, kind sakura: the one the Kajikawa and Murakatsu rows
    // and the Takada and Yukyuzan places use), 6.5–8.5 m [the rows' own heights, details.js ROW].
    { id: 'sakura', name: '堤岸的樱', season: 'spring', kind: 'tree', grove: 'sakura', height: [6.5, 8.5],
      place: { rule: 'levee', band: [1.3, 2.1], wide: SEASON_LIFE.riverside.trunk[1], step: 1, stretch: 2.2, cover: .3 }, cap: 7000,
      mid: SAKURA_MID },
    // SPRING. Cherries on the small levees by the fields (r2 12-12): the plain's smaller rivers and its channels have a
    // tree or a short row here and there on the bank between the water and the paddies (a village planted them, a school
    // stood by it), so in spring at 14 the plain is not two rivers of pink and the rest green. The same tree; fewer: the
    // rule `brook` (season-things-layer.js PLACES): running water whose half-width is `wide` cells (the big rivers' rows
    // above take from `trunk[1]` up), its far side `field` cells out paddy or dry field, the tree `band` cells out from
    // the drawn edge (inside the water map's 0.6-cell keep-off the bank is the water's own), every `step`th cell along (1: a stretch is a short row),
    // in stretches a `stretch` map units noise breaks (`cover`: share left out). Budget: `cap`.
    { id: 'sakura-brook', name: '田边小河堤的樱', season: 'spring', kind: 'tree', grove: 'sakura', height: [5.5, 7.5],
      place: { rule: 'brook', wide: [0, SEASON_LIFE.riverside.trunk[1]], field: 2.5, band: [.7, 1.3], step: 1, stretch: 1.6, cover: .74 }, cap: 2500,
      mid: SAKURA_MID },
    // AUTUMN. Persimmons at the village's edge (柿の木): one here and there by a farmhouse's yard where the village meets
    // its paddies, orange with fruit, its leaves half fallen (the library's kaki: flora/trees.js, 61 % of its leaves in
    // autumn, the fruit shown). Where: the village plots laid by settle.js (VILLAGE_PLAN.plots, not a town's), at the
    // corner of a plot whose outside, `out` metres on, is not built land: the village's edge. share: of such plots.
    // Its mid form (fix round 12-12; the first was a crown in the leaves' and the fruit's colours mixed half and half, an
    // orange-brown dot that autumn's warm plain swallowed at 14): what makes a persimmon in late autumn is 「叶子落了、枝上
    // 挂着亮橙的果」, so the mid shape is that and not a crown: a dark stem and limbs (`wood`: the library's bark, this
    // much of its lightness, darker than the trees round it), `fruit.count` fruit on them in the library's own persimmon
    // colour unmixed, each `fruit.size` of the tree's height across (a real fruit is 7 cm on a 6 m tree, a ninetieth;
    // drawn more than a quarter, typified as map-rules §5 has it: at .2 a fruit was two pixels at 14 and the tree a pale
    // speckle weaker than the crown it replaced; at .28 the fruit touch and the tree is an orange cluster on dark wood),
    // `tone` their saturation as the first round's, and `leaves` tufts of the turned leaves left on it. pixels 12 (a
    // crown was 6) and thin .8 (was 2): larger, and seven in ten kept at 14, still one here and there at a village's
    // edge and no more trees than were placed (911 on the map), not an orange wood.
    // near.swap 3.5 (the table's is 8): at 5 the library's tree is 20 px tall and its fruit a quarter of a pixel, so it
    // read as an orange-brown crown, not as a tree in fruit; the typified form carries on to 3.5.
    { id: 'kaki', name: '村边的柿', season: 'autumn', kind: 'tree', grove: 'kaki', height: [5, 7],
      place: { rule: 'villageEdge', share: .7, out: 30, inset: 4 }, cap: 6000, near: { swap: 3.5 },
      mid: { pixels: 12, full: 0, grow: 2.8, thin: .8, size: 1.3, tone: 1.25, within: 105, shape: 'fruiting', wood: .5, fruit: { count: 8, size: .28 }, leaves: 2 } },
    // SUMMER. The bathing beaches' parasols (海水浴場, data/beaches.json): close up shore.js's own parasols, towels and
    // buoys (show-law.js WITHIN.beach); this row is their mid form only: a parasol's coloured dome, typified.
    // (fix round 12-12) from: 9, was 20: between 9 and 22 only shore.js's own parasols stood, 5 px across at 14, and a
    // beach did not read as one. Now from 9 out a beach keeps a few of its parasols drawn large (pixels 13: a dome some
    // 15 px across at 14), each over one of shore.js's own, which it covers. apart: no two kept nearer than this.
    { id: 'parasol', name: '海水浴场的伞', season: 'summer', kind: 'parasol', place: { rule: 'beach', apart: .09 }, cap: 2000,
      mid: { pixels: 13, full: 0, grow: 5, thin: .6, size: 1, within: 105, from: 9 } },
    // SUMMER. A field of sunflowers (ひまわり畑; user 12-12). Niigata's are a few sightseeing fields, not a crop of the
    // plain, so: `sites`, each a real field's name and where it is (lon, lat: OUR ESTIMATE from memory of the map, good
    // to a kilometre or so, not surveyed), and at each the map's own dry field plots nearest it (fields.js lays the
    // land-use map's other farmland as dry fields: furrowed earth close up, no rice, no water) within `reach` map units,
    // up to `plots` of them and `area` (map units squared) in all: few and in one piece. The plots are not the real
    // field's outline. A dry plot stays what it is in the other seasons: tilled earth with seedlings in spring, the cut
    // stalks' stubs in autumn, snow in winter. So the field is the same plot from every distance and nothing turns back
    // into rice close up.
    // Its forms: near, the library's sunflower-field (js/assets/flora/sunflower.js) on the plots, rows `plant.row` m
    // apart, heads turned `plant.facing` (a field in flower faces east; 115° is east a little south, so the map's usual
    // view from the south sees the faces: 编); mid, the same rows as plain strips, yellow on top and leaf green down the
    // sides (`cover` of the row's pitch wide; `top`: the tops' yellow against a head's own, `leaf` of the leaves' green
    // mixed in), the whole field grown with the distance so the side of a square of its area stays `pixels` on screen,
    // up to `grow` times: a bright yellow block. `low`: the strips' height in spring and autumn against summer's.
    // (r2 12-12, the user's 「颜色偏暗土黄，像熟稻；面积偏小」.) The plots: `reach`, and of the dry plots within it the
    // field's heart is the one with the most dry land within `cluster` (the map has 449 dry plots in all, a few hundred
    // square metres each; at 上堰潟 twelve within a kilometre, .11 of ground). Its size on screen: grown by its area, not
    // its scattered beds' reach, from 50 px a side at 14 (1.5 times there at 上堰潟) to `grow` 4 at 45, where the beds
    // stand apart as a few yellow patches. The near form typified (map-rules §5: fewer, larger): a sunflower's head is
    // some .15 m; at 5 a metre is under 3 px, so a life-size head is half a pixel and the field read as an ochre grain
    // (first round). Heads `plant.head` 1.1 m (some 6 px across at 5, their dark discs 2 to 3 px), plants 2.4 m, rows
    // 2.8 m apart and a plant every 2.4 m, so the rows stand apart with the soil between them. The yellow: the heads'
    // own (look.js sunflowerRay, made clearer and lighter, r2), the mid tops `top` .7 of it with `leaf` .08 of green:
    // first round's .45 and .12 made an ochre that, beside the plain's summer green, read as ripening rice.
    { id: 'sunflower', name: '向日葵田', season: 'summer', kind: 'field', asset: 'sunflower-field',
      place: { rule: 'dryField', reach: 1, cluster: .3, plots: 16, area: .3, inset: .01,
        sites: [{ name: '津南ひまわり広場', at: [138.6386, 36.9966] }, { name: '上堰潟公園', at: [138.862, 37.778] }] },
      plant: { row: 2.8, along: 2.4, height: 2.4, head: 1.1, facing: 115, lift: 55 }, cap: 9000,
      mid: { pixels: 50, grow: 4, within: 105, cover: .95, top: .7, leaf: .08, low: { spring: .16, autumn: .14 } } },
  ] });
