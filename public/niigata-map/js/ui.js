// The stickers around the map: title, language, seasons, legend, hints, the options panel and the spot card.
import { icon, heroOf } from './icons.js';
import { LITE, QUALITY, QUALITY_NAMES, setQuality, setSceneProfile } from './quality.js';
import { ART, setArt } from './art.js';
import { LENS, setLensBlur } from './cozy-lens.js';
import { STREET_MODE_AVAILABLE, streetModeEnabled, setStreetMode, onStreetModeChange } from './street-mode.js';
import { glyph } from './glyphs.js';
import { inSeason, SEASONS } from './seasons.js';
import { splitIcon } from './place-form.js';
import { D, SPOTS, placeById, placeViewById, spotById } from './data.js';
import { preferredSource } from './place-registry.js';
import { initDiscovery } from './discovery.js';
import { lift, SURF } from './scene.js';
import { heightAt } from './relief.js';
import { S, OPT, $, L, on, emit } from './state.js';
import { renderWhen, updateWhen } from './when.js';

const STARS = { S: 3, A: 2, B: 1 };
export const stars = tier => `<span class="stars">${glyph('star').repeat(STARS[tier])}</span>`;
import { renderLabelText, invalidateCardBounds } from './labels.js';
import { MOTION, movingNow } from './motion-law.js';
import { flyHome, showSpot, flyTo, offset } from './camera.js';
import { stationDisplayName } from './station-names.js';
import { mapShareURL } from './share.js';

