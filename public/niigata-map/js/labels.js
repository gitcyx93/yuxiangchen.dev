// Everything written on the map: flags, route times, town and place names, the scale bar, the Sado chip.
// They are HTML elements laid over the 3D view, so text stays crisp at any zoom.
import { ART } from './art.js';
import { placeGlyph } from './glyphs.js';
import { icon } from './icons.js';
import { glyph } from './glyphs.js';
import * as THREE from 'three';
import { camera, controls, lift, SURF, SEA } from './scene.js';
import { D, SPOTS, bindPlaceView } from './data.js';
import { mapPlaceId, mapPlaceKind, stationPlaceId } from './place-registry.js';
import { MAP_SIGHT_COLOUR, splitIcon } from './place-form.js';
import { S, OPT, $, L, on, emit } from './state.js';
import { RULER_LABEL_AT } from './world.js';
import { heightAt } from './relief.js';
import { DETAIL_DIST } from './details.js';
import { BEACH_LABELS, BEACH_DIST } from './shore.js';
import { PEAK_LABELS, FAR_LABELS } from './beyond.js';
import { LOCAL_LABELS } from './beyond-local.js';
import { inSeason, offSeason, SEASONS } from './seasons.js';
import { flyTo, offset, stopCameraMotion } from './camera.js';
import { CITY_LANDMARK, cityLandmarkFocus, objectPose } from './city-landmark.js';
import { STATION_NAME, isHub } from './transport.js';
import { stationDisplayName } from './station-names.js';
import { spotVisibleUntil, WITHIN, pixelsOf, flagForm } from './show-law.js';
import { CITY_VIEW } from './city-view.js';
import { renderer } from './scene.js';
import { getGeographicLabels, geoLabelPose } from './geographic-labels.js';

const labels = $('labels'), card = $('card');
const INFO_DIST = WITHIN.placeInfo; // camera distance
const tagEls = [], cityEls = [], placeEls = [], geographicEls = [];
const geography = getGeographicLabels();
const namedRivers = new Set(geography.filter(x => x.kind === 'river').map(x => x.name.ja));
let rulerEl;
let compactCityLabels = false;
const labelOwners = new WeakMap();
let cardBounds = null, cardBoundsDirty = true, cardAnimating = false;
const sizes = new ResizeObserver(entries => entries.forEach(({ target }) => {
  if (target === card) invalidateCardBounds();
  else { const o = labelOwners.get(target); if (o) o._w = 0; }
}));
function watchSize(o) { labelOwners.set(o.el, o); sizes.observe(o.el, { box: 'border-box' }); }
function invalidateSizes() {
  for (const group of [SPOTS, tagEls, cityEls, placeEls, geographicEls]) group.forEach(o => o._w = 0);
  invalidateCardBounds();
}
export function invalidateCardBounds() { cardBoundsDirty = true; }
function readCardBounds() {
  if (card.hidden) { cardBounds = null; return null; }
  if (!cardBounds || cardBoundsDirty || cardAnimating) {
    cardBounds = card.getBoundingClientRect(); cardBoundsDirty = false;
  }
  return cardBounds;
}
// rough box around Sado, for place names that belong to the Sado feature
const onSadoBox = ([lo, la]) => lo > 138.15 && lo < 138.62 && la > 37.76 && la < 38.36;
// Markers which visually invite a tap must actually be keyboard- and pointer-accessible.
function bindPlace(x) {
  x.el.type = 'button';
  if (x.placeId) bindPlaceView(x.placeId, x);
  x.el.onclick = () => { if (!S.dragged) emit('pick-place', x); };
  x.el.onpointerenter = x.el.onpointerleave = () => { x._w = 0; };
}

function focusNiigataCity() {
  if (S.dragged || S.planning || S.trainTool || !CITY_LANDMARK.active) return;
  const { target, distance, polarAngle, bearing } = cityLandmarkFocus();
  const position = target.clone().add(new THREE.Vector3().setFromSpherical(
    new THREE.Spherical(distance, polarAngle, bearing * Math.PI / 180)));
  stopCameraMotion();
  flyTo(target, null, position);
}

