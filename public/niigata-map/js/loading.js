// The map is the opening picture: its poster gives way to the live scene at the same camera pose.
// The words are one paper label laid on the sea side (date, name, a travel note, what is being built); it is picked
// up as the single arrival shot begins.
// Skip can be requested during construction; once the live map is ready, pointer input takes over immediately.
import { decodeMapState } from './share-state.js';
import { LITE } from './quality.js';
import { reducedMotion } from './motion-law.js';
import { L, on } from './state.js';
import { PAGE, STEPS, SEASON_LABELS, PERIOD_LABELS, TIPS } from './page-text.js';
// Whether this visit opens with the flight, as far as the address can tell: no saved or shared view, no tool or
// review entry, and motion allowed. Only then is there a poster and an early picture.
export const plainOpening = (query = new URLSearchParams(location.search)) =>
  !LITE && !['clean', 'dev', 'perf', 'review', 'camera', 'view', 'show', 'bakeForest', 'bakeTerrain'].some(key => query.has(key)) &&
  (!query.has('preview') || query.has('fresh')) && !globalThis.NIIGATA_SCENE_RECIPE && !decodeMapState(location.hash) &&
  !reducedMotion();
// The same months and hours as seasons.js SEASONS and daytime.js BANDS; kept here so the poster needs neither.
const SEASON_OF_MONTH = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
const periodOfHour = h => h >= 5 && h < 8 ? 'morning' : h >= 8 && h < 16 ? 'day' : h >= 16 && h < 20 ? 'dusk' : 'night';
const stage = () => document.getElementById('stage');
const cover = () => document.getElementById('map-opening');
let poster = null, kept = null, veil = null;
let tipTimer = null;
let skipRequested = false, enter = null, openingKey = null, openingCleanup = null, arrivalTimer = null;
// Which pair of words the skip button shows; kept so a language change can say it again.
let action = ['skip', 'skipHint'];
function actionLabel(text, hint) {
  action = [text, hint]; text = L(PAGE[text]); hint = L(PAGE[hint]);
  const button = document.querySelector('#opening-enter span'); if (button) button.textContent = text;
  const note = document.getElementById('opening-action-hint'); if (note) note.textContent = hint;
}
// This small handler is available before importing the 3D scene, including while its resources are in flight.
export function initOpening(date = new Date()) {
  const el = cover(); if (!el) return;
  if (!plainOpening()) { el.hidden = true; return; }
  const query = new URLSearchParams(location.search), time = query.get('time');
  const period = PERIOD_LABELS[time] ? time : periodOfHour(date.getHours());
  const season = SEASON_OF_MONTH[date.getMonth()];
  el.dataset.season = season; el.dataset.period = period;
  // The day and hour the map really opens at; the poster and the label's shadow follow the same two values.
  const label = () => {
    document.getElementById('opening-season').textContent = L(PAGE.date).replace('{m}', date.getMonth() + 1).replace('{d}', date.getDate());
    document.getElementById('opening-period').textContent = `${L(SEASON_LABELS[season])} · ${L(PERIOD_LABELS[period])}`;
    actionLabel(...action);
  };
  label(); on('lang', () => { if (cover()?.isConnected) label(); });
  const request = () => {
    if (enter) { enter(); return; }
    skipRequested = true;
    actionLabel('skipped', 'skippedHint');
  };
  document.getElementById('opening-enter').onclick = request;
  openingKey = event => {
    if (event.key === 'Escape' && !enter) { request(); event.preventDefault(); }
  };
  addEventListener('keydown', openingKey);
}

function showArrivalHint() {
  const hint = document.getElementById('map-arrival-hint'); if (!hint) return;
  hint.hidden = false;
  const dismiss = () => {
    clearTimeout(arrivalTimer);
    if (hint.contains(document.activeElement)) stage()?.focus({ preventScroll: true });
    hint.remove();
  };
  hint.querySelector('button').onclick = dismiss;
  arrivalTimer = setTimeout(dismiss, 6500);
}

// Camera events own the handoff, so finishing, dragging, scrolling and Escape all reveal controls in the same task.
// ready() is called before the first live frame: an early skip never flashes a second flight frame.
export function connectOpening(cameraSystem, { enabled = false, onEnter = () => {} } = {}) {
  if (!enabled) return { ready() {} };
  let ready = false, finished = false, unsubscribe = () => {};
  const complete = () => {
    if (finished) return;
    finished = true; unsubscribe(); openingCleanup = null; enter = null;
    endLoading(); showArrivalHint(); onEnter();
  };
  const finish = () => {
    if (!ready) { skipRequested = true; actionLabel('skipped', 'skippedHint'); return; }
    cameraSystem.finish(); complete();
  };
  enter = finish;
  unsubscribe = cameraSystem.subscribe(state => { if (ready && !state.playing) complete(); });
  openingCleanup = () => { finished = true; unsubscribe(); };
  return { ready() {
    if (ready || finished) return;
    ready = true;
    document.body.classList.add('map-interactive');
    cover()?.classList.add('flying');
    clearInterval(tipTimer); tipTimer = null;
    actionLabel('start', 'startHint');
    if (skipRequested) finish();
    else if (!cameraSystem.snapshot().playing) complete();
  } };
}
// Called by boot.js. A new note every few seconds; while the map is being built they change between its parts.
export function startTips(date = new Date()) {
  const el = document.getElementById('map-tip'); if (!el || tipTimer || cover()?.hidden) return;
  const season = SEASON_OF_MONTH[date.getMonth()], mixed = list => list.map(t => [Math.random(), t]).sort((a, b) => a[0] - b[0]).map(v => v[1]);
  const suits = t => t.seasons.split(' ').includes(season);
  const order = [...mixed(TIPS.filter(suits)), ...mixed(TIPS.filter(t => !suits(t)))];
  let index = 0;
  const show = () => { const line = document.createElement('span'); line.textContent = L(order[index++ % order.length]); el.replaceChildren(line); };
  show(); tipTimer = setInterval(show, 8000);
}


