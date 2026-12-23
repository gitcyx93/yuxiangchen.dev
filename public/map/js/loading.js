// The start menu, and the state of the page until the map is in use.
// The menu asks two things on one card: the language, then the picture quality and the sound. It is up before any of
// the map's code, which loads behind it; Start goes straight to the map, or shows what is being built until it is
// there. It comes on every visit, with the last answers already picked.
import { decodeMapState } from './share-state.js';
import { LITE, QUALITY_MODE, setQualityPreset, setSceneProfile } from './quality.js';
import { reducedMotion } from './motion-law.js';
import { $, L, on } from './state.js';
import { soundMuted, setSoundMuted } from './sound-setting.js';
import { chosenTrip } from './trip-plan.js';
import { PAGE, STEPS, QUALITY_LABELS } from './page-text.js';

// Not for tools, saved and shared views, guest trips, an address that names its own quality, or reduced motion.
export const menuWanted = (query = new URLSearchParams(location.search)) =>
  !['clean', 'dev', 'perf', 'review', 'camera', 'view', 'show', 'bakeForest', 'bakeTerrain', 'bakeFields', 'quality', 'preset'].some(key => query.has(key)) &&
  (!query.has('preview') || query.has('fresh')) && !globalThis.NIIGATA_SCENE_RECIPE && !decodeMapState(location.hash) &&
  !chosenTrip(location.search, globalThis.NIIGATA_TRIP) && !reducedMotion();

// A quality is compiled in, so another one loads the page again; this brings the menu back where it was.
const RESUME_KEY = 'nm-menu-resume';
const quality = LITE ? 'lite' : QUALITY_MODE;
const menu = () => $('start-menu');
let building = 'data', pressed = false, ready = false, arrivalTimer = null;

function paint() {
  if (!menu()) return;
  const mark = (selector, chosen) => menu().querySelectorAll(selector).forEach(button => {
    const picked = chosen(button); button.classList.toggle('on', picked); button.setAttribute('aria-pressed', String(picked));
  });
  mark('[data-quality]', button => button.dataset.quality === quality);
  mark('[data-sound]', button => (button.dataset.sound === 'off') === soundMuted());
  menu().querySelectorAll('[data-quality]').forEach(button => { button.textContent = L(QUALITY_LABELS[button.dataset.quality]); });
  $('menu-quality-note').textContent = L(PAGE[quality === 'lite' ? 'qualityLite' : quality === 'auto' ? 'qualityAuto' : 'qualityFixed']);
  const start = $('menu-start'), waiting = pressed && !ready;
  start.querySelector('span').textContent = L(waiting ? STEPS[building] : PAGE.start);
  start.classList.toggle('waiting', waiting);
  start.style.setProperty('--built', ready ? 1 : Object.keys(STEPS).indexOf(building) / Object.keys(STEPS).length);
}
function showQuestion(options) {
  $('menu-language').hidden = options; $('menu-options').hidden = !options;
}
function chooseQuality(id) {
  if (id === quality) return;
  try { sessionStorage.setItem(RESUME_KEY, '1'); } catch { /* the menu starts again at the language */ }
  if (id === 'lite') setSceneProfile(false); else setQualityPreset(id);
}
// Called by boot.js, which also answers the language buttons (they are the same as the settings panel's).
export function initMenu() {
  const el = menu(); if (!el) return;
  if (!menuWanted()) { el.remove(); return; }
  let resumed = false;
  try { resumed = sessionStorage.getItem(RESUME_KEY) === '1'; sessionStorage.removeItem(RESUME_KEY); } catch { /* from the start */ }
  el.querySelectorAll('[data-l]').forEach(button => button.addEventListener('click', () => {
    showQuestion(true); $('menu-start').focus({ preventScroll: true });
  }));
  el.querySelectorAll('[data-quality]').forEach(button => { button.onclick = () => chooseQuality(button.dataset.quality); });
  el.querySelectorAll('[data-sound]').forEach(button => { button.onclick = () => setSoundMuted(button.dataset.sound === 'off'); });
  $('menu-back').onclick = () => { showQuestion(false); el.querySelector('[data-l].on')?.focus({ preventScroll: true }); };
  $('menu-start').onclick = () => { pressed = true; if (ready) enter(); else paint(); };
  on('lang', paint); on('sound', paint);
  showQuestion(resumed); paint(); el.hidden = false;
  el.querySelector('.sm-card').focus({ preventScroll: true });
}
// main.js: the first live picture is on the screen.
export function mapReady() {
  if (ready || !menu()) return;
  ready = true;
  if (pressed) enter(); else paint();
}
function enter() { endLoading(); showArrivalHint(); }

function showArrivalHint() {
  const hint = $('map-arrival-hint'); if (!hint) return;
  hint.hidden = false;
  const dismiss = () => {
    clearTimeout(arrivalTimer);
    if (hint.contains(document.activeElement)) $('stage')?.focus({ preventScroll: true });
    hint.remove();
  };
  hint.querySelector('button').onclick = dismiss;
  arrivalTimer = setTimeout(dismiss, 6500);
}

// One painted frame; a timer covers a hidden tab or a tool that drives frames by hand.
const painted = () => new Promise(done => {
  const timer = setTimeout(done, 120);
  requestAnimationFrame(() => { clearTimeout(timer); setTimeout(done, 0); });
});
// The map is built in parts, with a painted frame before each one, so the menu goes on answering.
export async function loadStage(key) {
  building = key;
  const status = $('map-loading'); if (status) status.textContent = L(STEPS[key]);
  paint();
  await painted();
}
// The menu goes and the map's own controls come in; `immediate` for pages without a menu and for a failed start.
export function endLoading({ immediate = false } = {}) {
  clearTimeout(arrivalTimer); arrivalTimer = null;
  const body = document.body, el = menu(), focused = el?.contains(document.activeElement);
  if (el) {
    el.inert = true;
    if (immediate) el.remove(); else { el.classList.add('done'); setTimeout(() => el.remove(), 350); }
  }
  if (focused) $('stage')?.focus({ preventScroll: true });
  if (immediate) { body.classList.remove('map-building', 'map-arriving'); $('map-arrival-hint')?.remove(); return; }
  if (body.classList.contains('map-building')) {
    body.classList.add('map-arriving'); body.classList.remove('map-building');
    setTimeout(() => body.classList.remove('map-arriving'), 850);
  }
}
