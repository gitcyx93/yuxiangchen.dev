// A planned trip's data (data/trips/*.json), without the map: checks and small helpers for js/trip-mode.js
// and tests/trip-mode.test.mjs. Kinds of stop: their colour and icon on the map and in the panel.
export const KIND = {
  entry: { c: 0x7d6fd6, ic: '↘', glyph: 'flag' }, stay: { c: 0x2b5c8a, ic: '🛏', glyph: 'home' }, experience: { c: 0x2f7fe0, ic: '✦', glyph: 'spark' },
  sight: { c: 0x2f8f6b, ic: '⛩', glyph: 'star' }, food: { c: 0xe0821c, ic: '🍶', glyph: 'spark' }, depart: { c: 0x24425a, ic: '🚄', glyph: 'shin' }
};

export function tripIdFrom(search = '') {
  const id = new URLSearchParams(search).get('trip');
  return id && id !== 'none' && /^[a-z0-9-]{1,64}$/.test(id) ? id : null;
}
// the trip to show: the address's (?trip=<id>; ?trip=none for the plain map), else a packaged preview's own
export function chosenTrip(search = '', packaged = '') {
  const asked = new URLSearchParams(search).get('trip');
  return asked === 'none' ? null : tripIdFrom(search) || tripIdFrom('?trip=' + (packaged || ''));
}
// A trip is usable when every day names known stops and every stop has a place and an English name.
export function checkTrip(trip) {
  const problems = [];
  if (!trip || !Array.isArray(trip.stops) || !Array.isArray(trip.days) || !trip.days.length) return ['no stops or days'];
  if (trip.wake !== undefined && !['alarm', 'rooster'].includes(trip.wake)) problems.push('wake: use alarm or rooster');
  const ids = new Set();
  for (const s of trip.stops) {
    if (!s.id || ids.has(s.id)) problems.push(`stop id ${s.id}`); ids.add(s.id);
    if (!Array.isArray(s.lonlat) || s.lonlat.length !== 2 || !s.lonlat.every(Number.isFinite)) problems.push(`${s.id}: lonlat`);
    if (!s.name?.en) problems.push(`${s.id}: name.en`);
    if (!KIND[s.kind]) problems.push(`${s.id}: kind ${s.kind}`);
  }
  trip.days.forEach((d, i) => {
    if (!/^\d{4}-\d\d-\d\d$/.test(d.date || '')) problems.push(`day ${i + 1}: date`);
    if (!Array.isArray(d.stops) || !d.stops.length) problems.push(`day ${i + 1}: stops`);
    (d.stops || []).concat(d.stay ? [d.stay] : []).forEach(id => { if (!ids.has(id)) problems.push(`day ${i + 1}: unknown ${id}`); });
  });
  const ll = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  (trip.legs || []).forEach((l, i) => {
    if (!ids.has(l.from) || !ids.has(l.to)) problems.push(`leg ${i + 1}: unknown stop`);
    if (l.by !== undefined && !['walk', 'car'].includes(l.by)) problems.push(`leg ${i + 1}: by must be walk or car`);
    if (l.via !== undefined && (!Array.isArray(l.via) || !l.via.every(ll))) problems.push(`leg ${i + 1}: via`);
  });
  (trip.areas || []).forEach((a, i) => { if (!a.name?.en || !Array.isArray(a.stops) || a.stops.some(id => !ids.has(id))) problems.push(`area ${i + 1}`); });
  (trip.tips || []).forEach((t, i) => { if (!t.title?.en || !t.text?.en) problems.push(`tip ${i + 1}`); });
  trip.days.forEach((d, i) => (d.plan || []).forEach((x, k) => {
    if (!['morning', 'afternoon', 'evening'].includes(x.part)) problems.push(`day ${i + 1} plan ${k + 1}: part`);
    if (x.stop && !ids.has(x.stop)) problems.push(`day ${i + 1} plan ${k + 1}: unknown ${x.stop}`);
    if (x.time != null && x.time !== 'TBC' && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(x.time)) problems.push(`day ${i + 1} plan ${k + 1}: time ${x.time}`);
  }));
  trip.days.forEach((d, i) => { if (d.frame && !(Array.isArray(d.frame) && d.frame.every(ll))) problems.push(`day ${i + 1}: frame`); });
  return problems;
}
// A day's journey begins where the guests slept, even when the plan starts at its first visit.
export function dayStops(trip, day) {
  const stops = trip.days[day]?.stops || [], from = trip.days[day - 1]?.stay;
  return from && stops[0] !== from ? [from, ...stops] : [...stops];
}
// The trip's overall way: each day's stops in order, without repeating a place it is already at.
export function tripPath(trip) {
  const path = [];
  for (let day = 0; day < trip.days.length; day++) for (const id of dayStops(trip, day)) if (path[path.length - 1] !== id) path.push(id);
  return path;
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], zh: ['日', '一', '二', '三', '四', '五', '六'], ja: ['日', '月', '火', '水', '木', '金', '土'] };
export function dayLabel(date, lang) {
  const [y, m, d] = date.split('-').map(Number), w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return lang === 'en' ? `${WEEK.en[w]} ${d} ${MONTHS[m - 1].slice(0, 3)}` : `${m}月${d}日（${WEEK[lang === 'ja' ? 'ja' : 'zh'][w]}）`;
}

