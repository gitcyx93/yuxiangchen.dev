// When the map is: two round toy dials, cream like the other pieces on the map.
// The time of day, top right, is a sun-and-moon dial, the kind a clock face carries: the sun and the moon ride a wheel
// behind the horizon — the sun comes up on the left, stands at the top, goes down on the right, and the moon follows
// it round. The ring has four arcs, morning, day, dusk and night, and the one that is now is lit.
// The season, top left, is a little tree: blossom, full leaf, autumn colour, snow, with petals, leaves or snow
// drifting down. Its ring has the four seasons the same way.
// Both work alike: a click moves on to the next, the wheel and arrow keys step. The sun can be taken and carried
// round the sky, the map following; the tree changes when pulled sideways.
import { D } from './data.js';
import { S, $, L, on } from './state.js';
import { SEASONS, setSeason } from './seasons.js';
import { DAY, PERIODS, setPeriod, previewAt, getMoonAge } from './daytime.js';
import { DIAL_TURN, flightEase, reducedMotion } from './motion-law.js';

const KEYS = Object.keys(SEASONS); // spring, summer, autumn, winter
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const months = ms => { const a = ms[0], b = ms.at(-1); return S.lang === 'en' ? `${MON[a - 1]}–${MON[b - 1]}` : S.lang === 'ja' ? `${a}〜${b}月` : `${a}–${b}月`; };
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mod4 = v => (v % 4 + 4) % 4;
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (list, u) => { const w = mod4(u), i = Math.floor(w) % 4, a = rgb(list[i]), b = rgb(list[(i + 1) % 4]); return `rgb(${a.map((v, k) => Math.round(lerp(v, b[k], w - i))).join(',')})`; };
// morning, day, dusk, night
const SKY_TOP = ['#bfe0f5', '#7fc4ee', '#7a78bd', '#27346a'], SKY_LOW = ['#ffe0b5', '#c9e8f8', '#f6a878', '#40508c'], LAND = ['#9bbf8a', '#8fc27e', '#5b5380', '#1c2650'];
const RING_TIME = ['#ffcf8a', '#6fbdea', '#f08e62', '#2f3d7a'];
// an arc of the ring, centred c degrees clockwise from the top
const arc = (c, colour, r = 32.5, span = 76) => {
  const at = a => { const t = (a - 90) * Math.PI / 180; return `${(36 + r * Math.cos(t)).toFixed(2)} ${(36 + r * Math.sin(t)).toFixed(2)}`; };
  return `<path class="warc" d="M${at(c - span / 2)}A${r} ${r} 0 0 1 ${at(c + span / 2)}" stroke="${colour}"/>`;
};
const TIME_SVG = `<svg viewBox="0 0 72 72" aria-hidden="true">
  <defs><clipPath id="wface"><circle cx="36" cy="36" r="27"/></clipPath><clipPath id="wmoon"><circle r="9"/></clipPath>
    <linearGradient id="wsky" x1="0" y1="0" x2="0" y2="1"><stop class="top" offset=".1"/><stop class="low" offset=".62"/></linearGradient></defs>
  ${[270, 0, 90, 180].map((c, i) => arc(c, RING_TIME[i])).join('')}
  <g clip-path="url(#wface)"><rect x="9" y="9" width="54" height="54" fill="url(#wsky)"/>
    <g class="stars" fill="#fff6d0"><circle cx="20" cy="22" r="1.4"/><circle cx="52" cy="24" r="1.2"/><circle cx="27" cy="33" r="1"/><circle cx="46" cy="14" r="1"/><circle cx="36" cy="12" r=".9"/><circle cx="56" cy="35" r=".9"/></g>
    <path class="path" d="M16 41a20 20 0 0 1 40 0"/>
    <g class="nudge"><g class="orbit">
      <g class="body sun" transform="translate(16 41)"><g class="turn"><g class="rays" stroke="#ffe27a" stroke-width="2.4" stroke-linecap="round">${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path d="M0 -11.5v-3.6" transform="rotate(${a})"/>`).join('')}</g><circle class="beat" r="9.6"/><circle r="8.2" fill="#ffcf4a"/><circle class="rim" r="9.2"/><circle cx="-2.6" cy="-2.6" r="2.6" fill="#fff0b0"/></g></g>
      <g class="body moon" transform="translate(56 41)"><g class="turn"><circle class="glow" r="13" fill="#f6efd2"/><circle class="beat" r="10.4"/><circle r="9" fill="#f8f2d8"/><g clip-path="url(#wmoon)"><circle class="shade" r="9.6" fill="#27346a" opacity=".86"/></g><circle class="rim" r="10"/><circle cx="-3" cy="-2.5" r="2.2" fill="#e2d9b6"/><circle cx="3.2" cy="2.6" r="1.6" fill="#e2d9b6"/><circle cx="2.2" cy="-4" r="1" fill="#e2d9b6"/></g></g>
    </g></g>
    <path class="land" d="M9 43q9-6 18-2.5t17-1.5 19 0V63H9z"/><path class="land2" d="M9 48q14-5 27-1.5t27-2V63H9z" opacity=".14" fill="#fff"/>
  </g><circle cx="36" cy="36" r="27" fill="none" stroke="rgba(36,66,90,.18)" stroke-width="1"/></svg>`;
const SEASON_SVG = `<svg viewBox="0 0 72 72" aria-hidden="true">
  <defs><clipPath id="wface2"><circle cx="36" cy="36" r="27"/></clipPath></defs>
  ${[0, 90, 180, 270].map((c, i) => arc(c, SEASONS[KEYS[i]].sc)).join('')}
  <g clip-path="url(#wface2)"><rect class="s-sky" x="9" y="9" width="54" height="54"/>
    <path class="s-ground" d="M9 50q13-6 27-3t27-2V63H9z"/>
    <path class="s-trunk" d="M34.3 52c.6-5 .5-9-.3-13l-4.5-5.5 1.6-1.2 3.6 4.2.5-7.5h2.2l.4 6.2 4-4.7 1.6 1.3-5.2 6.6c-.5 4.6-.4 9 .3 13.6z"/>
    <g class="s-crown"><circle class="s-leaf2" cx="27" cy="31" r="9"/><circle class="s-leaf2" cx="45" cy="30" r="8.5"/><circle class="s-leaf" cx="36" cy="23" r="10.5"/><circle class="s-leaf" cx="31" cy="35" r="6"/><circle class="s-leaf" cx="42" cy="35" r="6.5"/><circle class="s-shine" cx="32" cy="20" r="3.2"/></g>
    <g class="s-bits"><circle cx="18" cy="12" r="1.7"/><circle cx="29" cy="12" r="1.4"/><circle cx="43" cy="12" r="1.7"/><circle cx="54" cy="12" r="1.4"/><circle cx="23" cy="12" r="1.3"/><circle cx="49" cy="12" r="1.3"/></g>
  </g><circle cx="36" cy="36" r="27" fill="none" stroke="rgba(36,66,90,.18)" stroke-width="1"/></svg>`;

const tag = (ctl, name, note = '') => { ctl.querySelector('.wtag').innerHTML = `<b>${name}</b>${note ? `<small>${note}</small>` : ''}`; };
const lit = (ctl, i) => ctl.querySelectorAll('.warc').forEach((a, j) => a.classList.toggle('on', j === i));
const stepKeys = (b, step) => {
  b.addEventListener('wheel', e => { e.preventDefault(); const now = performance.now(); if (now - (b._w || 0) < 180) return; b._w = now; step((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1); }, { passive: false });
  b.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); step(d); } });
  b.addEventListener('click', e => { if (e.detail === 0) step(1); }); // Enter or Space
};

let season, time, parts, shown = null, tween = null, held = false;
// u: 0 morning, 1 day, 2 dusk, 3 night, and on round; the wheel turns a quarter for each
function paint(u) {
  shown = u; const deg = u * 90;
  parts.top.setAttribute('stop-color', mix(SKY_TOP, u)); parts.low.setAttribute('stop-color', mix(SKY_LOW, u)); parts.land.setAttribute('fill', mix(LAND, u));
  parts.orbit.setAttribute('transform', `rotate(${deg.toFixed(2)} 36 41)`);
  parts.turns.forEach(g => g.setAttribute('transform', `rotate(${(-deg).toFixed(2)})`)); // the sun and the moon stay upright
  const far = Math.abs(mod4(u - 3 + 2) - 2); // how far from night, round the wheel
  parts.stars.setAttribute('opacity', clamp(1 - far, 0, 1).toFixed(2));
  lit(time, Math.round(mod4(u)) % 4);
}
function glideTo(to) {
  const from = shown ?? to; if (Math.abs(from - to) < .001) { tween = null; paint(to); return; } // (and a turn just begun the other way stops: two changes within a frame left the dial on the first)
  const t0 = performance.now(), dur = reducedMotion() ? 0 : 1000 * (DIAL_TURN.least + DIAL_TURN.perStep * Math.min(2, Math.abs(to - from))), mine = tween = {};
  const frame = now => {
    if (tween !== mine) return; const t = dur ? clamp((now - t0) / dur, 0, 1) : 1, e = flightEase(t);
    paint(lerp(from, to, e)); if (t < 1) requestAnimationFrame(frame); else { tween = null; paint(mod4(to)); }
  };
  requestAnimationFrame(frame);
}
// the moon's phase tonight: the shade slides off one side as it waxes and back over the other as it wanes. Never
// quite dark, so the dial always has a moon to take hold of.
function showMoon() {
  const turn = getMoonAge() / 29.53, lit = Math.max(.3, (1 - Math.cos(turn * 2 * Math.PI)) / 2);
  parts.shade.setAttribute('cx', ((turn < .5 ? -1 : 1) * 19.2 * lit).toFixed(2));
}
function showTime(p = DAY.period) {
  time.querySelector('button').setAttribute('aria-label', `${L(D.ui.navigation.timeOfDay)}：${L(D.ui.periods[p])}`); tag(time, L(D.ui.periods[p]));
}
function showSeason(k = S.season) {
  const b = season.querySelector('button'); b.dataset.k = k; lit(season, KEYS.indexOf(k));
  b.setAttribute('aria-label', `${L(D.ui.navigation.seasonControl)}：${L(D.ui.seasons[k])}`); tag(season, L(D.ui.seasons[k]), months(SEASONS[k].months));
}

export function renderWhen() {
  if (season) { showSeason(); showTime(); return; }
  season = $('whenSeason'); time = $('whenTime');
  season.innerHTML = `<button type="button" class="wdial wseason">${SEASON_SVG}</button><span class="wtag"></span>`;
  time.innerHTML = `<button type="button" class="wdial wtime">${TIME_SVG}</button><span class="wtag"></span>`;
  const q = s => time.querySelector(s);
  parts = { top: q('.top'), low: q('.low'), land: q('.land'), orbit: q('.orbit'), stars: q('.stars'), shade: q('.shade'), turns: [...time.querySelectorAll('.turn')] };

  // the time of day: take the sun (or the moon) and carry it round; a plain click moves on to the next time
  const tb = time.querySelector('button'); let grab = null;
  const angle = e => { const r = tb.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height * 41 / 72), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI; };
  const stepTime = d => setPeriod(PERIODS[mod4(PERIODS.indexOf(DAY.period) + d)]);
  tb.addEventListener('pointerdown', e => { if (e.button) return; grab = { x: e.clientX, y: e.clientY, a: angle(e), u: shown ?? 0, moved: false }; tb.setPointerCapture(e.pointerId); });
  tb.addEventListener('pointermove', e => {
    if (!grab || (!grab.moved && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 5)) return;
    if (!grab.moved) { grab.moved = held = true; tween = null; time.classList.add('pull'); grab.a = angle(e); }
    const a = angle(e); let d = a - grab.a; if (d > 180) d -= 360; if (d < -180) d += 360; grab.a = a; grab.u += d / 90;
    paint(grab.u); const w = mod4(grab.u); if (w <= 3) previewAt(w); // between night and morning the map waits
    showTime(PERIODS[Math.round(w) % 4]);
  });
  const drop = e => {
    if (!grab) return; const g = grab; grab = null; time.classList.remove('pull');
    if (!g.moved) { if (e.type === 'pointerup') stepTime(1); return; }
    held = false; const to = Math.round(g.u); setPeriod(PERIODS[mod4(to)], undefined, { fromPreview: true }); showTime(); glideTo(to);
  };
  tb.addEventListener('pointerup', drop); tb.addEventListener('pointercancel', drop);
  stepKeys(tb, stepTime);
  on('timeofday', () => {
    if (held) return; showTime(); showMoon();
    const from = shown ?? 0, d = mod4(PERIODS.indexOf(DAY.period) - from + 2) - 2; // the short way round; from night, morning lies ahead
    glideTo(from + (d === -2 ? 2 : d));
  });

  // the season: a click moves on; pulled sideways the tree runs through the year and the map changes on letting go
  const sb = season.querySelector('button'); let pull = null;
  const stepSeason = d => setSeason(KEYS[mod4(KEYS.indexOf(S.season) + d)]);
  sb.addEventListener('pointerdown', e => { if (e.button) return; pull = { x: e.clientX, k: S.season, moved: false }; sb.setPointerCapture(e.pointerId); });
  sb.addEventListener('pointermove', e => {
    if (!pull || (!pull.moved && Math.abs(e.clientX - pull.x) < 5)) return;
    pull.moved = true; season.classList.add('pull');
    pull.k = KEYS[mod4(KEYS.indexOf(S.season) + Math.round((e.clientX - pull.x) / 34))]; showSeason(pull.k);
  });
  const let_go = e => {
    if (!pull) return; const g = pull; pull = null; season.classList.remove('pull');
    if (!g.moved) { if (e.type === 'pointerup') stepSeason(1); } else if (g.k !== S.season) setSeason(g.k); else showSeason();
  };
  sb.addEventListener('pointerup', let_go); sb.addEventListener('pointercancel', let_go);
  stepKeys(sb, stepSeason);

  showSeason(); showTime(); showMoon(); paint(PERIODS.indexOf(DAY.period));
}
export function updateWhen() { if (season) showSeason(); }
