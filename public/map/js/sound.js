// Sound: what you hear follows what the camera sees, how far away it is and the season, the
// same way the picture does. No sound is hung on any model. A few times a second the view is sampled against the
// land-use grid (how much sea, forest, field, town, weighted toward the middle and the foreground) and the coast is
// looked for around the view's centre; a few continuous beds are mixed from that, each with its own distance band
// (BEDS). Events (a place opened, a season picked, a button) play short sounds on top.
// Per frame the JS side sets a handful of audio parameters; the audio runs on the browser's audio thread.
//   · sea: a low wash where there is open sea; breakers (each wave builds, crashes into foam, drains) when a coast is
//     near the middle of the view, panned toward it; louder in winter
//   · land close up: now and then one short sound of the forest, fields or town in view (map-cues.js)
//   · high up: silent — everything has faded by distance 55
// Agent diagnostics: niigataMap.sound.meter() / .measure(); no general debug panel or hotkey.
// Browsers only allow sound after the first click or key; it fades in then. The speaker button (top right) mutes it.
import * as THREE from 'three';
import { camera, controls } from './scene.js';
import { S, L, on, $ } from './state.js';
import { FOLLOW, easeStep } from './motion-law.js';
import { luAt, LU } from './lu100.js';
import { onLand } from './world.js';
import { lonOf, latOf } from './scene.js';
import { SEA_WIND } from './water-sea.js';
import { glyph } from './glyphs.js';
import { fetchResource, resourceFailure } from './resource-loader.js';
import { createBreakers } from './sound-clock.js';
import { DAY } from './daytime.js';
import { TIME_CUES, landscapeClock, landscapeGain, timeCue } from './map-cues.js';

const VOL = .7;
let ctx = null, master = null, bus = null, muted = false;
let nativeActive = globalThis.__NIIGATA_APP_ACTIVE__ !== false, initialized = false;
try { muted = localStorage.getItem('nm-sound') === 'off'; } catch (e) {}

// what is on screen (smoothed shares 0..1) and what is being played (for niigataMap.sound)
export const SOUND = { view: { sea: 0, forest: 0, field: 0, town: 0, water: 0 }, mix: {},
  get on() { return ctx?.state === 'running' && !muted && nativeActive && !document.hidden; }, get muted() { return muted; } };