export function initLabels() {
  const el = (tag, cls) => { const e = document.createElement(tag); e.className = cls; labels.appendChild(e); return e; };
  D.map.routes.forEach(r => r.tags.forEach(t => {
    const e = el('div', 'tag'); e.style.setProperty('--c', r.kind === 'rail' ? 'var(--rail)' : 'var(--ferry)');
    tagEls.push({ el: e, t, pos: lift(...t.lonlat, r.kind === 'rail' ? SURF + 1.6 : SEA + .6) });
  }));
  D.map.cities.forEach(c => {
    const cityLandmark = CITY_LANDMARK.active && c.name.ja === '新潟市';
    const e = el(cityLandmark ? 'button' : 'div', cityLandmark ? 'place lm clickable' : 'city');
    if (cityLandmark) {
      e.type = 'button'; e.dataset.cityLandmark = 'niigata'; e.onclick = focusNiigataCity;
    }
    cityEls.push({ el: e, n: c.name, cityLandmark, pos: lift(...c.lonlat, SURF + heightAt(...c.lonlat) + .1) });
  });
  D.map.places.forEach(p => {
    // The river's visible segment now chooses its label anchor; keep other place data unchanged.
    if (p.kind === 'river' && namedRivers.has(p.name.ja)) return;
    // ways to get there (harbours, the airport) are plain names: only a sight is tapped (place-form.js)
    const interactive = p.kind === 'lm' && p.sight !== false, way = !interactive && (p.kind === 'lm' || mapPlaceKind(p) === 'port');
    // a mountain, a lake or a bay that is a sight wears the same flag as the other places worth visiting (place-form.js)
    const sight = p.kind === 'lm' && p.sight !== false;
    const x = { el: el(interactive ? 'button' : 'div', sight ? 'pin B sight' : 'place' + (way && p.kind === 'lm' ? ' way' : p.kind ? ' ' + p.kind : '')),
      pin: sight, colour: MAP_SIGHT_COLOUR.landmark,
      placeId: interactive || way ? mapPlaceId(p) : null, n: p.name, k: p.kind, info: p.info, source: p.source, at: p.lonlat, sado: onSadoBox(p.lonlat),
      pos: lift(...p.lonlat, p.height ?? (p.kind === 'sea' ? SEA + .3 : SURF + heightAt(...p.lonlat) + .6)) };
    if (interactive) bindPlace(x); else if (way) bindPlaceView(x.placeId, x);
    placeEls.push(x);
  });
  // Original station identifiers remain Japanese (transport data); the on-screen name is localized.
  const seenStations = new Set();
  (D.transport?.stations || []).forEach(s => {
    if (!isHub(s.n) || seenStations.has(s.n)) return;
    seenStations.add(s.n);
    const x = { el: el('div', 'place sta'), placeId: stationPlaceId(s.n), n: s.n, k: 'sta', at: s.at, within: STATION_NAME.trunk,
      pos: lift(...s.at, SURF + heightAt(...s.at) + .16) };
    bindPlaceView(x.placeId, x); placeEls.push(x);
  });
  // Each beach label now points to the same source-backed beach data as the scene geometry.
  BEACH_LABELS.forEach(b => {
    const x = { el: el('button', 'pin B sight'), pin: true, colour: MAP_SIGHT_COLOUR.beach, placeId: `beach:${b.id}`, n: b.name, k: 'beach', info: b.info,
      source: b.source, at: b.at, icon: glyph('beach'), pos: new THREE.Vector3(b.x, b.y, b.z) };
    bindPlace(x); placeEls.push(x);
  });
  // the famous mountains beyond the border (beyond.js): their names only, faint and soft like the land they stand on
  PEAK_LABELS.forEach(p => placeEls.push({ el: el('div', 'place peak'), n: p.name, k: 'peak', pos: p.pos }));
  // the Aizu basin (beyond-local.js): its towns and places, in the same soft style
  LOCAL_LABELS.forEach(p => placeEls.push({ el: el('div', 'place peak local ' + p.kind), n: p.name, k: 'peak', pos: p.pos }));
  FAR_LABELS.forEach(p => placeEls.push({ el: el('div', 'place far'), n: p.name, k: 'peak', pos: lift(...p.at, SURF + heightAt(...p.at) + .8) }));
  geography.forEach(label => {
    const e = el('div', `geographic ${label.kind}`); e.dataset.geoId = label.id;
    geographicEls.push({ el: e, label });
  });
  rulerEl = el('div', 'ruler');
  SPOTS.forEach(s => {
    const b = el('button', 'pin ' + s.tier); b.style.setProperty('--c', s.color);
    b.onclick = e => { if (S.dragged) return; if (e.target.closest('.more') && s._cl.length) { zoomCluster(s); return; } emit('pick', s); };
    b.onpointerenter = b.onpointerleave = () => { s._w = 0; }; // far-view hover reveals the name
    s.el = b; s._cl = []; bindPlaceView(`spot:${s.id}`, s);
  });
  // a model is tapped like its flag; the pointer shows it
  const stage = renderer.domElement;
  stage.addEventListener('click', e => { if (S.dragged || document.body.classList.contains('train-tool')) return; const s = spotAt(e.clientX, e.clientY); if (s) emit('pick', s); });
  let hoverAt = 0;
  stage.addEventListener('pointermove', e => { if (e.buttons || e.timeStamp - hoverAt < 80) return; hoverAt = e.timeStamp; stage.style.cursor = spotAt(e.clientX, e.clientY) ? 'pointer' : ''; });
  on('icon', s => { const el = s.el?.querySelector('.em'); if (el) el.outerHTML = icon(s, 'em', false); s._w = 0; });
  for (const group of [SPOTS, tagEls, cityEls, placeEls, geographicEls]) group.forEach(watchSize);
  sizes.observe(card, { box: 'border-box' });
  window.addEventListener('resize', invalidateSizes);
  window.visualViewport?.addEventListener('resize', invalidateSizes);
  document.fonts.ready.then(invalidateSizes);
  document.fonts.addEventListener('loadingdone', invalidateSizes);
  // The card's short pop animation changes its visual bounds without resizing its box.
  card.addEventListener('animationstart', e => { if (e.target === card) { cardAnimating = true; invalidateCardBounds(); } });
  const animationDone = e => { if (e.target === card) { cardAnimating = false; invalidateCardBounds(); } };
  card.addEventListener('animationend', animationDone); card.addEventListener('animationcancel', animationDone);
}

