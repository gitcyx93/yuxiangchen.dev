// How things change over time: how long, how fast, with which ease. One place, beside js/scale-law.js (how big) and
// js/show-law.js (what is drawn, in which form). The reasons are in docs/map-rules.md.
// Every change runs on the clock, in seconds, never by counting frames: a slow device draws fewer frames of a change,
// it does not take longer over it. Each thing keeps its own numbers here; two things share a number only where they
// are meant to change alike.
import { smooth } from './scale-law.js';

// ---------- the clock ----------
// speed: how fast the map's time runs against real time. 1 is normal; ?motion=0.2 (or niigataMap.motion(0.2) in the
// console) slows every change to a fifth for looking at it, 0 stops it.
const asked = parseFloat(new URLSearchParams(globalThis.location?.search || '').get('motion'));
export const MOTION = { speed: Number.isFinite(asked) && asked >= 0 ? Math.min(asked, 4) : 1 };
// The system's "reduce motion" setting: a change that would travel or fly jumps to its end instead.
export const reducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// ---------- what is moving now ----------
// Each change says so while it runs, once a frame (main.js starts the frame); the settings panel lists them (ui.js).
// progress: 0..1 along, or null where many things of a kind move at once and only their number means something.
const moving = new Map(); let motionFrameNumber = 0;
export const motionFrame = () => { motionFrameNumber++; };
export function nowMoving(name, progress = null) {
  const m = moving.get(name);
  if (m && m.frame === motionFrameNumber) { m.count++; if (progress !== null && m.progress !== null) m.progress = Math.min(m.progress, progress); }
  else moving.set(name, { frame: motionFrameNumber, count: 1, progress });
}
export const movingNow = () => [...moving].filter(([, m]) => m.frame === motionFrameNumber).map(([name, m]) => ({ name, count: m.count, progress: m.progress }));

// ---------- the two ways a value follows its goal ----------
// At a steady speed (per second), to arrive exactly: fades. `rise` on the way up, `fall` on the way down.
export function toward(value, goal, dt, rise, fall = rise) {
  if (value === goal) return value;
  nowMoving('fade');
  return value < goal ? Math.min(goal, value + dt * rise) : Math.max(goal, value - dt * fall);
}
// Fast at first and ever slower (rate per second): the share of the way left to cover in this step. The same path on
// screen at any frame rate, which `dt * rate` alone is not.
export const easeStep = (dt, rate) => 1 - Math.exp(-Math.max(0, dt) * rate);

// ---------- appearing and disappearing in place (fade.js) ----------
// Per second, the same coming and going (user 11-11): a fade of two thirds of a second. For what does not rise out of
// the ground (STAGE_ENTRY below): houses and trees by the tile, the small landmarks, lighthouses, cranes and piers.
export const FADE = 1.5;

// ---------- following (rates per second, for easeStep) ----------
export const FOLLOW = Object.freeze({
  mountainHeight: 5,       // mountains flatten from afar (world.js)
  mountainSeeThrough: 6,   // a mountain in front of the selected place turns see-through (world.js)
  soundView: 2             // the sound beds follow what is in view (sound.js)
});

// ---------- changing arrangement ----------
// How a thing moves from one arrangement to another (docs/map-rules.md): started once, never tied to the zoom while
// it runs; each thing stays the same thing and hops to its new place in an arc, all together (user 11-10), turning and
// resizing in the air. seconds: one hop; stagger: the wait before the next thing starts, for a change that wants one;
// lift: the arc's height as a share of the distance hopped; stretch: how much taller it is drawn at the top of the arc.
export const STAGE_CHANGE = Object.freeze({ seconds: .4, stagger: 0, lift: .3, stretch: .1 });
// Where thing number `index` of `count` is in its own hop (0 at the old place, 1 at the new) when the whole change is
// `progress` (0..1) along; eased so it leaves and lands gently.
export function hopProgress(progress, index, count) {
  const total = STAGE_CHANGE.seconds + STAGE_CHANGE.stagger * Math.max(0, count - 1);
  return smooth((progress * total - index * STAGE_CHANGE.stagger) / STAGE_CHANGE.seconds, 0, 1);
}
export const stageChangeSeconds = count => STAGE_CHANGE.seconds + STAGE_CHANGE.stagger * Math.max(0, count - 1);