const smooth = (a, b, v) => { const t = THREE.MathUtils.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- the beds: one row per continuous sound. `band` is how loud it is at each camera distance, on a log scale:
// [starts fading in, full from, full until, gone at] (the camera ranges about 6–85; the map reads best around 10–25).
// `max` is its ceiling. The visible water and its seasonal strength drive it in updateSound.
// To tune a sound, change its row here. ----------
export const BEDS = {
  wash: { band: [0, 0, 22, 50], max: .14 }, // open sea in view: a low, steady wash
  surf: { band: [0, 0, 14, 32], max: .32 }, // a coast near the middle of the view: waves building, breaking, draining
};
const lerpLog = (d, a, b) => smooth(Math.log(Math.max(a, .1)), Math.log(b), Math.log(Math.max(d, .1)));
function bandGain(b, d) { const [a0, a1, b0, b1] = b; return (a1 > 0 ? lerpLog(d, a0, a1) : 1) * (1 - lerpLog(d, b0, b1)); }

// ---------- the view: 8 × 6 rays onto the ground. Each asks what kind of place it lands on; the middle of the screen
// and the foreground count more than the edges and the far side (that is where you are looking). Each kind also keeps
// which side of the screen it is on, for panning. ----------
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), ndc = new THREE.Vector2();
const KINDS = ['sea', 'forest', 'field', 'town', 'water'];
const raw = Object.fromEntries(KINDS.map(k => [k, 0])), rawPan = Object.fromEntries(KINDS.map(k => [k, 0]));
const pans = Object.fromEntries(KINDS.map(k => [k, 0]));
const NX = 8, NY = 6;
function kindAt(x, z) {
  if (!onLand(lonOf(x), latOf(z))) return 'sea';
  const c = luAt(x, z);
  return c === LU.FOREST ? 'forest' : c === LU.PADDY || c === LU.FARM ? 'field' : c === LU.BUILT || c === LU.ROAD || c === LU.RAIL ? 'town' : c === LU.WATER ? 'water' : 'other';
}
function sampleView() {
  for (const k of KINDS) raw[k] = rawPan[k] = 0;
  const tg = controls.target, dist = camera.position.distanceTo(tg), reach = 2.5 * dist;
  plane.constant = -tg.y; // the ground at the height of what the camera looks at
  let wsum = 0;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = (i + .5) / NX * 2 - 1, y = (j + .5) / NY * 1.6 - .9; ndc.set(x, y); ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(plane, hit)) continue;
    const far = Math.hypot(hit.x - tg.x, hit.z - tg.z); if (far > reach) continue; // a low view's top rows reach the horizon
    const w = Math.exp(-(x * x + y * y) / .7) * dist / Math.max(dist, hit.distanceTo(camera.position) * .8);
    const k = kindAt(hit.x, hit.z); wsum += w;
    if (k in raw) { raw[k] += w; rawPan[k] += w * x; }
  }
  for (const k of KINDS) { rawPan[k] = raw[k] ? rawPan[k] / raw[k] : 0; raw[k] = wsum ? raw[k] / wsum : 0; }
  findCoast(tg, dist);
}
// ---------- the coast: from the middle of the view, walk out in 16 directions until land turns to sea (or the other
// way); the nearest crossing is how far the coast is and which way. ----------
export const COAST = { d: Infinity, pan: 0, around: 0 };
const camRight = new THREE.Vector3();
function findCoast(tg, dist) {
  const here = onLand(lonOf(tg.x), latOf(tg.z)), R = dist * 1.2, steps = 14;
  let best = Infinity, bx = 0, bz = 0, around = 0;
  for (let a = 0; a < 16; a++) {
    const dx = Math.cos(a / 16 * Math.PI * 2), dz = Math.sin(a / 16 * Math.PI * 2);
    for (let s = 1; s <= steps; s++) {
      const r = R * Math.pow(s / steps, 1.6);
      if (onLand(lonOf(tg.x + dx * r), latOf(tg.z + dz * r)) !== here) { around++; if (r < best) { best = r; bx = dx; bz = dz; } break; }
    }
  }
  camRight.setFromMatrixColumn(camera.matrixWorld, 0); camRight.y = 0; camRight.normalize();
  COAST.d = best; COAST.around = around / 16; // Infinity: no coast within a screen or so (inland, or open sea)
  COAST.pan = best === Infinity ? 0 : THREE.MathUtils.clamp(bx * camRight.x + bz * camRight.z, -1, 1);
}

// ---------- the graph ----------
function noiseBuffer(brown) {
  const len = ctx.sampleRate * 4, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + .02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  return b;
}
function loop(buf) { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random() * 3; s.start(0, Math.random() * 3); return s; }
const N = {};
function build() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(ctx.destination);
  master = ctx.createGain(); master.gain.value = 0; master.connect(comp);
  bus = { amb: ctx.createGain(), toy: ctx.createGain() };
  bus.amb.gain.value = 1; bus.toy.gain.value = .55;
  Object.values(bus).forEach(g => g.connect(master));
  const white = noiseBuffer(false), brown = noiseBuffer(true);
  const chain = (src, ...nodes) => { nodes.reduce((a, b) => (a.connect(b), b), src); return nodes[nodes.length - 1]; };
  const bp = (f, q) => { const n = ctx.createBiquadFilter(); n.type = 'bandpass'; n.frequency.value = f; n.Q.value = q; return n; };
  const lp = f => { const n = ctx.createBiquadFilter(); n.type = 'lowpass'; n.frequency.value = f; return n; };
  const gain = () => { const g = ctx.createGain(); g.gain.value = 0; return g; };
  const pan = () => ctx.createStereoPanner();
  // sea: a low wash, and breakers with their foam
  N.seaPan = pan();
  N.washF = lp(380); N.wash = gain(); chain(loop(brown), N.washF, N.wash, N.seaPan);
  // breakers pan toward the nearest coast, not toward the sea as a whole
  N.surfPan = pan(); N.surfPan.connect(bus.amb);
  N.surfF = lp(700); N.surf = gain(); chain(loop(brown), N.surfF, N.surf, N.surfPan);
  N.foamF = bp(1700, .4); N.foam = gain(); chain(loop(white), N.foamF, N.foam, N.surfPan);
  N.seaPan.connect(bus.amb);
  // Agent meters: one per bed after its gain, one per bus, one on the output.
  const meter = node => { const a = ctx.createAnalyser(); a.fftSize = 2048; node.connect(a); return a; };
  METERS.wash = meter(N.wash);
  const surfSum = ctx.createGain(); N.surf.connect(surfSum); N.foam.connect(surfSum); METERS.surf = meter(surfSum);
  METERS.interface = meter(bus.toy); METERS.output = meter(comp);
  loadSamples(); loadTripSamples();
}

