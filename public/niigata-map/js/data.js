// Loads the content files in /data. Everything a non-programmer would want to edit lives there.
import { pinNiigataTerminus, CITY_ENABLED, CITY_ANCHORS } from './city-layout.js';

import { fetchResource } from './resource-loader.js';
import { createPlaceRegistry } from './place-registry.js';

export const D = {};
export const SPOTS = [];
// (an ordinary sight's model is drawn at the same size as any other place's; what it lacks is the growth from afar,
// scale-law.js sightGrow)
const ALL_YEAR = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
const SIGHT_COLOUR = { hall: '#5f87a8', shrine: '#c0583f', temple: '#c0583f', falls: '#3f97b5', view: '#8a7a52', garden: '#6f9d4c', onsen: '#c77f5a', street: '#7a6a5c' };
export let PLACES = { all: [], byId: new Map() };
const placeViews = new Map();
export const placeById = id => PLACES.byId.get(id);
export const placeViewById = id => placeViews.get(id);
export function bindPlaceView(id, view) {
  if (!PLACES.byId.has(id)) return;
  view.placeId = id; view.el?.setAttribute('data-place-id', id); placeViews.set(id, view);
}

const FILES = ['spots-extra', 'spots', 'sights', 'destinations', 'beaches', 'sado', 'map', 'transit', 'ui', 'outline', 'land', 'coast', 'landuse', 'areas', 'relief', 'network-meta', 'fares', 'river-mouths', 'beyond-aizu'];
// These sources enhance a layer or the planner; all consumers tolerate their
// documented empty value. Terrain, map geometry and interface text stay required.
const OPTIONAL = {
  'spots-extra': () => [], sights: () => [], destinations: () => [], beaches: () => [], areas: () => [],
  sado: () => ({}), transit: () => ({ hubs: {}, routes: [] }), fares: () => null,
  'network-meta': () => null, 'beyond-aizu': () => null
};

async function loadJSON(name, timeoutMs) {
  return fetchResource(new URL(`../data/${name}.json`, import.meta.url), {
    optional: Object.hasOwn(OPTIONAL, name), fallback: OPTIONAL[name], ...(timeoutMs ? { timeoutMs } : {})
  });
}

// The route module shares one download + graph-build promise. Only the tiny station metadata belongs to startup.
export const loadNetwork = () => loadJSON('network');

// What the first picture does not draw comes in after it (main.js): the roads and railways (data/transport.json, 3.3 MB,
// the largest of these) are first needed by the routes, built after the opening picture, so the first picture's own
// data does not share the connection with them (user 11-26: on a slow connection it was seconds of waiting).
const LATER_FILES = ['transport'];
let later = null;
export function loadLaterData() {
  // (a longer deadline than the default 20 s: it is required, large, and shares the connection with everything else;
  // at 5 Mbit/s, uncompressed, it ran out of time and stopped the map, before 11-26 too)
  return later ||= Promise.all(LATER_FILES.map(async name => { D[name] = await loadJSON(name, 60000); }));
}
export async function loadData() {
  await Promise.all(FILES.map(async name => {
    D[name] = await loadJSON(name);
  }));
  // One anchor for the drawn terminus and its station; do this before either geometry is built.
  D.niigataStation = pinNiigataTerminus(D.map, D['network-meta']);
  // top picks get taller flags, hidden gems shorter ones
  // A retried load must not append duplicate identities or mutate its source data.
  SPOTS.length = 0;
  [...D.spots, ...D['spots-extra']].forEach(s => SPOTS.push({ ...s, ...(CITY_ENABLED && s.id === 'piabandai' ? { lonlat: [...CITY_ANCHORS.pia] } : {}) }));
  // ordinary sights (data/sights.json): places like the others, drawn with their type's plain model (sight-models.js)
  (Array.isArray(D.sights) ? D.sights : []).forEach(s => SPOTS.push({ tier: 'B', generic: true, color: SIGHT_COLOUR[s.type] || '#c4a277',
    events: {}, best: ALL_YEAR, ...s }));
  // destinations (data/destinations.json): the place a destination is known by is shown from afar; the rest of its
  // sights, and sights that belong to none, come in close up (show-law.js spotVisibleUntil)
  const byPlace = new Map();
  (Array.isArray(D.destinations) ? D.destinations : []).forEach(d => { for (const id of [d.anchor, ...d.sights]) if (id) byPlace.set(id, d); });
  SPOTS.forEach(s => { s.destination = byPlace.get(`spot:${s.id}`) || null; s.signature = s.destination?.anchor === `spot:${s.id}` || (CITY_ENABLED && s.destination?.id === 'niigata' && s.id === 'marinepia'); });
  D.destinationOf = id => byPlace.get(id) || null;
  PLACES = createPlaceRegistry(D, SPOTS);
  D.T = D.ui.ui;
  D.PL = D.ui.planner;
}

export const spotById = id => SPOTS.find(s => s.id === id);
// where a place's model really stands and how small it comes down (anchor, unit): from its area pack (areas.json),
// else from the place itself (spots.json)
export const anchorOf = s => (D.areas || []).find(a => a.spot === s.id && a.anchor) || (s.anchor ? s : undefined);