// How a thing comes into the picture and leaves it where it stands (docs/map-rules.md): the same family as the hop.
// It rises out of the ground under it and sinks back into it, started once and run on the clock in
// STAGE_CHANGE.seconds, a little taller than itself (STAGE_CHANGE.stretch) just before it settles; what lies flat on
// the ground fills in during the first `veil` of the move. What starts it is the weight the thing has from its own
// rule (0 gone … 1 there): it rises once that passes riseAbove, sinks once it falls under sinkBelow, and in between
// stays as it is, so stopping anywhere never leaves a thing half there.
// Every place enters and leaves this way (first tried at GALA, Bijin-bayashi and Ogi). It starts early, at three
// tenths of the weight, so a thing is standing before its place fills the view.
export const STAGE_ENTRY = Object.freeze({ riseAbove: .3, sinkBelow: .1, veil: .3 });
export const stagedEntry = () => true;
// One step of a thing's entry: state is { standing, progress (0 gone … 1 standing) }; returns the progress.
export function stageStep(state, weight, dt) {
  state.standing = weight > (state.standing ? STAGE_ENTRY.sinkBelow : STAGE_ENTRY.riseAbove);
  // With "reduce motion" set in the system a thing is there or gone at once, as the camera jumps instead of flying
  // (asked only while a move is under way: this runs for every place, every frame).
  const jump = dt > 0 && (state.progress || 0) !== (state.standing ? 1 : 0) && reducedMotion();
  const step = jump ? 1 : dt > 0 ? dt / STAGE_CHANGE.seconds : 0;
  const progress = state.standing ? Math.min(1, (state.progress || 0) + step) : Math.max(0, (state.progress || 0) - step);
  if (progress > 0 && progress < 1) nowMoving('entry', state.standing ? progress : 1 - progress);
  return state.progress = progress;
}
// The overshoot curve 1 + (s+1)x³ + sx² (x from −1 to 0) rises past 1 by 4s³ / 27(s+1)²: s for STAGE_CHANGE.stretch.
export const RISE_BACK = (() => { let lo = 0, hi = 10; for (let i = 0; i < 60; i++) { const s = (lo + hi) / 2; if (4 * s ** 3 / (27 * (s + 1) ** 2) < STAGE_CHANGE.stretch) lo = s; else hi = s; } return (lo + hi) / 2; })();
// Its height (1: its own) at `progress`: leaves the ground gently, passes its own height, settles gently.
export function riseHeight(progress) { const x = smooth(progress, 0, 1) - 1; return 1 + (RISE_BACK + 1) * x * x * x + RISE_BACK * x * x; }
// How much of it is drawn at `progress`.
export const riseVeil = progress => smooth(progress, 0, STAGE_ENTRY.veil);