// ---------- recorded samples (assets/sound): loaded once the sound is on; until a file is in, the synthesised
// stand-in plays instead. Interface sounds for now: Kenney's CC0 packs (assets/sound/CREDITS.md), played a little
// lower than recorded so they read warmer, woodier; a few percent of random pitch each time so repeats don't show ----------
const K = 'assets/sound/ui/runtime/';
const SAMPLE_FILES = {
  click: K + 'click.wav', toggle: K + 'toggle.wav', bong: K + 'bong.wav',
  glass: K + 'glass.wav'
};
const SAMPLES = {};
Object.defineProperty(SOUND, "samples", { get: () => Object.keys(SAMPLES) });
function loadSamples() {
  for (const [k, url] of Object.entries(SAMPLE_FILES))
    fetchResource(url, { type: 'buffer', optional: true }).then(bytes => bytes && ctx.decodeAudioData(bytes))
      .then(buffer => { if (buffer) SAMPLES[k] = buffer; }).catch(error => resourceFailure(url, error));
}
// play a sample; false if it isn't loaded (the caller then synthesises)
function play(k, { rate = 1, vol = .5, pan = 0, at = 0, out = bus.toy, jitter = .04 } = {}) {
  const buf = SAMPLES[k]; if (!buf) return false;
  const t0 = ctx.currentTime + at, s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
  s.buffer = buf; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
  g.gain.value = vol * (1 + (Math.random() * 2 - 1) * jitter * 2); p.pan.value = pan;
  s.connect(g).connect(p).connect(out); s.start(t0);
  s.onended = () => { s.disconnect(); g.disconnect(); p.disconnect(); };
  return true;
}
// ---------- the map's short sounds (map-cues.js, assets/sound/map): each file is fetched the first time it is wanted;
// one that arrives late is kept for next time, not played after the moment has gone. The trip page has its own. ----------
const CUE_VOL = { time: .9, land: .5 }, CUE_LATE = .6, cueTake = new Map(), cueLoads = new Map();
const nextLandscape = landscapeClock();
async function cue(id, vol, pan = 0, out = bus.toy, late = CUE_LATE) {
  if (!SOUND.on || TRIP.want) return;
  const take = cueTake.get(id) === 1 ? 2 : 1, key = `${id}_0${take}`, asked = ctx.currentTime;
  if (!SAMPLES[key]) {
    const url = `assets/sound/map/${key}.mp3`;
    if (!cueLoads.has(key)) cueLoads.set(key, fetchResource(url, { type: 'buffer', optional: true })
      .then(bytes => bytes && ctx.decodeAudioData(bytes)).then(buffer => { if (buffer) SAMPLES[key] = buffer; })
      .catch(error => resourceFailure(url, error)).finally(() => cueLoads.delete(key)));
    await cueLoads.get(key);
    if (!SOUND.on || ctx.currentTime - asked > late) return;
  }
  if (play(key, { vol, pan, jitter: .02, out })) { cueTake.set(id, take); logged(key); }
}
const set = (p, v, tc = .12) => p.setTargetAtTime(v, ctx.currentTime, tc);