const card = $('card');
let creditsOpen = false, motionOpen = false, motionTimer = null;
// the guest trips (data/trips/index.json; trip-mode.js): the plain map or one trip, chosen here; a choice loads the page
// again with ?trip=<id> (or ?trip=none), since a trip sets the season, language and models before anything is drawn
let tripsOpen = false, tripIndex = null;
async function listTrips() {
  const box = $('tripList'); if (!box) return;
  tripIndex ||= await fetch(new URL('../data/trips/index.json', import.meta.url)).then(r => r.ok ? r.json() : null).catch(() => null);
  const N = D.ui.navigation, now = S.tripId || null, row = (id, title, sub) =>
    `<button type="button" data-trip="${id ?? 'none'}" aria-pressed="${now === id}" class="${now === id ? 'on' : ''}"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
  box.innerHTML = row(null, L(N.noTrip), '') + (tripIndex?.trips || []).map(t => row(t.id, L(t.title), L(t.dates))).join('');
  box.querySelectorAll('[data-trip]').forEach(b => { b.onclick = () => {
    const u = new URL(location.href); u.searchParams.set('trip', b.dataset.trip); u.hash = ''; location.assign(u.href);
  }; });
}
// the motion tools in the settings panel: how fast the map's time runs, and what is moving now (motion-law.js)
const MOTION_SPEEDS = [[1, '1×'], [.5, '½'], [.2, '⅕'], [.05, '¹⁄₂₀'], [0, null]];
function showMotion() {
  const box = $('motionNow'); if (!box) return;
  document.querySelectorAll('#motionSpeed button').forEach(b => { const on = +b.dataset.v === MOTION.speed; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  const N = D.ui.navigation, rows = movingNow().map(m => `<div><span>${L(N.motionNames[m.name]) || m.name}</span><b>${m.count > 1 ? '×' + m.count : m.progress === null ? '' : Math.round(m.progress * 100) + '%'}</b></div>`);
  const html = rows.join('') || `<div class="none">${L(N.motionNone)}</div>`;
  if (box.innerHTML !== html) box.innerHTML = html;
}
function watchMotion() {
  clearInterval(motionTimer); motionTimer = null;
  if (motionOpen && !$('legend').hidden) { showMotion(); motionTimer = setInterval(showMotion, 120); }
}

export function renderUI() {
  const T = D.T, N = D.ui.navigation;
  document.documentElement.lang = { zh: 'zh-CN', en: 'en', ja: 'ja' }[S.lang];
  $('langs').setAttribute('aria-label', L(N.language));
  $('langs').querySelectorAll('button').forEach(b => {
    b.classList.toggle('on', b.dataset.l === S.lang); b.setAttribute('aria-pressed', String(b.dataset.l === S.lang));
    b.setAttribute('lang', b.dataset.l); b.setAttribute('aria-label', { zh: '中文', en: 'English', ja: '日本語' }[b.dataset.l]);
  });
  $('langLabel').textContent = L(N.language);
  for (const [id, key] of Object.entries({ bLegend: 'legend', nN: 'compass' })) {
    const el = $(id); el.setAttribute('aria-label', L(N[key])); el.title = L(N[key]);
  }
  $('bLegend').innerHTML = glyph('tune');
  const liteButton = $('bLite'), liteTitle = L(D.ui.quality[LITE ? 'liteOn' : 'liteOff']);
  liteButton.querySelector('.mode-label').textContent = L(D.ui.quality.lite);
  liteButton.classList.toggle('on', LITE);
  liteButton.setAttribute('aria-pressed', String(LITE));
  liteButton.setAttribute('aria-label', liteTitle); liteButton.title = liteTitle;
  document.title = L(T.title);
  $('legendBody').innerHTML = `<div class="r"><i class="rl" style="--c:var(--rail)"></i>${L(T.rail)}</div><div class="r"><i class="d" style="--c:var(--ferry)"></i>${L(T.ferry)}</div>
    <div class="tl"><span>${stars('S')}${L(T.tiers.S)}</span><span>${stars('A')}${L(T.tiers.A)}</span><span>${stars('B')}${L(T.tiers.B)}</span></div>
    <button type="button" class="lmore" id="bShare">${glyph('share')}<span>${L(D.ui.discovery.share)}</span></button><input class="share-link" id="shareLink" readonly hidden aria-label="${L(D.ui.discovery.shareLink)}">
    <button type="button" class="lsw${!LITE ? ' on' : ''}" data-scene-profile aria-pressed="${!LITE}" title="${L(D.ui.quality.note)}"><span>${L(D.ui.quality.full)}</span><i></i></button>
    ${(LITE ? [] : QUALITY_NAMES).map(name => `<button type="button" class="lsw${QUALITY[name] ? ' on' : ''}" data-quality="${name}" aria-pressed="${QUALITY[name]}" title="${L(D.ui.quality.note)}"><span>${L(D.ui.quality[name])}</span><i></i></button>`).join('')}
    <button type="button" class="lsw${streetModeEnabled() ? ' on' : ''}" data-street-mode aria-pressed="${streetModeEnabled()}"${STREET_MODE_AVAILABLE ? '' : ' disabled'} title="${L(D.ui.quality.streetNote)}"><span>${L(D.ui.quality.street)}</span><i></i></button>
    <button type="button" class="lsw${ART.mini ? ' on' : ''}" data-art aria-pressed="${ART.mini}" title="${L(D.ui.quality.artNote)}"><span>${L(D.ui.quality.art)}</span><i></i></button>
    <label class="lrange" title="${L(D.ui.quality.blurNote)}"><span>${L(D.ui.quality.blur)}</span><input type="range" id="lensBlur" min="0" max="1" step="0.05" value="${LENS.blur}"></label>
    <details class="ltrip"${tripsOpen ? ' open' : ''}><summary>${L(N.trips)}</summary><div class="ltrips" id="tripList"></div></details>
    <details class="lmot"${motionOpen ? ' open' : ''}><summary>${L(N.motion)}</summary>
      <div class="mspeed" id="motionSpeed" role="group" aria-label="${L(N.motionSpeed)}">${MOTION_SPEEDS.map(([v, t]) => `<button type="button" data-v="${v}">${t ?? L(N.motionStop)}</button>`).join('')}</div>
      <div class="mnow" id="motionNow"></div></details>
    <details class="lcred"${creditsOpen ? ' open' : ''}><summary>${L(D.ui.credits.title)}</summary><ul>${D.ui.credits.items.map(item =>
      `<li><a href="${item.href}" target="_blank" rel="noopener noreferrer">${L(item.name)}</a><span>${L(item.terms)}</span></li>`).join('')}</ul></details>`;
  $('legend').querySelector('.lcred').ontoggle = e => { creditsOpen = e.target.open; };
  $('legend').querySelector('.lmot').ontoggle = e => { motionOpen = e.target.open; watchMotion(); };
  $('legend').querySelector('.ltrip').ontoggle = e => { tripsOpen = e.target.open; if (tripsOpen) void listTrips(); };
  if (tripsOpen) void listTrips();
  watchMotion();
  renderWhen(); // the season and the time of day, top left (when.js)
  renderLabelText();
  if (S.current) openCard(S.current, true);
  else if (S.place) openPlaceCard(S.place, true);
}

export function applyOpts() {
  document.body.classList.toggle('lean', OPT.lbl === 'lean'); document.body.classList.toggle('flag-app', OPT.flag === 'app');
  SPOTS.forEach(s => s._w = 0);
}

// ---------- the spot card ----------
// best months as words: [4,5,10,11] → "4–5月、10–11月" (ranges may wrap over the new year)
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function bestMonths(ms) {
  const set = new Set(ms), next = m => m % 12 + 1, prev = m => (m + 10) % 12 + 1, runs = [];
  if (set.size === 12) return L(D.T.allYear);
  for (let m = 1; m <= 12; m++) if (set.has(m) && !set.has(prev(m))) { let e = m; while (set.has(next(e))) e = next(e); runs.push([m, e]); }
  const en = S.lang === 'en', one = m => en ? MON[m - 1] : m;
  return runs.map(([a, e]) => (a === e ? one(a) : one(a) + '–' + one(e)) + (en ? '' : '月')).join(en ? ', ' : S.lang === 'ja' ? '・' : '、');
}
export function openCard(s, quiet) {
  const T = D.T;
  S.selectedPlaceId = `spot:${s.id}`;
  if (S.place) { S.place.el?.classList.remove('on'); S.place._w = 0; S.place = null; }
  SPOTS.forEach(x => { x.el.classList.toggle('on', x === s); x._w = 0; }); S.current = s;
  card.style.setProperty('--c', s.color);
  const hero = heroOf(s), ev = s.events[S.season];
  // an ordinary sight has no tier, season or travel estimate of its own: those rows are left out, not made up
  const facts = s.generic ? '' : `    <div class="meta">${ev || inSeason(s) ? `<span class="evchip" style="--sc:${SEASONS[S.season].sc}">${glyph(ev ? 'flag' : 'spark')}${ev ? L(ev) : L(T.hot)}</span>` : ''}
      <span class="best"><b>${L(T.best)}</b>${bestMonths(s.best)}</span></div>
    <div class="go"><div class="go-h">${L(T.from)} · ${L(T.estimate)}</div>
      <div class="go-row">${glyph('shin')}<b>${L(s.byTrain.time)}</b><small>${L(s.byTrain.how)}</small></div>
      <div class="go-row">${glyph('car')}<b>${L(s.byCar.time)}</b><small>${L(s.byCar.how)}</small></div>
    </div>`;
  card.innerHTML = `<div class="hero">${hero ? `<img src="${hero}" alt="">` : icon(s, 'big')}<span class="grab"></span>
      <button class="x" aria-label="${L(D.ui.navigation.close)}">${glyph('close')}</button></div>
    <div class="cbody">
    <h2>${L(s.name)}</h2>
    <div class="sub">${s.generic ? `<b>${L(D.ui.sightTypes[s.type])}</b>` : `${stars(s.tier)}<b>${L(T.tiers[s.tier])}</b>`}${s.town ? `<span class="dot"></span>${glyph('pin')}${L(s.town)}` : ''}</div>
    ${S.lang !== 'ja' && s.name.ja ? `<p class="native-name" lang="ja">${escapeText(s.name.ja)}</p>` : ''}
    <p class="what">${L(s.what)}</p>
    ${facts}
    ${destinationBlock(`spot:${s.id}`)}
    ${sourceLink(preferredSource(placeById(`spot:${s.id}`), S.lang))}
    </div>`;
  if (card._s !== s) { card.classList.remove('full'); card.scrollTop = 0; } card._s = s;
  clearTimeout(card._t); card.classList.remove('out');
  card.hidden = false; card.querySelector('.x').onclick = closeCard;
  card.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => emit('select-place', b.dataset.go); });
  invalidateCardBounds();
  // wait a frame so the card has its real size, then frame the model in the space the card leaves free
  // (where it will be once slid in: offset sizes ignore the slide)
  if (!quiet) requestAnimationFrame(() => { if (S.current !== s) return; const l = card.offsetLeft, tp = card.offsetTop, w = card.offsetWidth, h = card.offsetHeight;
    showSpot(s, { left: l, top: tp, right: l + w, bottom: tp + h, width: w, height: h }); });
}
// The destination a place belongs to, and the other sights there: tap one to go to it.
function destinationBlock(placeId) {
  const d = D.destinationOf?.(placeId); if (!d) return '';
  const others = [d.anchor, ...d.sights].filter(id => id && id !== placeId).map(id => [id, placeById(id)]).filter(([, place]) => place);
  if (!others.length) return '';
  return `<div class="dest"><div class="go-h">${escapeText(L(d.name))} · ${escapeText(L(D.ui.destination.also))}</div><div class="dest-list">${
    others.map(([id, place]) => `<button type="button" data-go="${escapeText(id)}">${escapeText(splitIcon(L(place.name))[1])}</button>`).join('')}</div></div>`;
}
const escapeText = value => String(value).replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
function sourceLink(value) {
  if (!value) return '';
  let url;
  try { url = new URL(value); } catch { return ''; }
  if (url.protocol !== 'https:') return '';
  return `<a class="place-source" href="${escapeText(url.href)}" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">↗</span>${L(D.ui.placeDetails.source)}</a>`;
}