// ---------- a guest trip (trip-mode.js, user 11-13) ----------
export const TRIP_MOTION = Object.freeze({
  // The trip's clock between two steps (user 11-13/14: quick over the time spent at a place, but the day turning into
  // night and back must be seen as it comes, never a sudden change): seconds of playback per trip hour by daylight and
  // in the deep night, and up to `twilight` at the middle of the dusk and of the dawn, falling off round them as a bell
  // `width` hours wide (about two thirds of it within half an hour, nearly none beyond an hour). The middles are local
  // hours in December in Niigata where the look changes most, the sun about 3° under the horizon (it sets about 16:30
  // and rises about 6:45); daytime.js crosses from the day's light to the night's while the sun goes from 1° up to 7°
  // down, which takes about 2.5 s this way. A night where the guests stay (about 18:00 to 09:00) takes about 4-5.5 s.
  // On the day's side the sky's colours go on changing while the sun is low, so `low` more seconds an hour fade out
  // over `lowWidth` hours. `ramp`: seconds to get going and to settle at either end of a run; `least`: the shortest run.
  clock: Object.freeze({ day: .2, night: .08, twilight: 3.5, dusk: 16.8, dawn: 6.67, width: .5, low: .6, lowWidth: 1.2, ramp: .35, least: .5 }),
  // A jump (Back, a place or a day picked in the panel, a hand on the map during a run): the sky turns there the short
  // way round on the same pace, this much quicker, within these seconds; the camera does not wait for it.
  jump: Object.freeze({ scale: .5, least: .6, most: 3 }),
  // one pace for the trip's moving parts (user 11-14: time must pass alike everywhere): seconds of playback per trip
  // hour on the road, within these seconds for a drive or a walk; the time spent at a place is skipped quicker, `skip`
  // seconds an hour, never over `skipMost` (unless dusk or dawn falls in it, which plays at the clock's own pace)
  travel: 5, driveLeast: 2.2, walkLeast: 1.6, driveMost: 8, skip: .6, skipMost: 1.8,
  speedUp: 1.2,                             // seconds to get up to speed and to slow down again at the end of a drive
  follow: .45,                              // how closely the view follows the car (the camera rig's smoothing, seconds)
  intro: .7,                                // after arriving, the place's introduction comes up this long after
  // The view's distance (user 11-14: in naturally on arriving, out on leaving, by how fast and how far). On the way,
  // speed-dependent zoom (Igarashi & Hinckley 2000): the place's distance plus `perSpeed` seconds of travel (map units
  // a second → units of distance), never more than `leg` of the leg's length beyond it. A move further than `flyBeyond`
  // view distances goes along van Wijk & Nuij's optimal zoom-and-pan path at `flySpeed` path units a second.
  // The ink opening's first flight lasts at least `inkFlyLeast` seconds while its wash clears.
  zoom: Object.freeze({ perSpeed: 2.4, leg: .9, flyBeyond: .6, flySpeed: 1.6, flyLeast: .9, flyMost: 3.2, inkFlyLeast: 5 }),
  orbit: 0                                  // the slow turn round a place while it is introduced (radians a second); none (user 11-19: the turning made the guests dizzy)
});
// Seconds of playback per trip hour at trip hour H (local time; any day).
export function tripClockPace(H) {
  const c = TRIP_MOTION.clock, h = ((H % 24) + 24) % 24, away = x => Math.abs(((h - x + 12) % 24 + 24) % 24 - 12);
  const from = Math.min(away(c.dusk), away(c.dawn)), twilight = Math.exp(-((from / c.width) ** 2)), day = h > c.dawn && h < c.dusk;
  // (the plain rate switches, and the low sun's share starts, only where `twilight` is 1 and covers them fully)
  const plain = day ? c.day : c.night, low = day ? c.low * (1 - twilight) * Math.exp(-((from / c.lowWidth) ** 2)) : 0;
  return plain + (c.twilight - plain) * twilight + low;
}
// A run of the trip's clock from hour a to hour b (either way): the seconds it takes at that pace, and the hour reached
// after `s` of them (hourAt), so a frame can play it with any easing of the seconds.
export function tripClockRun(a, b) {
  const n = Math.max(2, Math.ceil(Math.abs(b - a) * 30)), cum = new Float64Array(n + 1), step = (b - a) / n;
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + Math.abs(step) * tripClockPace(a + step * (i + .5));
  const seconds = cum[n];
  return { a, b, seconds, hourAt(s) {
    if (!(seconds > 0)) return b;
    s = Math.max(0, Math.min(seconds, s)); let lo = 0, hi = n;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= s) lo = mid; else hi = mid; }
    const k = cum[hi] > cum[lo] ? (s - cum[lo]) / (cum[hi] - cum[lo]) : 0;
    return lo + k >= n ? b : a + step * (lo + k);
  } };
}

// ---------- the camera (camera.js) ----------
export const CAMERA_MOTION = Object.freeze({
  // a flight: `least` seconds, longer for a bigger change of zoom (perZoom, for each e-fold) and a longer way
  // (perUnit of map), never over `most`; a way longer than swoopBeyond rises high mid-flight and takes swoop seconds
  flight: Object.freeze({ least: .9, perZoom: .32, perUnit: .012, most: 2.4, swoopBeyond: 28, swoop: 4.2 }),
  // rates per second
  wheel: 14,               // the wheel's zoom catches up
  glide: 5,                // a pan let go slows down
  springBack: 2.5,         // let go outside the limits: the view comes back inside
  tiltBack: 3,             // held too flat: the tilt comes back
  zoomFloor: 4,            // nearer than this place allows: the camera eases back out
  ground: 6                // the point looked at settles on the ground
});
// A flight's ease: slow out, slow in.
export const flightEase = t => t < .5 ? 4 * t ** 3 : 1 - Math.pow(-2 * t + 2, 3) / 2;