// ---------- trip sounds (assets/sound/trip; authors and licences in assets/sound/CREDITS.md): only the trip page loads
// them (useTripSounds). MP3, 96 kbps mono: every browser and the iOS 16.4 WebView decode it. `vol` evens the files out
// (measured RMS: events to about −27 dBFS, the travel loops lower, about −34, under the clock and the cards). A loop
// plays between its first and last sounding sample, so an encoder's few milliseconds of padding never click. ----------
export const TRIP_SOUNDS = {
  snow: { file: '02-walk-snow.mp3', vol: .53, loop: true }, // walking, in a winter trip
  deck: { file: '03-154663.mp3', vol: 1, loop: true }, // walking otherwise; also the boardwalk sway
  snore: { file: '05-sleep-snore.mp3', vol: .5 }, // falling asleep
  alarm: { file: '06A-wake-alarm.mp3', vol: .72 }, // waking (A)
  rooster: { file: '06B-wake-rooster.mp3', vol: .72 }, // waking (B, a trip's `wake: "rooster"`)
  snap: { file: '10-snap-crowd.mp3', vol: 1 },
  coffee: { file: '11-coffee-brew-pour.mp3', vol: .93 },
  hammer: { file: '12-hammer-series.mp3', vol: .72 },
  swans: { file: '16-167239.mp3', vol: .62 },
};
const TRIP = { want: false, buffers: {}, edges: {}, loop: null, loopName: null, wantLoop: null, once: {} };
// first and last sample louder than −80 dBFS: where a loop starts and ends
function edgesOf(buffer) {
  const d = buffer.getChannelData(0); let a = 0, b = d.length - 1;
  while (a < b && Math.abs(d[a]) < 1e-4) a++;
  while (b > a && Math.abs(d[b]) < 1e-4) b--;
  return [a / buffer.sampleRate, (b + 1) / buffer.sampleRate];
}
function loadTripSamples() {
  if (!ctx || !TRIP.want || TRIP.loading) return; TRIP.loading = true;
  bus.trip = ctx.createGain(); bus.trip.gain.value = 1; bus.trip.connect(master); METERS.trip = (() => { const a = ctx.createAnalyser(); a.fftSize = 2048; bus.trip.connect(a); return a; })();
  for (const [k, s] of Object.entries(TRIP_SOUNDS)) {
    const url = 'assets/sound/trip/' + s.file;
    fetchResource(url, { type: 'buffer', optional: true }).then(bytes => bytes && ctx.decodeAudioData(bytes))
      .then(buffer => { if (!buffer) return; TRIP.buffers[k] = buffer; TRIP.edges[k] = edgesOf(buffer); if (TRIP.wantLoop === k) tripLoop(k); })
      .catch(error => resourceFailure(url, error));
  }
}
const fadeOut = (g, s, tc = .12) => { const t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, tc); s.stop(t + tc * 6); };
// a loop for the way: 'drive', 'snow', 'deck' or null; idempotent, so it can be called every frame. The old loop
// fades as the new one comes in.
export function tripLoop(name) {
  TRIP.wantLoop = name || null;
  if (!ctx || !bus.trip || TRIP.loopName === TRIP.wantLoop && (TRIP.loop || !name)) return;
  if (TRIP.loop) { fadeOut(TRIP.loop.g, TRIP.loop.s, .15); TRIP.loop = null; TRIP.loopName = null; }
  if (SYNTH_LOOPS[name]) { TRIP.loop = SYNTH_LOOPS[name](); TRIP.loopName = name; logged('行程 ' + name); return; }
  const buf = name && TRIP.buffers[name]; if (!buf) return;
  const s = ctx.createBufferSource(), g = ctx.createGain(), [a, b] = TRIP.edges[name];
  s.buffer = buf; s.loop = true; s.loopStart = a; s.loopEnd = b;
  g.gain.value = 0; g.gain.setTargetAtTime(TRIP_SOUNDS[name].vol, ctx.currentTime, .12);
  s.connect(g).connect(bus.trip); s.start(0, a); s.onended = () => { s.disconnect(); g.disconnect(); };
  TRIP.loop = { s, g }; TRIP.loopName = name; logged('行程 ' + name);
}
// a short trip sound (an arrival's action, falling asleep, waking); nothing if the sound is off or not loaded yet
export function tripPlay(name) {
  if (SYNTH_ONCE[name]) { if (!ready() || !bus.trip) return false; SYNTH_ONCE[name](); logged('行程 ' + name); return true; }
  const buf = ready() && bus.trip && TRIP.buffers[name]; if (!buf) return false;
  tripStop(name);
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = buf; g.gain.value = TRIP_SOUNDS[name].vol; s.connect(g).connect(bus.trip); s.start();
  TRIP.once[name] = { s, g }; s.onended = () => { s.disconnect(); g.disconnect(); if (TRIP.once[name]?.s === s) delete TRIP.once[name]; };
  logged('行程 ' + name); return true;
}
export function tripStop(name) { const o = TRIP.once[name]; if (o) { delete TRIP.once[name]; fadeOut(o.g, o.s, .08); } }
// ---------- synthesised trip sounds (user 11-26: a cartoon game does not use real recordings; a recorded car and a
// recorded stir both sounded wrong). Played like a toy, the way the map's own boing and chime are: a few oscillators,
// soft and rounded, pitched, a little different each time. ----------
let pace = 0; // how fast the guests go now, 0 (standing) .. 1 (cruising), from the trip (tripPace)
export function tripPace(v) { pace = Math.max(0, Math.min(1, v || 0)); if (TRIP.loop?.pace) TRIP.loop.pace(pace); }
// the car: a small round engine, a low hum that chugs (the putt-putt of a toy car), higher and quicker as it speeds up;
// a two-note toot as it sets off
function engine() {
  const t = ctx.currentTime, out = ctx.createGain(), lp = ctx.createBiquadFilter(), body = ctx.createGain(), chug = ctx.createGain();
  lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = .7;
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), lfo = ctx.createOscillator(), depth = ctx.createGain();
  o1.type = 'triangle'; o2.type = 'sawtooth'; o2.detune.value = 9; lfo.type = 'sine';
  const mix2 = ctx.createGain(); mix2.gain.value = .35;
  o1.connect(body); o2.connect(mix2).connect(body);
  body.gain.value = .55; depth.gain.value = .45; lfo.connect(depth).connect(body.gain); // the chug: the body's level wobbles
  body.connect(lp).connect(chug).connect(out); chug.gain.value = 1;
  out.gain.value = 0; out.gain.setTargetAtTime(TRIP_SYNTH.engine, t, .25); out.connect(bus.trip);
  const oscs = [o1, o2, lfo]; oscs.forEach(o => o.start(t));
  const setPace = v => { const n = ctx.currentTime;
    o1.frequency.setTargetAtTime(58 + 46 * v, n, .3); o2.frequency.setTargetAtTime((58 + 46 * v) * 2, n, .3);
    lfo.frequency.setTargetAtTime(6 + 9 * v, n, .3); lp.frequency.setTargetAtTime(520 + 520 * v, n, .3);
    chug.gain.setTargetAtTime(.75 + .25 * v, n, .3); };
  setPace(pace);
  toot(.05);
  return { g: out, pace: setPace, s: { stop: when => oscs.forEach(o => o.stop(when)) } };
}
function toot(at = 0) {
  [523, 659].forEach((f, i) => tone(f, { type: 'square', at: at + i * .16, dur: .14, vol: TRIP_SYNTH.toot, out: bus.trip, partial: 0 }));
}
// stirring: the spoon goes round the bowl; each turn a soft gloop (a pop that rises) and a light wooden tick on the rim
function stir() {
  const pitches = [196, 233, 175, 220, 196, 262];
  pitches.forEach((f, i) => {
    const at = i * .36 + Math.random() * .04, j = 1 + (Math.random() * 2 - 1) * .04;
    tone(f * j, { at, to: f * j * 2.1, glide: .07, dur: .16, vol: TRIP_SYNTH.gloop, out: bus.trip });
    if (i % 2) tone(1250 * j, { type: 'triangle', at: at + .18, dur: .035, vol: TRIP_SYNTH.tick, out: bus.trip });
  });
}
// levels: worked out to sit near the recorded ones (engine about the walking loop, −31 dBFS; a gloop about an event,
// −27); not yet checked by ear — change them here
export const TRIP_SYNTH = { engine: .05, toot: .035, gloop: .3, tick: .1 };
const SYNTH_LOOPS = { drive: engine }, SYNTH_ONCE = { stir };
// the trip page asks for its sounds; they load once the sound is on (the first click or key)
export function useTripSounds() { TRIP.want = true; loadTripSamples(); }
Object.defineProperty(SOUND, 'trip', { get: () => ({ wanted: TRIP.want, loaded: Object.keys(TRIP.buffers), loop: TRIP.loopName, want: TRIP.wantLoop }) });