// One painted frame; a timer covers a hidden tab or a tool that drives frames by hand.
const painted = () => new Promise(done => {
  const timer = setTimeout(done, 120);
  requestAnimationFrame(() => { clearTimeout(timer); setTimeout(done, 0); });
});
// The picture closes in from the first moment it is shown until the flight takes over, at one steady speed:
// PUSH.to times its size after PUSH.seconds (the same two numbers as css/map.css #stage.ld-push and ld-push).
const PUSH = { to: 1.5, seconds: 36 };
const startPush = () => stage()?.classList.add('ld-push');
// How fast the picture is closing in when it has reached `scale`: the share of its size gained per second.
export const pushRate = scale => scale < PUSH.to ? (PUSH.to - 1) / PUSH.seconds / scale : 0;

// Called by boot.js before the map's code is fetched. opening: whether this visit will open with the flight.
export function showPoster({ opening, date = new Date(), time = null } = {}) {
  if (!opening || !stage()) return;
  const period = ['morning', 'day', 'dusk', 'night'].includes(time) ? time : periodOfHour(date.getHours());
  const img = new Image();
  img.className = 'ld-poster'; img.alt = ''; img.decoding = 'async';
  img.onload = () => { if (!img.isConnected) return; img.classList.add('on'); cover()?.classList.add('early'); startPush(); };
  img.onerror = () => { img.remove(); if (poster === img) poster = null; };
  img.src = new URL(`../assets/opening/${SEASON_OF_MONTH[date.getMonth()]}-${period}.jpg`, import.meta.url).href;
  stage().prepend(img); poster = img;
}
// The label's six marks: the parts already built, and the one being built now.
function showStep(key) {
  const at = Object.keys(STEPS).indexOf(key), marks = document.getElementById('opening-steps');
  if (at < 0 || !marks) return;
  [...marks.children].forEach((mark, i) => { mark.className = i < at ? 'on' : i === at ? 'now' : ''; });
  const text = document.getElementById('opening-step'); if (text) text.textContent = L(STEPS[key]);
}
export async function loadStage(key) {
  const status = document.getElementById('map-loading');
  if (status && STEPS[key]) status.textContent = L(STEPS[key]);
  showStep(key);
  await painted();
}
// Fade an element out over what lies under it. The forced layout fixes the starting value, so the fade begins
// with the next painted frame and then runs without the main thread.
function fadeOut(el, seconds) {
  el.style.transition = 'none'; el.style.opacity = 1; void el.offsetWidth;
  el.style.transition = `opacity ${seconds}s`; el.style.opacity = 0;
}
// main.js has just drawn a picture of what is built so far: it takes over from the poster the first time, and
// afterwards from the picture before it. A WebGL canvas can only be copied in the task that drew it, hence `kept`.
export async function showPicture(canvas) {
  if (poster) { fadeOut(poster, .9); const old = poster; poster = null; setTimeout(() => old.remove(), 1200); }
  else if (kept) {
    if (!veil) { veil = document.createElement('canvas'); veil.className = 'ld-veil'; stage().append(veil); }
    veil.width = kept.width; veil.height = kept.height; veil.getContext('2d').drawImage(kept, 0, 0);
    fadeOut(veil, .7);
  }
  cover()?.classList.add('early'); startPush();
  kept ||= document.createElement('canvas');
  kept.width = canvas.width; kept.height = canvas.height; kept.getContext('2d').drawImage(canvas, 0, 0);
  await painted();
}
// Stop the push where it is and report how far it went (1 = not at all). The stage keeps that size until
// releasePush, which main.js calls in the frame that first draws the camera moved in by the same amount.
export function holdPush() {
  const el = stage(); if (!el?.classList.contains('ld-push')) return 1;
  const scale = new DOMMatrixReadOnly(getComputedStyle(el).transform).a || 1;
  el.style.transform = `scale(${scale})`; el.classList.remove('ld-push');
  return scale;
}
export function releasePush() { const el = stage(); if (el) el.style.transform = ''; veil?.remove(); veil = kept = null; }
// The brief title leaves completely; the map keeps no permanent title panel.
export function endLoading({ immediate = false } = {}) {
  openingCleanup?.(); openingCleanup = null;
  poster?.remove(); poster = null;
  clearInterval(tipTimer); tipTimer = null;
  clearTimeout(arrivalTimer); arrivalTimer = null;
  const body = document.body;
  if (openingKey) removeEventListener('keydown', openingKey); openingKey = null; enter = null;
  const focused = cover()?.contains(document.activeElement);
  for (const el of [cover()]) {
    if (!el) continue;
    el.inert = true;
    if (immediate) el.remove(); else { el.classList.add('done'); setTimeout(() => el.remove(), 550); }
  }
  body.classList.remove('map-interactive');
  if (focused) stage()?.focus({ preventScroll: true });
  if (immediate) { body.classList.remove('map-building', 'map-arriving'); document.getElementById('map-arrival-hint')?.remove(); return; }
  if (body.classList.contains('map-building')) {
    body.classList.add('map-arriving'); body.classList.remove('map-building');
    setTimeout(() => body.classList.remove('map-arriving'), 850);
  }
}