// The map uses one shared card for landmarks, stations, beaches and close-up facilities.
// Unlike a tourist spot, these objects have no fabricated popularity tier or travel-time estimate.
export function openPlaceCard(x, quiet = false) {
  if (S.place && S.place !== x) { S.place.el?.classList.remove('on'); S.place._w = 0; }
  SPOTS.forEach(s => { s.el.classList.remove('on'); s._w = 0; });
  S.current = null; S.place = x; S.selectedPlaceId = x.placeId || null; x.el?.classList.add('on'); x._w = 0;
  const labels = D.ui.placeDetails;
  const isStation = x.k === 'sta', isBeach = x.k === 'beach', isPort = placeById(x.placeId)?.kind === 'port' || (!x.placeId && x.k === 'sado' && /港$/.test(x.n?.ja || ''));
  // a name's leading picture is the card's icon, as it is the flag's (place-form.js)
  const [picture, label] = isStation ? [null, stationDisplayName(x.n, D.ui.stationNames, S.lang)] : splitIcon(L(x.n));
  const japanese = isStation ? stationDisplayName(x.n, D.ui.stationNames, 'ja') : x.n?.ja;
  const kind = isStation ? labels.station : isBeach ? labels.beach : isPort ? labels.harbor : x.k === 'area' ? labels.facility : labels.landmark;
  const description = x.info ? L(x.info) : isStation ? L(labels.railwayInfo) : isBeach ? L(labels.beachInfo) : '';
  const secondary = isBeach && x.info ? L(labels.beachInfo) : '';
  const shinkansen = isStation && D['network-meta']?.shinStops?.includes(x.n);
  const source = preferredSource(placeById(x.placeId), S.lang) || x.source;
  const mark = isStation ? glyph('shin') : isBeach ? glyph('beach') : isPort ? glyph('ferry') : picture ? escapeText(picture) : glyph('pin');
  card.style.setProperty('--c', isStation ? '#4f8c79' : isBeach ? '#4098af' : '#c4a277');
  card.innerHTML = `<div class="hero"><span class="place-hero-icon">${mark}</span><span class="grab"></span>
      <button class="x" aria-label="${escapeText(L(D.ui.navigation.close))}">${glyph('close')}</button></div>
    <div class="cbody"><h2>${escapeText(label)}</h2>
      <div class="sub">${glyph('pin')}${escapeText(L(kind))}${shinkansen ? ` · ${escapeText(L(D.ui.route.shin))}` : ''}</div>
      ${S.lang !== 'ja' && japanese && japanese !== label ? `<p class="native-name" lang="ja">${escapeText(japanese)}</p>` : ''}
      ${description ? `<p class="what">${escapeText(description)}</p>` : ''}
      ${secondary ? `<p class="place-note">${escapeText(secondary)}</p>` : ''}
      ${destinationBlock(x.placeId)}
      ${sourceLink(source)}
    </div>`;
  if (card._s !== x) { card.classList.remove('full'); card.scrollTop = 0; } card._s = x;
  clearTimeout(card._t); card.classList.remove('out');
  card.hidden = false; card.querySelector('.x').onclick = closeCard;
  card.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => emit('select-place', b.dataset.go); }); invalidateCardBounds();
}
// the card slides back out to its edge, then hides
export function closeCard() {
  card._s = null; S.current = null; S.selectedPlaceId = null; if (S.place) { S.place.el?.classList.remove('on'); S.place._w = 0; S.place = null; }
  SPOTS.forEach(x => { x.el.classList.remove('on'); x._w = 0; });
  if (card.hidden) return;
  card.classList.add('out'); clearTimeout(card._t);
  card._t = setTimeout(() => { card.hidden = true; card.classList.remove('out'); invalidateCardBounds(); }, 240);
}