// ---------- breakers: each wave builds, crashes, drains; a new one every 6–10 s, sometimes overlapping ----------
const breakers = createBreakers();

// once a frame (main.js)
let sampleT = 0;
export const LEVEL = {}; // what each bed is being driven to now (0..1 of its ceiling × ceiling), for the meters
export function updateSound(dt, t, dist) {
  if (!ctx || ctx.state !== 'running') return;
  if ((sampleT -= dt) <= 0) {
    sampleT = .25; sampleView();
    const land = TRIP.want ? null : nextLandscape(ctx.currentTime, dist, SOUND.view, S.season, DAY.period);
    if (land) void cue(land.id, CUE_VOL.land * landscapeGain(dist), THREE.MathUtils.clamp(pans[land.kind] * .8, -.8, .8), bus.amb, 4);
  }
  const v = SOUND.view, k = easeStep(dt, FOLLOW.soundView);
  for (const key of KINDS) { v[key] += (raw[key] - v[key]) * k; pans[key] += (rawPan[key] - pans[key]) * k; }
  const seaStrength = SEA_WIND.value;
  // how close the coast is, for its size in view: 1 when it runs through the middle of the screen, 0 a screen away
  const coastNear = COAST.d === Infinity ? 0 : 1 - smooth(.12 * dist, .9 * dist, COAST.d);
  const L = {
    wash: Math.min(1, v.sea * 1.4) * (.55 + .45 * seaStrength),
    surf: coastNear * (.6 + .4 * Math.min(1, COAST.around * 2)) * (.55 + .45 * seaStrength),
  };
  for (const key in BEDS) LEVEL[key] = L[key] * bandGain(BEDS[key].band, dist) * BEDS[key].max;
  const b = breakers(t);
  set(N.wash.gain, LEVEL.wash, .3); set(N.washF.frequency, 300 + 200 * seaStrength); set(N.seaPan.pan, THREE.MathUtils.clamp(pans.sea * .8, -.8, .8), .4);
  set(N.surf.gain, LEVEL.surf * (.2 + .8 * b.body), .15); set(N.surfF.frequency, 300 + 550 * b.body, .15);
  set(N.foam.gain, LEVEL.surf * .25 * b.foam, .12); set(N.surfPan.pan, COAST.pan * .7, .4);
  Object.assign(SOUND.mix, { time: t, dist: +dist.toFixed(1),
    coastD: COAST.d === Infinity ? null : +(COAST.d / dist).toFixed(2) });
}

