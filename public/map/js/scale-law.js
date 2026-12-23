// How big each kind of thing is drawn at each zoom level (the reasons and sources: docs/map-rules.md). One place, so that
// a station, a house and a landmark can be compared and tuned side by side.
// z is the zoom level: the camera's distance to the point it looks at, in map units.
// Sizes follow the zoom level alone. Panning and tilting never change a size.
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const smooth = (n, lo, hi) => { const t = clamp((n - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

// Houses, lowland trees and the traffic landmarks: icon-sized from afar, toward true size up close.
// A trial (issue #67, ?scale=fixed): one scale, as on a physical model. Houses and trees keep the size they have in the
// close view (FIXED_HOUSE, ten times true) at every zoom level, and no fewer, larger ones stand for a town or a wood:
// zooming out they only grow smaller on screen until the ground's own colour stands for them (show-law.js).
export const SCALE_TUNING = { even: new URLSearchParams(globalThis.location?.search || '').get('scale') === 'even',
  fixed: new URLSearchParams(globalThis.location?.search || '').get('scale') === 'fixed' };
export const FIXED_HOUSE = .2;
export const houseScale = z => SCALE_TUNING.fixed ? FIXED_HOUSE : clamp(Math.sqrt(z / 30), .2, 1);

// A comparison for review (?scale=even, or the switch in ?review=city): closer than EVEN_BELOW every kind of thing
// keeps the proportion to the houses that it had there, as if walking up to one model. Off, each kind keeps its
// own close-up curve.

export const EVEN_BELOW = 9;
const withHouses = law => z => SCALE_TUNING.even && z < EVEN_BELOW ? law(EVEN_BELOW) * houseScale(z) / houseScale(EVEN_BELOW) : law(z);

// Between the zoom levels where every house is drawn and where a town is one patch, a town is drawn as fewer, larger
// houses (typification): each kept house grows with the zoom level, so it stays about as large on screen as it was at
// HOUSES_FULL_WITHIN (10 px in a window 900 px tall), and one house in every houseTypify² is kept, so the roofs cover
// as much ground as before. Beyond HOUSE_TYPIFY_MAX the houses stop growing and soon give way to the patch.
export const HOUSES_FULL_WITHIN = 16, HOUSE_TYPIFY_MAX = 3;
export const houseTypify = z => SCALE_TUNING.fixed ? 1 : clamp(z / HOUSES_FULL_WITHIN, 1, HOUSE_TYPIFY_MAX);

// The mountain woods do the same (docs/map-rules.md): a tree is about .11 tall, which is 10 px at zoom level 17 in that
// window. Beyond it each kept tree grows with the zoom level and so stays that large on screen, up to TREE_TYPIFY_MAX.
export const TREES_FULL_WITHIN = 17, TREE_TYPIFY_MAX = 3;
export const treeTypify = z => SCALE_TUNING.fixed ? 1 : clamp(z / TREES_FULL_WITHIN, 1, TREE_TYPIFY_MAX);

// Stations, planes, ferries and the other traffic landmarks keep their size on screen through the middle distances.
export const stationScale = withHouses(z => clamp(z / 30, .25, 1));
// Two quantities. stationScale is Niigata Station, one of the city's three landmarks (city-landmark.js sets the tower's
// height from it): unchanged. lineStationScale is every other Shinkansen station, a thing on the line: with the line
// one house wide (RAILWAY_TO_HOUSES .25) a station at stationScale from 30 outward was a block eight times the line's
// width. The same close up (.25), it grows only to .55 by zoom level 55, so from the middle distances outward it is a
// little over half of stationScale and still the largest thing on the line.
export const lineStationScale = withHouses(z => clamp(z / 55, .25, .55));
export const trainScale = withHouses(z => clamp(z / 30, .12, 1));
export const networkTrainScale = z => clamp(z / 60, .12, .45); // never longer than a row of houses
// The Shinkansen is a thin line on the map from afar and a railway with trains only up close: its trains keep one
// proportion to the houses and are not drawn from afar; the line follows them, and from afar keeps a thin width on screen.
// (.55 until 2026-12-11: the embankment's top, .44 wide at scale 1, was then 2.3 houses wide at every zoom level inside
// 30 and the largest pale thing in the middle distances. At .25 the top is 1.06 houses wide and a car .82 of a house,
// in every view where the line follows its trains. Beyond zoom level 25 the far width (z / 110) is the wider of the
// two, so the line from afar is as it was from 60 outward and never thinner than about 5.6 px in a window 800 px tall.)
export const RAILWAY_TO_HOUSES = .25;
export const shinkansenScale = z => RAILWAY_TO_HOUSES * houseScale(z);
export const railScale = z => Math.max(shinkansenScale(z), z / 110);
export const CITY_RAIL_SCALE = .14; // (.30 with the trains at .55 of the houses: the same zoom level's width, about 9, at .25)
// inside Niigata city the railway keeps this one width at every zoom level
// A sea route is a line printed on the water, not a thing standing in the scene: its dashes (world.js, .2 wide) keep one
// width on screen at every zoom level, about 3 px in a window 800 px tall, thinner than a house from the middle
// distances inward. (They followed railScale: at zoom level 14 each dash was wider than a house, a row of white bricks.)
export const seaRouteScale = z => z / 92;
// The ferry also grows a little in the overview, like the place icons, so it is still seen at sea from afar.
export const ferryGrow = z => 1 + .9 * smooth(z, 50, 150);

// Lowland trees stand this much taller than the houses they shrink with. Clouds are a little bigger from afar.
export const LOWLAND_TREE_GROW = 1.4;
export const cloudScale = z => clamp(z / 60, .8, 1.2);

// Place models: zooming in may make a thing grow more slowly than real, never smaller on screen.
// Size ∝ z^0.7 does that (on screen it still grows as z^-0.3).
export const SPOT_POWER = .7;
export const spotGrow = z => Math.pow(z / 45, SPOT_POWER);
export const SPOT_GROW_MIN = .45;
export const SPOT_GROW_MAX = 1.8; // how big the models get from afar (was 2.2; user 2026-10-31)
// Only what a destination is known by grows from afar. Every other sight keeps to its own size at most, also while it
// is the open place and stays shown from afar: being less conspicuous is the whole difference between the two.
export const sightGrow = z => clamp(spotGrow(z), SPOT_GROW_MIN, 1);
// A sight rebuilt from the asset library (sight-fine.js) is built in metres. Its metre is the houses' own drawn metre
// (near-models.js: .01 map units at houseScale 1) at the zoom level where sightGrow leaves its floor (about 14.4),
// times FINE_SIGHT_LIFT, so the houses beside it are its ruler and it stands a little above them, to be found at a
// glance (the owner, 12-11: 「留一点放大」, about 1.5 to 2 times the houses between zoom 7 and 14, never back to
// covering half a village). Against the houses' scale it is LIFT at zoom 14.4 and farther out (both grow with the
// zoom level, the sight as z^.7 and the houses as z^.5), and nearer, where the houses go on shrinking toward true
// size while the sight keeps its size on the ground (never smaller on screen), LIFT × √(14.4 / z): with 1.4 that is
// 1.4 at zoom 14, 2.0 at 7, 2.4 at 5. The toy models stood at about five times.
export const HOUSE_METRE = .01, FINE_SIGHT_MATCH = 45 * Math.pow(SPOT_GROW_MIN, 1 / SPOT_POWER);
export const FINE_SIGHT_LIFT = 1.4; // (tried at 1.25, 1.4 and 1.6 on the same views at zoom 5, 7 and 14: docs/art-baseline/README.md)
export const fineSightMetre = () => HOUSE_METRE * clamp(Math.sqrt(FINE_SIGHT_MATCH / 30), .2, 1) * FINE_SIGHT_LIFT;
// Beyond where its close form has gone (sight-fine.js SIGHT_FINE.swap) a rebuilt place is a few plain blocks a third the
// height of the toy model it replaced, and was lost at zoom 22 and 30 (art review 12-11, far/). It grows a little more
// there, by as much as the promise above allows: with sightGrow's z^.7 the two together are z^1, so zooming in it holds
// its size on screen and never shrinks. 1.1 times at zoom 22, 1.21 at 30, 1.36 at 45, at most FINE_FAR_LIFT.
export const FINE_FAR_FROM = 16, FINE_FAR_POWER = .3, FINE_FAR_LIFT = 1.4;
export const fineFarLift = z => clamp(Math.pow(z / FINE_FAR_FROM, FINE_FAR_POWER), 1, FINE_FAR_LIFT);
export const citySpotGrow = withHouses(z => clamp(spotGrow(z), SPOT_GROW_MIN, .65));
// A place with its own close-up is at its real size from that close-up's distance inward, and grows the same way beyond.
export const areaLandmarkGrow = (z, near) => Math.pow(Math.max(near, z) / near, SPOT_POWER);
// Models inside the mountain pilot are smaller up close and full size again in the overview: 0 near, 1 far.
export const overviewWeight = z => smooth(z, 45, 80);

// A mountain attraction's main feature has reached its native size by 14.5.
export const siteEmphasis = (z, maximum = 3.15) => clamp(Math.pow(Math.max(0, z) / 14.5, SPOT_POWER), 1, maximum);

// The three Niigata city symbols: each in its own place up close, drawn as one group from afar, which then grows.
export const CITY_GROUP = Object.freeze({ unfoldDistance: 5.5, compactDistance: 19, growthPower: .46, maxGrowth: 2.05 });
export const cityGroupFold = z => smooth(Math.log(z), Math.log(CITY_GROUP.unfoldDistance), Math.log(CITY_GROUP.compactDistance));
export const cityGroupGrowth = z =>
  clamp(Math.pow(Math.max(CITY_GROUP.compactDistance, z) / CITY_GROUP.compactDistance, CITY_GROUP.growthPower), 1, CITY_GROUP.maxGrowth);

// Close city view: a roof, a tree and a landmark settle into one stable set of proportions.
// near is 0 from the middle distances outward and 1 at the closest city view; tilting changes nothing.
export const closeViewWeight = z => 1 - smooth(Math.log(Math.max(.05, z)), Math.log(2.2), Math.log(9));
export function closeViewProportions(near) {
  return { houseScaleY: 1 + .08 * near, treeScale: 1 - .30 * near, landmarkScale: SCALE_TUNING.even ? 1 : 1 - .38 * near };
}
