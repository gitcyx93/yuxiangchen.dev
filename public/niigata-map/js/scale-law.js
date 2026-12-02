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
export const trainScale = withHouses(z => clamp(z / 30, .12, 1));
export const networkTrainScale = z => clamp(z / 60, .12, .45); // never longer than a row of houses
// The Shinkansen is a thin line on the map from afar and a railway with trains only up close: its trains keep one
// proportion to the houses and are not drawn from afar; the line follows them, and from afar keeps a thin width on screen.
export const RAILWAY_TO_HOUSES = .55;
export const shinkansenScale = z => RAILWAY_TO_HOUSES * houseScale(z);
export const railScale = z => Math.max(shinkansenScale(z), z / 110);
export const CITY_RAIL_SCALE = .30; // inside Niigata city the railway keeps this one width at every zoom level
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