// ---------- measuring (for the dev panel and for agents, who can't listen): RMS level of each bed, each bus and the
// output in dBFS (0 = as loud as a file can be; −20 is loud, −40 quiet, below −60 nothing you'd notice) ----------
const METERS = {}, buf = new Float32Array(2048);
const dbOf = a => { a.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; const r = Math.sqrt(s / buf.length); return r > 1e-6 ? 20 * Math.log10(r) : -120; };
export function meter() {
  if (!ctx) return { on: false, why: 'not started (needs a click or key first)' };
  const out = { on: SOUND.on, state: ctx.state, levels: {} };
  for (const [k, a] of Object.entries(METERS)) out.levels[k] = +dbOf(a).toFixed(1);
  out.drive = Object.fromEntries(Object.entries(LEVEL).map(([k, v]) => [k, +v.toFixed(3)]));
  out.view = Object.fromEntries(Object.entries(SOUND.view).map(([k, v]) => [k, +v.toFixed(2)]));
  out.mix = { ...SOUND.mix };
  out.recent = RECENT.map(event => ({ ...event }));
  return out;
}

// ---------- short sounds ----------
function tone(freq, { type = 'sine', at = 0, dur = .3, vol = .2, to = null, glide = .1, out = bus.toy, pan = 0, partial = 0 } = {}) {
  const t0 = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
  o.type = type; o.frequency.setValueAtTime(freq, t0); if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + glide);
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .006); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  p.pan.value = pan; o.connect(g).connect(p).connect(out); o.start(t0); o.stop(t0 + dur + .05);
  o.onended = () => { o.disconnect(); g.disconnect(); p.disconnect(); };
  if (partial) tone(freq * partial, { type: 'sine', at, dur: dur * .35, vol: vol * .25, out, pan });
}
const ready = () => SOUND.on;
// the last few short sounds, for the meter panel
const RECENT = []; const logged = name => { RECENT.unshift({ name, t: performance.now() }); RECENT.length = Math.min(RECENT.length, 6); };
// a place model picked: a springy two-note boing, lower for big places
function boing(s) {
  logged('打开景点');
  const r = THREE.MathUtils.clamp(s.r0 || 1, .4, 4), base = 520 / Math.sqrt(r);
  if (play('bong', { rate: 1.6 / Math.sqrt(r), vol: .55 })) { play('bong', { rate: 2.4 / Math.sqrt(r), vol: .25, at: .09 }); return; }
  tone(base * .7, { to: base * 1.25, glide: .07, dur: .18, vol: .2, partial: 4 });
  tone(base * 1.5, { at: .09, to: base * 1.4, glide: .2, dur: .35, vol: .14, partial: 3 });
}
// The trip's place models moving (trip-models.js), each move its own small sound, quiet, on the toy bus as the boing:
//   spread  the places of one spot hop apart: a soft rising glide, a second voice a fifth up
//   gather  they hop home: the same falling
//   pop     a place's fine model appears in place of its simple one: a small wooden tok
//   arrive  the place arrived at grows to stand out: two bright notes
//   touch   a place model touched: a springy boing, as a place on the map
export function tripToy(kind) {
  if (!ready() || !ctx) return; logged('行程模型');
  if (kind === 'spread') { tone(330, { to: 520, glide: .32, dur: .4, vol: .07 }); tone(495, { at: .04, to: 780, glide: .3, dur: .38, vol: .04 }); }
  else if (kind === 'gather') { tone(520, { to: 330, glide: .32, dur: .4, vol: .07 }); tone(780, { at: .04, to: 495, glide: .3, dur: .38, vol: .04 }); }
  else if (kind === 'pop') tone(880, { type: 'triangle', to: 620, glide: .04, dur: .09, vol: .06, partial: 2.4 });
  else if (kind === 'arrive') { tone(784, { dur: .5, vol: .06, partial: 2.76 }); tone(1047, { at: .1, dur: .6, vol: .05, partial: 2.76 }); }
  else if (kind === 'touch') boing({ r0: 1 });
}
const SEASON_NOTES = { spring: [523, 659, 784, 1047], summer: [587, 740, 880, 1175], autumn: [440, 523, 659, 880], winter: [988, 784, 659, 1319] };
function chime(k) { logged('换季'); const n = SEASON_NOTES[k] || SEASON_NOTES.autumn; if (SAMPLES.glass) return n.forEach((f, i) => play('glass', { rate: f / 880, vol: .22, at: i * .1, jitter: 0 })); (SEASON_NOTES[k] || SEASON_NOTES.autumn).forEach((f, i) => tone(f, { at: i * .1, dur: 1.4, vol: .09, partial: 2.76 })); }
function click(close, toggle) { logged(toggle ? '开关' : close ? '关闭' : '按钮'); if (toggle ? play('toggle', { rate: close ? .85 : 1, vol: .3 }) : play('click', { rate: close ? .6 : .8, vol: .28 })) return; tone(close ? 700 : 1100, { type: 'triangle', dur: .05, vol: .1, to: close ? 520 : null, glide: .05 }); }

