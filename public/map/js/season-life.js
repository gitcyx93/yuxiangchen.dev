// What belongs to one season only (art-review 12-11, summer line; ?seasonlife=0 for the map without it).
// User 12-11: 「目前的四季几乎只改了颜色……另外三个季节完全没优化」; the far review: summer and autumn had nothing from
// afar that was theirs alone, spring only its snow caps and flooded paddies. One table for Three's nodes
// (season-life-nodes.js) and for the plain JavaScript that lays the near view's plants (near-fields.js); the native
// layers do not draw fields or terrain at present and read this table when they do. Winter is the winter line's.
// All numbers ours, by eye on the whole-page picture, 编.
import { ART } from './art.js';
const ask = new URLSearchParams(globalThis.location?.search || '').get('seasonlife');
export const SEASON_LIFE = Object.freeze({ on: ask != null ? ask !== '0' : ART.model,
  // AUTUMN, the harvest under way: the plain is reaped district by district, not one paddy in five everywhere. A
  // paddy is reaped early when its own number (fields.js; field-detail-nodes.js TOWN.fallow … TOWN.cut, .18 of them)
  // is under a limit; here the limit moves between `share` over the land in broad districts (`wave`: x and z
  // frequencies and phases of an analytic field, a district some 8 km across), so whole districts stand in stubble
  // with their rice racks (near-fields.js) while the next still stand in gold. The same limit in the near view's
  // plants, the fine paint and the far colour, so a paddy is the same paddy at every distance.
  harvest: { share: [0, .9], wave: [1.15, 1.3, .9, .7],
    // the stubble's colour from afar in a reaped district (greens.js stubble was a straw close to the standing gold: a
    // reaped district did not read): paler and greyer, the cut straw bleached (user 11-01: brown stubble read as dull)
    stubble: [.66, .62, .5],
    // a reaped paddy's ground close up (field-detail-nodes.js paddyGround). dry: how far its autumn pools are gone;
    // colour, share: the straw-strewn earth, a pale yellow-grey with no blue, and how far the ground goes to it
    ground: { dry: 1, colour: [.4, .35, .22], share: .6 } },
  // SUMMER (and the rice still standing in autumn), the wind in the rice: the gusts that bend the near view's plants
  // (field-detail-nodes.js fieldWind, the map's own wind) run over the paddies as bands of light and dark, a field
  // turning its leaves' pale undersides as a gust passes. range: whole within the first distance from the camera, gone
  // by the second (beyond it a band is a few pixels and would only shimmer). autumn: its share on standing ripe rice.
  // calm: the bands' strength in no wind (the summer's wind is light; the bands are the season's, not the weather's)
  // band: the gusts' two frequencies along the wind (per map unit) and how fast they travel (fieldWind's own 9 and 23
  // gave bands a paddy wide: on the map they read as nothing)
  swell: { range: [40, 70], light: [1.5, 1.4, .82], dark: [.66, .78, 1], autumn: .7, calm: 1, band: [4.5, 12, .5] },
  // SPRING and AUTUMN, the big rivers' banks: along a river's levees and flats a belt that is the season's — rape
  // blossom in spring (the Shinano's and the Agano's levees are yellow with it in April), pampas grass in autumn, its
  // plumes silver-white against the gold plain; in summer the belt is the bank's own green. The ground's own colour at
  // every distance (close up the drifts' grain shows), no models. reach: the belt's width from the water's edge, in
  // the water map's 100 m cells; trunk: only rivers this wide (cells), in by the second; cover: the threshold's two
  // ends on a noise of `grain` (map units) that breaks the belt into drifts; fine: [size, depth] of the speckle inside
  // a drift; far: gone between these camera distances (beyond, the belt is a pixel or two)
  riverside: { reach: 3.2, trunk: [1.2, 2.6], cover: [.36, .56], grain: .12, fine: [.012, .3], far: [45, 65],
    spring: { colour: [.8, .66, .1], share: .85 }, autumn: { colour: [.74, .7, .6], share: .8 } },
  // SPRING, the snow's shapes (雪形): above the snow line the last snow lies in the gullies and on the slopes turned
  // from the sun, and has gone from the ridges and the sunny faces, so the caps end in fingers and not along a contour.
  // reach: how far above the season's snow line the shapes run (map units) before the snow is whole; gully, north: how
  // much a gully and a north face hold; grain: [size, share] of a noise that breaks the edge; at: the threshold's two ends.
  snowShape: { reach: 1.1, gully: .62, north: .38, grain: [.3, .16], at: [.38, .6] } });
// 0 … 1 over the land, the same in JavaScript and in the nodes: how far a district's harvest has got
export const harvestFront = (x, z) => { const W = SEASON_LIFE.harvest.wave, s = .5 + .5 * Math.sin(x * W[0] + W[1]) * Math.sin(z * W[2] + W[3]); return s * s * (3 - 2 * s); };
// the limit on a paddy's own number under which it is reaped early (`fallow`, `cut`: TOWN's, the map without this)
export const cutLimit = (x, z, fallow, cut) => { if (!SEASON_LIFE.on) return cut; const S = SEASON_LIFE.harvest.share; return fallow + S[0] + (S[1] - S[0]) * harvestFront(x, z); };
