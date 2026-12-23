// The air of each season: the sky's light on the land, the clouds, the low mist. (The rivers' and lakes' tone by season
// is greens.js GREENS.water, with the summer line's switch.) One table, no imports, so a test can read it.
// Every row is in the seasons' own order (season-transition.js SEASON_KEYS): spring, summer, autumn, winter, and is
// blended by the season's weights like every other colour (season-blend.js), so a change of season eases through it.
//
// Until 12-15 these had two settings, winter and the rest of the year: spring, summer and autumn shared one sky light,
// one white cloud and one mist. Summer keeps exactly what the three shared, winter exactly what it had. Spring and
// autumn are small steps from summer (each within 15% of summer's value, as the light works it out), after
// Niigata's own year:
//   spring: haze in the air (snowmelt, flooded paddies, dust from the continent): a paler, fuller sky light, a cooler
//           and paler bounce off the wet plain, more of the low mist and less of its warmth, clouds a step toward grey
//   autumn: dry, clear air after the typhoons: a little less sky light and a warmer one (the shade a step crisper), a
//           warm bounce off the ripe plain, less mist and further off, thin bright clouds
// NOT YET SEEN: spring's and autumn's numbers were reasoned out from summer's, with no picture to check them against.
// They are for an eye to correct; summer and winter are the numbers the map already had.
export const SEASON_AIR = Object.freeze({
  // the hemisphere light (seasons.js fills daytime.js DAY_BASE with these; the hour tints them, and they are the day's:
  // toward dusk and at night the hour's own colours take over): the sky's colour, and the colour the land throws back up.
  // (The model art greys the bounce by day, art.js MODEL_LIGHT.shade.bounce: there only how light it is arrives, so
  // spring's is also a step lighter, the wet plain mirroring the sky; its hue shows in the other arts and at twilight.)
  skyLight: Object.freeze([0xe1edff, 0xdbeaff, 0xdbe7f8, 0xc4d8ff]),
  bounce: Object.freeze([0x909f7f, 0x8c9a78, 0x949872, 0x9fb4d0]),
  // the drifting clouds (clouds.js): their colour, and their own glow against the rest of the year's (a thin cloud
  // lets more light through its underside: white cannot be made whiter, so autumn's brightness is here)
  cloud: Object.freeze([0xf5f8fc, 0xffffff, 0xfffdf8, 0xe6ebf0]),
  cloudGlow: Object.freeze([1, 1, 1.12, 1]),
  // the model's low mist (haze-nodes.js MIST; daytime.js sets it; the measurements behind summer's and winter's numbers
  // are told there). amount: how much at most. start: × the far air's near, where it comes in (under 1: nearer).
  // warm: what the sunlit land's light does to its colour, [r, g, b] (white: not warmed, as in winter).
  mist: Object.freeze({
    amount: Object.freeze([.25, .22, .19, .55]),
    start: Object.freeze([.95, 1, 1.05, .55]),
    warm: Object.freeze([[1, .98, .93], [1, .97, .9], [1, .96, .87], [1, 1, 1]].map(Object.freeze)) })
});

// a number by season, mixed by the season's weights (season-blend.js seasonWeights, landWeights)
export function seasonAmount(values, weights) {
  let v = 0;
  for (let i = 0; i < 4; i++) v += values[i] * weights[i];
  return v;
}
// a row of numbers by season (rows[season][n]), mixed the same way into `out`
export function seasonRow(rows, weights, out = []) {
  for (let n = 0; n < rows[0].length; n++) {
    let v = 0;
    for (let i = 0; i < 4; i++) v += rows[i][n] * weights[i];
    out[n] = v;
  }
  return out;
}