// ---------- switching on and off ----------
const audioAllowed = () => !muted && nativeActive && !document.hidden;
async function start() {
  if (!audioAllowed()) return false;
  try {
    if (!ctx) {
      try { build(); }
      catch (error) { await ctx?.close().catch(() => {}); ctx = null; throw error; }
    }
    if (ctx.state !== 'running') await ctx.resume();
    if (!audioAllowed()) { await ctx.suspend(); return false; }
    master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(VOL, ctx.currentTime, .8);
    return true;
  } catch (error) { resourceFailure('audio-context', error); return false; }
}
function stop() {
  if (!ctx) return;
  master.gain.cancelScheduledValues(ctx.currentTime);
  master.gain.setTargetAtTime(0, ctx.currentTime, .05);
  setTimeout(() => { if (!audioAllowed()) ctx.suspend().catch(() => {}); }, 250);
}
const BUTTON_TEXT = {
  enabled: { zh: '声音已开启，点击静音', en: 'Sound on, mute sound', ja: '音声オン、ミュートする' },
  muted: { zh: '声音已静音，点击开启', en: 'Sound muted, enable sound', ja: 'ミュート中、音声をオンにする' }
};
function paintButton() {
  const button = $('bSound'); if (!button) return;
  button.innerHTML = glyph(muted ? 'mute' : 'sound');
  button.setAttribute('aria-pressed', String(!muted));
  button.setAttribute('aria-label', L(muted ? BUTTON_TEXT.muted : BUTTON_TEXT.enabled));
  button.title = button.getAttribute('aria-label');
}
function setMuted(value) {
  muted = !!value; paintButton();
  try { localStorage.setItem('nm-sound', muted ? 'off' : 'on'); } catch { /* Sound still works without persistent storage. */ }
  if (muted) stop(); else void start();
}
function syncLifecycle() {
  if (!ctx) return;
  if (!audioAllowed()) { master.gain.setValueAtTime(0, ctx.currentTime); void ctx.suspend().catch(() => {}); }
  else void start();
}