// ---------- the time of day (daytime.js), in seconds ----------
export const DAY_MOTION = Object.freeze({
  opening: 4.5,            // opened at night: dusk falls first
  clockTurn: 8,            // the clock reaches the next time of day
  // a time of day picked on the control: `least` seconds, longer the more there is to see change, `most` for a whole
  // night-to-day (wholeChange: that much change, in daytime.js's own measure)
  chosen: Object.freeze({ least: 1.2, most: 2.4, wholeChange: 5 }),
  afterDrag: 1.2,          // the sun let go after a drag
  drag: .45                // the light trails the sun being dragged by about this long
});

// The time-of-day dial itself (when.js): seconds for a turn, longer for each further time of day it passes.
export const DIAL_TURN = Object.freeze({ least: .52, perStep: .18 });

// ---------- the seasons (season-transition.js, seasons.js), in seconds ----------
// A season arrives as what it is, one thing after another, not as one dissolve (user 11-11: by what each thing is —
// winter into spring is the snow melting and the water running down; then the cherries flower):
//   spring  the snowfall stops, roofs and roads thaw, the snow leaves the plain and climbs to the peaks while the rivers
//           run fast and pale with meltwater; the green and the flooded paddies come with it; the cherries flower last
//   summer  the blossom is gone first, then the deep green spreads up from the south-west plain; the beaches open last
//   autumn  the beaches close, the colour comes down from the north-east heights to the plain
//   winter  it starts to snow, the peaks whiten and the snow comes down to the plain, then roads and roofs are covered
// seconds: the whole arrival. land: the ground and its plants, `mix` for one part of the map, `delays` for when each
// corner starts (south-west low, north-east low, south-west high, north-east high). The others are [start, length]:
// air (snowfall), roofs, roads, blossom (the cherry trees), beach (what stands on the beaches), all (the sky, the
// sea, the light, everything else). melt: [start, length] of the meltwater's rush.
export const SEASON_ARRIVAL = Object.freeze({
  spring: { seconds: 3.2, land: { mix: 1.3, delays: [0, .4, 1.1, 1.6] }, air: [0, .5], roofs: [0, 1], roads: [.1, 1], blossom: [2.1, 1.1], beach: [.4, 1.2], all: [.3, 2.4], melt: [.2, 2.9] },
  summer: { seconds: 2.5, land: { mix: 1.2, delays: [.4, .8, .7, 1.2] }, air: [0, .4], roofs: [0, .6], roads: [0, .6], blossom: [0, .9], beach: [1.4, 1.1], all: [.2, 2.1] },
  autumn: { seconds: 2.6, land: { mix: 1.2, delays: [1.3, .9, .4, 0] }, air: [0, .4], roofs: [0, .6], roads: [0, .6], blossom: [.5, 1.4], beach: [0, .8], all: [.2, 2.2] },
  winter: { seconds: 3.2, land: { mix: 1.3, delays: [1.6, 1.2, .5, .2] }, air: [0, .9], roofs: [1.8, 1.4], roads: [1.6, 1.2], blossom: [.4, 1.6], beach: [0, .8], all: [.4, 2.4] }
});
// A pick that is not the next season (user 11-11): the season before is the last arrival run backwards (spring back
// to winter: the blossom goes, the green and the water leave, the snow comes back down from the peaks); the season
// opposite is the two arrivals on the way, one after the other, each this many times faster.
export const SEASON_SKIP_SPEED = 1.7;
// How much faster the rivers run at the height of the melt (added to their own speed).
export const MELT_RUSH = 3;

// The Japanese town of the cozy pilot (cozy-assets/wafu-town.js): how fast its deer walk and its ducks paddle, in
// town units a second.
export const TOWN_LIFE = Object.freeze({ deer: .8, duck: 1.8, turn: 4 });