// the little place names inside an area pack, shown while the pack is
export function addAreaPlaces(a) {
  a.places.forEach(p => {
    const e = document.createElement('button'); e.className = 'place lm clickable'; labels.appendChild(e);
    const x = { el: e, n: p.name, info: p.info, icon: p.icon, k: 'area', area: a, ring: p.ring, at: p.lonlat, sado: onSadoBox(p.lonlat), pos: lift(...p.lonlat, SURF + heightAt(...p.lonlat) + (p.h ?? .3)) };
    bindPlace(x); if (p.info) e.classList.add('fac'); placeText(x); placeEls.push(x); watchSize(x);
  });
}

// a place's label: its name, with an icon and a line of what a visitor needs to know (close-up facilities)
const esc = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
function placeText(x) {
  const name = x.k === 'sta' ? stationDisplayName(x.n, D.ui.stationNames, S.lang) : L(x.n);
  // The full descriptions belong in the card, not in a potentially crowded beach label.
  if (x.pin) { // the flag of a sight the map itself draws: the same parts as a place's flag (renderPins)
    const [picture, plain] = splitIcon(name);
    x.el.style.setProperty('--c', x.colour);
    x.el.innerHTML = `<span class="bub">${ART.model ? `<span class="em flat">${typeof x.icon === 'string' && x.icon.startsWith('<svg') ? x.icon : glyph(placeGlyph({ emoji: picture, type: x.type }))}</span>` : `<span class="em">${x.icon || esc(picture || '') || glyph('pin')}</span>`}<span class="nm">${esc(plain)}</span></span><span class="tail"></span>`;
    x.el.setAttribute('aria-label', plain); return;
  }
  x.el.innerHTML = (x.icon ? `<i>${x.icon}</i>` : '') + esc(name)
    + (x.k === 'area' && x.info ? `<small>${esc(L(x.info))}</small>` : '');
  if (x.el.tagName === 'BUTTON') x.el.setAttribute('aria-label', name);
}
export function renderLabelText() {
  tagEls.forEach(x => { x.el.innerHTML = `${L(x.t.title)}<b>${L(x.t.time)}</b>`; x._w = 0; });
  cityEls.forEach(x => {
    x.el.innerHTML = (x.cityLandmark ? '' : '<i></i>') + esc(L(x.n));
    if (x.cityLandmark) x.el.setAttribute('aria-label', L(x.n));
    x._w = 0;
  });
  placeEls.forEach(x => { placeText(x); x._w = 0; });
  geographicEls.forEach(x => { x.el.textContent = L(x.label.name); x._w = 0; });
  rulerEl.innerHTML = L(D.T.ruler);
  renderPins();
}