// Copy a link that opens this exact view: place, season, time of day and trip included.
async function shareView(button) {
  const text = button.querySelector('span'), link = $('shareLink'), say = key => { text.textContent = L(D.ui.discovery[key]); setTimeout(() => { if (text.isConnected) text.textContent = L(D.ui.discovery.share); }, 3500); };
  let url; try { url = mapShareURL(); } catch { say('shareUnavailable'); return; }
  try { history.replaceState(null, '', url); } catch {}
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
    await navigator.clipboard.writeText(url); link.hidden = true; say('copied');
  } catch { link.value = url; link.hidden = false; link.focus(); link.select(); say('copyManually'); }
}

// All entrances resolve the same stable ID. Quiet selection is used by replay/share to preserve its camera.
export function openPlaceById(id, { quiet = false } = {}) {
  if (!id) { closeCard(); return true; }
  const place = placeById(id); if (!place) { closeCard(); return false; }
  if (place.kind === 'spot') { const spot = spotById(place.spotId); if (!spot) return false; openCard(spot, quiet); return true; }
  const view = placeViewById(id) || { placeId: id, n: place.stationName || place.name,
    k: { station: 'sta', beach: 'beach', port: 'sado', landmark: 'lm' }[place.kind],
    at: place.display, info: place.info, source: preferredSource(place, S.lang) };
  openPlaceCard(view, true);
  if (!quiet) flyTo(lift(...place.display, SURF + heightAt(...place.display)), Math.max(12, Math.min(25, offset().length())));
  return true;
}

