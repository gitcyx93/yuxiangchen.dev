// The map's own short sounds: the time dial's four times, and now and then something from the land in view, by season.
// Which one and when; js/sound.js plays them (assets/sound/map, two takes each).
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export const TIME_CUES = ['morning', 'day', 'dusk', 'night'];
const LANDS = ['forest', 'field', 'town'];
// no crickets in the snow: a winter night has an owl
export const timeCue = (part, season) => part === 'night' && season === 'winter' ? 'night_winter' : part;
// cicadas, the bush warbler and sparrows are asleep: after dark their land has the night's crickets instead
const DAY_ONLY = ['forest_spring', 'forest_summer', 'town_spring'];
export const CUES = [...TIME_CUES, 'night_winter', ...SEASONS.flatMap(season => LANDS.map(kind => `${kind}_${season}`))];

// Picked in proportion to how much of the view each kind of land fills; a sliver, or a kind with
// less than a third of the largest one's share, is not heard.
export function landscapeCue(view, season, random = Math.random, period = 'day') {
  if (!SEASONS.includes(season)) return null;
  const least = Math.max(.045, ...LANDS.map(kind => (view[kind] || 0) / 3));
  const choices = []; let total = 0;
  for (const kind of LANDS) if (view[kind] >= least) choices.push({ id: `${kind}_${season}`, kind, upTo: total += view[kind] });
  const point = random() * total;
  const cue = choices.find(row => point < row.upTo) ?? null;
  if (cue && period === 'night' && DAY_ONLY.includes(cue.id)) cue.id = 'night';
  return cue;
}

// Heard close up only, fading to nothing at 32. `now` is the audio clock, which stops with the tab, so nothing missed
// is caught up. Long, uneven rests, so it never becomes a beat.
export const landscapeGain = dist => { const t = Math.min(1, Math.max(0, (dist - 14) / 18)); return 1 - t * t * (3 - 2 * t); };
export function landscapeClock(random = Math.random) {
  let next = 3;
  return (now, dist, view, season, period) => {
    if (now < next || landscapeGain(dist) < .05) return null;
    const cue = landscapeCue(view, season, random, period);
    next = now + (cue ? 18 + random() * 14 : 1); // a take lasts 3 to 10 s
    return cue;
  };
}