// From afar a destination's flag says where to go (the destination's name); close up, which place it is.
const flagName = (s, dist) => L(s.signature && dist > WITHIN.sight && s.destination ? s.destination.name : s.shortName || s.name);
// The place whose model is under a point of the screen, for tapping a model itself (its flag may have stepped back).
const hit = new THREE.Vector3();
function spotAt(x, y) {
  let best = null, bestD = Infinity;
  for (const s of SPOTS) {
    if (!s.model?.visible || !((s._fv ?? 1) > .5) || !s.top) continue;
    const foot = s.nativeFocus || s.model.position, depth = camera.position.distanceTo(foot);
    hit.set(foot.x, (foot.y + s.top.y) / 2, foot.z).project(camera); if (hit.z > 1 || hit.z < -1) continue;
    const sx = (hit.x * .5 + .5) * innerWidth, sy = (-hit.y * .5 + .5) * innerHeight;
    const reach = Math.max(16, pixelsOf(Math.max(s.radius || .3, (s.top.y - foot.y) / 2), depth, CITY_VIEW.pixelScale)), d = Math.hypot(x - sx, y - sy);
    if (d < reach && d < bestD) { best = s; bestD = d; }
  }
  return best;
}
export function renderPins() {
  const T = D.T, dist = camera.position.distanceTo(controls.target);
  document.body.style.setProperty('--season', SEASONS[S.season].sc);
  SPOTS.forEach(s => {
    const ev = s.events[S.season], hot = inSeason(s);
    s.el.classList.toggle('hot', hot); s.el.classList.toggle('off', offSeason(s));
    s.el.setAttribute('aria-label', L(s.name) + ' · ' + L(s.generic ? D.ui.sightTypes[s.type] : T.tiers[s.tier]));
    // one badge at most (ui-v2, user 11-06): +N for a merged group, else a flag/sparkle in season, else a star for the top tier;
    // the event's words show on hover and in the card
    const mark = hot ? glyph(ev ? 'flag' : 'spark') : s.tier === 'S' ? glyph('star') : '';
    s.el.innerHTML = `<span class="ev">${hot ? (ev ? L(ev) : L(T.hot)) : ''}</span><span class="bub"><span class="more" title="${L(D.ui.options.more)}"></span>`
      + (mark ? `<span class="mark ${hot ? 'm-hot' : 'm-top'}">${mark}</span>` : '')
      + `${icon(s, 'em', s === S.current || dist <= spotVisibleUntil(s))}<span class="nm">${esc(flagName(s, dist))}</span></span><span class="tail"></span>`;
    s.el.classList.toggle('sig', !!s.signature); s.el.classList.toggle('named', s.flag === 'name');
    s._far = s.signature && dist > WITHIN.sight; s._w = 0; s._n = -1;
  });
}

// lean labels: tap “+N” to zoom into the group
function zoomCluster(s) {
  const c = s.top.clone(); s._cl.forEach(o => c.add(o.top)); c.divideScalar(s._cl.length + 1).setY(SURF);
  flyTo(c, Math.max(controls.minDistance, offset().length() * .45));
}

