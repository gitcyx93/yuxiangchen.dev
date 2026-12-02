// Pure place records shared by labels, search, selection and trips. Geography is kept separate from
// a schematic display anchor: rearranging a model must never silently move a route destination.
import { stationDisplayName } from './station-names.js';
import { formOf, isSight } from './place-form.js';

const languages = ['zh', 'en', 'ja'];
export const stationPlaceId = name => `station:${String(name).normalize('NFC')}`;
// Legacy data without placeKind still works; current map records declare the identity explicitly.
export const mapPlaceKind = place => place.placeKind || (place.kind === 'port' || (place.kind === 'sado' && /港$/.test(place.name?.ja || '')) ? 'port' : 'landmark');
export const mapPlaceId = place => `${mapPlaceKind(place)}:${place.id || place.name?.ja || place.name?.en}`;
const pair = value => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) ? [...value] : null;
const normalize = text => String(text || '').normalize('NFKC').toLocaleLowerCase().replace(/[\s\u3000·・'’\-ー]/g, '');

// A link proves only the documented field, not every claim in a card. Keep that scope with the URL.
export function normalizeSources(item = {}, defaults = []) {
  const values = [];
  const add = (value, scope, language) => {
    const object = typeof value === 'string' ? { url: value } : value;
    if (!object?.url) return;
    let url; try { url = new URL(object.url); } catch { return; }
    if (url.protocol !== 'https:') return;
    if (values.some(s => s.url === url.href && s.scope === scope && s.language === language)) return;
    values.push({ url: url.href, scope: object.scope || scope, ...(language ? { language } : {}),
      ...(object.checked ? { checked: object.checked } : {}), ...(object.coordinateMethod ? { coordinateMethod: object.coordinateMethod } : {}) });
  };
  Object.entries(item.nameSource || {}).forEach(([language, url]) => add(url, 'name', language));
  add(item.source, 'place');
  (item.sources || defaults).forEach(source => add(source, source.scope || 'place', source.language));
  return values;
}
export function preferredSource(place, language) {
  const sources = place?.sources || normalizeSources(place);
  return (sources.find(s => s.language === language) || sources.find(s => !s.language) || sources.find(s => s.language === 'ja') || sources[0])?.url || null;
}

export function createPlaceRegistry(data = {}, displayedSpots = data.spots || []) {
  const all = [], byId = new Map();
  const add = entry => {
    if (!entry.geo || !entry.display || byId.has(entry.id)) return byId.get(entry.id);
    entry.form = formOf(entry); // what it is on the map (place-form.js); a spot says so itself, the rest follow their kind
    entry.sight = isSight(entry);
    entry.aliases = [...new Set([...Object.values(entry.name || {}), ...(entry.aliases || [])].filter(Boolean))];
    entry.search = entry.aliases.map(normalize);
    all.push(entry); byId.set(entry.id, entry); return entry;
  };
  const spotViews = new Map(displayedSpots.map(s => [s.id, s]));
  const sourceSpots = new Map([...displayedSpots, ...(Array.isArray(data['spots-extra']) ? data['spots-extra'] : []), ...(Array.isArray(data.spots) ? data.spots : [])].map(s => [s.id, s]));
  sourceSpots.forEach(s => add({ id: `spot:${s.id}`, kind: 'spot', form: s.form, name: { ...s.name },
    geo: pair(s.lonlat), display: pair(spotViews.get(s.id)?.lonlat || s.lonlat), spotId: s.id,
    stay: s.trip?.stay || 60, aliases: [...(s.aliases || []), ...Object.values(s.shortName || {})], sources: normalizeSources(s), info: s.what, town: s.town }));
  (Array.isArray(data.beaches) ? data.beaches : []).forEach(b => add({ id: `beach:${b.id}`, kind: 'beach', name: { ...b.name },
    geo: pair(b.at), display: pair(b.at), stay: 30, aliases: b.aliases || [], sources: normalizeSources(b), info: b.info }));
  (data.map?.places || []).filter(p => p.kind === 'lm' || mapPlaceKind(p) === 'port').forEach(p => add({
    id: mapPlaceId(p), kind: mapPlaceKind(p), name: { ...p.name },
    form: p.form, sight: p.sight, geo: pair(p.geo || p.lonlat), display: pair(p.lonlat), geoProvenance: p.geoProvenance ? { ...p.geoProvenance } : null, stay: mapPlaceKind(p) === 'port' ? 0 : 30,
    aliases: p.aliases || [], sources: normalizeSources(p), info: p.info }));
  const stations = [...(data.transport?.stations || []), ...(data['network-meta']?.hubs || []).map(([n, ...at]) => ({ n, at }))];
  stations.forEach(s => add({ id: stationPlaceId(s.n), kind: 'station', stationName: s.n,
    name: Object.fromEntries(languages.map(lang => [lang, stationDisplayName(s.n, data.ui?.stationNames, lang)])),
    geo: pair(s.at), display: pair(s.at), stay: 0, aliases: [s.n, ...Object.values(data.ui?.stationNames?.[s.n] || {})],
    sources: normalizeSources(s) }));
  return { all, byId };
}

export function searchPlaces(registry, query, limit = 12) {
  const q = normalize(query); if (!q) return [];
  const tokens = String(query).trim().split(/\s+/).map(normalize).filter(Boolean);
  return registry.all.map(place => {
    let score = Infinity;
    for (const alias of place.search) {
      if (alias === q) score = Math.min(score, 0);
      else if (alias.startsWith(q)) score = Math.min(score, 1);
      else if (alias.includes(q)) score = Math.min(score, 2);
      else if (tokens.every(token => alias.includes(token))) score = Math.min(score, 3);
    }
    return { place, score };
  }).filter(r => Number.isFinite(r.score)).sort((a, b) => a.score - b.score || (a.place.kind === 'spot' ? -1 : 0) - (b.place.kind === 'spot' ? -1 : 0) || a.place.id.localeCompare(b.place.id))
    .slice(0, limit).map(r => r.place);
}

export function placeToStop(place, stay = place.stay) {
  return { placeId: place.id, ll: [...place.geo], name: place.stationName || { ...place.name },
    ...(place.kind === 'station' ? { station: true } : { spot: true }), stay: Math.max(0, Math.min(480, Number(stay) || 0)) };
}
