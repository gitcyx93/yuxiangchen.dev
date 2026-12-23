// One folded entrance for finding a place, wandering somewhere new and sharing this exact view.
import { D, PLACES } from './data.js';
import { S, L, on, emit } from './state.js';
import { glyph } from './glyphs.js';
import { searchPlaces } from './place-registry.js';

let toggle, panel, input, list, status, wanderButton, results = [], active = -1;
const text = key => L(D.ui.discovery[key]);
const kindLabel = place => L(D.ui.placeDetails[{ spot: 'landmark', station: 'station', beach: 'beach', port: 'harbor', landmark: 'landmark' }[place.kind]]);
function close() { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); toggle.classList.remove('on'); }
function open() { panel.hidden = false; toggle.setAttribute('aria-expanded', 'true'); toggle.classList.add('on'); refresh(); input.focus(); }
function choose(place) { if (!place) return; close(); emit('select-place', place.id); document.querySelector('#card .x')?.focus(); }
function highlight(index) {
  active = index;
  [...list.children].forEach((button, i) => { button.setAttribute('aria-selected', String(i === active)); button.classList.toggle('active', i === active); });
  if (active >= 0) { input.setAttribute('aria-activedescendant', `discovery-option-${active}`); list.children[active]?.scrollIntoView({ block: 'nearest' }); }
  else input.removeAttribute('aria-activedescendant');
}
function refresh() {
  results = searchPlaces(PLACES, input.value, 12); active = -1; list.replaceChildren();
  input.removeAttribute('aria-activedescendant');
  for (const [index, place] of results.entries()) {
    const button = document.createElement('button'); button.type = 'button'; button.id = `discovery-option-${index}`;
    button.setAttribute('role', 'option'); button.setAttribute('aria-selected', 'false'); button.tabIndex = -1;
    const name = document.createElement('strong'); name.textContent = L(place.name);
    const hint = document.createElement('small'); hint.textContent = kindLabel(place) + (S.lang !== 'ja' && place.name.ja ? ' · ' + place.name.ja : '');
    button.append(name, hint); button.onclick = () => choose(place); list.append(button);
  }
  status.textContent = input.value.trim() ? results.length ? text('results').replace('{n}', results.length) : text('noResults') : text('searchHint');
  input.setAttribute('aria-expanded', String(results.length > 0));
}
function renderText() {
  toggle.innerHTML = glyph('search'); toggle.setAttribute('aria-label', text('open')); toggle.title = text('open');
  panel.setAttribute('aria-label', text('title')); input.setAttribute('aria-label', text('search')); input.placeholder = text('search');
  wanderButton.textContent = text('wander');
  panel.querySelector('.discovery-close').setAttribute('aria-label', L(D.ui.navigation.close));
  if (!panel.hidden) refresh();
}
export function initDiscovery() {
  toggle = document.createElement('button'); toggle.id = 'bDiscover'; toggle.type = 'button'; toggle.className = 'qbtn snd';
  toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-controls', 'discovery'); document.getElementById('bLegend').before(toggle);
  panel = document.createElement('section'); panel.id = 'discovery'; panel.className = 'discovery'; panel.hidden = true;
  panel.innerHTML = `<div class="discovery-head"><input id="place-search" type="search" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-controls="place-results" aria-expanded="false"><button type="button" class="discovery-close">${glyph('close')}</button></div><div id="place-results" class="place-results" role="listbox"></div><p class="discovery-status" role="status" aria-live="polite"></p><div class="discovery-actions"><button type="button" data-wander></button></div>`;
  document.body.append(panel);
  input = panel.querySelector('#place-search'); list = panel.querySelector('#place-results'); status = panel.querySelector('.discovery-status');
  wanderButton = panel.querySelector('[data-wander]');
  toggle.onclick = () => panel.hidden ? open() : close(); panel.querySelector('.discovery-close').onclick = () => { close(); toggle.focus(); };
  input.oninput = refresh;
  input.onkeydown = event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); if (results.length) highlight((active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length); }
    if (event.key === 'Enter' && results.length) { event.preventDefault(); choose(results[Math.max(0, active)]); }
  };
  panel.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); close(); toggle.focus(); } });
  document.addEventListener('pointerdown', event => { if (!panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) close(); });
  addEventListener('keydown', event => {
    const editing = event.target?.closest?.('input,textarea,select,[contenteditable="true"]');
    if ((!editing && event.key === '/') || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) { event.preventDefault(); open(); }
  });
  wanderButton.onclick = () => { const places = PLACES.all.filter(p => p.kind === 'spot' && p.id !== S.selectedPlaceId); choose(places[Math.floor(Math.random() * places.length)]); };
  on('lang', renderText); renderText();
}