// ---------- decluttering: higher-priority labels win, lower ones fade out ----------
const v = new THREE.Vector3();
export function layoutLabels(dist, t) {
  if (!CITY_LANDMARK.active || CITY_LANDMARK.blend < .35) compactCityLabels = false;
  else if (CITY_LANDMARK.blend > .55) compactCityLabels = true;
  // updateTabletop sets this frame's opacity before layout. Empty means the default, not zero;
  // arrival/scene CSS can still animate a zero inline opacity, so keep positioning during those transitions.
  const opacity = labels.style.opacity;
  if (opacity !== '' && Number(opacity) === 0 && !document.body.classList.contains('map-arriving')
    && !document.body.classList.contains('in-scene')) return;
  let items = []; const W = innerWidth, H = innerHeight, lean = OPT.lbl === 'lean';
  const cityMemberSelected = S.current?.id === 'piabandai'
    || S.selectedPlaceId === 'spot:piabandai' || S.selectedPlaceId === 'station:新潟';
  const cb = readCardBounds(), positioned = [];
  const gone = el => el.classList.add('gone');
  const add = (o, el, p, prio, anchor, dy = 0) => {
    v.copy(p).project(camera); if (v.z > 1 || v.z < -1) { gone(el); return; }
    const x = (v.x * .5 + .5) * W, y = (-v.y * .5 + .5) * H;
    const it = { o, el, x, y, dy, prio, anchor }; items.push(it); positioned.push(it); return it;
  };
  // A guest trip puts away the places' flags, the region tags and every name but the peaks' and the local ones
  // (css/map.css .trip-mode): what is not shown is not laid out either, and takes no room from the names that are.
  const trip = S.tripMode;
  if (!trip) SPOTS.forEach((s, i) => {
    s._clN = [];
    let pr = s.generic ? 9 : { S: 30, A: 20, B: 10 }[s.tier];
    if (s.el.classList.contains('hot')) pr += 4; if (s.el.classList.contains('off')) pr -= 4;
    if (s === S.current || s.el.classList.contains('on')) pr = 100;
    const cityMarket = CITY_LANDMARK.active && s.id === 'piabandai';
    if (cityMarket && compactCityLabels && pr < 100) { gone(s.el); return; }
    // a place shows wherever there is room for its model, and within showWithin in data/spots.json if given
    const lodHide = s.crowded || (s.site?.view?.distance ?? dist) > spotVisibleUntil(s);
    if (lodHide && pr < 100) { gone(s.el); return; }
    const anchor = cityMarket ? objectPose('market')?.labelPosition || s.top : s.top;
    // the flag's form follows the model's height on screen (show-law.js FLAG_FORMS); the open place keeps its flag
    const form = flagForm(pixelsOf(Math.max(.2, s.top.y - (s.ground ?? SURF)), camera.position.distanceTo(s.top), CITY_VIEW.pixelScale), s.flag);
    const far = !!s.signature && dist > WITHIN.sight;
    if (form !== s.flag || far !== s._far) {
      s.flag = form; s._far = far; s.el.classList.toggle('named', form === 'name');
      const nm = s.el.querySelector('.nm'); if (nm) nm.textContent = flagName(s, dist); s._w = 0;
    }
    if (form === 'none' && pr < 100) { gone(s.el); return; }
    const it = add(s, s.el, anchor, pr, 'bottom', Math.sin(t * 2 + i) * 1.5); if (it) it.spot = s;
  });
  // (flags are no longer merged by nearness on screen: a destination is the group, and close up a crowded flag steps back)
  if (!trip) SPOTS.forEach(s => {
    s._cl = s._clN;
    if (s._n !== s._cl.length) { s._n = s._cl.length; const m = s.el.querySelector('.more'); if (m) m.textContent = s._n ? '+' + s._n : ''; s._w = 0; }
  });
  if (!trip) tagEls.forEach(x => { if (lean && (dist > WITHIN.regionTag[0] || dist < WITHIN.regionTag[1])) { gone(x.el); return; } add(x, x.el, x.pos, 15, 'center'); });
  placeEls.forEach(x => {
    if (trip && !(x.inTrip ??= x.el.classList.contains('peak'))) return;
    const cityStation = CITY_LANDMARK.active && x.placeId === 'station:新潟';
    const selected = x === S.place;
    if (cityStation && compactCityLabels && !selected) { gone(x.el); return; }
    if ((x.k === 'beach' && dist > (x.pin ? WITHIN.sight : BEACH_DIST)) || (x.k === 'lm' && dist > (x.pin ? WITHIN.sight : DETAIL_DIST)) || (x.k === 'area' && (x.ring ? x.ring.k : 1) < .6) || (x.k === 'sado' && dist > DETAIL_DIST) || (x.k === 'sta' && dist > x.within && !(cityStation && selected))) { gone(x.el); return; }
    // a facility's line of details only once you are close enough to be choosing where to go; its icon and name before that
    if (x.info && x.brief !== (dist > INFO_DIST)) { x.brief = dist > INFO_DIST; x.el.classList.toggle('brief', x.brief); x._w = 0; }
    const anchor = cityStation ? objectPose('station')?.labelPosition || x.pos : x.pos;
    add(x, x.el, anchor, selected ? 100 : x.k === 'area' && x.info ? 9 : x.k === 'lm' || x.k === 'area' ? 8 : x.k === 'river' ? 4 : x.k === 'sado' ? 6 : x.k === 'sta' ? (x.within > 15 ? 3 : 2) : x.k === 'peak' ? 1 : 5, x.pin ? 'bottom' : 'center');
  });
  cityEls.forEach(x => {
    if (x.cityLandmark && CITY_LANDMARK.active) {
      if (!compactCityLabels || cityMemberSelected) { gone(x.el); return; }
      add(x, x.el, CITY_LANDMARK.labelPosition, 31, 'center'); return;
    }
    if (!S.showCities || dist > (lean ? WITHIN.cityNameLean : WITHIN.cityName)) { gone(x.el); return; }
    add(x, x.el, x.pos, 1, 'center');
  });
  // Geographic context participates in the same decluttering as pins, stations
  // and cards. The AABB includes the river name's screen-space rotation.
  const projectGeo = at => {
    v.copy(lift(...at, SURF + heightAt(...at) + .08)).project(camera);
    return { x: (v.x * .5 + .5) * W, y: (-v.y * .5 + .5) * H, depth: v.z };
  };
  geographicEls.forEach(o => {
    if (o.label.kind === 'district' && !S.showCities) { gone(o.el); return; }
    if (!o._w) { o._w = o.el.offsetWidth; o._h = o.el.offsetHeight; }
    const pose = geoLabelPose(o.label, projectGeo, { distance: dist, width: W, height: H, textWidth: o._w, textHeight: o._h });
    if (!pose) { gone(o.el); return; }
    o.el.style.setProperty('--geo-angle', `${pose.angle}rad`);
    const it = { o, el: o.el, x: pose.x, y: pose.y, dy: 0, prio: o.label.priority, anchor: 'center',
      boxWidth: pose.width, boxHeight: pose.height, geoRank: pose.rank,
      geoGroup: pose.groupKey || o.label.groupKey || o.label.id };
    items.push(it); positioned.push(it);
  });
  const app = OPT.flag === 'app';
  // A zoom may reveal a pin before its idle job ran. Fill it before measuring or displaying the label.
  items.forEach(it => { if (it.spot && !it.spot.icon) icon(it.spot, 'em'); });
  items.forEach(it => {
    if (it.o._w) return;
    it.o._w = it.el.offsetWidth; it.o._h = it.el.offsetHeight;
    if (it.spot || it.o.pin) it.o._ax = app ? it.el.querySelector('.em').offsetWidth / 2 : it.o._w / 2; // where the pole meets the label
  });
  items.sort((a, b) => b.prio - a.prio || (a.geoRank ?? 0) - (b.geoRank ?? 0));
  // a place is open: its model gets the stage, so nearby labels and anything under the card step aside
  const cur = items.find(it => (S.current && it.spot === S.current) || (S.place && it.o === S.place));
  if (cur || cb) items = items.filter(it => {
    if (it === cur) return true;
    const away = !cur || Math.hypot(it.x - cur.x, it.y - cur.y) > (W < 600 ? 110 : 160);
    const hw = (it.boxWidth || 0) / 2, hh = (it.boxHeight || 0) / 2;
    const clear = !cb || it.x + hw < cb.left - 8 || it.x - hw > cb.right + 8 || it.y + hh < cb.top - 8 || it.y - hh > cb.bottom + 8;
    if (away && clear) return true; gone(it.el); return false;
  });
  const placed = [], geographicGroups = new Set();
  items.forEach(it => {
    if (it.geoGroup && geographicGroups.has(it.geoGroup)) { gone(it.el); return; }
    const w = it.boxWidth || it.o._w || 60, h = it.boxHeight || it.o._h || 24, r = it.anchor === 'bottom' ? [it.x - (it.o._ax ?? w / 2), it.y - h, w, h - 9] : [it.x - w / 2, it.y - h / 2, w, h];
    // top-tier pins only yield to other top-tier pins;
    // hysteresis: a hidden label needs extra clearance to come back, so edges don't flicker
    const m = it.el.classList.contains('gone') ? 6 : 1;
    const hit = placed.some(q => (it.prio < 26 || q.prio >= 26) && r[0] < q[0] + q[2] + m && r[0] + r[2] + m > q[0] && r[1] < q[1] + q[3] + m && r[1] + r[3] + m > q[1]);
    if (hit && it.prio < 100) it.el.classList.add('gone'); else {
      it.el.classList.remove('gone'); r.prio = it.prio; placed.push(r);
      if (it.geoGroup) geographicGroups.add(it.geoGroup);
    }
  });
  // Pixel movement is independent of the CSS percentage anchors and never changes layout.
  // Keep faded/clustering labels positioned too, so their fade-out still follows the map.
  positioned.forEach(it => { it.el.style.translate = `${it.x}px ${it.y + it.dy}px`; });
  v.copy(RULER_LABEL_AT).project(camera); rulerEl.style.translate = `${(v.x * .5 + .5) * W}px ${(-v.y * .5 + .5) * H}px`;
}