export function initUI() {
  onStreetModeChange(enabled => {
    const button = document.querySelector('[data-street-mode]'); if (!button) return;
    button.classList.toggle('on', enabled); button.setAttribute('aria-pressed', String(enabled));
  });
  // a place was tapped: add/remove it in the trip calculator, or open its card
  on('pick', s => openPlaceById(s.placeId || `spot:${s.id}`));
  on('pick-place', x => x.placeId ? openPlaceById(x.placeId) : openPlaceCard(x));
  on('select-place', (id, options) => openPlaceById(id, options));
  initDiscovery();
  // phones: the card is a bottom sheet — tap or drag its picture up to read everything, down to put it away
  let y0 = null;
  card.addEventListener('pointerdown', e => { y0 = e.target.closest('.hero') && !e.target.closest('.x') ? e.clientY : null; });
  addEventListener('pointerup', e => {
    if (y0 == null) return; const dy = e.clientY - y0; y0 = null;
    if (innerWidth > 820 || card.hidden) return;
    const full = card.classList.contains('full');
    if (dy < -30 || (Math.abs(dy) < 6 && !full)) card.classList.add('full');
    else if (dy > 40 || Math.abs(dy) < 6) { if (full) card.classList.remove('full'); else closeCard(); }
  });
  on('season', () => {
    updateWhen();
    renderLabelText(); if (S.current) openCard(S.current, true); else if (S.place) openPlaceCard(S.place, true);
  });
  on('lang', renderUI);
  $('nN').addEventListener('dblclick', () => { closeCard(); flyHome(); }); // the compass: a click turns north up (camera.js), a double click shows the whole map
  // the legend hides behind a small settings button (user 11-06: fewer white boxes; 11-11: the settings picture, not a ?);
  // the rarely used pieces live inside it
  const legend = $('legend'), showLegend = open => { legend.hidden = !open; $('bLegend').setAttribute('aria-expanded', String(open)); $('bLegend').classList.toggle('on', open); watchMotion(); };
  $('bLegend').onclick = () => showLegend(legend.hidden);
  $('bLite').onclick = () => setSceneProfile(LITE); // visible without opening settings
  legend.addEventListener('input', e => { if (e.target.id === 'lensBlur') setLensBlur(e.target.value); }); // close-view blur: at once, and kept (cozy-lens.js)
  legend.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'bShare') void shareView(b);
    else if (b.hasAttribute('data-scene-profile')) setSceneProfile(LITE);
    else if (b.dataset.quality) setQuality(b.dataset.quality, !QUALITY[b.dataset.quality]); // saves and loads the page again (quality.js)
    else if (b.hasAttribute('data-street-mode')) setStreetMode(!streetModeEnabled());
    else if (b.hasAttribute('data-art')) setArt(!ART.mini, LITE); // saves and loads the page again (art.js)
    if (b.parentElement.id === 'motionSpeed') { MOTION.speed = +b.dataset.v; showMotion(); }
  });
  document.addEventListener('pointerdown', e => { if (!legend.hidden && !legend.contains(e.target) && !$('bLegend').contains(e.target)) showLegend(false); });
  // Escape puts away one thing at a time: the open legend first (capture), then a drawing tool (route.js), then the card
  const escape = e => e.key === 'Escape' && !e.defaultPrevented && !e.target?.closest?.('input,textarea,select');
  addEventListener('keydown', e => { if (escape(e) && !legend.hidden) { e.preventDefault(); showLegend(false); $('bLegend').focus(); } }, true);
  addEventListener('keydown', e => { if (escape(e) && !card.hidden) { e.preventDefault(); closeCard(); } });
}