export function initSound() {
  if (initialized) return;
  initialized = true;
  const legend = $('bLegend');
  if (legend && !$('bSound')) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'qbtn snd'; button.id = 'bSound';
    legend.before(button);
  }
  paintButton();
  const button = $('bSound');
  if (button) button.onclick = event => {
    event.stopPropagation(); setMuted(!muted);
    if (!muted) setTimeout(() => ready() && click(false), 60);
  };
  // Gesture unlock and native/visibility state are independent. A native
  // background event can arrive without document.hidden changing in WKWebView.
  const unlock = async () => {
    if (await start()) { removeEventListener('pointerdown', unlock, true); removeEventListener('keydown', unlock, true); }
  };
  addEventListener('pointerdown', unlock, true); addEventListener('keydown', unlock, true);
  document.addEventListener('visibilitychange', syncLifecycle);
  addEventListener('niigata:app-active', event => { nativeActive = event.detail?.isActive !== false; syncLifecycle(); });
  addEventListener('pagehide', () => { if (ctx) void ctx.suspend().catch(() => {}); });
  addEventListener('pageshow', syncLifecycle);
  on('lang', paintButton);
  on('pick', spot => spot && ready() && boing(spot));
  on('season', season => ready() && chime(season));
  // the event also comes when a saved view is put back; only a change of time is heard
  let period = DAY.period;
  on('timeofday', next => { if (next === period) return; period = next; if (TIME_CUES.includes(next)) void cue(timeCue(next, S.season), CUE_VOL.time); });
  document.addEventListener('click', event => {
    const button = event.target.closest?.('button'); if (!button || button.id === 'bSound' || !ready()) return;
    if (button.matches('.wtime')) return; // the time it turns to has its own sound
    const toggle = button.id === 'bCity' || button.closest('.tools') || button.hasAttribute('aria-pressed');
    click(button.classList.contains('x') || (toggle && !button.classList.contains('on')), !!toggle);
  }, true);
  Object.assign(SOUND, { meter, measure, start, setMuted });
}

// Agent measurement settles mix weights without inventing a future map time.
// Browser audio time advances for playback, while envelopes always read S.lastT.
async function measure() {
  if (!await start()) return { on: false, why: muted ? 'muted' : 'audio unavailable or app inactive' };
  const distance = camera.position.distanceTo(controls.target), mapTime = () => S.freezeT ?? S.lastT ?? 0;
  for (let i = 0; i < 12; i++) updateSound(.25, mapTime(), distance);
  await new Promise(resolve => setTimeout(resolve, 1500));
  const count = 8, average = {}; let last;
  for (let i = 0; i < count; i++) {
    updateSound(.06, mapTime(), distance); last = meter();
    for (const [key, db] of Object.entries(last.levels)) average[key] = (average[key] || 0) + Math.pow(10, db / 10) / count;
    await new Promise(resolve => setTimeout(resolve, 60));
  }
  last.levels = Object.fromEntries(Object.entries(average).map(([key, power]) => [key, +(10 * Math.log10(Math.max(power, 1e-12))).toFixed(1)]));
  return last;
}
